// Connects the picture to the document: scrolling moves the playhead, controls
// change what happens in it, and the picture reports back in words.
import { clamp } from '../core/math.js';
import { motion } from '../core/motion.js';
import { ink } from '../world/ink.js';
import { Builder } from './builder.js';
import { Film } from './film.js';
import { VERDICTS, homeShots } from './home.js';
import { Pages, SCRIPT } from './pages.js';

const root = document.documentElement;
const plain = matchMedia('(forced-colors: active)');

export let film = null;
const waiting = [];
/** Run once the picture is up. Never runs if it cannot be drawn. */
export const whenFilm = task => { if (film?.showing) task(film); else waiting.push(task); };

let attempts = 0;
export async function boot() {
  const canvas = document.getElementById('film');
  if (!canvas || plain.matches || !window.WebGL2RenderingContext || !window.Worker) return fail();
  try {
    const home = document.querySelector('[data-acts]');
    const builder = new Builder(document.body.dataset.builder);
    film = home ? openHome(canvas, builder, home) : openPage(canvas, builder);
    if (!film) { builder.close(); return; }
    if (globalThis.alcedo) globalThis.alcedo.film = film; // for tests that set it up first
    film.onblank = () => { console.warn('The film stays dark here; the page is shown without it.'); fail(); };
    canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lose(canvas, builder); }, { once: true });
    await document.fonts?.load("italic 40px 'Alcedo Script'", 'Alcedo').catch(() => {});
    if (home) await letter(film, home);
    await film.start();
    if (!film) return; // the first picture already came out blank
    root.classList.add('film-on');
    root.classList.remove('film-wait');
    listen(film);
    for (const task of waiting.splice(0)) task(film);
  } catch (error) {
    console.warn('The film cannot run here; the page stays readable without it.', error);
    fail();
  }
}
function fail() {
  film?.stop();
  film = null;
  waiting.length = 0;
  root.classList.remove('film-on', 'film-wait');
  root.classList.add('no-film');
}
// A lost context gets one clean restart.
function lose(canvas, builder) {
  film?.stop();
  builder.close();
  root.classList.remove('film-on');
  if (attempts++ || !canvas.isConnected) return fail();
  const fresh = canvas.cloneNode();
  canvas.replaceWith(fresh);
  controls?.abort();
  setTimeout(boot, 600);
}

let controls;
function listen(film) {
  controls = new AbortController();
  const { signal } = controls, quiet = { signal, passive: true };
  addEventListener('pointermove', event => { if (event.pointerType !== 'touch') film.touch(event.clientX, event.clientY); }, quiet);
  addEventListener('pointerdown', event => { if (!event.target.closest('a, button, input, label, summary, dialog, pre, .prose')) film.strike(event.clientX, event.clientY); }, quiet);
  // Tilting a phone leans the camera, as moving a mouse does.
  if (matchMedia('(pointer: coarse)').matches) {
    addEventListener('deviceorientation', ({ beta, gamma }) => {
      if (beta === null || film.reduced) return;
      film.pointer.x = clamp(.5 + gamma / 50); film.pointer.y = clamp(.5 + (beta - 45) / 60);
    }, quiet);
  }
  let late;
  const refit = () => { film.fit(); film.measure?.(); if (film.reduced) film.print(); };
  new ResizeObserver(() => { clearTimeout(late); late = setTimeout(refit, 60); }).observe(film.canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? film.pause() : film.play()), { signal });
  addEventListener('pagehide', () => film.pause(), { signal });
  addEventListener('pageshow', () => film.play(), { signal });
  // Less motion: a still for every place on the page instead of a film.
  let queued = 0;
  addEventListener('scroll', () => {
    if (!film.reduced || queued) return;
    queued = setTimeout(() => { queued = 0; film.print(); }, 120);
  }, quiet);
  motion.addEventListener('change', () => film.hush(motion.matches), { signal });
}

async function letter(film, home) {
  const word = await ink('Alcedo', SCRIPT, { size: 420 });
  film.word = { ink: word, scale: 38 / word.width, x: 0, y: -1.5, z: -4 };
  film.figures = await Promise.all([...home.querySelectorAll('[data-figure]')].map(el => ink(el.dataset.figure, SCRIPT, { size: 300 })));
}

/* The home page ────────────────────────────────────────────────────────── */
function openHome(canvas, builder, home) {
  const acts = [...home.querySelectorAll('.act')], copies = [...home.querySelectorAll('.copy:not(.copy-high)')], room = {};
  let places = [], shelf = 0;
  const measure = () => {
    const top = scrollY;
    places = acts.map(act => { const box = act.getBoundingClientRect(); return { top: box.top + top, height: box.height }; });
    // What the words leave free above or below them, for the shots to settle in.
    for (const act of acts) {
      const stage = act.querySelector('.stage'), words = stage.querySelector('.opening, .copy, .plunge');
      room[act.id] = { above: Math.min(stage.offsetHeight, document.documentElement.clientHeight) - words.offsetHeight, below: words.offsetTop + words.offsetHeight };
    }
    room.shelf = shelf = parseFloat(getComputedStyle(home).getPropertyValue('--shelf')) || 0;
    tuck();
  };
  // In an upright window the title stays on the shelf (film.css) and the words
  // after it pass underneath. They fade once they come closer than they are set.
  const NEAR = 12, put = (el, name, value) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value); };
  const tuck = () => {
    if (!shelf) return;
    const grounds = [], words = [];
    for (const copy of copies) {
      const { top, bottom } = copy.getBoundingClientRect();
      if (top > innerHeight || bottom < 0) continue;
      grounds.push([copy, Math.max(0, shelf - top)]);
      let edge = shelf;
      for (const el of copy.children) {
        const box = el.getBoundingClientRect();
        if (el.localName === 'h2') edge = box.bottom; else words.push([el, edge - box.top]);
      }
    }
    for (const [el, cut] of [...grounds, ...words]) put(el, '--cut', `${cut.toFixed(1)}px`);
    for (const [el, cut] of words) {
      put(el, '--fade', `${clamp(cut + NEAR, 0, 42).toFixed(1)}px`);
      el.classList.toggle('is-under', cut > -NEAR);
    }
  };
  measure();
  // Scroll position to playhead: three quarters of a shot while its text stands
  // still, the last quarter while the next text comes up.
  const read = () => {
    const y = scrollY + 1, tall = innerHeight; // browsers round the position
    let i = places.findIndex(p => y < p.top + p.height);
    if (i < 0) i = places.length - 1;
    const at = y - places[i].top, hold = Math.max(1, places[i].height - tall);
    return i + (at < hold ? .75 * clamp(at / hold) : Math.min(.9999, .75 + .25 * clamp((at - hold) / tall)));
  };
  const film = new Film({ canvas, builder, shots: homeShots(acts.map(act => act.id)), read, reduced: motion.matches, onframe: frame });
  film.measure = measure;
  film.scene.room = room;
  new ResizeObserver(measure).observe(home);
  // A moving film does this with every frame, after the words have moved.
  addEventListener('scroll', () => { if (film.reduced) tuck(); }, { passive: true });

  const { scene } = film, choice = scene.choice;
  const pick = (name, value) => { const input = home.querySelector(`input[name="${name}"][value="${value}"]`); if (input) input.checked = true; };
  film.onverdict = verdict => { if (choice.restore === undefined) pick('restore', VERDICTS.indexOf(verdict)); };
  film.onstrict = strict => { if (choice.release === undefined) pick('release', strict ? 1 : 0); };
  // A click on the option already shown holds it, too, though nothing changes.
  const choose = ({ target: { name, value } }) => {
    if (name !== 'restore' && name !== 'release') return;
    const wanted = name === 'restore' ? Number(value) : value === '1';
    if (choice[name] === wanted) return;
    choice[name] = wanted;
    if (film.reduced) film.print();
  };
  home.addEventListener('change', choose);
  home.addEventListener('click', choose);

  const marks = [...home.querySelectorAll('[data-mark]')], readout = home.querySelector('[data-readout]');
  let told = 0;
  function frame() {
    tuck();
    film.calm = Boolean(document.querySelector('dialog[open]'));
    const { hold, hand } = film, now = film.shots[film.index + (hand > .5 ? 1 : 0)].layout;
    if (now !== 'restore') choice.restore = undefined;
    if (now !== 'release') choice.release = undefined;
    const labelled = now === 'refraction' && hold > .02 && hand < .3, top = labelled ? marks[0].parentElement.getBoundingClientRect().top : 0;
    for (const mark of marks) {
      mark.classList.toggle('is-shown', labelled);
      if (!labelled) continue;
      const [x, y] = film.stage.project(scene.marks[mark.dataset.mark]);
      const inset = Math.min(x, innerWidth - mark.offsetWidth - 14);
      mark.style.transform = `translate(${inset.toFixed(1)}px, ${(y - top - 12).toFixed(1)}px)`;
    }
    if (readout && now === 'foam' && (film.reduced || Math.abs(film.time - told) > .5)) {
      told = film.time;
      readout.hidden = false;
      const points = film.stage.active * film.stage.copies;
      readout.textContent = film.reduced
        ? `지금 이 화면은 점 ${points.toLocaleString('ko-KR')}개로 그린 정지 화면입니다.`
        : `지금 이 화면은 점 ${points.toLocaleString('ko-KR')}개를 초당 ${Math.min(240, Math.round(1000 / (film.rate || 16)))}번 그리고 있습니다.`;
    }
  }

  // Jumps cut straight to a scene instead of racing through the others.
  const leap = target => {
    const act = target.closest('.act'), i = acts.indexOf(act);
    if (i < 0) return false;
    measure();
    if (Math.abs(i - film.head) > .4) film.leap(i);
    scrollTo({ top: places[i].top, behavior: 'instant' });
    return true;
  };
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (!target || !leap(target)) return;
    event.preventDefault();
    history.replaceState(history.state, '', link.hash);
    const title = target.querySelector('h2, .plunge');
    if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  });

  // The depth gauge.
  const gauge = document.querySelector('[data-depth]');
  if (gauge) {
    const stops = acts.filter(act => act.dataset.label);
    gauge.append(...stops.map(act => {
      const link = document.createElement('a'), label = document.createElement('span');
      link.href = `#${act.id}`; label.textContent = act.dataset.label; link.append(label);
      return link;
    }));
    gauge.hidden = false;
    let current;
    const mark = () => {
      const here = acts[clamp(Math.round(read() - .4), 0, acts.length - 1)];
      const stop = stops.findLast(act => acts.indexOf(act) <= acts.indexOf(here));
      if (stop === current) return;
      current = stop;
      [...gauge.children].forEach((link, i) => (stops[i] === stop ? link.setAttribute('aria-current', 'location') : link.removeAttribute('aria-current')));
    };
    addEventListener('scroll', mark, { passive: true });
    mark();
  }
  return film;
}

/* Every other page ─────────────────────────────────────────────────────── */
let pages;
function openPage(canvas, builder) {
  pages = new Pages();
  if (!pages.panes.length) { root.classList.add('no-film'); return null; }
  const small = innerWidth < 760;
  const film = new Film({ canvas, builder, shots: pages.shots, read: () => pages.read(), capacity: small ? 65536 : 131072, reduced: motion.matches, onframe: frame });
  const { choice } = film.scene;
  let cover = 0;
  function frame() {
    // Between the pictures there is only text to read.
    film.calm = pages.away > .92 || Boolean(document.querySelector('dialog[open]'));
    const pane = pages.panes[film.index], opened = document.querySelector('.experiment-case[open]');
    const inside = pane?.el.matches('.experiment-window') || (pages.panes[film.index + 1]?.el.matches('.experiment-window') && film.hand > .5);
    if (pane?.kind === 'restore') choice.restore = inside ? Number(opened?.dataset.case ?? 0) : Math.floor((film.time - cover) / 5.5) % 5;
    if (pane?.kind === 'release') {
      choice.fault = inside && opened ? Number(opened.dataset.case) : undefined;
      choice.release = Math.floor((film.time - cover) / 9) % 2 === 1;
    }
  }
  // Records lift their picture into view.
  for (const { el, i } of pages.panes) {
    const record = el.closest('.record');
    if (!record) continue;
    const show = () => pages.hover(i), hide = () => { if (pages.hovered === i) pages.hover(null); };
    if (matchMedia('(hover: hover)').matches) { record.addEventListener('pointerenter', show); record.addEventListener('pointerleave', hide); }
    record.addEventListener('focusin', event => { if (event.target.matches(':focus-visible')) show(); });
    record.addEventListener('focusout', hide);
  }
  addEventListener('scroll', () => { if (pages.hovered !== null && !document.querySelector('.record:hover')) pages.hover(null); }, { passive: true });
  return film;
}

/** Spell a word with the points of one window. */
let spelling = 0;
export async function spell(text, i = 0) {
  if (!film || !pages?.panes[i]) return;
  const turn = ++spelling, word = [...text.trim()].slice(0, 14).join('') || pages.panes[i].figure;
  const shape = await ink(word, SCRIPT, { size: 300 });
  if (turn !== spelling || !film) return;
  await film.recast(i, { ink: shape });
  if (film.reduced) film.print();
}
/** The reader brings a new note: same water, new number. */
export async function reopen() {
  if (!film || !pages) return;
  pages = new Pages();
  if (!pages.panes.length) return;
  film.shots = pages.shots;
  await spell('');
}
