import { type CustomRenderMethodInput } from 'maplibre-gl';

export interface Program {
  readonly handle: WebGLProgram;
  readonly at: (uniform: string) => WebGLUniformLocation | null;
}
/** Throws with the compiler's text: a broken shader is a bug, never a state to hide. */
export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const compile = (type: number, source: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, vertex);
  const fs = compile(gl.FRAGMENT_SHADER, fragment);
  const handle = gl.createProgram();
  gl.attachShader(handle, vs);
  gl.attachShader(handle, fs);
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(
      [gl.getProgramInfoLog(handle), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].join('\n'),
    );
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  const known = new Map<string, WebGLUniformLocation | null>();
  return {
    handle,
    at: (name) => {
      let u = known.get(name);
      if (u === undefined) known.set(name, (u = gl.getUniformLocation(handle, name)));
      return u;
    },
  };
}

/** A unit square, 0..1, as a strip. Attribute 0. */
export function createQuad(gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return vao;
}

/** Units across one tile in MapLibre's tile matrices. */
export const TILE_UNITS = 8192;
export interface Anchor {
  readonly z: number;
  readonly x: number;
  readonly y: number;
}
/**
 * World positions in 0..1 need more digits than the graphics card keeps, and shake when zoomed in. So every
 * drawing is placed inside a nearby tile, whose matrix MapLibre computes in double precision.
 */
export function anchorAt(mercatorX: number, mercatorY: number, z: number): Anchor {
  const n = 2 ** z;
  return { z, x: Math.floor(mercatorX * n), y: Math.floor(mercatorY * n) };
}
export const toTile = (a: Anchor, mercatorX: number, mercatorY: number): readonly [number, number] => {
  const n = 2 ** a.z;
  return [(mercatorX * n - a.x) * TILE_UNITS, (mercatorY * n - a.y) * TILE_UNITS];
};
export const anchorMatrix = (o: CustomRenderMethodInput, a: Anchor): Float32Array =>
  new Float32Array(o.getProjectionData({ tileID: { wrap: 0, canonical: a } }).mainMatrix);

/**
 * The map draws the sea over a transparent canvas, so its alpha channel says where water is. Colour layers
 * are multiplied by it: they end exactly at the drawn coast, whatever the size of their own cells.
 */
export function blendOnWater(gl: WebGL2RenderingContext): void {
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.FUNC_ADD);
  gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.CULL_FACE);
  gl.colorMask(true, true, true, true);
}
