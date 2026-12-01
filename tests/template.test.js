// A template read from its link, and the words that say where a menu's parts go. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const part = (src, from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return src.slice(i, j); };
const ctx = vm.createContext({ URL, encodeURIComponent });
vm.runInContext(part(read('app.js'), 'const cssFrom', '// The stylesheets of a page') + part(read('studio.js'), '  function wordsOf(el)', '  function goesTo') + 'globalThis.x = { cssFrom, wordsOf };', ctx);
const { cssFrom, wordsOf } = ctx.x;

test('a stylesheet’s fonts and pictures still load when it’s put in the page', () => {
  const at = 'https://site.com/_next/static/css/a.css';
  assert.equal(cssFrom("src:url(../media/f.woff2)", at), 'src:url("https://site.com/_next/static/media/f.woff2")');
  assert.equal(cssFrom("url('/x.png') url(https://cdn.com/y.png)", at), 'url("https://site.com/x.png") url("https://cdn.com/y.png")');
  assert.equal(cssFrom('@import "b.css" screen;', at), '@import "https://site.com/_next/static/css/b.css" screen;');
  assert.equal(cssFrom('url("data:image/png;base64,AA") url(#clip)', at), 'url("data:image/png;base64,AA") url("#clip")');
});

test('a count isn’t part of where a menu’s button goes', () => {
  for (const t of ['Library', 'Library (7)', 'Library 12', ' library\n[3] ', 'Library99+']) assert.equal(wordsOf({ textContent: t }), 'library', t);
  assert.equal(wordsOf({ textContent: '(7)' }), '', 'only the count was pressed');
  assert.notEqual(wordsOf({ textContent: 'Library card' }), 'library');
});
