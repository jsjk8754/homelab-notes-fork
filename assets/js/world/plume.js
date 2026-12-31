// The same blue at three scales: a feather, its barbs, and the spongy keratin
// inside a barb that scatters blue light although it holds no blue pigment.
import { KIND } from '../core/shaders.js';
import { TAU, add, clamp, cross, lerp, normalize, smooth } from '../core/math.js';

/** One body feather, `long` units tall, standing at the origin and curving to +X. */
export function buildFeather(cast, random, count, { long = 34, wide = 13, energy = 1 } = {}) {
  const spine = s => [Math.sin(s * 1.15) * long * .17 * s, (s - .5) * long, -s * s * 3.2];
  const barbs = 150, tones = Array.from({ length: barbs * 2 }, () => .35 + random() ** 1.6 * 1.25);
  const lifts = Array.from({ length: barbs * 2 }, () => (random() - .5));
  for (let i = 0; i < count; i++) {
    const r = random();
    if (r < .05) {
      const s = random(), a = random() * TAU, w = lerp(.34, .05, s) * (s < .06 ? .8 : 1), p = spine(s);
      cast.push({ p: [p[0] + Math.cos(a) * w, p[1], p[2] + Math.sin(a) * w], n: [Math.cos(a), 0, Math.sin(a)], t: [0, 1, 0], kind: KIND.still, flex: .3, reach: .25,
        color: [.92, .97, 1], blue: .15, solid: .9, gloss: 1, size: .1, energy: energy * .32 });
      continue;
    }
    const j = Math.floor(random() ** .92 * barbs), side = random() < .5 ? -1 : 1, k = j * 2 + (side > 0 ? 1 : 0);
    const s0 = lerp(.07, .985, (j + .5) / barbs), down = smooth(.34, .12, s0), t = random() ** .85;
    const half = wide * .5 * Math.sin(Math.PI * clamp(s0 * .82 + .13)) ** .75 * (1 - .15 * down);
    // Barbs leave the shaft steeply and bend outwards. Down near the root curls.
    const p0 = spine(s0), angle = lerp(.62, .98, smooth(1, .1, s0)) + lifts[k] * .05 + t * .28;
    const far = t * half * 1.25, curl = down * Math.sin(t * 5 + lifts[k] * 9) * 1.3;
    const x = side * Math.sin(angle) * far, y = Math.cos(angle) * far * .92 + curl * .35, z = -(t * t) * half * .32 + lifts[k] * (.25 + down * 2.4) * t + curl * .5;
    // Barbules hook sideways off each barb and make the vane look woven.
    const hook = (random() - .5) * lerp(.55, .22, t) * (1 + down * 1.6), tip = smooth(.72, 1, s0);
    const dir = normalize([side * Math.sin(angle), Math.cos(angle), -.4 * t]);
    const blue = clamp(smooth(.22, .5, s0 + t * .12));
    cast.push({
      p: [p0[0] + x + dir[1] * hook * side * .5, p0[1] + y - Math.abs(hook) * .35, p0[2] + z + hook * .16], n: normalize([side * t * .75, .12, .8 + lifts[k] * .6]), t: dir,
      kind: KIND.still, flex: .4 + 1.6 * down * t, reach: lerp(.32, .5, down),
      color: blue > .5 ? [.08, lerp(.46, .74, tip), lerp(.72, .95, tip)] : [.24, .34, .42], blue: blue * .98, solid: .55, gloss: .9, size: .085 + random() * .035,
      energy: energy * tones[k] * lerp(.12, .30, blue) * (1 - .35 * t) * (Math.abs(hook) < .05 ? 1.5 : .8),
    });
  }
}

/** A sphere of gyroid foam. */
export function buildFoam(cast, random, count, { radius = 12, cell = 9.6, energy = 1 } = {}) {
  const k = TAU / cell, f = (x, y, z) => Math.sin(k * x) * Math.cos(k * y) + Math.sin(k * y) * Math.cos(k * z) + Math.sin(k * z) * Math.cos(k * x);
  const slope = (x, y, z) => [
    k * (Math.cos(k * x) * Math.cos(k * y) - Math.sin(k * z) * Math.sin(k * x)),
    k * (Math.cos(k * y) * Math.cos(k * z) - Math.sin(k * x) * Math.sin(k * y)),
    k * (Math.cos(k * z) * Math.cos(k * x) - Math.sin(k * y) * Math.sin(k * z)),
  ];
  let made = 0;
  while (made < count) {
    let p = [(random() * 2 - 1) * radius, (random() * 2 - 1) * radius, (random() * 2 - 1) * radius];
    const r = Math.hypot(...p);
    if (r > radius * (.94 + .06 * Math.sin(p[0] * .9 + p[1] * .7))) continue;
    // Newton steps settle the point on the wall of a pore.
    const wall = random() < .5 ? .34 : -.34;
    let g;
    for (let i = 0; i < 4; i++) { g = slope(...p); const v = f(...p) - wall, l = g[0] ** 2 + g[1] ** 2 + g[2] ** 2 + 1e-4; p = add(p, g, -v / l); }
    if (Math.abs(f(...p) - wall) > .05) continue;
    const n = normalize(g).map(v => v * Math.sign(wall)), t = normalize(cross(n, [.3, 1, .2]));
    cast.push({ p, n, t, kind: KIND.lattice, reach: .12, color: [.10, .55, .86], blue: 1, solid: 1, gloss: .8, size: .085 + random() * .04,
      energy: energy * (.07 + .22 * random() ** 2) * lerp(.35, 1.5, smooth(.35, 1, r / radius)) });
    made++;
  }
}

/** Something to sit on: a bent, mossy branch along X through the origin. */
export function buildPerch(cast, random, count, { long = 46, energy = 1 } = {}) {
  const path = s => [(s - .42) * long, -1.1 + Math.sin(s * 5.1 + .6) * .9 + (s - .42) * 5.2, Math.sin(s * 3.7) * 1.6 - 1];
  const twigs = [[.16, 1.1, .5, 6], [.31, -.9, .2, 4], [.63, 1.0, -.6, 7], [.8, -.8, .7, 5], [.9, 1.2, .1, 4]];
  for (let i = 0; i < count; i++) {
    const twig = random() < .24 ? twigs[Math.floor(random() * twigs.length)] : null, s = random(), a = random() * TAU;
    let p, r, t;
    if (twig) {
      const base = path(twig[0]), run = s * twig[3];
      p = [base[0] + run * .62, base[1] + run * twig[1] * .62 + Math.sin(s * 4) * .2, base[2] + run * twig[2]];
      t = normalize([.62, twig[1] * .62, twig[2]]); r = lerp(.26, .05, s);
    } else { p = path(s); const q = path(s + .01); t = normalize([q[0] - p[0], q[1] - p[1], q[2] - p[2]]); r = lerp(.95, .42, s) * (1 + .13 * Math.sin(s * 71) + .1 * Math.sin(a * 5 + s * 40)); }
    const side = normalize(cross(t, [0, 0, 1])), up = cross(side, t), n = normalize(add([side[0] * Math.cos(a), side[1] * Math.cos(a), side[2] * Math.cos(a)], up, Math.sin(a)));
    const moss = n[1] > .25 && random() < .4, bark = .35 + .9 * Math.abs(Math.sin(a * 7 + Math.sin(s * 60) * 1.4));
    cast.push({
      p: add(p, n, r + (moss ? random() * .3 : 0)), n, t: moss ? n : t, kind: KIND.still, flex: 0, reach: moss ? .14 : .2,
      color: moss ? [.18, .62, .56] : [.40, .52, .60], blue: moss ? .5 : .1, solid: 1, gloss: .5, size: .1,
      energy: energy * (moss ? .13 + .25 * random() : .16 * bark),
    });
  }
}
