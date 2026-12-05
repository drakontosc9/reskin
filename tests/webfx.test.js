// Live effects: a design's WebGL fingerprint picks one of Reskin's own layers. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'webfx.js'), 'utf8').replace(/\r\n/g, '\n');
const ctx = vm.createContext({ jsonForScript: x => JSON.stringify(x).replace(/</g, '\\u003c') });
vm.runInContext(src.slice(0, src.indexOf('/* ---- in the app ---- */')) + ';globalThis.x = { FX, FX_IDS, fxTag, fxForDesign, __rkGlWatch, glFromCode, GL_TAGS };', ctx);
const { FX, FX_IDS, fxTag, fxForDesign, __rkGlWatch, glFromCode, GL_TAGS } = ctx.x;
const design = gl => ({ name: 'Studio X', motion: { items: [], libs: [], gl: { webgl: ['webgl2'], shaders: 40, draws: 300, points: 0, passes: 0, tags: {}, canvas: { cover: 1, fixed: true, blend: null }, ...gl } } });

test('no WebGL, no effect', () => {
  assert.equal(fxForDesign(null), null);
  assert.equal(fxForDesign({ motion: { items: [] } }), null);
  assert.equal(fxForDesign(design({ webgl: [] })), null);
});

test('each kind of WebGL picks the layer that does the same kind of thing', () => {
  assert.equal(fxForDesign(design({ tags: { fluid: 3, curl: 2 }, passes: 6 })).kind, 'trail');
  assert.equal(fxForDesign(design({ tags: { particles: 1 }, points: 20000 })).kind, 'field');
  assert.equal(fxForDesign(design({ tags: { lighting: 20, glass: 4, post: 9 }, passes: 5 })).kind, 'orbs');
  assert.equal(fxForDesign(design({ tags: { raymarch: 1 } })).kind, 'orbs');
  assert.equal(fxForDesign(design({ tags: { noise: 2 } })).kind, 'liquid');
  assert.equal(fxForDesign(design({})).kind, 'liquid', 'unknown shaders: a calm moving backdrop');
});

test('it says why, in words, and where the layer goes', () => {
  const fx = fxForDesign(design({ tags: { lighting: 2, post: 1 }, passes: 4, engine: 'three.js r158' }));
  assert.equal(fx.from, 'Studio X'); assert.equal(fx.place, 'hero');
  assert.ok(fx.why.some(w => /reflections/.test(w)) && fx.why.some(w => /4 render passes/.test(w)) && fx.why.some(w => /three\.js r158/.test(w)));
  assert.equal(fxForDesign(design({ canvas: { cover: 1, fixed: true, blend: 'difference' } })).place, 'page', 'a layer blended over the whole design stays over the page');
});

test('the page gets the layer’s own shaders and runtime, nothing fetched, nothing that can close the script', () => {
  for (const k of FX_IDS) {
    const tag = fxTag({ kind: k, place: 'hero' });
    assert.ok(tag.startsWith('<script>(function __rkFx(') && tag.endsWith('</script>'));
    assert.equal(tag.match(/<\/script>/g).length, 1);
    assert.ok(!/https?:\/\/|fetch\(|import\(/.test(tag), k + ' loads nothing');
    assert.ok(tag.includes('gl_FragColor'));
  }
  assert.equal(fxTag({ kind: 'nope' }), '');
  assert.equal(fxTag(null), '');
});

test('amount and place are kept in range', () => {
  const C = t => JSON.parse(t.slice(t.lastIndexOf(')(') + 2, t.lastIndexOf(');')));
  assert.equal(C(fxTag({ kind: 'orbs', place: 'anywhere', amt: 9 })).amt, 1);
  assert.equal(C(fxTag({ kind: 'orbs', place: 'anywhere', amt: 9 })).place, 'hero');
  assert.equal(C(fxTag({ kind: 'trail', place: 'page' })).place, 'page');
});

test('the watcher keeps kinds of shader, never their text', () => {
  const protoGL = { shaderSource() {}, drawArrays() {}, drawElements() {}, bindFramebuffer() {} };
  function Canvas() {} Canvas.prototype.getContext = () => Object.create(protoGL);
  Canvas.prototype.getBoundingClientRect = () => ({ width: 800, height: 600, top: 0 });
  const w = { WebGLRenderingContext: { prototype: protoGL }, HTMLCanvasElement: Canvas, WeakSet, innerWidth: 800, innerHeight: 600, getComputedStyle: () => ({ position: 'fixed', mixBlendMode: 'normal' }) };
  w.window = w;
  vm.runInContext(`(${__rkGlWatch})(${JSON.stringify(GL_TAGS)})`, vm.createContext(w));
  const cv = new Canvas(), gl = cv.getContext('webgl');
  gl.shaderSource({}, 'uniform vec2 uMouse; float fbm(vec2 p){return 0.;} void main(){ gl_FragColor = vec4(fbm(uMouse)); } // SECRET');
  gl.shaderSource({}, 'void main(){ gl_PointSize = 2.; }');
  gl.drawArrays(0, 0, 5000); gl.drawArrays(4, 0, 6); gl.bindFramebuffer(0, {}); gl.bindFramebuffer(0, null);
  const g = w.__rkGL();
  assert.deepEqual(g.webgl, ['webgl']); assert.equal(g.shaders, 2); assert.equal(g.points, 5000); assert.equal(g.passes, 1);
  assert.deepEqual(Object.keys(g.tags).sort(), ['noise', 'particles', 'pointer']);
  assert.equal(g.canvas.cover, 1); assert.equal(g.canvas.fixed, true);
  assert.ok(!JSON.stringify(g).includes('SECRET'));
});

test('a bundle that won’t run here is read as text: its shaders, not the rest of its code', () => {
  assert.equal(glFromCode('const pressure = e.pressure; map(vec3(1.)); fbm(x)'), null, 'no WebGL in it: nothing');
  const shader = (body) => `const s = "precision highp float; uniform samplerCube envMap; ${body} void main(){ gl_FragColor = vec4(1.); }";`;
  const bundle = 'var REVISION = "158"; new WebGLRenderer(); new WebGLRenderTarget(); new WebGLRenderTarget();' +
    shader('float fresnel(vec3 n){return 1.;} uniform float transmission;') + shader('vec3 c = reflect(v, n); float roughness = .5;') + 'x'.repeat(6000) + 'onpointermove = e => e.pressure; const map = new Map();';
  const g = glFromCode(bundle);
  assert.equal(g.shaders, 2); assert.equal(g.engine, 'three.js r158'); assert.equal(g.passes, 2);
  assert.ok(g.tags.lighting >= 3 && g.tags.glass >= 1); assert.equal(g.tags.fluid, undefined, 'a pen’s pressure, far from any shader, is not a fluid');
  const fx = fxForDesign({ name: 'Glassy', motion: { gl: g } });
  assert.equal(fx.kind, 'orbs'); assert.ok(fx.why.some(w => /read from its code: 2 shaders/.test(w)));
});

test('the strongest kind wins when a design does several things', () => {
  assert.equal(fxForDesign(design({ tags: { lighting: 80, glass: 70, curl: 17, noise: 12, particles: 3 }, passes: 10 })).kind, 'orbs');
  assert.equal(fxForDesign(design({ tags: { fluid: 12, lighting: 2 }, passes: 8 })).kind, 'trail');
});

test('read from code, a scene of 3D models with a few particles is still a 3D scene', () => {
  assert.equal(fxForDesign(design({ read: 'code', tags: { particles: 1 }, points: 2000, bigMeshes: 1, instanced: 1, passes: 8 })).kind, 'orbs');
});
