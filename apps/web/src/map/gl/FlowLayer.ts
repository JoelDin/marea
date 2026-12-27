import {
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import { type LatLon, inverseMercatorY, mercatorY } from '@marea/shared';
import { type NodeField, sampleField } from '../model/cells.ts';
import { type Rgb, parseColour } from '../style/palette.ts';
import { type Program, anchorAt, anchorMatrix, blendOnWater, createProgram, TILE_UNITS } from './program.ts';

export const MAX_PARTICLES = 2000;
/** CSS pixels per second for a current of 1 m/s. In proportion, so a strong tide looks strong. */
const PIXELS_PER_MS = 70;
const TAIL = 12;
const LIFE_S = 5;

const VERTEX = `#version 300 es
layout(location=0) in vec2 a_corner;
layout(location=1) in vec4 a_particle;
layout(location=2) in float a_alpha;
uniform mat4 u_matrix;
uniform vec2 u_screen;
out float v_along;
out float v_alpha;
void main() {
  vec4 head = u_matrix * vec4(a_particle.xy, 0.0, 1.0);
  vec2 dir = a_particle.zw;
  float len = length(dir);
  vec2 unit = len > 0.0 ? dir / len : vec2(1.0, 0.0);
  vec2 px = -dir * a_corner.x + vec2(-unit.y, unit.x) * (a_corner.y - 0.5) * 2.2;
  v_along = a_corner.x;
  v_alpha = a_alpha;
  gl_Position = vec4(head.xy / head.w + vec2(px.x, -px.y) * 2.0 / u_screen, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision mediump float;
uniform vec3 u_colour;
in float v_along;
in float v_alpha;
out vec4 colour;
void main() {
  float a = v_alpha * (1.0 - v_along * 0.85);
  colour = vec4(u_colour * a, a);
}`;

/**
 * Current as moving strokes. A few multiplications per particle on the page cost less than a tenth of a
 * millisecond, and nothing has to be rebuilt after a lost context. Strokes start only where the model has data and
 * the water is open: not in inner rías or harbours, which a 9 km cell cannot see.
 */
export class FlowLayer implements CustomLayerInterface {
  readonly id = 'flow';
  readonly type = 'custom';
  private map: MapLibreMap | null = null;
  private program: Program | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffer: WebGLBuffer | null = null;
  private field: NodeField | null = null;
  private colour: Rgb = [0, 0, 0];
  private running = false;
  private last = 0;
  private count = 0;
  /** Mercator x and y, age, life. */
  private readonly state = new Float64Array(MAX_PARTICLES * 4);
  private readonly out = new Float32Array(MAX_PARTICLES * 5);
  private readonly uv = [0, 0];
  private readonly open: (p: LatLon) => boolean;

  constructor(open: (p: LatLon) => boolean) {
    this.open = open;
  }
  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map;
    this.program = createProgram(gl, VERTEX, FRAGMENT);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.out.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 20, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
  }
  onRemove(_map: MapLibreMap, gl: WebGL2RenderingContext): void {
    gl.deleteBuffer(this.buffer);
    gl.deleteVertexArray(this.vao);
    if (this.program) gl.deleteProgram(this.program.handle);
    this.map = this.program = null;
  }
  lose(): void {
    this.map = this.program = null;
  }
  setColour(hex: string): void {
    this.colour = parseColour(hex);
  }
  setField(field: NodeField | null): void {
    this.field = field;
  }
  run(on: boolean): void {
    if (on === this.running) return;
    this.running = on;
    this.last = 0;
    if (on) this.scatter();
    this.map?.triggerRepaint();
  }
  /** After the view changes: spread again, with ages mixed so that they do not all fade together. */
  scatter(): void {
    const map = this.map;
    if (!map) return;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    this.count = Math.min(MAX_PARTICLES, Math.round((w * h) / 420));
    for (let i = 0; i < this.count; i++) this.spawn(i, Math.random() * LIFE_S);
  }
  private spawn(i: number, age: number): void {
    const b = this.map!.getBounds();
    const [n, s] = [mercatorY(b.getNorth()), mercatorY(b.getSouth())];
    const lon = b.getWest() + Math.random() * (b.getEast() - b.getWest());
    this.state[i * 4] = (lon + 180) / 360;
    this.state[i * 4 + 1] = n + Math.random() * (s - n);
    this.state[i * 4 + 2] = age;
    this.state[i * 4 + 3] = LIFE_S * (0.7 + Math.random() * 0.6);
  }

  render(gl: WebGL2RenderingContext, o: CustomRenderMethodInput): void {
    const [map, p, field] = [this.map, this.program, this.field];
    if (!map || !p || !field || !this.running) return;
    const now = performance.now();
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const world = 512 * 2 ** map.getZoom();
    const c = map.getCenter();
    const anchor = anchorAt(
      (c.lng + 180) / 360,
      mercatorY(c.lat),
      Math.min(14, Math.max(0, Math.floor(map.getZoom()))),
    );
    const n = 2 ** anchor.z;
    let drawn = 0;
    for (let i = 0; i < this.count; i++) {
      const k = i * 4;
      const age = (this.state[k + 2]! += dt);
      const life = this.state[k + 3]!;
      if (age > life) this.spawn(i, 0);
      const [x, y] = [this.state[k]!, this.state[k + 1]!];
      const at = { lat: inverseMercatorY(y), lon: x * 360 - 180 };
      if (!sampleField(field, at, this.uv) || !this.open(at)) {
        // Dead places are left at once, or whole bands of the sea would thin out.
        this.state[k + 2] = life;
        continue;
      }
      const vx = this.uv[0]! * PIXELS_PER_MS;
      const vy = -this.uv[1]! * PIXELS_PER_MS;
      this.state[k] = x + (vx * dt) / world;
      this.state[k + 1] = y + (vy * dt) / world;
      const speed = Math.hypot(vx, vy);
      const length = Math.min(TAIL, 5 + speed * 0.6);
      const q = drawn++ * 5;
      this.out[q] = (x * n - anchor.x) * TILE_UNITS;
      this.out[q + 1] = (y * n - anchor.y) * TILE_UNITS;
      this.out[q + 2] = speed > 0 ? (vx / speed) * length : 0;
      this.out[q + 3] = speed > 0 ? (vy / speed) * length : 0;
      this.out[q + 4] = Math.min(1, age * 2, Math.max(0, life - age) * 2);
    }
    gl.useProgram(p.handle);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.out, 0, drawn * 5);
    blendOnWater(gl);
    gl.uniformMatrix4fv(p.at('u_matrix'), false, anchorMatrix(o, anchor));
    gl.uniform2f(p.at('u_screen'), w, h);
    gl.uniform3f(p.at('u_colour'), ...this.colour);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drawn);
    gl.bindVertexArray(null);
    if (!document.hidden) map.triggerRepaint();
  }
}
