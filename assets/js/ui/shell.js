// The frame around every page: header, summary sheet, and how the interface
// itself gives off light.
import { clamp, smooth } from '../core/math.js';
import { motion } from '../core/motion.js';
import { Light } from './light.js';

const root = document.documentElement;
const fine = matchMedia('(pointer: fine)');

export let light = null;
let finest = 2;

export function setupHeader() {
  const header = document.querySelector('[data-site-header]');
  if (!header) return;
  let last = scrollY, queued = false;
  const update = () => {
    queued = false;
    const y = scrollY;
    header.classList.toggle('is-scrolled', y > 8);
    // Step aside while reading down, come back on the way up.
    const busy = header.contains(document.activeElement) || document.querySelector('dialog[open]');
    if (y > 160 && y > last + 4 && !busy) header.classList.add('is-hidden');
    else if (y < last - 4 || y <= 160) header.classList.remove('is-hidden');
    last = y;
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  header.addEventListener('focusin', () => header.classList.remove('is-hidden'));
  update();
}

export function setupBrief() {
  const sheet = document.getElementById('brief');
  if (!sheet?.showModal) return;
  const open = () => { if (!sheet.open) { sheet.showModal(); sheet.scrollTop = 0; } };
  for (const button of document.querySelectorAll('[data-brief-open]')) { button.hidden = false; button.addEventListener('click', open); }
  sheet.querySelector('[data-brief-close]').addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', event => { if (event.target === sheet) sheet.close(); });
}

// A title gathers while its act rolls in and lets go while it rolls out, or
// where it passes under the picture (`tuck` in film/boot.js marks that).
const passing = (title, act = title.closest('.act'), copy = title.closest('.copy')) => (box, height) => {
  const { top, bottom } = act.getBoundingClientRect();
  if (top > 0) return [smooth(.6, .04, top / height), .7];
  const clear = copy?.matches('.is-under') ? box.top - parseFloat(getComputedStyle(copy).getPropertyValue('--shelf')) : height;
  return [Math.min(smooth(.42, .95, bottom / height), smooth(-40, 20, clear)), -.7];
};

// Titles below the fold wait, unseen, until they are scrolled to.
const waiting = new Set();
const seen = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) if (isIntersecting && waiting.delete(target)) {
    seen.unobserve(target);
    light.gather(target, { seconds: target.matches('.prose *') ? .95 : 1.5, delay: target.matches('h1') ? .15 : 0 });
  }
}, { rootMargin: '0px 0px -8% 0px' });

/** Titles gather from dust. On the home page they follow the scroll. */
export function gatherWords(scope = document, { arriving = false, resuming = false } = {}) {
  if (!light) return;
  const home = scope.querySelector('[data-acts]');
  if (home) {
    for (const el of home.querySelectorAll('.copy h2, .plunge')) light.follow(el, passing(el));
    if (!resuming) light.gather(home.querySelector('.lead'), { seconds: 1.7, delay: .35 });
    return;
  }
  for (const el of waiting) if (!el.isConnected) { waiting.delete(el); seen.unobserve(el); }
  for (const el of scope.querySelectorAll('main h1, .record h2, .prose h2')) {
    if (arriving && el.style.viewTransitionName && el.matches('h1')) continue;
    // Text already read stays: only what is still below the fold gathers.
    const { top, bottom } = el.getBoundingClientRect();
    if (bottom < 0 || (resuming && top < innerHeight)) continue;
    el.style.opacity = 0;
    waiting.add(el);
    seen.observe(el);
  }
}

function kindle() {
  if (light || motion.matches || matchMedia('(forced-colors: active)').matches || !window.WebGL2RenderingContext) return;
  try { light = new Light(finest); } catch { return; }
  if (globalThis.alcedo) globalThis.alcedo.light = light; // for tests that set it up first
  root.classList.add('dust-on');
}
function quench() {
  light?.close();
  light = null;
  root.classList.remove('dust-on');
  seen.disconnect();
  for (const el of waiting) el.style.opacity = '';
  waiting.clear();
}
/** Coarser grains, for machines that draw without a graphics card. */
export function temper() { finest = 1; light?.fit(1); }

/** Lets the visitor hold the water still, on this page and the next ones. */
export function setupMotion() {
  const button = document.querySelector('[data-motion-switch]');
  if (!button) return;
  const [stop, go] = button.children;
  const tell = () => {
    root.classList.toggle('is-still', motion.stopped);
    stop.hidden = motion.stopped; go.hidden = !motion.stopped;
    button.hidden = motion.settled;
  };
  button.addEventListener('click', () => motion.stop(!motion.stopped));
  motion.addEventListener('change', tell);
  tell();
}

export function setupLight() {
  kindle();
  addEventListener('scroll', () => light?.wake(), { passive: true });
  motion.addEventListener('change', () => {
    if (motion.matches) return quench();
    kindle();
    gatherWords(document, { resuming: true });
  });

  // A hovered link lets go of sparks from the tip of its bill.
  let held, timer;
  const tip = el => {
    const bill = el.querySelector('.bill'), box = (bill?.offsetWidth ? bill : el).getBoundingClientRect();
    return [box.right - (el.matches('.cta') ? 8 : 2), box.top + box.height * .62];
  };
  const release = () => { clearInterval(timer); held = null; };
  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const el = event.target.closest?.('a, button, summary, .record, label');
    if (!el || el === held || el.matches('.heading-anchor, .prose p a, .prose li a')) return;
    release();
    held = el;
    const stream = count => { if (!el.isConnected || !light) return release(); const [x, y] = tip(el); light.spark(x, y, { count, angle: .06, spread: .3, speed: 210, hue: el.matches('.cta, .brief-trigger, .record') ? .95 : .25, size: 3 }); };
    stream(16);
    timer = setInterval(stream, 80, 2);
  });
  document.addEventListener('pointerout', event => { if (held && !held.contains(event.relatedTarget)) release(); });
  document.addEventListener('pointerdown', event => {
    if (event.target.closest?.('a, button, summary, label, input')) light?.spark(event.clientX, event.clientY, { count: 46, spread: Math.PI, speed: 330, hue: .6, life: 1, size: 3.8 });
  }, { passive: true });
  document.addEventListener('change', ({ target }) => {
    const label = target.matches('input[type="radio"]') && target.closest('label');
    if (!label || !light) return;
    const box = label.getBoundingClientRect();
    light.spark(box.left, box.bottom - 2, { count: 54, along: box.width, angle: -.15, spread: .9, speed: 90, hue: label.matches('.is-fault') ? 1 : .1, life: 1 });
  });
  // Typed letters leave the caret as light.
  const ruler = document.createElement('canvas').getContext('2d');
  document.addEventListener('input', ({ target }) => {
    if (!target.matches('[data-search-input]') || !light) return;
    const box = target.getBoundingClientRect(), style = getComputedStyle(target);
    ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const x = Math.min(box.right - 12, box.left + ruler.measureText(target.value.slice(0, target.selectionStart ?? undefined)).width);
    light.spark(x, box.top + box.height * .55, { count: 22, spread: Math.PI, speed: 150, hue: .3 });
  });
  // Plankton lights up where the pointer has passed.
  if (fine.matches) {
    let px = 0, py = 0;
    addEventListener('pointermove', ({ clientX: x, clientY: y, pointerType }) => {
      const far = Math.hypot(x - px, y - py);
      if (pointerType === 'touch' || far < 16 || !light) return;
      light.spark(x, y, { count: far > 60 ? 3 : 1, angle: Math.atan2(y - py, x - px), spread: 1.1, speed: Math.min(130, far * 2.2), hue: .08, life: .95, size: 2.6 });
      px = x; py = y;
    }, { passive: true });
  }
  for (const sheet of document.querySelectorAll('dialog')) {
    new MutationObserver(() => {
      if (!sheet.open || !light) return;
      light.lift();
      const title = sheet.querySelector('h2');
      if (sheet.matches('.brief')) light.gather(title, { seconds: 1.3, delay: .1 });
    }).observe(sheet, { attributes: true, attributeFilter: ['open'] });
  }
}

/** Sparks at the head of the reading progress. */
export function trailProgress(progress) {
  if (!light || progress <= 0) return;
  light.spark(clamp(progress) * innerWidth - 4, 4, { count: 3, angle: Math.PI * .5, spread: .9, speed: 90, hue: .8, life: .7, size: 2.6 });
}
