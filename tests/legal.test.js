// The terms, and agreeing to them. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const ctx = vm.createContext({ window: {}, Date, JSON, Promise });
vm.runInContext(read('agree.js') + ';globalThis.x = { TERMS_VERSION, agreedTo };', ctx);
const { TERMS_VERSION, agreedTo } = ctx.x;

test('only agreeing to these terms counts', () => {
  assert.equal(agreedTo(JSON.stringify({ version: TERMS_VERSION })), true);
  for (const t of [null, '', 'true', '{}', 'nonsense', JSON.stringify({ version: '2020-01-01' })]) assert.equal(agreedTo(t), false, String(t));
});
test('the version people agree to is the one on the terms page', () => assert.match(read('terms.html'), new RegExp(`data-terms-version="${TERMS_VERSION}"`)));
test('the box starts empty', () => { assert.match(read('agree.js'), /<input type="checkbox"/); assert.doesNotMatch(read('agree.js'), /<input[^>]*\bchecked\b/); });
test('every way of reading a link asks first', () => {
  assert.match(read('app.js'), /async function siteText\(url\) \{\n  if \(!await Agree\.ask\(\)\) throw/);
  assert.match(read('sample.js'), /async function siteHtml\(url\) \{\n    if \(!await Agree\.ask\(\)\) throw/);
});
test('every page links the legal pages, and those links go somewhere', () => {
  for (const f of ['index.html', 'ideas.html', 'extension.html', 'terms.html', 'privacy.html', 'licences.html']) {
    const html = read(f), foot = html.slice(html.lastIndexOf('<footer'));
    for (const to of ['privacy.html', 'terms.html', 'licences.html', 'terms.html#contact']) assert.ok(foot.includes(`href="${to}"`), `${f} → ${to}`);
    for (const [, to, id] of html.matchAll(/href="([\w-]+\.html)?#([\w-]+)"/g)) if (to || f !== 'index.html') { if (to !== 'index.html') assert.ok(read(to || f).includes(`id="${id}"`), `${f} → ${to || ''}#${id}`); }
  }
});
test('the link reader says who it is', () => {
  for (const f of ['cloudflare-proxy/worker.js', 'serve.py']) { assert.match(read(f), /ReskinReader\/1\.0 \(\+https:\/\/drakontosc9\.github\.io\/reskin\/terms\.html#reader\)/, f); assert.doesNotMatch(read(f), /Mozilla\/5/, f); }
});
