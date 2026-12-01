// Reskin's landing page: when each step comes and goes, and what the headline shows. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'land.js'), 'utf8').replace(/\r\n/g, '\n');
const i = src.indexOf('function stepWanted'), j = src.indexOf('\n{\n', i); assert.ok(i > 0 && j > i);
const ctx = vm.createContext({});
vm.runInContext(src.slice(i, j) + ';globalThis.x = { stepWanted, tagAt, TAG, LOOKS, nextLook, turnedUp };', ctx);
const { stepWanted, tagAt, TAG, LOOKS, nextLook, turnedUp } = ctx.x;

test('a step comes as it’s reached, goes when you scroll back, and doesn’t flicker in between', () => {
  assert.equal(stepWanted(false, 0.04, 0, 0, 900, false), false, 'nothing has been scrolled');
  assert.equal(stepWanted(false, 0.04, 40, 0, 900, false), true);
  assert.equal(stepWanted(false, null, 100, 700, 900, false), false);
  assert.equal(stepWanted(true, null, 100, 700, 900, false), true, 'already there: it stays a little longer');
  assert.equal(stepWanted(true, null, 100, 850, 900, false), false);
  assert.equal(stepWanted(false, null, 899, 895, 900, true), true, 'everything is there at the end of the page');
});

test('the headline: a new font, then glass, then its words fade in, then back to the start', () => {
  const start = tagAt(0), font = tagAt(TAG.font[1] + 0.8), glass = tagAt(TAG.glass[1] + 0.8), fading = tagAt(TAG.fade[1] + 0.8), end = tagAt(TAG.all - 0.01);
  assert.deepEqual([start.sans, start.glassShown, start.drag], [false, 0, '']);
  assert.deepEqual([font.sans, font.glassShown], [true, 0]);
  assert.deepEqual([glass.sans, glass.glass, glass.glassShown], [true, 1, 1]);
  assert.ok(fading.words[0] > fading.words[1] && fading.words[1] > fading.words[2], 'one after another');
  assert.deepEqual([end.sans, end.glassShown, [...end.words]], [false, 0, [1, 1, 1]].map(x => x), 'the same as the start');
  for (let t = 0; t < TAG.all; t += 0.05) { const s = tagAt(t); assert.ok(s.at >= 0 && s.at <= 1 && s.glass >= 0 && s.glass <= 1 && s.words.every(w => w >= 0 && w <= 1)); }
});

test('every look is seen once before any is seen again, and a part doesn’t change twice in a row', () => {
  const parts = Object.keys(LOOKS), total = parts.reduce((n, p) => n + Object.keys(LOOKS[p]).length, 0);
  const worn = {}; let seen = [], last = '', twice = 0;
  for (let i = 0; i < total * 3; i++) {
    const [p, l] = nextLook(parts, seen, worn, last), key = p + ':' + l;
    assert.notEqual(worn[p], l, 'it always changes');
    if (i < total) assert.ok(!seen.includes(key), `${key} came back after ${i}`);
    if (p === last) twice++;
    worn[p] = l; last = p; seen = seen.filter(k => k !== key).concat(key);
  }
  assert.equal(new Set(seen).size, total);
  assert.ok(twice <= 2, `${twice} in a row`);   // only when that part's looks are the last unseen ones
  assert.equal(nextLook([], seen, worn, last), null, 'nothing in view is free to change');
  assert.equal(nextLook(['lead'], [], { lead: 'serif' }, 'lead')[0], 'lead', 'the only one in view can change again');
});

test('each look has its styles', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'land.css'), 'utf8');
  for (const p of Object.keys(LOOKS)) for (const l of Object.keys(LOOKS[p])) assert.ok(css.includes(`[data-look=${l}]`), `${p}: ${l}`);
});

test('turning back up counts once, until the page has gone down again', () => {
  const s = { ready: true, y: 900 }, at = ys => ys.map(y => turnedUp(s, y, 900)).filter(Boolean).length;
  assert.equal(at([880, 900, 850, 890]), 0, 'a small wobble');
  assert.equal(at([800, 700, 600, 400, 100, 0]), 1, 'all the way up is one turn');
  assert.equal(at([50, 20, 60]), 0);
  assert.equal(at([300, 500, 200]), 1);
});
