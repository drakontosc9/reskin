// Accounts and syncing, against a pretend browser and a pretend Supabase. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const part = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return s.slice(i, j); };
const wait = ms => new Promise(r => setTimeout(r, ms));

function browser(data = {}, room = Infinity) {
  const m = new Map(Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const size = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => void m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; }, json: k => JSON.parse(m.get(k) ?? 'null'),
    setItem(k, v) { v = String(v); if (size() - (m.get(k) || '').length + k.length + v.length > room) throw new Error('QuotaExceededError'); m.set(k, v); } };
}
// rows: { userId: { projects: {id: row}, components: {id: row} } }; the rules only show a person their own rows
function supabase(rows, uid) {
  const s = { uid, fail: {}, log: [], gate: null };
  const mine = t => ((rows[s.uid] ||= {})[t] ||= {});
  const run = async (op, t, f) => { s.log.push(`${op} ${t} as ${s.uid}`); const u = s.uid; if (s.gate) await s.gate; if (s.fail[op]) return { error: new Error('no network') }; const keep = s.uid; s.uid = u; const data = f(); s.uid = keep; return { data, error: null }; };
  s.client = {
    auth: { getSession: async () => ({ data: { session: s.uid ? { user: { id: s.uid } } : null }, error: s.fail.session ? new Error('offline') : null }),
      onAuthStateChange: cb => { s.change = cb; }, signOut: async () => { s.uid = null; s.change('SIGNED_OUT', null); return { error: null }; } },
    from: t => ({ select: () => { const all = f => run('select', t, () => Object.values(mine(t)).filter(f).map(r => structuredClone(r))); return { then: (...a) => all(() => true).then(...a), eq: (c, v) => all(r => r[c] === v) }; },
      upsert: list => run('upsert', t, () => { list.forEach(r => { mine(t)[r.id] = structuredClone(r); }); }),
      delete: () => ({ in: (_c, ids) => run('delete', t, () => { ids.forEach(id => delete mine(t)[id]); }) }) }),
  };
  return s;
}
async function open(ls, sb, { answer, project = null, src: text = project && project.srcText, opening = null, unreadable = false } = {}) {
  const w = { toasts: [], saves: {}, reloads: 0, asked: 0 };
  const el = () => ({ set innerHTML(v) {}, querySelectorAll: () => [{ dataset: { add: '1' }, set onclick(f) { this.f = f; w.add = f; } }, { dataset: { add: '' }, set onclick(f) { w.keep = f; } }],
    setAttribute() {}, appendChild() {}, remove() {}, addEventListener(_k, f) { this.closed = f; }, close() { this.closed(); },
    showModal() { w.asked++; answer === 'add' ? w.add() : answer === 'keep' ? w.keep() : this.closed(); } });
  const nodes = {}, ctx = vm.createContext({
    localStorage: ls, window: { RESKIN_CONFIG: { supabaseUrl: 'x', supabaseAnonKey: 'y' } }, SAMPLE: 'sample', structuredClone, setTimeout, clearTimeout, URLSearchParams, console,
    document: { createElement: el, body: el(), querySelector: el, getElementById: id => (nodes[id] ||= el()) },
    location: { search: '', hash: '', pathname: '/', reload() { w.reloads++; } }, alert() {}, esc: x => x,
    toast: x => w.toasts.push(x), queueMicrotask, B: { project, opening }, state: { view: 'all' }, $: () => ({ value: text }), HIST: { id: project && project.id },
    addEventListener: (_k, f) => { w.message = f; },
    readProject: async p => { w.read = { text: p.srcText, base: p.base }; if (unreadable) throw new Error('its page is empty'); ctx.x.B.project = p; },
    away: async (_msg, fn) => { try { await fn(); return true; } catch { return false; } },
    closeProject: async () => { ctx.x.B.project = null; w.closed = true; }, restoreProject() {}, setView() {}, pushToast: o => w.toasts.push(o.text),
    renderLibrary() {}, renderStudio() { w.redrew = true; }, renderGrid() {}, updateSavedCount() {}, __saved: told => Object.assign(w.saves, told), __client: () => sb.client });
  const app = src('app.js');
  vm.runInContext(src('storage.js') + ';globalThis.begin = async (ls, connect) => { store = await openStore({ ls, connect }); };', ctx);
  await ctx.begin(ls, async () => { throw new Error('no IndexedDB here'); });
  vm.runInContext('store.onsave = told => __saved(told);' + part(app, 'const comps = {', '// Link import goes through') +
    src('cloud.js').replace(/await import\('[^']+'\)/, '({ createClient: __client })') + ';globalThis.x = { store, comps, Cloud, mergeComponents, B };', ctx);
  await wait(30);
  return Object.assign(w, ctx.x, { win: ctx.window });
}
const comp = (id, updated, code = id) => ({ id, name: id, collection: 'My kit', code, updated });
const row = c => ({ id: c.id, collection: c.collection, data: c });
const account = (...list) => ({ projects: {}, components: Object.fromEntries(list.map(c => [c.id, row(c)])) });
const ids = list => [...list].map(c => c.id).sort().join();

test('merging: newer edit wins, deletions carry over, edits beat deletions', () => {
  const ctx = vm.createContext({});
  vm.runInContext(part(src('cloud.js'), 'const editedAt', '// by id:') + ';globalThis.merge = mergeComponents;', ctx);
  const go = (l, r, s = {}, d = {}, full = true) => JSON.parse(JSON.stringify(ctx.merge(l, r.map(row), s, d, full)));
  assert.equal(go([comp('a', 1, 'old')], [comp('a', 2, 'new')])[0].code, 'new');
  assert.equal(go([comp('a', 3, 'mine')], [comp('a', 2, 'theirs')])[0].code, 'mine');
  assert.equal(go([comp('a', undefined, 'stale')], [comp('a', undefined, 'account')])[0].code, 'account');
  assert.equal(go([comp('a', 1)], [], { a: 1 }).length, 0, 'deleted on another device');
  assert.equal(go([comp('a', 2)], [], { a: 1 }).length, 1, 'edited here since, so kept');
  assert.equal(go([comp('a', 1)], []).length, 1, 'never synced, so kept');
  assert.equal(go([comp('a', 1)], [], { a: 1 }, {}, false).length, 1, 'a cut-short list deletes nothing');
  assert.equal(go([], [comp('a', 1)], {}, { a: 1 }).length, 0, 'deleted here');
  assert.equal(go([], [comp('a', 2)], {}, { a: 1 }).length, 1, 'edited elsewhere since, so it returns');
});

test('signing out hides the account’s Library and deletes nothing', async () => {
  const ls = browser({ 'reskin.owner': 'ann', 'reskin.components@ann': [comp('a', 1)], 'reskin.saved@ann': [{ id: 's' }] });
  const sb = supabase({ ann: account(comp('a', 1)) }, 'ann');
  const w = await open(ls, sb);
  assert.equal(ids(w.comps.list), 'a');
  await sb.client.auth.signOut(); await wait(20);   // it saves first
  assert.equal(w.reloads, 1);
  const out = await open(ls, sb);
  assert.equal(out.comps.list.length, 0);
  assert.equal(out.store.get('reskin.saved', []).length, 0);
  assert.equal(ls.json('reskin.saved@ann').length, 1, 'her only copy is still there');
});

test('the next person never gets, or uploads, the last person’s work', async () => {
  const rows = { ann: account(comp('a', 1)), ben: account(comp('b', 1)) };
  const ls = browser({ 'reskin.owner': 'ann', 'reskin.components@ann': [comp('a', 1)] });
  const sb = supabase(rows, 'ann'), page = await open(ls, sb);
  page.comps.list.push(comp('a2', 5)); page.comps.save();   // waiting to be sent…
  sb.uid = 'ben'; sb.change('SIGNED_IN', { user: { id: 'ben' } });   // …when the account changes
  await wait(1000);
  assert.equal(page.reloads, 1);
  const w = await open(ls, sb); await wait(50);
  assert.equal(ids(w.comps.list), 'b');
  assert.equal(Object.keys(rows.ben.components).join(), 'b');
});

test('signed-out work joins an account only when its owner says so', async () => {
  for (const [answer, mine, left] of [['keep', 'b', 1], ['add', 'a,b', null], [null, 'b', 1]]) {
    const rows = { ben: account(comp('b', 1)) }, sb = supabase(rows, 'ben');
    const ls = browser({ 'reskin.components': [comp('a', 1)], 'reskin.saved': [{ id: 's' }] });
    assert.equal((await open(ls, sb)).reloads, 1);
    const asked = await open(ls, sb, { answer });
    assert.equal(asked.asked, 1);
    const w = asked.reloads ? await open(ls, sb) : asked; await wait(50);
    assert.equal(ids(w.comps.list), mine, String(answer));
    assert.equal(Object.keys(rows.ben.components).sort().join(), mine, String(answer));
    assert.equal(ls.json('reskin.components')?.length ?? null, left);
    assert.equal((await open(ls, sb, { answer: 'keep' })).asked, answer === null ? 1 : 0, 'asks again only if it was closed');
  }
});

test('work that doesn’t fit in the account’s storage goes back where it was', async () => {
  const ls = browser({ 'reskin.owner': 'ben', 'reskin.offerWork': '"ben"', 'reskin.components': [comp('a', 1)], 'reskin.components@ben': [comp('b', 1)] });
  const set = ls.setItem; let full = 1; ls.setItem = (k, v) => { if (k === 'reskin.components@ben' && full-- > 0) throw new Error('QuotaExceededError'); set.call(ls, k, v); };
  await open(ls, supabase({ ben: account() }, 'ben'), { answer: 'add' });
  assert.equal(ids(ls.json('reskin.components')), 'a'); assert.equal(ids(ls.json('reskin.components@ben')), 'b');
});

test('a deletion that couldn’t be sent is sent later, and Undo cancels it', async () => {
  const rows = { ann: account(comp('a', 1), comp('b', 1)) }, sb = supabase(rows, 'ann');
  const ls = browser({ 'reskin.owner': 'ann' }), w = await open(ls, sb); await wait(50);
  sb.fail.delete = true;
  const [gone] = w.comps.list.splice(w.comps.list.findIndex(c => c.id === 'a'), 1); w.comps.save(); await wait(1000);
  assert.ok(rows.ann.components.a && w.toasts.some(t => /Couldn’t remove/.test(t)));
  sb.fail.delete = false;
  const next = await open(ls, sb); await wait(50);
  assert.equal(ids(next.comps.list), 'b'); assert.equal(rows.ann.components.a, undefined);
  next.comps.list.push(gone); next.comps.save(); await wait(1000);
  assert.ok(rows.ann.components.a, 'Undo puts it back in the account');
  const last = await open(ls, sb); await wait(50);
  assert.equal(ids(last.comps.list), 'a,b');
});

test('a component brought back by a newer edit isn’t then deleted from the account', async () => {
  const rows = { ann: account(comp('a', 9)) }, sb = supabase(rows, 'ann');
  const w = await open(browser({ 'reskin.owner': 'ann', 'reskin.deleted@ann': { a: 1 } }), sb); await wait(50);
  assert.equal(ids(w.comps.list), 'a'); assert.ok(rows.ann.components.a);
});

test('never says “Synced” when the browser or the account didn’t keep it', async () => {
  const rows = { ann: account(comp('a', 1, 'x'.repeat(3000))) };
  const small = await open(browser({ 'reskin.owner': 'ann' }, 600), supabase(rows, 'ann')); await wait(50);
  assert.equal(small.saves.components, false);
  assert.ok(!small.toasts.some(t => /^Synced/.test(t)));
  const sb = supabase({ ann: account() }, 'ann'); sb.fail.upsert = true;
  const w = await open(browser({ 'reskin.owner': 'ann', 'reskin.components@ann': [comp('z', 1)] }), sb); await wait(50);
  assert.ok(!w.toasts.some(t => /^Synced/.test(t)));
});

test('pages: the newer copy wins and is sent, quick switches both save, untouched pages stay local', async () => {
  const rows = { ann: { components: {}, projects: { p: { id: 'p', data: { id: 'p', updated: 1 } } } } }, sb = supabase(rows, 'ann');
  const ls = browser({ 'reskin.owner': 'ann', 'reskin.projects@ann': [{ id: 'p', updated: 5 }, { id: 'u', updated: 6, untouched: true }] });
  const w = await open(ls, sb); await wait(50);
  assert.equal(rows.ann.projects.p.data.updated, 5);
  assert.equal(rows.ann.projects.u, undefined);
  w.Cloud.saveProject({ id: 'q', updated: 7 }); w.Cloud.saveProject({ id: 'r', updated: 8 }); await wait(1000);
  assert.ok(rows.ann.projects.q && rows.ann.projects.r);
});

const page = (id, updated) => ({ id, name: id, updated });
const withPages = (...list) => ({ components: {}, projects: Object.fromEntries(list.map(p => [p.id, { id: p.id, data: p }])) });
// what deleteProject does: take it out of the browser's list, then tell the account
const remove = (w, id) => { const all = w.store.get('reskin.projects', []), p = all.find(x => x.id === id); w.store.set('reskin.projects', all.filter(x => x.id !== id)); w.Cloud.removeProject(p); return p; };

test('a deleted project stays deleted: in the account, after a failed send, and on other devices', async () => {
  const rows = { ann: withPages(page('p', 1), page('q', 1)) }, sb = supabase(rows, 'ann');
  const one = browser({ 'reskin.owner': 'ann' }), two = browser({ 'reskin.owner': 'ann' });
  await open(two, supabase(rows, 'ann')); await wait(50);
  const w = await open(one, sb); await wait(50);
  assert.equal(ids(w.store.get('reskin.projects')), 'p,q');
  sb.fail.delete = true; remove(w, 'p'); await wait(1000);
  assert.ok(rows.ann.projects.p && w.toasts.some(t => /Couldn’t remove projects/.test(t)));
  sb.fail.delete = false;
  const again = await open(one, sb); await wait(50);
  assert.equal(ids(again.store.get('reskin.projects')), 'q'); assert.equal(rows.ann.projects.p, undefined);
  const other = await open(two, supabase(rows, 'ann')); await wait(50);
  assert.equal(ids(other.store.get('reskin.projects')), 'q', 'gone there too');
  assert.equal(rows.ann.projects.p, undefined, 'and that device didn’t send it back');
});

test('Undo brings a deleted project back to the account, before or after the deletion was sent', async () => {
  for (const pause of [0, 1000]) {
    const rows = { ann: withPages(page('p', 1)) }, ls = browser({ 'reskin.owner': 'ann' }), w = await open(ls, supabase(rows, 'ann')); await wait(50);
    const p = remove(w, 'p'); await wait(pause);
    w.store.set('reskin.projects', [p]); w.Cloud.saveProject(p); await wait(1000);
    assert.ok(rows.ann.projects.p);
    const next = await open(ls, supabase(rows, 'ann')); await wait(50);
    assert.equal(ids(next.store.get('reskin.projects')), 'p');
  }
});

test('an edit made since beats a deletion, whichever device made it', async () => {
  const rows = { ann: withPages(page('p', 1)) }, two = browser({ 'reskin.owner': 'ann' });
  await open(two, supabase(rows, 'ann')); await wait(50);
  delete rows.ann.projects.p;   // deleted on another device…
  two.setItem('reskin.projects@ann', JSON.stringify([page('p', 9)]));   // …but edited here since
  const w = await open(two, supabase(rows, 'ann')); await wait(50);
  assert.equal(ids(w.store.get('reskin.projects')), 'p'); assert.equal(rows.ann.projects.p.data.updated, 9);
  const back = await open(browser({ 'reskin.owner': 'ann', 'reskin.deletedPages@ann': { p: 1 } }), supabase(rows, 'ann')); await wait(50);
  assert.equal(ids(back.store.get('reskin.projects')), 'p'); assert.ok(rows.ann.projects.p, 'deleted here, edited elsewhere since: kept');
});

test('a project deleted elsewhere while it’s open here is closed, unless it has newer changes', async () => {
  for (const [mine, closed] of [[1, true], [5, false]]) {
    const rows = { ann: withPages() }, ls = browser({ 'reskin.owner': 'ann', 'reskin.projects@ann': [page('p', 1)], 'reskin.syncedPages@ann': { p: 1 } });
    const w = await open(ls, supabase(rows, 'ann'), { project: page('p', mine) }); await wait(50);
    assert.equal(!!w.closed, closed); assert.equal(!!rows.ann.projects.p, !closed);
  }
});

test('a newer copy of the open project brings its own page and site link with it', async () => {
  const at = (o, updated) => ({ id: 'p', name: 'Site', srcText: 'old page', base: '', updated, ...o });
  const sync = async (theirs, opts = {}) => {
    const mine = at({}, 1), ls = browser({ 'reskin.owner': 'ann', 'reskin.projects@ann': [mine] });
    return open(ls, supabase({ ann: { projects: { p: { id: 'p', name: 'Site', data: at(theirs, 2) } }, components: {} } }, 'ann'), { project: mine, ...opts });
  };
  let w = await sync({ base: 'https://example.com/' });
  assert.deepEqual({ ...w.read }, { text: 'old page', base: 'https://example.com/' }, 'a link added elsewhere');
  assert.equal(w.B.project.updated, 2);
  w = await sync({ srcText: 'new page' });
  assert.equal(w.read.text, 'new page', 'a page changed elsewhere');
  w = await sync({ name: 'Renamed' });
  assert.equal(w.read, undefined, 'the same page isn’t read again');
  assert.equal(w.B.project.name, 'Renamed');
  w = await sync({ srcText: 'new page' }, { src: 'another site, just pasted' });
  assert.equal(w.read, undefined, 'what was just pasted is left alone');
});

test('a newer copy that can’t be opened is kept, and nothing here can save over it', async () => {
  const mine = { id: 'p', name: 'Site', srcText: 'old page', base: '', updated: 1 }, theirs = { ...mine, srcText: 'new page', updated: 2 };
  const ls = browser({ 'reskin.owner': 'ann', 'reskin.projects@ann': [mine] });
  const w = await open(ls, supabase({ ann: { projects: { p: { id: 'p', name: 'Site', data: theirs } }, components: {} } }, 'ann'), { project: mine, unreadable: true });
  assert.equal(w.B.project, null);
  assert.equal(w.store.get('reskin.projects', [])[0].srcText, 'new page');
});

test('syncing waits for your last project to finish opening', async () => {
  let opened; const opening = new Promise(r => { opened = r; });
  const mine = { id: 'p', name: 'Site', srcText: 'page', base: '', updated: 1 };
  const ls = browser({ 'reskin.owner': 'ann', 'reskin.projects@ann': [mine] });
  const w = await open(ls, supabase({ ann: { projects: { p: { id: 'p', name: 'Site', data: { ...mine, base: 'https://example.com/', updated: 2 } } }, components: {} } }, 'ann'), { opening, src: 'page' });
  assert.equal(w.store.get('reskin.projects', [])[0].updated, 1, 'nothing changes while it opens');
  w.B.project = mine; opened(); await wait(20);
  assert.equal(w.read.base, 'https://example.com/');
});

test('deleting while signed out sends nothing and marks nothing', async () => {
  const ls = browser({ 'reskin.projects': [page('p', 1)] }), sb = supabase({}, null), w = await open(ls, sb);
  remove(w, 'p'); await wait(1000);
  assert.equal(sb.log.length, 0); assert.ok(![...ls.m.keys()].some(k => /deletedPages/.test(k)));
});

test('being offline isn’t signing out', async () => {
  const ls = browser({ 'reskin.owner': 'ann', 'reskin.components@ann': [comp('a', 1)] }), sb = supabase({}, null); sb.fail.session = true;
  const w = await open(ls, sb);
  assert.equal(w.reloads, 0); assert.equal(ids(w.comps.list), 'a');
});

test('what Reskin works out by itself doesn’t make an old copy look newer', async () => {
  const w = await open(browser({ 'reskin.components': [comp('a', 1)] }), supabase({}, null)), c = w.comps.list[0];
  c.tokens = { bg: 1 }; c.cat = 'nav'; w.comps.save(); assert.equal(c.updated, 1);
  c.code = 'changed'; w.comps.save(); assert.ok(c.updated > 1);
});

test('what the extension saves shows up in an open Reskin, isn’t sent back, and can be removed for good', async () => {
  const rows = { ann: account(comp('a', 1)) }, ls = browser({ 'reskin.owner': 'ann', 'reskin.components@ann': [comp('a', 1)] });
  const sb = supabase(rows, 'ann'), w = await open(ls, sb); await wait(50);
  const say = (data, source = w.win) => w.message({ data, source });
  rows.ann.components.x = row(comp('x', 5));
  await say({ rkAdded: 'x' }, {});
  assert.equal(ids(w.comps.list), 'a', 'another window is ignored');
  await say({ rkAdded: 'nope' }); await say({ rkAdded: 'x' }); await say({ rkAdded: 'x' });
  assert.equal(ids(w.comps.list), 'a,x');
  const before = sb.log.length; await wait(1000);
  assert.equal(sb.log.slice(before).filter(l => /^(upsert|delete)/.test(l)).length, 0, 'the account already has it');
  w.comps.list = w.comps.list.filter(c => c.id !== 'x'); w.comps.save(); await wait(1000);
  assert.equal(Object.keys(rows.ann.components).join(), 'a');
});

test('export: one file with projects, components and styles, signed in or out', () => {
  const ctx = vm.createContext({});
  vm.runInContext(part(src('cloud.js'), '/* Everything this browser keeps', '/* Work made while') + ';globalThis.out = { buildExport, exportName };', ctx);
  const day = new Date('2026-12-10T10:00:00Z');
  const e = JSON.parse(JSON.stringify(ctx.out.buildExport({ projects: [{ id: 'p' }], components: [comp('a', 1), comp('b', 2)], styles: undefined }, 'me@example.com', day)));
  assert.deepEqual(e.counts, { projects: 1, components: 2, styles: 0 });
  assert.equal(e.account, 'me@example.com'); assert.equal(e.exportedAt, day.toISOString());
  assert.equal(JSON.parse(JSON.stringify(ctx.out.buildExport({}, '', day))).account, null);
  assert.equal(ctx.out.exportName(day), 'reskin-export-2026-12-10.json');
});
