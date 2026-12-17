// The browser extension's download. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f));
const text = f => read(f).toString('utf8').replace(/\r\n/g, '\n');

test('the download has the current files (if not: python extension/pack.py)', () => {
  const zip = read('reskin-extension.zip');
  for (const f of ['extension/manifest.json', 'extension/background.js', 'extension/site.js', 'extension/pick.js', 'extension/allow.html', 'extension/allow.js', 'extension/edit.html', 'extension/edit.css', 'extension/edit.js', 'extension/edit-host.js', 'part.js', 'config.js', 'motionkit.js', 'grabkit.js', 'sample-agent.js']) assert.ok(zip.includes(Buffer.from(text(f))), `${f} changed since it was packed`);
  assert.ok(zip.includes(read('extension/icon.png')), 'icon.png');
});

test('one download works in Chrome (a service worker) and in Firefox (scripts, an id, and what it sends)', () => {
  const m = JSON.parse(text('extension/manifest.json')), g = m.browser_specific_settings.gecko;
  assert.deepEqual(m.background, { service_worker: 'background.js', scripts: ['config.js', 'background.js'] });
  assert.ok(+m.minimum_chrome_version >= 121, 'older Chrome refuses background.scripts');
  assert.ok(g.id && parseFloat(g.strict_min_version) >= 140, 'older Firefox doesn’t ask about the data it sends');
  assert.deepEqual(g.data_collection_permissions.required, ['websiteContent', 'browsingActivity', 'authenticationInfo']);
  assert.doesNotMatch(text('extension/pick.js'), /\.innerHTML/, 'Firefox blocks styles added that way on sites with a strict CSP');
});

// background.js with a pretend browser. tabs: what each open Reskin tab answers; renewed: what a newly opened one does
function background({ tabs = [], kept, renewed, status = 201 }) {
  const w = { sent: [], opened: 0, closed: 0, told: [] }, stored = { session: kept };
  const ctx = vm.createContext({
    URL, setTimeout, Date, Promise, JSON, Error, importScripts() {}, RESKIN_CONFIG: { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon' },
    fetch: async (url, o) => { w.sent.push({ url, auth: o.headers.Authorization, row: JSON.parse(o.body) }); return { ok: status < 300, status }; },
    chrome: {
      runtime: { getManifest: () => JSON.parse(text('extension/manifest.json')), onMessage: { addListener: f => { w.message = f; } } },
      action: { onClicked: { addListener() {} } },
      storage: { session: { get: async () => stored, set: async o => void Object.assign(stored, o), remove: async k => void delete stored[k] } },
      tabs: { query: async () => tabs.map((_t, id) => ({ id })), create: async () => { w.opened++; return { id: 'new' }; }, remove: async () => { w.closed++; } },
      scripting: { executeScript: async ({ target, args }) => { if (args) { w.told.push(args[0]); return []; } return [{ result: target.tabId === 'new' ? renewed : tabs[target.tabId] }]; } },
    },
  });
  vm.runInContext(text('extension/background.js'), ctx);
  w.stored = stored;
  w.save = () => new Promise(r => w.message({ save: { id: 's1', html: '<p>\ud83d</p>', name: 'Card', kind: 'Card', w: 1, h: 2, from: 'site.com' } }, {}, r));
  return w;
}
const at = (token, s) => ({ token, expires: Date.now() / 1000 + s });

test('saves as whoever an open Reskin says is signed in, over what was remembered', async () => {
  const w = background({ tabs: [at('now', 3600)], kept: at('before', 3600) }), r = await w.save();
  assert.equal(r.ok, true);
  assert.equal(w.sent[0].auth, 'Bearer now');
  const { row } = w.sent[0];
  assert.equal(row.data.id, 's1'); assert.equal(row.data.source, 'site.com'); assert.ok(row.data.updated > 0);
  assert.ok(row.data.code.isWellFormed(), 'half an emoji would be refused by the database');
  assert.deepEqual(w.told, ['s1']);
});

test('signed out in Reskin means nothing is saved, even with a token remembered', async () => {
  const w = background({ tabs: [null], kept: at('before', 3600) });
  assert.equal((await w.save()).signedOut, true);
  assert.equal(w.sent.length, 0);
});

test('an expired token is renewed by opening Reskin for a moment', async () => {
  const w = background({ tabs: [at('old', -10)], kept: at('old', -10), renewed: at('new', 3600) });
  assert.equal((await w.save()).ok, true);
  assert.equal(w.sent[0].auth, 'Bearer new');
  assert.deepEqual([w.opened, w.closed], [1, 1]);
});

test('a refused save says so, and only Reskin’s own site can say who is signed in', async () => {
  const w = background({ kept: at('t', 3600), status: 500 });
  assert.match((await w.save()).error, /500/);
  const out = background({ kept: at('t', 3600), status: 401 });
  assert.equal((await out.save()).signedOut, true);
  w.message({ session: at('evil', 3600) }, { origin: 'https://evil.example' });
  assert.equal(w.stored.session.token, 't');
  w.message({ session: null }, { origin: 'https://drakontosc9.github.io' });
  assert.equal(w.stored.session, null);
});

// the parts of background.js that reach frames. list: what each frame in the tab says it's showing
function frames(list, reachable) {
  const w = { started: [], asked: [], given: [], sent: [] };
  const ctx = vm.createContext({
    URL, URLSearchParams, setTimeout, Date, Promise, JSON, Error, importScripts() {}, location: { origin: '' }, RESKIN_CONFIG: {},
    chrome: {
      runtime: { getManifest: () => JSON.parse(text('extension/manifest.json')), getURL: p => 'chrome-extension://abc/' + p, onMessage: { addListener: f => { w.message = f; } } },
      action: { onClicked: { addListener() {} } }, storage: { session: {} },
      permissions: { remove: async p => void w.given.push(...p.origins) },
      tabs: { query: async () => [], create: async t => void w.asked.push(t.url), sendMessage: async (tab, m, to) => void w.sent.push([tab, to]) },
      scripting: { executeScript: async o => { if (o.target.allFrames) return list.map((result, frameId) => ({ frameId, result })).filter(f => reachable(f.result)); if (o.files) w.started.push(...o.target.frameIds); return []; } },
    },
  });
  vm.runInContext(text('extension/background.js'), ctx);
  w.say = (m, sender) => new Promise(r => { if (w.message(m, sender, r) !== true) r('no answer'); });
  return w;
}

test('a frame on the page’s own site needs no permission; another site’s is asked for, and only that one', async () => {
  const own = frames(['https://a.com', 'https://a.com'], () => true);
  assert.equal((await own.say({ frame: 'https://a.com' }, { tab: { id: 5, index: 0 } })).started, true);
  assert.deepEqual([own.started, own.asked, own.given], [[1], [], []], 'never the page itself');
  const other = frames(['https://a.com', 'https://b.net'], o => o === 'https://a.com');
  assert.equal((await other.say({ frame: 'https://b.net' }, { tab: { id: 5, index: 0 } })).asked, true);
  assert.equal(new URL(other.asked[0]).searchParams.get('site'), 'https://b.net');
  assert.deepEqual(other.started, []);
  assert.equal(await other.say({ frame: 'http://b.net' }, { tab: { id: 5, index: 0 } }), null, 'https only');
});

test('access is given back whether or not the picker started, and only allow.html can say it was allowed', async () => {
  const from = { url: 'chrome-extension://abc/allow.html?site=x' }, ok = frames(['https://a.com', 'https://b.net'], () => true), gone = frames(['https://a.com'], () => true);
  assert.equal((await ok.say({ allowed: 'https://b.net', tabId: 5 }, from)).started, true);
  assert.equal((await gone.say({ allowed: 'https://b.net', tabId: 5 }, from)).started, false);
  assert.deepEqual([ok.given, gone.given], [['https://b.net/*'], ['https://b.net/*']]);
  assert.equal(await ok.say({ allowed: 'https://b.net', tabId: 5 }, { url: 'https://evil.example/allow.html', tab: { id: 5 } }), 'no answer');
  const m = JSON.parse(text('extension/manifest.json'));
  assert.deepEqual(m.host_permissions, ['https://drakontosc9.github.io/reskin/*'], 'nothing more when it’s installed');
});

test('a frame’s messages only reach the page around it, in the same tab', async () => {
  const w = frames([], () => true);
  await w.say({ up: { say: 'hi' } }, { tab: { id: 7 }, frameId: 3 });
  await w.say({ up: { say: 'hi' } }, { tab: { id: 7 }, frameId: 0 });
  assert.equal(JSON.stringify(w.sent), '[[7,{"frameId":0}]]');
});
