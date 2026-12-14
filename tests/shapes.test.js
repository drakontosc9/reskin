// Pictures and sections take their shape from what they hold. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const part = (src, from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return src.slice(i, j); };
const ctx = vm.createContext({});
vm.runInContext(part(read('engine.js'), 'const esc = s', 'function livePart(') + ';globalThis.x = { imgKind, picSet, noArrow, UI_WORDS };', ctx);
const { imgKind, picSet, noArrow, UI_WORDS } = ctx.x;
const im = (alt, src = 'data:image/jpeg;base64,AA') => ({ src, alt });

test('logos are told apart from faces and photos', () => {
  assert.equal(imgKind(im('St. George Chamber of Commerce')), 'logo');
  assert.equal(imgKind(im('', 'https://x.com/img/partner-acme.png')), 'logo');
  assert.equal(imgKind(im('Acme'), 'Trusted by teams at'), 'logo');
  assert.equal(imgKind(im('Wesley Doyle'), 'Meet the Team'), 'person');
  assert.equal(imgKind(im('', 'https://x.com/images/team/jacob.jpg')), 'person');
  assert.equal(imgKind(im('Fresh Coffee Beans'), 'Our roasts'), 'photo', 'a title-case caption is not a name without people around it');
  assert.equal(imgKind(im('Customer paying at a retail counter')), 'photo');
});

test('a row of logos is shown whole, faces with their names, photos as a set sized by count', () => {
  const logos = picSet([im('Washington Area Chamber of Commerce'), im('Hurricane Valley Chamber of Commerce')], '');
  assert.match(logos, /^<ul class="logos" data-n="2">/);
  assert.match(logos, /<img src=/, 'a real picture, never a cropped background');
  const faces = picSet([im('Ana Ruiz'), im('Tom Berg')], 'Our team');
  assert.match(faces, /class="people"/); assert.match(faces, /<figcaption>Ana Ruiz<\/figcaption>/);
  assert.match(picSet([im('a'), im('b'), im('c')], ''), /class="gallery" data-n="3"/);
});

test('link words keep at most their own arrow, and control words are not content', () => {
  assert.equal(noArrow('Meet the team →'), 'Meet the team');
  assert.equal(noArrow('Start ->'), 'Start');
  assert.equal(noArrow('Plain'), 'Plain');
  for (const t of ['CLOSE', 'Scroll down', 'Skip to content']) assert.ok(UI_WORDS.test(t), t);
  assert.ok(!UI_WORDS.test('Close to the sea'));
});
