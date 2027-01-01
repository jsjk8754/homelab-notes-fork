// Draw the share image and the one-page summary with the site's own engine.
//
//   make serve                       # in another terminal
//   node scripts/print/make.mjs http://localhost:1313/homelab-notes-fork/
//
// Needs Playwright for Node and its Chromium. Numbers come from the published
// evidence files; the wording is in sheet.html.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const site = process.argv[2] || 'http://localhost:1313/homelab-notes-fork/';
const home = 'https://jsjk8754.github.io/homelab-notes-fork/';
const root = new URL('../../', import.meta.url);
const evidence = async name => JSON.parse(await readFile(new URL(`static/evidence/${name}.json`, root), 'utf8'));
const [restore, release] = await Promise.all([evidence('restore-3d8a1a0'), evidence('release-3d8a1a0')]);

const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });

// The opening shot, held still. `change` moves the camera and the bird.
async function frame(width, height, change, css) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.addInitScript(() => { globalThis.alcedo = { tier: 8 }; });
  await page.goto(site);
  await page.waitForFunction(() => globalThis.alcedo.film?.showing === 'surface');
  await page.addStyleTag({ content: `.site-header, .motion-switch, .opening-actions, .depth, .descend, #sparks { display: none !important; } * { transition: none !important; } ${css}` });
  await page.evaluate(({ width, height, change: { by, bird, ...rest } }) => {
    const { film } = alcedo, [shot] = film.shots, view = shot.view;
    film.pause();
    film.play = () => {};
    shot.view = (hold, scene) => {
      const state = Object.assign(view(hold, scene), rest);
      Object.assign(state.bird, bird, { p: state.bird.p.map((v, i) => v + by[i]) });
      return state;
    };
    film.fit();
    film.stage.resize(width, height, 2);
    // Wings half raised, both of them in view.
    for (const at of [1, 8]) { film.phase = 4.07; film.print(0, at); }
  }, { width, height, change });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

// Below `start` the water breaks into grains on white paper.
function dissolve({ start, stop, extra }) {
  const { canvas: source } = alcedo.film, w = source.width, h = source.height + extra;
  alcedo.film.render();
  const picture = new OffscreenCanvas(w, source.height);
  picture.getContext('2d').drawImage(source, 0, 0);
  const small = new OffscreenCanvas(w >> 3, source.height >> 3), colours = small.getContext('2d');
  colours.imageSmoothingQuality = 'high';
  colours.drawImage(picture, 0, 0, small.width, small.height);
  const { data } = colours.getImageData(0, 0, small.width, small.height);
  const paper = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = paper.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);

  let seed = 7;
  const random = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const ease = u => { const x = Math.min(1, Math.max(0, u)); return x * x * (3 - 2 * x); };
  const shore = x => Math.sin(x / w * 7.3 + .6) * .09 + Math.sin(x / w * 17.1) * .045;
  const top = h * start, band = h * (stop - start), step = 6, grains = [];
  for (let y = top - band * .16; y < h; y += step) for (let x = -step; x < w + step; x += step) {
    const px = x + random() * step, py = y + random() * step, t = Math.min(1, Math.max(0, (py - top) / band + shore(px)));
    if (random() < ease((t - .1) / .88) ** .8) continue;
    grains.push({ t, x: px + (random() + random() - 1) * t * 48, y: py - t * Math.log(1 - random()) * 40, px, py, r: (8.2 * (1 - ease(t / .75)) + 1.5) * (t < .1 ? 1 : .6 + random() * .5), lit: .8 + random() * .45 });
  }
  g.save();
  g.beginPath();
  g.moveTo(0, 0);
  for (let x = 0; x <= w; x += 8) g.lineTo(x, top + band * (.03 - shore(x)));
  g.lineTo(w, 0);
  g.clip();
  g.drawImage(picture, 0, 0);
  g.restore();
  for (const { t, x, y, px, py, r, lit } of grains.sort((a, b) => b.t - a.t)) {
    const sy = py < source.height ? py : 2 * source.height - py, i = ((Math.min(small.height - 1, sy >> 3)) * small.width + Math.min(small.width - 1, Math.max(0, px >> 3))) * 4;
    const mix = Math.min(.94, Math.max(0, (t - .12) * 1.5));
    const [cr, cg, cb] = [18, 77, 199].map((ink, k) => (data[i + k] * (1 - mix) + (ink * .7 + data[i + k] * .6) * mix * lit) | 0);
    g.fillStyle = `rgb(${cr},${cg},${cb})`;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  return { image: paper.toDataURL('image/jpeg', .9), points: alcedo.film.stage.active };
}

// 223 files that matched, and the one that was slipped in.
function shoal(count) {
  const rows = 8, cols = Math.ceil((count + 1) / rows), odd = Math.round(cols * .62) * rows + 3, w = 84 / cols, h = 26 / rows;
  const fish = 'M-1.150 0C-.750-.42-.1-.48.42-.09L.92-.42.78 0 .92.42.42.09C-.1.48-.750.42-1.150 0Z';
  const all = Array.from({ length: count + 1 }, (_, k) => {
    const col = Math.floor(k / rows), row = k % rows, x = (col + .5 + (row % 2 ? .2 : -.2)) * w, y = (row + .5) * h + Math.sin(col * .55) * .5;
    return `<path d="${fish}" fill="${k === odd ? '#f07a2c' : '#1450c8'}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${k === odd ? 1.4 : 1.16})"/>` + (k === odd ? `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.500" fill="none" stroke="#f07a2c" stroke-width=".22"/>` : '');
  });
  return `<svg viewBox="0 0 84 26" role="img" aria-label="일치한 파일 ${count}개 사이에서 추가된 파일 하나를 찾은 그림">${all.join('')}</svg>`;
}
const CASES = { 'missing-script': '스크립트 누락', 'missing-index': '검색 색인 누락', 'stale-link': '잘못된 검색 주소', 'changed-script': '스크립트 변경', intact: '정상 빌드' };
const verdict = v => `<td class="${v}">${v === 'pass' ? '통과' : '차단'}</td>`;
const rows = Object.entries(CASES).map(([id, name]) => {
  const { before, after } = release.cases.find(c => c.case === id);
  return `<tr><th>${name}</th>${verdict(before)}${verdict(after)}</tr>`;
}).join('');

const [card, cover] = await Promise.all([
  frame(1200, 630, { by: [.7, -2.2, 0], bird: { scale: .66 }, aperture: 4, focus: 42, eye: [0, 5.8, 46], at: [0, 7.9, 0], shift: [0, 0] },
    '.opening { margin-top: -26px !important; } .lead { opacity: 1 !important; font-size: 46px !important; } .opening p:last-child { font-size: 21px !important; }'),
  frame(1240, 735, { by: [-.1, -1.85, 0], bird: { scale: .77 }, aperture: 4, focus: 43.5, eye: [0, 7, 44.4], at: [0, 8.6, 0], fov: 36, shift: [0, .05], vignette: .3 }, 'main { visibility: hidden !important; }'),
]);
const shot = await card.screenshot();
const small = await card.evaluate(async uri => {
  const image = await createImageBitmap(await (await fetch(uri)).blob(), { resizeWidth: 1200, resizeHeight: 630, resizeQuality: 'high' });
  const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 630 });
  canvas.getContext('2d').drawImage(image, 0, 0);
  return canvas.toDataURL().split(',')[1];
}, `data:image/png;base64,${shot.toString('base64')}`);
await writeFile(new URL('static/alcedo-preview.png', root), Buffer.from(small, 'base64'));

const { image, points } = await cover.evaluate(dissolve, { start: .73, stop: .985, extra: 90 });
const faces = await cover.evaluate(() => [...document.styleSheets].flatMap(s => [...s.cssRules].filter(r => r instanceof CSSFontFaceRule).map(r => r.cssText.replace(/url\("?([^")]+)"?\)/g, (_, u) => `url("${new URL(u, s.href)}")`))).join('\n'));
const sheet = await browser.newPage();
await sheet.goto(site);
await sheet.setContent((await readFile(new URL('sheet.html', import.meta.url), 'utf8')).replace('<style>', `<style>${faces}`));
await sheet.evaluate(async ({ image, points, home, shoal, rows }) => {
  document.querySelector('[data-cover]').src = image;
  document.querySelector('[data-points]').textContent = points.toLocaleString('en');
  document.querySelector('[data-shoal]').innerHTML = shoal;
  document.querySelector('[data-release]').innerHTML = rows;
  for (const a of document.links) a.href = new URL(a.getAttribute('href'), home);
  await Promise.all([document.fonts.ready, document.querySelector('[data-cover]').decode()]);
}, { image, points, home, shoal: shoal(restore.cases[0].files), rows });
await sheet.pdf({ path: new URL('static/alcedo-portfolio.pdf', root).pathname, preferCSSPageSize: true, printBackground: true, tagged: true });
await browser.close();
console.log(`static/alcedo-preview.png, static/alcedo-portfolio.pdf (${points.toLocaleString('en')} points)`);
