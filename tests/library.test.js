// The Library with no site pasted: saved styles draw on a stand-in page, so the components after them still show. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const part = (src, from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return src.slice(i, j); };
const app = read('app.js');

test('with no site, a tile gets a stand-in page; with one, yours', () => {
  let made = 0, mine = null;
  const ctx = vm.createContext({ viewModel: () => mine, extract: html => { made++; return { html }; } });
  vm.runInContext(part(app, 'const STAND_IN', 'function tile(s)') + 'globalThis.tileModel = tileModel;', ctx);
  assert.match(ctx.tileModel().html, /Your headline goes here/);
  ctx.tileModel(); assert.equal(made, 1, 'read once');
  mine = { brand: 'Acme' }; assert.equal(ctx.tileModel(), mine);
  assert.doesNotMatch(part(app, 'function tile(s)', 'function renderGrid'), /viewModel\(\)/);
});

test('with no site, the full preview and variations ask for one', () => {
  const said = [], ctx = vm.createContext({ state: { model: null }, toast: t => said.push(t) });
  vm.runInContext(part(app, 'function openModal(s)', 'function closeModal') + part(app, 'function showVariations(s)', 'function toggleSave'), ctx);
  ctx.openModal({ name: 'x' }); ctx.showVariations({ name: 'x' });
  assert.equal(said.length, 2);
});
