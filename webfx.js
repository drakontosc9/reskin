/* Live effects (Pro, experimental): WebGL layers that any style can wear.
 *
 * Sites like the big 3D studio pages are built from their own scenes: bundled three.js code, hundreds of
 * hand-written shaders, binary models and textures on their own servers. None of that can be lifted from a
 * pasted link, and it isn't ours to lift. What a link CAN tell us is what kind of effect a page runs: Reskin
 * watches the design's WebGL while it loads (which shaders it compiles, what they do, how it draws) and keeps
 * only that fingerprint, never the code. The fingerprint picks one of the layers below, which are Reskin's own:
 * small, written from scratch, no libraries, coloured from the page's own palette and safe to download with it.
 *
 *   style.fx = { kind: 'liquid' | 'orbs' | 'trail' | 'field', place: 'hero' | 'page', amt: 0..1, from?: 'Design name' }
 */

const FX_COMMON = `precision highp float;
uniform vec2 uRes, uPtr, uVel; uniform float uTime, uScroll, uAmt, uDark, uLayer, uDpr; uniform vec3 uC0, uC1, uC2; uniform vec4 uTxt;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), u.x), u.y); }
float fbm(vec2 p) { float v = 0., a = .5; mat2 r = mat2(.8, -.6, .6, .8); for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = r * p * 2.03 + .17; a *= .5; } return v; }
// the hero's words (uTxt: their box in canvas pixels): the layer steps back behind them, so they stay easy to read
float txtMask(vec2 q) { if (uTxt.z <= uTxt.x) return 1.; vec2 d = max(uTxt.xy - q, q - uTxt.zw); return mix(.25, 1., smoothstep(-4. * uDpr, 36. * uDpr, max(d.x, d.y))); }
`;

const FX = {
  // Silk folds of the page's colours, slowly flowing; the pointer stirs a whirl into them
  liquid: {
    label: 'Liquid silk', blurb: 'Slow folds of your colours that swirl around the pointer.', amt: .6, res: .5,
    fs: FX_COMMON + `
void main() {
  vec2 p = (gl_FragCoord.xy - .5 * uRes) / uRes.y, m = (uPtr - .5 * uRes) / uRes.y, d = p - m;
  float t = uTime * .045, a = exp(-dot(d, d) * 4.) * (1.1 + min(length(uVel) * .004, 1.4));
  p = m + mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
  p.y -= uScroll * .35;
  vec2 q = vec2(fbm(p * 1.3 + t), fbm(p * 1.3 + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p * 1.3 + 2.7 * q + vec2(1.7, 9.2) + t * 1.4), fbm(p * 1.3 + 2.7 * q + vec2(8.3, 2.8) - t * 1.2));
  float f = fbm(p * 1.3 + 2.5 * r);
  float g = smoothstep(.3, .7, f);
  vec3 col = mix(uC0, uC1, g);
  col = mix(col, uC2, smoothstep(.5, 1., g * length(q) * 1.7) * .75);
  float sheen = smoothstep(.62, .7, g) * (1. - smoothstep(.7, .86, g));
  col += sheen * .12 * (uDark > .5 ? uC2 : vec3(1.));
  col += (hash(gl_FragCoord.xy + uTime) - .5) / 128.;   // no banding
  float k = uAmt * txtMask(gl_FragCoord.xy);
  if (uLayer > .5) gl_FragColor = vec4(col, g * k);   // over the page: only the folds, the page shows between them
  else gl_FragColor = vec4(mix(uC0, col, k), 1.);
}` },

  // A cluster of glossy blobs that melt into each other, lit like studio glass; one follows the pointer
  orbs: {
    label: 'Glass blobs', blurb: 'Glossy 3D shapes that melt together and follow the pointer.', amt: 1, res: .6, alpha: true,
    fs: FX_COMMON + `
float T, CX, SP; vec3 M;
float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
float map(vec3 p) {
  float asp = uRes.x / uRes.y, d = length(p - M) - .38;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    vec3 c = vec3(CX + sin(T * .55 + f * 1.9) * SP, sin(T * .43 + f * 2.7) * .5, cos(T * .31 + f * 1.3) * .5);
    d = smin(d, length(p - c) - (.34 + .1 * sin(f * 3.1)), .55);
  }
  return d;
}
vec3 nrm(vec3 p) { vec2 e = vec2(.002, 0); return normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx))); }
void main() {
  T = uTime; float asp = uRes.x / uRes.y;
  vec2 p = (gl_FragCoord.xy - .5 * uRes) / uRes.y * 2.;
  M = vec3((uPtr / uRes - .5) * 2. * vec2(asp, 1.) * 1.25, .3);
  // the cluster floats in the room right of the words when there's room for it (1.6: screen to the z = 0 plane)
  float edge = uTxt.z > uTxt.x ? (uTxt.z / uRes.x * 2. - 1.) * asp : -asp;
  if (edge < asp * .45) { CX = 1.6 * (edge + asp) * .5; SP = 1.6 * (asp - edge) * .5 * .3; } else { CX = .42 * asp; SP = .55 * asp; }
  vec3 ro = vec3(0, 0, 4), rd = normalize(vec3(p, -2.5));
  float t = 0., dm = 1e3;
  for (int i = 0; i < 60; i++) { float d = map(ro + rd * t); dm = min(dm, d); if (d < .001 || t > 8.) break; t += d; }
  float tm = txtMask(gl_FragCoord.xy);
  if (t > 8.) { float g = exp(-dm * 7.) * .22 * uAmt * tm; gl_FragColor = vec4(uC1, g); return; }   // a soft glow around the shapes
  vec3 pos = ro + rd * t, n = nrm(pos), r = reflect(rd, n), l = normalize(vec3(.6, .8, .5));
  float dif = max(dot(n, l), 0.), fres = pow(1. - max(dot(n, -rd), 0.), 3.);
  float box = smoothstep(.55, .85, r.y) + .6 * smoothstep(.75, .95, r.x) + .3 * smoothstep(.8, .98, -r.x);   // studio softboxes, reflected
  vec3 base = mix(uC1, uC2, .5 + .5 * n.y);
  vec3 col = base * (.32 + .6 * dif) + box * .75 + fres * mix(uC2, vec3(1.), .4) * .9 + pow(max(dot(r, l), 0.), 40.) * .8;
  gl_FragColor = vec4(col, uAmt * tm);
}` },

  // Ink that pours from the pointer and drifts away on a slow current, like a fluid
  trail: {
    label: 'Ink trail', blurb: 'The pointer pours ink that drifts and fades like a fluid.', amt: .85, res: .5, alpha: true, sim: .25,
    simFs: FX_COMMON + `
uniform sampler2D uPrev; uniform vec2 uSim, uLast;
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.); return length(pa - ba * h); }
void main() {
  vec2 uv = gl_FragCoord.xy / uSim, asp = vec2(uSim.x / uSim.y, 1.);
  float t = uTime * .08, e = .02;
  float nx = vnoise(uv * 3. * asp + vec2(e, 0) + t) - vnoise(uv * 3. * asp - vec2(e, 0) + t);
  float ny = vnoise(uv * 3. * asp + vec2(0, e) + t) - vnoise(uv * 3. * asp - vec2(0, e) + t);
  vec2 flow = vec2(ny, -nx) * .05 + vec2(0, -.0008);   // a curling current, rising slowly
  float v = max(texture2D(uPrev, uv - flow).r * .982 - 1. / 255., 0.);
  float d = seg(uv * asp, uLast / uRes * asp, uPtr / uRes * asp);
  v += exp(-d * d / .0012) * clamp(length(uVel) * .012, .12, .9);
  gl_FragColor = vec4(min(v, 1.), 0., 0., 1.);
}`,
    fs: FX_COMMON + `
uniform sampler2D uInk; uniform vec2 uSim;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, e = 1. / uSim;
  float v = (texture2D(uInk, uv).r * 2. + texture2D(uInk, uv + vec2(e.x, 0)).r + texture2D(uInk, uv - vec2(e.x, 0)).r + texture2D(uInk, uv + vec2(0, e.y)).r + texture2D(uInk, uv - vec2(0, e.y)).r) / 6.;
  vec3 col = mix(uC1, uC2, smoothstep(.35, 1., v));
  gl_FragColor = vec4(col, smoothstep(0., .55, v) * uAmt * txtMask(gl_FragCoord.xy));
}` },

  // A field of soft points drifting on a current; they make way for the pointer
  field: {
    label: 'Particle field', blurb: 'Thousands of soft points drifting in depth, parting around the pointer.', amt: .75, res: 1, alpha: true, points: true,
    vs: FX_COMMON.replace('precision highp float;', 'precision highp float; attribute vec2 aP; varying vec3 vC; varying float vA;') + `
void main() {
  float asp = uRes.x / uRes.y, z = hash(aP * 17.3), t = uTime * .05;
  vec2 pos = (aP * 2. - 1.) * 1.08 + (vec2(fbm(aP * 2.6 + t), fbm(aP * 2.6 + 7.1 - t)) - .5) * .5;
  pos.y = mod(pos.y + uScroll * (.2 + .5 * z) + 1.2, 2.4) - 1.2;
  vec2 m = uPtr / uRes * 2. - 1., d = (pos - m) * vec2(asp, 1.);
  float k = exp(-dot(d, d) * 7.);
  pos += normalize(d + 1e-4) / vec2(asp, 1.) * k * .14;
  gl_Position = vec4(pos, 0., 1.);
  gl_PointSize = (1.6 + 4.2 * z * z) * uDpr * (1. + k);
  vC = mix(uC1, uC2, z * uDark); vA = (.35 + .65 * z) * uAmt * (uDark > .5 ? 1. : .6);   // ink dots on paper read stronger than light on dark
}`,
    fs: 'precision highp float; uniform vec4 uTxt; uniform float uDpr; varying vec3 vC; varying float vA;\n' + FX_COMMON.slice(FX_COMMON.indexOf('float txtMask')).replace('`', '') + 'void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vC, smoothstep(.5, .15, d) * vA * txtMask(gl_FragCoord.xy)); }' },
};
const FX_IDS = Object.keys(FX);

// Runs inside the page (yours, or the downloaded one). C = { kind, place, amt, res, alpha, points, sim, vs, fs, simFs }
function __rkFx(C) {
  if (window.__rkFxStop) window.__rkFxStop();
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches, stop = false, host = null, cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true'); cv.setAttribute('data-rk-fx', C.kind);
  var gl = cv.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
  var paper = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function rgb(c, def) { if (!c || c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c)) return def; paper.fillStyle = '#000'; paper.fillStyle = c; paper.clearRect(0, 0, 1, 1); paper.fillRect(0, 0, 1, 1); var d = paper.getImageData(0, 0, 1, 1).data; return [d[0] / 255, d[1] / 255, d[2] / 255]; }
  function bgOf(el) { for (; el && el.nodeType === 1; el = el.parentElement) { var b = getComputedStyle(el).backgroundColor; if (b && b !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(b)) return b; } return getComputedStyle(document.documentElement).backgroundColor || '#fff'; }
  var lum = function (c) { return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }, mix = function (a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
  var col = { c0: [1, 1, 1], c1: [.4, .4, 1], c2: [1, 1, 1], dark: 0 };
  function readColours() {
    var root = getComputedStyle(document.documentElement), c0 = rgb(bgOf(host || document.body), [1, 1, 1]), dark = lum(c0) < .4;
    var c1 = rgb(root.getPropertyValue('--accent').trim(), null) || rgb(root.getPropertyValue('--text').trim(), [.3, .3, .9]);
    if (Math.abs(lum(c1) - lum(c0)) < .08) c1 = mix(c1, dark ? [1, 1, 1] : [0, 0, 0], .35);   // an accent the same as the background: lift it off
    col = { c0: c0, c1: c1, c2: dark ? mix(c1, [1, 1, 1], .55) : mix(c1, [1, 1, 1], .7), dark: dark ? 1 : 0 };
  }
  function findHost() { return C.place === 'page' ? null : document.querySelector('.hero') || document.querySelector('main section, section') || document.body; }
  function attach() {
    host = findHost();
    var s = cv.style;
    if (!host) {   // over the whole page: a light pass on top that never takes a click
      s.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483000;mix-blend-mode:' + (col.dark ? 'screen' : 'multiply');
      document.documentElement.appendChild(cv);
    } else {       // behind the hero's words, over its own background
      var hs = getComputedStyle(host);
      if (hs.position === 'static') host.style.position = 'relative';
      host.style.isolation = 'isolate';
      // a see-through layer floats over the opening's pictures and under its words (the words sit higher: engine.js FX_CSS);
      // an opaque one stays behind, except on a full-bleed picture, where it tints the picture instead of hiding under it
      var cover = host.querySelector(':scope>.hero-bg');
      s.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;z-index:' + (C.alpha ? 1 : cover ? 0 : -1) + (!C.alpha && cover ? ';mix-blend-mode:soft-light;opacity:.85' : '');
      if (!C.alpha && cover) cover.after(cv); else host.insertBefore(cv, host.firstChild);
    }
    readColours();
    if (!host) cv.style.mixBlendMode = col.dark ? 'screen' : 'multiply';
  }
  attach();
  if (!gl) {   // no WebGL here: a still wash of the same colours, so the page still has the mood
    if (host) host.style.backgroundImage = 'radial-gradient(60% 80% at 75% 30%, rgb(' + col.c1.map(function (x) { return Math.round(x * 255); }).join(' ') + ' / .35), transparent 70%)';
    cv.remove(); return;
  }
  function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  function prog(vs, fs) { var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'aP'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); var u = {}; p.u = function (n) { return n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n)); }; return p; }
  var main, sim, quad = gl.createBuffer(), pts = null, nPts = 0, fbo = [], simW = 0, simH = 0;
  try {
    var QUAD = 'attribute vec2 aP; void main() { gl_Position = vec4(aP, 0., 1.); }';   // one triangle that covers the canvas
    main = prog(C.points ? C.vs : QUAD, C.fs);
    if (C.simFs) sim = prog(QUAD, C.simFs);
  } catch (e) { console.warn('[reskin] live effect could not start:', e.message); cv.remove(); return; }
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  if (C.points) {
    var gx = 150, gy = 90, a = new Float32Array(gx * gy * 2), k = 0;
    for (var j = 0; j < gy; j++) for (var i = 0; i < gx; i++) { a[k++] = (i + .5 + (Math.random() - .5) * .9) / gx; a[k++] = (j + .5 + (Math.random() - .5) * .9) / gy; }
    pts = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pts); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); nPts = gx * gy;
  }
  function target(w, h) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR); });
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); });
    var f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t: t, f: f };
  }
  // the pointer, in the canvas's own pixels; when nobody is pointing, a slow ghost keeps the effect alive
  var TXT = [0, 0, 0, 0];
  // the box around the hero's words, headline to buttons (a range measures the words themselves, not their full-width blocks)
  function measureText() {
    TXT = [0, 0, 0, 0]; if (!host) return;
    var hb = host.getBoundingClientRect(), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    host.querySelectorAll('h1,h2,p,.eyebrow,.btn,.btns a,dl').forEach(function (el) {
      var q; if (/^(A|BUTTON)$/.test(el.tagName) || el.classList.contains('btn')) q = el.getBoundingClientRect(); else { var rg = document.createRange(); rg.selectNodeContents(el); q = rg.getBoundingClientRect(); }
      if (!q.width || !q.height || q.bottom < hb.top || q.top > hb.bottom) return;
      x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom);
    });
    if (x1 > x0) TXT = [(x0 - hb.left) * scale, H - (y1 - hb.top) * scale, (x1 - hb.left) * scale, H - (y0 - hb.top) * scale];
  }
  var px = -1, py = -1, lastMove = -1e9, P = [0, 0], V = [0, 0], L = [0, 0], scale = 1, W = 0, H = 0, t0 = performance.now(), frame = 0;
  addEventListener('pointermove', function (e) { px = e.clientX; py = e.clientY; lastMove = performance.now(); }, { passive: true });
  function size() {
    var r = host ? host.getBoundingClientRect() : { width: innerWidth, height: innerHeight };
    scale = Math.min(devicePixelRatio || 1, 1.5) * (C.res || 1);
    var w = Math.max(2, Math.round(Math.min(r.width, 2400) * scale)), h = Math.max(2, Math.round(Math.min(r.height, 1600) * scale));
    if (w !== W || h !== H) {
      W = cv.width = w; H = cv.height = h;
      if (sim) { simW = Math.max(2, Math.round(w * C.sim / (C.res || 1))); simH = Math.max(2, Math.round(h * C.sim / (C.res || 1))); fbo = [target(simW, simH), target(simW, simH)]; }
    }
    return r;
  }
  function uni(p, t, r) {
    gl.useProgram(p);
    gl.uniform2f(p.u('uRes'), W, H); gl.uniform1f(p.u('uTime'), t); gl.uniform1f(p.u('uAmt'), C.amt);
    gl.uniform2f(p.u('uPtr'), P[0], P[1]); gl.uniform2f(p.u('uVel'), V[0], V[1]); gl.uniform2f(p.u('uLast'), L[0], L[1]);
    gl.uniform1f(p.u('uScroll'), host ? Math.max(0, -r.top) / Math.max(innerHeight, 1) : scrollY / Math.max(innerHeight, 1));
    gl.uniform3fv(p.u('uC0'), col.c0); gl.uniform3fv(p.u('uC1'), col.c1); gl.uniform3fv(p.u('uC2'), col.c2); gl.uniform1f(p.u('uDark'), col.dark);
    gl.uniform4f(p.u('uTxt'), TXT[0], TXT[1], TXT[2], TXT[3]); gl.uniform1f(p.u('uDpr'), scale); gl.uniform1f(p.u('uLayer'), host ? 0 : 1); gl.uniform2f(p.u('uSim'), simW, simH);
  }
  function draw() {
    if (stop) return;
    if (!calm) requestAnimationFrame(draw);
    frame++;
    if (frame % 30 === 1) { if (!cv.isConnected || (C.place !== 'page' && findHost() !== host)) attach(); else readColours(); }
    var r = size(); if (document.hidden || r.bottom < 0 || r.top > innerHeight) return;
    if (frame % 30 === 1 || frame < 4) measureText();
    var t = (performance.now() - t0) / 1000, idle = performance.now() - lastMove > 2500 || px < 0;
    var tx = idle ? r.width * (.5 + .34 * Math.sin(t * .31)) : px - (r.left || 0), ty = idle ? r.height * (.5 + .3 * Math.sin(t * .47 + 1)) : py - (r.top || 0);
    tx *= scale; ty = H - ty * scale;
    L = [P[0], P[1]];
    var nx = P[0] + (tx - P[0]) * (idle ? .05 : .18), ny = P[1] + (ty - P[1]) * (idle ? .05 : .18);
    if (frame < 3) { nx = tx; ny = ty; L = [tx, ty]; }
    V = [(nx - P[0]) / scale * 60, (ny - P[1]) / scale * 60]; P = [nx, ny];
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (sim) {   // move the ink on one step: read last frame's, write the other
      gl.disable(gl.BLEND); gl.viewport(0, 0, simW, simH); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[1].f);
      uni(sim, t, r); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbo[0].t); gl.uniform1i(sim.u('uPrev'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3); fbo.reverse(); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (C.alpha || !host) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }   // the canvas keeps premultiplied colour, as the page expects else gl.disable(gl.BLEND);
    uni(main, t, r);
    if (sim) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbo[0].t); gl.uniform1i(main.u('uInk'), 0); }
    if (C.points) { gl.bindBuffer(gl.ARRAY_BUFFER, pts); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.POINTS, 0, nPts); }
    else gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); stop = true; cv.remove(); });
  window.__rkFxStop = function () { stop = true; cv.remove(); window.__rkFxStop = null; };
  draw();
}

// the <script> a page needs to wear its effect: the layer's own shaders and the runtime, nothing fetched
function fxTag(fx) {
  const D = fx && FX[fx.kind]; if (!D) return '';
  const C = { kind: fx.kind, place: fx.place === 'page' ? 'page' : 'hero', amt: Math.max(.1, Math.min(1, fx.amt ?? D.amt)), res: D.res, alpha: !!D.alpha, points: !!D.points, sim: D.sim || 0, vs: D.vs || null, fs: D.fs, simFs: D.simFs || null };
  return `<script>(${__rkFx})(${jsonForScript(C)});<\/script>`;
}

/* ---- reading a design's WebGL: what it runs, never what it says ---- */
// Goes first in the design's <head>, before its own scripts. Counts shaders, draws and passes, and sorts each shader
// into kinds of effect by the words it uses. The shader text itself is dropped on the spot.
// kinds of effect, by the words their shaders use (shared by the watcher and the reader below)
const GL_TAGS = [
  ['noise', '\\b(fbm|snoise|noise\\w*|perlin|simplex|turbulence)\\s*\\('], ['curl', '\\bcurl\\w*\\s*\\('],
  ['fluid', '\\b(advect\\w*|divergence|vorticity|splat\\w*)\\b'],
  ['raymarch', '\\b(raymarch\\w*|sdf\\w*|sd(Sphere|Box|Torus|Capsule))\\s*\\(|\\bmap\\s*\\(\\s*vec3\\b|\\bsmin\\s*\\('],
  ['glass', '\\b(transmission|refract\\s*\\(|thickness)\\b'], ['lighting', '\\b(fresnel|envMap|matcap|roughness|metalness|irradiance|reflect\\s*\\()'],
  ['particles', 'gl_PointSize'], ['post', '\\b(bloom|tDiffuse|luminosity|chromatic\\w*|vignette|smaa|fxaa)\\b'],
  ['depth', '\\b(tDepth|depthMap|uDepth|depthTexture)\\b'], ['pointer', '\\bu_?(mouse|pointer|cursor)\\w*\\b'], ['scroll', '\\bu_?scroll\\w*\\b']
];
function __rkGlWatch(TAG_SRC) {
  if (window.__rkGL) return;
  var S = { types: {}, shaders: 0, tags: {}, draws: 0, points: 0, tris: 0, inst: 0, fbos: 0, big: 0 }, seenFb = typeof WeakSet === 'function' ? new WeakSet() : null, gls = [];
  var TAGS = TAG_SRC.map(function (x) { return [x[0], new RegExp(x[1], 'i')]; });
  function wrap(P) {
    if (!P || P.__rk) return; P.__rk = true;
    var ss = P.shaderSource, da = P.drawArrays, de = P.drawElements, bf = P.bindFramebuffer;
    P.shaderSource = function (s, src) { S.shaders++; var t = String(src || ''); TAGS.forEach(function (x) { if (x[1].test(t)) S.tags[x[0]] = (S.tags[x[0]] || 0) + 1; }); return ss.apply(this, arguments); };
    P.drawArrays = function (mode, first, n) { S.draws++; if (mode === 0) S.points += n; else S.tris += n / 3; return da.apply(this, arguments); };
    P.drawElements = function (mode, n) { S.draws++; S.tris += n / 3; if (n > 30000) S.big++; return de.apply(this, arguments); };
    P.bindFramebuffer = function (t, fb) { if (fb && seenFb && !seenFb.has(fb)) { seenFb.add(fb); S.fbos++; } return bf.apply(this, arguments); };
    ['drawArraysInstanced', 'drawElementsInstanced'].forEach(function (k) { var f = P[k]; if (f) P[k] = function () { S.inst++; S.draws++; return f.apply(this, arguments); }; });
  }
  try { wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype); wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype); } catch (e) {}
  var gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type) {
    var c = gc.apply(this, arguments);
    if (c && /webgl/i.test(type)) { S.types[type] = 1; if (gls.indexOf(this) < 0) gls.push(this); }
    return c;
  };
  window.__rkGL = function () {
    if (!gls.length && !S.shaders) return null;
    // the biggest WebGL canvas: is it the page's backdrop (fixed, covering the screen) or a picture in one place?
    var best = null, area = 0;
    gls.forEach(function (c) { var r = c.getBoundingClientRect(), a = r.width * r.height; if (a > area) { area = a; best = c; } });
    var cs = best && getComputedStyle(best), rect = best && best.getBoundingClientRect();
    return { webgl: Object.keys(S.types), shaders: S.shaders, tags: S.tags, draws: S.draws, points: S.points, tris: Math.round(S.tris), instanced: S.inst, passes: S.fbos, bigMeshes: S.big,
      canvas: best ? { cover: +Math.min(1, area / Math.max(1, innerWidth * innerHeight)).toFixed(2), fixed: cs.position === 'fixed' || cs.position === 'sticky', top: Math.round(rect.top), blend: cs.mixBlendMode !== 'normal' ? cs.mixBlendMode : null } : null,
      engine: window.__THREE__ ? 'three.js r' + window.__THREE__ : window.PIXI ? 'PixiJS' : window.BABYLON ? 'Babylon.js' : window.OGL ? 'OGL' : null };
  };
}

// Reading without running: plenty of designs ship one bundle that won't run inside Reskin's sandbox (a module on a
// server that doesn't share it). Its shaders are still in the text, so read those: only the stretches around each
// shader's main(), so ordinary code ("pressure" of a pen, a "map" of data) isn't mistaken for an effect.
function glFromCode(code) {
  code = String(code || '');
  if (!/getContext\(\s*["'`](webgl2?|experimental-webgl)|WebGLRenderer|WebGL2?RenderingContext/.test(code)) return null;
  const at = [], re = /void\s+main\s*\(/g; let m;
  while ((m = re.exec(code)) && at.length < 600) at.push(m.index);
  let near = '', end = 0;
  at.forEach(i => { const a = Math.max(end, i - 2500), b = i + 1500; if (b > a) { near += code.slice(a, b) + '\n'; end = b; } });
  const tags = {};
  GL_TAGS.forEach(([k, src]) => { const n = (near.match(new RegExp(src, 'gi')) || []).length; if (n) tags[k] = n; });
  const rev = /REVISION\s*=\s*["'](\d{2,3})/.exec(code) || /__THREE__\s*,?\s*["'](\d{2,3})/.exec(code);
  return { webgl: ['webgl'], shaders: at.length, tags, draws: 0, points: tags.particles && /\bnew\s+\w*Points\s*\(|\.POINTS\b/.test(code) ? 2000 : 0, tris: 0,
    instanced: /InstancedMesh|drawArraysInstanced|drawElementsInstanced/.test(code) ? 1 : 0, passes: (code.match(/WebGLRenderTarget\s*\(|createFramebuffer\s*\(/g) || []).length,
    bigMeshes: /GLTFLoader|DRACOLoader|\.glb\b|\.gltf\b/.test(code) ? 1 : 0, canvas: null,
    engine: rev ? 'three.js r' + rev[1] : /\bPIXI\b/.test(code) ? 'PixiJS' : /BABYLON/.test(code) ? 'Babylon.js' : null, read: 'code' };
}

// a design's WebGL fingerprint → the layer of ours that does the same kind of thing, and why
function fxForDesign(T) {
  const g = T && T.motion && T.motion.gl;
  if (!g || !(g.webgl || []).length || !(g.shaders || g.draws)) return null;
  const tg = g.tags || {}, n = k => tg[k] || 0, why = [];
  // each layer scores what it stands for; the design's strongest kind wins (no clear signal: a calm moving backdrop)
  const score = {
    trail: n('fluid') * 3 + (g.passes >= 3 ? n('curl') : 0),
    field: n('particles') * 2 + (g.points > 1500 && !g.read ? 10 : 0),   // read from code, the point count is only a guess
    orbs: n('raymarch') * 3 + n('glass') * 2 + n('lighting') + (g.bigMeshes ? 4 : 0) + (g.instanced ? 2 : 0),
    liquid: n('noise') + n('curl') * .5,
  };
  const kind = Object.keys(score).reduce((a, b) => score[b] > score[a] ? b : a, 'liquid');
  if (kind === 'trail') why.push('its shaders move a fluid (advection, curl)');
  if (kind === 'field') why.push(g.points > 1500 && !g.read ? `it draws ${g.points.toLocaleString()} points at once` : 'it draws particles');
  if (kind === 'orbs') {
    if (n('raymarch')) why.push('it ray-marches shapes in a shader');
    if (n('glass')) why.push('it renders glass (transmission, refraction)');
    if (n('lighting')) why.push('its materials are lit with reflections and fresnel');
    if (g.bigMeshes) why.push('it draws 3D models');
    if (g.instanced && !g.bigMeshes) why.push('it draws many copies of 3D objects');
  }
  if (kind === 'liquid') why.push(n('noise') ? 'its shaders flow on noise' : 'it paints a moving backdrop in WebGL');
  if (n('post')) why.push(`it post-processes each frame${g.passes ? ` (${g.passes} render passes)` : ''}`);
  if (n('pointer')) why.push('its shaders follow the pointer');
  if (g.engine) why.push('built with ' + g.engine);
  if (g.read === 'code') why.push(`read from its code: ${g.shaders} shaders`);
  // a layer drawn over everything (blended onto the page) stays over everything; anything else sits behind the hero
  const place = g.canvas && g.canvas.blend && g.canvas.cover > .8 ? 'page' : 'hero';
  return { kind, place, amt: FX[kind].amt, from: T.name || 'the design', why };
}

/* ---- in the app ---- */
const fxSig = s => s && s.fx ? s.fx.kind + '|' + s.fx.place + '|' + s.fx.amt : '';
// renderSite (engine.js) adds the layer at motion level 4 (Immersive), in place of the glass cluster, and marks <html data-fx>
if (typeof withProbe === 'function') {
  // reading a design: watch its WebGL from the first script on
  const wp = withProbe;
  withProbe = function (html, id) { return injectHeadStart(wp.apply(this, arguments), `<script>(${__rkGlWatch})(${jsonForScript(GL_TAGS)});<\/script>`); };
}
if (typeof targetStyle === 'function') {
  // styles made from a design that runs WebGL wear the matching layer
  const ts = targetStyle;
  targetStyle = function (T) { const st = ts.apply(this, arguments), fx = fxForDesign(T); if (fx && st && !st.fx) st.fx = fx; return st; };
}

if (typeof loadTarget === 'function') {
  const lt = loadTarget;
  loadTarget = async function (t = state.tgt) {
    await lt.apply(this, arguments);
    const T = t && t.tokens; if (!T || !T.motion || (T.motion.gl && T.motion.gl.shaders) || !t.link) return;
    try {
      const gl = await glFromPage(t.text || '', t.link);
      if (gl) { T.motion.gl = gl; if (state.tgt === t && typeof renderTargetCard === 'function') renderTargetCard(); }
    } catch (e) { console.warn('[reskin] could not read the design’s scripts:', e.message); }
  };
}
// the page's own scripts (its bundles first, never analytics), read as text through the link proxy
async function glFromPage(html, link) {
  const inline = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');
  const srcs = [...html.matchAll(/<script\b([^>]*?)\bsrc=["']([^"']+)["']/gi)].map(m => ({ mod: /type=["']module/i.test(m[1]), u: (() => { try { return new URL(m[2], link); } catch { return null; } })() }))
    .filter(x => x.u && /^https:$/.test(x.u.protocol) && !/googletagmanager|google-analytics|gtag|hotjar|clarity|facebook|segment|intercom|cookie|consent|recaptcha|stripe/i.test(x.u.href))
    .sort((a, b) => (b.mod - a.mod) || ((b.u.host === new URL(link).host) - (a.u.host === new URL(link).host))).slice(0, 4);
  let code = inline;
  for (const x of srcs) { try { code += '\n' + await siteText(x.u.href); } catch {} }
  return glFromCode(code);
}

// the sheet: every layer live on a slice of your page, the one the imported design suggests first
function openFx() {
  if (!B.project) return toast('Open your page in Studio first');
  const p = B.project, T = state.tgt && state.tgt.tokens, sug = fxForDesign(T), cur = p.style.fx || null;
  let g = $('fxSheet');
  if (!g) { g = document.createElement('div'); g.id = 'fxSheet'; g.className = 'gear'; document.body.appendChild(g); g.addEventListener('click', e => { if (e.target === g || e.target.closest('[data-x]')) close(); }); }
  function close() { g.hidden = true; g.innerHTML = ''; }   // the previews stop with their frames
  const place = (cur && cur.place) || (sug && sug.place) || 'hero';
  const m = viewModel(), title = (m.hero && m.hero.title) || m.brand || 'Your page';
  const demo = (kind, pl) => {
    const st = { ...p.style, fx: { kind, place: pl, amt: FX[kind].amt } };
    const css = `${siteCss(st)}\nhtml,body{margin:0;height:100%;overflow:hidden}.hero{height:100%;display:flex;align-items:center;background:var(--hero-bg);color:var(--hero-text)}.hero h1{font-family:var(--fd);font-size:72px;line-height:1.05;padding:0 80px;max-width:11em;margin:0}`;
    return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><section class="hero"><h1>${esc(title)}</h1></section>${fxTag(st.fx)}</body></html>`;
  };
  g.hidden = false;
  g.innerHTML = `<div class="gear-box fx-box"><div class="gear-h"><h3>${PRO_TAG} Live effects</h3><button class="icon" data-x title="Close" aria-label="Close">${ic('x')}</button></div>
    <div class="gear-body">
      ${sug ? `<div class="fx-sug"><b>${ic('sparkles')} From “${esc(sug.from)}”: ${esc(FX[sug.kind].label)}</b><span>Reskin watched its WebGL while it loaded: ${esc(sug.why.join('; '))}. This is Reskin’s own layer of the same kind, in your colours. None of its code or files come with it.</span></div>`
        : T ? `<p class="found">“${esc(T.name)}” doesn’t draw with WebGL, so there’s nothing to match. Pick any layer below.</p>` : `<p class="found">Import a design that runs WebGL and Reskin suggests the closest layer. Or pick one:</p>`}
      <div class="seg fx-place" role="group" aria-label="Where it goes">${[['hero', 'Behind the hero'], ['page', 'Over the whole page']].map(([k, l]) => `<button type="button" data-pl="${k}" class="${place === k ? 'on' : ''}" aria-pressed="${place === k}">${l}</button>`).join('')}</div>
      <div class="fx-grid">${FX_IDS.map(k => `<div class="fx-card${cur && cur.kind === k ? ' on' : ''}${sug && sug.kind === k ? ' sug' : ''}" data-k="${k}"><div class="fx-th"></div><b>${esc(FX[k].label)}${sug && sug.kind === k ? ' <small>suggested</small>' : ''}</b><span>${esc(FX[k].blurb)}</span>
        <button class="${cur && cur.kind === k ? 'ghost' : 'primary'}" type="button" data-use="${k}">${cur && cur.kind === k ? 'On your page' : 'Put on my page'}</button></div>`).join('')}</div>
      ${cur ? `<button class="ghost" type="button" id="fxOff">Take the effect off</button>` : ''}
      <p class="found fx-note">A live effect is part of Immersive motion (level 4): it takes the place of the glass in your page’s opening, and plays in Browse. Each layer is a few kilobytes of Reskin’s own WebGL, saved inside your downloaded page. It pauses when it’s off-screen, stays still for people who ask for less motion, and shows a plain wash where WebGL isn’t available.</p>
    </div></div>`;
  let pl = place;
  const paint = () => g.querySelectorAll('.fx-card').forEach(c => {
    const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('tabindex', '-1'); f.title = FX[c.dataset.k].label + ' preview';
    f.srcdoc = demo(c.dataset.k, pl);
    const th = c.querySelector('.fx-th'); th.replaceChildren(f);   // drawn at desktop size, shown small, like the style thumbnails
    const fit = () => { if (th.clientWidth) f.style.transform = `scale(${th.clientWidth / 1280})`; }; fit(); new ResizeObserver(fit).observe(th);
  });
  paint();
  g.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => { pl = b.dataset.pl; g.querySelectorAll('[data-pl]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); paint(); });
  g.querySelectorAll('[data-use]').forEach(b => b.onclick = () => {
    const k = b.dataset.use;
    setFx({ kind: k, place: pl, amt: FX[k].amt, ...(sug && sug.kind === k ? { from: sug.from } : {}) });
    close();
    // a live effect is level 4 motion (Immersive, Pro): it shows in Browse once the page is at level 4
    if (!proOpen()) proOffer(null, 4);
    else if (motionFor(B.project) < 4) { B.project.motion = 4; saveProject(); S.live = null; renderFilm(); renderStudioPreview(); toast(`${FX[k].label} is on: motion is now Immersive (4). It plays in Browse.`, 5000); }
    else toast(`${FX[k].label} is on. It plays in Browse.`, 4000);
  });
  if ($('fxOff')) $('fxOff').onclick = () => { setFx(null); close(); toast('The live effect is off'); };
}
function setFx(fx) {
  const p = B.project; if (!p) return;
  const st = { ...p.style }; if (fx) st.fx = fx; else delete st.fx;
  p.style = st; saveProject();
  S.live = null; S.html = null; renderStudioPreview();   // the stage opens again, so the layer starts fresh
}
// the Styles panel gets the button, and so does "How it moves" when the design draws with WebGL
if (typeof renderFilm === 'function') {
  const rf = renderFilm;
  renderFilm = function () {
    rf.apply(this, arguments);
    const at = $('filmImport'); if (!at || $('filmFx')) return;
    const b = document.createElement('button'); b.className = 'ghost'; b.id = 'filmFx'; b.type = 'button';
    b.title = 'A WebGL layer for your page: liquid, glass, ink or particles';
    b.innerHTML = `${ic('sparkles')} Live effect · Pro`; b.onclick = openFx;
    at.before(b);
  };
}
if (typeof showMotion === 'function') {
  const sm = showMotion;
  showMotion = function () {
    sm.apply(this, arguments);
    const T = state.tgt && state.tgt.tokens, fx = fxForDesign(T), body = document.querySelector('#motionSheet .mo-body');
    if (!fx || !body || body.querySelector('.fx-from')) return;
    const d = document.createElement('div'); d.className = 'fx-sug fx-from';
    d.innerHTML = `<b>${ic('sparkles')} Its WebGL, as a style element</b><span>${esc(fx.why.join('; '))}. Reskin’s closest layer is <b>${esc(FX[fx.kind].label)}</b>.</span>`;
    const b = document.createElement('button'); b.className = 'primary'; b.type = 'button'; b.textContent = 'Try it on my page';
    b.onclick = () => { $('motionSheet').hidden = true; openFx(); };
    d.appendChild(b); body.prepend(d);
  };
}
{
  const st = document.createElement('style'); st.id = 'fxCss';
  st.textContent = `.fx-sug{display:flex;flex-direction:column;gap:6px;background:var(--panel);border:1px solid var(--accent);border-radius:12px;padding:12px 14px;margin:0 0 14px}
.fx-sug b{font-size:14.5px}.fx-sug span{font-size:12.5px;color:var(--muted)}.fx-sug button{align-self:flex-start;margin-top:4px}
.fx-place{margin:0 0 12px}
.fx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.fx-card{display:flex;flex-direction:column;gap:6px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px}
.fx-card.on{outline:2px solid var(--accent)}.fx-card.sug{border-color:var(--accent)}
.fx-card b{font-size:14px}.fx-card b small{font-weight:500;color:var(--accent);margin-left:4px}.fx-card span{font-size:12.5px;color:var(--muted);flex:1}
.fx-card button{align-self:flex-start}
.fx-th{aspect-ratio:16/10;border-radius:8px;overflow:hidden;background:var(--chip)}
.fx-th{position:relative}.fx-th iframe{position:absolute;left:0;top:0;width:1280px;height:800px;border:0;display:block;transform-origin:0 0}
.fx-note{margin-top:14px}`;
  document.head.appendChild(st);
}
