// The backend kit: what it finds on a page, and the files it adds to a download. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'pricing.js'), 'utf8').replace(/\r\n/g, '\n');
const j = src.indexOf('/* ---- the tab */'); assert.ok(j > 0);
const ctx = vm.createContext({});
vm.runInContext(src.slice(0, j) + ';globalThis.x = { KIT, scanPage, kitFiles, NOT_SPONSORED };', ctx);
const { KIT, scanPage, kitFiles, NOT_SPONSORED } = ctx.x;

const page = `<nav><a href="/login">Sign in</a><a href="mailto:hi@shop.test?subject=x">Email us</a></nav>
<button class="b">Buy now</button><a href="#">Book a table</a>
<form id="contact" action="/send"><input name="name"><input type="email" name="email"><textarea name="message"></textarea><button type="submit">Send</button></form>
<form><input type="email" placeholder="you@"><input type="submit" value="Join"></form>`;

test('finds the forms, buy buttons, sign-in links and email addresses on a page', () => {
  const s = scanPage(page);
  assert.equal(s.forms.length, 2);
  assert.deepEqual([s.forms[0].name, s.forms[0].action, [...s.forms[0].fields], s.forms[0].kind], ['contact', '/send', ['name', 'email', 'message'], 'contact']);
  assert.deepEqual([[...s.forms[1].fields], s.forms[1].kind], [['email'], 'signup']);
  assert.deepEqual([...s.buy], ['Buy now', 'Book a table']);
  assert.deepEqual([...s.signin], ['Sign in']);
  assert.deepEqual([...s.mail], ['hi@shop.test']);
  assert.deepEqual(JSON.parse(JSON.stringify(scanPage(''))), { forms: [], buy: [], signin: [], mail: [] });
});

test('the kit always has the guide and hosting files, and only the starter files for what was picked', () => {
  const names = f => kitFiles(f, [{ file: 'index.html', html: page }], 'Shop').map(([n]) => n);
  const base = ['AGENTS.md', 'SETUP.md', '.env.example', '.gitignore', 'netlify.toml', '_headers'];
  assert.deepEqual(names([]), base);
  assert.deepEqual(names(['forms']), base);
  assert.deepEqual(names(['auth']), [...base, 'supabase/schema.sql']);
  assert.deepEqual(names(['auth', 'data', 'pay', 'nonsense']), [...base, 'supabase/schema.sql', 'netlify/functions/checkout.mjs']);
});

test('AGENTS.md names what is on the page, has a task per choice, and says the services are not sponsored', () => {
  const files = Object.fromEntries(kitFiles(['forms', 'pay'], [{ file: 'index.html', html: page }], 'Shop'));
  const a = files['AGENTS.md'];
  assert.match(a, /# AGENTS\.md — wiring Shop/);
  assert.match(a, /index\.html "contact" \(contact: name, email, message, posts to \/send\)/);
  assert.match(a, /"Buy now", "Book a table"/);
  assert.match(a, /### Forms that send/); assert.match(a, /### Payments/); assert.match(a, /### Put it live/);
  assert.doesNotMatch(a, /### Sign-in|### Database/);
  assert.ok(a.includes(NOT_SPONSORED) && files['SETUP.md'].includes(NOT_SPONSORED));
  assert.match(a, /privacy policy/);
  assert.match(files['.env.example'], /STRIPE_SECRET_KEY=\n/);
  assert.doesNotMatch(files['.env.example'], /SUPABASE/);
  assert.match(files['.gitignore'], /^\.env$/m);
});

test('the checkout function only sells listed prices and keeps the key on the server', () => {
  const fn = Object.fromEntries(kitFiles(['pay'], [], 'x'))['netlify/functions/checkout.mjs'];
  assert.match(fn, /ALLOWED\.includes\(price\)/);
  assert.match(fn, /process\.env\.STRIPE_SECRET_KEY/);
  const sql = Object.fromEntries(kitFiles(['data'], [], 'x'))['supabase/schema.sql'];
  assert.equal((sql.match(/enable row level security/g) || []).length, 2);
});

test('every option says what it does and what it uses', () => {
  assert.ok(KIT.length >= 4 && KIT.every(k => k.id && k.name && k.what && k.uses));
});
