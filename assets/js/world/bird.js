// Alcedo, built feather by feather. Nothing is traced from a picture: a lofted
// body, two jointed wings and about 280 feathers whose barbs are the points.
// Units are centimetres. The bird faces +X, its back is +Y.
import { KIND } from '../core/shaders.js';
import {
  RAD, TAU, add, attitude, clamp, cross, lerp, normalize, qmul, rotate, scale, slerp, smooth, sub,
} from '../core/math.js';

const NECK = 6;                 // rows 0-5: body to head
const ARM = NECK;               // rows 6-11: three bones per wing
const QUILLS = ARM + 6;         // then every feather

// x, centre line, height above it, depth below it, half width
const BODY = [
  [-5.0, .40, .06, .06, .10], [-4.2, .34, .32, .38, .50], [-3.1, .16, .82, .96, 1.02], [-1.8, .02, 1.22, 1.46, 1.48],
  [-.4, -.06, 1.44, 1.78, 1.78], [.9, 0, 1.50, 1.76, 1.78], [2.0, .22, 1.44, 1.52, 1.60], [2.9, .50, 1.44, 1.32, 1.46],
  [3.8, .64, 1.44, 1.24, 1.42], [4.7, .54, 1.24, 1.08, 1.20], [5.45, .34, .88, .80, .84], [6.0, .16, .46, .46, .48],
];
const EYE = { x: 4.45, angle: 72 * RAD, r: .43 };

function station(x) {
  let i = 0;
  while (i < BODY.length - 2 && x > BODY[i + 1][0]) i++;
  const a = BODY[Math.max(0, i - 1)], b = BODY[i], c = BODY[i + 1], d = BODY[Math.min(BODY.length - 1, i + 2)];
  const span = c[0] - b[0], t = clamp((x - b[0]) / span);
  return [1, 2, 3, 4].map(k => {
    const m0 = (c[k] - a[k]) / (c[0] - a[0] || 1) * span, m1 = (d[k] - b[k]) / (d[0] - b[0] || 1) * span;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * m1;
  });
}
// v runs from the back (0) down either flank to the belly (±PI).
function skin(x, v, lift = 0) {
  const [y, top, low, wide] = station(x), c = Math.cos(v);
  return [x, y + c * ((c > 0 ? top : low) + lift), Math.sin(v) * (wide + lift)];
}
function skinNormal(x, v) {
  const e = .02;
  const dx = sub(skin(x + e, v), skin(x - e, v)), dv = sub(skin(x, v + e), skin(x, v - e));
  return normalize(cross(dx, dv)).map(k => -k);
}
const girth = (x, v) => {
  const [, top, low, wide] = station(x);
  const h = Math.cos(v) > 0 ? top : low;
  return Math.max(.08, Math.hypot(h * Math.sin(v), wide * Math.cos(v)));
};

const paint = {
  crown: [.10, .50, .66], electric: [.16, .92, 1], mantle: [.06, .44, .52], ember: [1, .56, .16],
  cream: [1, .93, .80], tail: [.08, .34, .92], dusk: [.16, .30, .40],
};
// Plumage of Alcedo atthis by position: [colour, structural share, light].
function coat(x, v, random) {
  const deg = Math.abs(v) / RAD + (random() - .5) * 7, s = x + (random() - .5) * .2;
  if (s > 2.0) {
    if (deg < 60 - 9 * smooth(4.4, 5.8, s)) return [paint.crown, 1, .8];
    if (s < 2.95 && deg < 114) return [paint.cream, 0, 1.45];
    if (deg > 116 && deg < 139 && s < 5.4) return [paint.crown, 1, .72];
    if (deg >= 139) return [paint.cream, 0, 1.1];
    if (s > 4.7 && deg < 84) return s > 5.35 ? [paint.ember, 0, 1.1] : [paint.dusk, .6, .22];
    return [paint.ember, 0, 1.05];
  }
  if (deg < 24) return [paint.electric, 1, 1.5];
  if (deg < 76 + 8 * Math.sin(s * 1.4)) return [paint.mantle, 1, .8];
  if (s < -3.2 && deg < 120) return [paint.electric, 1, .9];
  return [paint.ember, 0, lerp(1.1, .8, smooth(90, 180, deg))];
}

function plumage(cast, random, share) {
  for (let x = -4.7; x < 5.85;) {
    const head = smooth(1.9, 3.4, x), rump = smooth(-2.4, -3.8, x);
    const L = lerp(lerp(1.05, .86, rump), .44, head), W = lerp(.62, .27, head);
    const [, top, low, wide] = station(x);
    const ring = Math.PI * (1.5 * (wide + (top + low) / 2) - Math.sqrt(wide * (top + low) / 2));
    const count = Math.max(5, Math.round(ring / (W * .74)));
    const offset = random();
    for (let k = 0; k < count; k++) {
      const v0 = ((k + offset) / count + (random() - .5) * .22 / count) * TAU - Math.PI;
      const x0 = x + L * .5 + (random() - .5) * L * .22;
      const belly = smooth(95, 150, Math.abs(v0) / RAD) * (1 - head);
      const barbs = Math.round(lerp(13, 8, head)), tone = .78 + random() * .44;
      const points = Math.round(L * W * share * (1 + belly * .1));
      const bars = Array.from({ length: barbs * 2 }, () => .62 + random() * .76);
      for (let i = 0; i < points; i++) {
        const j = Math.floor(random() * barbs), side = random() < .5 ? -1 : 1, t = random();
        const a0 = (j + .5) / barbs * .9, slant = lerp(.30, .46, belly);
        const a = a0 + t * slant * (1 - .35 * a0) + random() * .025;
        if (a < .24 && random() < .8) continue;
        const half = W * .5 * Math.max(.05, Math.sin(Math.PI * clamp(a * .8 + .16))) ** .7;
        const px = x0 - a * L;
        if (px < -4.95 || px > 5.95) continue;
        const pv = v0 + side * t * half / girth(px, v0);
        const lift = (.012 + .085 * a * a) * L * .7;
        if (Math.hypot(px - EYE.x, (Math.abs(pv) - EYE.angle) * girth(px, pv)) < EYE.r * .9) continue;
        const p = skin(px, pv, lift), n = skinNormal(px, pv);
        const tangent = normalize(sub(skin(px - .05 * L, pv + side * .05 * half / slant / girth(px, v0), lift), p));
        const [color, blue, light] = coat(x0 - .5 * L, v0, random);
        // Pale bars cross the tip of every crown feather.
        const bar = head > .5 && blue ? smooth(.62, .74, a) * (1 - smooth(.88, 1, a)) : 0;
        const shade = (.16 + .95 * smooth(.28, 1.02, a)) * bars[j * 2 + (side > 0 ? 1 : 0)] * tone;
        const w = smooth(1.5, 3.4, px);
        cast.push({
          p, n, t: tangent, kind: KIND.bone, id: clamp(Math.round(w * (NECK - 1) + random() - .5), 0, NECK - 1),
          color: bar ? color.map((c, q) => lerp(c, paint.electric[q], bar)) : color,
          blue, solid: 1, gloss: blue ? .75 : .4, reach: L * .07, size: .095 + random() * .03,
          energy: light * shade * .30 * (1 + bar * 1.2),
        });
      }
    }
    x += L * .43;
  }
}

function bill(cast, random, count) {
  for (let i = 0; i < count; i++) {
    const s = random() ** 1.2, v = random() * TAU - Math.PI, r = (1 - s) ** .8;
    const up = Math.cos(v), out = Math.sin(v);
    const x = 5.45 + s * 4.6, y = lerp(.17, .02, s);
    const ridge = up > 0 ? .47 : .42;
    // The gape line and the ridge are the sharpest edges on the bird.
    const gape = Math.exp(-(((Math.abs(v) - 1.72) * r * 5) ** 2)), culmen = Math.exp(-((v * 3.2) ** 2));
    cast.push({
      p: [x, y + up * ridge * r, out * .42 * r], n: normalize([.09, up, out]), t: [1, 0, 0], reach: .09,
      kind: KIND.bone, id: NECK - 1, solid: 1, gloss: 1, blue: .25,
      color: up < -.25 ? [.62, .46, .42] : [.50, .58, .66], size: .09 + random() * .03,
      energy: (.07 + culmen * .30 + (up < 0 ? .05 : .0)) * (1 - gape * .9) * (.6 + random() * .8),
    });
  }
}

function eyes(cast, random, count) {
  const { x, angle, r } = EYE;
  for (const side of [-1, 1]) {
    const centre = skin(x, side * angle, -.13), out = skinNormal(x, side * angle);
    const fore = normalize(sub([1, 0, 0], scale(out, out[0]))), up = scale(cross(out, fore), side);
    for (let i = 0; i < count; i++) {
      // A dark, wet dome. Most of these points only block the light behind.
      const z = 1 - random(), a = random() * TAU, w = Math.sqrt(Math.max(0, 1 - z * z));
      const u = Math.cos(a) * w, v = Math.sin(a) * w;
      const n = normalize(add(add(scale(fore, u), up, v), out, z));
      const ring = smooth(.80, .96, w) * (1 - smooth(.985, 1, w)), spark = Math.hypot(u - .30, v - .40) < .21, low = Math.hypot(u + .30, v + .36) < .13;
      cast.push({
        p: add(centre, add(add(scale(fore, u), up, v), out, z * .55), r), n, kind: KIND.bone, id: NECK - 1,
        solid: 1, gloss: 0, color: spark || low ? [1, 1, 1] : [.5, .7, .86], size: spark ? .12 : .09,
        energy: spark ? 1 : low ? .35 : ring * .3 + .004,
      });
    }
  }
}

function feet(cast, random, count) {
  for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
    const toe = Math.floor(random() * 4), s = random(), a = random() * TAU, r = .075 * (1 - s * .6);
    const fan = (toe - 1) * .34, curl = s * s * .5;
    const x = -1.7 - s * .75 * Math.cos(fan) - (toe === 3 ? .1 : 0), y = -1.38 - .12 * toe * .4 - curl * (toe === 3 ? .8 : .4);
    cast.push({
      p: [x, y + Math.sin(a) * r, side * (.52 + Math.sin(fan) * s * .5) + Math.cos(a) * r], n: [0, Math.sin(a), Math.cos(a)],
      t: [-1, 0, 0], reach: .04, kind: KIND.bone, id: 0, solid: 1, color: [1, .36, .16], size: .09,
      energy: .2 + random() * .2,
    });
  }
}

// Every feather that moves on its own. `at` is a position along the arm:
// 0 shoulder, 1 elbow, 2 wrist, 3 finger tip.
const FEATHERS = [];
const PRIMARY = [5.4, 5.8, 6.3, 6.9, 7.5, 8.1, 8.6, 9.0, 8.9, 8.2];
for (const wing of [1, -1]) {
  const add = feather => FEATHERS.push({ wing, layer: 0, blunt: .5, warm: 0, light: 1, ...feather });
  PRIMARY.forEach((L, k) => add({ part: 'primary', at: 2.05 + k * .103, open: k / 9, L, W: lerp(1.5, 1.28, k / 9), lead: lerp(.38, .27, k / 9), layer: .012 * k, blunt: lerp(.55, .2, k / 9) }));
  for (let k = 0; k < 11; k++) add({ part: 'secondary', at: 1.98 - k * .092, open: k / 10, L: lerp(5.2, 4.5, k / 10), W: 1.4, lead: .42, layer: -.012 * k, blunt: .8 });
  for (let k = 0; k < 4; k++) add({ part: 'tertial', at: .92 - k * .2, open: k / 3, L: lerp(4.2, 3.2, k / 3), W: 1.4, lead: .46, layer: .03 + .02 * k, blunt: .8 });
  for (let k = 0; k < 20; k++) add({ part: 'greater', at: 2.86 - k * .118, open: k / 19, L: lerp(2.7, 2.5, k / 19), W: .92, lead: .44, layer: .075, blunt: .75, light: 1.15 });
  for (let k = 0; k < 17; k++) add({ part: 'median', at: 2.7 - k * .135, open: k / 16, L: 1.75, W: .80, lead: .46, layer: .13, blunt: .8, light: 1.3 });
  for (let row = 0; row < 2; row++) for (let k = 0; k < 15; k++) add({ part: 'lesser', at: 2.62 - k * .15 - row * .07, open: k / 14, L: 1.2 - row * .15, W: .62, lead: .48, layer: .17 + row * .04, blunt: .8, ahead: .16 + row * .2, light: 1.2 });
  for (let k = 0; k < 3; k++) add({ part: 'alula', at: 2.06 + k * .05, open: .9 + k * .04, L: 1.5 + k * .3, W: .5, lead: .35, layer: .2 + k * .03, blunt: .4, ahead: .1 });
  for (let row = 0; row < 2; row++) for (let k = 0; k < 15; k++) add({ part: 'under', at: 2.7 - k * .165, open: k / 14, L: 2.5 - row * .9, W: .95, lead: .46, layer: -.09 - row * .05, blunt: .8, warm: 1, light: 1.1 });
}
for (let k = 0; k < 12; k++) FEATHERS.push({ part: 'tail', wing: k % 2 ? 1 : -1, open: (Math.floor(k / 2) + .5) / 6, L: 3.9 - Math.floor(k / 2) * .08, W: 1.1, lead: .42, layer: -.02 * Math.floor(k / 2), blunt: .75, warm: .1, light: 1 });
export const BIRD_ROWS = QUILLS + FEATHERS.length;

function vane(s, blunt, hand) {
  // Primaries narrow towards the finger, then end in a rounded blade.
  const root = smooth(0, .12, s) * lerp(1, .74 + .26 * smooth(.12, .5, s), hand);
  const from = lerp(.70, .84, blunt), t = clamp((s - from) / (1.015 - from));
  return root * Math.sqrt(Math.max(0, 1 - t ** lerp(1.5, 2.3, blunt)));
}

function wings(cast, random, share) {
  FEATHERS.forEach((f, k) => {
    const flight = f.part === 'primary' || f.part === 'secondary' || f.part === 'tertial' || f.part === 'tail';
    const barbs = Math.round(f.L * (flight ? 11 : 9));
    const strands = Array.from({ length: barbs * 2 }, () => .5 + random() * .95);
    // A few barbs part from their neighbours, as on a real wing.
    const splits = Array.from({ length: flight ? 3 : 0 }, () => [random() * barbs, random() < .7 ? -1 : 1]);
    const points = Math.round(f.L * f.W * share * (flight ? 1 : .92));
    for (let i = 0; i < points; i++) {
      const shaft = random() < .055;
      const j = Math.floor(random() * barbs), side = random() < f.lead + .12 ? 1 : -1, t = shaft ? 0 : random();
      const s0 = (j + .5) / barbs, reach = side > 0 ? f.lead : 1 - f.lead;
      let s = shaft ? random() : s0 * .97 + t * reach * f.W / f.L * 1.12;
      if (s > 1.02) s = 1.02 - random() * .03;
      const wide = vane(s, f.blunt, f.part === 'primary' ? 1 : 0), b = shaft ? (random() - .5) * .035 : side * t * reach * wide;
      const split = splits.reduce((sum, [at, w]) => sum + (w === side && Math.abs(at - j) < 1.6 ? 1 : 0), 0);
      if (split && t > .35 && random() < .85) continue;
      const curl = -(b * b) * .5 * f.W;
      // Dark inner webs, bright outer webs, a pale spot on the coverts.
      let color, blue = 1, light;
      if (f.part === 'tail') { color = paint.tail; light = .8; }
      else if (flight) {
        const outer = side > 0;
        color = outer ? paint.crown : [.09, .30, .46];
        // The next feather shades most of the inner web. Its rim catches light.
        const rim = smooth(.90, .97, t);
        light = outer ? lerp(.75, 1.25, t) : lerp(.8, .16, smooth(.1, .85, t)) + rim * .55;
        light *= lerp(1.1, .7, smooth(.5, 1, s));
        blue = .94;
      } else if (f.part === 'under') { color = paint.ember; blue = 0; light = 1; }
      else {
        const spot = Math.exp(-(((s - .84) * 7) ** 2)) * Math.exp(-((b * 5) ** 2));
        color = paint.mantle.map((c, q) => lerp(c, paint.electric[q], clamp(spot * 1.4)));
        light = .72 + spot * 1.9;
      }
      const slope = side * reach * f.W, run = reach * f.W * 1.12;
      const d = Math.hypot(slope, run) || 1;
      cast.push({
        p: [s, b, f.layer + curl], n: normalize([0, b * .9, 1]), t: shaft ? [1, 0, 0] : [run / d, slope / d, 0],
        kind: KIND.quill, id: QUILLS + k, color: shaft ? color.map(c => lerp(c, 1, .55)) : color, blue: shaft ? .4 : blue,
        solid: .6, gloss: shaft ? .9 : .7, reach: shaft ? .16 : .11, size: shaft ? .11 : .088 + random() * .03,
        energy: .27 * f.light * light * (shaft ? 1.5 * (1 - s * .5) : strands[j * 2 + (side > 0 ? 1 : 0)] * (flight ? 1 : lerp(.55, 1.2, smooth(.2, 1, s)))),
      });
    }
  });
  // The leading edge: three tapered bones under small overlapping feathers.
  for (let k = 0; k < 6; k++) {
    const bone = k % 3, long = [2.2, 3.2, 2.5][bone], thick = [[.42, .36], [.36, .25], [.24, .07]][bone];
    for (let i = 0; i < share * long * .9; i++) {
      const s = random(), a = random() * TAU, r = lerp(thick[0], thick[1], s);
      const scaleRow = (s * long / .3 + (Math.floor(a / .9) % 2) * .5) % 1;
      const n = [0, Math.cos(a), Math.sin(a)], under = Math.cos(a) < -.2;
      cast.push({
        p: [s * long, n[1] * r * .8, n[2] * r], n, t: normalize([.75, 0, -.65]), kind: KIND.bone, id: ARM + k,
        color: under ? paint.ember : paint.mantle, blue: under ? 0 : 1, solid: 1, gloss: .7, reach: .08, size: .1,
        energy: .27 * (.35 + .95 * scaleRow) * (.7 + random() * .6),
      });
    }
  }
}

// Point density per square centimetre, balanced so the whole bird is even.
export function buildBird(cast, random, total) {
  const share = total / 760;
  plumage(cast, random, share * 1.5);
  wings(cast, random, share);
  bill(cast, random, Math.round(total * .02));
  eyes(cast, random, Math.round(total * .008));
  feet(cast, random, Math.round(total * .004));
}

export const HOVER = {
  p: [0, 0, 0], scale: 1, yaw: 0, pitch: 0, roll: 0, look: [0, 0],
  lift: .95, beat: .34, phase: 0, sweep: .1, fold: .06, twist: -.12, fan: .5, tail: 0,
};

/** Write one pose into the rig texture. Everything lands in world space. */
export function poseBird(rig, pose, time = 0) {
  const q = attitude(pose.yaw, pose.pitch, pose.roll), size = pose.scale;
  const world = p => add(pose.p, rotate(q, p), size);
  const write = (row, texel, x, y, z, w) => { const i = (row * 4 + texel) * 4; rig[i] = x; rig[i + 1] = y; rig[i + 2] = z; rig[i + 3] = w; };

  // Neck: spread the head turn over six joints.
  const pivot = [2.1, .25, 0], head = attitude(pose.look[0], pose.look[1], 0);
  for (let k = 0; k < NECK; k++) {
    const turn = slerp([0, 0, 0, 1], head, k / (NECK - 1)), full = qmul(q, turn);
    const root = world(add(pivot, rotate(turn, pivot), -1));
    write(k, 0, ...root, size);
    write(k, 1, ...full);
    write(k, 2, 1, 0, 0, 0);
  }

  const wingFrames = {};
  for (const side of [1, -1]) {
    // The wrist trails the shoulder, and the wing half closes on the way up.
    const swing = lag => Math.sin(pose.phase - lag), up = clamp(-Math.cos(pose.phase - .5)) * pose.beat;
    const fold = clamp(pose.fold + up * .42), beat = pose.beat;
    const raise = [pose.lift + beat * swing(0), pose.lift * .92 + beat * 1.1 * swing(.38), pose.lift * .84 + beat * 1.28 * swing(.82)];
    const speed = [0, .38, .82].map(lag => Math.cos(pose.phase - lag) * beat);
    const frame = i => {
      const c = Math.cos(raise[i]), s = Math.sin(raise[i]);
      let out = [0, s, c * side], fore = [1, 0, 0], top = [0, c, -s * side];
      const w = pose.sweep, cw = Math.cos(w), sw = Math.sin(w);
      [out, fore] = [add(scale(out, cw), fore, -sw), add(scale(fore, cw), out, sw)];
      const t = pose.twist - speed[i] * .5, ct = Math.cos(t), st = Math.sin(t);
      [fore, top] = [add(scale(fore, ct), top, st), add(scale(top, ct), fore, -st)];
      return { out, fore, top };
    };
    const frames = [frame(0), frame(1), frame(2)];
    const angles = [lerp(-14, -66, fold) * RAD, lerp(24, 60, fold) * RAD, lerp(-7, -92, fold) * RAD];
    const long = [2.2, 3.2, 2.5];
    const joints = [[1.15, .86, side * 1.08]];
    const along = (f, a) => add(scale(f.out, Math.cos(a)), f.fore, Math.sin(a));
    frames.forEach((f, i) => joints.push(add(joints[i], along(f, angles[i]), long[i])));
    wingFrames[side] = { frames, angles, joints, fold, along, speed };
    frames.forEach((f, i) => {
      // Orthonormal basis with X along the bone, then to a quaternion.
      const x = along(f, angles[i]), y = f.top, z = cross(x, y);
      const row = ARM + (side > 0 ? 0 : 3) + i;
      write(row, 0, ...world(joints[i]), size);
      write(row, 1, ...qmul(q, basis(x, y, z)));
      write(row, 2, 1, 0, 0, 0);
    });
  }

  FEATHERS.forEach((f, k) => {
    const row = QUILLS + k;
    let root, axis, side, bend;
    if (f.part === 'tail') {
      const a = f.wing * f.open * lerp(.05, .62, pose.fan), lift = pose.tail;
      root = [-4.15, .33 + .012 * f.open, f.wing * f.open * .34];
      axis = normalize([-Math.cos(a), Math.sin(lift), Math.sin(a)]);
      side = [Math.sin(a) * f.wing, 0, Math.cos(a) * f.wing];
      bend = -.03;
    } else {
      const { frames, angles, joints, fold, along, speed } = wingFrames[f.wing];
      const i = clamp(Math.floor(f.at), 0, 2), s = f.at - i;
      const base = add(joints[i], sub(joints[i + 1], joints[i]), s);
      // Blend neighbouring frames so the trailing edge stays one curve.
      const near = s < .5 ? Math.max(0, i - 1) : Math.min(2, i + 1), blend = Math.abs(s - .5);
      const mixv = key => normalize(add(scale(frames[i][key], 1 - blend), frames[near][key], blend));
      const out = mixv('out'), fore0 = mixv('fore');
      const top = normalize(cross(out, fore0)).map(v => v * f.wing), fore = normalize(cross(top, out)).map(v => v * f.wing);
      const F = { out, fore };
      const hand = angles[2];
      let a;
      if (f.part === 'primary') a = hand + lerp(lerp(-80, 2, f.open ** .92) * RAD, lerp(-6, 6, f.open) * RAD, fold);
      else if (f.part === 'secondary') a = lerp(lerp(-89, -101, f.open), lerp(-100, -92, f.open), fold) * RAD;
      else if (f.part === 'tertial') a = lerp(-102, -112, f.open) * RAD;
      else {
        // Coverts follow the flight feathers they lie on.
        const wide = f.at >= 2 ? hand + lerp(-80, 2, clamp((f.at - 2.05) / .93) ** .92) * RAD * (1 - fold) : lerp(-89, -103, clamp((1.98 - f.at) / 1.2)) * RAD;
        a = f.part === 'alula' ? hand + lerp(-26, -8, (f.open - .9) / .08) * RAD : wide + (f.part === 'under' ? .05 : 0);
      }
      axis = along(F, a);
      side = add(scale(out, -Math.sin(a)), fore, Math.cos(a));
      root = add(base, fore, f.ahead || 0);
      if (f.part === 'under') root = add(root, top, -.12);
      // Air bends each feather against its stroke.
      const load = speed[i] * (f.part === 'primary' ? .34 : .16);
      bend = lerp(-.05, -.02, fold) + load * (f.part === 'under' ? .3 : 1) - (f.part === 'primary' ? .05 * f.open : 0);
    }
    const a = rotate(q, normalize(axis)), b = rotate(q, normalize(add(side, axis, -(side[0] * axis[0] + side[1] * axis[1] + side[2] * axis[2]))));
    write(row, 0, ...world(root), f.L * size);
    write(row, 1, ...a, bend);
    write(row, 2, ...b, f.W * size);
    // One wing mirrors the other: the sign keeps "up" on the bird's back.
    write(row, 3, 1, -f.wing, f.warm, size);
  });
}

function basis(x, y, z) {
  const m00 = x[0], m11 = y[1], m22 = z[2], trace = m00 + m11 + m22;
  let q;
  if (trace > 0) { const s = .5 / Math.sqrt(trace + 1); q = [(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, .25 / s]; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(y[0] + x[1]) / s, .25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, .25 * s, (x[1] - y[0]) / s]; }
  return q;
}
