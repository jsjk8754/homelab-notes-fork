// Turning from one note to the next without losing the place. The page keeps
// its address, text and scroll position until the next one can really be read.
import { motion } from '../core/motion.js';
import { failureMessage, readResource, ResourceError } from '../resource.js';

const META = ['link[rel="canonical"]', 'meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:url"]'];
const path = url => url.origin + url.pathname;

/**
 * furnish(): prepare the article the page came with.
 * arrived(): another one has taken its place.
 */
export function setupReader(furnish, arrived) {
  const notice = document.querySelector('.reader-notice');
  if (!notice || !document.querySelector('[data-note-position]') || !document.startViewTransition) return furnish();
  const status = notice.querySelector('[role="status"]'), retry = notice.querySelector('[data-reader-retry]'), direct = notice.querySelector('[data-reader-direct]'), dismiss = notice.querySelector('[data-reader-dismiss]');
  // The first note is already here: keep a clean copy for the way back.
  const kept = new Map([[path(location), document.cloneNode(true)]]);
  furnish();
  let turn = 0, pending = null, failed = null, here = path(location), carried = history.state?.note !== undefined;

  const hush = () => { notice.hidden = true; status.textContent = ''; };
  const cancel = () => {
    turn++;
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.link?.removeAttribute('aria-busy');
    pending.controller.abort();
    pending = null;
  };
  const tell = (text, waiting) => {
    retry.hidden = direct.hidden = waiting;
    dismiss.textContent = waiting ? '취소' : '닫기';
    notice.hidden = false;
    status.textContent = text;
  };

  async function read(key, controller) {
    if (kept.has(key)) return kept.get(key);
    const page = new DOMParser().parseFromString(await readResource(key, 'text/html', controller), 'text/html');
    const article = page.querySelector('article.article');
    if (!article?.querySelector('h1') || !article.querySelector('.back-link')) throw new ResourceError('invalid');
    kept.set(key, page);
    if (kept.size > 6) kept.delete(kept.keys().next().value);
    return page;
  }

  // Ask for a page. The same address twice is still one request; a newer
  // choice calls off the older one, and a late answer is ignored.
  async function request(url, link, travelling = false) {
    if (!travelling && pending?.url === url.href) return null;
    cancel();
    hush();
    const mine = turn, controller = new AbortController();
    link?.setAttribute('aria-busy', 'true');
    const timer = setTimeout(() => { if (mine === turn && !travelling) tell('글을 불러오고 있습니다.', true); }, 400);
    pending = { url: url.href, controller, link, timer };
    try {
      const page = await read(path(url), controller);
      if (mine !== turn) return null;
      hush();
      return page;
    } catch (error) {
      if (mine !== turn) return null;
      if (travelling) { location.reload(); return null; } // the address has already changed
      failed = link;
      direct.href = url.href;
      tell(failureMessage(error, '글을'), false);
      if (document.activeElement === link) retry.focus({ preventScroll: true });
      return null;
    } finally {
      clearTimeout(timer);
      if (mine === turn) { link?.removeAttribute('aria-busy'); pending = null; }
    }
  }

  async function show(page, scroll, direction) {
    const swap = () => {
      const next = document.importNode(page.querySelector('#main'), true);
      document.getElementById('main').replaceChildren(...next.childNodes);
      document.title = page.title;
      for (const selector of META) {
        const from = page.querySelector(selector), to = document.querySelector(selector), name = selector.startsWith('link') ? 'href' : 'content';
        if (from && to) to.setAttribute(name, from.getAttribute(name));
      }
      here = path(location);
      scrollTo({ top: scroll, behavior: 'instant' });
      arrived();
    };
    document.documentElement.dataset.turn = direction < 0 ? 'back' : 'on';
    if (motion.matches) swap(); else await document.startViewTransition(swap).updateCallbackDone.catch(() => {});
    if (scroll) return;
    const title = document.querySelector('.cover h1');
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }

  const stamp = () => { if (carried) history.replaceState({ ...history.state, note: scrollY }, ''); };
  document.addEventListener('click', async event => {
    const link = event.target.closest('a[data-reader-page]');
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || motion.matches) return;
    event.preventDefault();
    const url = new URL(link.href), page = await request(url, link);
    if (!page) return;
    carried = true;
    history.scrollRestoration = 'manual';
    history.replaceState({ ...history.state, note: scrollY }, '');
    history.pushState({ note: 0 }, '', url);
    await show(page, 0, Number(link.dataset.readerPage));
  });
  let idle;
  addEventListener('scroll', () => { clearTimeout(idle); idle = setTimeout(stamp, 160); }, { passive: true });
  addEventListener('popstate', async ({ state }) => {
    if (path(location) === here) return; // a heading within the same note
    clearTimeout(idle);
    const page = await request(new URL(location.href), null, true);
    if (page) await show(page, state?.note ?? 0, -1);
  });
  if (carried) { history.scrollRestoration = 'manual'; scrollTo({ top: history.state.note, behavior: 'instant' }); }

  retry.addEventListener('click', () => { hush(); if (failed?.isConnected) { failed.focus({ preventScroll: true }); failed.click(); } });
  dismiss.addEventListener('click', () => { const back = pending?.link || failed; cancel(); hush(); back?.focus({ preventScroll: true }); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !notice.hidden) { cancel(); hush(); } });
}
