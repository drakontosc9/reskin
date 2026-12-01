/* Reskin's own menu, replaced: a component from your Library in place of the logo and Explore · Studio · Library.
   - It runs in a sandboxed frame and can only ask for one thing: to open one of those three views.
   - Its menu gets the three names. While they can't all be seen in it (it's a button, or its menu is folded away),
     Reskin's own tabs stay beside it.
   - Night mode, Page style, your account and the button that brings Reskin's menu back are never part of it.
   - If it doesn't load, or it stopped the page last time, Reskin's own menu is used.
   Needs studio.js (elemDoc) and shell.js. */
const APP_GOES = [{ view: 'all', text: 'Explore', main: true }, { view: 'studio', text: 'Studio', main: true }, { view: 'library', text: 'Library', main: true }, { view: 'all', text: 'Paste a site' }];
const APP_MENU = { nav: APP_GOES.filter(g => g.main).map(g => ({ text: g.text, href: '#' })), brand: 'reskin', navCta: { text: 'Paste a site', href: '#' } };
const APP_BAR_H = 600, APP_BAR_MAX = 132, APP_BAR_WAIT = 12000;   // its frame's height (room for its menus) · the tallest the bar gets · how long it has to load
// f: its frame · id, key: what's in it · s: its scale · base: its size at rest · off: what isn't used until it's chosen again
const ABAR = { id: store.get('reskin.appBar', null), f: null, key: '', s: 1, adj: 0, base: null, calm: 0, off: null, t: 0, safe: 0, fresh: null };
// How the links decide about Reskin's tabs: hidden only while all three places can be reached in the component, and
// once they can't, the tabs stay until the window changes width (they take room, which could fold its menu again).
// Can't be a menu bar: nothing in it to press, or so tall (a sidebar, a whole page) that it would be too small to read.
const barUnfit = (h, clicks) => (!clicks ? 'has nothing to click' : h > APP_BAR_MAX * 2 ? 'is too tall for the top bar' : '');
const barTabs = (was, links, settling) => (settling ? 'trying' : was !== 'tabs' && links >= 3 ? 'links' : 'tabs');

function overAppBar(x, y) {
  const top = document.querySelector('.top'), r = top.getBoundingClientRect();
  const on = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  top.classList.toggle('bar-over', on); return on;
}
function keepAppBar(id) { ABAR.id = id; ABAR.off = null; const kept = store.set('reskin.appBar', id); renderAppBar(); return kept; }
function setAppBar(id) {
  const was = ABAR.id, c = compById(id);
  if (id && !c) return;
  ABAR.key = '';   // chosen again: start it again
  ABAR.fresh = id ? { was } : null;
  const kept = keepAppBar(id);
  ABAR.said = toastUndo((id ? `“${c.name}” is Reskin’s menu now` : 'Reskin’s own menu is back') + (kept ? '' : ', but this browser is too full to remember it'), () => { ABAR.fresh = null; keepAppBar(was); });
}
// Reskin's own menu instead, for now. Nothing about your choice changes unless it had only just been made.
function dropAppBar(why) {
  if (ABAR.said) { toastGone(ABAR.said); ABAR.said = null; }   // "… is Reskin's menu now" isn't true any more
  const c = compById(ABAR.id), id = ABAR.id, fresh = ABAR.fresh, name = c ? `“${c.name}”` : 'That component';
  if (fresh) { ABAR.fresh = null; keepAppBar(fresh.was === id ? null : fresh.was); return toast(`${name} ${why}, so the menu wasn’t changed`, 6000); }
  ABAR.off = id; renderAppBar();
  pushToast({ text: `${name} ${why}, so Reskin’s own menu is back`, ms: 12000, more: [{ label: 'Try it again', run: () => { ABAR.off = null; renderAppBar(); } }, { label: 'Stop using it', run: () => keepAppBar(null) }] });
}
const barSafe = () => { clearTimeout(ABAR.safe); if (store.get('reskin.appBarTry', null)) store.set('reskin.appBarTry', null); };

function paintBarBtn() { const b = $('cvBar'); if (b) b.textContent = ABAR.id === B.compSel ? 'Stop using as Reskin’s menu' : 'Use as Reskin’s menu'; }
function renderAppBar() {
  paintBarBtn();
  const top = document.querySelector('.top'), box = $('appBar'), c = ABAR.id && ABAR.id !== ABAR.off ? compById(ABAR.id) : null;
  const key = c ? [c.id, c.updated || 0, !!c.libs].join('|') : '';
  if (key === ABAR.key && !!c === !!ABAR.f) return;   // it's already there
  const other = !c || c.id !== (ABAR.key || '').split('|')[0];
  clearTimeout(ABAR.t); barSafe();
  Object.assign(ABAR, { key, f: null, s: 1, adj: 0, base: null, calm: 0, links: 0 });
  box.replaceChildren(); box.style.cssText = '';
  if (other || !c) top.classList.remove('has-bar', 'bar-links');
  top.classList.toggle('bar-wait', !!c); $('barBack').hidden = !c;
  if (!c) return;
  ensureLibs(c, renderAppBar);
  const np = navPropsFor(c, APP_MENU), hold = document.createElement('div'), f = document.createElement('iframe');
  hold.className = 'app-bar-in'; f.setAttribute('sandbox', 'allow-scripts'); f.title = `Reskin’s menu: ${c.name}`;
  f.srcdoc = elemDoc(c, { id: 'app-bar', props: np.props, navFill: np.done, app: { model: APP_MENU, goes: APP_GOES } }, 'fit', false);
  store.set('reskin.appBarTry', c.id);   // if it stops the whole page, this is still here next time
  ABAR.f = f; ABAR.t = setTimeout(() => { if (!ABAR.base) dropAppBar('didn’t load'); }, APP_BAR_WAIT);
  top.classList.remove('has-bar');
  hold.appendChild(f); box.appendChild(hold); fitAppBar();
}
function fitAppBar() {
  const w = $('appBar').clientWidth; if (!ABAR.f || !w) return;
  const vw = Math.round(w / ABAR.s);
  if (ABAR.f.style.width !== vw + 'px') ABAR.calm = performance.now() + 1500;   // it's laying itself out again
  ABAR.f.style.cssText = `width:${vw}px;height:${APP_BAR_H}px;left:${ABAR.f.style.left || 0};top:${ABAR.f.style.top || 0};transform:scale(${ABAR.s})`;
}
function tellAppBar() { if (ABAR.f && ABAR.f.contentWindow) ABAR.f.contentWindow.postMessage({ rkAppAt: state.view, n: state.saved.length + comps.list.length }, '*'); }
function paintAppBar(d) {
  const top = document.querySelector('.top'), box = $('appBar'), hold = box.firstElementChild;
  if (!ABAR.base) {   // it's up: it takes the menu's place, with the tabs out of the way to see whether it needs them
    clearTimeout(ABAR.t); ABAR.safe = setTimeout(barSafe, 4000);
    top.classList.remove('bar-wait'); top.classList.add('has-bar', 'bar-links'); ABAR.tabs = 'trying';
    ABAR.base = d.box; fitAppBar(); tellAppBar(); settleTabs();
  }
  if (Math.abs(d.vw - Math.round(box.clientWidth / ABAR.s)) > 3) return;   // from before it was last resized
  ABAR.links = d.links || 0; ABAR.clicks = d.clicks;
  const b = d.box, calm = performance.now() > ABAR.calm;
  // its size at rest; taller later on is a menu opening, which hangs below the bar
  if (!calm || b.h <= ABAR.base.h) ABAR.base = b;
  const o = ABAR.base, W = box.clientWidth, most = Math.min(W / o.w, APP_BAR_MAX / o.h);
  if (ABAR.adj < 3 && ABAR.s > most + 0.01) { ABAR.adj++; ABAR.s = Math.max(0.15, most); fitAppBar(); }   // placed now as well: the next report may be late, and the bar would be empty
  const s = ABAR.s, wide = o.w * s >= W * 0.9;
  box.style.height = Math.round(o.h * s) + 'px';
  hold.style.height = Math.round(Math.max(o.h, b.y + b.h - o.y) * s) + 'px';
  // only as wide as it is (and its open menus): what it sits on doesn't fill the rest of the bar
  const x0 = wide ? o.x : Math.min(o.x, b.x), x1 = Math.max(o.x + o.w, b.x + b.w);
  hold.style.left = Math.round(wide ? 0 : (W - o.w * s) / 2 - (o.x - x0) * s) + 'px';
  hold.style.width = wide ? '100%' : Math.ceil((x1 - x0) * s) + 'px';
  ABAR.f.style.left = Math.round(-x0 * s) + 'px';
  ABAR.f.style.top = Math.round(-o.y * s) + 'px';
  box.style.background = wide && d.bg || 'transparent';
  if (calm && ABAR.tabs === 'links' && ABAR.links < 3) settleTabs();
}
function settleTabs() {
  clearTimeout(settleTabs.t);
  settleTabs.t = setTimeout(() => {
    if (!ABAR.f || !ABAR.base) return;
    ABAR.tabs = barTabs(ABAR.tabs, ABAR.links, performance.now() < ABAR.calm);
    if (ABAR.tabs === 'trying') return settleTabs();
    const unfit = barUnfit(ABAR.base.h, ABAR.clicks); if (unfit) return dropAppBar(unfit);
    ABAR.fresh = null;
    document.querySelector('.top').classList.toggle('bar-links', ABAR.tabs === 'links'); fitAppBar();
  }, 700);
}
addEventListener('message', e => {
  if (!ABAR.f || e.source !== ABAR.f.contentWindow) return;
  const d = e.data || {}, n = v => Number.isFinite(v);
  if (typeof d.rkApp === 'string') { if (APP_GOES.some(g => g.view === d.rkApp)) setView(d.rkApp); return; }
  if (d.rkE !== 'app-bar') return;
  if (!d.box) { if (d.err && !ABAR.base) dropAppBar('couldn’t run'); return; }
  if (![d.box.x, d.box.y, d.box.w, d.box.h, d.vw].every(n) || d.box.w < 1 || d.box.h < 1) return;
  paintAppBar({ box: d.box, vw: d.vw, links: n(d.links) ? d.links : 0, clicks: n(d.clicks) ? d.clicks : 0, bg: typeof d.bg === 'string' ? d.bg : '' });
});

{
  // the window got wider or narrower: its menu may fit now
  let w = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === w || !ABAR.f) return; w = innerWidth;
    Object.assign(ABAR, { s: 1, adj: 0, tabs: 'trying' });
    if (ABAR.base) { document.querySelector('.top').classList.add('bar-links'); settleTabs(); }
    fitAppBar();
  });
  new ResizeObserver(fitAppBar).observe($('appBar'));
  // Studio fills what the header leaves
  const top = document.querySelector('.top');
  new ResizeObserver(() => document.documentElement.style.setProperty('--top-h', Math.ceil(top.offsetHeight) + 'px')).observe(top, { box: 'border-box' });
  addEventListener('pagehide', barSafe);
  const sv = setView; setView = async function () { const r = await sv.apply(this, arguments); tellAppBar(); return r; };
  // components changed, were removed, or arrived from your account
  const cs = comps.save; comps.save = function () { cs.apply(this, arguments); renderAppBar(); tellAppBar(); };
  const us = updateSavedCount; updateSavedCount = function () { us.apply(this, arguments); renderAppBar(); tellAppBar(); };
  $('barBack').innerHTML = ic('rotate-ccw'); $('barBack').onclick = () => setAppBar(null);
  const stuck = store.get('reskin.appBarTry', null);
  if (stuck && stuck === ABAR.id) { barSafe(); if (compById(stuck)) dropAppBar('stopped Reskin last time'); } else renderAppBar();
}
