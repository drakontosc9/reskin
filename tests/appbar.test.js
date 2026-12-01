// Wearing the page's style, and Reskin's own tabs beside a component used as its menu. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const line = (file, name) => { const l = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').split(/\r?\n/).find(x => x.startsWith(`const ${name} = `)); assert.ok(l, `can't find ${name}`); return l; };
const ctx = vm.createContext({});
vm.runInContext(line('shell.js', 'wearing') + line('appbar.js', 'APP_BAR_H') + String.fromCharCode(10) + line('appbar.js', 'barUnfit') + line('appbar.js', 'barTabs') + ';globalThis.x = { wearing, barTabs, barUnfit };', ctx);
const { wearing, barTabs, barUnfit } = ctx.x, style = id => ({ id, pal: {} });

test('night mode only sets aside the style that was worn: the next one chosen is worn', () => {
  const look = { on: true, rest: 'a' };
  assert.equal(wearing(look, style('a')), false);
  assert.equal(wearing(look, style('b')), true);
});

test('switched off with the Page style button, it stays off', () => {
  for (const id of ['a', 'b']) assert.equal(wearing({ on: false, rest: null }, style(id)), false);
  assert.equal(wearing({ on: true, rest: null }, style('a')), true);
  assert.equal(wearing({ on: true, rest: null }, null), false);
});

test('Reskin’s tabs go only while the component can open all three places', () => {
  assert.equal(barTabs('trying', 3, true), 'trying');
  assert.equal(barTabs('trying', 3, false), 'links');
  for (const n of [0, 1, 2]) assert.equal(barTabs('trying', n, false), 'tabs');
  assert.equal(barTabs('links', 0, false), 'tabs', 'its menu went away');
  assert.equal(barTabs('tabs', 3, false), 'tabs', 'they don’t flicker back and forth');
});

test('a card with nothing to click, or a tall sidebar, can’t be the menu', () => {
  assert.ok(barUnfit(60, 0));
  assert.ok(barUnfit(640, 5));
  assert.equal(barUnfit(60, 1), '', 'a menu that is one button');
  assert.equal(barUnfit(142, 3), '');
});
