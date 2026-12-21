// The Cursor group's plain helpers: what a saved cursor edit may hold, and the CSS made from it. Run: node --test
const test = require('node:test'), assert = require('node:assert');
const { cleanCursor, cleanPlace, cursorCss, curMoves } = require('../cursor.js');
const place = { path: [['div', 2]], cls: 'cursor' }, one = looks => cleanCursor({ parts: [{ place, looks }] });

test('only known values survive, inside their limits', () => {
  const c = one({ normal: { size: 9999, shape: 'blob', fill: 'red;}body{display:none', line: 3, lineColor: '#ff5b37', opacity: -5 }, elsewhere: { size: 3 } });
  assert.deepEqual(c.parts[0].looks, { normal: { size: 400, line: 3, opacity: 0, lineColor: '#ff5b37' } });
  assert.equal(cleanCursor('x'), null);
  assert.equal(cleanCursor({ mode: 'weird' }).mode, 'keep');
});
test('pictures must be picture data, and words stay words', () => {
  assert.equal(one({ normal: { image: 'https://a.b/c.png' } }).parts[0].looks.normal, undefined);
  assert.equal(one({ normal: { image: 'data:image/svg+xml;base64,AAAA' } }).parts[0].looks.normal, undefined);
  assert.ok(one({ normal: { image: 'data:image/png;base64,AAAA' } }).parts[0].looks.normal.image);
  const css = cursorCss(cleanCursor({ mode: 'own', own: { looks: { picture: { label: '"}body{x:y}' } } } }));
  assert.ok(!css.includes('x:y'));   // the runtime writes it as text
});
test('places from the page are checked', () => {
  assert.deepEqual(cleanPlace(place), place);
  assert.equal(cleanPlace({ path: [['div:has(x)', 1]] }), null);
  assert.deepEqual(cleanPlace({ path: [['div', 0]], cls: 'a b' }), { path: [['div', 0]] });
});
test('colours alone leave the page moving its cursor; size or trail takes over', () => {
  assert.equal(curMoves(one({ link: { fill: '#ffffff' } }).parts[0]), false);
  assert.equal(curMoves(one({ link: { size: 40 } }).parts[0]), true);
  assert.equal(curMoves({ ...one({}).parts[0], trail: 0 }), true);
  assert.ok(!cursorCss(one({ link: { fill: '#ffffff' } })).includes('translate3d'));
});
test('each look is limited to its own state', () => {
  assert.match(cursorCss(one({ link: { fill: 'none', line: 2 } })), /^\[data-rk-look="0"\]\[data-rk-over="link"\]\{background-color:transparent!important;/);
});
test('a designed cursor hides the arrow only where there is a mouse, and keeps the text pointer', () => {
  const css = cursorCss(cleanCursor({ mode: 'own' }));
  assert.match(css, /@media\(hover:hover\) and \(pointer:fine\)\{html,html \*\{cursor:none!important\}/);
  assert.match(css, /textarea.*cursor:text/);
});
test('hover changes need somewhere to apply', () => {
  assert.deepEqual(cleanCursor({ hover: { pull: 40, text: false, button: 'spin', link: 'fade' } }).hover, { link: 'fade' });
  assert.equal(cleanCursor({ hover: { pull: 40, pullOn: [place] } }).hover.pull, 40);
});
