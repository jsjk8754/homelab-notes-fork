import { program, ready, set, texture, use } from './gl.js';
import { drawFragment, drawVertex, simulateFragment, simulateVertex } from './shaders.js';
import { Post } from './post.js';
import { lookAt, multiply, perspective, cross, normalize, sub, scale } from './math.js';

const RIG_ROWS = 640;

export class Stage {
  constructor(canvas, capacity) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is unavailable');
    Object.assign(this, { gl, canvas, copies: 2, layouts: new Map() });
    this.simulate = program(gl, simulateVertex, simulateFragment, ['oPosition', 'oVelocity', 'oStrand', 'oLight']);
    this.draw = program(gl, drawVertex, drawFragment);
    this.post = new Post(gl);
    ready(this.simulate, this.draw, ...this.post.programs);
    this.rig = new Float32Array(RIG_ROWS * 16);
    this.rigTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.rigTexture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 4, RIG_ROWS);
    for (const [name, value] of [['MIN_FILTER', 'NEAREST'], ['MAG_FILTER', 'NEAREST'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) {
      gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${name}`], gl[value]);
    }
    if (capacity > 1) this.allocate(capacity);
  }

  allocate(capacity) {
    const { gl } = this;
    this.capacity = this.active = capacity;
    const buffer = bytes => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_COPY);
      return b;
    };
    this.position = [buffer(capacity * 16), buffer(capacity * 16)];
    this.velocity = [buffer(capacity * 16), buffer(capacity * 16)];
    this.strand = buffer(capacity * 16);
    this.light = buffer(capacity * 8);
    this.turn = 0;
    this.feedback = gl.createTransformFeedback();
    this.splat = [0, 1].map(i => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      this.attribute(0, this.position[i], 4, gl.FLOAT);
      this.attribute(1, this.velocity[i], 4, gl.FLOAT);
      this.attribute(2, this.strand, 4, gl.FLOAT);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.light);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribIPointer(3, 2, gl.UNSIGNED_INT, 0, 0);
      return vao;
    });
    this.pairs = new Map();
  }

  attribute(slot, buffer, size, type, normalized = false) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, type, normalized, 0, 0);
  }

  // Upload an act. Its arrays can be released afterwards.
  load(name, layout) {
    const { gl } = this;
    this.unload(name);
    this.layouts.set(name, [layout.place, layout.normal, layout.tangent, layout.pigment, layout.finish].map(data => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    }));
  }
  unload(name) {
    this.layouts.get(name)?.forEach(b => this.gl.deleteBuffer(b));
    this.layouts.delete(name);
    for (const [key, vao] of this.pairs) if (key.split('>').some(part => part.startsWith(name + ':') || part === name)) {
      this.gl.deleteVertexArray(vao);
      this.pairs.delete(key);
    }
  }
  has(name) { return this.layouts.has(name); }

  // Start every point somewhere: `seed(i, out)` writes xyz.
  scatter(seed) {
    const { gl, capacity } = this, data = new Float32Array(capacity * 4), out = [0, 0, 0];
    for (let i = 0; i < capacity; i++) { seed(i, out); data.set(out, i * 4); }
    this.seeds = data.slice(0, 256);
    for (const b of this.position) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); }
    const still = new Float32Array(capacity * 4);
    for (const b of this.velocity) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, still); }
  }

  pair(from, to) {
    const { gl, turn } = this, key = `${from}>${to}>${turn}`;
    let vao = this.pairs.get(key);
    if (!vao) {
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      [from, to].forEach((name, side) => this.layouts.get(name).forEach((b, i) => {
        if (i === 0) this.attribute(side * 5, b, 4, gl.FLOAT);
        else this.attribute(side * 5 + i, b, 4, i < 3 ? gl.BYTE : gl.UNSIGNED_BYTE, true);
      }));
      this.attribute(10, this.position[turn], 4, gl.FLOAT);
      this.attribute(11, this.velocity[turn], 4, gl.FLOAT);
      this.pairs.set(key, vao);
    }
    return vao;
  }

  resize(width, height, ratio) {
    const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    Object.assign(this, { width, height, ratio });
    this.post.resize(w, h);
  }

  // `shift` slides the picture inside the frame, like the front of a view
  // camera, so a subject can stand beside the text without being skewed.
  aim({ eye, target: at, fov, roll = 0, shift = [0, 0] }) {
    const aspect = this.width / this.height;
    const forward = normalize(sub(at, eye));
    const level = normalize(cross(forward, [0, 1, 0]));
    const up0 = cross(level, forward);
    const c = Math.cos(roll), s = Math.sin(roll);
    const up = [0, 1, 2].map(i => up0[i] * c + level[i] * s);
    const right = cross(forward, up);
    this.view = lookAt(eye, at, up);
    this.projection = perspective(fov, aspect, .25, 400);
    this.projection[8] = -shift[0];
    this.projection[9] = -shift[1];
    this.combined = multiply(this.projection, this.view);
    const tan = Math.tan(fov / 2);
    Object.assign(this, { eye, forward, right, up, fov, tan, aspect, shift });
    this.unit = this.canvas.height / 2 / tan; // pixels per world unit one unit away
  }
  // World position to CSS pixels, for labels that ride on the scene.
  project([x, y, z]) {
    const m = this.combined, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5) * this.width,
      (.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5) * this.height, w,
    ];
  }
  ray(x, y) {
    const px = (x / this.width * 2 - 1 - this.shift[0]) * this.tan * this.aspect, py = (1 - y / this.height * 2 - this.shift[1]) * this.tan;
    return normalize([0, 1, 2].map(i => this.forward[i] + this.right[i] * px + this.up[i] * py));
  }

  // Read a few points and rows of the frame just painted: have the points left
  // their first place, and do they stand out against what is behind them?
  works() {
    const { gl, seeds, canvas: { width, height } } = this, probe = new Float32Array(seeds.length), row = new Uint8Array(width * 4);
    if (Math.min(width, height) < 64) return true; // too small to tell
    gl.bindBuffer(gl.ARRAY_BUFFER, this.position[this.turn]);
    gl.getBufferSubData(gl.ARRAY_BUFFER, 0, probe);
    const moved = probe.filter((v, i) => Number.isFinite(v) && Math.abs(v - seeds[i]) > .01).length;
    let lit = 0;
    for (let i = 1; i < 16; i++) {
      gl.readPixels(0, Math.round(height * i / 16), width, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      const light = Array.from({ length: width }, (_, x) => Math.max(row[x * 4], row[x * 4 + 1], row[x * 4 + 2])), middle = [...light].sort((a, b) => a - b)[width >> 1];
      lit += light.filter(v => v > middle + 24).length;
    }
    this.proof = [moved / seeds.length, lit / width / 15];
    return this.proof[0] > .3 && this.proof[1] > .002;
  }

  // Has the renderer caught up with the last fence?
  fence() { this.sync = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0); this.gl.flush(); }
  finished() {
    const { gl, sync } = this;
    if (!sync) return true;
    if (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(sync);
    this.sync = null;
    return true;
  }

  step(dt, { from, to, mix, ...uniforms }) {
    const { gl, turn } = this, next = 1 - turn;
    texture(gl, 0, this.rigTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, RIG_ROWS, gl.RGBA, gl.FLOAT, this.rig);
    use(this.simulate, { uRig: 0, uDt: dt, uMix: mix, uEye: this.eye, ...uniforms });
    gl.bindVertexArray(this.pair(from, to));
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.feedback);
    [this.position[next], this.velocity[next], this.strand, this.light]
      .forEach((b, i) => gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, i, b));
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, this.active);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    for (let i = 0; i < 4; i++) gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, i, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    this.turn = next;
  }

  paint({ gain = 1, focus = 30, aperture = 0, maxBlur = 14, streak = .012, skin = .17, mirror, fog = [0, 0, 0, 0], time = 0, look }) {
    const { gl, post } = this, { scene } = post;
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.buffer);
    gl.viewport(0, 0, scene.width, scene.height);
    gl.clearColor(0, 0, 0, 1);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(this.splat[this.turn]);
    // Thinner pools burn brighter, so quality tiers look alike.
    const density = 262144 / this.active, even = gain * density ** .8 / (this.copies * .84 + .16);
    const floor = .62 * Math.max(1, Math.min(1.5, this.ratio));
    const shared = {
      uView: this.view, uProjection: this.projection, uTime: time, uFog: fog, uSkin: skin,
      uLens: [focus, aperture * this.ratio, maxBlur * this.ratio, streak],
    };
    use(this.draw, { ...shared, uScreen: [this.unit, floor, even, 1], uMirror: [0, 0, 0, 0] });
    gl.colorMask(false, false, false, false);
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LESS);
    gl.drawArrays(gl.POINTS, 0, this.active);
    gl.colorMask(true, true, true, true);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (mirror) {
      set(this.draw, { uScreen: [this.unit, floor, even * this.copies * .84 + even * .16, 0], uMirror: [1, ...mirror] });
      gl.drawArrays(gl.POINTS, 0, this.active);
    }
    set(this.draw, { uScreen: [this.unit, floor, even, 0], uMirror: [0, 0, 0, 0] });
    gl.drawArraysInstanced(gl.POINTS, 0, this.active, this.copies);
    const right = scale(this.right, this.tan * this.aspect), up = scale(this.up, this.tan);
    const middle = this.forward.map((v, i) => v - right[i] * this.shift[0] - up[i] * this.shift[1]);
    post.render({ uEye: this.eye, uForward: middle, uRight: right, uUp: up, ...look }, this.canvas.width, this.canvas.height);
  }
}
