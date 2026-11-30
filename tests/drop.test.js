// Adding a component next to things on your page. Run: node --test
// (Where it's drawn is checked in a browser; this checks the two decisions: which edge, and which place in the list.)
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'studio.js'), 'utf8').replace(/\r\n/g, '\n');
const part = (from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return src.slice(i, j); };
const ctx = vm.createContext({});
vm.runInContext(part('function edgeOf(', 'var SIDE') + part('function nextTo(', 'const posMode') + ';globalThis.x = { edgeOf, nextTo };', ctx);
const { edgeOf, nextTo } = ctx.x;

test('the edges of a button add next to it and its middle still replaces it', () => {
  const r = { left: 100, right: 200, top: 0, bottom: 40 };
  assert.equal(edgeOf(110, 20, r, true, 0.44), 'left');
  assert.equal(edgeOf(150, 20, r, true, 0.44), null);
  assert.equal(edgeOf(195, 20, r, true, 0.44), 'right');
  assert.equal(edgeOf(150, 4, r, false, 0.44), 'top');
  assert.equal(edgeOf(80, 20, r, true, 0.44), 'left', 'just outside it counts too');
});

test('something with nothing to replace is all edge, however big it is', () => {
  const r = { left: 0, right: 1200, top: 0, bottom: 900 };
  for (const x of [1, 300, 599]) assert.equal(edgeOf(x, 9, r, true, 0), 'left');
  for (const y of [451, 600, 899]) assert.equal(edgeOf(9, y, r, false, 0), 'bottom');
});

// how the page draws one target's components, the same way __rkStudio does
function draw(list, own) {
  const out = own ? { before: [], after: [] } : ['EL'];
  for (const e of list) {
    if (own) { out[e.mode === 'before' ? 'before' : 'after'].push(e.id); continue; }
    if (e.mode === 'after') out.splice(out.indexOf('EL') + 1, 0, e.id);
    else if (e.mode === 'replace') { out.splice(out.indexOf('EL'), 0, e.id); out.in = e.id; }
    else out.splice(out.indexOf(out.in || 'EL'), 0, e.id);
  }
  return own ? [...out.before, 'EL', ...out.after] : [...out];
}
test('it lands right before or right after the one you pointed at, wherever that one is', () => {
  for (const own of [true, false])
    for (const modes of [['after', 'after', 'after'], ['before', 'before', 'before'], ['replace'], ['before', 'replace', 'after'], ['replace', 'after', 'before']])
      modes.forEach((m, i) => ['before', 'after'].forEach(pos => {
        const list = modes.map((mode, n) => ({ id: 'abc'[n], mode })), n = nextTo(list, list[i].id, pos, own);
        list.splice(n.at, 0, { id: 'NEW', mode: n.mode });
        const seen = draw(list, own).filter(x => x !== 'EL' || !modes.includes('replace'));   // a replaced element isn't shown
        assert.equal(seen[seen.indexOf('NEW') + (pos === 'before' ? 1 : -1)], 'abc'[i], `${modes} ${own} ${pos} ${'abc'[i]}: ${seen}`);
      }));
});

test('next to something in a shared row, it goes next to that row', () => {
  const list = [{ id: 'nav', mode: 'after' }, { id: 'search', mode: 'beside', besideOf: 'nav' }];
  assert.equal(nextTo(list, 'search', 'after', true).a.id, 'nav');
  assert.equal(nextTo(list, 'gone', 'after', true), null);
});

test('a component is measured by what you can see of it', () => {
  const box = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b });
  const el = (parentElement, rect, css = {}) => ({ parentElement, css: { position: 'static', overflowX: 'visible', overflowY: 'visible', display: 'block', transform: 'none', filter: 'none', ...css }, getBoundingClientRect: () => rect });
  const cut = { overflowX: 'hidden', overflowY: 'hidden' }, c = vm.createContext({ getComputedStyle: e => e.css });
  vm.runInContext(part('function seenPart(', '// where the content is') + ';globalThis.seenPart = seenPart;', c);
  const sees = (...els) => { const f = c.seenPart(), out = els.map(f).pop(); return [out.left, out.top, out.right, out.bottom]; };
  const big = box(-400, -400, 500, 500), small = box(0, 0, 100, 40);
  const btn = el(null, small, { ...cut, position: 'relative' });
  assert.deepEqual(sees(btn, el(btn, big, { position: 'absolute' })), [0, 0, 100, 40], 'a ripple inside a button');
  const wrap = el(btn, small);
  assert.deepEqual(sees(btn, wrap, el(wrap, big, { position: 'absolute' })), [0, 0, 100, 40], 'however deep it is');
  const plain = el(null, small, cut);
  assert.deepEqual(sees(plain, el(plain, big)), [0, 0, 100, 40]);
  assert.deepEqual(sees(plain, el(plain, big, { position: 'absolute' })), [-400, -400, 500, 500], 'a menu that opens out of it still counts');
  assert.deepEqual(sees(btn, el(btn, big, { position: 'fixed' })), [-400, -400, 500, 500]);
  const open = el(null, small, { position: 'relative' });
  assert.deepEqual(sees(open, el(open, big, { position: 'absolute' })), [-400, -400, 500, 500]);
  const row = el(null, small, { overflowX: 'clip' });
  assert.deepEqual(sees(row, el(row, big)), [0, -400, 100, 500], 'cut on one side only');
});
