// What a button does: safe addresses, and links between pages. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'wire.js'), 'utf8').split(/\r?\n/);
const line = name => src.find(x => x.startsWith(`const ${name} = `));
const ctx = vm.createContext({});
vm.runInContext([line('cleanHref'), line('wireOut'), 'globalThis.x = { cleanHref, wireOut };'].join('\n'), ctx);
const { cleanHref, wireOut } = ctx.x, plain = v => JSON.parse(JSON.stringify(v));

test('a typed address can never run code', () => {
  for (const v of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x']) assert.match(cleanHref(v), /^https:\/\//);
});

test('addresses are completed, and an empty one is nothing', () => {
  assert.equal(cleanHref('example.com/a'), 'https://example.com/a');
  assert.equal(cleanHref('me@example.com'), 'mailto:me@example.com');
  for (const v of ['https://x.com', 'mailto:a@b.c', 'tel:+123', '#top', '/about']) assert.equal(cleanHref(v), v);
  for (const v of ['', '  ', 'https://', null]) assert.equal(cleanHref(v), '');
});

test('page links follow the page, also inside a dropdown; a removed page’s link goes', () => {
  const href = id => (id === 'pg1' ? 'login.html' : '');
  assert.equal(wireOut({ type: 'page', page: 'pg1' }, href).href, 'login.html');
  assert.equal(wireOut({ type: 'page', page: 'gone' }, href), null);
  const out = wireOut({ type: 'menu', items: [{ text: 'In', to: { type: 'page', page: 'pg1' } }, { text: 'Old', to: { type: 'page', page: 'gone' } }, { text: 'Top', to: { type: 'top' } }] }, href);
  assert.deepEqual(plain(out.items.map(i => i.text)), ['In', 'Top']);
});
