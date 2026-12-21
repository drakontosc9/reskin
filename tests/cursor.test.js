// The Cursor group's plain helpers: what a saved cursor edit may hold, and the CSS made from it. Run: node --test
const test = require('node:test'), assert = require('node:assert');
const { cleanCursor, cleanPlace, cursorCss, curMoves, curIdle, cursorInPage } = require('../cursor.js');
const place = { path: [['div', 2]], cls: 'cursor' }, one = (looks, images) => cleanCursor({ parts: [{ place, looks }], images });

test('only known values survive, inside their limits', () => {
  const c = one({ normal: { size: 9999, shape: 'blob', fill: 'red;}body{display:none', line: 3, lineColor: '#ff5b37', opacity: -5 }, elsewhere: { size: 3 } });
  assert.deepEqual(c.parts[0].looks, { normal: { size: 400, line: 3, opacity: 0, lineColor: '#ff5b37' } });
  assert.equal(cleanCursor('x'), null);
  assert.equal(cleanCursor({ mode: 'weird' }).mode, 'keep');
});
test('pictures must be picture data, and words stay words', () => {
  const pic = v => one({ normal: { image: 'a1' } }, { a1: v });
  assert.equal(pic('https://a.b/c.png').images, undefined);
  assert.equal(pic('data:image/svg+xml;base64,AAAA').images, undefined);
  assert.equal(pic('data:image/png;base64,AA");x:url(').parts[0].looks.normal, undefined);
  assert.deepEqual(pic('data:image/png;base64,AAAA').images, { a1: 'data:image/png;base64,AAAA' });
  assert.deepEqual(one({}, { a1: 'data:image/png;base64,AAAA' }).images, undefined);   // unused ones go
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
  assert.match(cursorCss(one({ link: { fill: 'none', line: 2 } })), /^\[data-rk-cur-look="0"\]\[data-rk-cur-over="link"\]\{background-color:transparent!important;/);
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
test('an untouched or cleared cursor adds nothing to the page', () => {
  assert.ok(curIdle(cleanCursor({}))); assert.ok(curIdle(one({})));
  assert.ok(!curIdle(one({ link: { size: 9 } }))); assert.ok(!curIdle(cleanCursor({ mode: 'normal' })));
});
test('a downloaded page still knows its cursor', () => {
  const c = one({ link: { size: 9 } });
  assert.deepEqual(cursorInPage('<head><script data-rk-cursor>window.__rkCursorCfg=' + JSON.stringify(c) + '\n;(x)</script>'), c);
  assert.equal(cursorInPage('<head><script data-rk-cursor>window.__rkCursorCfg={bad\n'), null);
});
