// "Add a section": starter sections go into the page's model and land where you asked. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function load(model, project) {
  const ctx = vm.createContext({ structuredClone, ic: () => '', renderEditorWs() {}, addEventListener() {}, B: { project }, viewModel: () => model, DEFAULT_RULES: () => ({ device: 'all' }) });
  vm.runInContext(read('pages.js') + '\n' + read('gallery.js') + ';globalThis.x = { STARTERS, starterSection, addStarter, pageModel };', ctx);
  return ctx.x;
}
const plain = v => JSON.parse(JSON.stringify(v));
const site = () => ({ brand: 'Café', nav: [], footerLinks: [], navCta: { text: 'Book a table', href: '#book' }, hero: { title: 'Hi', paras: [], buttons: [] },
  sections: [{ title: 'Menu', intro: [], cards: [], lists: [], imgs: [], quotes: [], buttons: [], forms: [], faqs: [], kind: 'text' }, { title: 'Visit', intro: [], cards: [], lists: [], imgs: [], quotes: [], buttons: [], forms: [], faqs: [], kind: 'text' }] });
const blocks = () => [{ id: 'b-hero', ref: 'hero' }, { id: 'b-s0', ref: 'section:0' }, { id: 'b-s1', ref: 'section:1' }];

test('every starter is a section the page can draw, with its own kind', () => {
  const { STARTERS, starterSection } = load(site(), { blocks: blocks() });
  const kinds = Object.fromEntries(STARTERS.map(s => [s[0], starterSection(s[0], site()).kind]));
  assert.deepEqual(kinds, { features: 'cards', steps: 'cards', pricing: 'cards', testimonial: 'quote', faq: 'text', cta: 'cta', contact: 'cta', text: 'text' });
  for (const s of STARTERS) for (const k of ['intro', 'cards', 'lists', 'imgs', 'quotes', 'buttons', 'forms', 'faqs']) assert.ok(Array.isArray(starterSection(s[0], site())[k]), s[0] + '.' + k);
  assert.equal(starterSection('cta', site()).buttons[0].href, '#book', 'its button goes where your main button goes');
});

test('on your home page it goes after the section you picked, and the sections it came with keep their numbers', () => {
  const p = { blocks: blocks() }, { addStarter, pageModel } = load(site(), p);
  const id = addStarter('pricing', { scope: 'b-s0', pos: 'after' });
  assert.deepEqual(p.blocks.map(b => b.id), ['b-hero', 'b-s0', id, 'b-s1']);
  assert.equal(p.blocks[2].ref, 'section:2'); assert.equal(p.blocks[2].label, 'Pricing');
  addStarter('faq', { scope: id, pos: 'after' });
  assert.equal(p.blocks[3].ref, 'section:3');
  assert.deepEqual(plain(pageModel(p).sections.map(s => s.title)), ['Menu', 'Visit', 'Plans and prices', 'Questions and answers']);
  assert.equal(site().sections.length, 2, 'what was read from your site isn’t changed');
});

test('on another page it goes into that page’s own sections', () => {
  const rec = { id: 'pg1', name: 'About', slug: 'about', model: { hero: { title: 'About', paras: [], buttons: [] }, sections: [{ title: 'Story', intro: [], cards: [], lists: [], imgs: [], quotes: [], buttons: [], forms: [], faqs: [] }] } };
  const p = { pages: [{ id: 'home', name: 'Home', slug: 'index' }, rec], pageId: 'pg1', blocks: [{ id: 'b-hero', ref: 'hero' }, { id: 'b-s0', ref: 'section:0' }] }, { addStarter, pageModel } = load(site(), p);
  addStarter('cta', { scope: 'b-hero', pos: 'after' });
  assert.equal(p.blocks[1].ref, 'section:1'); assert.equal(p.homeSecs, undefined);
  assert.deepEqual(plain(pageModel(p).sections.map(s => s.title)), ['Story', 'Ready when you are']);
});
