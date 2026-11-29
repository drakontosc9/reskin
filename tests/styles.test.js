// Editing a saved style: save as new, or overwrite one. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const part = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return s.slice(i, j); };
const ctx = vm.createContext({});
vm.runInContext(part(src('shell.js'), 'function stylesWith(', '// Asks: a new style') + part(src('engine.js'), 'const tweakCss', 'function liveDoc(') +
  part(src('inspect.js'), 'const STYLE_SEL', 'function insStylePart') + ';globalThis.x = { stylesWith, tweakCss, STYLE_SEL };', ctx);
const { stylesWith, tweakCss, STYLE_SEL } = ctx.x, plain = x => JSON.parse(JSON.stringify(x));
const A = { id: 'a', name: 'Calm', label: 'Minimal', r: 1 }, B = { id: 'b', name: 'Loud', label: 'Bold', r: 9, live: true, target: 'X' }, T = { 'a.btn': { color: '#ff0000' } };

test('a new style is added and the one it came from stays as it was', () => {
  const saved = [A, B], out = plain(stylesWith(saved, A, T, { target: null, name: 'Calm copy', id: 'n' }));
  assert.deepEqual(out.map(x => x.name), ['Calm copy', 'Calm', 'Loud']);
  assert.deepEqual(out[0], { ...A, id: 'n', name: 'Calm copy', tweaks: T });
  assert.deepEqual(out[1], A); assert.equal(saved.length, 2);
});

test('overwriting replaces only the chosen style’s look; it keeps its name, id and place', () => {
  const out = plain(stylesWith([A, B], A, T, { target: 'b' }));
  assert.deepEqual(out, [A, { ...A, id: 'b', name: 'Loud', tweaks: T }], 'nothing of the old look is left (it isn’t animated any more)');
  assert.deepEqual(plain(stylesWith([A, B], B, T, { target: 'b' }))[1], { ...B, tweaks: T });
  assert.deepEqual(B.tweaks, undefined, 'the old one is untouched, for Undo');
});

test('changes become rules that win, and can’t close the page’s style block', () => {
  assert.equal(tweakCss({ tweaks: T }), 'a.btn{color:#ff0000!important}');
  assert.equal(tweakCss({}), '');
  assert.ok(!tweakCss({ tweaks: { p: { color: '</style><script>' } } }).includes('<'));
});

test('only plain selectors are taken from the page being inspected', () => {
  for (const ok of ['a.btn', 'h1', 'div.hero-text > h1', 'article.card.big > div > p']) assert.ok(STYLE_SEL.test(ok), ok);
  for (const bad of ['', '*', 'p{}body', 'a</style>', 'a,body', 'p[onclick]', 'a:has(b)', '@import', 'a .b']) assert.ok(!STYLE_SEL.test(bad), bad);
});
