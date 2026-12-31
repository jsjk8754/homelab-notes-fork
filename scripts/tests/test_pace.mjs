import assert from 'node:assert/strict';
import test from 'node:test';
import { Pace } from '../../assets/js/film/pace.js';

// Let a machine draw for a while and note every tier it is given.
// `frame(tier, seconds)` answers with the time one frame takes, in ms.
function run(pace, frame, seconds = 120) {
  const path = [pace.tier];
  for (let t = 0; t < seconds * 1000;) {
    const gap = frame(pace.tier, t / 1000);
    t += gap;
    if (pace.feed(gap)) path.push(pace.tier);
  }
  return path;
}
// A 60 Hz screen shows a late picture at its next refresh.
const screen = work => tier => Math.ceil(work[tier] / (1000 / 60)) * 1000 / 60;

test('a quick machine is offered one step more and keeps it', () => {
  assert.deepEqual(run(new Pace(4, 5), () => 1000 / 60), [4, 5]);
  assert.deepEqual(run(new Pace(4, 5), () => 1000 / 120), [4, 5]);
  assert.deepEqual(run(new Pace(5), () => 1000 / 60), [5]);
});

test('a step that proves too much is taken back for good', () => {
  assert.deepEqual(run(new Pace(4, 5), screen([2, 3, 5, 8, 12, 20])), [4, 5, 4]);
});

test('a slow machine gets less to draw until it runs smoothly', () => {
  assert.deepEqual(run(new Pace(4, 5), screen([4, 8, 14, 25, 48, 60])), [4, 2, 3, 2]);
  assert.deepEqual(run(new Pace(5, 6), tier => (tier ? 260 : 60)), [5, 0]);
});

test('a phone that saves power keeps its full picture at half the rate', () => {
  const pace = new Pace(4, 5);
  assert.deepEqual(run(pace, () => 1000 / 30), [4, 3, 2, 1, 4]);
  // Plugged in again, it is held to the smooth rate once more.
  assert.deepEqual(run(pace, () => 1000 / 60), [4, 5]);
  assert.deepEqual(run(pace, tier => (tier > 3 ? 1000 / 30 : 1000 / 60)).at(-1), 3);
});

test('neither a pause nor the loading of the acts counts as slowness', () => {
  const pace = new Pace(4, 5);
  for (let i = 0; i < 200; i++) assert.equal(pace.feed(3000), false);
  for (let i = 0; i < 200; i++) assert.equal(pace.feed(40, false), false);
  assert.equal(pace.tier, 4);
});
