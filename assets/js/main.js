import { boot, reopen, spell, whenFilm } from './film/boot.js';
import { setupArticle } from './ui/article.js';
import { setupReader } from './ui/reader.js';
import { gatherWords, setupBrief, setupHeader, setupLight, setupMotion, temper } from './ui/shell.js';
import { setupSearch } from './search-ui.js';

let arriving = false;
addEventListener('pagereveal', event => { arriving = Boolean(event.viewTransition); }, { once: true });

setupHeader();
setupBrief();
setupSearch();
setupLight();
// Only one note carries this experiment, so its code comes along with it.
const study = () => { const el = document.querySelector('density-study[data-script]'); if (el) import(el.dataset.script); };
const furnish = () => { setupArticle(); study(); };
setupReader(furnish, () => { furnish(); gatherWords(document, { arriving: true }); reopen(); });
(document.fonts?.ready ?? Promise.resolve()).then(() => gatherWords(document, { arriving }));
boot();
whenFilm(film => { setupMotion(); if (film.heavy) temper(); });

// The search field is spelled out by the points behind it.
const field = document.querySelector('[data-search-page] [data-search-input]');
if (field) {
  let wait;
  const say = () => { clearTimeout(wait); wait = setTimeout(() => spell(field.value), 240); };
  field.addEventListener('input', say);
  field.addEventListener('compositionupdate', say);
  whenFilm(() => { if (field.value) spell(field.value); });
}
// Topics write their own name.
const topics = document.querySelector('.topic-list');
if (topics) {
  const name = event => { const link = event.target.closest('a[data-word]'); if (link) spell(link.dataset.word); };
  topics.addEventListener('pointerover', name);
  topics.addEventListener('focusin', name);
}
