/* Reskin cloud: optional Supabase accounts + sync.
   Off until config.js has supabaseUrl + supabaseAnonKey. Then: sign in with Google (when switched on in Supabase) or an emailed link,
   and projects / components sync to the tables in supabase/schema.sql. Everything keeps
   working without an account (saved in this browser). */

/* Two copies of a list (components, or projects) → one. The newer edit of each thing wins.
   synced:  { id: edit time } at the last sync — missing from the account and unchanged since → deleted on another device
   deleted: { id: edit time } removed here, not yet removed from the account — an edit made elsewhere since brings it back
   complete: false when the account's list may be cut short, so nothing counts as deleted */
const editedAt = x => (x && x.updated) || 0;
const mergeComponents = (local, rows, ...rest) => mergeCopies(local, rows.map(r => ({ ...r.data, id: r.id, collection: r.collection })), ...rest);
function mergeCopies(local, remote, synced, deleted, complete) {
  const cloud = new Map(remote.map(r => [r.id, r])), list = [];
  for (const l of local) {
    const r = cloud.get(l.id); cloud.delete(l.id);
    if (r) list.push(editedAt(r) >= editedAt(l) ? r : l);
    else if (!complete || synced[l.id] !== editedAt(l)) list.push(l);
  }
  for (const r of cloud.values()) if (!(r.id in deleted) || editedAt(r) > deleted[r.id]) list.push(r);
  return list;
}
// by id: the newer one, or the first list's when they're the same age
function newestById(a, b) {
  const m = new Map(a.map(x => [x.id, x]));
  b.forEach(x => { const y = m.get(x.id); if (!y || editedAt(x) > editedAt(y)) m.set(x.id, x); });
  return [...m.values()];
}

/* Everything this browser keeps for whoever is using it, as one file they can keep. Pure, so it can be tested. */
function buildExport(work, who, now = new Date()) {
  const list = k => (Array.isArray(work[k]) ? work[k] : []);
  const projects = list('projects'), components = list('components'), styles = list('styles');
  return { app: 'Reskin', format: 1, exportedAt: now.toISOString(), account: who || null,
    counts: { projects: projects.length, components: components.length, styles: styles.length }, projects, components, styles };
}
const exportName = (now = new Date()) => `reskin-export-${now.toISOString().slice(0, 10)}.json`;

/* Work made while signed out stays apart from every account until its owner says to add it. */
async function signedOutWork() {
  const w = await store.peek('');
  return { all: w, pages: (w['reskin.projects'] || []).filter(p => !(p.untouched && p.srcText === SAMPLE)).length,
    components: (w['reskin.components'] || []).length, styles: (w['reskin.saved'] || []).length };
}
// All of it moves, or none of it does (storage.js, takeOver) → whether it moved.
async function moveSignedOutWork(work) {
  await store.flush();
  const mine = await store.peek(store.owner);
  const join = {
    'reskin.projects': (x, y) => newestById(x || [], y).sort((p, q) => editedAt(q) - editedAt(p)),
    'reskin.components': (x, y) => newestById(x || [], y),
    'reskin.saved': (x, y) => newestById(x || [], y),
    'reskin.currentProject': (x, y) => x || y,
  };
  const values = {};
  for (const k in join) if (work[k] != null) values[k] = join[k](mine[k], work[k]);
  return store.takeOver('', values);
}

const Cloud = (() => {
  const cfg = window.RESKIN_CONFIG || {};
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  let sb = null, user = null, started = '', timer = null, compTimer = null, queue = Promise.resolve();
  const dirty = new Map();   // pages waiting to be sent
  let known = new Map(comps.list.map(c => [c.id, editedAt(c)]));
  // what's on this page belongs to store.owner: never send it as anyone else
  let gone = false;   // the account has been deleted: nothing more goes to it
  const mine = uid => !gone && !!(sb && user && user.id === uid && store.owner === uid);

  function exportData() {
    const data = buildExport({ projects: store.get('reskin.projects', []), components: store.get('reskin.components', []), styles: store.get('reskin.saved', []) }, user && user.email);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = exportName(); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Saved ${data.counts.projects} projects, ${data.counts.components} components and ${data.counts.styles} styles to a file`, 4000);
  }
  // this browser's copy of the open account's work (or the signed-out work)
  async function clearLocal() {
    for (const k of OWNED) { store.get(k, null); store.set(k, LISTS.has(k) ? [] : (k.endsWith('Pages') || k === 'reskin.synced' || k === 'reskin.deleted') ? {} : null); }
    await store.flush();
  }
  // "Your data": export (always) and delete account (signed in). In-page, like the sign-in sheet.
  function yourData() {
    let d = document.getElementById('yourdata');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'yourdata'; d.className = 'signin'; d.setAttribute('aria-labelledby', 'ydTitle');
      document.body.appendChild(d);
      d.addEventListener('click', e => { if (e.target === d) d.close(); });
    }
    const n = { p: store.get('reskin.projects', []).length, c: store.get('reskin.components', []).length };
    d.innerHTML = `
      <button type="button" class="si-x icon" aria-label="Close">✕</button>
      <div class="si-step" data-step="main">
        <h2 id="ydTitle">Your data</h2>
        <p class="si-sub">${user ? 'Your work is kept in this browser and in your account.' : 'Your work is kept in this browser only.'} See the <a href="privacy.html">privacy page</a> for the details.</p>
        <div class="si-row"><button type="button" class="primary yd-export">Export my data</button>${user ? '<button type="button" class="ghost si-danger yd-del">Delete my account…</button>' : ''}</div>
        <p class="si-fine" style="text-align:left">Export saves your projects, components and saved styles as one file.</p>
      </div>
      <div class="si-step" data-step="confirm" hidden>
        <h2>Delete your account?</h2>
        <p class="si-sub">This permanently deletes your account and everything synced to it. It can’t be undone. This browser has ${n.p} project${n.p === 1 ? '' : 's'} and ${n.c} component${n.c === 1 ? '' : 's'}.</p>
        <label class="si-check"><input type="checkbox" class="yd-local" checked> Also remove this browser’s copy of that work</label>
        <p class="si-err yd-err" role="alert" hidden></p>
        <div class="si-row"><button type="button" class="ghost yd-back">Keep my account</button><button type="button" class="ghost yd-save">Export first</button><button type="button" class="primary si-danger-fill yd-go">Delete forever</button></div>
      </div>
      <div class="si-step" data-step="done" hidden>
        <h2>Your account is deleted</h2>
        <p class="si-sub yd-doneText">Everything synced to your account has been removed.</p>
        <div class="si-row"><button type="button" class="primary yd-done">Done</button></div>
      </div>`;
    const q = sel => d.querySelector(sel), show = step => d.querySelectorAll('.si-step').forEach(s => { s.hidden = s.dataset.step !== step; });
    q('.si-x').onclick = () => d.close();
    q('.yd-export').onclick = exportData;
    if (user) {
      q('.yd-del').onclick = () => show('confirm');
      q('.yd-back').onclick = () => show('main');
      q('.yd-save').onclick = exportData;
      q('.yd-go').onclick = async () => {
        const go = q('.yd-go'), err = q('.yd-err'), wipe = q('.yd-local').checked; go.disabled = true; go.textContent = 'Deleting…'; err.hidden = true;
        clearTimeout(timer); clearTimeout(compTimer); dirty.clear();
        const { error } = await sb.rpc('delete_my_account');
        if (error) {
          go.disabled = false; go.textContent = 'Delete forever';
          const missing = error.code === 'PGRST202' || /could not find the function|does not exist/i.test(error.message || '');
          err.textContent = missing ? 'Deleting isn’t set up on this Reskin yet (its delete_my_account function is missing), so nothing was deleted. Please write to us and we’ll do it for you.' : `Couldn’t delete your account: ${error.message}. Nothing was deleted.`;
          err.hidden = false; return;
        }
        gone = true;
        if (wipe) { try { await clearLocal(); } catch {} }
        q('.yd-doneText').textContent = wipe ? 'Everything synced to your account and this browser’s copy of it has been removed.' : 'Everything synced to your account has been removed. A copy of your work is still in this browser.';
        show('done'); q('.yd-done').focus();
        const out = () => sb.auth.signOut({ scope: 'local' }).catch(() => {});   // the account is gone, so only this browser needs to forget it
        q('.yd-done').onclick = () => d.close();
        d.addEventListener('close', out, { once: true });
      };
    }
    if (!d.open) d.showModal();
    q('.yd-export').focus();
  }

  function widget() {
    let w = document.getElementById('acct');
    if (!w) { w = document.createElement('div'); w.id = 'acct'; w.className = 'acct'; document.querySelector('.top').appendChild(w); }
    if (!enabled) {
      w.innerHTML = `<span class="dot"></span><span title="Add your Supabase details to config.js to sign in and save across devices">Saved in this browser</span><button class="ghost" id="acctData">Your data</button>`;
      document.getElementById('acctData').onclick = yourData;
    } else if (!user) {
      w.innerHTML = `<span class="dot"></span><button class="ghost" id="acctIn">Sign in to save</button><button class="ghost" id="acctData">Your data</button>`;
      document.getElementById('acctData').onclick = yourData;
      document.getElementById('acctIn').onclick = () => signIn();
    } else {
      w.innerHTML = `<span class="dot on"></span><span title="Your projects and components sync to your account">${esc(user.email || 'Signed in')}</span>${store.get('reskin.proAccount', false) ? '<span class="pro-tag" title="This account has Pro">Pro</span>' : ''}<button class="ghost" id="acctData">Your data</button><button class="ghost" id="acctOut">Sign out</button>`;
      document.getElementById('acctData').onclick = yourData;
      document.getElementById('acctOut').onclick = signOut;
    }
  }

  async function init() {
    widget();
    if (!enabled) return;
    try {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2.45.4');
      sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
      const { data, error } = await sb.auth.getSession();
      if (data.session || !error) setUser(data.session);   // an error (offline) doesn't mean signed out
      sb.auth.onAuthStateChange((e, session) => { if (session || e === 'SIGNED_OUT') setUser(session); });
      const bad = returnedWithError(); if (bad && !user) signIn('That didn’t sign you in: ' + bad);
    } catch (e) { console.warn('[reskin] Supabase not available:', e); }
  }

  function setUser(session) {
    user = session ? session.user : null; widget();
    const id = user ? user.id : '';
    if (id !== store.owner) return switchOwner(id);
    if (id && started !== id) { started = id; start(id); }
  }
  // Someone else's work: start the page again, so nothing of the last person's (open page, Undo, inspector) is left in it.
  async function switchOwner(id) {
    clearTimeout(timer); clearTimeout(compTimer);
    await Promise.race([store.flush(), new Promise(r => setTimeout(r, 4000))]);   // the last person's work, under their own name
    try {
      if (id) { localStorage.setItem('reskin.owner', id); store.set('reskin.offerWork', id); } else localStorage.removeItem('reskin.owner');
    } catch { return toast('This browser’s storage is full, so your account’s work can’t open here. Remove something from the Library, then reload.', 8000); }
    location.reload();
  }
  async function signOut() {
    const b = document.getElementById('acctOut'); b.disabled = true;
    clearTimeout(timer); clearTimeout(compTimer);
    if (user) await Promise.race([send(user.id), new Promise(r => setTimeout(r, 4000))]);   // anything left is sent next time they sign in
    const { error } = await sb.auth.signOut();
    if (error) { b.disabled = false; toast(`Couldn’t sign out: ${error.message}`, 5000); }
  }
  async function start(uid) {
    if (store.get('reskin.offerWork', '') === uid) try {   // a failed read must not stop the account syncing
      const w = await signedOutWork(), any = w.pages + w.components + w.styles;
      const add = any ? await askToAdd(w) : false;
      if (add === true) {
        if (await moveSignedOutWork(w.all)) { store.set('reskin.offerWork', ''); return location.reload(); }
        toast('That couldn’t be added to your account, so nothing was moved. It’s safe: you’ll see it when you’re signed out. Reskin will ask again next time.', 9000);
      }
      if (add === false) store.set('reskin.offerWork', '');   // closed without choosing (null): ask again next time
    } catch (e) { console.warn('[reskin] couldn’t look at your signed-out work:', e); }
    pull(uid); checkPro(uid);
  }
  // Pro by account: a row in pro_accounts with this account's email (supabase/migrations, ..._pro_accounts.sql).
  // Row level security lets each account see only its own row, so no list of Pro emails is ever sent to the page.
  async function checkPro(uid) {
    let data, error; try { ({ data, error } = await sb.from('pro_accounts').select('email')); } catch (e) { return; }
    if (error || !mine(uid)) return;   // no table yet, or offline: leave it as it was
    const pro = !!(data && data.length), was = !!store.get('reskin.proAccount', false);
    if (pro === was) return;
    store.set('reskin.proAccount', pro); widget();
    pushToast({ text: pro ? 'Pro is on for this account. Reload to unlock motion levels 3 and 4.' : 'This account no longer has Pro.', more: [{ label: 'Reload', run: () => location.reload() }], ms: 12000 });
  }
  function askToAdd(w) {
    const n = (k, one) => w[k] ? [`${w[k]} ${one}${w[k] > 1 ? 's' : ''}`] : [];
    const what = [...n('pages', 'page'), ...n('components', 'component'), ...n('styles', 'saved style')].join(', ');
    return new Promise(done => {
      const d = document.createElement('dialog'); d.className = 'signin'; d.setAttribute('aria-labelledby', 'addTitle');
      d.innerHTML = `<h2 id="addTitle">Add this browser’s work to your account?</h2>
        <p class="si-sub">Made while signed out: ${what}. If someone else made it, keep it separate. Saved styles stay in this browser; pages and components sync.</p>
        <div class="si-row"><button type="button" class="ghost" data-add="">Keep it separate</button><button type="button" class="primary" data-add="1">Add to my account</button></div>`;
      let pick = null;
      d.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { pick = !!b.dataset.add; d.close(); });
      d.addEventListener('close', () => { d.remove(); done(pick); }, { once: true });
      document.body.appendChild(d); d.showModal();
    });
  }

  // which ways in the project allows (Google shows up here by itself once it's switched on in Supabase)
  let ways = null;
  async function signInWays() {
    if (ways) return ways;
    try {
      const r = await fetch(cfg.supabaseUrl + '/auth/v1/settings', { headers: { apikey: cfg.supabaseAnonKey } });
      const d = await r.json(); ways = { google: !!(d.external && d.external.google) };
    } catch { ways = { google: false }; }
    return ways;
  }
  const back = () => location.origin + location.pathname;
  const G_MARK = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  // the sign-in sheet: Google (when it's on), or a link by email. Esc, ✕ or a click outside closes it.
  async function signIn(note) {
    if (!note && !await Agree.ask()) return;   // an account comes with the terms (agree.js)
    let d = document.getElementById('signin');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'signin'; d.className = 'signin'; d.setAttribute('aria-labelledby', 'siTitle');
      document.body.appendChild(d);
      d.addEventListener('click', e => { if (e.target === d) d.close(); });   // the backdrop
    }
    const w = await signInWays();
    d.innerHTML = `
      <button type="button" class="si-x icon" aria-label="Close">✕</button>
      <div class="si-step" data-step="pick">
        <h2 id="siTitle">Sign in to Reskin</h2>
        <p class="si-sub">Keep your pages and components on every device. Everything still works without an account.</p>
        ${note ? `<p class="si-err" role="alert">${esc(note)}</p>` : ''}
        ${w.google ? `<button type="button" class="si-google">${G_MARK}<span>Continue with Google</span></button><div class="si-or"><span>or</span></div>` : ''}
        <form class="si-form" novalidate>
          <label for="siEmail">Email</label>
          <input id="siEmail" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" aria-describedby="siErr" required>
          <p class="si-err" id="siErr" role="alert" hidden></p>
          <button type="submit" class="primary si-send">Email me a sign-in link</button>
          <p class="si-fine">No password. We’ll email you a link that signs you in.</p>
        </form>
      </div>
      <div class="si-step" data-step="sent" hidden>
        <div class="si-mail" aria-hidden="true">${ic('mail')}</div>
        <h2>Check your email</h2>
        <p class="si-sub">We sent a sign-in link to <b class="si-to"></b>. Open it on this device and you’re in.</p>
        <p class="si-err" id="siErr2" role="alert" hidden></p>
        <div class="si-row"><button type="button" class="ghost si-again">Use a different email</button><button type="button" class="ghost si-resend" disabled>Send again</button></div>
      </div>`;
    const q = sel => d.querySelector(sel);
    const err = (id, msg) => { const e = q('#' + id); e.textContent = msg || ''; e.hidden = !msg; };
    q('.si-x').onclick = () => d.close();
    if (w.google) q('.si-google').onclick = async () => {
      const b = q('.si-google'); b.disabled = true; b.querySelector('span').textContent = 'Opening Google…';
      // your work is saved in this browser, so leaving the page for Google loses nothing
      const error = await ask(() => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back() } }));
      if (error) { b.disabled = false; b.querySelector('span').textContent = 'Continue with Google'; err('siErr', `Google sign-in didn’t start: ${error.message}`); }
    };
    let to = '', cool = 0;
    // the sign-in module may not have loaded (offline, blocked host): say so, never throw, never leave a button stuck
    const ask = async f => { if (!sb) return { message: 'Sign-in isn’t available right now. Try again later.' }; try { return (await f()).error; } catch (e) { return { message: e.message || 'Something went wrong' }; } };
    const send = async () => {
      const error = await ask(() => sb.auth.signInWithOtp({ email: to, options: { emailRedirectTo: back() } }));
      if (error) return error;
      // sending again waits 30 s (Supabase limits how often a link can be sent)
      const r = q('.si-resend'); let n = 30; r.disabled = true; r.textContent = 'Send again (30)'; clearInterval(cool);
      cool = setInterval(() => { n--; r.textContent = n > 0 ? `Send again (${n})` : 'Send again'; if (n <= 0) { clearInterval(cool); r.disabled = false; } }, 1000);
      return null;
    };
    q('.si-form').onsubmit = async e => {
      e.preventDefault();
      const input = q('#siEmail'), v = input.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { err('siErr', 'That doesn’t look like an email address.'); input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
      input.removeAttribute('aria-invalid'); err('siErr', '');
      const b = q('.si-send'); b.disabled = true; b.textContent = 'Sending…'; to = v;
      let error; try { error = await send(); } finally { b.disabled = false; b.textContent = 'Email me a sign-in link'; }
      if (error) return err('siErr', `Couldn’t send the link: ${error.message}`);
      q('.si-to').textContent = to; q('[data-step="pick"]').hidden = true; q('[data-step="sent"]').hidden = false; q('.si-again').focus();
    };
    q('.si-again').onclick = () => { q('[data-step="sent"]').hidden = true; q('[data-step="pick"]').hidden = false; q('#siEmail').focus(); };
    q('.si-resend').onclick = async () => { const error = await send(); err('siErr2', error ? `Couldn’t send it again: ${error.message}` : ''); if (!error) toast('Sent again — check your email'); };
    d.addEventListener('close', () => clearInterval(cool), { once: true });
    if (!d.open) d.showModal();
    (w.google ? q('.si-google') : q('#siEmail')).focus();
  }
  // back from Google (or an expired link) with an error in the address: say so in the sheet, and tidy the address
  function returnedWithError() {
    const p = new URLSearchParams(location.search.slice(1) + '&' + location.hash.replace(/^#/, ''));
    const msg = p.get('error_description'); if (!msg) return null;
    history.replaceState(null, '', location.pathname);
    return msg;
  }

  // cloud → this browser (the newer copy wins), then send anything newer here
  async function pull(uid) {
    try {
      const [{ data: ps, error: e1 }, { data: cs, error: e2 }] = await Promise.all([
        sb.from('projects').select('id,name,data,updated_at'),
        sb.from('components').select('id,collection,data'),
      ]);
      if (e1 || e2) throw e1 || e2;
      await B.opening;                 // your last project is still being opened
      if (B.away) await B.away.done;   // another project is loaded for a moment
      if (!mine(uid)) return;
      const remote = (ps || []).map(r => ({ ...r.data, id: r.id })), at = new Map(remote.map(p => [p.id, editedAt(p)]));
      const now = B.project, local = store.get('reskin.projects', []).map(p => (now && p.id === now.id && editedAt(now) > editedAt(p) ? now : p));   // the open one may hold changes there was no room to save
      const all = mergeCopies(local, remote, store.get('reskin.syncedPages', {}), store.get('reskin.deletedPages', {}), (ps || []).length < 1000).sort((p, q) => editedAt(q) - editedAt(p));
      store.set('reskin.projects', all);
      const here = new Set(all.map(p => p.id));
      store.set('reskin.deletedPages', Object.fromEntries(Object.entries(store.get('reskin.deletedPages', {})).filter(([id]) => !here.has(id))));
      store.set('reskin.syncedPages', Object.fromEntries(at));
      if (now && !here.has(now.id) && local.some(p => p.id === now.id)) {   // deleted on another device while it's open here
        await closeProject(); if (!mine(uid)) return;
        if (state.view === 'studio') setView('all');
        pushToast({ text: `“${now.name}” was deleted on another device`, more: [{ label: 'Keep it', run: () => restoreProject(now, 0, true) }], ms: 20000, loud: true });
      }
      all.filter(p => !p.untouched && (!at.has(p.id) || editedAt(p) > at.get(p.id))).forEach(p => dirty.set(p.id, p));
      const open = B.project && all.find(p => p.id === B.project.id), newer = !!open && editedAt(open) > editedAt(B.project);
      if (newer) {   // edited on another device since it was opened here
        const was = B.project, shown = $('src').value === was.srcText;   // (not when another site has been pasted in)
        B.project = open; B.sel = null; B.wizard = null;   // first, so nothing saves the older copy over it
        // its page or the site's link changed too: without reading it again, the old ones would be saved back
        if (shown && (open.srcText !== was.srcText || (open.base || '') !== (was.base || ''))) {
          HIST.id = null;   // Undo was for the old page
          if (!await away(`Opening the newer copy of “${open.name}”…`, () => readProject(open))) {
            await closeProject();
            if (state.view === 'studio') setView('all');
            toast(`The newer copy of “${open.name}” couldn’t be opened. It’s safe in your Library.`, 8000);
          }
          if (!mine(uid)) return;
        }
      }

      noteDeleted(comps.list);
      const list = mergeComponents(comps.list, cs || [], store.get('reskin.synced', {}), store.get('reskin.deleted', {}), (cs || []).length < 1000);   // Supabase sends at most 1000 rows
      const back = new Set(list.map(c => c.id));   // removed here but edited elsewhere since: it's back, so don't delete it
      store.set('reskin.deleted', Object.fromEntries(Object.entries(store.get('reskin.deleted', {})).filter(([id]) => !back.has(id))));
      comps.list = list; markComponents(list); known = new Map(list.map(c => [c.id, editedAt(c)]));
      store.set('reskin.components', list);
      store.set('reskin.synced', Object.fromEntries((cs || []).map(r => [r.id, editedAt(r.data)])));
      if (state.view === 'library') renderLibrary(); else if (newer && state.view === 'studio') renderStudio(); else if (state.view === 'studio') renderGrid();
      updateSavedCount();
      const kept = await store.flush(), sent = await send(uid);
      if (!mine(uid)) return;
      if (!kept) toast('Your account is loaded, but this browser is too full to keep a copy', 6000);
      else if (sent) toast('Synced with your account');
    } catch (e) { if (mine(uid)) toast(`Sync failed: ${e.message || e}`, 5000); }
  }

  async function sendDeleted(table, deleted, synced, what) {
    const gone = Object.keys(store.get(deleted, {})); if (!gone.length) return;
    const { error } = await sb.from(table).delete().in('id', gone);
    if (error) throw new Error(`Couldn’t remove ${what} from your account: ${error.message}`);
    const del = store.get(deleted, {}), sy = store.get(synced, {});
    gone.forEach(id => { delete del[id]; delete sy[id]; });
    store.set(synced, sy); store.set(deleted, del);
  }
  // one send at a time, so a delete and an Undo can't overtake each other
  function send(uid) {
    const run = async () => {
      if (!mine(uid)) return false;
      const pages = [...dirty.values()]; dirty.clear();
      if (pages.length) {
        const times = pages.map(p => [p.id, editedAt(p)]);
        const { error } = await sb.from('projects').upsert(pages.map(p => ({ id: p.id, name: p.name, data: p, updated_at: new Date().toISOString() })), { onConflict: 'user_id,id' });
        if (error) { pages.forEach(p => { if (!dirty.has(p.id)) dirty.set(p.id, p); }); throw new Error(`Couldn’t save to your account: ${error.message}`); }
        store.set('reskin.syncedPages', { ...store.get('reskin.syncedPages', {}), ...Object.fromEntries(times) });
      }
      if (!mine(uid)) return false;
      await sendDeleted('projects', 'reskin.deletedPages', 'reskin.syncedPages', 'projects');
      if (!mine(uid)) return false;
      const synced = store.get('reskin.synced', {});
      const rows = comps.list.filter(c => synced[c.id] !== editedAt(c)).map(c => ({ id: c.id, collection: c.collection || 'My kit', data: c, updated_at: new Date().toISOString() }));
      if (rows.length) {
        const times = rows.map(r => [r.id, editedAt(r.data)]);
        const { error } = await sb.from('components').upsert(rows, { onConflict: 'user_id,id' });
        if (error) throw new Error(`Couldn’t save components: ${error.message}`);
        store.set('reskin.synced', { ...store.get('reskin.synced', {}), ...Object.fromEntries(times) });
      }
      if (!mine(uid)) return false;
      await sendDeleted('components', 'reskin.deleted', 'reskin.synced', 'components');
      return true;
    };
    queue = queue.then(run).catch(e => { toast(e.message, 5000); return false; });
    return queue;
  }

  // remembered until the account has removed it too, so it can't come back from there
  function removeProject(p) {
    dirty.delete(p.id);
    if (!store.owner) return;
    store.set('reskin.deletedPages', { ...store.get('reskin.deletedPages', {}), [p.id]: editedAt(p) });
    if (!user || !mine(user.id)) return;
    const uid = user.id; clearTimeout(timer); timer = setTimeout(() => send(uid), 800);
  }
  function saveProject(p) {
    if (store.owner) {   // Undo, or an edit since: it isn't deleted any more, and counts as new to the account
      const del = store.get('reskin.deletedPages', {}), sy = store.get('reskin.syncedPages', {});
      if (p.id in del) { delete del[p.id]; delete sy[p.id]; store.set('reskin.deletedPages', del); store.set('reskin.syncedPages', sy); }
    }
    if (!user || !mine(user.id)) return;   // pull() sends it at the next sign-in
    dirty.set(p.id, p);
    const uid = user.id; clearTimeout(timer); timer = setTimeout(() => send(uid), 800);
  }

  // what was removed here since last time (kept until the account has removed it too); Undo takes it off the list
  function noteDeleted(list) {
    if (!store.owner) return;
    const del = store.get('reskin.deleted', {}), synced = store.get('reskin.synced', {}), now = new Map(list.map(c => [c.id, editedAt(c)]));
    let changed = false;
    known.forEach((t, id) => { if (!now.has(id)) { del[id] = t; changed = true; } });
    now.forEach((t, id) => { if (!known.has(id) && (id in del || id in synced)) { delete del[id]; delete synced[id]; changed = true; } });
    if (changed) { store.set('reskin.deleted', del); store.set('reskin.synced', synced); }
    known = now;
  }
  function syncComponents(list) {
    noteDeleted(list);
    if (!user || !mine(user.id)) return;
    const uid = user.id; clearTimeout(compTimer); compTimer = setTimeout(() => send(uid), 800);
  }

  // the browser extension saved something to the account while Reskin is open here. The message only says which one:
  // what it is comes from the account itself.
  addEventListener('message', async e => {
    const id = e.source === window && e.data && e.data.rkAdded, uid = user && user.id;
    if (typeof id !== 'string' || !mine(uid)) return;
    const { data } = await sb.from('components').select('id,collection,data').eq('id', id);
    if (!data || !data[0] || !mine(uid) || comps.list.some(c => c.id === id)) return;   // not there yet: the next sync brings it
    const c = { ...data[0].data, id, collection: data[0].collection };
    comps.list.unshift(c); compMarks.set(id, compMark(c)); comps.save();
    store.set('reskin.synced', { ...store.get('reskin.synced', {}), [id]: editedAt(c) });   // after save(): it's already in the account
    updateSavedCount();
    if (state.view === 'studio') renderEditorWs(); else if (state.view === 'library' && !LIB.detail && !LIB.draft) renderLibrary();
    toast(`“${c.name}” is in your Library`);
  });

  init();
  return { saveProject, removeProject, syncComponents, exportData, get user() { return user; }, enabled };
})();
window.Cloud = Cloud;
