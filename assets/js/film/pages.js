// Shots for the pages around the film. Every `data-shot` element is an empty
// window in the document; its picture is hung exactly behind it, so the layout
// stays in CSS and the camera follows.
import { RAD, clamp, lerp, normalize, smooth, smoother } from '../core/math.js';
import { DEPTH } from '../world/depth.js';
import { ink } from '../world/ink.js';
import { blend, still } from './film.js';
import { release, restore, shot, under } from './home.js';

export const SCRIPT = "'Alcedo Script','Instrument Serif','Alcedo Display','Diphylleia',serif";
const wave = (t, speed, by = 1) => Math.sin(t * speed) * by;
const hidden = { ...still().bird, p: [0, 400, 0], scale: .01 };

// Subjects: where they stand, how much room they need and how they are lit.
const SUBJECTS = {
  figure: {
    act: 'figure', at: [0, DEPTH.notes, 0], half: [18.6, 9.4], fov: 34,
    from: (s, i) => { const a = wave(s.time + i * 9, .23, .16) + (s.film.pointer.sx - .5) * .5; return [Math.sin(a), .03, Math.cos(a)]; },
    look: () => shot(under, { bird: hidden, deep: [.0009, .0022, .0075], shallow: [.006, .02, .06], shafts: .35, current: [.4, .3, 0, 0], exposure: 1.2, turbulence: 20 }),
  },
  restore: {
    act: 'restore', at: [0, DEPTH.restore + 1, -2], half: [21.5, 17], fov: 36, pose: restore.pose,
    from: s => normalize([-.16 + (s.film.pointer.sx - .5) * .2, .05, 1]),
    look: s => restore.view(1, s),
  },
  release: {
    act: 'release', at: [-1, DEPTH.release, 0], half: [17, 14.5], fov: 34, pose: release.pose,
    from: s => { const a = -.8 + wave(s.time, .16, .03) + (s.film.pointer.sx - .5) * .2; return normalize([Math.sin(a), .17, Math.cos(a)]); },
    look: s => release.view(1, s),
  },
  perch: {
    act: 'perch', at: [-1.4, 3, 0], half: [8.6, 6.6], fov: 30,
    from: s => normalize([-.12 + (s.film.pointer.sx - .5) * .16, .05, 1]),
    look(s) {
      // Quick glances with long holds, the way the bird really moves its head.
      const t = s.time, beat = Math.floor(t / 1.9), roll = Math.abs(Math.sin(beat * 91.7) * 43758.5) % 1, next = Math.abs(Math.sin((beat + 1) * 91.7) * 43758.5) % 1;
      const glance = lerp(roll, next, smoother(.88, 1, (t / 1.9) % 1)), chase = s.film.pointer.sx;
      return shot({
        bird: { ...still().bird, p: [0, 2.7 + wave(t, 1.6, .02), 0], scale: 1, yaw: 205 * RAD, pitch: (50 + wave(t, 1.6, .5)) * RAD, fold: 1, lift: -58 * RAD, sweep: .5, twist: 0, beat: 0, fan: .05, tail: wave(t, .9, .04),
          look: [(.5 - chase) * 1.3 + (glance - .5) * .5, (-52 + (glance - .5) * 12 + (.5 - s.film.pointer.sy) * 26) * RAD] },
        horizon: [.0040, .0130, .0260], zenith: [.0006, .0018, .0046], glow: .9, mirror: [0, 0, 0], aperture: 4, exposure: 1.32, waterline: -26, swell: [.1, .55, .9, 10], current: [.2, .2, 0, 0],
      });
    },
  },
};

// Hang a subject in a window: centre it there and step back until it fits.
function hang(s, box, { at, half, fov, from, look }, i) {
  const state = look(s), tan = Math.tan(fov * RAD / 2), w = clamp(box.width / s.width, .1, 1), h = clamp(box.height / s.height, .1, 1);
  const d = Math.max(half[0] / (tan * s.aspect * w), half[1] / (tan * h)), gaze = from(s, i);
  state.eye = at.map((v, k) => v + gaze[k] * d);
  state.at = [...at];
  state.fov = fov;
  state.shift = [clamp((box.x + box.width / 2) / s.width * 2 - 1, -1.5, 1.5), clamp(1 - (box.y + box.height / 2) / s.height * 2, -1.8, 1.8)];
  state.focus = d;
  return state;
}

export class Pages {
  constructor(root = document) {
    this.panes = [...root.querySelectorAll('[data-shot]')].map((el, i) => ({ el, i, kind: el.dataset.shot, figure: el.dataset.figure }));
    this.hovered = null;
    this.shots = this.panes.map(pane => this.shot(pane));
  }

  shot(pane) {
    const subject = SUBJECTS[pane.kind] || SUBJECTS.figure;
    return {
      act: subject.act,
      layout: subject.act === 'figure' ? `figure-${pane.i}` : subject.act,
      options: async () => (subject.act === 'figure' ? { ink: await ink(pane.figure, SCRIPT, { size: 300 }) } : {}),
      pose: subject.pose,
      view: (hold, s) => {
        const box = this.box(pane, s), state = hang(s, box, subject, pane.i);
        const away = smoother(.1, 1, 1 - box.seen) * (this.alone(pane.i) ? 1 : 0);
        this.away = this.panes.length > 1 ? Math.min(away, this.away ?? 1) : away;
        return away ? blend(state, this.open(state), away) : state;
      },
    };
  }

  // Text comes up from below as the camera sinks into empty water.
  open(state) {
    const drop = 24 + state.focus * Math.tan(state.fov * RAD / 2) * 2.2, down = v => [v[0], v[1] - drop, v[2]];
    return { ...state, eye: down(state.eye), at: down(state.at), shift: [0, 0], fade: .56, aperture: 3, blur: 4.5, gain: state.gain * .75, shafts: state.shafts * .5 };
  }
  alone(i) {
    const { rects } = this, here = rects?.[i];
    if (!here) return true;
    return [i - 1, i + 1].every(k => !rects[k] || Math.abs(rects[k].y - here.y) > innerHeight * 1.3);
  }

  measure(s) {
    this.rects = this.panes.map(({ el }) => { const { x, y, width, height } = el.getBoundingClientRect(); return { x, y, width, height }; });
  }
  box({ i }, s) {
    if (!this.rects) this.measure();
    const r = this.rects[i], seen = clamp((Math.min(s.height, r.y + r.height) - Math.max(0, r.y)) / Math.min(r.height || 1, s.height));
    const box = { ...r, seen };
    // The first picture waits in view beside the heading, a hovered one comes to it.
    const middle = r.y + r.height / 2, low = s.height * (s.portrait > .5 ? .62 : .54);
    if (i === 0 && middle > low) { box.y -= middle - low; box.seen = 1; }
    else if (this.hovered === i) { box.y = clamp(middle, s.height * .34, s.height * .66) - r.height / 2; box.seen = 1; }
    return box;
  }

  read() {
    this.measure();
    this.away = undefined;
    if (this.hovered !== null) return this.hovered;
    const line = innerHeight * .5, y = this.rects.map(r => r.y + r.height / 2 - line), last = y.length - 1;
    if (last < 1 || y[0] >= 0) return 0;
    for (let i = 0; i < last; i++) {
      if (y[i + 1] < 0) continue;
      const u = -y[i] / (y[i + 1] - y[i] || 1);
      return i + (u < .34 ? .74 * u / .34 : u > .66 ? 1 : .75 + .25 * (u - .34) / .32);
    }
    return last;
  }

  hover(i) { this.hovered = i; }
}
