// Scroll reveals finish once an element is a set distance into view, however tall it is. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8').replace(/\r\n/g, '\n');
const i = src.indexOf('const capReveals'), j = src.indexOf('\n\n', i) > 0 ? src.indexOf(';\n', src.indexOf('cover min', i)) + 2 : -1;
const ctx = vm.createContext({}); vm.runInContext(src.slice(i, j) + ';globalThis.capReveals = capReveals;', ctx);

test('entry-to-entry reveals are capped in pixels', () => {
  assert.equal(ctx.capReveals('.c{animation-range:entry 0% entry 70%}'), '.c{animation-range:entry min(0%, 0px) entry min(70%, 238px)}');
});
test('entry-to-cover reveals end early on tall elements too', () => {
  assert.equal(ctx.capReveals('.c{animation-range:entry 30% cover 50%}'), '.c{animation-range:entry min(30%, 90px) cover min(50%, 360px)}');
});
test('exits, viewport-based and calc ranges are left alone', () => {
  for (const r of ['animation-range:exit 0% exit 90%', 'animation-range:entry 0% entry 75vh', 'animation-range:entry calc(10% + var(--i) * 5%) cover calc(32% + var(--i) * 5%)'])
    assert.equal(ctx.capReveals(r), r);
});
