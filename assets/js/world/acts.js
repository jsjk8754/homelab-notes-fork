// Every act of the site as one arrangement of the same pool of points.
import { Cast, Layout, castGuilds } from '../core/layout.js';
import { TAU, randomizer } from '../core/math.js';
import { KIND } from '../core/shaders.js';
import { buildBird } from './bird.js';
import { DEPTH, RING, SHEET } from './depth.js';
import { buildDrift, buildPond, buildSplash } from './pond.js';
import { buildScript } from './script.js';
import { FILES, FISH, buildFish, buildRay, buildShoal } from './shoal.js';
import { buildNet, buildPages } from './gate.js';
import { buildFeather, buildFoam, buildPerch } from './plume.js';

// Guilds keep their slots from act to act: the bird is always the same points.
const SHARES = { bird: .42, script: .22, water: .23, dust: .13 };

export class Workshop {
  constructor(count, seed = 7) {
    this.count = count;
    this.seed = seed;
    this.slots = castGuilds(count, SHARES, randomizer(seed));
    this.kept = new Map();
  }
  // Models used by several acts are built once.
  model(name, build) {
    if (!this.kept.has(name)) {
      const cast = new Cast();
      build(cast, randomizer(this.seed + name.length * 131));
      this.kept.set(name, cast);
    }
    return this.kept.get(name);
  }
  bird() { return this.model('bird', (cast, random) => buildBird(cast, random, this.slots.bird.length * 1.12)); }
  // [[guild, …], …models]: several models share the guilds by weight.
  compose(parts) {
    const layout = new Layout(this.count);
    for (const [guilds, ...models] of parts) {
      const slots = guilds.length === 1 ? this.slots[guilds[0]] : guilds.flatMap(g => this.slots[g]);
      const random = randomizer(this.seed + slots.length);
      const weights = models.map(m => (Array.isArray(m) ? m[0] : 1)), sum = weights.reduce((a, b) => a + b, 0);
      const split = models.length === 1 ? [slots] : (hands => { slots.forEach(s => { let r = random() * sum, i = 0; while ((r -= weights[i]) > 0 && i < weights.length - 1) i++; hands[i].push(s); }); return hands; })(models.map(() => []));
      models.forEach((m, i) => {
        const source = Array.isArray(m) ? m[1] : m;
        let cast = source;
        if (typeof source === 'function') { cast = new Cast(); source(cast, random, split[i].length); }
        cast.deal(layout, split[i], random);
      });
    }
    return layout;
  }
}

function shift(cast, x, y, z) {
  const { place } = cast.sheet;
  for (let i = 0; i < cast.size; i++) { place[i * 4] += x; place[i * 4 + 1] += y; place[i * 4 + 2] += z; }
}

// The mark around whatever the check has found, and the sheet of light that
// passes over the files.
function buildRing(cast, random, count) {
  for (let i = 0; i < count; i++) {
    const a = random() * TAU, dash = Math.floor(a / TAU * 48) % 2, outer = random() < .3, r = outer ? 1.34 : 1;
    cast.push({ p: [Math.cos(a) * r, Math.sin(a) * r, (random() - .5) * .04], n: [0, 0, 1], t: [-Math.sin(a), Math.cos(a), 0], reach: .05,
      kind: KIND.bone, id: RING, color: [1, .5, .12], gloss: 0, size: .09 + random() * .05, energy: outer ? dash * .3 : .5 });
  }
}
function buildSheet(cast, random, count) {
  for (let i = 0; i < count; i++) {
    const line = random() < .55, y = (random() - .5) * 26, z = (random() - .5) * 9;
    cast.push({ p: [(random() - .5) * .05, y, line ? Math.round(z) : z], n: [-1, 0, 0], t: [0, 1, 0], reach: .5, kind: KIND.bone, id: SHEET,
      color: [.7, .96, 1], blue: .3, gloss: 0, size: .07 + random() * .05, energy: line ? .22 : .06 });
  }
}

// Orange belongs to the catch, so the dust stays blue until the sun is up.
const dust = (cast, random, n) => buildDrift(cast, random, n);
const embers = (cast, random, n) => buildDrift(cast, random, n, { warm: .35 });
const pond = (cast, random, n) => buildPond(cast, random, n, { z: 46 });
const deep = (build, y, options) => (cast, random, n) => { build(cast, random, n, options); shift(cast, 0, y, 0); };

export const ACTS = {
  surface: (shop, { word }) => shop.compose([
    [['bird'], shop.bird()], [['script'], (c, r, n) => buildScript(c, r, n, word.ink, word)], [['water'], pond], [['dust'], dust],
  ]),
  refraction: shop => shop.compose([
    [['bird'], shop.bird()],
    [['script'], [.40, (c, r, n) => buildFish(c, r, n, FISH, { ember: 1, energy: .8 })], [.30, (c, r, n) => buildFish(c, r, n, FISH + 1, { energy: .55 })],
      [.10, (c, r, n) => buildRay(c, r, n, 0)], [.10, (c, r, n) => buildRay(c, r, n, 1, { color: [1, .62, .25] })], [.10, (c, r, n) => buildRay(c, r, n, 2, { energy: .8 })]],
    [['water'], pond], [['dust'], dust],
  ]),
  dive: shop => shop.compose([[['bird'], shop.bird()], [['script'], buildSplash], [['water'], pond], [['dust'], dust]]),
  restore: shop => shop.compose([
    [['bird'], shop.bird()],
    [['script', 'water'], [.86, buildShoal], [.05, buildRing], [.09, buildSheet]],
    [['dust'], dust],
  ]),
  release: shop => shop.compose([[['bird', 'script', 'water'], [.46, buildNet], [.54, buildPages]], [['dust'], dust]]),
  figure: (shop, { ink, half = 17, tint, y = DEPTH.notes }) => shop.compose([
    [['bird', 'script'], (c, r, n) => { const scale = Math.min(half * 2 / ink.width, 17 / ink.height); buildScript(c, r, n, ink, { scale, y: y - ink.height * scale / 2, z: 0, tint }); }],
    [['water', 'dust'], dust],
  ]),
  feather: shop => shop.compose([[['bird', 'script', 'water'], deep(buildFeather, DEPTH.feather)], [['dust'], dust]]),
  foam: shop => shop.compose([[['bird', 'script', 'water'], deep(buildFoam, DEPTH.foam)], [['dust'], dust]]),
  dawn: shop => shop.compose([
    [['bird'], shop.bird()], [['script'], [.3, (c, r, n) => buildFish(c, r, n, FISH, { ember: 1, energy: 1 })], [.7, buildSplash]],
    [['water'], pond], [['dust'], embers],
  ]),
  perch: shop => shop.compose([[['bird'], shop.bird()], [['script', 'water'], buildPerch], [['dust'], dust]]),
};
export { FILES };
