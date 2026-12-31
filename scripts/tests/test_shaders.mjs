// Where the result of a shader function is undefined, many drivers answer "not
// a number", and the bloom spreads one such point into a black square. The
// software renderer behind the browser tests hides that, so read the source.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sources = await Promise.all(['core/shaders.js', 'core/post.js', 'ui/light.js'].map(async file => {
  const source = await readFile(new URL(`../../assets/js/${file}`, import.meta.url), 'utf8');
  return [file, source.replace(/\/\/.*$/gm, '')];
}));

test('every smoothstep climbs from a lower edge to a higher one', () => {
  let seen = 0;
  for (const [file, source] of sources) {
    for (const [call, low, high] of source.matchAll(/\bsmoothstep\((-?[\d.]+), (-?[\d.]+),/g)) {
      assert.ok(+low < +high, `${file}: ${call}`);
      seen++;
    }
  }
  assert.ok(seen > 10);
});

test('no power is taken of a number that could be negative', () => {
  const base = (source, from) => {
    let depth = 0, to = from;
    for (; depth || source[to] !== ','; to++) depth += (source[to] === '(') - (source[to] === ')');
    return source.slice(from, to);
  };
  let seen = 0;
  for (const [file, source] of sources) {
    for (const { index } of source.matchAll(/\bpow\(/g)) {
      const whole = base(source, index + 4), rest = whole.startsWith('1.0 - ');
      const value = rest ? whole.slice(6) : whole, kept = rest ? '(clamp|min)\\(' : '(max|abs|clamp)\\(';
      // Either held in range on the spot or where the variable is set.
      const held = /^\w+$/.test(value) ? new RegExp(`\\b${value} = ${kept}`).test(source) : new RegExp(`^${kept}`).test(value);
      assert.ok(held, `${file}: pow(${whole}, …)`);
      seen++;
    }
  }
  assert.ok(seen > 5);
});
