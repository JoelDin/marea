import {
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import { type ScoreFrame, type ScoreGrid, type UtcMs } from '@marea/shared';
import { type ScoreLayer } from '../../contracts.ts';
import { type Rgb, parseColour } from '../style/palette.ts';
import { type MapTokens } from '../style/tokens.ts';
import { gridCovers, gridEdges, maskFrame, packFrame } from './frame.ts';
import { SCORE_FRAGMENT, SCORE_VERTEX } from './scoreShader.ts';
import {
  type Program,
  anchorAt,
  anchorMatrix,
  blendOnWater,
  createProgram,
  createQuad,
  toTile,
} from './program.ts';

interface GpuFrame {
  readonly t: UtcMs;
  readonly grid: ScoreGrid;
  readonly validUntil: UtcMs;
  readonly partial: boolean;
  readonly values: WebGLTexture;
  readonly masks: WebGLTexture;
}
/** Bytes on the graphics card: a week of draft hours is 11 MB, 24 full desktop hours 12 MB. */
const MAX_BYTES = 26_000_000;
const bytesOf = (g: ScoreGrid) => g.cols * g.rows * 8;
const sizeKey = (g: ScoreGrid) => `${g.cols}x${g.rows}`;

/** See `ScoreLayer` in contracts.ts and docs/ARCHITECTURE.md 2.5. */
export class ScoreGlLayer implements CustomLayerInterface, ScoreLayer {
  readonly id = 'score';
  readonly type = 'custom';
  private map: MapLibreMap | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: Program | null = null;
  private quad: WebGLVertexArrayObject | null = null;
  private palette: WebGLTexture | null = null;
  private paletteBytes: Uint8Array | null = null;
  private readonly frames = new Map<UtcMs, GpuFrame>();
  private readonly pool = new Map<string, { values: WebGLTexture; masks: WebGLTexture }[]>();
  private bytes = 0;
  private values = new Uint8Array(0);
  private flags = new Uint8Array(0);
  private masks = new Uint8Array(0);
  private from: GpuFrame | null = null;
  private to: GpuFrame | null = null;
  private mix = 0;
  private boat = false;
  private lowConfidence = 45;
  private tint = true;
  private colours: { dot: Rgb; danger: Rgb; unknown: Rgb } = {
    dot: [1, 1, 1],
    danger: [1, 0, 0],
    unknown: [0, 0, 0],
  };

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map;
    this.gl = gl;
    this.forget();
    this.program = createProgram(gl, SCORE_VERTEX, SCORE_FRAGMENT);
    this.quad = createQuad(gl);
    if (this.paletteBytes) this.setPalette(this.paletteBytes);
  }
  onRemove(_map: MapLibreMap, gl: WebGL2RenderingContext): void {
    // First, so that nothing asks for another picture of a map that is going away.
    this.map = null;
    this.clear();
    for (const list of this.pool.values())
      for (const t of list) {
        gl.deleteTexture(t.values);
        gl.deleteTexture(t.masks);
      }
    gl.deleteTexture(this.palette);
    if (this.program) gl.deleteProgram(this.program.handle);
    this.forget();
    this.gl = null;
  }
  /** The context is gone, and with it the style: every handle is dead. `onAdd` starts again. */
  lose(): void {
    this.forget();
    this.gl = this.map = null;
  }
  /** After a lost context every handle is dead: drop them without calling the card. */
  private forget(): void {
    this.frames.clear();
    this.pool.clear();
    this.bytes = 0;
    this.from = this.to = null;
    this.palette = this.program = this.quad = null;
  }

  setPalette(rgba: Uint8Array): void {
    this.paletteBytes = rgba;
    const gl = this.gl;
    if (!gl) return;
    this.palette ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.palette);
    this.unpack(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rgba.length / 4, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    this.sampling(gl);
    this.map?.triggerRepaint();
  }
  setTheme(t: MapTokens, palette: Uint8Array): void {
    this.colours = {
      dot: parseColour(t.scoreDot),
      danger: parseColour(t.danger),
      unknown: parseColour(t.labelSea),
    };
    this.setPalette(palette);
  }
  /** `tint: false` keeps only the danger hatch, under another colour layer. */
  configure(o: { readonly boat: boolean; readonly tint: boolean; readonly lowConfidence: number }): void {
    this.boat = o.boat;
    this.tint = o.tint;
    this.lowConfidence = o.lowConfidence;
    this.map?.triggerRepaint();
  }

  has(t: UtcMs): boolean {
    return this.frames.has(t);
  }
  /** The best grid level held for an hour, or null. */
  levelAt(t: UtcMs): number | null {
    return this.frames.get(t)?.grid.k ?? null;
  }
  hours(): UtcMs[] {
    return [...this.frames.keys()].sort((a, b) => a - b);
  }

  upload(frame: ScoreFrame): void {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;
    const old = this.frames.get(frame.t);
    // A late draft of the same view must not replace the detailed hour already shown.
    const keepsBetter =
      old && old.grid.k > frame.grid.k && gridCovers(old.grid, frame.grid) &&
      old.validUntil >= frame.validUntil && !old.partial; // prettier-ignore
    if (keepsBetter) return;
    const { cols, rows } = frame.grid;
    const cells = cols * rows;
    if (this.flags.length < cells) {
      this.values = new Uint8Array(cells * 4);
      this.masks = new Uint8Array(cells * 4);
      this.flags = new Uint8Array(cells);
    }
    packFrame(frame, this.values, this.flags);
    maskFrame(frame, this.values, this.flags, this.masks, this.lowConfidence);
    const room = this.take(gl, frame.grid);
    gl.activeTexture(gl.TEXTURE0);
    this.unpack(gl);
    gl.bindTexture(gl.TEXTURE_2D, room.values);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, this.values);
    gl.bindTexture(gl.TEXTURE_2D, room.masks);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, this.masks);
    const fresh: GpuFrame = {
      t: frame.t,
      grid: frame.grid,
      validUntil: frame.validUntil,
      partial: frame.partial,
      ...room,
    };
    if (old) this.release(old);
    this.frames.set(frame.t, fresh);
    this.bytes += bytesOf(frame.grid);
    if (this.from?.t === frame.t) this.from = fresh;
    if (this.to?.t === frame.t) this.to = fresh;
    this.evict(frame.t);
    this.map?.triggerRepaint();
  }

  show(from: UtcMs, to: UtcMs, mix: number): void {
    const b = this.frames.get(to) ?? this.frames.get(from) ?? null;
    const a = this.frames.get(from) ?? b;
    if (a === this.from && b === this.to && mix === this.mix) return;
    this.from = a;
    this.to = b;
    this.mix = mix;
    this.map?.triggerRepaint();
  }

  /** Verdicts expire (docs/ARCHITECTURE.md 5.12): an old frame must not stay on screen as if it were current. */
  dropExpired(now: UtcMs): void {
    for (const f of [...this.frames.values()]) if (f.validUntil <= now) this.drop(f);
  }
  /** Another species or mode: nothing held answers the new question. */
  clear(): void {
    for (const f of [...this.frames.values()]) this.drop(f);
  }
  private drop(f: GpuFrame): void {
    this.release(f);
    this.frames.delete(f.t);
    if (this.from === f) this.from = null;
    if (this.to === f) this.to = null;
    this.map?.triggerRepaint();
  }

  render(gl: WebGL2RenderingContext, o: CustomRenderMethodInput): void {
    const a = this.from ?? this.to;
    const b = this.to ?? this.from;
    if (!a || !b || !this.program || !this.map || !this.palette) return;
    const p = this.program;
    const [ea, eb] = [gridEdges(a.grid), gridEdges(b.grid)];
    const x0 = Math.min(ea.x0, eb.x0);
    const y0 = Math.min(ea.y0, eb.y0);
    const w = Math.max(ea.x1, eb.x1) - x0;
    const h = Math.max(ea.y1, eb.y1) - y0;
    const anchor = anchorAt(x0 + w / 2, y0 + h / 2, Math.min(18, Math.max(0, a.grid.k - 6)));
    const [tx, ty] = toTile(anchor, x0, y0);
    const [ux, uy] = toTile(anchor, x0 + w, y0 + h);
    const uv = (e: typeof ea) =>
      [
        (x0 - e.x0) / (e.x1 - e.x0),
        (y0 - e.y0) / (e.y1 - e.y0),
        w / (e.x1 - e.x0),
        h / (e.y1 - e.y0),
      ] as const;

    gl.useProgram(p.handle);
    gl.bindVertexArray(this.quad);
    blendOnWater(gl);
    gl.uniformMatrix4fv(p.at('u_matrix'), false, anchorMatrix(o, anchor));
    gl.uniform4f(p.at('u_rect'), tx, ty, ux - tx, uy - ty);
    gl.uniform4f(p.at('u_uvA'), ...uv(ea));
    gl.uniform4f(p.at('u_uvB'), ...uv(eb));
    const bind = (unit: number, name: string, texture: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(p.at(name), unit);
    };
    bind(0, 'u_valuesA', a.values);
    bind(1, 'u_valuesB', b.values);
    bind(2, 'u_masksA', a.masks);
    bind(3, 'u_masksB', b.masks);
    bind(4, 'u_palette', this.palette);
    const ratio = gl.drawingBufferWidth / this.map.getContainer().clientWidth;
    const zoom = this.map.getZoom();
    // A point of the map that stays put, so that patterns move with it.
    const centre = this.map.getCenter();
    const at = this.map.project([Math.round(centre.lng * 2) / 2, Math.round(centre.lat * 2) / 2]);
    gl.uniform2f(p.at('u_origin'), at.x, at.y);
    gl.uniform1f(p.at('u_height'), gl.drawingBufferHeight);
    gl.uniform1f(p.at('u_ratio'), ratio);
    gl.uniform1f(p.at('u_mix'), a === b ? 0 : this.mix);
    // From zoom 14 a cell is wider than a finger: fade, and a note says why.
    gl.uniform1f(p.at('u_tint'), this.tint ? 1 - 0.6 * Math.min(1, Math.max(0, zoom - 13.5) * 2) : 0);
    gl.uniform1i(p.at('u_boat'), this.boat ? 1 : 0);
    gl.uniform3f(p.at('u_dot'), ...this.colours.dot);
    gl.uniform3f(p.at('u_danger'), ...this.colours.danger);
    gl.uniform3f(p.at('u_unknown'), ...this.colours.unknown);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  private unpack(gl: WebGL2RenderingContext): void {
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  private sampling(gl: WebGL2RenderingContext): void {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  /** Textures are reused by size: creating them during a drag is what makes some phones stutter. */
  private take(gl: WebGL2RenderingContext, g: ScoreGrid) {
    const free = this.pool.get(sizeKey(g))?.pop();
    if (free) return free;
    gl.activeTexture(gl.TEXTURE0);
    const make = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, g.cols, g.rows);
      this.sampling(gl);
      return t;
    };
    return { values: make(), masks: make() };
  }
  private release(f: GpuFrame): void {
    this.bytes -= bytesOf(f.grid);
    const key = sizeKey(f.grid);
    const list = this.pool.get(key) ?? [];
    this.pool.set(key, list);
    // Sizes change with the zoom: keep a few of the current ones, delete the rest.
    if (list.length < 4) list.push({ values: f.values, masks: f.masks });
    else {
      this.gl?.deleteTexture(f.values);
      this.gl?.deleteTexture(f.masks);
    }
    if (this.pool.size > 4) {
      const [oldest, textures] = this.pool.entries().next().value!;
      for (const t of textures) {
        this.gl?.deleteTexture(t.values);
        this.gl?.deleteTexture(t.masks);
      }
      this.pool.delete(oldest);
    }
  }
  private evict(near: UtcMs): void {
    if (this.bytes <= MAX_BYTES) return;
    const far = [...this.frames.values()]
      .filter((f) => f !== this.from && f !== this.to)
      .sort((a, b) => Math.abs(b.t - near) - Math.abs(a.t - near));
    for (const f of far) {
      if (this.bytes <= MAX_BYTES) return;
      this.drop(f);
    }
  }
}
