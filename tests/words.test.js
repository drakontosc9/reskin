// Changing words wherever they're written in a component's code. Run: node --test
// (Finding them in React code needs its compiler, so that's checked in a browser.)
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const part = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return s.slice(i, j); };
const ins = src('inspect.js'), ctx = vm.createContext({});
vm.runInContext(part(ins, 'const splice =', '\n') + '\n' + part(src('engine.js'), 'const tweakCss', 'function liveDoc(') + part(ins, 'function wordText(', '// text: what insSource gives') +
  ';globalThis.x = { wordText, wordWrite, jsStrings, cssWith, wordPlaces, placeLine };', ctx);
const { wordText, wordWrite, jsStrings, cssWith, wordPlaces, placeLine } = ctx.x, plain = x => JSON.parse(JSON.stringify(x));
const at = (text, find, k, more = {}, nth = 0) => { let s = -1; for (let i = 0; i <= nth; i++) s = text.indexOf(find, s + 1); assert.ok(s >= 0, find); return { v: find, s, e: s + find.length, k, role: 'text', ...more }; };

test('any words are safe in any kind of place, and come back the same', () => {
  for (const v of ['It\'s "quoted" `so`', 'back\\slash', '${alert(1)}', 'a\nb', '</script><b>', '<!-- x', 'Tom & Jerry', '日本語 ✓'])
    for (const q of ['"', "'", '`']) {
      const out = `${q}${wordText('Home', 'js', v)}${q}`;
      assert.equal(vm.runInNewContext(out), v, out);
      assert.ok(!/<\/script|<!--/i.test(out), out);
    }
  assert.equal(wordText('Home', 'jsx', "It's fine"), "It's fine");
  assert.equal(wordText('Home', 'jsx', 'a {b} <c> & "d"'), '{"a {b} <c> & \\"d\\""}', 'one piece, not one for each sign');
  assert.equal(wordText('Home', 'attr', 'a "b" & \'c\' <d>'), 'a &quot;b&quot; &amp; &#39;c&#39; &lt;d&gt;');
  assert.equal(vm.runInNewContext(`'${wordText('Home', 'jshtml', "it's <b> & co")}'`), "it's &lt;b&gt; &amp; co");
  assert.equal(wordText('  Home ', 'js', 'New'), '  New ', 'the space around words stays');
});

test('only the chosen place changes when the same words are written more than once', () => {
  const text = '<nav><T>Home</T></nav><footer><T>Home</T></footer>', one = at(text, 'Home', 'jsx'), two = at(text, 'Home', 'jsx', {}, 1);
  assert.equal(wordWrite(text, two, [one, two], 'Start'), '<nav><T>Home</T></nav><footer><T>Start</T></footer>');
});

test('the places to choose from can be told apart, even on one line', () => {
  const text = 'x\n  const A=["Home","Docs"], B=["Docs","Help"]; export default function Nav() {}';
  const [one, two] = [0, 1].map(n => placeLine(text, at(text, 'Docs', 'js', {}, n)));
  assert.ok(one.startsWith('line 2: ') && one.includes('A=["Home","▸Docs◂"]'), one);
  assert.ok(two.startsWith('line 2: …') && two.includes('B=["▸Docs◂","Help"]') && two.endsWith('…'), two);
  assert.notEqual(one, two);
});

test('words kept as data change together with the code that looks them up, so tabs keep working', () => {
  const text = 'const tabs=["Home","Docs"]; useState("Home"); if (t === "Home") go("Docs");';
  const all = [at(text, 'Home', 'js', { data: true }), at(text, 'Home', 'js', { role: 'ref' }, 1), at(text, 'Home', 'js', { role: 'ref' }, 2), at(text, 'Docs', 'js', { data: true }), at(text, 'Docs', 'js', { role: 'ref' }, 1)];
  assert.equal(wordWrite(text, all[0], all, 'My "home"'), 'const tabs=["My \\"home\\"","Docs"]; useState("My \\"home\\""); if (t === "My \\"home\\"") go("Docs");');
  // words between tags aren't looked up by anything
  const t2 = '<b>Home</b>; x === "Home"', w = at(t2, 'Home', 'jsx');
  assert.equal(wordWrite(t2, w, [w, at(t2, 'Home', 'js', { role: 'ref' }, 1)], 'New'), '<b>New</b>; x === "Home"');
  // the same data in two lists: a comparison may belong to either, so it's left alone
  const t3 = 'a=["Home"]; b=["Home"]; x==="Home"', two = [at(t3, 'Home', 'js', { data: true }), at(t3, 'Home', 'js', { data: true }, 1), at(t3, 'Home', 'js', { role: 'ref' }, 2)];
  assert.equal(wordWrite(t3, two[1], two, 'New'), 'a=["Home"]; b=["New"]; x==="Home"');
});

test('strings in a script are found, and nothing that only looks like one', () => {
  const js = `// "no"\n/* 'no' */ const a = "yes", b = 'it\\'s', re = /["']no['"]/g, c = x / 2, d = y / "two".length;\nconst t = \`plain\`, u = \`has \${"no"} hole\`; return /"no"/.test(a) ? "last" : [/[/"]/, "end"];`;
  assert.deepEqual(plain(jsStrings(js)).map(x => x.v), ['yes', "it's", 'two', 'plain', 'last', 'end']);
  plain(jsStrings(js)).filter(x => x.v !== "it's").forEach(x => assert.equal(js.slice(x.s, x.e), x.v));
  for (const broken of ['"never closed', '`never', '/* never', 'x = /never', '${', '\\']) assert.ok(Array.isArray(jsStrings(broken)), broken);
});

test('words are traced to the use of a component that was given them, before looking anywhere else', () => {
  const map = [{ n: 1, texts: [{ v: 'Home', s: 10, e: 14 }], strs: [] }, { n: 2, texts: [], strs: [{ v: 'Docs', s: 30, e: 34, k: 'attr' }] }, { n: 5, texts: [], strs: [] }];
  const all = [{ v: 'Home', s: 10, e: 14, k: 'jsx', role: 'text' }, { v: 'Home', s: 90, e: 94, k: 'jsx', role: 'text' }, { v: 'Blog', s: 50, e: 54, k: 'js', role: 'text', data: true }, { v: 'Blog', s: 70, e: 74, k: 'js', role: 'ref' }];
  const go = (words, uses, own = []) => plain(wordPlaces({ kind: 'tsx', code: '' }, { words, uses }, { texts: own }, map, all)).map(x => [x.v, x.at.map(w => w.s + w.k)]);
  assert.deepEqual(go(['Home'], [1]), [['Home', ['10jsx']]]);
  assert.deepEqual(go(['Docs'], [5, 2]), [['Docs', ['30attr']]]);
  assert.deepEqual(go(['Home'], []), [['Home', ['10jsx', '90jsx']]], 'can’t tell: offers both');
  assert.deepEqual(go(['Blog'], [5]), [['Blog', ['50js']]], 'never offers the place that only compares it');
  assert.deepEqual(go(['12 left'], [5]), [['12 left', []]]);
  assert.deepEqual(go(['Home'], [1], [{ v: 'Home' }]), [], 'its own text already has a field');
});

test('a changed look is kept as one block of CSS that’s added to, not repeated', () => {
  let css = cssWith('.a{color:red}\n', 'ul.menu > li', { color: '#111111' });
  css = cssWith(css, 'ul.menu > li', { color: '#222222', 'background-image': "url('data:image/png;base64,AA==')" });
  css = cssWith(css, 'nav', { padding: '4px' });
  assert.equal(css, ".a{color:red}\n/* changed in Reskin */\nul.menu > li{color:#222222!important;background-image:url('data:image/png;base64,AA==')!important}\nnav{padding:4px!important}\n/* end */\n");
});
