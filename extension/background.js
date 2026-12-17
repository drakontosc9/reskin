/* The Reskin button starts the picker on the page you're on; what you click is saved to your account's components
   (the same table cloud.js syncs). It has access to a page only after you press the button there (activeTab).
   A frame showing another site isn't part of that: allow.html asks for that one site, which is given back once the
   picker has started. */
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
  // between a frame's picker and the page around it, which shows its messages and saves its parts. Only within one tab.
  if (m.up && sender.frameId) chrome.tabs.sendMessage(sender.tab.id, { ...m, frameId: sender.frameId }, { frameId: 0 }).catch(() => {});
  if (m.down && sender.tab && !sender.frameId) chrome.tabs.sendMessage(sender.tab.id, { down: m.down }, m.frameId ? { frameId: m.frameId } : {}).catch(() => {});
  if (m.frame && sender.tab) { openFrame(sender.tab, m.frame).then(reply, () => reply(null)); return true; }
  if (m.allowed && (sender.url || '').startsWith(chrome.runtime.getURL('allow.html'))) { allowed(m.tabId, m.allowed).then(reply, () => reply(null)); return true; }
  if (m.save) { save(m.save).then(reply, e => reply({ error: e.message })); return true; }   // answered later
  if (m.edit && sender.tab && !sender.frameId) { edit(sender.tab).then(reply, () => reply(null)); return true; }
});

/* "Edit this page": Reskin's editing helper goes into the page itself (its scripts' world, so it can read and hold their
   motion), with your kept edits for that page; then the panel goes on top. The shortcut works on any tab you're on. */
async function edit(tab) {
  const u = new URL(tab.url || 'about:blank'), page = u.origin + u.pathname, key = 'edit:' + page;
  const kept = (await chrome.storage.local.get(key))[key] || {};
  // the panel learns which page it's on from here (the tab's address), never from the page: a ticket only this panel gets
  const ticket = crypto.randomUUID();
  await chrome.storage.session.set({ ['panel:' + ticket]: { page, tabId: tab.id, at: Date.now() } });
  const swap = Array.isArray(kept.swaps) ? kept.swaps.filter(x => Array.isArray(x) && /^#[0-9a-f]{6}$/i.test(x[0]) && /^#[0-9a-f]{6}$/i.test(x[1])) : [];
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const cfg = { live: true, panel: chrome.runtime.getURL('edit.html'), spots: Array.isArray(kept.spots) ? kept.spots.filter(s => s && typeof s === 'object' && s.at).slice(0, 400) : [], cssAnims: kept.cssAnims && typeof kept.cssAnims === 'object' ? kept.cssAnims : {}, recipe: swap.length ? { swap: swap.map(([a, b]) => [rgb(a), rgb(b)]) } : null };
  const target = { tabId: tab.id };
  // the helper goes in once per page load (its files declare globals); after that the panel sends it your edits itself
  const [{ result: there } = {}] = await chrome.scripting.executeScript({ target, world: 'MAIN', args: [cfg], func: c => { if (window.__rkSample) return true; window.__rkSampleCfg = c; return false; } });
  if (!there) await chrome.scripting.executeScript({ target, world: 'MAIN', files: ['motionkit.js', 'grabkit.js', 'sample-agent.js'] });
  await chrome.scripting.executeScript({ target, args: [ticket], func: t => { globalThis.__rkTicket = t; } });
  await chrome.scripting.executeScript({ target, files: ['edit-host.js'] });
  return { ok: true };
}
chrome.commands && chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd !== 'edit-page') return;
  tab = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (tab) edit(tab).catch(() => {
    chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    chrome.action.setTitle({ tabId: tab.id, title: 'The browser doesn’t let extensions change this page. Try another one.' });
  });
});

// Starts the picker in every frame of a tab that shows this site, if they can be reached → whether there was one
async function startIn(tabId, site) {
  const all = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, injectImmediately: true, func: () => location.origin }).catch(() => []);
  const frameIds = all.filter(r => r.frameId && r.result === site).map(r => r.frameId);
  if (!frameIds.length) return false;
  const target = { tabId, frameIds };
  await chrome.scripting.executeScript({ target, func: () => { globalThis.__reskinWant = true; } });   // on, even if it was left on
  await chrome.scripting.executeScript({ target, files: ['part.js', 'pick.js'] });
  return true;
}
async function openFrame(tab, site) {
  if (await startIn(tab.id, site)) return { started: true };   // the same site as the page, or one it can already reach
  if (!site.startsWith('https://')) return null;
  await chrome.tabs.create({ url: chrome.runtime.getURL('allow.html?' + new URLSearchParams({ site, tab: tab.id })), index: tab.index + 1, openerTabId: tab.id });
  return { asked: true };
}
async function allowed(tabId, site) {
  try { return { started: await startIn(tabId, site) }; }
  finally { await chrome.permissions.remove({ origins: [`https://${new URL(site).hostname}/*`] }).catch(() => {}); }   // what's already running there carries on
}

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
