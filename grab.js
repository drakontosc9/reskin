/* Reskin — save any part of a page to your Library.
   Works on every page Reskin shows: a style in Explore, the sample site, a reference design, your own page in Studio.
   The part keeps its look: its HTML plus only the CSS that styles it (the style's colours and fonts as they are now),
   wrapped in see-through copies of its ancestors so rules like `.hero h1` and inherited colours still apply.
   Saved as a plain HTML/CSS component (kind 'html') that you can drag onto any page.
   Needs part.js (__rkPart, __rkPicker), app.js (comps, readyComps, toast), studio.js (toastUndo, ctx menu). */

// Studio's stage: remembers what you right-clicked, saves it (or its whole section) when the app asks
function __rkPartStage() {
  var last = null;
  document.addEventListener('contextmenu', function (e) { last = e.target; }, true);
  var SEL = { heading: 'h1,h2,h3,h4,h5,h6', text: 'p,li,blockquote', button: 'a.btn,button,.btn,[role=button]', link: 'a', image: 'img,picture,svg,figure', card: '.card,article,li,figure', node: '*' };
  addEventListener('message', function (e) {
    var d = e.data || {}; if (!d.rkPartAt || !last) return;
    var k = d.rkPartAt.kind, el = null;
    if (k === 'section') el = last.closest('.rk-block,header.nav,aside.side,footer');
    else el = (last.closest && last.closest(SEL[k] || '*')) || last;
    if (!el) { parent.postMessage({ rkPartSaved: null, why: 'Nothing to save there' }, '*'); return; }
    try { parent.postMessage({ rkPartSaved: __rkPart(el), from: 'your page' }, '*'); } catch (err) { parent.postMessage({ rkPartSaved: null, why: String(err && err.message || err) }, '*'); }
  });
}
const partStageScript = () => `<script>${__rkPart};(${__rkPartStage})();<\/script>`;
const pickerScript = () => `<script>${__rkPart};(${__rkPicker})();<\/script>`;

/* ------------------------------------------------------------------ the app side */
const PART = { from: '', busy: false };
// a part came back from a page: it becomes a Library component (plain HTML/CSS), with Undo
async function saveGrabbed(g, from) {
  if (!g || !g.html) { toast('Couldn’t save that part' + (from && from.why ? ' — ' + from.why : ''), 4000); return null; }
  if (PART.busy) return null; PART.busy = true;
  try {
    let name = g.name || 'Saved part';
    if (comps.list.some(c => c.name === name)) { let n = 2; while (comps.list.some(c => c.name === `${name} (${n})`)) n++; name = `${name} (${n})`; }
    const item = { id: newId(), name, source: (typeof from === 'string' ? from : PART.from) || 'saved part', kind: 'html', code: g.html, collection: 'My kit', created: Date.now(), saved: { w: g.w, h: g.h, kind: g.kind } };
    await readyComps([item]);
    comps.list.unshift(item); comps.save();
    if (state.view === 'studio' && typeof renderEditorWs === 'function') { S.flash = item.id; try { renderEditorWs(); } catch (e) {} }
    else if (state.view === 'library' && typeof renderLibrary === 'function') renderLibrary();
    const undo = () => { const i = comps.list.findIndex(x => x.id === item.id); if (i >= 0) { comps.list.splice(i, 1); comps.save(); } if (state.view === 'studio') try { renderEditorWs(); } catch (e) {} else if (state.view === 'library' && typeof renderLibrary === 'function') renderLibrary(); toast('Undone'); };
    const inModal = !$('modal').hidden, inRail = state.view === 'studio' && !inModal;
    const put = state.model && !inRail ? [{ label: 'Put it on my page', run: () => { closeModalPick(); if (!$('modal').hidden) closeModal(); S.flash = item.id; if (state.view === 'studio') renderEditorWs(); else setView('studio'); toast(`Drag “${item.name}” from the rail onto your page`, 4000); } }] : [];
    const big = g.html.length > 400000 ? ` · it’s large (${Math.round(g.html.length / 1000)} KB), so it uses a lot of this browser’s storage` : '';
    pushToast({ text: `Saved “${item.name}” to your Library${inRail ? ' — it’s first in the rail, drag it onto any page' : ''}${big}`, more: put, ms: 9000, undo });
    if (!item.tokens && typeof ensureCompTokens === 'function') ensureCompTokens(item);   // its colours, for "match my site's colours"
    return item.id;
  } finally { PART.busy = false; }
}

/* ---- the full preview's "Save a part" mode ---- */
const MPICK = { on: false, html: null, s: null };
function modalPickButton() {
  let b = $('mPick'); if (b) return b;
  b = document.createElement('button'); b.className = 'ghost'; b.id = 'mPick'; b.type = 'button';
  b.title = 'Click any part of this page — a menu, a hero, a card, a button — to save it to your Library';
  b.innerHTML = ic('import') + ' Save a part';
  $('mVar').before(b);
  b.onclick = () => MPICK.on ? closeModalPick(true) : openModalPick();
  return b;
}
function paintModalPick() {
  const b = modalPickButton(); b.classList.toggle('on', MPICK.on); b.setAttribute('aria-pressed', MPICK.on);
  b.innerHTML = MPICK.on ? ic('check') + ' Done saving' : ic('import') + ' Save a part';
  let hint = $('mPickHint');
  if (MPICK.on && !hint) { hint = document.createElement('div'); hint.id = 'mPickHint'; hint.className = 'mpick-hint'; hint.innerHTML = 'Click any part to save it to your Library · <kbd>↑</kbd> bigger part · <kbd>↓</kbd> smaller · <kbd>Esc</kbd> done'; $('mStage').before(hint); }
  if (!MPICK.on && hint) hint.remove();
}
function openModalPick() {
  if (!MPICK.html) { toast('Nothing to save from here'); return; }
  // while editing, saving a part finishes editing first (your edits are already kept)
  if ($('modal').classList.contains('editing') && $('rkEdit')) { $('rkEdit').dataset.quiet = '1'; $('rkEdit').click(); }
  MPICK.on = true; paintModalPick();
  // a fresh frame that may run the picker (static previews have no scripts of their own)
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox'); f.title = 'Full preview — pick a part to save';
  // only animated remixes run their page's own code; for everything else the page's scripts stay out
  // your own page is built again with the picker inside each component on it, so their parts can be saved too
  const html = state.current && state.current._built ? composeDoc({ preview: true, pick: true }) : MPICK.s && MPICK.s.live ? MPICK.html : MPICK.html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  f.srcdoc = injectEnd(injectPreviewCss(html), pickerScript());
  f.onload = () => { f.contentWindow.postMessage({ rkPick: true }, '*'); f.focus(); };
  $('mStage').replaceChildren(f);
}
function closeModalPick(remount) {
  if (!MPICK.on) return;
  MPICK.on = false; paintModalPick();
  const f = $('mStage') && $('mStage').querySelector('iframe'); if (f && f.contentWindow) f.contentWindow.postMessage({ rkPick: false }, '*');
}
// every full preview remembers what it shows, so "Save a part" can pick from it
const _setModalDoc = setModalDoc;
setModalDoc = function (html, s) {
  MPICK.on = false; MPICK.html = html; MPICK.s = s;
  const st = state.current;
  PART.from = st && st._built ? 'your page' : st && st.name ? st.name : 'a preview';
  _setModalDoc(html, s); paintModalPick();
};
const _closeModal = closeModal;
closeModal = function () { MPICK.on = false; paintModalPick(); _closeModal(); };
$('mClose').onclick = closeModal;
$('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
// Esc while the app has focus ends picking first, then closes as before
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !MPICK.on || $('modal').hidden) return;
  e.preventDefault(); e.stopImmediatePropagation(); closeModalPick();
}, true);
// the reference design's own page: "Save parts" opens it in the full preview, ready to pick
function openDesignForParts() {
  const t = state.tgt; if (!t || !t.viewHtml) { toast('Add a design first'); return; }
  state.current = { name: t.name, label: 'Your reference design', fontLabel: '', id: 'tgt', _tgt: true };
  $('mName').textContent = t.name; $('mInfo').textContent = 'Your reference design · click any part of it to save it';
  $('modal').hidden = false; document.body.style.overflow = 'hidden';
  setModalDoc(t.viewHtml, { live: t.kind === 'tsx' });
  $('mSave').hidden = $('mVar').hidden = true;   // those are for styles
  PART.from = t.name || 'your design';
  openModalPick();
}

addEventListener('message', e => {
  const d = e.data || {};
  if (!('rkPartSaved' in d) && !d.rkPickEnd) return;
  const mf = !$('modal').hidden && $('mStage').querySelector('iframe');
  const sf = $('stFrame') && $('stFrame').querySelector('iframe');
  const fromModal = mf && e.source === mf.contentWindow, fromStage = sf && e.source === sf.contentWindow;
  if (!fromModal && !fromStage) return;
  if (d.rkPickEnd) { if (fromModal) { MPICK.on = false; paintModalPick(); } return; }
  saveGrabbed(d.rkPartSaved, fromStage ? (B.project && B.project.name ? B.project.name : 'your page') : { why: d.why });
});

// the reference design's card gets "Save parts": its own page, ready to pick from
const _renderTargetCard = renderTargetCard;
renderTargetCard = function () {
  const r = _renderTargetCard.apply(this, arguments);
  const t = state.tgt, pv = $('tPrev');
  if (t && t.viewHtml && pv && !$('tParts')) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost tparts'; b.id = 'tParts';
    b.innerHTML = ic('import') + ' Save parts of it'; b.title = 'Open this design and click any part of it — a menu, a hero, a card — to save it to your Library';
    b.onclick = openDesignForParts; pv.after(b);
  }
  return r;
};
