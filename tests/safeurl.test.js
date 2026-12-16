// Links a page may follow, saved-page addresses and SVG pictures kept as files. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const part = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return s.slice(i, j); };
const ctx = vm.createContext({ URL });
vm.runInContext(part(src('engine.js'), 'function safeUrl(', 'const SAMPLE =') + part(src('app.js'), 'function frozenInfo(', '\n}\n') + '\n}' +
  ';globalThis.x = { safeUrl, frozenInfo, tameSvg: ' + part(src('sample.js'), 'const tameSvg =', '  function saveGrab').replace(/^const tameSvg =/, '').replace(/;[^;]*$/, '') + ' };', ctx);
const { safeUrl, frozenInfo, tameSvg } = ctx.x;

test('only web, mail, phone, #here and relative links are followed', () => {
  for (const ok of ['https://a.b/c?d=e:f', 'http://a.b', 'MAILTO:me@x.y', 'tel:+123', '#top', '#', '/pricing', 'about.html', '../x', '//cdn.x/y', '  https://a.b  '])
    assert.equal(safeUrl(ok), ok.trim(), ok);
  for (const bad of ['javascript:alert(1)', ' javascript:alert(1)', 'JaVaScRiPt:1', 'java\tscript:1', 'java\nscript:1', '\u0001javascript:1', 'data:text/html,<script>1</script>', 'vbscript:x', 'blob:https://x/y', 'file:///etc/passwd'])
    assert.equal(safeUrl(bad), '', JSON.stringify(bad));
  assert.equal(safeUrl(null), ''); assert.equal(safeUrl(undefined), '');
});

test('a saved page that says where it came from only ever gives a web address', () => {
  const page = (url, extra = '') => ({ code: `<html><head><meta name="savepage-url" content="${url}"></head><body><div id="root"></div><script data-savepage-src="a.js" type="module"></script>${extra}</body></html>` });
  const ok = frozenInfo(page('https://example.com/app/'));
  assert.equal(ok.from, 'https://example.com/app/'); assert.match(ok.why, /example\.com/);
  for (const bad of ['javascript:alert(1)', '/index.html', 'not a url']) {
    const f = frozenInfo(page(bad));
    assert.ok(f && f.from === null, bad); assert.match(f.why, /the original site/);   // no throw, and no link
  }
});

test('an SVG kept as a picture has no scripts, handlers or links that run', () => {
  const out = tameSvg('<svg onload="x()"><script>1</script><a xlink:href="java&#9;script:alert(1)"><a href=\'javascript:1\'><a href="#a"><a href="https://x.y"><set attributeName="href" to="javascript:1"/><foreignObject><p/></foreignObject><image href="data:image/png;base64,AA"/></svg>');
  assert.ok(!/script|onload|set |foreignObject/i.test(out), out);
  assert.ok(out.includes('href="#a"') && out.includes('href="https://x.y"') && out.includes('data:image/png'), out);
});

test('the page only follows a link a component asks for when it comes from one of its own frames', () => {
  const st = src('studio.js');
  assert.ok(/if \(d\.rkGo && typeof d\.rkGo === 'string'[^\n]*contentWindow === ev\.source[^\n]*safeUrl\(d\.rkGo\)/.test(st));
  assert.equal((src('studio.js').match(/<script>\$\{safeUrl\};/g) || []).length + (src('builder.js').match(/<script>\$\{safeUrl\};/g) || []).length, 3, 'every script that uses it carries it');
});
