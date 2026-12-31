// Letters made of feathers. Every stroke gets a bright shaft along its middle
// and barbs that sweep from the shaft to the edge, whatever the typeface.
import { KIND } from '../core/shaders.js';
import { clamp, lerp, normalize, smooth } from '../core/math.js';

// Exact Euclidean distance to the nearest empty pixel (Felzenszwalb).
function distances(ink, w, h) {
  const far = 1e9, d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = ink[i] > 127 ? far : 0;
  const longest = Math.max(w, h), f = new Float32Array(longest), v = new Int32Array(longest), z = new Float32Array(longest + 1);
  const pass = (offset, stride, n) => {
    for (let q = 0; q < n; q++) f[q] = d[offset + q * stride];
    let k = 0;
    v[0] = 0; z[0] = -far; z[1] = far;
    for (let q = 1; q < n; q++) {
      let s;
      do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = far;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[offset + q * stride] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
  return d;
}

function soften(d, w, h) {
  const out = new Float32Array(d.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    out[i] = (d[i] * 4 + (d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) * 2 + d[i - w - 1] + d[i - w + 1] + d[i + w - 1] + d[i + w + 1]) / 16;
  }
  return out;
}

const scramble = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * ink: { data: Uint8 alpha, width, height } of drawn text.
 * place: maps (u, v) in glyph pixels to the world: { x, y, z, scale }.
 */
export function buildScript(cast, random, count, ink, { x: ox = 0, y: oy = 0, z: oz = 0, scale = .05, energy = 1, flow = [.35, 1], blue = 1, tint = [.09, .52, .72], turn = 0 }) {
  const { data, width: w, height: h } = ink;
  const d = soften(distances(data, w, h), w, h);
  const inside = [];
  for (let i = 0; i < d.length; i++) if (d[i] > .35) inside.push(i);
  if (!inside.length) return;
  let thick = 0;
  for (const i of inside) if (d[i] > thick) thick = d[i];
  const at = (x, y) => {
    x = clamp(x, 0, w - 2); y = clamp(y, 0, h - 2);
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = j * w + i;
    return lerp(lerp(d[k], d[k + 1], a), lerp(d[k + w], d[k + w + 1], a), b);
  };
  const ct = Math.cos(turn), st = Math.sin(turn);
  for (let n = 0; n < count; n++) {
    const pick = inside[Math.floor(random() * inside.length)];
    const px = pick % w + random(), py = Math.floor(pick / w) + random();
    // Climb to the shaft, leaning along the stroke like a barb does.
    let x = px, y = py, here = at(x, y), walked = 0;
    for (let k = 0; k < 40; k++) {
      let gx = at(x + 1.2, y) - at(x - 1.2, y), gy = at(x, y + 1.2) - at(x, y - 1.2);
      const g = Math.hypot(gx, gy);
      if (g < .5) break;
      gx /= g; gy /= g;
      const along = -gy * flow[0] - gx * flow[1];       // which way the stroke runs
      const lean = 1.05 * clamp(along * 2.4, -1, 1);
      const sx = gx + -gy * -lean, sy = gy + gx * -lean, l = Math.hypot(sx, sy), pace = Math.max(.6, thick * .05);
      const nx = x + sx / l * pace, ny = y + sy / l * pace, next = at(nx, ny);
      if (next < here - .02) break;
      x = nx; y = ny; here = next; walked += pace;
    }
    const dx = px - x, dy = py - y, run = Math.hypot(dx, dy), edge = at(px, py);
    const u = run / (run + edge + 1e-3), shaft = run < Math.max(.9, here * .09);
    const cell = Math.max(1.4, thick * .055), seed = scramble(Math.round(x / cell), Math.round(y / cell) + (dx * dy > 0 ? 51 : 0));
    const tone = .14 + 1.75 * seed ** 2.1;
    const dirx = run > .8 ? dx / run : 0, diry = run > .8 ? dy / run : 1;
    // Some barbs run past the outline and thin out.
    const loose = random() < .2 ? random() ** 1.6 * here * (.35 + .9 * seed) : 0;
    const qx = px + dirx * loose, qy = py + diry * loose;
    const dome = Math.sqrt(Math.max(0, 1 - u * u)) * here, lift = u * u * u * (seed - .35) * here * .5;
    const lx = (qx - w / 2) * scale, ly = (h - qy) * scale, lz = (dome * .55 + lift) * scale;
    const roll = lerp(.5, 1.25, u), nxl = dirx * roll, nyl = -diry * roll, nzl = .62 + (seed - .5) * .5;
    cast.push({
      p: [ox + lx * ct + lz * st, oy + ly, oz - lx * st + lz * ct],
      n: normalize([nxl * ct + nzl * st, nyl, -nxl * st + nzl * ct]), t: shaft ? [0, 0, 0] : normalize([dirx * ct, -diry, -dirx * st]),
      kind: KIND.still, reach: shaft ? 0 : clamp(here * scale * .42, .02, .3), flex: .25 + loose * .02,
      color: shaft ? tint.map(c => lerp(c, 1, .6)) : tint, blue: shaft ? blue * .45 : blue, solid: .6, gloss: .85,
      size: shaft ? .12 : .1 + random() * .03,
      energy: energy * (shaft ? .42 : tone * lerp(.46, .26, smooth(.05, 1, u))) * (loose ? .7 : 1),
    });
  }
}
