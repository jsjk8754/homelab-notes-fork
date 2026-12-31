// The home film: eleven shots from the surface of a pond to the inside of a
// feather and back up. `h` runs from 0 to 1 while a shot is held on screen.
import { RAD, TAU, clamp, lerp, normalize, randomizer, smooth, smoother } from '../core/math.js';
import { FILES, poseFish, poseRay } from '../world/shoal.js';
import { posePage } from '../world/gate.js';
import { DEPTH, RING, SHEET } from '../world/depth.js';
import { still } from './film.js';

const night = {};
export const under = { zenith: [.004, .02, .03], horizon: [.01, .05, .07], mirror: [0, 0, 0], sheen: 0 };
export const shot = (...parts) => Object.assign(still(), ...parts);
const bone = (rig, row, p, scale, q = [0, 0, 0, 1], gain = 1) => { rig.set([...p, scale, ...q, gain, 0, 0, 0], row * 16); };
const wave = (t, speed, by = 1) => Math.sin(t * speed) * by;

// The height that the words of an act leave free, in pixels. In an upright
// window the picture is fitted into it.
const above = (s, id) => s.room?.[id]?.above ?? s.height * .5;
const below = (s, id) => s.height - (s.room?.[id]?.below ?? s.height * .4);
// Halfway up that room, or up the part that film.css keeps for the picture.
const aloft = (s, id) => 1 - Math.max(.4, above(s, id) / s.height);
// From there down to the title: no picture may reach further.
const drop = (s, id) => Math.max(s.room?.shelf ?? 0, above(s, id) + 56) - (1 - aloft(s, id)) * s.height / 2;

/* 1 ─ The name on the water ─────────────────────────────────────────────── */
const surface = {
  layout: 'surface',
  options: film => ({ word: film.word }),
  view(h, s) {
    // In a low window the name steps aside for the first sentence. In an
    // upright one the bird fits itself between the two.
    const P = s.portrait, t = s.time, low = smooth(760, 380, s.height) * (1 - P), gap = clamp((below(s, 'surface') - s.height / 2) / s.width / .55, .5, 1);
    const fov = lerp(34, 40, P), d = Math.max(46, s.film.distance(20.8, fov)) * (1 + low * .3) - h * 5;
    const watch = [(s.film.pointer.sx - .5) * .9 - .1, (.5 - s.film.pointer.sy) * .6];
    return shot(night, {
      eye: [h * 3, lerp(4.6, 7, P) - h * 3.6, d], at: [h * 2, lerp(5.6, 11.2, P) - h * 4, 0], fov, shift: [.27 * low, -.16 * low],
      bird: {
        ...still().bird, p: [lerp(10.6, 11.4 - gap * 6.4, P) + wave(t, .7, .5), lerp(11.9, 9.6 + gap * 9.4, P) + wave(t, 1.1, .4), 4], scale: lerp(.70, .1 + 1.1 * gap, P),
        yaw: 208 * RAD, pitch: (-22 + wave(t, .9, 2)) * RAD, roll: wave(t, .8, 3) * RAD, look: watch, lift: 36 * RAD, beat: .34, fan: .6 + wave(t, .6, .1), tail: -.06,
      },
      focus: d - 3, aperture: 6, glow: lerp(1, .5, P), horizon: [.0030, lerp(.0100, .0075, P), lerp(.0200, .0135, P)],
    });
  },
};

/* 2 ─ Refraction ─────────────────────────────────────────────────────────
   Light from the fish bends where it leaves the water. The bird sees it along
   the straight line, higher than it is. The crossing point is solved, not drawn. */
const WATER = 1.33;
export function crossing(eye, fish) {
  let lo = Math.min(eye[0], fish[0]), hi = Math.max(eye[0], fish[0]);
  for (let i = 0; i < 40; i++) {
    const x = (lo + hi) / 2, a = Math.abs(eye[0] - x), b = Math.abs(x - fish[0]);
    const air = a / Math.hypot(a, eye[1]), water = WATER * b / Math.hypot(b, fish[1]);
    if ((air > water) === (eye[0] > fish[0])) lo = x; else hi = x;
  }
  return (lo + hi) / 2;
}
const PERCH = [10.4, 7.6];
function lure(s, h) {
  const x = -6.8 + (s.film.pointer.sx - .5) * 7 * (1 - smooth(.7, 1, h)), y = -9.27 + (s.film.pointer.sy - .5) * -2.4 * (1 - smooth(.7, 1, h));
  const cross = crossing(PERCH, [x, y]), slope = PERCH[1] / (PERCH[0] - cross);
  return { real: [x, y, 0], ghost: [x, (x - cross) * slope, 0], cross: [cross, 0, 0] };
}
const refraction = {
  layout: 'refraction',
  view(h, s) {
    const P = s.portrait, t = s.time, fov = 36, free = below(s, 'refraction') - 40, wide = free / s.width, d = Math.max(47, s.film.distance(lerp(15, 21.6 / clamp(wide / .8, .65, 1), P), fov));
    const middle = s.height - 40 - free + Math.min(free / 2, s.width * .52) + s.width * .1;
    return shot(night, {
      eye: [0, 1.1, d], at: [0, .5, 0], fov, shift: [lerp(.04, 0, P), lerp(-.07, 1 - 2 * middle / s.height, P)],
      bird: { ...still().bird, p: [PERCH[0] + 3.5, PERCH[1] + 1.36 + wave(t, 1.3, .1), -1.1], scale: .86, yaw: 180 * RAD, pitch: -16 * RAD, look: [0, -26 * RAD], lift: 40 * RAD, beat: .42, fan: .7, sweep: .1 },
      horizon: [.0045, .016, .03], deep: [.0008, .008, .014], shallow: [.014, .10, .13], shafts: .8, waterline: 0, glow: 1.1,
      mirror: [0, 0, 0], focus: d, aperture: 3, swell: [.13, .5, .9, 46], exposure: 1.35,
    });
  },
  pose(s, h) {
    const { real, ghost, cross } = lure(s, h), t = s.time, eye = [PERCH[0], PERCH[1], 0];
    poseFish(s.rig, 0, { p: real, heading: normalize([-1, wave(t, .7, .06), 0]), scale: 2.5, phase: t * 5, sway: .16, gain: 1 });
    poseFish(s.rig, 1, { p: ghost, heading: normalize([-1, wave(t, .7, .06), 0]), scale: 2.5, phase: t * 5, sway: .16, gain: .5 + wave(t, 2.1, .12) });
    poseRay(s.rig, 0, cross, eye, { speed: .16, gain: 1.3 });
    poseRay(s.rig, 1, real, cross, { speed: .16, gain: 1.3 });
    poseRay(s.rig, 2, cross, ghost, { speed: -.05, gain: 1, dash: 9 });
    s.marks = { real: [real[0] + 3.7, real[1], 0], ghost: [ghost[0] + 3.7, ghost[1], 0], cross };
  },
};

/* 3 ─ The dive ──────────────────────────────────────────────────────────── */
const dive = {
  layout: 'dive',
  view(h, s) {
    const P = s.portrait, k = smoother(0, .34, h), hit = .30, depth = clamp((h - hit) / (1 - hit));
    // Down along the refracted line: bent at the surface, straight below it.
    const above = [lerp(PERCH[0] + 3.5, 0, k), lerp(PERCH[1] + 1.36, 0, k), lerp(-1.1, 0, k)];
    const p = h < hit ? above : [-6.8 * depth * 1.6, -30 * depth ** .8, 0];
    const eyeY = lerp(1.1, -20, smooth(hit * .7, 1, h));
    return shot(night, {
      eye: [lerp(0, -4, h), eyeY, lerp(47, 40, h) * (1 + P * .35)], at: [lerp(0, -8, depth), lerp(.5, -26, smooth(.2, 1, h)), 0], fov: lerp(36, 38, h), shift: [lerp(.04, -.36, smooth(0, .4, h)) * (1 - P), lerp(-.07, .1 * P, smooth(0, .3, h))],
      bird: { ...still().bird, p, scale: lerp(.86, 1, k), yaw: 180 * RAD, pitch: lerp(-16, h < hit ? -44 : -62, smooth(0, hit, h)) * RAD, look: [0, lerp(-26, 0, k) * RAD], lift: lerp(40, 4, k) * RAD, beat: lerp(.42, .02, k), fold: lerp(.06, .93, k), sweep: lerp(.1, .25, k), fan: lerp(.7, 0, k) },
      horizon: [.0045, .016, .03], deep: [.0008, .008, .014], shallow: [.014, .10, .13], shafts: 1.1, glow: 1.1, mirror: [0, 0, 0],
      splash: [clamp((h - hit) / .55), 15, 5.5, 1], focus: 42, aperture: 4, swell: [.3, .5, 1.2, 40], current: [0, 2.4 * depth, 0, 0], exposure: 1.35,
    });
  },
};

/* 4 ─ 223 files ─────────────────────────────────────────────────────────── */
// The files stand in lines like a text, so one too many ends the last line.
const COLS = 13, ROWS = 18, ODD = 84;
const herd = (random => Array.from({ length: FILES + 1 }, (_, k) => ({
  col: k % COLS, row: Math.floor(k / COLS), a: random() * TAU, r: 9 + random() * 10, y: (random() - .5) * 17, pace: .32 + random() * .2, size: 1 + random() * .2, phase: random() * TAU,
})))(randomizer(11));
// In an upright window the lines close up to leave the title room.
const slot = (f, P) => [(f.col - (COLS - 1) / 2 + (f.row % 2 ? .25 : -.25)) * 3, ((ROWS - 1) / 2 - f.row) * lerp(1.72, 1.5, P), Math.cos((f.col - 6) * .18) * 5 - 5];
export const VERDICTS = ['match', 'missing', 'extra', 'changed', 'wrong-commit'];
export const restore = {
  layout: 'restore',
  view(h, s) {
    const P = s.portrait, t = s.time, found = s.found || [0, DEPTH.restore, 0], hunt = s.hunt ?? 0;
    const fov = 36, d = Math.max(lerp(74, 68.5, smooth(.1, .4, h)), s.film.distance(lerp(36, 28 / clamp((1 - aloft(s, 'restore')) * s.height / s.width / .6, .7, 1), P), fov));
    const rest = [lerp(12, 8, P), DEPTH.restore + lerp(12.5, 9, P) + wave(t, .8, .6), 10], near = [found[0] + 6.4, found[1] + 1.6 + wave(t, 1.2, .2), 5];
    return shot(under, {
      eye: [lerp(-12, -7, h) * (1 - P), DEPTH.restore + 3, d], at: [0, DEPTH.restore, 0], fov, shift: [lerp(.39, 0, P), lerp(-.02, aloft(s, 'restore'), P)],
      bird: { ...still().bird, p: rest.map((v, i) => lerp(v, near[i], hunt)), scale: lerp(.72, .56, hunt) * (1 + P * .45), yaw: (196 + wave(t, .5, 6)) * RAD, pitch: lerp(-14, -10, hunt) * RAD, look: [0, -.2], lift: 14 * RAD, beat: .42, fold: .34, sweep: .5, fan: .3 },
      flap: 5, deep: [.0006, .006, .011], shallow: [.01, .075, .10], shafts: 1.2, focus: d, aperture: 3, current: [.2, .5, 0, 0], exposure: 1.35, gain: 1.1, turbulence: 20,
    });
  },
  pose(s, h, dt) {
    const t = s.time, pick = s.choice.restore, step = pick ?? Math.min(4, Math.floor(clamp((h - .16) / .8) * 5));
    const verdict = VERDICTS[step];
    if (s.verdict !== verdict) { s.verdict = verdict; s.asked = t; s.film.onverdict?.(verdict); }
    const order = smoother(.02, .16, pick === undefined ? h : 1), age = s.film.reduced ? 9 : t - (s.asked ?? t), wrong = verdict === 'wrong-commit';
    // The sheet of light crosses the files. A wrong commit stops it before the first one.
    const sweep = s.film.reduced ? 1 : clamp((age - .35) / 1.5), sheetX = wrong ? -22 : lerp(-22, 22, smoother(0, 1, sweep));
    bone(s.rig, SHEET, [sheetX, DEPTH.restore, 1.5], 1, undefined, order * (wrong ? .5 : 1 - smooth(.86, 1, sweep)));
    const odd = verdict === 'extra' ? FILES : ODD, target = slot(herd[odd], s.portrait), seen = !wrong && verdict !== 'match' && sheetX > target[0];
    const pace = rate => (s.film.reduced ? 1 : 1 - Math.exp(-dt * rate)); // a still shows the end of it
    s.alarm = lerp(s.alarm ?? 0, seen ? 1 : 0, pace(7));
    s.stray = lerp(s.stray ?? 0, wrong ? 1 : 0, pace(3));
    s.hunt = lerp(s.hunt ?? 0, seen ? 1 : 0, pace(2.4));
    if (verdict !== 'match' && !wrong) s.found = [target[0], DEPTH.restore + target[1], target[2]];
    herd.forEach((f, k) => {
      const a = f.a + t * f.pace, ball = [Math.cos(a) * f.r, f.y + wave(t + f.phase, .8, .6), Math.sin(a) * f.r * .8], grid = slot(f, s.portrait);
      const late = smoother(0, 1, clamp(order * 1.6 - (f.col / COLS) * .6));
      const p = grid.map((v, i) => lerp(ball[i], v, late)); p[1] += DEPTH.restore + wave(t * 1.3 + f.phase, 1, .07 * late);
      const round = [-Math.sin(a), 0, Math.cos(a) * .8], turn = lerp(1, -1, s.stray);
      const heading = normalize([lerp(round[0], turn, late) + 1e-3, 0, lerp(round[2], Math.sin(s.stray * Math.PI) * .9, late)]);
      const passed = clamp(1 - Math.abs(sheetX - grid[0]) / 5) * (sheetX > grid[0] ? 1 : .25) * late, spare = k === FILES;
      let size = f.size * lerp(1.6, .94, late), gain = lerp(2, 3.9, late) + passed * 5, ember = 0;
      if (spare) { const here = verdict === 'extra'; size *= here ? 1 : .001; gain = here ? 1 : 0; ember = here ? s.alarm : 0; }
      if (k === ODD && verdict === 'missing') { const left = 1 - smooth(0, .3, age); size *= Math.max(.001, left); gain *= left; }
      if (k === ODD && verdict === 'changed') { ember = s.alarm; gain += s.alarm * 1.2; }
      gain *= lerp(1, .42, s.stray * late) * lerp(1, .6, s.alarm * (k === odd ? 0 : 1));
      poseFish(s.rig, k, { p, heading, scale: size, phase: t * (5 + f.pace * 4) + f.phase, sway: lerp(.2, .12, late), gain, ember });
    });
    const spin = t * .5, pulse = 1.75 + wave(t, 3.2, .08) + (1 - s.alarm) * 3;
    bone(s.rig, RING, [target[0], DEPTH.restore + target[1], target[2] + .8], pulse, [0, 0, Math.sin(spin / 2), Math.cos(spin / 2)], s.alarm);
  },
};

/* 5 ─ The release net ───────────────────────────────────────────────────── */
export const FAULTS = ['missing-script', 'missing-index', 'stale-link', 'changed-script'];
const berth = [[5.2, -7.2], [5.2, 7.2], [-5.2, -7.2], [-5.2, 7.2]]; // height, depth
export const release = {
  layout: 'release',
  view(h, s) {
    const P = s.portrait, t = s.time, fov = 34, d = lerp(1, 2.1 * Math.max(1, .175 * s.height / drop(s, 'release')), P), swing = lerp(-.95, -.72, h) + wave(t, .16, .02);
    s.fine = lerp(s.fine ?? 0, s.strict ? 1 : 0, s.film.reduced ? 1 : .06);
    return shot(under, {
      eye: [Math.sin(swing) * 60 * d, DEPTH.release + 10, Math.cos(swing) * 60 * d], at: [-1, DEPTH.release, 0], fov, shift: [lerp(.38, 0, P), lerp(0, aloft(s, 'release') + .03, P)],
      bird: { ...still().bird, p: [0, DEPTH.release + 40, 0], scale: .6 }, deep: [.0006, .0035, .010], shallow: [.006, .035, .07], shafts: .7,
      net: [s.fine, 1.6, DEPTH.release, 1], focus: 60 * d, aperture: 3, current: [5, 0, 0, 0], exposure: 1.3, turbulence: 24,
    });
  },
  pose(s, h, dt) {
    if (s.choice.fault !== undefined) return trial(s, dt);
    const strict = s.choice.release ?? h > .42, t = s.time;
    if (s.strict !== strict || !s.runs) {
      s.strict = strict; s.runs ??= [0, 0, 0, 0].map((_, k) => t - k * .5); s.film.onstrict?.(strict);
      s.runs = s.runs.map((_, k) => t + k * .55 - (s.film.reduced ? 3 : 0));
    }
    s.stops ??= [0, 0, 0, 0];
    const PERIOD = 7.5;
    for (let k = 0; k < 4; k++) {
      const age = ((t - s.runs[k]) % PERIOD + PERIOD) % PERIOD, caught = strict || k === 0, waiting = t < s.runs[k];
      const [y, z] = berth[k], meet = 1.7;
      let x, gain = smooth(0, .8, age), push = 0, tilt = 0;
      if (caught) {
        const ram = age < meet ? 0 : Math.exp(-(age - meet) * 2.2) * Math.cos((age - meet) * 7);
        x = age < meet ? lerp(-19, -1.2, 1 - (1 - age / meet) ** 1.6) : -1.2 + (1 - ram) * 1.6 + .6;
        push = smooth(meet - .12, meet + .25, age) * (1 - smooth(6.2, 7.2, age)); gain *= 1 - smooth(6.5, 7.3, age); tilt = push * .1;
      } else { x = -19 + age * 11; gain *= 1 - smooth(4, 5.4, age); }
      if (waiting) gain = 0;
      s.stops[k] = lerp(s.stops[k], push, 1 - Math.exp(-dt * 12));
      posePage(s.rig, k, { p: [x, DEPTH.release + y + wave(t + k * 2, .9, .25), z], yaw: wave(t + k, .5, .1), pitch: tilt, scale: .98, gain, push });
    }
  },
};
// One case at a time, for the articles: first against the old net, then the new.
function trial(s, dt) {
  const t = s.time, which = s.choice.fault, LAP = 6;
  if (s.tried !== which) { s.tried = which; s.begun = t; }
  const lap = Math.floor((t - s.begun) / LAP), age = (t - s.begun) % LAP, strict = s.film.reduced || lap % 2 === 1;
  if (s.strict !== strict) { s.strict = strict; s.film.onstrict?.(strict); }
  const k = which ? which - 1 : 3, caught = which > 0 && (strict || which === 1), meet = 1.7;
  let x, gain = smooth(0, .6, age), push = 0;
  if (caught) {
    const ram = age < meet ? 0 : Math.exp(-(age - meet) * 2.2) * Math.cos((age - meet) * 7);
    x = age < meet ? lerp(-24, -1.2, 1 - (1 - age / meet) ** 1.6) : -1.2 + (1 - ram) * 2 + .6;
    push = smooth(meet - .12, meet + .25, age); gain *= 1 - smooth(LAP - .6, LAP - .05, age);
    if (s.film.reduced) { x = 1.4; push = gain = 1; }
  } else { x = -24 + age * 12; gain *= 1 - smooth(4, 5.2, age); }
  for (let i = 0; i < 4; i++) {
    const on = i === k;
    posePage(s.rig, i, { p: on ? [x, DEPTH.release + wave(t, .9, .3), 0] : [-60, DEPTH.release, 0], yaw: wave(t, .5, .1), pitch: push * .1, scale: on ? 1.5 : .01, gain: on ? gain : 0, fault: which ? 1 : 0, push: on ? push : 0 });
  }
}

/* 6 ─ Notes ─────────────────────────────────────────────────────────────── */
const note = k => ({
  layout: `note-${k}`, act: 'figure',
  options: film => ({ ink: film.figures[k] }),
  view(h, s) {
    const P = s.portrait, t = s.time, fov = 34, d = Math.max(70, s.film.distance(lerp(34, 18.5, P), fov)), side = k % 2 ? 1 : -1;
    return shot(under, {
      eye: [side * lerp(10, 2, h) + wave(t, .2, .6), DEPTH.notes + 1.5, d], at: [0, DEPTH.notes, 0], fov, shift: [lerp(.36, 0, P), lerp(.02, aloft(s, `note-${k}`), P)],
      bird: { ...still().bird, p: [0, DEPTH.notes + 40, 0], scale: .5 }, deep: [.0009, .0022, .0075], shallow: [.006, .02, .06], shafts: .35,
      focus: d, aperture: 5, current: [.4, .3, 0, 0], exposure: 1.2, turbulence: 20,
    });
  },
});

/* 7 ─ Blue without pigment ──────────────────────────────────────────────── */
const feather = {
  layout: 'feather',
  view(h, s) {
    const P = s.portrait, k = smoother(0, 1, h), d = lerp(66, 15, k) * lerp(1, 1.25, P);
    return shot(under, {
      eye: [Math.sin(-.5 + k * .8) * d, DEPTH.feather + lerp(0, 8, k), Math.cos(-.5 + k * .8) * d], at: [lerp(0, 3, k), DEPTH.feather + lerp(0, 9, k), 0], fov: 34, roll: lerp(-24, -40, k), shift: [lerp(.34, .42, k) * (1 - P), .26 * P],
      deep: [.0003, .0010, .0040], shallow: [.002, .008, .03], shafts: .15, focus: d, aperture: lerp(5, 14, k), exposure: 1.15, current: [.1, .2, 0, 0],
    });
  },
};
const foam = {
  layout: 'foam',
  view(h, s) {
    const P = s.portrait, t = s.time, a = .5 + h * .9 + t * .05, d = lerp(34, 48, smoother(0, 1, h)) * lerp(1, 1.5, P);
    return shot(under, {
      eye: [Math.sin(a) * d, DEPTH.foam + lerp(2, 12, h), Math.cos(a) * d], at: [0, DEPTH.foam, 0], fov: 34, shift: [.42 * (1 - P), .28 * P],
      deep: [.0002, .0006, .0030], shallow: [.001, .004, .02], shafts: .1, focus: d - 9, aperture: 9, skin: .3, gain: 4.2, exposure: 1.4, bloom: .12, current: [.1, .1, 0, 0],
    });
  },
};

/* 8 ─ Up again ──────────────────────────────────────────────────────────── */
const dawn = {
  layout: 'dawn',
  view(h, s) {
    const P = s.portrait, t = s.time, fov = 36, k = smoother(0, 1, h), size = lerp(1, clamp(above(s, 'contact') / s.width, .8, 1), P), d = Math.max(46, s.film.distance(16 / size, fov));
    return shot({
      eye: [0, lerp(1.2, 5, k), d], at: [0, lerp(6, 9, k), 0], fov, shift: [lerp(.2, 0, P), lerp(0, .22 + (1 - size) * 1.2, P)],
      bird: { ...still().bird, p: [lerp(3, 5, k) + wave(t, .7, .4), lerp(4, 13.5, k) + wave(t, 1.1, .5), 2], scale: lerp(1.25, 1.1, P), yaw: 152 * RAD, pitch: lerp(38, 16, k) * RAD, roll: wave(t, .8, 3) * RAD, look: [(s.film.pointer.sx - .5) * .5, -.2], lift: 30 * RAD, beat: .62, fan: .9, tail: -.1 },
      flap: 8, sun: [.03, .05, -1], zenith: [.0026, .0058, .0210], horizon: [lerp(.088, .05, P), lerp(.0280, .017, P), lerp(.0150, .012, P)], haze: lerp(13, 20, P), deep: [.0008, .0022, .0070], glow: lerp(.75, .2, P), sheen: 1.1, gain: 1.15,
      splash: [lerp(.12, .8, k), 9, 3.4, 1], focus: d - 3, aperture: 6, swell: [.16, .5, 1, 34], exposure: 1.15, key: [-.5, .5, .5], rim: [-.6, .3, -.7],
    });
  },
  pose(s, h) {
    // The catch hangs across the bill.
    const { bird } = s, q = s.film.beak(bird);
    poseFish(s.rig, 0, { p: q.p, heading: q.across, scale: bird.scale * 1.9, phase: s.time * 9, sway: .24, gain: 1.6 });
  },
};

// A window closer to a square keeps the breadth of a wide one and sees more sky
// and water above and below, so the picture stays beside the words.
const framed = act => ({
  ...act,
  view(h, s) {
    s.wide = lerp(Math.max(1, 1.6 / s.aspect), 1, s.portrait);
    const state = act.view(h, s);
    if (s.wide > 1) state.fov = 2 * Math.atan(Math.tan(state.fov * RAD / 2) * s.wide) / RAD;
    return state;
  },
});

/** One shot per act, by the act's id. Every other act spells its own figure. */
const SCENES = { surface, refraction, dive, restore, release, feather, foam, contact: dawn };
export const homeShots = ids => { let k = 0; return ids.map(id => framed(SCENES[id] || note(k++))); };
