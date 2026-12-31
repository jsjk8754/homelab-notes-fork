// Light that does not belong to the scene: words that gather out of dust, and
// sparks thrown by links, switches and keys. Both run as stateless points on
// one transparent canvas that rests whenever nothing on it is alive.
import { program, ready, set, use } from '../core/gl.js';
import { clamp, randomizer, smooth } from '../core/math.js';

const vertexHead = /* glsl */`#version 300 es
precision highp float;
uniform vec2 uView;
uniform float uTime, uRatio;
out vec4 vColor;
vec4 place(vec2 p) { vec2 q = p / uView * 2.0 - 1.0; return vec4(q.x, -q.y, 0.0, 1.0); }
`;
const dustVertex = vertexHead + /* glsl */`
layout(location = 0) in vec4 grain;  // resting place, two seeds
uniform vec2 uFrom;                  // corner of the text on screen
uniform vec4 uForm;                  // width, formed 0..1, side it comes from, brightness
void main() {
  float late = grain.x / uForm.x * .42 + grain.z * .48;
  float k = clamp(uForm.y * 1.9 - late, 0.0, 1.0);
  k = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
  float away = 1.0 - k, turn = grain.w * 6.2832 + uTime * .8;
  vec2 path = vec2(cos(turn + grain.y * .03), sin(turn * 1.3 + grain.x * .012)) * (18.0 + 86.0 * grain.z * grain.z);
  path += vec2((grain.w - .5) * 220.0, uForm.z * (50.0 + 210.0 * grain.z));
  vec2 p = uFrom + grain.xy + path * away * away + vec2(sin(away * 6.0 + grain.z * 12.0) * 22.0 * away * k, 0.0);
  gl_Position = place(p);
  gl_PointSize = mix(1.5 + 2.6 * grain.w * grain.w, 1.75, k) * uRatio;
  vec3 far = grain.z > .84 ? vec3(1.0, .46, .16) : mix(vec3(.10, .42, 1.0), vec3(.25, .82, 1.0), grain.w);
  float near = (k - .93) * 16.0, land = exp(-near * near);
  vec3 c = mix(far, vec3(.92, .96, .97), smoothstep(.80, 1.0, k));
  float shown = smoothstep(0.0, .35, k) * mix(.85, 1.0, k);
  vColor = vec4(c * shown * uForm.w + vec3(.35, .75, 1.0) * land * .55 * uForm.w, 1.0);
}
`;
const sparkVertex = vertexHead + /* glsl */`
layout(location = 0) in vec4 start;  // position, velocity
layout(location = 1) in vec4 fate;   // birth, life, hue, size
void main() {
  float age = uTime - fate.x, t = age / fate.y;
  if (t < 0.0 || t >= 1.0) { gl_Position = vec4(3.0); gl_PointSize = 0.0; vColor = vec4(0.0); return; }
  float drag = (1.0 - exp(-3.4 * age)) / 3.4;
  vec2 p = start.xy + start.zw * drag + vec2(sin(age * 5.0 + fate.z * 40.0) * 5.0, 26.0 * age * age - 12.0 * age) * min(1.0, age * 2.0);
  gl_Position = place(p);
  gl_PointSize = fate.w * (1.0 - .55 * t) * uRatio;
  vec3 warm = mix(vec3(1.0, .80, .55), vec3(1.0, .36, .08), smoothstep(0.0, .5, t));
  vec3 cold = mix(vec3(.80, .96, 1.0), vec3(.06, .46, 1.0), smoothstep(0.0, .6, t));
  vColor = vec4(mix(cold, warm, step(.5, fate.z)) * (1.0 - t) * (1.0 - t), 1.0);
}
`;
const fragment = /* glsl */`#version 300 es
precision mediump float;
in vec4 vColor;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  // Zero alpha adds this light to the page underneath.
  color = vec4(vColor.rgb * exp(-2.2 * d), 0.0);
}
`;

const SPARKS = 4096;
const easeOut = t => 1 - (1 - t) ** 2.2;

export class Light {
  constructor(limit) {
    const canvas = Object.assign(document.createElement('canvas'), { id: 'sparks' });
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL2 is unavailable');
    Object.assign(this, { canvas, gl, words: new Map(), head: 0, busy: 0, time: 0, page: 1, random: randomizer(5), tick: this.tick.bind(this) });
    this.dust = program(gl, dustVertex, fragment);
    this.spray = program(gl, sparkVertex, fragment);
    ready(this.dust, this.spray);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.sparks = new Float32Array(SPARKS * 8);
    this.pool = gl.createBuffer();
    this.trail = gl.createVertexArray();
    gl.bindVertexArray(this.trail);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pool);
    gl.bufferData(gl.ARRAY_BUFFER, this.sparks, gl.DYNAMIC_DRAW);
    for (const slot of [0, 1]) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, 4, gl.FLOAT, false, 32, slot * 16); }
    document.body.append(canvas);
    this.lift();
    this.fit(limit);
    this.leaving = new AbortController();
    const { signal } = this.leaving;
    addEventListener('resize', () => this.fit(), { signal, passive: true });
    canvas.addEventListener('webglcontextlost', () => this.close(), { signal });
  }

  // The top layer, so that sparks also fly over an open dialog.
  lift() {
    if (!this.canvas.showPopover) return;
    this.canvas.popover = 'manual';
    if (this.canvas.matches(':popover-open')) this.canvas.hidePopover();
    this.canvas.showPopover();
  }
  fit(limit = this.limit ?? 2) {
    this.limit = limit;
    this.ratio = Math.min(devicePixelRatio || 1, limit);
    this.width = document.documentElement.clientWidth; this.height = innerHeight;
    this.canvas.width = Math.round(this.width * this.ratio); this.canvas.height = Math.round(this.height * this.ratio);
    this.wake();
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.leaving.abort();
    for (const [el] of this.words) el.style.opacity = '';
    this.words.clear();
    this.canvas.remove();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext(); // browsers keep only a few of these
  }
  wake() { if (!this.running && !this.closed) { this.running = true; this.last = 0; requestAnimationFrame(this.tick); } }

  /* Words ─────────────────────────────────────────────────────────────── */
  // `form()` gives [how far the word has formed, which side it comes from].
  follow(el, form) { this.words.set(el, { el, form, grains: null }); el.style.opacity = 0; this.wake(); }
  // Gather once, now or when the word scrolls into view.
  gather(el, { seconds = 1.25, delay = 0, side = .55 } = {}) {
    let start;
    this.follow(el, () => { start ??= this.time + delay; return [easeOut(clamp((this.time - start) / seconds)), side, this.time - start >= seconds]; });
  }
  drop(el) {
    const word = this.words.get(el);
    if (word?.grains) this.gl.deleteBuffer(word.grains.buffer);
    this.words.delete(el);
    el.style.opacity = '';
  }

  // Trace the letters exactly where the browser has set them.
  trace(word, box) {
    const { el } = word, { gl, random } = this, scale = 2;
    const w = Math.ceil(box.width), h = Math.ceil(box.height);
    if (!w || !h) return null;
    const sheet = document.createElement('canvas'), pad = 10;
    sheet.width = (w + pad * 2) * scale; sheet.height = (h + pad * 2) * scale;
    const c = sheet.getContext('2d', { willReadFrequently: true }), range = document.createRange();
    c.scale(scale, scale);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode, holder = node.parentElement;
      if (holder.closest('.heading-anchor, .visually-hidden')) continue;
      const style = getComputedStyle(holder);
      c.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const up = c.measureText('가').fontBoundingBoxAscent;
      let at = 0;
      for (const letter of node.data) {
        range.setStart(node, at); range.setEnd(node, at += letter.length);
        if (!letter.trim()) continue;
        const r = range.getBoundingClientRect();
        if (r.width) c.fillText(letter, r.x - box.x + pad, r.y - box.y + pad + up);
      }
    }
    const { data } = c.getImageData(0, 0, sheet.width, sheet.height), grains = [];
    const step = Math.max(1, Math.sqrt(w * h / 160000)) * 1.02;
    for (let y = -pad; y < h + pad; y += step) for (let x = -pad; x < w + pad; x += step) {
      const px = x + random() * step, py = y + random() * step;
      const i = ((Math.floor((py + pad) * scale) * sheet.width) + Math.floor((px + pad) * scale)) * 4 + 3;
      if (data[i] > 90 + random() * 90) grains.push(px, py, random(), random());
    }
    if (word.grains) gl.deleteBuffer(word.grains.buffer);
    const buffer = gl.createBuffer(), vao = word.grains?.vao || gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grains), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    return { buffer, vao, count: grains.length / 4, width: box.width, height: box.height };
  }

  /* Sparks ────────────────────────────────────────────────────────────── */
  spark(x, y, { count = 12, angle = 0, spread = .5, speed = 180, hue = 1, life = .8, size = 3.4, along = 0 } = {}) {
    if (this.closed) return;
    const { sparks, random, gl } = this, now = this.time + (this.running ? 0 : .001);
    const first = this.head;
    for (let i = 0; i < count; i++) {
      const a = angle + (random() - .5) * spread * 2, v = speed * (.25 + random() ** 1.6), k = this.head * 8;
      sparks.set([x + random() * along, y, Math.cos(a) * v, Math.sin(a) * v, now + random() * .06, life * (.45 + .75 * random()), random() < hue ? .5 + random() * .5 : random() * .49, size * (.45 + .8 * random())], k);
      this.head = (this.head + 1) % SPARKS;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pool);
    if (this.head > first) gl.bufferSubData(gl.ARRAY_BUFFER, first * 32, sparks, first * 8, (this.head - first) * 8);
    else gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparks);
    this.busy = Math.max(this.busy, now + life * 1.3);
    this.wake();
  }

  tick(now) {
    if (this.closed) return;
    const dt = this.last ? Math.min(1, (now - this.last) / 1000) : .016; // real time, however slow the frames
    this.last = now;
    this.time += dt;
    const { gl, canvas, width, height, ratio, time } = this;
    const shared = { uView: [width, height], uTime: time, uRatio: ratio };
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    let alive = time < this.busy;
    if (this.words.size) use(this.dust, shared);
    // An open dialog covers the page, and with it the words that gather there.
    const sheet = document.querySelector('dialog[open]');
    this.page = clamp(this.page + dt * (sheet ? -6 : 3));
    for (const word of [...this.words.values()]) {
      const { el } = word;
      if (!el.isConnected) { this.drop(el); continue; }
      const box = el.getBoundingClientRect();
      if (box.bottom < -240 || box.top > height + 240 || !box.width) { word.shown ??= 0; continue; }
      const [formed, side, done] = word.form(box, height);
      // The page's own text takes over once the grains have settled.
      const opacity = smooth(.86, .985, formed);
      if (opacity !== word.shown) { el.style.opacity = opacity > .999 ? '' : opacity.toFixed(3); word.shown = opacity; }
      if (done) { this.drop(el); continue; }
      if (done === false) alive = true; // still running against the clock
      if (formed <= .002 || formed >= .999) continue;
      alive = true;
      if (!word.grains || Math.abs(word.grains.width - box.width) > 1 || Math.abs(word.grains.height - box.height) > 1) word.grains = this.trace(word, box);
      if (!word.grains?.count) continue;
      set(this.dust, { uFrom: [box.x, box.y], uForm: [box.width, formed, side, (1 - smooth(.9, 1, formed)) * .82 * (sheet?.contains(el) ? 1 : this.page)] });
      gl.bindVertexArray(word.grains.vao);
      gl.drawArrays(gl.POINTS, 0, word.grains.count);
    }
    if (time < this.busy) {
      use(this.spray, shared);
      gl.bindVertexArray(this.trail);
      gl.drawArrays(gl.POINTS, 0, SPARKS);
    }
    // Scrolling or a new word wakes it again.
    if (alive || [...this.words.values()].some(word => word.shown === undefined)) requestAnimationFrame(this.tick);
    else this.running = false;
  }
}
