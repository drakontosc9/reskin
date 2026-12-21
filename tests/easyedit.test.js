// Easy editor: which pages download with a script, and the edit replayer that goes into pages. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const el = () => ({ set onclick(v) {}, set onchange(v) {}, set textContent(v) {}, set title(v) {}, set className(v) {}, set id(v) {}, set type(v) {}, set accept(v) {}, set hidden(v) {}, setAttribute() {} });
const ctx = vm.createContext({
  VIEW_BANNERS: {}, NO_SITE_VIEWS: new Set(), VIEWS: {}, MODAL_HOOKS: [], state: {},
  addEventListener() {}, ic: () => '', esc: s => String(s), safeUrl: s => s, injectHeadStart: (h, t) => t + h,
  $: () => ({ before() {}, after() {} }), setView: async () => {}, setInterval() {}, document: { createElement: el, body: { append() {} } },
});
ctx.window = ctx;
vm.runInContext(read('easyedit.js'), ctx);
const T = ctx.__easyEditTest;

test('a page with a real script downloads with the edits as a script; data blocks and templates don’t count', () => {
  assert.equal(T.hasScripts('<p>hi</p><script>go()</script>'), true);
  assert.equal(T.hasScripts('<script src="a.js" defer></script>'), true);
  assert.equal(T.hasScripts('<script type="module">x</script>'), true);
  assert.equal(T.hasScripts('<script type="application/ld+json">{}</script>'), false);
  assert.equal(T.hasScripts('<script type="importmap">{}</script>'), false);
  assert.equal(T.hasScripts('<p>no scripts</p>'), false);
});

test('apply and runtime stand alone, since they are copied into pages as text', () => {
  const apply = new Function('return ' + String(T.apply))(), runtime = new Function('return ' + String(T.runtime))();
  assert.equal(typeof apply, 'function'); assert.equal(typeof runtime, 'function');
  // an edit whose element is gone, or an unknown edit, is skipped without stopping the rest
  const set = [];
  const doc = { querySelector: p => p === 'body>h1:nth-child(1)' ? { style: { setProperty: (k, v) => set.push([k, v]) } } : null, defaultView: null };
  apply(doc, [{ t: 'css', path: 'body>p:nth-child(9)', prop: 'color', value: 'red' }, { t: 'nope' }, { t: 'css', path: 'body>h1:nth-child(1)', prop: 'color', value: '#123456' }], false);
  assert.deepEqual(set, [['color', '#123456']]);
});

test('the second pass after a page’s scripts ran only repeats edits that are safe to repeat', () => {
  const apply = new Function('return ' + String(T.apply))();
  let moved = 0, copied = 0;
  const node = { after() { copied++; }, before() { moved++; }, cloneNode() { return { removeAttribute() {}, querySelectorAll: () => [] }; }, removeAttribute() {}, querySelectorAll: () => [] };
  const ref = Object.assign({}, node), doc = { querySelector: p => p === 'b' ? ref : node, defaultView: null };
  apply(doc, [{ t: 'move', path: 'a', ref: 'b' }, { t: 'copy', path: 'a' }], true);
  assert.equal(moved + copied, 0);
  apply(doc, [{ t: 'move', path: 'a', ref: 'b' }], false);
  assert.equal(moved, 1);
});

test('a later move doesn’t send the second pass to the wrong element, and a new line is replayed though the text is the same', () => {
  const apply = new Function('return ' + String(T.apply))(), hits = [];
  const node = n => ({ isConnected: true, style: { setProperty: () => hits.push(n) }, textContent: 'ab', innerHTML: 'ab', getElementsByTagName: () => [] });
  const a = node('a'), b = node('b'), found = [];
  let at = a;
  const doc = { querySelector: () => at, defaultView: null }, ops = [{ t: 'css', path: 'x', prop: 'color', value: 'red' }];
  apply(doc, ops, false, found); at = b; apply(doc, ops, true, found);
  assert.deepEqual(hits, ['a', 'a']);
  apply(doc, [{ t: 'html', path: 'x', html: 'a<br>b', text: 'ab' }], false);
  assert.equal(b.innerHTML, 'a<br>b');
});

test('a colour change is written into the markup only when the page writes that colour out', () => {
  const swap = from => [{ t: 'swap', from, to: '#000001' }];
  assert.equal(T.unwritten('<style>a{color:#2F5D46}</style>', swap('#2f5d46')), false);
  assert.equal(T.unwritten('<p style="color: rgb(47, 93, 70)">', swap('#2f5d46')), false);
  assert.equal(T.unwritten('<style>a{color:hsl(150,33%,27%)}</style>', swap('#2f5d46')), true);
  assert.equal(T.unwritten('<link rel="stylesheet" href="a.css"><style>a{color:#2f5d46}</style>', swap('#2f5d46')), true);
  assert.equal(T.unwritten('<style>a{color:#fff}b{background: white}</style>', swap('#ffffff')), true);
});
