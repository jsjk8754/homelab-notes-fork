// What a page of text needs: where am I, copy this, scroll that.
import { light, trailProgress } from './shell.js';

async function copy(button, text, refuse) {
  if (button.hasAttribute('aria-busy')) return false;
  button.setAttribute('aria-busy', 'true');
  try {
    await navigator.clipboard.writeText(text);
    const box = button.getBoundingClientRect();
    light?.spark(box.left + box.width / 2, box.top + box.height / 2, { count: 70, spread: Math.PI, speed: 260, hue: .2, life: 1.1 });
    return true;
  } catch {
    if (button.isConnected) refuse();
    return false;
  } finally { button.removeAttribute('aria-busy'); }
}

function trackReading(article, signal) {
  const bar = article.querySelector('[data-reading-progress] span'), toc = article.querySelector('.toc'), details = toc?.querySelector('details');
  const links = [...article.querySelectorAll('.toc nav a[href^="#"]')];
  const heads = links.map(link => document.getElementById(decodeURIComponent(link.hash.slice(1))));
  let queued = false, beside, current = -1, before = 0;
  const update = () => {
    queued = false;
    if (!article.isConnected) return;
    if (details) {
      // Open beside the text, folded above it. Never overrule the reader.
      const wide = getComputedStyle(toc).position === 'sticky';
      if (beside !== wide) details.open = beside = wide;
    }
    const box = article.getBoundingClientRect(), room = box.height - innerHeight, progress = room <= 0 ? 1 : Math.min(1, Math.max(0, -box.top / room));
    bar?.style.setProperty('--progress', progress.toFixed(4));
    if (Math.abs(progress - before) > .002) { trailProgress(progress); before = progress; }
    const line = progress >= .999 ? innerHeight : Math.max(110, innerHeight * .3);
    const next = heads.findLastIndex(head => head && head.getBoundingClientRect().top < line);
    if (next === current) return;
    links[current]?.classList.remove('is-active'); links[current]?.removeAttribute('aria-current');
    current = next;
    links[current]?.classList.add('is-active'); links[current]?.setAttribute('aria-current', 'location');
    const nav = links[current]?.closest('nav');
    if (nav && beside && !toc.contains(document.activeElement)) {
      const list = nav.getBoundingClientRect(), item = links[current].getBoundingClientRect();
      if (item.top < list.top) nav.scrollTop += item.top - list.top; else if (item.bottom > list.bottom) nav.scrollTop += item.bottom - list.bottom;
    }
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  const size = new ResizeObserver(ask);
  size.observe(article);
  signal.addEventListener('abort', () => size.disconnect());
  addEventListener('scroll', ask, { passive: true, signal });
  addEventListener('resize', ask, { passive: true, signal });
  update();
}

let open;
export function setupArticle() {
  open?.abort();
  open = new AbortController();
  const { signal } = open;
  for (const table of document.querySelectorAll('.prose table')) {
    if (table.closest('.table-scroll')) continue;
    const frame = Object.assign(document.createElement('div'), { className: 'table-scroll', tabIndex: 0 });
    frame.setAttribute('role', 'region'); frame.setAttribute('aria-label', '표, 가로로 스크롤할 수 있습니다');
    table.before(frame); frame.append(table);
  }
  for (const block of document.querySelectorAll('.prose .highlight')) {
    const code = block.querySelector('pre code');
    if (!code || block.querySelector('.code-copy')) continue;
    if (code.dataset.lang) {
      const name = Object.assign(document.createElement('span'), { className: 'code-lang', textContent: code.dataset.lang });
      name.setAttribute('aria-hidden', 'true');
      block.prepend(name);
    }
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'code-copy', textContent: '복사' });
    const status = Object.assign(document.createElement('span'), { className: 'code-copy-status visually-hidden' });
    button.setAttribute('aria-label', '코드 복사'); status.setAttribute('role', 'status');
    let reset;
    button.addEventListener('click', async () => {
      clearTimeout(reset);
      const done = await copy(button, code.textContent, () => {
        // Without the clipboard the reader can still copy the selection.
        const selection = getSelection();
        selection?.selectAllChildren(code);
        status.classList.remove('visually-hidden');
        status.textContent = selection && !selection.isCollapsed ? '코드를 선택했습니다. 기기의 복사 기능을 사용해 주세요.' : '코드를 직접 선택해 복사해 주세요.';
      });
      if (done) { button.textContent = '복사됨'; status.textContent = '코드를 복사했습니다.'; }
      reset = setTimeout(() => { button.textContent = '복사'; status.textContent = ''; status.classList.add('visually-hidden'); }, done ? 2200 : 8000);
    });
    block.append(button, status);
  }
  for (const button of document.querySelectorAll('[data-copy-link]')) {
    if (!button.hidden) continue;
    button.hidden = false;
    button.addEventListener('click', async () => {
      const status = document.querySelector('[data-copy-status]');
      if (await copy(button, document.querySelector('link[rel="canonical"]').href, () => { status.textContent = '주소창에서 글 주소를 복사해 주세요.'; })) status.textContent = '글 주소를 복사했습니다.';
    });
  }
  const article = document.querySelector('article.article');
  if (article) trackReading(article, signal);
}
