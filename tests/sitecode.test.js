// Finding components' code in a site's pages and scripts. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({ URL, TextEncoder, TextDecoder });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'sitecode.js'), 'utf8') + ';globalThis.x = { codeKind, codesIn, scriptsIn, componentPages };', ctx);
const { codeKind, codesIn, scriptsIn, componentPages } = ctx.x, plain = v => JSON.parse(JSON.stringify(v));
const REACT = '"use client"\n\nimport { motion } from "motion/react"\n\nexport function Hero({ title }) {\n  return (\n    <section className="p-4">\n      <h1>{title}</h1>\n    </section>\n  )\n}\n';
const HTML = '<div class="max-w-sm rounded-lg bg-white p-6 shadow">\n  <h3 class="text-lg font-bold">Café title</h3>\n  <p class="mt-2">Some words about it, so it is long enough.</p>\n  <a class="btn" href="#">Go</a>\n</div>';

test('component code is recognised; built scripts, docs, settings and pieces aren’t', () => {
  assert.equal(codeKind(REACT), 'tsx');
  assert.equal(codeKind(HTML), 'html');
  for (const s of [':`Mobile preview`,onClick:()=>t(`mobile`),\n\n\n\nchildren:(0,P.jsx)(Ur,{className:`size-3.5`})})]})]}),(0,P.jsx)(`div`,{className:`a`}) and more to be long enough to count',
    '---\ntitle: React Button\ndescription: A button component\n---\n\nimport { Button } from "x"\n\n<Button>Hi there, this is docs and it goes on for a while longer</Button>\n\nmore words',
    'export const config = {\n  content: ["./src/**/*"],\n  theme: {\n    extend: { colors: { brand: "#123456", other: "#abcdef" } }\n  },\n  plugins: []\n}\n// nothing is shown here at all',
    HTML.replace('</div>', ''), HTML.replace(/class=/g, 'className=')]) assert.equal(codeKind(s), null, s.slice(0, 40));
});

test('it’s found in a page’s <pre>, its data, Next’s long rows, and scripts, each once', () => {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  assert.deepEqual(plain(codesIn(`<pre class="x"><code><span>${esc(HTML)}</span></code></pre>`, true)), [{ kind: 'html', code: HTML }]);
  assert.equal(codesIn(`<script>window.data = ${JSON.stringify({ code: REACT })}</script><script>again(${JSON.stringify(REACT)})</script>`, true).length, 1);
  const row = `é1:"x"\n2a:T${Buffer.byteLength(HTML).toString(16)},${HTML}3b:["$","div"]`;   // its length is in bytes
  assert.deepEqual(plain(codesIn(`<script>self.__next_f.push([1,${JSON.stringify(row)}])</script>`, true)), [{ kind: 'html', code: HTML }]);
  assert.equal(codesIn('const a=`' + REACT.replace(/`/g, '\\`') + '`,b="short";', false)[0].code, REACT.trim());
});

test('a big script is read quickly', () => {
  const big = 'a("x\\"y",`z`);it\'s;'.repeat(150000), t = Date.now();
  codesIn(big, false);
  assert.ok(Date.now() - t < 4000);
});

test('only the site’s own scripts are followed', () => {
  assert.deepEqual(plain(scriptsIn('<script src="/a.js"></script><link rel="modulepreload" href="./b.js"><script src="https://evil.test/c.js"></script><script src="//evil.test/d.js"></script>', 'https://x.dev/ui/', true)), ['https://x.dev/a.js', 'https://x.dev/ui/b.js']);
  assert.deepEqual(plain(scriptsIn('import("./lazy-1.js"),["assets/two.js"]', 'https://x.dev/assets/main.js', false)), ['https://x.dev/assets/lazy-1.js', 'https://x.dev/assets/two.js']);
});

test('component pages: the pasted part first, no blog or sign-in, never another site', () => {
  const got = plain(componentPages(['/blog/components/x', '/components/card', '/recipes/a', '/recipes/b/', '/login', 'https://other.dev/components/z', '/logo.png', '/recipes'], 'https://x.dev/recipes'));
  assert.deepEqual(got, ['https://x.dev/recipes/a', 'https://x.dev/recipes/b', 'https://x.dev/components/card']);
});
