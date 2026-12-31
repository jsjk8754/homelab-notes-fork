import { program, target, texture, use } from './gl.js';

const screen = /* glsl */`#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}
`;
const head = /* glsl */`#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D uSource;
// Anything that is not a plain number stops here instead of spreading.
vec3 sound(vec3 c) { return dot(c, vec3(1.0)) < 2e5 ? c : vec3(0.0); }
`;

// Thirteen taps down, nine taps up. Weighting the first step by luminance
// keeps single bright points from flickering through the bloom.
const down = head + /* glsl */`
uniform vec2 uTexel;
uniform float uFirst;
vec3 s(float x, float y) { return sound(textureLod(uSource, uv + vec2(x, y) * uTexel, 0.0).rgb); }
float w(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * uFirst); }
void main() {
  vec3 a = s(-2., -2.), b = s(0., -2.), c = s(2., -2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.);
  vec3 g = s(-2., 2.), h = s(0., 2.), i = s(2., 2.);
  vec3 j = s(-1., -1.), k = s(1., -1.), l = s(-1., 1.), m = s(1., 1.);
  vec3 q0 = (j + k + l + m) * .25, q1 = (a + b + d + e) * .25, q2 = (b + c + e + f) * .25;
  vec3 q3 = (d + e + g + h) * .25, q4 = (e + f + h + i) * .25;
  float w0 = .5 * w(q0), w1 = .125 * w(q1), w2 = .125 * w(q2), w3 = .125 * w(q3), w4 = .125 * w(q4);
  color = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);
}
`;
const up = head + /* glsl */`
uniform vec2 uTexel;
uniform float uWeight;
vec3 s(float x, float y) { return textureLod(uSource, uv + vec2(x, y) * uTexel, 0.0).rgb; }
void main() {
  vec3 c = s(0., 0.) * 4.0 + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2.0
    + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.);
  color = vec4(c / 16.0 * uWeight, 1.0);
}
`;

// The air and the water behind the points, then exposure, grade and grain.
const finish = head + /* glsl */`
uniform sampler2D uBloom;
uniform vec2 uPixels;
uniform vec3 uEye, uRight, uUp, uForward, uSun;
uniform vec3 uZenith, uHorizon, uDeep, uShallow;
uniform vec4 uGrade;  // exposure, bloom, vignette, fade
uniform vec4 uAir;    // sun glow, shafts, surface sheen, time
uniform float uWaterline, uHaze;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.0), f.x), f.y);
}
vec3 sky(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-h * uHaze));
  float s = max(dot(d, uSun), 0.0);
  return c + uHorizon * (pow(s, uHaze * 1.1) * 1.2 + pow(s, uHaze * 8.7) * 2.4) * uAir.x;
}
vec3 air(vec3 d) {
  float time = uAir.w;
  // The lens itself can sit half in the pond.
  float lens = uEye.y + d.y * 1.6 - uWaterline + (noise(d.xz * 9.0 + time * .4) - .5) * .12;
  if (lens > 0.0) {
    if (d.y > -.002) return sky(d);
    float t = (uEye.y - uWaterline) / -d.y;
    vec2 x = uEye.xz + d.xz * t;
    float far = exp(-t * .012);
    vec2 slope = (vec2(noise(x * .7 + time * .5), noise(x * .7 + 9.0 - time * .45)) - .5) * .3 * far;
    vec3 r = reflect(d, normalize(vec3(slope.x, 1.0, slope.y)));
    float fresnel = .04 + .96 * pow(1.0 - clamp(-d.y, 0.0, 1.0), 5.0);
    return uDeep * .5 + sky(vec3(r.x, abs(r.y), r.z)) * fresnel * uAir.z;
  }
  float depth = max(uWaterline - uEye.y, 0.0);
  float look = d.y * .5 + .5;
  vec3 c = mix(uDeep, uShallow, pow(max(look, 0.0), 2.6) * exp(-depth * .012));
  // Shafts fan out from the bright patch where the light enters.
  vec3 s = normalize(vec3(uSun.x * .5, 1.0, uSun.z * .5));
  vec3 e = normalize(cross(s, vec3(0., 0., 1.))), f = cross(s, e);
  float a = atan(dot(d, e), dot(d, f)), rise = max(dot(d, s), 0.0);
  float beam = noise(vec2(a * 7.0 + time * .06, time * .11)) * noise(vec2(a * 17.0 - time * .09, 3.0));
  c += uShallow * beam * pow(rise, 2.2) * uAir.y * 2.4;
  c += uShallow * pow(rise, 14.0) * uAir.y * .9;
  return c;
}
void main() {
  vec2 p = uv * 2.0 - 1.0;
  vec3 d = normalize(uForward + uRight * p.x + uUp * p.y);
  // Slight colour fringing towards the corners, as in a fast lens.
  vec2 off = p * dot(p, p) * .0011;
  vec3 c = sound(vec3(textureLod(uSource, uv + off, 0.0).r, textureLod(uSource, uv, 0.0).g, textureLod(uSource, uv - off, 0.0).b));
  c += textureLod(uBloom, uv, 0.0).rgb * uGrade.y;
  c += air(d);
  c *= uGrade.x;
  float v = dot(p * vec2(.78, .92), p * vec2(.78, .92));
  c *= mix(1.0, 1.0 - smoothstep(.35, 1.7, v), uGrade.z);
  // Filmic shoulder with a little hue kept in the highlights.
  vec3 k = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  float peak = max(c.r, max(c.g, c.b)) + 1e-5;
  vec3 kept = c / peak * (peak * (2.51 * peak + .03) / (peak * (2.43 * peak + .59) + .14));
  c = clamp(mix(k, kept, .35), 0.0, 1.0) * uGrade.w;
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - .055, step(.0031308, c));
  float g = hash(gl_FragCoord.xy + fract(uAir.w) * 61.7);
  color = vec4(c + (g - .5) / 160.0, 1.0);
}
`;

export class Post {
  constructor(gl) {
    this.gl = gl;
    this.down = program(gl, screen, down);
    this.up = program(gl, screen, up);
    this.finish = program(gl, screen, finish);
    this.programs = [this.down, this.up, this.finish];
    this.empty = gl.createVertexArray();
    // Half floats hold the light. Eight-bit targets are the last resort.
    const float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    this.hdr = float
      ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
      : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    this.chain = [];
  }

  resize(width, height) {
    if (this.width === width && this.height === height) return;
    this.free();
    Object.assign(this, { width, height });
    this.scene = target(this.gl, width, height, { ...this.hdr, depth: true });
    let w = width, h = height;
    for (let i = 0; i < 6 && (!i || Math.min(w, h) > 12); i++) {
      w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
      this.chain.push(target(this.gl, w, h, this.hdr));
    }
  }

  free() {
    this.scene?.free();
    this.chain.forEach(t => t.free());
    this.chain = [];
  }

  pass(buffer, width, height) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  render(look, width, height) {
    const { gl, scene, chain } = this;
    gl.bindVertexArray(this.empty);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    let source = scene;
    for (const [i, level] of chain.entries()) {
      texture(gl, 0, source.tex);
      use(this.down, { uSource: 0, uTexel: [1 / source.width, 1 / source.height], uFirst: i ? 0 : 1 });
      this.pass(level.buffer, level.width, level.height);
      source = level;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = chain.length - 1; i > 0; i--) {
      texture(gl, 0, chain[i].tex);
      use(this.up, { uSource: 0, uTexel: [1 / chain[i].width, 1 / chain[i].height], uWeight: .82 });
      this.pass(chain[i - 1].buffer, chain[i - 1].width, chain[i - 1].height);
    }
    gl.disable(gl.BLEND);
    texture(gl, 0, scene.tex);
    texture(gl, 1, chain[0].tex);
    use(this.finish, { uSource: 0, uBloom: 1, uPixels: [width, height], ...look });
    this.pass(null, width, height);
  }
}
