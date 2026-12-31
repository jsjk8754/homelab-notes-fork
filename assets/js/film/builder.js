// Main-thread side of the workshop.
export class Builder {
  constructor(url) {
    this.worker = new Worker(url);
    this.waiting = new Map();
    this.next = 0;
    this.worker.addEventListener('message', ({ data }) => { this.waiting.get(data.id)?.resolve(data.layout); this.waiting.delete(data.id); });
    this.worker.addEventListener('error', event => { for (const w of this.waiting.values()) w.reject(new Error(event.message || 'worker failed')); this.waiting.clear(); });
  }
  build(act, count, options) {
    const id = this.next++;
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.worker.postMessage({ id, act, count, options }); });
  }
  close() { this.worker.terminate(); }
}
