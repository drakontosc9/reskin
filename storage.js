/* Where your work is kept in this browser.
   Projects, components and saved styles live in IndexedDB (room for far more than localStorage's ~5 MB). They're read
   once, before the rest of Reskin starts, so store.get() can answer at once; changes are written in the background and
   store.flush() says whether they're really kept. Settings stay in localStorage.

   Each project, component and style is a row of its own: [owner, key, id] → JSON text, and the row with id '' holds the
   list's order (or the whole value, when it isn't a list). A tab only writes the rows it changed, so one tab can't wipe
   out what another one added. Where there's no IndexedDB (some private windows), the same rows are kept in localStorage.

   This file loads first and starts everything else (startReskin, called by index.html). */

// Work belongs to whoever is signed in; '' is signed-out work. The owner is fixed for the life of the page —
// cloud.js reloads to change it.
const OWNED = ['reskin.projects', 'reskin.currentProject', 'reskin.components', 'reskin.saved', 'reskin.synced', 'reskin.deleted', 'reskin.syncedPages', 'reskin.deletedPages'];
const LISTS = new Set(['reskin.projects', 'reskin.components', 'reskin.saved']);
const parseText = t => { try { return JSON.parse(t); } catch { return undefined; } };

// a value → its rows (id → text), and back (undefined when there's nothing)
function packRows(k, v) {
  const m = new Map();
  if (!LISTS.has(k) || !Array.isArray(v)) return m.set('', JSON.stringify(v === undefined ? null : v));
  const order = [];
  v.forEach((x, i) => {
    let id = x && typeof x.id === 'string' && x.id && !m.has(x.id) ? x.id : '#' + i;
    while (m.has(id)) id += '#';
    m.set(id, JSON.stringify(x === undefined ? null : x)); order.push(id);
  });
  return m.set('', JSON.stringify(order));
}
function unpackRows(k, m) {
  if (!m || !m.size) return undefined;
  if (!LISTS.has(k)) return parseText(m.get(''));
  const list = parseText(m.get('')), order = Array.isArray(list) ? list.filter(id => id !== '' && m.has(id)) : [], set = new Set(order);
  // what another tab added since this order was written comes first, like anything new
  return [...[...m.keys()].filter(id => id !== '' && !set.has(id)), ...order].map(id => parseText(m.get(id))).filter(x => x != null);
}
function rowsByKey(rows) {
  const all = new Map();
  rows.forEach(([k, id, text]) => { if (!all.has(k)) all.set(k, new Map()); all.get(k).set(id, text); });
  return all;
}

/* ---- the store ----
   backend: { load(owner) → [[key, id, text]], commit([[owner, key, id, text | null]]) — all of it or none of it }
   settings: localStorage (or something like it); channel: tells the other tabs which rows changed */
// if saving everything together fails: what makes room goes first, then each kind by itself, then each
// thing, so one that doesn't fit can't hold up the others. The note of what's synced only goes with everything it's about.
const SAVE_GROUPS = [
  r => r.text == null || r.k === 'reskin.deleted' || r.k === 'reskin.deletedPages',
  r => /^reskin\.(projects|currentProject|syncedPages)$/.test(r.k),
  r => /^reskin\.(components|synced)$/.test(r.k),
  () => true,
];
const SAVE_KIND = { 'reskin.projects': 'page', 'reskin.components': 'components', 'reskin.saved': 'styles' };
function makeStore({ backend, owner, rows, settings, channel = null }) {
  const now = rowsByKey(rows);   // key → rows, as they are now in this browser
  const base = new Map();        // key → rows this tab last read or wrote: what it changed is judged against these
  let pending = new Map(), writing = new Map(), failed = new Map(), running = null, queued = false;
  const name = (k, id) => k + '\n' + id;
  const keyRows = k => { if (!now.has(k)) now.set(k, new Map()); return now.get(k); };
  const put = (k, id, text) => {
    if (text == null) keyRows(k).delete(id); else keyRows(k).set(id, text);
    pending.set(name(k, id), { k, id, text });
    if (!queued) { queued = true; queueMicrotask(() => { queued = false; store.flush(); }); }
  };
  const ops = list => list.map(r => [owner, r.k, r.id, r.text]);
  // → the rows that couldn't be kept
  async function write(batch) {
    const all = [...batch.values()];
    try { await backend.commit(ops(all)); return []; } catch (e) { store.why = e && e.name || 'Error'; if (all.length < 2) return all; }
    let left = all; const lost = [];
    for (const is of SAVE_GROUPS) {
      const part = left.filter(is); left = left.filter(r => !part.includes(r));
      const save = async list => { try { await backend.commit(ops(list)); return true; } catch (e) { store.why = e && e.name || 'Error'; return false; } };
      if (!part.length || await save(part)) continue;
      const note = part.filter(r => r.text != null && /^reskin\.synced/.test(r.k)), before = lost.length;
      for (const r of part) if (!note.includes(r) && (part.length < 2 || !(await save([r])))) lost.push(r);
      if (note.length && (lost.length > before || !(await save(note)))) lost.push(...note);
    }
    return lost;
  }
  // goes on until everything has been tried, including what's changed meanwhile: flush() can rely on that
  async function run() {
    try { return await saveAll(); } finally { running = null; }
  }
  async function saveAll() {
    while (pending.size) {
      const batch = writing = pending; pending = new Map();
      const lost = await write(batch), gone = new Set(lost.map(r => name(r.k, r.id)));
      lost.forEach(r => { if (!pending.has(name(r.k, r.id))) pending.set(name(r.k, r.id), r); });   // unless it changed again meanwhile
      writing = new Map();
      const kept = [...batch.values()].filter(r => !gone.has(name(r.k, r.id)));
      kept.forEach(r => failed.delete(name(r.k, r.id))); lost.forEach(r => failed.set(name(r.k, r.id), r));
      if (channel && kept.length) channel.postMessage({ owner, rows: kept.map(r => [r.k, r.id]) });
      const told = {};
      batch.forEach(r => { const kind = SAVE_KIND[r.k]; if (kind) told[kind] = ![...failed.values()].some(f => SAVE_KIND[f.k] === kind); });
      if (store.onsave) store.onsave(told);
      // only what has just failed is left: it's tried again with the next change, or the next flush()
      if (lost.length && [...pending].every(([n, r]) => failed.get(n) === r)) return false;
    }
    return true;
  }
  if (channel) channel.onmessage = async e => {
    const d = e.data || {}; if (d.owner !== owner || !Array.isArray(d.rows)) return;
    let got; try { got = await backend.read(owner, d.rows); } catch { return; }
    got.forEach(([k, id, text]) => {
      if (pending.has(name(k, id)) || writing.has(name(k, id))) return;   // this tab has changed it too: its copy is the later one
      if (text == null) keyRows(k).delete(id); else keyRows(k).set(id, text);
    });
  };
  const store = {
    owner, onsave: null, why: '',
    get(k, d) {
      if (!OWNED.includes(k)) { try { const v = settings.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
      const m = now.get(k); base.set(k, new Map(m || []));
      const v = unpackRows(k, m); return v === undefined ? d : v;
    },
    // Settings: whether it was saved. Your work: always true here — it's kept for now, and flush() says if it's saved.
    set(k, v) {
      if (!OWNED.includes(k)) { try { settings.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
      const next = packRows(k, v), was = base.get(k) || new Map(), cur = keyRows(k);
      next.forEach((text, id) => { if (id === '' ? cur.get('') !== text : was.get(id) !== text) put(k, id, text); });
      was.forEach((_t, id) => { if (id !== '' && !next.has(id)) put(k, id, null); });   // only what this tab knew about
      base.set(k, next);
      return true;
    },
    // saves everything that's waiting → true when all of it is really kept
    async flush() {
      for (;;) {
        if (!running) { if (!pending.size) return true; running = run(); }
        if (!(await running)) return false;
      }
    },
    waiting: () => pending.size + writing.size > 0,
    unsaved: (k, id) => failed.has(name(k, id)),
    size() { let n = 0; now.forEach(m => m.forEach(t => { n += t.length; })); return n; },
    // what this browser keeps for someone else: { key: value }
    async peek(who) { const out = {}; rowsByKey(await backend.load(who)).forEach((m, k) => { out[k] = unpackRows(k, m); }); return out; },
    // takes these values over from someone else, in one step: either all of it moves, or nothing does. Reload after.
    async takeOver(from, values) {
      if (!(await this.flush())) return false;
      const theirs = await backend.load(from), list = [];
      Object.entries(values).forEach(([k, v]) => packRows(k, v).forEach((text, id) => list.push([owner, k, id, text])));
      theirs.forEach(([k, id]) => { if (k in values) list.push([from, k, id, null]); });
      try { await backend.commit(list); return true; } catch (e) { this.why = e && e.name || 'Error'; return false; }
    },
    // how much room the browser gives this site: { usage, quota }, or null when it won't say
    async room() { try { const { usage, quota } = await navigator.storage.estimate(); return quota ? { usage, quota } : null; } catch { return null; } },
  };
  return store;
}

/* ---- the two places rows can be kept ---- */
function openIdb(name = 'reskin') {
  const connect = () => new Promise((ok, no) => {
    const late = setTimeout(() => no(new Error('it took too long to open')), 10000), done = f => x => { clearTimeout(late); f(x); };
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('rows');
    r.onsuccess = done(() => { r.result.onversionchange = () => r.result.close(); ok(r.result); });
    r.onerror = done(() => no(r.error));
  });
  return connect().then(db => {
    const begin = async mode => {
      try { return db.transaction('rows', mode, { durability: 'strict' }); }
      catch (e) { if (e.name !== 'InvalidStateError') throw e; db = await connect(); return db.transaction('rows', mode, { durability: 'strict' }); }   // the browser closed it: open it again
    };
    const finish = (tx, value) => new Promise((ok, no) => {
      tx.oncomplete = () => ok(value()); tx.onabort = () => no(tx.error || new Error('not saved')); tx.onerror = () => {};
    });
    return {
      kind: 'idb', close: () => db.close(),
      async load(owner) {
        const tx = await begin('readonly'), range = IDBKeyRange.bound([owner], [owner, []]), s = tx.objectStore('rows'), keys = s.getAllKeys(range), vals = s.getAll(range);
        return finish(tx, () => keys.result.map(([, k, id], i) => [k, id, vals.result[i]]));
      },
      async read(owner, list) {
        const tx = await begin('readonly'), got = list.map(([k, id]) => tx.objectStore('rows').get([owner, k, id]));
        return finish(tx, () => list.map(([k, id], i) => [k, id, got[i].result]));
      },
      async commit(list) {
        const tx = await begin('readwrite'), s = tx.objectStore('rows'), end = finish(tx, () => true);
        try { list.forEach(([o, k, id, text]) => (text == null ? s.delete([o, k, id]) : s.put(text, [o, k, id]))); }
        catch (e) { end.catch(() => {}); try { tx.abort(); } catch {} throw e; }
        return end;
      },
    };
  });
}
function openLocal(ls) {
  const full = (owner, k) => (owner ? `${k}@${owner}` : k);
  const load = owner => OWNED.flatMap(k => { const v = parseText(ls.getItem(full(owner, k))); return v == null ? [] : [...packRows(k, v)].map(([id, text]) => [k, id, text]); });
  return {
    kind: 'local',
    owners: () => {
      const out = new Set();
      for (let i = 0; i < ls.length; i++) { const m = /^([^@]+)(?:@(.+))?$/.exec(ls.key(i)); if (m && OWNED.includes(m[1])) out.add(m[2] || ''); }
      return [...out];
    },
    load: async owner => load(owner),
    read: async (owner, list) => { const all = rowsByKey(load(owner)); return list.map(([k, id]) => [k, id, all.get(k) && all.get(k).get(id)]); },
    async commit(list) {
      const next = new Map(), was = new Map(), names = new Map();
      list.forEach(([o, k, id, text]) => {
        const f = full(o, k);
        if (!next.has(f)) { const v = parseText(ls.getItem(f)); was.set(f, ls.getItem(f)); names.set(f, k); next.set(f, v == null ? new Map() : packRows(k, v)); }
        if (text == null) next.get(f).delete(id); else next.get(f).set(id, text);
      });
      try {
        // removals first: they make the room
        [...next].map(([f, m]) => { const v = unpackRows(names.get(f), m); return [f, v === undefined ? null : JSON.stringify(v)]; })
          .sort((a, b) => ((a[1] || '').length - (was.get(a[0]) || '').length) - ((b[1] || '').length - (was.get(b[0]) || '').length))
          .forEach(([f, text]) => (text == null ? ls.removeItem(f) : ls.setItem(f, text)));
      } catch (e) {
        was.forEach((_t, f) => ls.removeItem(f));
        was.forEach((t, f) => { if (t != null) ls.setItem(f, t); });
        throw e;
      }
    },
  };
}

/* ---- moving in: what localStorage holds goes to IndexedDB (everyone's, not just whoever is signed in) ----
   One step, read back and compared before the old copy goes. Runs at every start: a tab still running an older Reskin
   may have saved something there since, and then the newer edit of each thing wins. Until the first move is finished
   (`settled`: a mark in IndexedDB itself), localStorage is the only true copy, and replaces whatever a move that was cut
   short left behind. */
const DONE = '~moved';   // no account has this id
async function moveIn(local, idb, ls, settled) {
  const seen = new Map(), list = [], age = x => (x && x.updated) || 0;
  for (const owner of local.owners()) {
    const old = rowsByKey(await local.load(owner)), have = rowsByKey(await idb.load(owner));
    old.forEach((m, k) => {
      const f = owner ? `${k}@${owner}` : k; seen.set(f, ls.getItem(f));
      const theirs = unpackRows(k, m);
      if (!settled && have.has(k)) { const next = packRows(k, theirs); have.get(k).forEach((_t, id) => { if (!next.has(id)) list.push([owner, k, id, null]); }); }
      if (!settled || !have.has(k)) return packRows(k, theirs).forEach((text, id) => list.push([owner, k, id, text]));
      if (!LISTS.has(k) || !Array.isArray(theirs)) return;   // IndexedDB's is the later one
      const mine = unpackRows(k, have.get(k)) || [], at = new Map(mine.map((x, i) => [x.id, i])), added = [];
      theirs.forEach(x => { const i = x && x.id != null ? at.get(x.id) : undefined; if (i === undefined) added.push(x); else if (age(x) > age(mine[i])) mine[i] = x; });
      packRows(k, [...added, ...mine]).forEach((text, id) => list.push([owner, k, id, text]));
    });
  }
  if (!list.length) { if (!settled) await idb.commit([[DONE, 'done', '', '1']]); return; }
  await idb.commit(list);
  for (const owner of new Set(list.map(x => x[0]))) {
    const got = rowsByKey(await idb.load(owner));
    for (const [o, k, id, text] of list) if (o === owner && ((got.get(k) && got.get(k).get(id)) ?? null) !== text) throw new Error('the copy didn’t match');
  }
  if (!settled) await idb.commit([[DONE, 'done', '', '1']]);
  seen.forEach((text, f) => { if (ls.getItem(f) === text) ls.removeItem(f); });   // unless an older tab just saved again: next time
}
// → a store. Throws only when the work is in IndexedDB and it can't be opened: starting empty would look like it's gone.
async function openStore({ ls, connect = openIdb, channel = null } = {}) {
  const MOVED = 'reskin.db', local = openLocal(ls), flag = () => { try { ls.setItem(MOVED, '1'); } catch {} };
  const owner = ls.getItem('reskin.owner') || '', moved = !!ls.getItem(MOVED);
  let backend, settled = false;
  try { backend = await connect(); settled = (await backend.load(DONE)).length > 0; } catch (e) { if (moved) throw e; backend = local; }
  if (backend !== local) {
    const go = async () => { settled = (await backend.load(DONE)).length > 0; await moveIn(local, backend, ls, settled); };   // another tab may have just finished
    try {
      await (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('reskin-move', go) : go());   // one tab at a time
      flag();
    } catch (e) {
      console.warn('[reskin] localStorage wasn’t moved:', e);
      // not moved in yet: carry on with the old place, where all of it still is — nothing new may go to IndexedDB
      if (!moved && !settled) { if (backend.close) backend.close(); backend = local; }
    }
  }
  return makeStore({ backend, owner, rows: await backend.load(owner), settings: ls, channel });
}

/* ---- start ---- */
let store = null;
async function startReskin(version, files) {
  window.RESKIN_VERSION = version;   // lazy loads (stories.js) reuse this cache-busting version
  let ls; try { ls = window.localStorage; ls.getItem('reskin.owner'); } catch { ls = null; }
  if (!ls) {   // storage is blocked altogether: works until the tab is closed
    const m = new Map();
    ls = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); throw new DOMException('Storage is blocked', 'SecurityError'); }, removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i], get length() { return m.size; } };
  }
  try {
    store = await openStore({ ls, channel: typeof BroadcastChannel === 'function' ? new BroadcastChannel('reskin-rows') : null });
  } catch (e) {
    console.error('[reskin] saved work could not be opened:', e);
    const d = document.createElement('dialog'); d.className = 'signin'; d.setAttribute('aria-labelledby', 'soTitle');
    d.innerHTML = '<h2 id="soTitle">Your saved work couldn’t be opened</h2><p class="si-sub">Nothing was deleted. Close Reskin’s other tabs, then try again. If that doesn’t help, restart your browser.</p><button type="button" class="primary si-send">Try again</button>';
    d.addEventListener('cancel', ev => ev.preventDefault());
    document.body.appendChild(d); d.showModal();
    d.querySelector('button').onclick = () => location.reload();
    return;
  }
  // in order, one after the other, as if they were written here
  // the last one in (or failing to load) says everything that can be here is: only then is your last project opened
  files.forEach((f, i) => { const s = document.createElement('script'); s.src = `${f}.js?v=${version}`; s.async = false; if (i === files.length - 1) s.onload = s.onerror = () => dispatchEvent(new Event('reskin:ready')); document.body.appendChild(s); });
}
