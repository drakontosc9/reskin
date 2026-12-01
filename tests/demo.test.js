// The extension's demo page. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('nothing on the demo is fetched from, or sent to, anywhere else, and nothing is kept', () => {
  for (const f of ['demo.html', 'demo-inner.html', 'demo.js']) {
    const s = read(f);
    assert.doesNotMatch(s, /https?:\/\//, `${f}: an address`);
    assert.doesNotMatch(s, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|document\.cookie/, f);
  }
});

test('Reskin’s own controls can’t be picked, and copies can’t run scripts', () => {
  for (const c of ['demo-bar', 'demo-view']) assert.match(read('demo.html'), new RegExp(`class="${c}" data-rk-ui`), c);
  assert.match(read('demo.js'), /fly\.setAttribute\('data-rk-ui', ''\)/);
  assert.match(read('demo.js'), /f\.setAttribute\('sandbox', ''\)/);
});

test('it uses the extension’s own picker, and only listens to its own pages', () => {
  for (const f of ['demo.html', 'demo-inner.html']) assert.match(read(f), /<script src="part\.js">/, f);
  assert.match(read('demo.js'), /e\.source !== inner\.contentWindow \|\| e\.origin !== location\.origin/);
  assert.match(read('demo-inner.html'), /e\.source !== parent \|\| e\.origin !== location\.origin/);
});
