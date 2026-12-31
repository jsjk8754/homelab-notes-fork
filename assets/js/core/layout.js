import { packKind } from './shaders.js';

// A layout says where every point belongs in one act: 32 bytes per point.
// Points are written through `slots`, so an object that appears in two acts can
// keep the same points while the others change.
export class Layout {
  constructor(count) {
    this.count = count;
    this.place = new Float32Array(count * 4);
    this.normal = new Int8Array(count * 4);
    this.tangent = new Int8Array(count * 4);
    this.pigment = new Uint8Array(count * 4);
    this.finish = new Uint8Array(count * 4);
  }

  set(i, { p, kind = 0, id = 0, n = [0, 0, 1], t = [0, 0, 0], reach = 0, flex = 1, color = [1, 1, 1], energy = .25,
    size = .2, blue = 0, solid = 0, gloss = .4 }) {
    const q = i * 4;
    this.place[q] = p[0]; this.place[q + 1] = p[1]; this.place[q + 2] = p[2]; this.place[q + 3] = packKind(kind, id);
    this.normal[q] = n[0] * 127; this.normal[q + 1] = n[1] * 127; this.normal[q + 2] = n[2] * 127; this.normal[q + 3] = reach * 127;
    this.tangent[q] = t[0] * 127; this.tangent[q + 1] = t[1] * 127; this.tangent[q + 2] = t[2] * 127; this.tangent[q + 3] = flex * 127;
    this.pigment[q] = color[0] * 255; this.pigment[q + 1] = color[1] * 255; this.pigment[q + 2] = color[2] * 255;
    this.pigment[q + 3] = Math.max(0, Math.min(255, energy * 255));
    this.finish[q] = Math.max(1, Math.min(255, size * 255)); this.finish[q + 1] = blue * 255;
    this.finish[q + 2] = solid * 255; this.finish[q + 3] = gloss * 255;
  }

  // The packed columns as whole words, for fast copies.
  get columns() {
    return this.words ??= [this.place, ...[this.normal, this.tangent, this.pigment, this.finish].map(a => new Uint32Array(a.buffer))];
  }
  grown(count) {
    const next = new Layout(count);
    for (const key of ['place', 'normal', 'tangent', 'pigment', 'finish']) next[key].set(this[key]);
    return next;
  }

  get buffers() { return [this.place, this.normal, this.tangent, this.pigment, this.finish].map(a => a.buffer); }
}

// Interleave guilds of points (bird, letters, water, dust) evenly through the
// pool. Drawing only the first part of the pool then thins every object alike.
export function castGuilds(count, shares, random) {
  const names = Object.keys(shares), total = names.reduce((sum, name) => sum + shares[name], 0);
  const slots = Object.fromEntries(names.map(name => [name, []]));
  const debt = names.map(() => random());
  for (let i = 0; i < count; i++) {
    let best = 0;
    for (let k = 0; k < names.length; k++) {
      debt[k] += shares[names[k]] / total;
      if (debt[k] > debt[best]) best = k;
    }
    debt[best] -= 1;
    slots[names[best]].push(i);
  }
  return slots;
}

// Hand out a guild's slots in shuffled order.
export function shuffled(slots, random) {
  const order = Uint32Array.from(slots);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const swap = order[i]; order[i] = order[j]; order[j] = swap;
  }
  return order;
}

// Collects points from a model, then deals them to a guild. A model may offer
// more or fewer points than the guild holds; either way it is sampled evenly.
export class Cast {
  constructor(room = 65536) { this.sheet = new Layout(room); this.size = 0; }

  push(point) {
    if (this.size === this.sheet.count) this.sheet = this.sheet.grown(this.sheet.count * 2);
    this.sheet.set(this.size++, point);
  }

  deal(layout, slots, random) {
    if (!this.size) return;
    // Repeat a short cast in a new order instead of leaving holes.
    const order = shuffled(slots, random), picks = shuffled(Uint32Array.from({ length: this.size }, (_, i) => i), random);
    const from = this.sheet.columns, to = layout.columns;
    for (let i = 0; i < order.length; i++) {
      const a = picks[i % picks.length], b = order[i];
      for (let k = 0; k < 4; k++) to[0][b * 4 + k] = from[0][a * 4 + k];
      for (let k = 1; k < 5; k++) to[k][b] = from[k][a];
    }
  }
}
