// Water, dust and light: the matter around the bird.
import { KIND } from '../core/shaders.js';
import { TAU, clamp, lerp, normalize } from '../core/math.js';

// The surface, sampled so that it looks evenly dense from a low camera.
export function buildPond(cast, random, count, { x = 0, z = 0, near = 4, far = 150, spread = 1.15, energy = 1 } = {}) {
  for (let i = 0; i < count; i++) {
    const s = random(), dist = 1 / lerp(1 / far, 1 / near, s ** 1.25);
    const side = (random() * 2 - 1) * (dist * spread + 6);
    cast.push({
      p: [x + side, 0, z - dist], n: [0, 1, 0], kind: KIND.water, reach: .5, t: [1, 0, 0],
      color: [.20, .52, .66], blue: .55, gloss: .3, size: clamp(.07 + dist * .0016, .06, .3),
      energy: energy * (.10 + .22 * random() ** 3) * (random() < .06 ? 2.6 : 1),
    });
  }
}

// Dust above the water, marine snow below it. The box travels with the eye.
export function buildDrift(cast, random, count, { warm = 0, energy = 1 } = {}) {
  for (let i = 0; i < count; i++) {
    const big = random() ** 7, ember = random() < warm;
    cast.push({
      p: [random(), random(), random()], n: [0, 0, 1], kind: KIND.drift, reach: .06, t: [0, 1, 0],
      color: ember ? [1, .55, .2] : [.45, .78, .9], blue: ember ? 0 : .2, gloss: 0,
      size: .07 + big * .34, energy: energy * (.05 + .3 * random() ** 2) * (1 - big * .55),
    });
  }
}

// The crown thrown up by a dive. x: angle, y: how far, z: when.
export function buildSplash(cast, random, count) {
  for (let i = 0; i < count; i++) {
    const a = random(), far = random() ** 1.6, late = random() ** 2;
    cast.push({
      p: [a, .05 + far, late], n: [0, 1, 0], t: normalize([Math.cos(a * TAU), .4, Math.sin(a * TAU)]), kind: KIND.splash, reach: .3,
      color: [.7, .92, 1], blue: .35, gloss: .4, size: .07 + random() ** 3 * .16, energy: .12 + .4 * random() ** 3,
    });
  }
}
