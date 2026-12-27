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
 * DESIGN.md 3.3. Amounts are blended between the two hours; flags are read with texelFetch in both hours and the
 * less safe one wins. Patterns are measured in CSS pixels and tied to a point of the map, so they do not slide
 * under the coast while panning.
 */
export const SCORE_FRAGMENT = `#version 300 es
precision highp float;
precision highp usampler2D;
uniform sampler2D u_valuesA;
uniform sampler2D u_valuesB;
uniform usampler2D u_flagsA;
uniform usampler2D u_flagsB;
uniform sampler2D u_palette;
uniform float u_mix;
uniform float u_ratio;
uniform vec2 u_origin;
uniform float u_height;
uniform float u_tint;
uniform float u_low;
uniform bool u_boat;
uniform vec3 u_dot;
uniform vec3 u_danger;
uniform vec3 u_unknown;
in vec2 v_a;
in vec2 v_b;
out vec4 colour;

bool within(vec2 uv) { return all(greaterThanEqual(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))); }
// x score, y confidence (0..1), z valid
vec3 values(vec2 a, vec2 b) {
  bool inA = within(a), inB = within(b);
  vec3 va = inA ? texture(u_valuesA, a).rgb : vec3(0.0);
  vec3 vb = inB ? texture(u_valuesB, b).rgb : vec3(0.0);
  float m = inA && inB ? u_mix : (inB ? 1.0 : 0.0);
  vec3 v = mix(va, vb, m);
  return vec3(v.xy / max(v.z, 0.004), v.z);
}
uint flagAt(usampler2D s, vec2 uv) {
  return within(uv) ? texelFetch(s, ivec2(uv * vec2(textureSize(s, 0))), 0).r : 0u;
}
// x safety (the worse hour), y out of reach, z not recommended
uvec3 flags(vec2 a, vec2 b) {
  uint fa = flagAt(u_flagsA, a), fb = flagAt(u_flagsB, b), any = fa | fb;
  return uvec3(max((fa >> 4) & 3u, (fb >> 4) & 3u), (any >> 6) & 1u, (any >> 7) & 1u);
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
  uvec3 f = flags(v_a, v_b);
  if (f.x >= 2u) {
    if (f.y == 1u && !u_boat) discard;
    float across = (px.x + px.y) * 0.70710678;
    float along = (px.x - px.y) * 0.70710678;
    float a = line(across, u_boat ? 14.0 : 8.0, 2.5) * (u_boat ? 0.5 : 1.0);
    vec3 c = u_danger;
    if (f.x == 2u) {
      a *= step(mod(along, 12.0), 6.0);
      c = u_unknown;
    }
    if (a <= 0.0) discard;
    colour = vec4(c * a, a);
    return;
  }
  vec3 v = values(v_a, v_b);
  if (u_tint <= 0.0 || v.z < 0.5) discard;
  vec4 tint = vec4(texture(u_palette, vec2(v.x * (255.0 / 256.0) + 0.5 / 256.0, 0.5)).rgb, u_tint);
  if (f.y == 1u) {
    tint.a *= 0.25;
  } else if (f.z == 0u) {
    // The dot nearest to this pixel, judged by the index at its centre: dots are whole or absent.
    float row = floor(px.y / 8.66);
    vec2 centre = vec2((floor(px.x / 10.0 - 0.5 * mod(row, 2.0)) + 0.5 + 0.5 * mod(row, 2.0)) * 10.0, (row + 0.5) * 8.66);
    vec2 away = (centre - px) * u_ratio;
    float d = length(centre - px);
    if (d < 2.8) {
      vec3 at = values(v_a + dax * away.x - day * away.y, v_b + dbx * away.x - dby * away.y);
      float radius = at.z < 0.5 || at.x < 0.595 ? 0.0 : at.x < 0.745 ? 1.2 : 2.2;
      float soft = 0.5 / u_ratio;
      tint.rgb = mix(tint.rgb, u_dot, radius > 0.0 ? 1.0 - smoothstep(radius - soft, radius + soft, d) : 0.0);
    }
  }
  if (v.y < u_low) tint.a *= line(px.y, 10.0, 5.0);
  colour = vec4(tint.rgb * tint.a, tint.a);
}`;
