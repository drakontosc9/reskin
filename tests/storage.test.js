// Where work is kept: saving, running out of room, several tabs, and moving in from localStorage. Run: node --test
// (IndexedDB itself is checked in a browser; here it's a pretend one with the same promise: all of a commit, or none.)
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({ console: { warn() {}, error() {} }, queueMicrotask, setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'storage.js'), 'utf8') + ';globalThis.x = { makeStore, openStore, openLocal, moveIn };', ctx);
const { makeStore, openStore, openLocal } = ctx.x;
const plain = x => (x === undefined ? x : JSON.parse(JSON.stringify(x))), tick = () => new Promise(r => setTimeout(r, 5));
const quota = () => Object.assign(new Error('full'), { name: 'QuotaExceededError' });

function disk(room = Infinity) {
  const m = new Map(), key = (...a) => JSON.stringify(a), d = {
    m, commits: [], room, before: null,
    async load(owner) { return [...m].filter(([k]) => JSON.parse(k)[0] === owner).map(([k, v]) => [...JSON.parse(k).slice(1), v]); },
    async read(owner, list) { return list.map(([k, id]) => [k, id, m.get(key(owner, k, id))]); },
    async commit(ops) {
      if (d.before) await d.before(ops);
      const next = new Map(m); ops.forEach(([o, k, id, t]) => (t == null ? next.delete(key(o, k, id)) : next.set(key(o, k, id), t)));
      if ([...next.values()].reduce((n, t) => n + t.length, 0) > d.room) throw quota();
      m.clear(); next.forEach((v, k) => m.set(k, v)); d.commits.push(plain(ops));
    },
    async value(owner, k) { return plain((await makeStore({ backend: d, owner, rows: await d.load(owner), settings: {} })).get(k, null)); },
  };
  return d;
}
function settings(data = {}, limit = Infinity) {
  const m = new Map(Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { m, getItem: k => m.get(k) ?? null, removeItem: k => void m.delete(k), key: i => [...m.keys()][i] ?? null, get length() { return m.size; },
    setItem(k, v) { if ([...m].reduce((n, [a, b]) => n + (a === k ? 0 : b.length), 0) + String(v).length > limit) throw quota(); m.set(k, String(v)); } };
}
const tab = async (d, opt = {}) => makeStore({ backend: d, owner: '', rows: await d.load(opt.owner || ''), settings: settings(), ...opt });
const c = (id, code = id, updated) => ({ id, code, ...(updated ? { updated } : {}) }), ids = list => list.map(x => x.id).join();

test('what’s set is read back at once, in order, and is there after a restart', async () => {
  const d = disk(), s = await tab(d);
  assert.deepEqual(plain(s.get('reskin.components', [])), []);
  s.set('reskin.components', [c('b'), c('a')]); s.set('reskin.currentProject', 'p1');
  assert.equal(ids(s.get('reskin.components')), 'b,a'); assert.ok(s.waiting());
  assert.equal(await s.flush(), true); assert.ok(!s.waiting());
  assert.equal(ids(await d.value('', 'reskin.components')), 'b,a'); assert.equal(await d.value('', 'reskin.currentProject'), 'p1');
  s.set('reskin.components', []); s.set('reskin.currentProject', null); await s.flush();
  assert.deepEqual(await d.value('', 'reskin.components'), []); assert.equal((await tab(d)).get('reskin.currentProject', 'x'), null);
});

test('only what changed is written', async () => {
  const d = disk(), s = await tab(d);
  s.get('reskin.components', []); s.set('reskin.components', [c('a'), c('b'), c('c')]); await s.flush(); d.commits.length = 0;
  s.set('reskin.components', [c('a'), c('b', 'new'), c('c')]); await s.flush();
  assert.deepEqual(d.commits.flat().map(o => o[2]), ['b']);
  d.commits.length = 0; s.set('reskin.components', [c('a'), c('b', 'new'), c('c')]); await s.flush(); assert.equal(d.commits.length, 0);
});

test('things without an id, or with the same one, aren’t lost', async () => {
  const d = disk(), s = await tab(d), list = [{ n: 1 }, c('a', 'x'), c('a', 'y'), { n: 2 }, { id: '', n: 3 }];
  s.set('reskin.saved', list); await s.flush();
  assert.deepEqual(await d.value('', 'reskin.saved'), list);
});

test('two tabs: neither removes or puts back what the other changed', async () => {
  const d = disk(), chan = []; const join = () => { const ch = { postMessage: data => chan.filter(x => x !== ch).forEach(x => x.onmessage({ data: plain(data) })) }; chan.push(ch); return ch; };
  const s0 = await tab(d); s0.set('reskin.components', [c('a'), c('b'), c('c')]); await s0.flush();
  const A = await tab(d, { channel: join() }), B = await tab(d, { channel: join() });
  const listA = plain(A.get('reskin.components')), listB = plain(B.get('reskin.components'));   // held in memory, as the app does
  A.set('reskin.components', [c('new'), ...listA.filter(x => x.id !== 'c').map(x => (x.id === 'a' ? c('a', 'edited in A') : x))]); await A.flush(); await tick();
  B.set('reskin.components', listB.map(x => (x.id === 'b' ? c('b', 'edited in B') : x))); await B.flush(); await tick();
  const end = await d.value('', 'reskin.components'), by = Object.fromEntries(end.map(x => [x.id, x.code]));
  assert.deepEqual(by, { new: 'new', a: 'edited in A', b: 'edited in B' });
  // reading again sees the other tab's work; another account's messages are ignored
  assert.equal(B.get('reskin.components').length, 3);
  const before = JSON.stringify(A.get('reskin.components')); chan[0].onmessage({ data: { owner: 'zed', rows: [['reskin.components', 'a']] } }); await tick();
  assert.equal(JSON.stringify(A.get('reskin.components')), before);
});

test('out of room: says so, keeps it in memory, and saves it once there’s room', async () => {
  const d = disk(300), s = await tab(d), told = []; s.onsave = t => told.push(plain(t));
  s.set('reskin.projects', [c('old', 'x'.repeat(150))]); await s.flush(); assert.deepEqual(told.pop(), { page: true });
  s.get('reskin.projects'); s.set('reskin.projects', [c('big', 'y'.repeat(200)), c('old', 'x'.repeat(150))]);
  assert.equal(await s.flush(), false); assert.equal(s.why, 'QuotaExceededError');
  assert.deepEqual(told.pop(), { page: false }); assert.ok(s.unsaved('reskin.projects', 'big') && !s.unsaved('reskin.projects', 'old') && s.waiting());
  assert.equal(ids(s.get('reskin.projects')), 'big,old'); assert.equal(ids(await d.value('', 'reskin.projects')), 'old', 'the disk is as it was');
  s.set('reskin.projects', s.get('reskin.projects').filter(x => x.id !== 'old'));   // deleting makes the room, and the rest follows
  assert.equal(await s.flush(), true); assert.deepEqual(told.pop(), { page: true });
  assert.equal(ids(await d.value('', 'reskin.projects')), 'big'); assert.ok(!s.waiting());
});

test('one thing that’s too big doesn’t stop other kinds, deletions or their records from being saved', async () => {
  const d = disk(400), s = await tab(d), told = {}; s.onsave = t => Object.assign(told, t);
  s.set('reskin.components', [c('a'), c('b')]); await s.flush(); s.get('reskin.components');
  s.set('reskin.projects', [c('huge', 'z'.repeat(1000))]); s.set('reskin.components', [c('a', 'edited')]); s.set('reskin.deleted', { b: 1 }); s.set('reskin.saved', [c('style')]);
  assert.equal(await s.flush(), false);
  assert.deepEqual(told, { page: false, components: true, styles: true });
  assert.deepEqual(await d.value('', 'reskin.components'), [c('a', 'edited')]); assert.deepEqual(await d.value('', 'reskin.deleted'), { b: 1 });
  assert.deepEqual(await d.value('', 'reskin.projects') || [], [], 'its place in the list may be kept, but not the project');
});

test('a project that’s too big doesn’t stop other projects, and what’s synced isn’t noted until it’s all kept', async () => {
  const d = disk(400), s = await tab(d), told = {}; s.onsave = t => Object.assign(told, t);
  s.set('reskin.projects', [c('huge', 'z'.repeat(1000)), c('small')]); s.set('reskin.syncedPages', { huge: 1, small: 1 }); s.set('reskin.currentProject', 'small');
  assert.equal(await s.flush(), false);
  assert.deepEqual(told, { page: false }); assert.ok(s.unsaved('reskin.projects', 'huge') && !s.unsaved('reskin.projects', 'small'));
  assert.equal(ids(await d.value('', 'reskin.projects')), 'small'); assert.equal(await d.value('', 'reskin.currentProject'), 'small');
  assert.equal(await d.value('', 'reskin.syncedPages'), null);
  d.room = Infinity; assert.equal(await s.flush(), true);
  assert.equal(ids(await d.value('', 'reskin.projects')), 'huge,small'); assert.deepEqual(await d.value('', 'reskin.syncedPages'), { huge: 1, small: 1 });
});

test('a change made while saving is saved too, and the last one wins', async () => {
  const d = disk(), s = await tab(d); let n = 0;
  d.before = async () => { if (!n++) s.set('reskin.currentProject', 'second'); await tick(); };
  s.set('reskin.currentProject', 'first');
  assert.equal(await s.flush(), true); assert.equal(await d.value('', 'reskin.currentProject'), 'second');
  // …also when the first save fails
  n = 0; d.before = async () => { if (!n++) { s.set('reskin.currentProject', 'fourth'); throw quota(); } };
  s.set('reskin.currentProject', 'third'); await s.flush(); await s.flush();
  assert.equal(await d.value('', 'reskin.currentProject'), 'fourth');
});

test('flush() never answers before it has tried what was set before it, even behind a save that fails', async () => {
  for (const wait of [0, 1, 2, 3, 5, 8]) {
    const d = disk(200), s = await tab(d);
    s.set('reskin.components', [c('a'), c('b')]); await s.flush(); s.get('reskin.components');
    d.before = () => tick();
    s.set('reskin.projects', [c('huge', 'z'.repeat(500))]); s.flush();   // can't be saved, and is being tried…
    for (let i = 0; i < wait; i++) await null;
    s.set('reskin.components', [c('a')]);   // …when something else is deleted
    assert.equal(await s.flush(), false);
    assert.ok(!s.unsaved('reskin.components', 'b')); assert.equal(ids(await d.value('', 'reskin.components')), 'a', 'really deleted');
  }
});

test('accounts are kept apart, and taking work over is all or nothing', async () => {
  const d = disk(), guest = await tab(d); guest.set('reskin.components', [c('g')]); guest.set('reskin.saved', [c('gs')]); await guest.flush();
  const ann = await tab(d, { owner: 'ann' }); assert.deepEqual(plain(ann.get('reskin.components', [])), []);
  ann.set('reskin.components', [c('a')]); await ann.flush();
  const take = { 'reskin.components': [c('a'), c('g')], 'reskin.saved': [c('gs')] };
  d.before = async () => { throw quota(); };
  assert.equal(await ann.takeOver('', take), false);
  assert.equal(ids(await d.value('', 'reskin.components')), 'g'); assert.equal(ids(await d.value('ann', 'reskin.components')), 'a');
  d.before = null; assert.equal(await ann.takeOver('', take), true);
  assert.equal(ids(await d.value('ann', 'reskin.components')), 'a,g'); assert.equal(ids(await d.value('ann', 'reskin.saved')), 'gs');
  assert.equal(await d.value('', 'reskin.components'), null); assert.deepEqual(Object.keys(await ann.peek('')), []);
});

const OLD = () => ({ 'reskin.owner': 'ann', 'reskin.theme': '"dark"', 'reskin.components': [c('g', 'guest', 1)], 'reskin.components@ann': [c('b', 'b', 2), c('a', 'a', 1)],
  'reskin.saved@ann': [c('s')], 'reskin.currentProject@ann': '"p"', 'reskin.synced@ann': { a: 1 }, 'reskin.projects@ben': [c('q', 'q', 1)] });

test('moving in: everyone’s work moves, in order, then the old copy goes and settings stay', async () => {
  const d = disk(), ls = settings(OLD()), s = await openStore({ ls, connect: async () => d });
  assert.equal(s.owner, 'ann'); assert.equal(ids(s.get('reskin.components')), 'b,a'); assert.equal(s.get('reskin.currentProject'), 'p'); assert.deepEqual(plain(s.get('reskin.synced')), { a: 1 });
  assert.equal(ids(await d.value('', 'reskin.components')), 'g'); assert.equal(ids(await d.value('ben', 'reskin.projects')), 'q');
  assert.deepEqual([...ls.m.keys()].sort(), ['reskin.db', 'reskin.owner', 'reskin.theme']); assert.equal(s.get('reskin.theme'), 'dark');
  const again = await openStore({ ls, connect: async () => d }); assert.equal(ids(again.get('reskin.components')), 'b,a');
});

test('a full localStorage can still move', async () => {
  const old = OLD(), used = Object.values(old).reduce((n, v) => n + (typeof v === 'string' ? v : JSON.stringify(v)).length, 0);
  const ls = settings(old, used), s = await openStore({ ls, connect: async () => disk() });
  assert.equal(ids(s.get('reskin.components')), 'b,a'); assert.equal(ls.getItem('reskin.db'), '1');
});

test('if the move fails or doesn’t read back right, everything stays where it was and still works', async () => {
  for (const spoil of [d => { d.before = async () => { throw quota(); }; }, d => { const load = d.load; d.load = async o => (await load(o)).map(([k, id, t]) => [k, id, id === 'a' ? t + ' ' : t]); }]) {
    const d = disk(), ls = settings(OLD()), was = JSON.stringify([...ls.m]); spoil(d);
    const s = await openStore({ ls, connect: async () => d });
    assert.equal(JSON.stringify([...ls.m]), was); assert.equal(ids(s.get('reskin.components')), 'b,a');
    s.set('reskin.components', [c('b', 'b', 2)]); s.set('reskin.currentProject', 'later'); await s.flush();   // carries on in localStorage
    assert.equal(ids(JSON.parse(ls.getItem('reskin.components@ann'))), 'b');
    // next time it works: localStorage is the true copy, and nothing half-moved comes back
    const d2 = disk(); d.m.forEach((v, k) => d2.m.set(k, v));
    const next = await openStore({ ls, connect: async () => d2 });
    assert.equal(ids(next.get('reskin.components')), 'b'); assert.equal(next.get('reskin.currentProject'), 'later');
  }
});

test('an older tab that saves to localStorage after the move: the newer edit of each thing is kept', async () => {
  const d = disk(), ls = settings(OLD()), s = await openStore({ ls, connect: async () => d });
  s.set('reskin.components', [c('b', 'new here', 9), c('a', 'a', 1)]); s.set('reskin.currentProject', 'here'); await s.flush();
  ls.setItem('reskin.components@ann', JSON.stringify([c('z', 'made there', 8), c('b', 'stale', 2), c('a', 'newer there', 7)])); ls.setItem('reskin.currentProject@ann', '"there"');
  const next = await openStore({ ls, connect: async () => d });
  assert.deepEqual(Object.fromEntries(plain(next.get('reskin.components')).map(x => [x.id, x.code])), { z: 'made there', b: 'new here', a: 'newer there' });
  assert.equal(next.get('reskin.currentProject'), 'here'); assert.equal(ls.getItem('reskin.components@ann'), null);
  // even if the note in localStorage that it has moved was cleared
  ls.m.delete('reskin.db'); ls.setItem('reskin.components@ann', JSON.stringify([c('b', 'stale', 2)]));
  assert.equal((await openStore({ ls, connect: async () => d })).get('reskin.components').length, 3);
});

test('an unreadable old value is left alone', async () => {
  const ls = settings({ 'reskin.components': '{broken', 'reskin.saved': [c('s')] }), d = disk();
  const s = await openStore({ ls, connect: async () => d });
  assert.equal(ids(s.get('reskin.saved')), 's'); assert.equal(ls.getItem('reskin.components'), '{broken');
});

test('no IndexedDB: uses localStorage, unless the work has already moved', async () => {
  const no = async () => { throw new Error('blocked'); };
  const ls = settings(OLD()), s = await openStore({ ls, connect: no });
  s.set('reskin.saved', [c('t'), c('s')]); assert.equal(await s.flush(), true);
  assert.equal(ids(JSON.parse(ls.getItem('reskin.saved@ann'))), 't,s');
  await openStore({ ls, connect: async () => disk() });
  await assert.rejects(openStore({ ls, connect: no }), /blocked/, 'never starts empty');
});

test('localStorage, when it’s all there is, also saves all or nothing', async () => {
  const ls = settings({ 'reskin.components': [c('a')], 'reskin.saved': [c('s')] }, 120), local = openLocal(ls), was = JSON.stringify([...ls.m].sort());
  await assert.rejects(local.commit([['', 'reskin.components', 'a', null], ['', 'reskin.saved', 'n', JSON.stringify(c('n', 'x'.repeat(200)))]]), { name: 'QuotaExceededError' });
  assert.equal(JSON.stringify([...ls.m].sort()), was);
});
