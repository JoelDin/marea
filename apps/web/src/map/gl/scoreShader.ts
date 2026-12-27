export const SCORE_VERTEX = `#version 300 es
layout(location=0) in vec2 a_pos;
uniform mat4 u_matrix;
uniform vec4 u_rect;
uniform vec4 u_uvA;
uniform vec4 u_uvB;
out vec2 v_a;
out vec2 v_b;
void main() {
  v_a = u_uvA.xy + a_pos * u_uvA.zw;
  v_b = u_uvB.xy + a_pos * u_uvB.zw;
  gl_Position = u_matrix * vec4(u_rect.xy + a_pos * u_rect.zw, 0.0, 1.0);
}`;

/**
 * DESIGN.md 3.3. Amounts are blended between the two hours; of the facts of a cell (see `maskFrame`) the less safe
 * hour wins. A fact is 0 or 1 per cell and is read through a quadratic B-spline, whose level lines are smooth curves
 * instead of the edges of the cells. Its weight on its own cell is never under a quarter, corners included: a fact
 * that counts from COVER up fills at least its whole cell, so danger and closed water can only grow, never shrink.
 * Patterns are measured in CSS pixels and tied to a point of the map, so they do not slide while panning.
 */
export const COVER = 0.24;
export const SCORE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_valuesA;
uniform sampler2D u_valuesB;
uniform sampler2D u_masksA;
uniform sampler2D u_masksB;
uniform sampler2D u_palette;
uniform float u_mix;
uniform float u_ratio;
uniform vec2 u_origin;
uniform float u_height;
uniform float u_tint;
uniform bool u_boat;
uniform vec3 u_dot;
uniform vec3 u_danger;
uniform vec3 u_unknown;
in vec2 v_a;
in vec2 v_b;
out vec4 colour;
const float COVER = ${COVER};
const float ROW = 9.0;

bool within(vec2 uv) { return all(greaterThanEqual(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))); }
// x score, y low confidence, z valid, w no dots
vec4 values(vec2 a, vec2 b) {
  bool inA = within(a), inB = within(b);
  vec4 va = inA ? textureLod(u_valuesA, a, 0.0) : vec4(0.0);
  vec4 vb = inB && u_mix > 0.0 ? textureLod(u_valuesB, b, 0.0) : vec4(0.0);
  vec4 v = !inB ? va : !inA ? textureLod(u_valuesB, b, 0.0) : mix(va, vb, u_mix);
  return vec4(v.xy / max(v.z, 0.004), v.z, v.w);
}
// Nine cells in four readings: the card already blends each pair.
vec4 smoothed(sampler2D s, vec2 uv) {
  vec2 size = vec2(textureSize(s, 0));
  vec2 p = uv * size;
  vec2 c = floor(p) + 0.5;
  vec2 f = p - c;
  vec2 before = 0.5 * (0.5 - f) * (0.5 - f), after = 0.5 * (0.5 + f) * (0.5 + f), own = 0.5 * (0.75 - f * f);
  vec2 low = before + own, high = after + own;
  vec2 p0 = (c - 1.0 + own / low) / size, p1 = (c + after / high) / size;
  return low.y * (low.x * textureLod(s, p0, 0.0) + high.x * textureLod(s, vec2(p1.x, p0.y), 0.0))
    + high.y * (low.x * textureLod(s, vec2(p0.x, p1.y), 0.0) + high.x * textureLod(s, p1, 0.0));
}
// x no index here, y out of reach, z danger, w safety unknown; the last two only where they are hatched
vec4 masks(vec2 a, vec2 b) {
  vec4 ma = within(a) ? smoothed(u_masksA, a) : vec4(0.0);
  return within(b) && (u_mix > 0.0 || !within(a)) ? max(ma, smoothed(u_masksB, b)) : ma;
}
float line(float at, float period, float width) {
  float d = abs(mod(at, period) - 0.5 * period);
  float soft = 0.5 / u_ratio;
  return 1.0 - smoothstep(0.5 * width - soft, 0.5 * width + soft, d);
}
void main() {
  // Outside any branch: derivatives are undefined after a pixel's neighbour has left.
  vec2 dax = dFdx(v_a), day = dFdy(v_a), dbx = dFdx(v_b), dby = dFdy(v_b);
  vec2 px = vec2(gl_FragCoord.x, u_height - gl_FragCoord.y) / u_ratio - u_origin;
  vec4 m = masks(v_a, v_b);
  vec4 v = values(v_a, v_b);
  // How much each changes from this pixel to the next: edges are one pixel soft at any zoom.
  vec4 wide = max(fwidth(m), vec4(1e-4));
  float wideValid = max(fwidth(v.z), 1e-4);
  // 1 in the whole cell and just outside; the soft pixel is outside it.
  vec4 has = clamp((m - COVER) / wide + 1.0, 0.0, 1.0);
  float bad = max(has.z, has.w);

  vec4 marks = vec4(0.0);
  if (bad > 0.0) {
    float across = (px.x + px.y) * 0.70710678;
    float along = (px.x - px.y) * 0.70710678;
    float a = line(across, u_boat ? 14.0 : 8.0, 2.5) * (u_boat ? 0.5 : 1.0);
    bool danger = has.z > 0.0;
    if (!danger) a *= step(mod(along, 12.0), 6.0);
    a *= danger ? has.z : has.w;
    marks = vec4((danger ? u_danger : u_unknown) * a, a);
  }

  float valid = clamp((v.z - 0.5) / wideValid + 0.5, 0.0, 1.0);
  vec4 tint = vec4(0.0);
  if (u_tint > 0.0 && valid > 0.0 && bad < 1.0) {
    float far = clamp((m.y - 0.5) / (wide.y * 1.5) + 0.5, 0.0, 1.0);
    // Beside water without an index the pale tint fades away before it; the strip of the coast just ends.
    float open = mix(1.0 - has.x, 1.0 - smoothstep(0.0, COVER, m.x), far);
    float a = u_tint * valid * open * (1.0 - bad) * mix(1.0, 0.25, far);
    vec3 c = textureLod(u_palette, vec2(v.x * (255.0 / 256.0) + 0.5 / 256.0, 0.5), 0.0).rgb;
    // The dot nearest to this pixel, judged by what its centre says: dots are whole or absent.
    float row = floor(px.y / ROW);
    float shift = 0.5 * mod(row, 2.0);
    vec2 centre = vec2((floor(px.x / 10.0 - shift) + 0.5 + shift) * 10.0, (row + 0.5) * ROW);
    vec2 away = (centre - px) * u_ratio;
    float d = length(centre - px);
    if (d < 2.8) {
      vec2 ca = v_a + dax * away.x - day * away.y, cb = v_b + dbx * away.x - dby * away.y;
      vec4 at = values(ca, cb);
      vec4 here = masks(ca, cb);
      bool good = at.z > 0.6 && at.w < 0.5 && here.y < 0.4 && max(here.x, max(here.z, here.w)) < 0.12;
      float radius = !good || at.x < 0.595 ? 0.0 : at.x < 0.745 ? 1.2 : 2.2;
      float soft = 0.5 / u_ratio;
      c = mix(c, u_dot, radius > 0.0 ? 1.0 - smoothstep(radius - soft, radius + soft, d) : 0.0);
    }
    // Low confidence: a gap between every two rows of dots, which opens little by little.
    // Out of reach they are only a hint: over the pale tint they would be the strongest drawing of the map.
    float gap = 3.4 * smoothstep(0.0, 0.5, v.y);
    if (gap > 0.0) a *= 1.0 - line(px.y + 0.5 * ROW, ROW, gap) * min(1.0, gap) * mix(1.0, 0.5, far);
    tint = vec4(c * a, a);
  }
  colour = marks + tint * (1.0 - marks.a);
  if (colour.a <= 0.0) discard;
}`;
