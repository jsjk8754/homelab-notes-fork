// One pool of points runs through three programs. `simulate` moves and lights
// every point on the GPU (transform feedback), `draw` splats them into an HDR
// target, and post.js turns that light into the final picture.

export const KIND = { still: 0, bone: 1, quill: 2, water: 3, fish: 4, drift: 5, net: 6, ray: 7, splash: 8, lattice: 9 };
export const packKind = (kind, id = 0) => kind * 4096 + id;

const common = /* glsl */`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
const float TAU = 6.2831853;

uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(uint a, uint b) { return vec3(pcg(uvec3(a, b, 7u)) >> 8u) / 16777216.0; }
`;

export const simulateVertex = common + /* glsl */`
layout(location = 0) in vec4 placeA;    // local position, kind * 4096 + id
layout(location = 1) in vec4 normalA;   // normal, reach of the strand
layout(location = 2) in vec4 tangentA;  // strand direction, flex
layout(location = 3) in vec4 pigmentA;  // rgb, energy
layout(location = 4) in vec4 finishA;   // size, structural colour, solidity, gloss
layout(location = 5) in vec4 placeB;
layout(location = 6) in vec4 normalB;
layout(location = 7) in vec4 tangentB;
layout(location = 8) in vec4 pigmentB;
layout(location = 9) in vec4 finishB;
layout(location = 10) in vec4 position; // world position, size
layout(location = 11) in vec4 velocity; // world velocity, heat

uniform sampler2D uRig;
uniform float uTime, uDt, uMix, uTurbulence, uRate, uLoose, uEmber;
uniform vec3 uEye, uKey, uRim, uSheen;
uniform vec4 uRayOrigin, uRayDirection, uDrag; // reach, press, heat
uniform vec4 uShock[4];                        // origin, age
uniform vec4 uRipple[8];                       // x, z, age, strength
uniform vec4 uSwell;                           // amplitude, scale, speed, clear distance
uniform vec4 uBox, uCurrent;                   // drift volume, stream velocity
uniform vec4 uNet;                             // fine mesh, belly, centre height, light
uniform vec4 uSplash;                          // progress, height, radius, light
uniform vec4 uGlow;                            // per-act dials

out vec4 oPosition;
out vec4 oVelocity;
out vec4 oStrand;
flat out uvec2 oLight;

struct Point { vec3 p; vec3 n; vec3 t; float gain; float warm; };

vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 rig(int row, int column) { return texelFetch(uRig, ivec2(column, row), 0); }

// Divergence-free swirls: a cheap stand-in for curl noise.
vec3 swirl(vec3 p) { return vec3(sin(p.z) + cos(p.y), sin(p.x) + cos(p.z), sin(p.y) + cos(p.x)); }
vec3 flow(vec3 p, float t) {
  vec3 q = p + vec3(.13, .31, .17) * t;
  vec3 a = swirl(q);
  return .5 * a + .27 * swirl(q * 2.07 + a * .8 + 1.7) + .12 * swirl(q * 4.3 - a + t * .4);
}

// Height and slope of the pond: a slow swell plus rings from drops and touches.
vec3 pond(vec2 x) {
  float h = 0.0;
  vec2 g = vec2(0.0);
  float amp = uSwell.x, k = uSwell.y;
  vec2 dir = vec2(.83, .56);
  for (int i = 0; i < 4; i++) {
    float phase = dot(dir, x) * k + uTime * uSwell.z * sqrt(k) + float(i) * 1.7;
    h += amp * sin(phase);
    g += amp * k * cos(phase) * dir;
    dir = mat2(.36, .93, -.93, .36) * dir;
    k *= 1.83; amp *= .52;
  }
  for (int i = 0; i < 8; i++) {
    vec4 r = uRipple[i];
    if (r.w <= 0.0) continue;
    vec2 d = x - r.xy;
    float l = length(d) + 1e-3, front = l - r.z * 5.2;
    float width = 1.5 + r.z * .85;
    float env = r.w * exp(-front * front / (width * width) - r.z * .62) / (1.0 + l * .07);
    float wave = front * 2.5;
    h += env * cos(wave);
    g -= env * 2.5 * sin(wave) * d / l;
  }
  return vec3(h, g);
}

Point place(vec4 a, vec3 n, vec3 t, float flex, vec3 rnd) {
  int code = int(a.w + .5), kind = code >> 12, id = code & 4095;
  Point o = Point(a.xyz, n, t, 1.0, 0.0);
  if (kind == 0) {
    // Lettering and other fixed sculpture breathes a little.
    o.p += flow(a.xyz * .32, uTime * .5) * flex * .22;
  } else if (kind == 1) {
    vec4 m = rig(id, 0), q = rig(id, 1);
    o.p = m.xyz + spin(q, a.xyz) * m.w;
    o.n = spin(q, n);
    o.t = spin(q, t);
    o.gain = rig(id, 2).x;
  } else if (kind == 2) {
    // A flight feather or covert. Along the shaft, across the vane, off the vane.
    vec4 root = rig(id, 0), axis = rig(id, 1), side = rig(id, 2), extra = rig(id, 3);
    vec3 up = cross(side.xyz, axis.xyz) * extra.y;
    float s = a.x;
    float droop = axis.w * s * s + .010 * sin(uTime * 2.3 + float(id) * 1.9 + s * 3.0) * s * s;
    o.p = root.xyz + axis.xyz * (s * root.w) + side.xyz * (a.y * side.w) + up * (a.z * extra.w + droop * root.w);
    vec3 along = normalize(axis.xyz + up * 2.0 * droop);
    vec3 lift = normalize(cross(side.xyz, along)) * extra.y;
    o.n = normalize(along * n.x + side.xyz * n.y + lift * n.z);
    o.t = normalize(along * t.x + side.xyz * t.y + lift * t.z);
    o.warm = extra.z;
    o.gain = extra.x;
  } else if (kind == 3) {
    vec3 w = pond(a.xz);
    o.p = vec3(a.x, a.y + w.x, a.z);
    o.n = normalize(vec3(-w.y, 1.0, -w.z));
    o.t = vec3(1.0, 0.0, 0.0);
    // Moonlit glints ride the slopes that face the eye.
    vec3 v = normalize(uEye - o.p);
    vec3 h = normalize(v + uKey);
    float glint = pow(max(dot(o.n, h), 0.0), 90.0);
    float crest = clamp(w.x * 2.2 + length(w.yz) * 1.9, 0.0, 1.6);
    o.gain = (.1 + crest * 1.35 + glint * 3.2) * smoothstep(uSwell.w * .25, uSwell.w + .1, length(uEye - o.p));
  } else if (kind == 4) {
    // A fish: the body wave grows towards the tail.
    vec4 m = rig(id, 0), q = rig(id, 1), s = rig(id, 2), c = rig(id, 3);
    vec3 l = a.xyz;
    float tail = 1.0 - smoothstep(-1.25, .55, l.x);
    float phase = s.x - l.x * 2.4;
    l.z += sin(phase) * tail * tail * s.y;
    vec3 ln = normalize(n + vec3(-cos(phase) * tail * s.y * 1.6, 0.0, 0.0));
    o.p = m.xyz + spin(q, l) * m.w;
    o.n = spin(q, ln);
    o.t = spin(q, t);
    o.gain = s.z;
    o.warm = s.w;
  } else if (kind == 5) {
    // Marine snow or night dust in an endless box around the eye.
    vec3 box = uBox.xyz;
    vec3 q = a.xyz * box + uCurrent.xyz * uTime * (.5 + rnd.x) + flow(a.xyz * 9.0, uTime * .22) * .8;
    q = (fract((q - uEye) / box + .5) - .5) * box;
    vec3 e = abs(q) / box * 2.0;
    o.p = uEye + q;
    o.n = normalize(uEye - o.p);
    float edge = max(e.x, max(e.y, e.z));
    o.gain = (1.0 - smoothstep(.72, .98, edge)) * smoothstep(1.2, 4.0, length(q))
      * (.55 + .45 * sin(uTime * (.4 + rnd.y) + rnd.z * TAU));
  } else if (kind == 6) {
    // A hanging net. It bellies in the current around whatever it holds.
    vec2 g = a.xy;
    float belly = uNet.y * (1.0 - .55 * dot(g, g) * .02);
    o.p = vec3(a.z + belly * .6 * cos(g.y * .16) * cos(g.x * .11)
      + .35 * sin(uTime * .9 + g.y * .5 + g.x * .3), g.y + uNet.z, g.x);
    o.p += flow(o.p * .2, uTime * .4) * .12;
    // The cords stretch where a page has run into them.
    float taut = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 m = rig(540 + i, 0);
      float push = rig(540 + i, 2).y;
      vec2 d = g - vec2(m.z, m.y - uNet.z);
      taut += push * exp(-dot(d, d) * .045);
    }
    o.p.x += taut * 2.6;
    o.warm = clamp(taut * .9, 0.0, 1.0);
    o.gain = uNet.w * (id > 0 ? uNet.x : 1.0) * (1.0 + taut * 1.4);
  } else if (kind == 7) {
    // Light travelling along a segment stored in the rig.
    vec4 from = rig(id, 0), to = rig(id, 1), look = rig(id, 2);
    float s = fract(a.x + uTime * look.x);
    vec3 d = to.xyz - from.xyz;
    o.p = from.xyz + d * s + (a.yyz * vec3(1.0, 1.0, 1.0)) * from.w;
    o.p += flow(o.p * .5, uTime) * look.y;
    o.t = normalize(d + 1e-4);
    o.n = normalize(uEye - o.p);
    float dash = look.w > 0.0 ? smoothstep(.35, .5, abs(fract(s * look.w) - .5) * 2.0) : 1.0;
    o.gain = look.z * dash * smoothstep(0.0, .04, s) * (1.0 - smoothstep(.96, 1.0, s));
  } else if (kind == 8) {
    // The crown of a dive: a ballistic sheet that opens and falls back.
    float u = clamp(uSplash.x * 1.35 - a.z * .35, 0.0, 1.0);
    float rise = 4.0 * u * (1.0 - u);
    float angle = a.x * TAU, reach = .25 + a.y;
    float radius = uSplash.z * (.35 + 1.9 * u * reach);
    float crown = 1.0 + .32 * sin(angle * 9.0 + a.z * 5.0) + .2 * sin(angle * 23.0);
    o.p = vec3(cos(angle) * radius, uSplash.y * rise * pow(max(a.y, 0.0), .7) * crown, sin(angle) * radius);
    o.p += flow(o.p * .35 + a.z * 4.0, uTime * .5) * u * 1.1;
    o.n = normalize(vec3(cos(angle), .6, sin(angle)));
    o.t = normalize(vec3(cos(angle) * .5, 1.0 - 2.0 * u, sin(angle) * .5));
    o.gain = uSplash.w * smoothstep(0.0, .06, u) * (1.0 - smoothstep(.72, 1.0, u)) * (.35 + rnd.x);
  } else {
    // The spongy keratin that makes a kingfisher blue, breathing.
    o.p = a.xyz + flow(a.xyz * .5, uTime * .35) * .06;
    o.gain = 1.0;
  }
  return o;
}

// Blue without blue pigment. The hue slides as the barb turns to the light.
vec3 structural(float mu) {
  mu = clamp(mu, 0.0, 1.0);
  vec3 c = mix(vec3(.20, .05, .95), vec3(.02, .09, .95), smoothstep(.0, .25, mu));
  c = mix(c, vec3(.0, .30, 1.0), smoothstep(.2, .52, mu));
  c = mix(c, vec3(.0, .60, 1.0), smoothstep(.48, .80, mu));
  return mix(c, vec3(.05, .90, .92), smoothstep(.80, 1.0, mu));
}

void main() {
  vec3 rnd = hash3(uint(gl_VertexID), 1u);
  vec3 rnd2 = hash3(uint(gl_VertexID), 2u);

  // Each point leaves in its own time, so a scene pours into the next one.
  float window = .52;
  float local = clamp((uMix - rnd.x * (1.0 - window)) / window, 0.0, 1.0);
  float m = local * local * local * (local * (local * 6.0 - 15.0) + 10.0);
  Point a = place(placeA, normalA.xyz, tangentA.xyz, tangentA.w, rnd);
  Point b = place(placeB, normalB.xyz, tangentB.xyz, tangentB.w, rnd);
  vec3 goal = mix(a.p, b.p, m);
  float transit = sin(3.14159265 * local);
  float distance = length(b.p - a.p);
  goal += flow(goal * .085 + rnd2 * .35, uTime * .7) * transit * min(uTurbulence, distance * .32);
  vec3 n = normalize(mix(a.n, b.n, m) + 1e-5);
  vec3 t = normalize(mix(a.t, b.t, m) + 1e-5);
  vec4 pigment = mix(pigmentA, pigmentB, m);
  vec4 finish = mix(finishA, finishB, m);
  float gain = mix(a.gain, b.gain, m);
  int kind = int((m < .5 ? placeA.w : placeB.w) + .5) >> 12;

  // Forces from the visitor: a wake along the pointer and shock rings.
  vec3 p = position.xyz, v = velocity.xyz;
  float heat = velocity.w * exp(-uDt * 1.9);
  vec3 kick = vec3(0.0);
  if (uRayDirection.w > .001) {
    vec3 q = p - uRayOrigin.xyz;
    float depth = max(dot(q, uRayDirection.xyz), 0.0);
    vec3 off = q - uRayDirection.xyz * depth;
    float l = length(off) + 1e-4;
    float reach = uRayOrigin.w * depth * (.55 + .9 * rnd2.x);
    float f = exp(-l * l / (reach * reach)) * uRayDirection.w;
    vec3 out3 = off / l;
    kick += (out3 * (1.0 + 1.4 * rnd.y) + cross(uRayDirection.xyz, out3) * (rnd2.y - .35) * 1.6 + uDrag.xyz * 1.2) * f * uDrag.w * depth;
    heat += f * uDt * 7.0;
  }
  for (int i = 0; i < 4; i++) {
    float age = uShock[i].w;
    if (age <= 0.0 || age > 2.4) continue;
    vec3 d = p - uShock[i].xyz;
    float l = length(d) + 1e-3, front = l - age * 17.0;
    float f = exp(-front * front * .4) * exp(-age * 2.1);
    kick += (d / l + vec3(0.0, .25, 0.0)) * f * (60.0 + 90.0 * rnd.z);
    heat += f * uDt * 9.0;
  }
  v += kick * uDt;

  // Follow the goal through an exact critically damped spring. Anatomy holds
  // tightly; loose matter trails behind.
  bool rigid = kind == 1 || kind == 2 || kind == 4;
  float rate = uRate * mix(.62, 1.5, rnd2.z) * (rigid ? 2.6 : 1.0) * mix(1.0, uLoose, transit);
  if (kind == 5 || kind == 7) {
    // Endless volumes wrap. Never drag a point across the whole frame.
    if (length(goal - p) > 6.0) { p = goal; v = vec3(0.0); }
    rate *= 1.8;
  }
  float x = rate * uDt, decay = 1.0 / (1.0 + x + .48 * x * x + .235 * x * x * x);
  vec3 change = p - goal;
  vec3 temp = (v + rate * change) * uDt;
  v = (v - rate * temp) * decay;
  p = goal + (change + temp) * decay;
  heat = min(heat, 1.6);
  // A comparison with something that is not a number fails, so this mends it.
  if (!(dot(p - goal, p - goal) + heat < 1e8)) { p = goal; v = vec3(0.0); heat = 0.0; }

  // Light. Feathers scatter along the barb, so highlights run like hair.
  vec3 view = normalize(uEye - p);
  float facing = dot(n, view);
  float closed = finish.z;
  // Backs of closed bodies stay dark. Vanes glow from both sides.
  float front = mix(1.0, smoothstep(-.05, .3, facing), step(.75, closed));
  // Rounding can take this past one, and no driver has to know the power of a
  // negative number.
  float mu = min(abs(facing), 1.0);
  vec3 h = normalize(view + uKey);
  float th = dot(t, h);
  float strand = pow(max(1.0 - th * th, 0.0), 26.0);
  float key = clamp((dot(n, uKey) * (closed > .75 ? 1.0 : sign(facing)) + .28) / 1.28, 0.0, 1.0);
  key *= key * (1.6 - .6 * key);
  float edge = pow(1.0 - mu, 2.6);
  float rim = edge * (.5 + .5 * dot(n, uRim));
  vec3 base = pigment.rgb * pigment.rgb;
  if (kind == 2 && facing < 0.0) {
    // Seen from below, the same feathers are dusk grey washed with ember.
    float warm = m < .5 ? a.warm : b.warm;
    base = mix(mix(vec3(.10, .17, .24), vec3(.34, .12, .03), .35 * rnd.y), vec3(1.0, .30, .03), warm);
    finish.y *= mix(.45, .0, warm);
  }
  if (kind == 4) {
    // The one that does not belong turns ember.
    float warm = m < .5 ? a.warm : b.warm;
    base = mix(base, vec3(1.0, .28, .03), warm);
    finish.y *= 1.0 - warm;
  }
  float shift = dot(t, uSheen) * .38 + uSheen.x * .1;
  vec3 play = structural(mu * .82 + .08 + shift + heat * .3);
  float lum = dot(base, vec3(.25, .6, .15));
  vec3 body = mix(base, play * (.22 + lum * 1.5), finish.y);
  vec3 light = body * (.075 + 1.25 * key)
    + mix(vec3(1.0), body * 2.4 + .12, finish.y) * strand * key * finish.w * 1.15
    + mix(base, play, finish.y * .7) * rim * 1.1;
  float energy = pigment.a * 4.0 * gain * front;
  // Excited matter glows from ember to blue-white.
  light += mix(vec3(1.0, .32, .06), vec3(.35, .8, 1.0), clamp(heat, 0.0, 1.0)) * heat * heat * (.12 + lum);
  light *= energy * (.72 + .56 * rnd2.y);
  float twinkle = 1.0 + .22 * sin(uTime * (1.4 + 3.0 * rnd.y) + rnd.z * TAU);
  light *= twinkle;
  // One broken point would grow into a black square in the bloom.
  if (!(dot(light, vec3(1.0)) < 6e4)) light = vec3(0.0);

  oPosition = vec4(p, finish.x * .2 * (.72 + .6 * rnd.z) * (1.0 + heat * .5));
  oVelocity = vec4(v, heat);
  // What has not lit up yet must not hide what is behind it.
  oStrand = vec4(t * mix(normalA.w, normalB.w, m), closed * front * smoothstep(.08, .42, gain));
  oLight = uvec2(packHalf2x16(light.rg), packHalf2x16(vec2(light.b, float(kind))));
}
`;

export const simulateFragment = /* glsl */`#version 300 es
precision mediump float;
out vec4 none;
void main() { none = vec4(0.0); }
`;

export const drawVertex = common + /* glsl */`
layout(location = 0) in vec4 position; // xyz, size in world units
layout(location = 1) in vec4 velocity; // xyz, heat
layout(location = 2) in vec4 strand;   // direction * reach, solidity
layout(location = 3) in uvec2 light;

uniform mat4 uView, uProjection;
uniform vec4 uScreen;  // pixels per unit at distance 1, floor size, gain, pass
uniform vec4 uLens;    // focus distance, aperture, max blur, streak
uniform vec4 uMirror;  // enabled, surface height, light, ripple
uniform vec4 uFog;     // rgb, density
uniform float uTime, uSkin; // width of the hidden skin that closes gaps

out vec3 vLight;
out float vSoft;

void main() {
  vec3 p = position.xyz;
  vec2 lit = unpackHalf2x16(light.x), rest = unpackHalf2x16(light.y);
  vec3 c = vec3(lit, rest.x);
  bool depthPass = uScreen.w > .5;
  float size = position.w;
  bool drift = rest.y > 4.5 && rest.y < 5.5;
  if (gl_InstanceID > 0 && !drift) {
    // Spread the copies along the strand and back along the motion, so one
    // simulated point becomes a filament.
    vec3 h = hash3(uint(gl_VertexID), uint(gl_InstanceID) + 11u);
    p += strand.xyz * (h.x * 2.0 - 1.0) - velocity.xyz * (uLens.w * h.y);
    p += (h.zxy - .5) * size * 1.6;
    c *= .55 + .9 * h.z;
    size *= .7 + .5 * h.y;
  }
  if (uMirror.x > .5) {
    float d = p.y - uMirror.y;
    if (d < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    // Broken by the ripples, more so further from the surface.
    float far = 1.0 - exp(-d * .16), w = uTime * .8;
    float a = sin(d * 1.15 - w * 2.0 + sin(p.x * .21 + w) * 1.6 + sin(p.x * .57 - w * .7));
    float b = sin(d * 3.4 - w * 3.1 + sin(p.x * .9 + w * 1.3) * 1.3);
    p.x += uMirror.w * far * (a * .55 + b * .22);
    p.y = uMirror.y - d - uMirror.w * far * (a * .5 + b * .3);
    c *= max(.55 + .45 * a * b + .3 * b, .06);
    c *= uMirror.z * exp(-d * .09);
  }
  vec4 eye = uView * vec4(p, 1.0);
  float z = -eye.z;
  if (z < .25) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  if (depthPass) {
    // Lay down a slightly recessed skin so the far side stays hidden.
    if (strand.w < .4) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    eye.xyz *= 1.0 + uSkin * .95 / z;
    gl_Position = uProjection * eye;
    gl_PointSize = clamp(uScreen.x * uSkin / z, 1.5, 40.0);
    vLight = vec3(0.0); vSoft = 0.0;
    return;
  }
  gl_Position = uProjection * eye;
  float r = size * uScreen.x / z;
  float blur = min(abs(z - uLens.x) / z * uLens.y, uLens.z);
  float radius = sqrt(r * r + blur * blur);
  float shown = max(radius, uScreen.y);
  // Constant energy however large or small the disc becomes.
  c *= uScreen.z * min(1.0, (r * r + .02) / (shown * shown)) * (1.0 + blur * .06);
  // Dust right in front of the lens stays a hint.
  if (drift) c *= 1.0 - .84 * smoothstep(.38, .95, blur / uLens.z);
  float fog = exp(-z * uFog.w);
  c = c * fog + uFog.rgb * (1.0 - fog) * dot(c, vec3(.33)) ;
  vLight = c;
  vSoft = smoothstep(1.6, 5.0, blur);
  gl_PointSize = shown * 2.0;
}
`;

export const drawFragment = /* glsl */`#version 300 es
precision mediump float;
in vec3 vLight;
in float vSoft;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  // In focus a point is a bright grain. Out of focus it opens into a disc.
  float grain = exp(-3.1 * d) * 1.5;
  float disc = (1.0 - smoothstep(.82, 1.0, d)) * (.55 + .5 * d);
  color = vec4(vLight * mix(grain, disc, vSoft), 1.0);
}
`;
