// Whether the page may move: the system setting, or the visitor's own switch.
const system = matchMedia('(prefers-reduced-motion: reduce)'), KEY = 'alcedo-still';
const recall = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

class Motion extends EventTarget {
  stopped = recall();
  /** Set by the system, so the page has nothing to offer. */
  get settled() { return system.matches; }
  /** Same meaning as the media query: true asks for stillness. */
  get matches() { return system.matches || this.stopped; }

  stop(stopped) {
    try { if (stopped) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* The choice still holds on this page. */ }
    this.turn(stopped);
  }
  turn(stopped) {
    if (stopped === this.stopped) return;
    this.stopped = stopped;
    this.tell();
  }
  tell() { this.dispatchEvent(new Event('change')); }
}

export const motion = new Motion();
system.addEventListener('change', () => motion.tell());
// Another tab, or a page kept in memory, follows the latest choice.
addEventListener('storage', event => { if (event.key === KEY) motion.turn(recall()); });
addEventListener('pageshow', event => { if (event.persisted) motion.turn(recall()); });
