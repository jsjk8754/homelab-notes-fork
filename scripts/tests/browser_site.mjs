// The built site in a real browser. Optional: needs Hugo and Playwright for
// Node with its Chromium. Not part of `make check`.
//
//   node --test scripts/tests/browser_site.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.pdf': 'application/pdf' };
const DESKTOP = { viewport: { width: 1280, height: 800 } };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const folder = mkdtempSync(join(tmpdir(), 'alcedo-'));
let server, browser, base;

before(async () => {
  server = createServer((request, response) => {
    let path = join(folder, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    try {
      if (statSync(path).isDirectory()) path = join(path, 'index.html');
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain', 'content-length': statSync(path).size });
      createReadStream(path).pipe(response);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/homelab-notes/`;
  execFileSync(process.env.HUGO_BIN || 'hugo', ['--quiet', '--minify', '--baseURL', base, '--destination', join(folder, 'homelab-notes')], { cwd: fileURLToPath(new URL('../../', import.meta.url)) });
  browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
});
after(async () => { await browser?.close(); server.close(); rmSync(folder, { recursive: true, force: true }); });

// Every visit runs the lightest picture and may not raise an error.
async function visit(options, run) {
  const context = await browser.newContext(options), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.stack));
  await page.addInitScript(() => { globalThis.alcedo = { tier: 0 }; });
  try { await run(page, context); assert.deepEqual(errors, []); } finally { await context.close(); }
}
const film = page => page.waitForFunction(() => document.documentElement.matches('.film-on, .no-film'));
const active = page => page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.tagName);
const act = page => page.evaluate(() => [...document.querySelectorAll('.act')].find(a => { const b = a.getBoundingClientRect(), y = innerHeight / 2; return b.top <= y && b.bottom > y; })?.id);
const pages = () => readdirSync(join(folder, 'homelab-notes'), { recursive: true }).filter(f => f.endsWith('index.html')).map(f => f.slice(0, -10));

describe('site', { concurrency: 3 }, () => {
  test('every act loads, and its section is where its address says', () => visit(DESKTOP, async page => {
    await page.goto(base);
    await page.waitForFunction(() => { const f = globalThis.alcedo.film; return f?.shots.every(s => f.stage.has(s.layout)); });
    await page.locator('[data-depth] a[href="#restore"]').click();
    await page.waitForFunction(() => document.activeElement.id === 'restore-title');
    assert.equal(await act(page), 'restore');
    const cases = page.locator('fieldset[data-choice="restore"] input');
    await cases.first().focus();
    for (let i = 1; i < await cases.count(); i++) await page.keyboard.press('ArrowDown');
    assert.equal(await cases.last().isChecked(), true);
    // Only a field for text keeps the slash to itself. The dialog then covers a
    // title that was still gathering behind it.
    await page.evaluate(() => scrollBy({ top: document.getElementById('release').getBoundingClientRect().top - 120, behavior: 'instant' }));
    await page.keyboard.press('/');
    await page.waitForFunction(() => document.getElementById('search-dialog').open && globalThis.alcedo.light.page === 0);
  }));

  test('the menu reaches every section and the film starts again there', () => visit(DESKTOP, async page => {
    await page.goto(base);
    for (const section of ['projects', 'notes', 'about', 'tags']) {
      if (section === 'tags') await page.goto(base + 'tags/'); else await page.locator(`.main-nav a[href$="/${section}/"]`).click();
      await page.waitForURL(base + section + '/');
      await film(page);
      assert.equal(await page.locator('html').evaluate(html => html.matches('.film-on')), true, section);
    }
  }));

  test('addresses printed or shared earlier still arrive', () => visit(PHONE, async page => {
    await page.goto(base + '#reading');
    await film(page);
    assert.equal(await act(page), 'restore');
    assert.equal(await page.locator('#restore').evaluate(e => Math.abs(e.getBoundingClientRect().top) <= 1), true);
    // The controls answer at once, before anyone has scrolled.
    const chosen = () => page.evaluate(() => { const { restore, release } = globalThis.alcedo.film.scene.choice; return [restore, release]; });
    const frames = () => page.evaluate(() => new Promise(done => { const { film } = globalThis.alcedo, until = film.time + .3; (function look() { film.time > until ? done() : requestAnimationFrame(look); })(); }));
    await page.locator('fieldset[data-choice="restore"] label').nth(2).click();
    await frames();
    assert.deepEqual(await chosen(), [2, undefined]);
    await page.goto('about:blank');
    await page.goto(base + '#release');
    await film(page);
    await page.locator('fieldset[data-choice="release"] label').first().click();
    await frames();
    assert.deepEqual(await chosen(), [undefined, false]);
    await page.goto(base + 'tour/#lab');
    await page.waitForURL(url => url.pathname === '/homelab-notes/');
  }));

  test('the summary opens from the header, closes with Esc and hands focus back', () => visit(DESKTOP, async page => {
    await page.goto(base);
    await page.locator('.brief-trigger').click();
    const sheet = page.locator('dialog#brief');
    await sheet.waitFor();
    assert.equal(await sheet.locator('a[href*="/projects/"]').count() >= 2, true);
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    assert.equal(await active(page), 'brief-trigger');
    await page.keyboard.press('/');
    await page.locator('dialog#search-dialog').waitFor();
    assert.equal(await active(page), 'site-search');
  }));

  test('projects lead to measured results, raw data and the summary sheet', () => visit({ ...PHONE, reducedMotion: 'reduce' }, async page => {
    await page.goto(base);
    const pdf = await page.locator('#contact a[href$=".pdf"]').evaluate(a => a.href);
    assert.equal((await (await page.request.get(pdf)).body()).subarray(0, 5).toString(), '%PDF-');
    for (const slug of ['restore-check', 'building-a-record-system']) {
      await page.goto(base);
      await page.locator(`.act a[href$="/projects/${slug}/"]`).first().click();
      await page.waitForURL(`${base}projects/${slug}/`);
      await page.locator('.cover a[href$="#results"]').click();
      const rows = page.locator('details.experiment-case'), report = await page.locator('.data-links a[href$=".json"]').evaluate(a => a.href);
      assert.equal(await rows.count(), (await (await page.request.get(report)).json()).cases.length);
      await rows.nth(3).locator('summary').press('Enter');
      await rows.nth(3).locator('samp').first().waitFor();
    }
  }));

  test('a note that cannot be fetched leaves the reader in place', () => visit(PHONE, async (page, context) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const start = base + 'notes/git-backup-restore/';
    await page.goto(start);
    const link = page.locator('a[data-reader-page]').first(), target = await link.evaluate(a => a.href), asked = [];
    await page.evaluate(() => scrollTo({ top: 544, behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.route(target, route => { asked.push(route.request().url()); return route.fulfill({ status: 503, body: '' }); });
    await link.evaluate(a => { for (let i = 0; i < 10; i++) a.click(); });
    const retry = page.locator('[data-reader-retry]');
    await retry.waitFor();
    assert.deepEqual([asked, page.url(), await page.evaluate(() => scrollY)], [[target], start, 544]);
    await page.unroute(target);
    await retry.click();
    await page.waitForURL(target);
    await page.waitForFunction(() => document.activeElement.tagName === 'H1');
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), target);
    await page.goBack();
    await page.waitForFunction(() => scrollY === 544);
    assert.equal(page.url(), start);
    // The kept copy comes back with working buttons.
    const block = page.locator('.highlight').first();
    await block.locator('.code-copy').click();
    await page.waitForFunction(() => document.querySelector('.code-copy').textContent === '복사됨');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await block.locator('pre code').textContent());
    await page.locator('[data-copy-link]').click();
    await page.waitForFunction(() => document.querySelector('[data-copy-status]').textContent);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), start);
  }));

  test('search survives a lost index and an endless query', () => visit(PHONE, async page => {
    await page.route('**/index.json', route => route.fulfill({ status: 503, body: '' }));
    await page.goto(base + 'search/?q=Git');
    const field = page.locator('#page-search'), results = page.locator('#page-search-results a'), retry = page.locator('.search-page [data-search-retry]');
    await retry.waitFor();
    await page.locator('.search-index-heading').waitFor();
    assert.equal(await field.inputValue(), 'Git');
    await page.unroute('**/index.json');
    await retry.click();
    await results.first().waitFor();
    assert.equal(await active(page), 'page-search');
    await field.fill('복원'.repeat(200));
    assert.equal(await field.getAttribute('aria-invalid'), 'true');
    assert.equal(await results.count(), 0);
    await field.fill('Git 백업');
    await results.first().waitFor();
    await field.press('ArrowDown');
    assert.equal(await results.first().evaluate(a => a === document.activeElement), true);
  }));

  test('the density study falls back to its still picture', () => visit({ ...PHONE, reducedMotion: 'reduce' }, async page => {
    await page.goto(base + 'notes/mobile-particles/#study');
    const study = page.locator('density-study'), canvas = study.locator('canvas'), still = study.locator('img'), count = text => page.waitForFunction(text => document.querySelector('density-study output').textContent === text, text);
    await canvas.waitFor();
    await study.locator('input:checked').press('ArrowRight');
    await count('표본 128,000개');
    await canvas.dispatchEvent('contextlost');
    await still.waitFor();
    await count('표본 77,205개');
    await canvas.dispatchEvent('contextrestored');
    await canvas.waitFor();
    await count('표본 128,000개');
    const mask = await study.evaluate(s => new URL(s.dataset.map, location.href).href), lost = page.waitForEvent('requestfailed', request => request.url() === mask);
    await page.route(mask, route => route.abort());
    await page.reload();
    await lost;
    assert.deepEqual([await canvas.isVisible(), await study.locator('fieldset').isVisible()], [false, false]);
    await still.evaluate(image => image.decode());
  }));

  test('without WebGL2 or scripts the same words and links remain', async () => {
    const words = page => page.locator('.act').evaluateAll(acts => acts.map(a => [a.id, a.getBoundingClientRect().height > 0, [...a.querySelectorAll('a')].map(l => l.getAttribute('href'))]));
    let plain, bare;
    await visit(DESKTOP, async page => {
      await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest); }; });
      await page.goto(base);
      await page.waitForFunction(() => document.documentElement.matches('.no-film'));
      assert.equal(await page.locator('.wordmark').isVisible(), true);
      plain = await words(page);
    });
    await visit({ ...DESKTOP, javaScriptEnabled: false }, async page => {
      await page.goto(base);
      assert.equal(await page.locator('.wordmark').isVisible(), true);
      bare = await page.locator('.act a').count();
      await page.goto(base + 'search/');
      assert.equal(await page.locator('.search-index-heading').isVisible(), true);
    });
    assert.equal(plain.length >= 6 && plain.every(([, visible]) => visible), true);
    assert.equal(plain.flatMap(([, , links]) => links).length, bare);
  });

  test('a driver that quietly draws nothing hands over to the plain page', () => visit({ ...DESKTOP, reducedMotion: 'reduce' }, async page => {
    // The first picture belongs to the place the address names.
    await page.goto(base + '#foam');
    await film(page);
    assert.deepEqual(await page.evaluate(() => [globalThis.alcedo.film.showing, document.documentElement.matches('.film-on')]), ['foam', true]);
    await page.addInitScript(() => { WebGL2RenderingContext.prototype.beginTransformFeedback = WebGL2RenderingContext.prototype.endTransformFeedback = () => {}; });
    await page.reload();
    await film(page);
    assert.equal(await page.evaluate(() => document.documentElement.className.includes('no-film')), true);
    assert.equal(await page.locator('.wordmark').isVisible(), true);
  }));

  test('the visitor can hold the picture still, on the next page too', () => visit(DESKTOP, async page => {
    const button = page.locator('[data-motion-switch]');
    const state = () => page.evaluate(() => {
      const unseen = [...document.querySelectorAll('main :is(h1, h2, .plunge, .lead)')].filter(e => e.style.opacity).length;
      return { moving: globalThis.alcedo.film.running, sparks: Boolean(document.getElementById('sparks')), unseen: unseen > 0 };
    });
    await page.goto(base);
    await film(page);
    assert.equal(await button.innerText(), '움직임 멈추기');
    assert.deepEqual(await state(), { moving: true, sparks: true, unseen: true });
    await button.click();
    assert.equal(await button.innerText(), '움직임 켜기');
    assert.deepEqual(await state(), { moving: false, sparks: false, unseen: false });
    await page.goto(base + 'projects/restore-check/');
    await film(page);
    assert.deepEqual(await state(), { moving: false, sparks: false, unseen: false });
    await button.click();
    assert.deepEqual(await state(), { moving: true, sparks: true, unseen: true });
    // Those who asked their system for stillness are not offered a switch.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await button.waitFor({ state: 'hidden' });
    assert.deepEqual(await state(), { moving: false, sparks: false, unseen: false });
  }));

  test('paper carries every heading and every measured case', () => visit(DESKTOP, async page => {
    for (const path of ['', 'projects/restore-check/']) {
      await page.goto(base + path);
      await film(page);
      await page.emulateMedia({ media: 'print' });
      const lost = await page.evaluate(() => [...document.querySelectorAll('main :is(h1, h2, samp)')].filter(e => !e.closest('#dive, #feather') && (!e.getBoundingClientRect().height || getComputedStyle(e).opacity !== '1' || getComputedStyle(e).color === 'rgba(0, 0, 0, 0)')).map(e => e.textContent.trim()));
      assert.deepEqual(lost, [], path);
      assert.equal(await page.locator('.print-address').textContent(), base + path);
      await page.emulateMedia({ media: null });
    }
  }));

  // A phone's browser keeps part of the screen for its own bars.
  for (const [width, height] of [[360, 640], [844, 340]]) {
    test(`every line of every act comes into sight at ${width} × ${height}`, () => visit({ ...PHONE, viewport: { width, height }, reducedMotion: 'reduce' }, async page => {
      await page.goto(base);
      await film(page);
      const lost = await page.evaluate(async () => {
        const lost = [], shelf = parseFloat(getComputedStyle(document.querySelector('.acts')).getPropertyValue('--shelf'));
        // Words that pass under the title can be read below the edge they fade at.
        const ceiling = el => {
          const part = shelf && el.closest('.copy > .is-under');
          return part ? part.getBoundingClientRect().top + parseFloat(part.style.getPropertyValue('--cut')) + parseFloat(part.style.getPropertyValue('--fade')) : 0;
        };
        for (const act of document.querySelectorAll('.act')) {
          const unseen = new Set([...act.querySelectorAll('.lead, .plunge, .copy :is(h2, p, legend, label, li, dl > div, .go, .cta)')].filter(el => el.checkVisibility() && el.offsetHeight > 1));
          const box = act.getBoundingClientRect(), from = box.top + scrollY;
          for (let y = from; y < from + box.height - innerHeight + 80; y += 80) {
            scrollTo({ top: Math.min(y, from + box.height - innerHeight), behavior: 'instant' });
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
            for (const el of unseen) {
              const { top, bottom } = el.getBoundingClientRect();
              if (top >= ceiling(el) && bottom <= innerHeight) unseen.delete(el);
            }
          }
          lost.push(...[...unseen].map(el => `${act.id}: ${el.textContent.trim().slice(0, 24)}`));
          // In an upright window the title is whole where the act comes to rest.
          const title = act.querySelector('.copy:not(.copy-high) h2')?.getBoundingClientRect();
          if (shelf && title && (title.top < shelf || title.bottom > innerHeight)) lost.push(`${act.id}: title at ${title.top}`);
        }
        return lost;
      });
      assert.deepEqual(lost, []);
      // Only an upright window has the words pass under the title.
      await page.evaluate(() => { const { top, height } = document.getElementById('restore').getBoundingClientRect(); scrollTo({ top: top + scrollY + height - innerHeight, behavior: 'instant' }); });
      const under = () => page.locator('#restore .copy > p').evaluate(words => words.matches('.is-under') && getComputedStyle(words).maskImage !== 'none');
      await page.waitForFunction(() => document.querySelector('#restore .go').getBoundingClientRect().bottom <= innerHeight);
      assert.equal(await under(), height > width);
    }));
  }

  test('no page is wider than a 320 px screen', () => visit({ ...PHONE, viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' }, async page => {
    const wide = [];
    for (const path of pages().filter(path => !path.startsWith('tour') && (!path.startsWith('tags/') || path === 'tags/' || path === 'tags/git/'))) {
      await page.goto(base + path);
      await film(page);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) wide.push([path, over]);
    }
    assert.deepEqual(wide, []);
  }));
});
