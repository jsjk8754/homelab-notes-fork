// Worker: builds acts off the main thread and hands over the raw buffers.
import { ACTS, Workshop } from './acts.js';

const shops = new Map();
self.addEventListener('message', ({ data: { id, act, count, options } }) => {
  if (!shops.has(count)) shops.set(count, new Workshop(count));
  const { place, normal, tangent, pigment, finish } = ACTS[act](shops.get(count), options);
  const layout = { place, normal, tangent, pigment, finish };
  self.postMessage({ id, layout }, Object.values(layout).map(a => a.buffer));
});
