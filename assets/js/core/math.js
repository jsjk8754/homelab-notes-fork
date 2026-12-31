// Small column-major maths kit. Vectors are plain arrays, matrices Float32Array.
export const TAU = Math.PI * 2;
export const RAD = Math.PI / 180;

export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// Zero velocity and acceleration at both ends.
export const smoother = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = a => Math.hypot(a[0], a[1], a[2]);
export const normalize = a => scale(a, 1 / (length(a) || 1));
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

// Quaternions are [x, y, z, w].
export const axisAngle = (axis, angle) => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const rotate = (q, v) => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + y * tz - z * ty,
    v[1] + w * ty + z * tx - x * tz,
    v[2] + w * tz + x * ty - y * tx,
  ];
};
// Yaw about Y, then pitch about Z, then roll about X. A bird faces +X.
export const attitude = (yaw, pitch, roll) =>
  qmul(qmul(axisAngle([0, 1, 0], yaw), axisAngle([0, 0, 1], pitch)), axisAngle([1, 0, 0], roll));
export const slerp = (a, b, t) => {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = c < 0 ? -1 : 1;
  c *= sign;
  let ka = 1 - t, kb = t * sign;
  if (c < .9995) {
    const w = Math.acos(c), s = Math.sin(w);
    ka = Math.sin((1 - t) * w) / s;
    kb = Math.sin(t * w) / s * sign;
  }
  const q = a.map((v, i) => v * ka + b[i] * kb);
  const n = Math.hypot(...q);
  return q.map(v => v / n);
};

export function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2), r = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * r, -1, 0, 0, 2 * far * near * r, 0]);
}
export function lookAt(eye, target, up = [0, 1, 0]) {
  const z = normalize(sub(eye, target)), x = normalize(cross(up, z)), y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}
export function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return out;
}

// Deterministic: every visitor sees the same feathers.
export function randomizer(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Critically damped follow. Stable for any frame time.
export class Spring {
  constructor(value = 0, rate = 8) { this.value = this.target = value; this.velocity = 0; this.rate = rate; }
  step(dt, target = this.target) {
    this.target = target;
    const w = this.rate, x = w * dt, decay = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
    const change = this.value - target, temp = (this.velocity + w * change) * dt;
    this.velocity = (this.velocity - w * temp) * decay;
    this.value = target + (change + temp) * decay;
    return this.value;
  }
  set(value) { this.value = this.target = value; this.velocity = 0; }
}
