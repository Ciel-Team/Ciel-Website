// Ribbon Glow (Originkit), drawn live with WebGL2 as the site background: plain-JS port of the RibbonGlow
// component at its default settings. The field renders at half resolution, then is composited full size.
// Where WebGL2 is missing the plain dark background stays.
(() => {
  'use strict';
  const host = document.querySelector('.site-background');
  if (!host) return;

  const LAYERS = 84, TWIST = 1.25, DRAG = 0.18;
  const BG = [0x0b, 0x0a, 0x10].map(v => v / 255);
  const C1 = [0x2f, 0xd3, 0xf2].map(v => v / 255);
  const C2 = [0x7b, 0x61, 0xff].map(v => v / 255);
  const SIZE = 1, ANGLE = -Math.PI, HOVER = 1, REACH = 240;

  const VERT = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() { gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }`;

  const FIELD = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uC1;
uniform vec3 uC2;
uniform float uSize;
uniform float uAngle;
uniform vec2 uMouse;
uniform float uOn;
uniform float uReach;
uniform vec2 uVel;
out vec4 o;

const float LAYERS = ${LAYERS.toFixed(1)};
const float TWIST = ${TWIST.toFixed(3)};
const float DRAG = ${DRAG.toFixed(3)};
const float GAIN = 0.62;
const vec2 CENTRE = vec2(-0.62, 0.24);
const float TILT = 0.6;
const float ZOOM = 1.05;
const float THETA = 2.13;
const float SHEAR = 0.963;
const float SHRINK = 0.953;
const vec2 WARP_FREQ = vec2(0.42, 2.4);
const vec2 WARP_AMP = vec2(0.13, 0.027);
const vec2 ASPECT = vec2(2.1, 0.17);
const float OFFSET = 0.36;
const float GLOW = 0.0021;
const float SOFT = 0.0019;
const float FALLOFF = 0.37;
const float PHASE = 12.0;
const float CYCLE = 0.16;
const float HUE_TRAVEL = 2.0;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

void main() {
  vec2 R = uRes;
  vec2 pos = (gl_FragCoord.xy - 0.5 * R) / R.y;
  vec2 d = pos - uMouse;
  float w = uOn * exp(-dot(d, d) / (uReach * uReach));
  if (w > 1e-4) pos = uMouse + rot(w * TWIST) * d * (1.0 - 0.3 * min(w, 1.0)) - uVel * min(w, 1.0) * DRAG;

  pos = rot(uAngle) * pos / uSize;
  float t = uTime * 0.49 + PHASE;
  float breath = (-sin(uTime * 0.735) + sin(uTime * 0.49 + 1.0)) * 0.25 + 0.5;
  vec2 u = rot(TILT) * ((pos - CENTRE) * (ZOOM - breath * 0.085));
  mat2 fold = mat2(cos(THETA), sin(THETA), -SHEAR, cos(THETA));

  vec3 col = vec3(0.0);
  for (float i = 1.0; i <= LAYERS; i += 1.0) {
    u.x -= sin(u.y * WARP_FREQ.x + t + i * 0.007) * WARP_AMP.x;
    u.y -= sin(u.x * WARP_FREQ.y - t + i * 0.02) * WARP_AMP.y;
    u = fold * u * SHRINK;
    vec2 q = (u - vec2(OFFSET + breath * 0.1, 0.0)) * ASPECT;
    float g = GLOW / (dot(q, q) + SOFT) * (0.25 + breath * 0.4);
    float r = length(u);
    float k = sin(i * CYCLE + t * 1.2 + r * HUE_TRAVEL) * 0.5 + 0.5;
    col += g * mix(uC1, uC2, k) * (0.62 + 0.5 * k) * exp2(-r * FALLOFF);
  }
  vec3 x = max(col * GAIN, 0.0);
  col = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(0.85, 0.92, 0.98));
  col *= 1.0 - smoothstep(0.5, 1.6, length(pos)) * 0.07;
  o = vec4(col, 1.0);
}`;

  // Dark ground only: the ribbons are light, screened over it.
  const FINISH = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uBg;
out vec4 o;
float ign(vec2 p, float f) { p += 5.588238 * mod(f, 64.0); return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y)); }
void main() {
  vec2 frag = gl_FragCoord.xy;
  vec3 L = max(texture(uField, frag / uRes).rgb, 0.0);
  vec3 col = uBg + L * (1.0 - uBg);
  col = (col - 0.5) * 1.2 + 0.5; // added contrast: deeper darks, brighter ribbons
  col += (ign(frag, floor(uTime * 24.0)) - 0.5) / 255.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

  const canvas = document.createElement('canvas');
  canvas.className = 'site-ribbons';
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return;

  const link = frag => {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader compile failed');
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link failed');
    return p;
  };
  const locs = (p, names) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)]));
  let field, finish, uf, un;
  try {
    field = link(FIELD);
    finish = link(FINISH);
  } catch (e) {
    console.error('Ciel background:', e);
    return;
  }
  uf = locs(field, ['uRes', 'uTime', 'uC1', 'uC2', 'uSize', 'uAngle', 'uMouse', 'uOn', 'uReach', 'uVel']);
  un = locs(finish, ['uField', 'uRes', 'uTime', 'uBg']);
  gl.bindVertexArray(gl.createVertexArray());

  // Half-resolution field target: half float where the GPU can render to it (no banding), 8-bit otherwise.
  const fbo = gl.createFramebuffer();
  let tex = null, tw = 0, th = 0, half = !!gl.getExtension('EXT_color_buffer_float');
  const resizeTarget = (w, h) => {
    if (w === tw && h === th && tex) return;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (tex) gl.deleteTexture(tex);
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (ok || !half) break;
      half = false;
    }
    tw = w; th = h;
  };

  // Pointer in CSS px relative to the background; it sits under the page, so listen on window.
  const ptr = { tx: 0, ty: 0, inside: false };
  const read = e => {
    const r = host.getBoundingClientRect();
    ptr.tx = e.clientX - r.left;
    ptr.ty = e.clientY - r.top;
    ptr.inside = e.pointerType === 'mouse' && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };
  addEventListener('pointermove', read, { passive: true });
  document.addEventListener('pointerout', e => { if (!e.relatedTarget) ptr.inside = false; });

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let mx = 0, my = 0, vx = 0, vy = 0, on = 0, raf = 0, last = -1, clock = 0;

  // Phones and TVs get lighter drawing; machines with a mouse keep full quality and frame rate.
  const light = !matchMedia('(hover: hover) and (pointer: fine)').matches;

  const draw = dt => {
    const dpr = light ? 1 : Math.min(devicePixelRatio || 1, 2);
    const cw = host.clientWidth || 1, ch = host.clientHeight || 1;
    const bw = Math.max(1, Math.round(cw * dpr)), bh = Math.max(1, Math.round(ch * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    // The field is soft light, so half size is plenty; TVs are capped at 250k pixels to keep up with 84 layers each.
    const scale = light ? Math.min(0.5, Math.sqrt(250000 / (cw * ch))) : 0.5;
    resizeTarget(Math.max(1, Math.round(cw * scale)), Math.max(1, Math.round(ch * scale)));

    // Presence fades in and out; position is lightly smoothed; velocity is its smoothed derivative.
    const present = ptr.inside ? 1 : 0;
    if (present && on < 0.02) { mx = ptr.tx; my = ptr.ty; }
    on += (present - on) * (1 - Math.exp(-dt * 5));
    const k = 1 - Math.exp(-dt * 16);
    const nx = mx + (ptr.tx - mx) * k, ny = my + (ptr.ty - my) * k;
    if (dt > 0) {
      const kv = 1 - Math.exp(-dt * 8);
      vx += ((nx - mx) / dt - vx) * kv;
      vy += ((ny - my) / dt - vy) * kv;
    }
    mx = nx; my = ny;
    const vLen = Math.hypot(vx, vy) / ch, vCap = vLen > 3 ? 3 / vLen : 1;

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, tw, th);
    gl.useProgram(field);
    gl.uniform2f(uf.uRes, tw, th);
    gl.uniform1f(uf.uTime, clock);
    gl.uniform3fv(uf.uC1, C1);
    gl.uniform3fv(uf.uC2, C2);
    gl.uniform1f(uf.uSize, SIZE);
    gl.uniform1f(uf.uAngle, ANGLE);
    gl.uniform2f(uf.uMouse, (mx - cw / 2) / ch, (ch / 2 - my) / ch);
    gl.uniform1f(uf.uOn, on * HOVER);
    gl.uniform1f(uf.uReach, REACH / ch);
    gl.uniform2f(uf.uVel, (vx / ch) * vCap, (-vy / ch) * vCap);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, bw, bh);
    gl.useProgram(finish);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(un.uField, 0);
    gl.uniform2f(un.uRes, bw, bh);
    gl.uniform1f(un.uTime, clock);
    gl.uniform3fv(un.uBg, BG);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const tick = now => {
    raf = 0;
    if (document.hidden || reduce.matches) return;
    // The ribbons drift slowly: 30fps is enough on phones and TVs, and halves the glass blur work above them.
    if (light && last >= 0 && !ptr.inside && on < 0.01 && now - last < 30) { raf = requestAnimationFrame(tick); return; }
    const dt = last < 0 ? 0 : Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    clock = (clock + dt) % 3600;
    draw(dt);
    raf = requestAnimationFrame(tick);
  };
  const start = () => {
    draw(0);
    if (!raf && !document.hidden && !reduce.matches) { last = -1; raf = requestAnimationFrame(tick); }
  };

  host.prepend(canvas);
  host.classList.add('has-ribbons');
  new ResizeObserver(() => draw(0)).observe(host);
  document.addEventListener('visibilitychange', start);
  reduce.addEventListener('change', start);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
  start();
})();
