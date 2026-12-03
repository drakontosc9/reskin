// What a page's sections mean once they're out of the page (tidySections in engine.js). Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const eng = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8').replace(/\r\n/g, '\n');
const i = eng.indexOf('const HOWTO'), j = eng.indexOf('function extract(');
const ctx = vm.createContext({}); vm.runInContext(eng.slice(i, j) + ';globalThis.tidy = tidySections;', ctx);
const sec = o => ({ title: '', intro: [], cards: [], lists: [], imgs: [], quotes: [], buttons: [], forms: [], faqs: [], live: [], ...o });
const empty = s => !s.title && !s.intro.length && !s.cards.length && !s.lists.length && !s.imgs.length && !s.quotes.length && !s.buttons.length && !s.forms.length && !s.faqs.length && !s.live.length;
const tidy = list => JSON.parse(JSON.stringify(ctx.tidy(list, empty)));

test('a short label joins the section it introduces', () => {
  const out = tidy([sec({ intro: ['How it works'], id: 'how' }), sec({ title: 'From request to award.', cards: [{}] }), sec({ intro: ['Service categories'] }), sec({ lists: [{ text: 'Cleaning' }] })]);
  assert.equal(out.length, 2);
  assert.equal(out[0].eyebrow, 'How it works'); assert.equal(out[0].id, 'how');
  assert.equal(out[1].title, 'Service categories', 'no title yet: the label becomes it');
});

test('sentences, and labels with nothing after them, stay as they are', () => {
  const out = tidy([sec({ intro: ['We roast twice a week.'] }), sec({ title: 'Beans' }), sec({ intro: ['Thanks for stopping by'] })]);
  assert.equal(out.length, 3);
  assert.equal(out[1].eyebrow, undefined);
});

test('widget instructions and menu copies go; real lists stay', () => {
  const out = tidy([
    sec({ intro: ['Hover a piece to preview. Click to keep it open.', 'Each piece opens a part of the site.'], lists: ['A', 'B', 'C', 'A', 'B', 'C'].map(text => ({ text })) }),
    sec({ title: 'Services', lists: ['A', 'A', 'A'].map(text => ({ text })) }),
    sec({ lists: ['Pricing', 'About', 'Contact'].map(text => ({ text, href: '#' + text })) }),
    sec({ lists: ['Cleaning', 'Painting', 'Roofing'].map(text => ({ text })) }),
  ]);
  assert.deepEqual(out[0].intro, ['Each piece opens a part of the site.']); assert.equal(out[0].lists.length, 0);
  assert.equal(out[1].lists.length, 3, 'a list with a title is the page’s own');
  assert.equal(out.length, 3, 'a section that was only a link menu is gone');
  assert.equal(out[2].lists.length, 3, 'short words that aren’t links or repeats are content');
});
