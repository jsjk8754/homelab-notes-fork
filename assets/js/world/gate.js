// The release check: four broken pages drift towards a net.
import { KIND } from '../core/shaders.js';
import { attitude, clamp } from '../core/math.js';

export const PAGE = 540, FAULT = 548; // rig rows of the four pages and of what is wrong with them

// The net hangs across the stream. Id 1 marks the strands of the finer mesh.
export function buildNet(cast, random, count, { wide = 34, high = 24 } = {}) {
  for (let i = 0; i < count; i++) {
    const fine = random() < .62 ? 1 : 0, mesh = fine ? 1.5 : 6, upright = random() < .5;
    let across, along;
    do { across = Math.round((random() - .5) * (upright ? wide : high) / mesh) * mesh + (fine ? 0 : 0); } while (fine && across % 6 === 0);
    along = (random() - .5) * (upright ? high : wide);
    // Cords sag between the knots, and the knots catch the light.
    const knot = Math.abs(((along / mesh) % 1 + 1) % 1 - .5) > .44, sag = (random() - .5) * .07;
    const g = upright ? [across + sag, along] : [along, across + sag];
    cast.push({
      p: [g[0], g[1], (random() - .5) * .07], n: [-1, 0, 0], t: upright ? [0, 1, 0] : [0, 0, 1], reach: .22, kind: KIND.net, id: fine,
      color: fine ? [.38, .80, .95] : [.75, .93, 1], blue: .35, gloss: .7, size: knot ? .16 : .085, energy: knot ? .42 : fine ? .13 : .2,
    });
  }
}

// A web page as a sheet of light: frame, picture, title and lines of text.
// Each one carries the fault that was planted for the test.
export function buildPages(cast, random, count) {
  const W = 6.2, H = 7.6, each = Math.floor(count / 4);
  for (let k = 0; k < 4; k++) {
    const put = (y, z, energy, color = [.62, .88, .96], extra = {}) => cast.push({
      p: [(random() - .5) * .12 + (extra.x || 0), y, z], n: [-1, 0, 0], t: [0, 0, 1], reach: .07, kind: KIND.bone, id: (extra.ember ? FAULT : PAGE) + k,
      color, blue: extra.ember ? 0 : .42, solid: .45, gloss: .6, size: .1 + random() * .04, energy: energy * (.6 + .8 * random()),
    });
    const fault = (y, z, e = .8, x = 0) => put(y, z, e, [1, .52, .14], { ember: 1, x });
    const lines = [];
    for (let l = 0; l < 7; l++) lines.push([H / 2 - 4.05 - l * .46, .55 + .42 * Math.abs(Math.sin(l * 2.3 + k))]);
    for (let i = 0; i < each; i++) {
      const r = random();
      if (r < .26) {
        // Frame and the bar on top of it.
        const s = random() * 2 * (W + H + W * .5);
        if (s < W) put(H / 2, s - W / 2, .3);
        else if (s < 2 * W) put(-H / 2, s - W * 1.5, .3);
        else if (s < 2 * W + H) put(s - 2 * W - H / 2, -W / 2, .3);
        else if (s < 2 * W + 2 * H) put(s - 2 * W - H * 1.5, W / 2, .3);
        else put(H / 2 - .62, (random() - .5) * W, .22);
      } else if (r < .36) put((random() - .5) * H, (random() - .5) * W, .045);
      else if (r < .62) {
        // The picture block. Page 1 lost the script that draws it.
        const y = H / 2 - .95 - random() * 2.45, z = (random() - .5) * (W - 1);
        if (k === 0) {
          const edge = random() < .5, side = random() < .5 ? -1 : 1;
          fault(edge ? H / 2 - .95 - random() * 2.45 : H / 2 - .95 - (side > 0 ? 2.45 : 0), edge ? side * (W - 1) / 2 : z, Math.floor((edge ? y : z) * 3.4) % 2 ? .9 : .02);
        } else put(y, z, .08 + .16 * clamp(Math.sin(z * 1.3 + k) * .5 + (y - H / 2 + 3.4) * .3));
      } else if (r < .92 || k === 0) {
        const [y, long] = lines[Math.floor(random() * lines.length)], s = random(), z = -W / 2 + .5 + s * (W - 1) * long;
        const row = lines.findIndex(line => line[0] === y);
        // Page 4: one stray line break inside a script.
        if (k === 3 && row === 2 && s > .46) fault(y - .23 + (random() - .5) * .08, -W / 2 + .5 + (s - .46) * (W - 1) * long, .85);
        // Page 3: the link that leads nowhere.
        else if (k === 2 && row === 3) fault(y + (random() - .5) * .08, z, .7);
        else put(y + (random() - .5) * .1, z, .2);
      } else if (k === 1) {
        // Page 2: the search glass with nothing inside.
        const a = random() * 6.2832, handle = random() < .22;
        if (handle) { const s = .52 + random() * .5; fault(H / 2 - 2.15 - s * .72, s * .72, .9, -.3); }
        else fault(H / 2 - 2.15 + Math.sin(a) * .62, Math.cos(a) * .62, .9, -.3);
      } else if (k === 2) {
        const s = random();
        fault(lines[3][0] - s * s * 1.1, -W / 2 + .5 + (W - 1) * lines[3][1] + s * 2.4, .8 * (1 - s) + .1, s * 1.2);
      } else put((random() - .5) * H, (random() - .5) * W, .05);
    }
  }
}

/** push: how hard the page leans on the net. The shader stretches the cords by it. */
export function posePage(rig, k, { p, yaw = 0, pitch = 0, roll = 0, scale = 1, gain = 1, fault = 1, push = 0 }) {
  const turn = attitude(yaw, pitch, roll);
  for (const [row, light] of [[PAGE + k, gain], [FAULT + k, gain * fault]]) {
    rig.set([...p, scale, ...turn, light, push, 0, 0], row * 16);
  }
}
