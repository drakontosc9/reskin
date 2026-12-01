/* The Reskin button starts the picker on the page you're on; what you click is saved to your account's components
   (the same table cloud.js syncs). It has access to a page only after you press the button there (activeTab). */
if (globalThis.importScripts) importScripts('config.js');   // Chrome's service worker; Firefox loads it from the manifest
const SITE = chrome.runtime.getManifest().host_permissions[0], HOME = SITE.slice(0, -1);
const wait = ms => new Promise(r => setTimeout(r, ms));
const fresh = s => !!s && s.expires * 1000 > Date.now() + 5000;

chrome.action.onClicked.addListener(async tab => {
  try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['part.js', 'pick.js'] }); }
  catch {   // the browser's own pages, its extension store, a PDF…
    chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    chrome.action.setTitle({ tabId: tab.id, title: 'The browser doesn’t let extensions read this page. Try another one.' });
  }
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if ('session' in m && sender.origin === new URL(HOME).origin) chrome.storage.session.set({ session: m.session });
  if (m.save) { save(m.save).then(reply, e => reply({ error: e.message })); return true; }   // answered later
});

// what a Reskin tab says: a session, null (signed out), or undefined (no answer)
function ask(tabId) {
  const said = chrome.scripting.executeScript({ target: { tabId }, files: ['config.js', 'site.js'] }).then(r => r[0].result, () => undefined);
  return Promise.race([said, wait(3000)]);   // a sleeping tab may never answer
}
async function session() {
  for (const t of await chrome.tabs.query({ url: SITE, discarded: false })) {
    const s = await ask(t.id);
    if (s === null || fresh(s)) return s;
  }
  const { session: kept } = await chrome.storage.session.get('session');
  if (fresh(kept)) return kept;
  // the token lasts an hour, and only Reskin can renew it: open it in the background for a moment
  const tab = await chrome.tabs.create({ url: HOME, active: false });
  try {
    for (const end = Date.now() + 20000; Date.now() < end; await wait(400)) {
      const s = await ask(tab.id);
      if (s === null || fresh(s)) return s;
    }
  } finally { chrome.tabs.remove(tab.id).catch(() => {}); }
  throw new Error('Reskin didn’t answer. Check your connection.');
}

async function save({ id, html, name, kind, w, h, from }) {
  const s = await session();
  if (!s) return { signedOut: true };
  const now = Date.now();
  const item = { id, name: name.toWellFormed(), source: from, kind: 'html', code: html.toWellFormed(), collection: 'My kit', created: now, updated: now, saved: { w, h, kind } };   // as saveGrabbed (grab.js) makes it
  let r;
  try {
    r = await fetch(`${RESKIN_CONFIG.supabaseUrl}/rest/v1/components?on_conflict=user_id,id`, {   // with its id, trying again can't save it twice
      method: 'POST',
      headers: { apikey: RESKIN_CONFIG.supabaseAnonKey, Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id, collection: item.collection, data: item, updated_at: new Date(now).toISOString() }),
    });
  } catch { throw new Error('Your account couldn’t be reached. Check your connection.'); }
  if (r.status === 401) { await chrome.storage.session.remove('session'); return { signedOut: true }; }
  if (!r.ok) throw new Error(`Your account didn’t accept it (${r.status}).`);
  // any open Reskin fetches it, so it shows up there straight away
  for (const t of await chrome.tabs.query({ url: SITE, discarded: false })) {
    chrome.scripting.executeScript({ target: { tabId: t.id }, args: [id], func: id => postMessage({ rkAdded: id }, location.origin) }).catch(() => {});
  }
  return { ok: true };
}
