// Which files in a library are components, and what they need. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'libraries.js'), 'utf8').replace(/\r\n/g, '\n');
const at = src.indexOf('const plainName'), end = src.indexOf('/* ------------------------------------------------------------------ finding a library');
const ctx = vm.createContext({ esc: s => s, tryJson: async () => null, titleCase: s => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim() });
vm.runInContext(src.slice(at, end) + ';globalThis.x = { repoFits, pickFiles, repoImport, pickItems, showsMain, licenceName, licenceNote };', ctx);
const plain = v => JSON.parse(JSON.stringify(v)), { repoFits, pickFiles, repoImport, pickItems, showsMain, licenceName, licenceNote } = ctx.x;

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

test('licences: GitHub’s answer, hand-known ones, and what needs a warning', () => {
  assert.equal(licenceName('a/b', 'MIT'), 'MIT');
  assert.equal(licenceName('a/b', 'NOASSERTION'), '');
  assert.equal(licenceName('a/b', null), '');
  assert.equal(licenceName('DavidHDev/react-bits', 'MIT'), 'MIT + Commons Clause');
  assert.deepEqual(plain(licenceNote('MIT')), { text: 'Licence: MIT', warn: false });
  assert.deepEqual(plain(licenceNote('')), { text: 'Licence unknown · Check before selling', warn: true });
  assert.ok(licenceNote('MIT + Commons Clause').warn);
});
