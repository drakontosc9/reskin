// Scene words, variants and props: the parts that need no browser. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = vm.createContext({ esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), jsonForScript: v => JSON.stringify(v).replace(/</g, '\\u003c'), btoa, atob, console });
ctx.window = ctx;
for (const f of ['scenetext.js', 'sceneletters.js']) vm.runInContext(read(f), ctx);
vm.runInContext(read('scenepanel.js') + ';Object.assign(window,{sceneCfg,cleanSceneLook,sceneTag,takeScene})', ctx);
const T = ctx.sceneText, plain = v => JSON.parse(JSON.stringify(v));
const deep = (was, text) => [{ t: 'html', path: 'x', was, text, html: text, deep: 1 }];

test('words a script splits are changed inside the script, however they are quoted, and in the markup', () => {
  const html = `<p>It's one idea.</p><script>a('It\\'s one idea.');b("It's one idea.");c(\`It's one idea.\`);d('It\\u0027s one idea.')</script>`;
  const out = T.prepare(html, deep("It's one idea.", 'Two "big" ones, it\'s `${x}` </script>'));
  const code = /<script>([\s\S]*?)<\/script>/.exec(out)[1], got = [];
  new Function('a', 'b', 'c', 'd', code)(...Array(4).fill(v => got.push(v)));
  assert.deepEqual(got, Array(4).fill('Two "big" ones, it\'s `${x}` </script>'));
  assert.match(out, /<p>Two &quot;big&quot; ones/);
});

test('one word, a data block, a linked script and a longer sentence are left alone', () => {
  const one = `<script>x='light'</script>`; assert.equal(T.prepare(one, deep('light', 'dark')), one);
  const data = `<script type="application/json">{"a":"One big idea"}</script><script src="a.js">'One big idea'</script><script>'One big idea today'</script>`;
  assert.equal(T.prepare(data, deep('One big idea', 'Nope')), data);
});

test('markup that a framework checks, or that says it twice, is not rewritten', () => {
  const two = '<p>One big idea</p><p>One big idea</p>'; assert.equal(T.prepare(two, deep('One big idea', 'Nope')), two);
  const next = '<script id="__NEXT_DATA__" type="application/json">{}</script><p>One big idea</p>'; assert.equal(T.prepare(next, deep('One big idea', 'Nope')), next);
});

test('a look keeps only known, in-range values, and defaults drop out', () => {
  assert.deepEqual(plain(ctx.cleanSceneLook({ variant: 'glitch', font: 'didone', weight: '700', size: 9, hue: 0, sat: 'x', bright: 1, flip: 'yes', evil: '}' })), { variant: 'glitch', font: 'didone', weight: '700', size: 2.5 });
  assert.deepEqual(plain(ctx.cleanSceneLook({ variant: 'constructor', font: '__proto__' })), {});
  assert.deepEqual(plain(ctx.cleanSceneLook(null)), {});
});

test('the last edit of each scene and word wins, and a reset leaves nothing behind', () => {
  const c = ctx.sceneCfg([{ t: 'scene', at: 'canvas@0', look: { hue: 5 } }, { t: 'scene', at: 'canvas@0', look: {} }, { t: 'scene', at: 'x"]{}', look: { hue: 5 } }, { t: 'word3', was: 'A', at: 'p', n: 1, now: 'B' }, { t: 'word3', was: 'A', at: 'p', n: 1, now: 'C' }, { t: 'css' }]);
  assert.deepEqual(plain(c), { looks: {}, words: [{ was: 'A', at: 'p', n: 1, now: 'C' }], drawn: [] });
  assert.equal(ctx.sceneTag([], false), '');
});

test('the tag is one script that parses, and a download opened again gives its edits back', () => {
  const ops = [{ t: 'scene', at: 'canvas:gl', look: { variant: 'riso', size: 1.2 } }, { t: 'word3', was: 'HI', at: '0:1:shape', n: 2, now: 'YO </script> ✦' }, { t: 'drawn', was: 'a b', now: 'c d' }];
  const tag = ctx.sceneTag(ops, false), page = '<head>' + tag + '<title>x</title></head>';
  assert.equal(tag.match(/<\/script/gi).length, 1);
  new vm.Script(tag.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
  const back = ctx.takeScene(page);
  assert.equal(back.html, '<head><title>x</title></head>');
  assert.deepEqual(plain(back.ops), ops);
});

test('words inside a longer string stay a valid script whatever is typed', () => {
  const html = `<script>var tip="Press 'start the game' to play";window.tip=tip</script>`;
  const code = /<script>([\s\S]*?)<\/script>/.exec(T.prepare(html, deep('start the game', `say "go" or 'stop'`)))[1];
  assert.equal(new Function('window', code + ';return tip')({}), `Press 'say "go" or 'stop'' to play`);
});
