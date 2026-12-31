// Runs the picture: one pool of points, one camera, a list of shots and a
// playhead that the page moves by scrolling.
import { Stage } from '../core/stage.js';
import { RAD, attitude, clamp, lerp, normalize, rotate, smooth, smoother } from '../core/math.js';
import { HOVER, poseBird } from '../world/bird.js';
import { DEPTH } from '../world/depth.js';
import { Pace } from './pace.js';

// A full description of one instant. Shots override what they need, and any
// two of them can be blended because every value is a number.
export const still = () => ({
  eye: [0, 5, 46], at: [0, 6, 0], fov: 34, roll: 0, shift: [0, 0],
  bird: { ...HOVER, look: [0, 0] }, flap: 7,
  sun: [.25, .12, -1], zenith: [.0008, .0020, .0046], horizon: [.0030, .0100, .0200], deep: [.0003, .0014, .0030], shallow: [.008, .05, .075],
  exposure: 1.3, bloom: .1, vignette: .6, fade: 1, glow: .8, haze: 5.5, shafts: 0, sheen: 1, waterline: 0,
  focus: 40, aperture: 6, blur: 16, streak: .012, skin: .17, gain: 1, mirror: [0, .55, 1], fog: [0, 0, 0, 0],
  key: [-.35, .8, .55], rim: [.6, .5, -.6], swell: [.10, .55, .9, 0], current: [.3, .1, 0, 0], net: [0, 1, DEPTH.release, 0], splash: [0, 0, 0, 0], box: [90, 50, 90, 0],
  turbulence: 14, rate: 7, loose: .6,
});

export function blend(a, b, t) {
  if (typeof a === 'number') return a + (b - a) * t;
  if (Array.isArray(a)) return a.map((v, i) => blend(v, b[i], t));
  const out = {};
  for (const key in a) out[key] = blend(a[key], b[key], t);
  return out;
}

// The same line at which film.css moves the words below the picture.
const upright = matchMedia('(max-aspect-ratio: 1/1)');

// Points in use, sub-points per point, pixel ratio. The first is for machines
// that draw without a graphics card. Phones get finer pixels for the same tier:
// their screens are small but dense.
const TIERS = [[32768, 1, .6], [32768, 1, 1], [49152, 2, 1], [65536, 2, 1.25], [98304, 2, 1.25], [131072, 2, 1.5], [196608, 2, 1.5], [262144, 2, 1.75], [262144, 3, 2]];

function guess(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  if (/swiftshader|llvmpipe|basic render|software/i.test(name)) return 0;
  const small = Math.min(screen.width, screen.height) < 700 || matchMedia('(pointer: coarse)').matches;
  const memory = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 4;
  // Safari tells neither the model nor the memory, only that Apple made it.
  if (small) return /apple gpu/i.test(name) || (memory >= 6 && cores >= 6) ? 4 : 2;
  if (/apple m\d|nvidia|geforce|rtx|radeon (rx|pro)|arc/i.test(name)) return 7;
  return memory >= 8 && cores >= 8 ? 6 : 5;
}

export class Film {
  /**
   * shots: [{ layout, view(hold, scene), pose?(scene, hold), act?, options? }]
   * read(): the wanted playhead, `shot index + progress` where the last quarter
   * of every shot hands over to the next one.
   */
  constructor({ canvas, shots, builder, read, capacity, reduced = false, onframe }) {
    this.stage = new Stage(canvas, 1);
    Object.assign(this, { canvas, shots, builder, read, reduced, onframe });
    const forced = globalThis.alcedo?.tier, tier = forced ?? guess(this.stage.gl);
    this.locked = forced !== undefined;
    // One step above the guess may be tried once everything runs smoothly.
    this.pace = new Pace(tier, tier && Math.min(TIERS.length - 1, tier + 1));
    this.heavy = !this.tier;
    this.capacity = capacity || Math.max(65536, TIERS[Math.min(TIERS.length - 1, this.tier + 1)][0]);
    this.stage.allocate(this.capacity);
    this.time = 0; this.phase = 1.2; this.born = 0; this.last = 0;
    this.pointer = { x: .5, y: .5, sx: .5, sy: .5, press: 0, moved: 0, at: [0, 0, 0], drag: [0, 0, 0] };
    this.shocks = []; this.ripples = [];
    this.scene = { film: this, stage: this.stage, rig: this.stage.rig, time: 0, wide: 1, choice: {} };
    this.running = false;
    this.tick = this.tick.bind(this);
  }

  get tier() { return this.pace.tier; }

  async start() {
    this.fit();
    // The browser may only now jump to the part of the page the address names.
    let first;
    for (let i = 0; i < 3 && first !== this.nearest(this.read()); i++) await this.fetch(first = this.nearest(this.head = this.read()));
    // Everything begins as light lying on the water, then stands up.
    const state = this.look(this.head), at = state.at, spread = 30 * Math.max(1, this.stage.aspect * .7);
    this.stage.scatter((i, o) => {
      const a = i * 2.399963, r = Math.sqrt((i * .618034) % 1) * spread;
      o[0] = at[0] + Math.cos(a) * r; o[1] = Math.min(at[1], 0) - 1 + ((i * .7548) % 1) * .6; o[2] = at[2] + Math.sin(a) * r * .8;
    });
    this.born = this.time;
    if (this.reduced) this.print(); else this.play();
    this.preload(first);
    return this;
  }

  // Build the acts around the playhead first.
  async preload(from) {
    const order = this.shots.map((_, i) => i).sort((a, b) => Math.abs(a - from - .2) - Math.abs(b - from - .2));
    for (const i of order) {
      if (this.stopped) return;
      await this.fetch(i);
      if (this.reduced && Math.abs(i - this.head) < 1.2) this.print();
    }
    this.loaded = true;
  }
  async fetch(i) {
    const shot = this.shots[i];
    if (!shot || this.stage.has(shot.layout)) return;
    this.pending ??= new Map();
    if (!this.pending.has(shot.layout)) {
      this.pending.set(shot.layout, this.builder.build(shot.act || shot.layout, this.capacity, await shot.options?.(this) ?? {})
        .then(layout => { if (!this.stopped) this.stage.load(shot.layout, layout); }));
    }
    await this.pending.get(shot.layout);
  }
  // Swap one arrangement for a new one, for text that changes.
  async recast(i, options) {
    const shot = this.shots[i], layout = await this.builder.build(shot.act || shot.layout, this.capacity, options);
    this.stage.load(shot.layout, layout);
  }

  nearest(head) { return clamp(Math.round(head - .12), 0, this.shots.length - 1); }

  fit() {
    // The canvas has no size of its own while the page is being printed.
    const w = this.canvas.clientWidth || innerWidth || 1, h = this.canvas.clientHeight || innerHeight || 1;
    const [points, copies, ratio] = TIERS[this.tier];
    this.stage.active = Math.min(points, this.capacity);
    this.stage.copies = copies;
    // Never paint more pixels than a full HD screen and a half.
    const cap = Math.sqrt(3.2e6 / (w * h)), fine = w * h < 5e5 ? 1.4 : 1;
    this.stage.resize(w, h, Math.min(devicePixelRatio || 1, ratio * fine, cap));
    this.scene.aspect = this.stage.aspect = w / h;
    this.scene.portrait = upright.matches ? 1 : 0;
    this.scene.width = w; this.scene.height = h;
  }

  // Distance at which `half` world units fill half the frame's width.
  distance(half, fov) { return half / (Math.tan(fov * RAD / 2) * this.scene.aspect * this.scene.wide); }

  look(head) {
    const last = this.shots.length - 1, i = clamp(Math.floor(head), 0, last), part = clamp(head - i);
    const hold = clamp(part / .75), hand = i < last ? clamp((part - .75) / .25) : 0;
    const { scene } = this;
    let state = this.shots[i].view(hold, scene);
    if (hand > 0) state = blend(state, this.shots[i + 1].view(0, scene), smoother(0, 1, hand));
    Object.assign(this, { index: i, hold, hand });
    return state;
  }

  // Cut to another shot without running through the ones in between.
  leap(head, seconds = 1.5) {
    if (this.reduced) { this.head = head; return this.print(); }
    this.jump = { from: this.showing, state: this.state, start: this.time, seconds };
    this.head = head;
  }

  tick(now) {
    if (!this.running) return;
    this.handle = requestAnimationFrame(this.tick);
    const gap = this.last ? now - this.last : 16;
    // Behind an open page of text the water moves at half the rate.
    if (this.calm && gap < 30) return;
    // A slow machine finishes one picture before it is asked for the next, so
    // the page around it never has to wait.
    if (this.heavy && !this.stage.finished()) return;
    this.last = now;
    if (this.calm) this.pace.rest(); else this.govern(gap);
    this.rate = (this.rate ?? 16) + (gap - (this.rate ?? 16)) * .05;
    // Slow frames take several steps: the picture may skip, but never lags.
    const span = Math.min(gap / 1000, .3), steps = Math.ceil(span / .06), dt = span / steps;
    for (let i = 0; i < steps; i++) {
      this.head += (this.read() - this.head) * (1 - Math.exp(-dt * 6.5));
      this.advance(dt);
    }
    this.render();
    this.prove();
    if (this.heavy) this.stage.fence();
  }

  advance(dt, exact = false) {
    const { scene, stage, pointer } = this;
    this.time += dt;
    scene.time = this.time;
    let state = this.look(this.head);
    const last = this.shots.length - 1;
    let from = this.shots[this.index].layout, to = this.shots[Math.min(last, this.index + 1)].layout, mix = clamp((this.hand - .04) / .9);
    if (!stage.has(to)) { to = from; mix = 0; }
    if (!stage.has(from)) { from = stage.has(to) ? to : this.showing; to = from; mix = 0; this.fetch(this.index); }
    if (this.jump) {
      const t = clamp((this.time - this.jump.start) / this.jump.seconds), goal = mix > .5 ? to : from;
      state = blend(this.jump.state, state, smoother(0, 1, t));
      from = this.jump.from; to = goal; mix = t;
      if (t >= 1) { this.jump = null; from = to = goal; mix = 0; }
    }
    if (!from) return;
    this.showing = mix > .5 ? to : from;
    this.state = state;

    this.phase += dt * state.flap;
    const bird = { ...state.bird, phase: this.phase };
    poseBird(stage.rig, bird, this.time);
    scene.bird = bird;
    this.shots[this.index].pose?.(scene, this.hold, dt);
    if (this.hand > 0) this.shots[this.index + 1]?.pose?.(scene, 0, dt);

    // The visitor leans the camera a little and leaves a wake.
    const ease = 1 - Math.exp(-dt * 5);
    pointer.sx += (pointer.x - pointer.sx) * ease; pointer.sy += (pointer.y - pointer.sy) * ease;
    pointer.press += ((this.time - pointer.moved < .16 ? 1 : 0) - pointer.press) * (1 - Math.exp(-dt * 6));
    const far = Math.hypot(...state.eye.map((v, i) => v - state.at[i])), lean = (state.lean ?? .035) * far;
    const eye = [state.eye[0] + (pointer.sx - .5) * lean * 2, state.eye[1] - (pointer.sy - .5) * lean, state.eye[2]];
    stage.aim({ eye, target: state.at, fov: state.fov * RAD, roll: state.roll * RAD, shift: state.shift });
    const aim = stage.ray(pointer.x * stage.width, pointer.y * stage.height);
    const spot = eye.map((v, i) => v + aim[i] * state.focus), drag = spot.map((v, i) => (v - pointer.at[i]) / Math.max(dt, .008));
    pointer.at = spot;
    const speed = Math.hypot(...drag), limit = Math.min(1, 40 / (speed + 1e-3));
    pointer.drag = pointer.drag.map((v, i) => lerp(v, drag[i] * limit, ease));

    this.shocks = this.shocks.filter(s => this.time - s.at < 2.4).slice(-4);
    this.ripples = this.ripples.filter(r => this.time - r.at < 7).slice(-8);
    const shock = new Float32Array(16), ripple = new Float32Array(32);
    this.shocks.forEach((s, i) => shock.set([...s.p, Math.max(.001, this.time - s.at)], i * 4));
    this.ripples.forEach((r, i) => ripple.set([r.x, r.z, Math.max(.001, this.time - r.at), r.force], i * 4));

    const age = this.time - this.born, wake = exact ? 60 : lerp(1.1, state.rate, smooth(.1, 2.8, age));
    stage.step(dt, {
      from, to, mix, uTime: this.time, uTurbulence: state.turbulence, uRate: wake, uLoose: state.loose,
      uKey: normalize(state.key), uRim: normalize(state.rim), uSheen: [(pointer.sx - .5) * 1.1, (.5 - pointer.sy) * .9, 0],
      uRayOrigin: [...eye, .055], uRayDirection: [...aim, this.reduced ? 0 : pointer.press], uDrag: [...pointer.drag, .9],
      uShock: shock, uRipple: ripple, uSwell: state.swell, uBox: state.box, uCurrent: state.current, uNet: state.net, uSplash: state.splash, uGlow: [0, 0, 0, 0],
    });
  }

  render() {
    const { stage, state } = this;
    if (!state) return;
    stage.paint({
      gain: state.gain, focus: state.focus, aperture: state.aperture, maxBlur: state.blur, streak: state.streak, skin: state.skin,
      mirror: state.mirror[1] > .02 ? state.mirror : undefined, fog: state.fog, time: this.time,
      look: {
        uSun: normalize(state.sun), uZenith: state.zenith, uHorizon: state.horizon, uDeep: state.deep, uShallow: state.shallow,
        uGrade: [state.exposure, state.bloom, state.vignette, state.fade * smooth(0, .9, this.time - this.born + (this.reduced ? 1 : 0))],
        uAir: [state.glow, state.shafts, state.sheen, this.time], uWaterline: state.waterline, uHaze: state.haze,
      },
    });
    this.onframe?.(this);
  }

  // One finished picture, for visitors who asked for less motion.
  print(head = this.read(), at = 4) {
    this.head = head;
    this.rewind(at - .72);
    for (let i = 0; i < 6; i++) this.advance(.12, true);
    this.render();
    this.prove();
  }
  // Turn the clock back, along with everything that was timed by it.
  rewind(time) {
    Object.assign(this, { time, jump: null, shocks: [], ripples: [] });
    this.pointer.moved = -1;
    Object.assign(this.scene, { verdict: undefined, runs: undefined, tried: undefined });
  }

  // Hold the picture as it stands, or let it run on.
  hush(reduced) {
    if (this.reduced === reduced) return;
    this.reduced = reduced;
    if (!reduced) return this.play();
    this.pause();
    // A picture caught while it is still coming together is finished first.
    if (this.jump || this.hand > .02 || this.time - this.born < 3.2) this.print(); else this.render();
  }

  // Keep the picture smooth on whatever is drawing it.
  govern(gap) {
    if (this.locked || this.time - this.born < 1.2 || !this.pace.feed(gap, this.loaded)) return;
    this.heavy = !this.tier;
    this.fit();
  }

  // Some drivers accept every call and still draw nothing. Once a whole picture
  // should be standing there, look whether it is.
  prove() {
    if (this.proven || !this.showing || this.jump || this.state.fade < .9 || (!this.reduced && this.time - this.born < 3)) return;
    this.proven = true;
    if (this.stage.works()) return;
    // Look twice before giving up on it.
    this.advance(.12, true);
    this.render();
    if (!this.stage.works()) this.onblank?.();
  }

  touch(x, y) { Object.assign(this.pointer, { x: x / this.scene.width, y: y / this.scene.height, moved: this.time }); }
  // Where the pointer meets the water, or a plane through the focus.
  meet(x, y) {
    const d = this.stage.ray(x, y), { eye } = this.stage, { state } = this;
    const t = d[1] < -.01 && eye[1] > .2 ? Math.min(eye[1] / -d[1], 160) : state.focus;
    return eye.map((v, i) => v + d[i] * t);
  }
  strike(x, y) {
    const p = this.meet(x, y);
    this.shocks.push({ p, at: this.time });
    if (Math.abs(p[1]) < .5) this.drop(p[0], p[2], .7);
  }
  drop(x, z, force = .4) { this.ripples.push({ x, z, force, at: this.time }); }

  // World position of the bill, for whatever the bird carries.
  beak(bird) {
    const body = attitude(bird.yaw, bird.pitch, bird.roll), turn = attitude(bird.look[0], bird.look[1], 0), pivot = [2.1, .25, 0];
    const head = rotate(turn, [6.6, -.12, 0]);
    const p = rotate(body, head.map((v, i) => v + pivot[i])).map((v, i) => bird.p[i] + v * bird.scale);
    return { p, across: rotate(body, rotate(turn, [.16, .74, .66])) };
  }

  play() { if (!this.running && !this.reduced && !this.stopped) { this.running = true; this.last = 0; this.handle = requestAnimationFrame(this.tick); } }
  pause() { this.running = false; cancelAnimationFrame(this.handle); }
  stop() { this.pause(); this.stopped = true; }
}
