import {
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import { mercatorX, mercatorY } from '@marea/shared';
import { type NodeField, fieldBounds, spread } from '../model/cells.ts';
import { mercatorBend } from './GroundLayer.ts';
import {
  type Program,
  anchorAt,
  anchorMatrix,
  blendOnWater,
  createProgram,
  createQuad,
  toTile,
} from './program.ts';

/** The sea is most of the map: at full strength it would outshine everything on it. */
export const TEMPERATURE_STRENGTH = 0.45;

const VERTEX = `#version 300 es
layout(location=0) in vec2 a_pos;
uniform mat4 u_matrix;
uniform vec4 u_rect;
out vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = u_matrix * vec4(u_rect.xy + a_pos * u_rect.zw, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_field;
uniform sampler2D u_palette;
uniform float u_bend;
in vec2 v_uv;
out vec4 colour;
void main() {
  vec2 v = texture(u_field, vec2(v_uv.x, v_uv.y + u_bend * v_uv.y * (1.0 - v_uv.y))).rg;
  if (v.y < 0.5) discard;
  float at = v.x / v.y;
  colour = vec4(texture(u_palette, vec2(at * (255.0 / 256.0) + 0.5 / 256.0, 0.5)).rgb * ${TEMPERATURE_STRENGTH}, ${TEMPERATURE_STRENGTH});
}`;

/** Whole degrees around the values, with a whole one in the middle: at least four, or nothing would look like a lot. */
export function temperatureRange(values: Float32Array): readonly [low: number, high: number] | null {
  let [low, high] = [Infinity, -Infinity];
  for (const v of values) {
    if (v < low) low = v;
    if (v > high) high = v;
  }
  if (low > high) return null;
  const middle = Math.round((low + high) / 2);
  const reach = Math.max(2, Math.ceil(Math.max(high - middle, middle - low)));
  return [middle - reach, middle + reach];
}

/** Sea temperature between model nodes. Smooth because the data are: one value every 9 km, never sharpened. */
export class FieldLayer implements CustomLayerInterface {
  readonly id = 'field';
  readonly type = 'custom';
  private gl: WebGL2RenderingContext | null = null;
  private map: MapLibreMap | null = null;
  private program: Program | null = null;
  private quad: WebGLVertexArrayObject | null = null;
  private texture: WebGLTexture | null = null;
  private palette: WebGLTexture | null = null;
  private field: NodeField | null = null;
  private colours: Uint8Array | null = null;

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map;
    this.gl = gl;
    this.program = createProgram(gl, VERTEX, FRAGMENT);
    this.quad = createQuad(gl);
    this.texture = gl.createTexture();
    this.palette = gl.createTexture();
    if (this.colours) this.setPalette(this.colours);
    if (this.field) this.set(this.field);
  }
  onRemove(_map: MapLibreMap, gl: WebGL2RenderingContext): void {
    gl.deleteTexture(this.texture);
    gl.deleteTexture(this.palette);
    if (this.program) gl.deleteProgram(this.program.handle);
    this.gl = this.map = this.program = null;
  }
  lose(): void {
    this.gl = this.map = this.program = null;
  }
  private put(
    texture: WebGLTexture | null,
    inner: number,
    format: number,
    w: number,
    h: number,
    data: Uint8Array,
  ): void {
    const gl = this.gl!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.UNSIGNED_BYTE, data);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    this.map?.triggerRepaint();
  }
  setPalette(rgba: Uint8Array): void {
    this.colours = rgba;
    if (this.gl) this.put(this.palette, this.gl.RGBA8, this.gl.RGBA, rgba.length / 4, 1, rgba);
  }
  set(field: NodeField | null): void {
    this.field = field;
    if (!field) this.map?.triggerRepaint();
    if (!field || !this.gl) return;
    const [low, high] = temperatureRange(field.values[0]!) ?? [0, 1];
    const values = spread(field.values[0]!, field.cols);
    const data = new Uint8Array(values.length * 2);
    values.forEach((v, i) => {
      if (Number.isNaN(v)) return;
      data[i * 2] = Math.round(Math.min(1, Math.max(0, (v - low) / (high - low))) * 255);
      data[i * 2 + 1] = 255;
    });
    this.put(this.texture, this.gl.RG8, this.gl.RG, field.cols, field.rows, data);
  }
  render(gl: WebGL2RenderingContext, o: CustomRenderMethodInput): void {
    const p = this.program;
    if (!p || !this.field) return;
    const b = fieldBounds(this.field);
    const [x0, x1, y0, y1] = [mercatorX(b.west), mercatorX(b.east), mercatorY(b.north), mercatorY(b.south)];
    const anchor = anchorAt((x0 + x1) / 2, (y0 + y1) / 2, 8);
    const [tx, ty] = toTile(anchor, x0, y0);
    const [ux, uy] = toTile(anchor, x1, y1);
    gl.useProgram(p.handle);
    gl.bindVertexArray(this.quad);
    blendOnWater(gl);
    gl.uniformMatrix4fv(p.at('u_matrix'), false, anchorMatrix(o, anchor));
    gl.uniform4f(p.at('u_rect'), tx, ty, ux - tx, uy - ty);
    gl.uniform1f(p.at('u_bend'), mercatorBend(b.north, b.south));
    gl.uniform1i(p.at('u_field'), 0);
    gl.uniform1i(p.at('u_palette'), 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.palette);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }
}
