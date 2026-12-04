// Which files in a library are components, and what they need. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'libraries.js'), 'utf8').replace(/\r\n/g, '\n');
const at = src.indexOf('const plainName'), end = src.indexOf('/* ------------------------------------------------------------------ finding a library');
const ctx = vm.createContext({ titleCase: s => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim() });
vm.runInContext(src.slice(at, end) + ';globalThis.x = { repoFits, pickFiles, repoImport, pickItems, showsMain, pageItems, siteWord, sameName };', ctx);
const plain = v => JSON.parse(JSON.stringify(v)), { repoFits, pickFiles, repoImport, pickItems, showsMain, pageItems, siteWord, sameName } = ctx.x;

test('only the site’s own repository counts', () => {
  assert.ok(repoFits('abderrahimghazali/kaze', 'kazeui.vercel.app'));
  assert.ok(repoFits('SudoKMaar/kmaar-kit', 'kmaarkit.vercel.app'));
  assert.ok(!repoFits('shadcn-ui/ui', 'kazeui.vercel.app'));
});

test('HTML examples: no dark copies, numbered ones take their folder’s name', () => {
  const files = [1, 2, 3, 4, 5].flatMap(n => [`public/examples/application/accordions/${n}.html`, `public/examples/application/accordions/${n}-dark.html`]);
  const got = plain(pickFiles(files, 'public/examples'));
  assert.equal(got.length, 5);
  assert.deepEqual(got[0], { n: files[0], t: 'Accordions 1', g: 'Accordions' });
  assert.equal(pickFiles(files.concat('index.html'), '').length, 5, 'a site’s own page isn’t one');
});

test('React: the registry folder wins, and a site’s own pages aren’t components', () => {
  const got = plain(pickFiles(['registry/components/button.tsx', 'registry/components/avatar-group.tsx', 'registry/components/card.tsx', 'registry/lib/icons.tsx', 'src/components/sidebar.tsx', 'src/routes/index.tsx', 'registry/components/card.test.tsx'], ''));
  assert.deepEqual(got.map(i => i.t), ['Button', 'Avatar Group', 'Card']);
  assert.deepEqual(plain(pickFiles(['components/ui/a.tsx', 'components/ui/b.tsx', 'components/docs/x.tsx', 'components/media/index.tsx', 'app/page.tsx'], '')).map(i => i.t), ['A', 'B', 'Media']);
});

test('imports are found, and can’t leave the repository', () => {
  const paths = new Set(['registry/components/button.tsx', 'registry/lib/tokens.ts', 'src/lib/tokens.ts', 'registry/components/icon/index.tsx']);
  assert.equal(repoImport('./icon', 'registry/components/button.tsx', paths), 'registry/components/icon/index.tsx');
  assert.equal(repoImport('@/lib/kaze/tokens', 'registry/components/button.tsx', paths), 'registry/lib/tokens.ts', 'the nearest one');
  assert.equal(repoImport('../../../../etc/passwd', 'registry/components/button.tsx', paths), null);
  assert.equal(repoImport('react', 'registry/components/button.tsx', paths), null);
  assert.equal(repoImport('@mui/material/Button', 'registry/components/button.tsx', paths), null);
});

test('registries: examples show the component they’re for, shared prefixes go, odd names are left out', () => {
  const list = [{ name: 'index', type: 'registry:style' }, { name: 'badge', type: 'registry:ui' }, { name: 'globe', type: 'registry:ui' }, { name: 'badge-demo', type: 'registry:example' },
    { name: 'world', type: 'registry:example', registryDependencies: ['@x/globe'] }, { name: 'use-it', type: 'registry:hook' }, { name: '"><script>', type: 'registry:ui' }];
  assert.deepEqual(plain(pickItems(list)), [{ n: 'badge', t: 'Badge', g: '', d: 'badge-demo' }, { n: 'globe', t: 'Globe', g: '', d: 'world' }]);
  const acme = 'abcdefg'.split('').map(k => ({ name: 'acme-' + k, type: 'registry:component' }));
  assert.equal(plain(pickItems(acme))[0].t, 'A');
});

test('one component in four versions is listed once, as TypeScript with Tailwind', () => {
  const got = plain(pickItems(['JS-CSS', 'JS-TW', 'TS-CSS', 'TS-TW'].map(v => ({ name: 'Cursor-' + v, type: 'registry:component' })).concat({ name: 'Orb-JS-CSS', type: 'registry:component' })));
  assert.deepEqual(got.map(i => i.n), ['Cursor-TS-TW', 'Orb-JS-CSS']);
});

test('a whole block is what’s shown, not a piece of it', () => {
  assert.equal(showsMain('export function Navbar() {\n  return <Button>Go</Button>\n}'), 'Navbar');
  assert.equal(showsMain('export function Row() { return 1 }\nexport const Page = () => <Row />'), 'Page');
  assert.equal(showsMain('export function Button({ children }) { return <b>{children}</b> }'), '', 'it needs settings');
  assert.equal(showsMain('export function A() {}\nexport default A'), '');
});

test('a component’s link finds that component in its library, whatever the library calls it', () => {
  const reg = [{ n: 'liquid-glass', t: 'Liquid Glass' }, { n: 'glass-card', t: 'Glass Card' }, { n: 'acme-button', t: 'Button' }];
  assert.deepEqual(plain(pageItems(reg, '/components/liquid-glass').exact).map(i => i.n), ['liquid-glass']);
  assert.deepEqual(plain(pageItems(reg, '/docs/components/button/').exact).map(i => i.n), ['acme-button'], 'by its title when its name has a prefix');
  assert.deepEqual(plain(pageItems(reg, '/r/liquid-glass.json').exact).map(i => i.n), ['liquid-glass']);
  const repo = [{ n: 'src/components/ui/ActivityFeed.tsx', t: 'Activity Feed' }, { n: 'registry/marquee/index.tsx', t: 'Marquee' }];
  assert.equal(pageItems(repo, '/docs/components/activity-feed').exact.length, 1, 'a file named another way');
  assert.equal(pageItems(repo, '/components/marquee').exact.length, 1, 'a folder with an index file');
});

test('a link to a component with versions, or to a list, finds no one component', () => {
  const reg = ['accordion-01', 'accordion-02', 'accordion-12', 'accordionist', 'tabs-01'].map(n => ({ n, t: n }));
  const got = pageItems(reg, '/docs/components/accordion');
  assert.equal(got.exact.length, 0);
  assert.deepEqual(plain(got.near).map(i => i.n), ['accordion-01', 'accordion-02', 'accordion-12']);
  assert.equal(got.slug, 'accordion');
  assert.deepEqual(plain(pageItems(reg, '/components/motion')), { slug: 'motion', exact: [], near: [] });
  assert.equal(pageItems(reg, '/').slug, '', 'a home page means the whole library');
});

test('a site is found in shadcn’s list by its name when its address isn’t there', () => {
  assert.equal(siteWord('www.emailcn.run'), 'emailcn');
  assert.equal(siteWord('audio-ui.xyz'), 'audioui');
  assert.equal(siteWord('ui.trophy.so'), 'trophy');
  assert.equal(siteWord('klarden.vercel.app'), 'klarden');
  assert.ok(sameName({ name: '@emailcn' }, 'emailcn'));
  assert.ok(sameName({ name: '@audio-ui' }, 'audioui'));
  assert.ok(sameName({ name: '@trophy-ui' }, 'trophy'));
  assert.ok(!sameName({ name: '@emailcn-pro' }, 'emailcn'));
  assert.ok(!sameName({ name: '@ui' }, 'ui'), 'too short a name says nothing');
});
