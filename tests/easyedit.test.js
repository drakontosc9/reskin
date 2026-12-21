// Easy editor: held parts sleep while you edit, and colour and font helpers read what the browser reports. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = vm.createContext({
  VIEW_BANNERS: {}, NO_SITE_VIEWS: new Set(), VIEWS: {}, MODAL_HOOKS: [], state: {},
  addEventListener() {}, ic: () => '', esc: s => String(s), safeUrl: s => s, injectHeadStart: (h, t) => t + h,
  $: () => ({ before() {} }),
  document: { createElement: () => ({ set onclick(v) {}, set textContent(v) {}, set title(v) {}, set className(v) {}, set id(v) {} }) },
});
ctx.window = ctx;
vm.runInContext(read('easyedit.js'), ctx);
const T = ctx.__easyEditTest;
const plain = v => JSON.parse(JSON.stringify(v));

test('hold() renames noscript tags to templates, ignoring case, and leaves other markup alone', () => {
  const out = T.hold('<NoScript class="x"><img src="a.png"></NoScript><p>hi</p><noscript>plain</noscript>');
  assert.equal(out, '<template data-ee-noscript class="x"><img src="a.png"></template><p>hi</p><template data-ee-noscript>plain</template>');
  assert.equal(T.hold('<p>no tags here</p>'), '<p>no tags here</p>');
});

test('hold() renames http-equiv on meta tags, but leaves a name-based meta alone', () => {
  assert.equal(T.hold('<meta http-equiv="refresh" content="0;url=x">'), '<meta data-ee-http-equiv="refresh" content="0;url=x">');
  const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">';
  assert.equal(T.hold(csp), csp.replace('http-equiv=', 'data-ee-http-equiv='));
  const desc = '<meta name="description" content="A café">';
  assert.equal(T.hold(desc), desc);
});

test('rgbOf reads opaque rgb and rgba colours, and treats see-through or missing colours as no colour', () => {
  assert.deepEqual(plain(T.rgbOf('rgb(1, 2, 3)')), [1, 2, 3]);
  assert.deepEqual(plain(T.rgbOf('rgba(1,2,3,1)')), [1, 2, 3]);
  assert.deepEqual(plain(T.rgbOf('rgb(1 2 3 / 100%)')), [1, 2, 3]);
  assert.equal(T.rgbOf('rgba(0, 0, 0, 0)'), null);
  assert.equal(T.rgbOf('rgba(1,2,3,0.5)'), null);
  assert.equal(T.rgbOf('transparent'), null);
  assert.equal(T.rgbOf(''), null);
});

test('hexOf and hexToRgb convert between a colour list and a six-digit hex colour', () => {
  assert.equal(T.hexOf([255, 0, 16]), '#ff0010');
  assert.deepEqual(plain(T.hexToRgb('#ff0010')), [255, 0, 16]);
  assert.equal(T.hexToRgb('red'), null);
});

test('firstFamily returns the first font name from a font stack without its quotes', () => {
  assert.equal(T.firstFamily('"Playfair Display", Georgia, serif'), 'Playfair Display');
  assert.equal(T.firstFamily(''), '');
});
