// Fish. One detailed enough to fill the screen, or 223 that each stand for a file.
import { KIND } from '../core/shaders.js';
import { TAU, attitude, clamp, lerp, normalize, smooth } from '../core/math.js';

export const FISH = 300;   // first rig row
export const FILES = 223;  // files compared in the restore check

// Half height of the body from the tail root to the nose.
const PROFILE = [[-1.1, .05], [-.95, .055], [-.7, .10], [-.35, .235], [.05, .345], [.36, .365], [.62, .315], [.82, .205], [.94, .09], [.985, .02], [1.1, 0]];
function depth(x) {
  let i = 1;
  while (i < PROFILE.length - 3 && x > PROFILE[i + 1][0]) i++;
  const [a, b, c, d] = PROFILE.slice(i - 1, i + 3), span = c[0] - b[0], t = clamp((x - b[0]) / span);
  const m0 = (c[1] - a[1]) / (c[0] - a[0]) * span, m1 = (d[1] - b[1]) / (d[0] - b[0]) * span, t2 = t * t, t3 = t2 * t;
  return Math.max(0, (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1);
}

export function buildFish(cast, random, count, id, { color = [.45, .78, .86], ember = 0, energy = 1, detail = 1 } = {}) {
  for (let i = 0; i < count; i++) {
    const r = random();
    if (r < .17) {
      // Forked tail and the two unpaired fins: rays rather than skin.
      const part = random(), side = random() < .5 ? -1 : 1, s = random(), ray = Math.floor(random() * 9) / 8;
      let p, t;
      if (part < .58) { const a = side * lerp(.12, .62, ray); p = [-.93 - s * .44 * (1 - .32 * (1 - ray)), side * .03 + Math.tan(a) * s * .44, (random() - .5) * .02]; t = normalize([-1, Math.tan(a), 0]); }
      else if (part < .82) { const x = lerp(.12, -.42, ray); p = [x - s * .2, depth(x) + s * .16 * (1 - ray * .5), (random() - .5) * .02]; t = normalize([-.75, .65, 0]); }
      else { const x = lerp(-.2, -.55, ray); p = [x - s * .14, -depth(x) - s * .11, (random() - .5) * .02]; t = normalize([-.8, -.6, 0]); }
      cast.push({ p, n: [0, 0, side], t, kind: KIND.fish, id, color, blue: .5, solid: .5, gloss: .8, reach: .06, size: .09, energy: energy * (.10 + .16 * (1 - s)) });
      continue;
    }
    const x = lerp(-.95, .985, random() ** .82), v = random() * TAU - Math.PI, h = depth(x);
    const c = Math.cos(v), s = Math.sin(v), eye = Math.hypot(x - .72, c * h - .045) < .05 && Math.abs(s) > .4;
    // Rows of scales, a bright flank and a dark back.
    const row = (x * 15 + (Math.floor(v * 6) % 2) * .5) % 1, scale = detail ? .35 + .9 * Math.abs(row) : 1;
    const flank = Math.exp(-((c * 2.2 + .1) ** 2)), back = c > .55 ? .5 : 1;
    const line = Math.abs(c * h - .02) < .012 ? 1.8 : 1, gill = Math.abs(x - .45 + .10 * c * c) < .012 && Math.abs(c) < .8 ? .3 : 1;
    cast.push({
      p: [x, c * h, s * h * .5], n: normalize([(x - .1) * .35, c * .8, s]), t: [1, 0, 0], kind: KIND.fish, id,
      color: eye ? [.02, .03, .04] : ember ? [1, .55, .2] : color, blue: ember ? 0 : .62, solid: 1, gloss: 1, reach: .035,
      size: .085 + random() * .03, energy: energy * (eye ? .8 : scale * back * line * gill * (.10 + .34 * flank)),
    });
  }
}

export function buildShoal(cast, random, count) {
  const each = Math.max(24, Math.round(count / FILES * 1.02));
  for (let k = 0; k <= FILES; k++) buildFish(cast, random, each, FISH + k, { detail: 0, color: [.42 + .2 * random(), .74, .84], energy: .85 + .5 * random() });
}

const set = (rig, row, texel, x, y, z, w) => { const i = (row * 4 + texel) * 4; rig[i] = x; rig[i + 1] = y; rig[i + 2] = z; rig[i + 3] = w; };

/** heading: unit vector the fish swims along. */
export function poseFish(rig, k, { p, heading, roll = 0, scale = 1, phase = 0, sway = .18, gain = 1, ember = 0 }) {
  const yaw = Math.atan2(-heading[2], heading[0]), pitch = Math.asin(clamp(heading[1], -1, 1));
  set(rig, FISH + k, 0, p[0], p[1], p[2], scale);
  set(rig, FISH + k, 1, ...attitude(yaw, pitch, roll));
  set(rig, FISH + k, 2, phase, sway, gain, ember);
}

/** A ray of light between two points in the world. */
export const RAY = 560;
export function poseRay(rig, k, from, to, { spread = .05, speed = .1, wobble = .02, gain = 1, dash = 0 } = {}) {
  set(rig, RAY + k, 0, ...from, spread);
  set(rig, RAY + k, 1, ...to, 0);
  set(rig, RAY + k, 2, speed, wobble, gain, dash);
}
export function buildRay(cast, random, count, k, { color = [.5, .9, 1], energy = 1 } = {}) {
  for (let i = 0; i < count; i++) {
    const a = random() * TAU, r = Math.sqrt(-2 * Math.log(1 - random() * .98)) * .5;
    cast.push({
      p: [random(), Math.cos(a) * r, Math.sin(a) * r], n: [0, 0, 1], t: [1, 0, 0], kind: KIND.ray, id: RAY + k, color, gloss: 0,
      reach: .3, size: .07 + random() ** 4 * .1, energy: energy * (.10 + .4 * random() ** 3),
    });
  }
}
