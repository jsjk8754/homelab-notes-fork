// The few WebGL2 calls this site needs, without a library.
const setters = {
  0x1406: 'uniform1f', 0x8b50: 'uniform2fv', 0x8b51: 'uniform3fv', 0x8b52: 'uniform4fv',
  0x1404: 'uniform1i', 0x8b5e: 'uniform1i', 0x8b5c: 'uniformMatrix4fv',
};

export function program(gl, vertex, fragment, varyings) {
  const handle = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(handle, shader);
    gl.deleteShader(shader);
  }
  if (varyings) gl.transformFeedbackVaryings(handle, varyings, gl.SEPARATE_ATTRIBS);
  gl.linkProgram(handle);
  return { gl, handle, uniforms: null };
}

// Link every program first, then ask. Browsers compile them in parallel.
export function ready(...programs) {
  for (const p of programs) {
    const { gl, handle } = p;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const logs = gl.getAttachedShaders(handle).map(s => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(gl.getProgramInfoLog(handle) + '\n' + logs);
    }
    p.uniforms = new Map();
    const total = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < total; i++) {
      const { name, type } = gl.getActiveUniform(handle, i);
      p.uniforms.set(name.replace('[0]', ''), [gl.getUniformLocation(handle, name), setters[type]]);
    }
  }
}

export function use(p, values) {
  const { gl, uniforms } = p;
  gl.useProgram(p.handle);
  set(p, values, gl, uniforms);
}
export function set({ gl, uniforms }, values) {
  for (const name in values) {
    const slot = uniforms.get(name);
    if (!slot) continue;
    if (slot[1] === 'uniformMatrix4fv') gl.uniformMatrix4fv(slot[0], false, values[name]);
    else gl[slot[1]](slot[0], values[name]);
  }
}

export function texture(gl, unit, tex) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
}

export function target(gl, width, height, { format, type, internal, depth = false, filter = gl.LINEAR }) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, internal, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let z = null;
  if (depth) {
    z = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, z);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
  }
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    tex, buffer, width, height, complete,
    free() { gl.deleteTexture(tex); gl.deleteFramebuffer(buffer); if (z) gl.deleteRenderbuffer(z); },
  };
}
