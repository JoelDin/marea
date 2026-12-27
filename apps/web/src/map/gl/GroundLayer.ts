import {
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import {
  type Bounds,
  type GroundTileId,
  GROUND_TILE_SIZE,
  SEABED_CLASSES,
  groundTileBounds,
  mercatorX,
  mercatorY,
} from '@marea/shared';
import { type GroundPixels } from '../ground/tiles.ts';
import { type Rgb, mixColour, parseColour } from '../style/palette.ts';
import { seabedSymbols } from '../style/seabed.ts';
import { type MapTokens } from '../style/tokens.ts';
import {
  type Program,
  anchorAt,
  anchorMatrix,
  blendOnWater,
  createProgram,
  createQuad,
  toTile,
} from './program.ts';

const VERTEX = `#version 300 es
layout(location=0) in vec2 a_pos;
uniform mat4 u_matrix;
uniform vec4 u_rect;
out vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = u_matrix * vec4(u_rect.xy + a_pos * u_rect.zw, 0.0, 1.0);
}`;
/** `base` draws sea, land and coast from our own tiles when the base map is missing. */
const FRAGMENT = `#version 300 es
precision highp float;
precision highp usampler2D;
uniform sampler2D u_relief;
uniform usampler2D u_seabed;
uniform sampler2D u_symbols;
uniform int u_mode;
uniform float u_bend;
uniform float u_ratio;
uniform float u_height;
uniform vec2 u_origin;
uniform vec3 u_sea;
uniform vec3 u_deep;
uniform vec3 u_coast;
uniform vec3 u_ink;
in vec2 v_uv;
out vec4 colour;
vec2 place(vec2 q) { return vec2(q.x, q.y + u_bend * q.y * (1.0 - q.y)); }
void main() {
  vec2 dx = dFdx(v_uv), dy = dFdy(v_uv);
  vec2 uv = place(v_uv);
  vec4 r = texture(u_relief, uv);
  float edge = fwidth(r.b);
  if (u_mode == 0) {
    float soft = max(edge, 0.002);
    float water = smoothstep(0.5 - 0.5 * soft, 0.5 + 0.5 * soft, r.b);
    float line = edge > 0.0005 ? 1.0 - smoothstep(0.9 * u_ratio * 0.5, 0.9 * u_ratio * 0.5 + 1.0, abs(r.b - 0.5) / edge) : 0.0;
    colour = mix(vec4(u_sea * water, water), vec4(u_coast, 1.0), line);
    return;
  }
  if (u_mode == 1) {
    if (r.g < 0.5) discard;
    // Four flat steps, like the tints of a paper chart: 0-10, 10-30, 30-100 and deeper.
    float d = r.r / r.g;
    float s = 0.0;
    float w = max(fwidth(d), 0.0005);
    s += smoothstep(0.296 - w, 0.296 + w, d);
    s += smoothstep(0.524 - w, 0.524 + w, d);
    s += smoothstep(0.820 - w, 0.820 + w, d);
    colour = vec4(mix(u_deep, u_sea, s / 3.0), 1.0);
    return;
  }
  vec2 px = vec2(gl_FragCoord.x, u_height - gl_FragCoord.y) / u_ratio - u_origin;
  if (u_mode == 3) {
    // Bare stripes over a model layer: the data do not reach in here.
    float d = abs(mod(px.y, 10.0) - 5.0);
    float a = (1.0 - smoothstep(2.5 - 0.5 / u_ratio, 2.5 + 0.5 / u_ratio, d)) * smoothstep(0.45, 0.55, r.a);
    if (a <= 0.0) discard;
    colour = vec4(u_sea * a, a);
    return;
  }
  vec2 cell = floor(px / 24.0);
  vec2 inside = px - cell * 24.0;
  // The class at the centre of the symbol, so that symbols are never cut by a cell edge.
  vec2 away = (vec2(12.0) - inside) * u_ratio;
  vec2 at = place(v_uv + dx * away.x - dy * away.y);
  ivec2 size = textureSize(u_seabed, 0);
  uint kind = texelFetch(u_seabed, clamp(ivec2(at * vec2(size)), ivec2(0), size - 1), 0).r;
  if (kind == 0u) discard;
  if (kind == 1u && (mod(cell.x, 2.0) > 0.5 || mod(cell.y, 2.0) > 0.5)) discard;
  float a = texture(u_symbols, vec2((float(kind) - 1.0 + inside.x / 24.0) / ${SEABED_CLASSES.length}.0, inside.y / 24.0)).a;
  colour = vec4(u_ink * a, a);
}`;

type Colour = 'depth' | 'seabed' | null;
interface Tile {
  readonly bounds: Bounds;
  readonly relief: WebGLTexture;
  readonly seabed: WebGLTexture;
}
/** How far the true row lies from a straight interpolation in Mercator, at the middle of the tile. */
export function mercatorBend(north: number, south: number): number {
  const y = (mercatorY((north + south) / 2) - mercatorY(north)) / (mercatorY(south) - mercatorY(north));
  // uv(y) = y + bend * y * (1 - y) must be 0.5 there.
  return (0.5 - y) / (y * (1 - y));
}

/**
 * Two layers over the same tiles: `base` under everything, and `colour` for the depth tint or the seabed. Tiles are
 * drawn from the coarse level to the fine one.
 */
export class GroundStore {
  private gl: WebGL2RenderingContext | null = null;
  private map: MapLibreMap | null = null;
  private program: Program | null = null;
  private quad: WebGLVertexArrayObject | null = null;
  private symbols: WebGLTexture | null = null;
  private blank: WebGLTexture | null = null;
  private readonly tiles = new Map<GroundTileId, Tile>();
  private theme: { sea: Rgb; deep: Rgb; coast: Rgb; ink: Rgb } | null = null;
  private ownBase = false;
  private colour: Colour = null;
  private enclosed = false;

  readonly base: CustomLayerInterface = {
    id: 'ground-base',
    type: 'custom',
    onAdd: (map, gl) => this.attach(map, gl),
    onRemove: () => this.detach(),
    render: (gl, o) => {
      if (this.ownBase) this.draw(gl, o, 0);
    },
  };
  readonly tint: CustomLayerInterface = {
    id: 'ground-colour',
    type: 'custom',
    render: (gl, o) => {
      if (this.colour) this.draw(gl, o, this.colour === 'depth' ? 1 : 2);
    },
  };

  /** Over the temperature: marks enclosed water, where a 9 km cell says nothing of its own. */
  readonly gaps: CustomLayerInterface = {
    id: 'ground-gaps',
    type: 'custom',
    render: (gl, o) => {
      if (this.enclosed) this.draw(gl, o, 3);
    },
  };

  private attach(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map;
    this.gl = gl;
    this.tiles.clear();
    this.program = createProgram(gl, VERTEX, FRAGMENT);
    this.quad = createQuad(gl);
    this.symbols = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.symbols);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, seabedSymbols());
    this.sampling(gl, gl.LINEAR);
    this.blank = this.texture(gl, gl.RGBA8, gl.RGBA, new Uint8Array([0, 0, 255, 255]), 1, gl.LINEAR);
  }
  /** The context is gone: nothing can be freed, only forgotten. */
  lose(): void {
    this.gl = this.map = null;
    this.detach();
  }
  private detach(): void {
    this.map = null;
    for (const id of [...this.tiles.keys()]) this.drop(id);
    this.gl?.deleteTexture(this.symbols);
    this.gl?.deleteTexture(this.blank);
    if (this.program) this.gl?.deleteProgram(this.program.handle);
    this.program = this.gl = null;
  }
  private sampling(gl: WebGL2RenderingContext, filter: number): void {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  private texture(
    gl: WebGL2RenderingContext,
    inner: number,
    format: number,
    data: Uint8Array,
    size: number,
    filter: number,
  ) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, size, size, 0, format, gl.UNSIGNED_BYTE, data);
    this.sampling(gl, filter);
    return t;
  }

  add(p: GroundPixels): void {
    const gl = this.gl;
    const bounds = groundTileBounds(p.id);
    if (!gl || !bounds || gl.isContextLost()) return;
    this.drop(p.id);
    this.tiles.set(p.id, {
      bounds,
      relief: this.texture(gl, gl.RGBA8, gl.RGBA, p.relief, GROUND_TILE_SIZE, gl.LINEAR),
      seabed: this.texture(gl, gl.R8UI, gl.RED_INTEGER, p.seabed, GROUND_TILE_SIZE, gl.NEAREST),
    });
    this.map?.triggerRepaint();
  }
  drop(id: GroundTileId): void {
    const t = this.tiles.get(id);
    if (!t) return;
    this.gl?.deleteTexture(t.relief);
    this.gl?.deleteTexture(t.seabed);
    this.tiles.delete(id);
  }
  setTheme(t: MapTokens): void {
    const sea = parseColour(t.sea);
    const ink = parseColour(t.contour);
    this.theme = { sea, ink, coast: parseColour(t.coast), deep: mixColour(sea, ink, t.night ? 0.5 : 0.42) };
    this.map?.triggerRepaint();
  }
  show(o: { readonly ownBase: boolean; readonly colour: Colour; readonly enclosed: boolean }): void {
    this.enclosed = o.enclosed;
    this.ownBase = o.ownBase;
    this.colour = o.colour;
    this.map?.triggerRepaint();
  }

  private draw(gl: WebGL2RenderingContext, o: CustomRenderMethodInput, mode: 0 | 1 | 2 | 3): void {
    const [p, map, theme] = [this.program, this.map, this.theme];
    if (!p || !map || !theme) return;
    gl.useProgram(p.handle);
    gl.bindVertexArray(this.quad);
    blendOnWater(gl);
    // The own base replaces what is there: over land it leaves the canvas transparent again.
    if (mode === 0) gl.disable(gl.BLEND);
    const ratio = gl.drawingBufferWidth / map.getContainer().clientWidth;
    const centre = map.getCenter();
    const at = map.project([Math.round(centre.lng * 2) / 2, Math.round(centre.lat * 2) / 2]);
    gl.uniform1i(p.at('u_mode'), mode);
    gl.uniform1f(p.at('u_ratio'), ratio);
    gl.uniform1f(p.at('u_height'), gl.drawingBufferHeight);
    gl.uniform2f(p.at('u_origin'), at.x, at.y);
    gl.uniform3f(p.at('u_sea'), ...theme.sea);
    gl.uniform3f(p.at('u_deep'), ...theme.deep);
    gl.uniform3f(p.at('u_coast'), ...theme.coast);
    gl.uniform3f(p.at('u_ink'), ...theme.ink);
    gl.uniform1i(p.at('u_relief'), 0);
    gl.uniform1i(p.at('u_seabed'), 1);
    gl.uniform1i(p.at('u_symbols'), 2);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.symbols);
    const view = map.getBounds();
    const list = [...this.tiles]
      .filter(
        ([, t]) =>
          t.bounds.west < view.getEast() &&
          t.bounds.east > view.getWest() &&
          t.bounds.south < view.getNorth() &&
          t.bounds.north > view.getSouth(),
      )
      .sort(([a], [b]) => (a < b ? 1 : -1)); // "1_..." before "0_...": fine tiles on top
    if (mode === 0) {
      // Open sea where no tile exists.
      const e = 0.5;
      this.square(
        gl,
        o,
        p,
        {
          west: view.getWest() - e,
          east: view.getEast() + e,
          north: view.getNorth() + e,
          south: view.getSouth() - e,
        },
        this.blank!,
        null,
      );
    }
    for (const [, t] of list) this.square(gl, o, p, t.bounds, t.relief, t.seabed);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
  private square(
    gl: WebGL2RenderingContext,
    o: CustomRenderMethodInput,
    p: Program,
    b: Bounds,
    relief: WebGLTexture,
    seabed: WebGLTexture | null,
  ): void {
    const [x0, x1, y0, y1] = [mercatorX(b.west), mercatorX(b.east), mercatorY(b.north), mercatorY(b.south)];
    const anchor = anchorAt((x0 + x1) / 2, (y0 + y1) / 2, 11);
    const [tx, ty] = toTile(anchor, x0, y0);
    const [ux, uy] = toTile(anchor, x1, y1);
    gl.uniformMatrix4fv(p.at('u_matrix'), false, anchorMatrix(o, anchor));
    gl.uniform4f(p.at('u_rect'), tx, ty, ux - tx, uy - ty);
    gl.uniform1f(p.at('u_bend'), mercatorBend(b.north, b.south));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, relief);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, seabed);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
