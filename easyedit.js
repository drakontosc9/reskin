/* Easy editor tab: open a page, click words to type over them, click a picture to swap it, move, copy or remove whole
   sections, change the page's colours and fonts, then download it. Needs app.js (VIEWS, NO_SITE_VIEWS, MODAL_HOOKS)
   and engine.js (esc, safeUrl, injectHeadStart).

   The page sits in a frame with scripts off (sandbox="allow-same-origin", no allow-scripts), so this file can reach
   into it and the page can't run anything. Its scripts stay in the markup and come back in the download.
   <noscript> and <meta http-equiv> would act while scripts are off, so they're held (renamed) and put back on export.

   Adding a group to the side panel (for example scene or cursor controls):
     easyEditor.addGroup({ id, title, render(box, api), select(kind, el, api) })
   render runs each time a page opens, select each time the selection changes (kind: 'text' | 'picture' | 'section' | null).
   api: { doc, selected, commit(label), status(text) }. Call commit after every change so Undo and the saved draft see it. */
(() => {
  const DRAFT_DB = 'reskin-easy-editor';
  const TEXT_SEL = 'h1,h2,h3,h4,h5,h6,p,li,a,button,blockquote,figcaption,label,td,th,dt,dd,summary,cite,small,q';
  const SKIP = /^(SCRIPT|STYLE|TEMPLATE|LINK|META|NOSCRIPT|BR|HR|BASE|TITLE|HEAD)$/;
  const COLOR_PROPS = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'fill', 'stroke', 'text-decoration-color'];
  const SAFE_FONTS = [['Georgia', 'Georgia, serif'], ['Times', '"Times New Roman", Times, serif'], ['Palatino', 'Palatino, "Palatino Linotype", "Book Antiqua", serif'],
    ['Arial', 'Arial, Helvetica, sans-serif'], ['Verdana', 'Verdana, Geneva, sans-serif'], ['Trebuchet', '"Trebuchet MS", Tahoma, sans-serif'],
    ['System', 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'], ['Courier', '"Courier New", Courier, monospace'], ['Impact', 'Impact, "Arial Black", sans-serif']];
  const EE_MARKS = ['data-ee-on', 'data-ee-hover', 'data-ee-sec', 'data-ee-aside', 'data-ee-wake'];
  const MAX_HISTORY = 60, HISTORY_CHARS = 60e6;   // Undo steps: fewer for a big page, so a 6 MB page can't eat the tab's memory

  const E = { frame: null, doc: null, sel: null, kind: null, name: '', from: '', live: false, hist: [], fut: [], cur: null,
    dirty: false, typing: null, saveT: 0, device: 'desktop', preview: false, groups: [], hoverSec: null };

  VIEW_BANNERS.edit = ['Easy editor', 'Click any words to type over them, or a picture to swap it. Move, copy or remove whole sections, then download your page.'];
  NO_SITE_VIEWS.add('edit');

  /* ---------- held parts: they'd act while scripts are off, so they sleep while you edit ---------- */
  function hold(html) {
    // comments and the insides of scripts, styles and text boxes stay as written: nothing there is put back on export
    return html.replace(/(<!--[\s\S]*?-->|<(script|style|textarea|title)\b[^>]*>[\s\S]*?<\/\2\s*>)|<noscript\b|<\/noscript\s*>|<meta\b([^>]*?)\shttp-equiv\s*=/gi,
      (m, skip, tag, meta) => skip ? m : meta != null ? '<meta' + meta + ' data-ee-http-equiv=' : m[1] === '/' ? '</template>' : '<template data-ee-noscript');
  }
  // a clean copy of the page: no editor marks, held parts put back
  function cleanClone() {
    const root = E.doc.documentElement.cloneNode(true);
    root.querySelectorAll('[data-ee-ui]').forEach(el => el.remove());
    root.querySelectorAll('[data-ee-on][contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
    root.querySelectorAll('[data-ee-on],[data-ee-hover],[data-ee-sec],[data-ee-aside],[data-ee-wake]').forEach(el => EE_MARKS.forEach(k => el.removeAttribute(k)));
    root.classList.remove('ee-edit'); if (root.getAttribute('class') === '') root.removeAttribute('class');
    return root;
  }
  // put the held parts back, also inside the page's own <template>s
  function unhold(root) {
    root.querySelectorAll('template').forEach(t => {
      unhold(t.content);
      if (!t.hasAttribute('data-ee-noscript')) return;
      const n = E.doc.createElement('noscript'); [...t.attributes].forEach(a => a.name !== 'data-ee-noscript' && n.setAttribute(a.name, a.value));
      n.innerHTML = t.innerHTML; t.replaceWith(n);
    });
    root.querySelectorAll('meta[data-ee-http-equiv]').forEach(m => { m.setAttribute('http-equiv', m.getAttribute('data-ee-http-equiv')); m.removeAttribute('data-ee-http-equiv'); });
  }
  function exportHtml() {
    const root = cleanClone();
    unhold(root);
    const dt = E.doc.doctype;
    return (dt ? '<!DOCTYPE ' + dt.name + '>' : '<!DOCTYPE html>') + '\n' + root.outerHTML;
  }

  /* ---------- history: snapshots of the whole page (Undo / Redo) ---------- */
  function snap() { const r = cleanClone(); return { attrs: [...r.attributes].map(a => [a.name, a.value]), html: r.innerHTML }; }
  function restore(s) {
    const root = E.doc.documentElement;
    [...root.attributes].forEach(a => root.removeAttribute(a.name));
    s.attrs.forEach(([k, v]) => root.setAttribute(k, v));
    root.innerHTML = s.html;
    addUiStyle(); try { wake(); } catch {}
    hovered = E.hoverSec = null; select(null); renderGroups();   // the panel reads the page again (colours, fonts, title)
  }
  function commit(label) {
    if (!E.doc) return;
    clearTimeout(E.typing); E.dirty = false;
    const next = snap();
    if (E.cur && next.html === E.cur.html && JSON.stringify(next.attrs) === JSON.stringify(E.cur.attrs)) return syncUndo();
    if (E.cur) { E.hist.push(E.cur); const cap = Math.max(5, Math.min(MAX_HISTORY, Math.floor(HISTORY_CHARS / Math.max(1, next.html.length)))); while (E.hist.length > cap) E.hist.shift(); }
    E.cur = next; E.fut = []; syncUndo();
    if (label) status(label);
    queueDraft();
  }
  function undo() {
    if (E.dirty) commit();
    if (!E.hist.length) return;
    E.fut.push(E.cur); E.cur = E.hist.pop(); restore(E.cur); syncUndo(); status('Undone'); queueDraft();
  }
  function redo() {
    if (E.dirty) commit();   // new words end the redo line
    if (!E.fut.length) return;
    E.hist.push(E.cur); E.cur = E.fut.pop(); restore(E.cur); syncUndo(); status('Redone'); queueDraft();
  }
  function syncUndo() { const u = $('eeUndo'), r = $('eeRedo'); if (u) u.disabled = !E.hist.length && !E.dirty; if (r) r.disabled = !E.fut.length; }

  /* ---------- the draft: your last page, kept in this browser ---------- */
  function db() {
    return new Promise((ok, no) => {
      if (!window.indexedDB) return no(new Error('no IndexedDB'));
      const r = indexedDB.open(DRAFT_DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('drafts');
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  async function draftOp(mode, fn) { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('drafts', mode), q = fn(t.objectStore('drafts')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); }).finally(() => d.close()); }
  const readDraft = () => draftOp('readonly', s => s.get('last')).catch(() => null);
  function queueDraft() { clearTimeout(E.saveT); E.saveT = setTimeout(saveDraft, 1200); }
  function saveDraft() {
    clearTimeout(E.saveT); E.saveT = 0;
    if (!E.doc) return;
    const d = { name: E.name, from: E.from, live: E.live, html: exportHtml(), at: Date.now() };
    draftOp('readwrite', s => s.put(d, 'last')).then(() => status('Saved in this browser')).catch(() => status('Couldn’t keep a copy in this browser. Download to keep your changes.'));
  }
  // before the page is left: keep whatever hasn't been saved yet
  function flush() {
    if (!E.doc) return;
    if (E.dirty) commit();
    if (E.saveT) saveDraft();
    clearTimeout(E.typing);
  }

  /* ---------- opening a page ---------- */
  function open(html, o = {}) {
    flush(); E.doc = null; E.preview = false; E.hoverSec = null;
    E.name = o.name || 'My page'; E.from = o.from || ''; E.live = !!o.live;
    E.hist = []; E.fut = []; E.cur = null; E.sel = null; E.kind = null; E.dirty = false;
    html = hold(String(html || ''));
    if (o.base && !/<base\b/i.test(html)) html = injectHeadStart(html, '<base href="' + esc(o.base) + '">');
    if (!/<(html|head|body)[\s>]/i.test(html)) html = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>' + html + '</body></html>';
    renderEditor();
    const f = E.frame = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-same-origin');   // no allow-scripts: the page can't run anything while you edit
    f.title = 'Your page, ready to edit';
    f.srcdoc = html;   // set before it's added, so the frame's blank first load is never edited
    f.onload = () => attach(f);
    $('eeCanvas').replaceChildren(f, secBar());
    $('eeName').textContent = E.name;
    status(E.live ? 'This style moves. It holds still while you edit, and the download keeps its motion.' : 'Click any words to type, or a picture to swap it.');
  }

  function addUiStyle() {
    const d = E.doc; if (!d || !d.head || d.querySelector('style[data-ee-ui]')) return;
    const st = d.createElement('style'); st.setAttribute('data-ee-ui', '');
    st.textContent = `html.ee-edit [data-ee-hover]{outline:2px dashed rgba(255,91,55,.75)!important;outline-offset:2px!important;cursor:pointer}
      html.ee-edit [data-ee-on]{outline:2px solid #ff5b37!important;outline-offset:2px!important}
      html.ee-edit [data-ee-sec]{outline:2px solid rgba(60,140,255,.85)!important;outline-offset:-2px!important}
      [data-ee-aside]{display:none!important}
      [data-ee-wake]{opacity:1!important;visibility:visible!important;transform:none!important;clip-path:none!important;filter:none!important}
      html.ee-edit [contenteditable]{cursor:text;caret-color:#ff5b37}
      html.ee-edit [contenteditable]:focus{outline:2px solid #ff5b37!important;outline-offset:2px!important;box-shadow:0 0 0 6px rgba(255,91,55,.15)!important}`;
    d.head.append(st);
    d.documentElement.classList.toggle('ee-edit', !E.preview);
  }

  /* A page made to start with its scripts shows a loader, or keeps its words see-through until a script brings them in.
     While you edit, set the loader aside and show those words. Both are editor marks: the download is untouched. */
  const LOADER = /load|preload|splash|intro|curtain|transition|overlay|cover|gate|wipe/i;
  function wake() {
    const d = E.doc, w = E.frame.contentWindow, vw = w.innerWidth, vh = w.innerHeight;
    const els = [...d.body.querySelectorAll('*')].slice(0, 6000);
    for (const el of els) {
      if (SKIP.test(el.tagName)) continue;
      const cs = w.getComputedStyle(el);
      if ((cs.position === 'fixed' || cs.position === 'absolute' && el.parentElement === d.body || cs.position === 'absolute' && el.parentElement?.parentElement === d.body) && cs.display !== 'none') {
        const r = el.getBoundingClientRect(), words = (el.innerText || '').trim().length;
        if (vw && vh && r.width >= vw * 0.8 && r.height >= vh * 0.8 && (+cs.zIndex || 0) >= 1 && (words < 60 || LOADER.test(el.localName + ' ' + el.id + ' ' + (el.getAttribute('class') || '')))) { el.setAttribute('data-ee-aside', ''); continue; }
      }
      if ((+cs.opacity < 0.05 || cs.visibility === 'hidden') && el.textContent.trim() && !el.closest('[data-ee-aside],[aria-hidden="true"],dialog,[role=dialog],nav') && !LOADER.test(el.getAttribute('class') || '')) el.setAttribute('data-ee-wake', '');
    }
  }

  function attach(f) {
    if (f !== E.frame) return;
    const d = E.doc = f.contentDocument;
    if (!d || !d.body) { status('This page couldn’t be opened for editing.'); return; }
    addUiStyle();
    const w = f.contentWindow;
    try { wake(); } catch (err) { console.error(err); }
    d.addEventListener('click', onClick, true);
    d.addEventListener('submit', e => e.preventDefault(), true);
    d.addEventListener('pointerover', onHover, true);
    d.addEventListener('pointerleave', () => hover(null), true);
    d.addEventListener('input', onInput, true);
    d.addEventListener('keydown', onKey, true);
    d.addEventListener('paste', onPaste, true);
    d.addEventListener('dragstart', e => e.preventDefault(), true);
    d.addEventListener('scroll', drawSecBar, { passive: true, capture: true });   // the page, or a box inside it
    w.addEventListener('resize', drawSecBar);
    E.cur = snap(); syncUndo();
    renderGroups();
  }

  /* ---------- what a click means ---------- */
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim());
  function textTarget(el) {
    for (let n = el; n && n !== E.doc.body; n = n.parentElement) {
      if (n.closest('svg') && n.localName !== 'svg') continue;
      if (n.matches(TEXT_SEL) && n.textContent.trim()) return n;
    }
    return ownText(el) && el !== E.doc.body ? el : null;
  }
  function pictureTarget(el) {
    if (el.localName === 'img') return el;
    const pic = el.closest('picture'); if (pic) return pic.querySelector('img');
    // a picture covered by a see-through layer (an overlay or a link box): find an <img> right under the pointer
    return null;
  }
  // sections: the blocks the page is built from. Go down through single wrappers (<div id="app"><main>…) first.
  function visibleBlock(el) {
    if (SKIP.test(el.tagName) || el.hasAttribute('data-ee-ui')) return false;
    const r = el.getBoundingClientRect(); return r.height > 8 && r.width > 8;
  }
  function sectionRoot() {
    let r = E.doc.body;
    for (let i = 0; i < 8; i++) { const kids = [...r.children].filter(visibleBlock); if (kids.length === 1 && kids[0].children.length) r = kids[0]; else break; }
    return r;
  }
  function sectionOf(el) {
    const root = sectionRoot();
    for (let n = el; n; n = n.parentElement) if (n.parentElement === root) return visibleBlock(n) ? n : null;
    return null;
  }
  function sections() { return [...sectionRoot().children].filter(visibleBlock); }

  function onClick(e) {
    e.preventDefault();   // links don't leave, buttons don't submit
    if (E.preview) return;
    const t = e.target.nodeType === 1 ? e.target : e.target.parentElement; if (!t) return;
    if (t.isContentEditable) return;   // already typing there
    const pic = pictureTarget(t);
    if (pic) return select(pic, 'picture');
    const tx = textTarget(t);
    if (tx) { select(tx, 'text'); placeCaret(e); return; }
    const sec = sectionOf(t);
    select(sec, sec ? 'section' : null);
  }
  function placeCaret(e) {
    const d = E.doc, r = d.caretRangeFromPoint ? d.caretRangeFromPoint(e.clientX, e.clientY) : null;
    if (d.caretPositionFromPoint && !r) { const p = d.caretPositionFromPoint(e.clientX, e.clientY); if (p) { const rr = d.createRange(); rr.setStart(p.offsetNode, p.offset); rr.collapse(true); const s = d.getSelection(); s.removeAllRanges(); s.addRange(rr); } return; }
    if (r) { const s = d.getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  function onHover(e) {
    if (E.preview) return;
    const t = e.target.nodeType === 1 ? e.target : null; if (!t || t === E.doc.body || t === E.doc.documentElement) return hover(null);
    hover(pictureTarget(t) || textTarget(t) || null);
    const sec = sectionOf(t); if (sec !== E.hoverSec) { E.hoverSec = sec; drawSecBar(); }
  }
  let hovered = null;
  function hover(el) {
    if (hovered === el) return;
    if (hovered) hovered.removeAttribute('data-ee-hover');
    hovered = el && el !== E.sel ? el : null;
    if (hovered) hovered.setAttribute('data-ee-hover', '');
  }

  function select(el, kind) {
    if (E.dirty) commit('Words changed');
    const was = E.sel;
    if (was) { was.removeAttribute('data-ee-on'); was.removeAttribute('data-ee-sec'); if (was.hasAttribute('contenteditable')) was.removeAttribute('contenteditable'); }
    E.sel = el && E.doc.contains(el) ? el : null; E.kind = E.sel ? kind : null;
    if (E.sel) {
      hover(null);
      E.sel.setAttribute(kind === 'section' ? 'data-ee-sec' : 'data-ee-on', '');
      if (kind === 'text') {
        try { E.sel.contentEditable = 'plaintext-only'; } catch { E.sel.contentEditable = 'true'; }
        if (E.sel.contentEditable !== 'plaintext-only') E.sel.contentEditable = 'true';
        E.sel.focus({ preventScroll: true });
      }
      if (kind === 'section') E.hoverSec = E.sel;
    }
    drawSecBar(); renderSelected();
    for (const g of E.groups) if (g.select) try { g.select(E.kind, E.sel, api); } catch (err) { console.error(err); }
  }

  function onInput(e) {
    if (!E.sel || !E.sel.contains(e.target)) return;
    E.dirty = true; syncUndo();
    clearTimeout(E.typing); E.typing = setTimeout(() => commit(), 1500);
    drawSecBar();
  }
  // paste as plain words, whatever the clipboard holds
  function onPaste(e) {
    if (!e.target.isContentEditable && !(E.sel && E.sel.isContentEditable)) return;
    e.preventDefault();
    const t = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    E.doc.execCommand('insertText', false, t);
  }
  function onKey(e) { handleKey(e, true); }
  function handleKey(e, inFrame) {
    if (!E.doc || $('editView').hidden) return;
    const mod = e.ctrlKey || e.metaKey, field = inFrame && e.target.closest?.('input,textarea,select');   // the page's own form boxes
    const typing = field || inFrame && E.sel && E.sel.isContentEditable;
    if (mod && !typing && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && !typing && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'Escape' && inFrame) { e.preventDefault(); if (E.kind === 'text' || E.kind === 'picture') { const s = sectionOf(E.sel); select(s, s ? 'section' : null); } else select(null); return; }
    // a button swallows the space bar, so type it by hand
    if (typing && !mod && e.key === ' ' && e.target.closest?.('button,summary')) { e.preventDefault(); E.doc.execCommand('insertText', false, ' '); return; }
    if (typing && e.key === 'Enter' && !e.shiftKey && /^(H[1-6]|A|BUTTON|LABEL|SUMMARY|DT|TH|TD)$/.test(E.sel.tagName)) { e.preventDefault(); select(null); return; }   // one-line text: Enter is done
    if (inFrame && !typing && (e.key === 'Delete' || e.key === 'Backspace') && (E.kind === 'section' || E.kind === 'picture')) { e.preventDefault(); removeSel(); }
  }
  addEventListener('keydown', e => { if (state.view === 'edit' && !(e.target.closest && e.target.closest('input,textarea,select,[contenteditable]'))) handleKey(e, false); });

  /* ---------- the section bar: floats over the section under the pointer ---------- */
  function secBar() {
    const b = document.createElement('div'); b.className = 'ee-secbar'; b.id = 'eeSecBar'; b.hidden = true;
    b.setAttribute('role', 'toolbar'); b.setAttribute('aria-label', 'Section');
    b.innerHTML = `<button type="button" data-op="pick" title="Select this section">${ic('pointer')}<span>Section</span></button>
      <button type="button" data-op="up" title="Move up" aria-label="Move section up">${ic('arrow-up')}</button>
      <button type="button" data-op="down" title="Move down" aria-label="Move section down">${ic('arrow-down')}</button>
      <button type="button" data-op="copy" title="Duplicate" aria-label="Duplicate section">${ic('copy')}</button>
      <button type="button" data-op="remove" title="Remove" aria-label="Remove section">${ic('x')}</button>`;
    b.onclick = e => { const op = e.target.closest('button')?.dataset.op, s = E.hoverSec; if (!op || !s || !E.doc.contains(s)) return; sectionOp(op, s); };
    return b;
  }
  function drawSecBar() {
    const b = $('eeSecBar'); if (!b) return;
    const s = E.kind === 'section' ? E.sel : E.hoverSec;
    if (!s || E.preview || !E.doc || !E.doc.contains(s)) { b.hidden = true; return; }
    E.hoverSec = s;
    const r = s.getBoundingClientRect(), fh = E.frame.clientHeight;
    if (r.bottom < 30 || r.top > fh - 30) { b.hidden = true; return; }
    b.hidden = false;
    const y = r.height >= 52 ? r.top + 8 : r.top >= 38 ? r.top - 37 : r.bottom + 1;   // a thin section: beside it, not over it
    const top = Math.min(Math.max(y, 8), fh - 44);
    b.style.top = top + 'px';
    b.style.right = Math.max(8, E.frame.clientWidth - r.right + 8) + 'px';
    const all = sections(), i = all.indexOf(s);
    b.querySelector('[data-op=up]').disabled = i <= 0;
    b.querySelector('[data-op=down]').disabled = i < 0 || i >= all.length - 1;
  }
  function sectionOp(op, s) {
    if (op === 'pick') return select(s, 'section');
    const all = sections(), i = all.indexOf(s);
    if (op === 'up' && i > 0) { all[i - 1].before(s); commit('Section moved up'); }
    else if (op === 'down' && i >= 0 && i < all.length - 1) { all[i + 1].after(s); commit('Section moved down'); }
    else if (op === 'copy') { const c = s.cloneNode(true); c.removeAttribute('data-ee-sec'); c.removeAttribute('data-ee-on'); c.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); c.querySelectorAll('[data-ee-on]').forEach(n => { n.removeAttribute('data-ee-on'); n.removeAttribute('contenteditable'); }); c.querySelectorAll('[data-ee-hover]').forEach(n => n.removeAttribute('data-ee-hover')); c.removeAttribute('data-ee-hover'); if (c.id) c.removeAttribute('id'); s.after(c); commit('Section duplicated'); select(c, 'section'); }
    else if (op === 'remove') { if (E.sel && s.contains(E.sel)) select(null); s.remove(); E.hoverSec = null; commit('Section removed. Undo brings it back.'); }
    s.scrollIntoView && op !== 'remove' && s.isConnected && s.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    drawSecBar(); renderSelected();
  }
  function removeSel() {
    if (!E.sel) return;
    if (E.kind === 'section') return sectionOp('remove', E.sel);
    const el = E.kind === 'picture' ? (E.sel.closest('picture') || E.sel) : E.sel;
    select(null); el.remove(); commit('Removed. Undo brings it back.');
  }

  /* ---------- pictures ---------- */
  // a big photo is shrunk so the page stays light: at most 2000px wide, as JPEG (PNG and GIF keep their kind when small)
  function readPicture(file) {
    return new Promise((ok, no) => {
      if (!/^image\//.test(file.type)) return no(new Error('That isn’t a picture'));
      if (file.size > 25 * 1024 * 1024) return no(new Error('That picture is over 25 MB'));
      const fr = new FileReader();
      fr.onerror = () => no(new Error('Couldn’t read that picture'));
      fr.onload = () => {
        const url = fr.result;
        if (file.size < 600 * 1024 || /svg|gif/.test(file.type)) return ok(url);
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, 2000 / Math.max(im.naturalWidth, 1)), c = document.createElement('canvas');
          c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          ok(c.toDataURL(/png/.test(file.type) ? 'image/png' : 'image/jpeg', 0.86));
        };
        im.onerror = () => ok(url);
        im.src = url;
      };
      fr.readAsDataURL(file);
    });
  }
  function setPicture(img, url) {
    img.removeAttribute('srcset'); img.removeAttribute('data-srcset'); img.removeAttribute('sizes');
    const pic = img.closest('picture'); if (pic) pic.querySelectorAll('source').forEach(s => s.remove());
    img.src = url; if (img.hasAttribute('data-src')) img.setAttribute('data-src', url);
    img.loading = 'eager';
  }

  /* ---------- colours ---------- */
  const rgbOf = c => { const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(c || ''); if (!m) return null; const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]; return a < 0.98 ? null : [+m[1], +m[2], +m[3]]; };
  const hexOf = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  const hexToRgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null; };
  function palette() {
    const w = E.frame.contentWindow, score = new Map();
    const add = (c, n) => { const v = rgbOf(c); if (!v) return; const k = hexOf(v); score.set(k, (score.get(k) || 0) + n); };
    const els = [E.doc.documentElement, E.doc.body, ...E.doc.body.querySelectorAll('*')].slice(0, 5000);
    for (const el of els) {
      if (SKIP.test(el.tagName) || el.closest('[data-ee-ui]')) continue;
      const cs = w.getComputedStyle(el), r = el.getBoundingClientRect(), area = r.width * r.height;
      if (!area && el !== E.doc.documentElement) continue;
      add(cs.backgroundColor, Math.sqrt(area) / 4);
      if (ownText(el)) add(cs.color, 6);
      if (parseFloat(cs.borderTopWidth) > 0) add(cs.borderTopColor, 2);
    }
    return [...score].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k]) => k);
  }
  function swapColor(from, to) {
    const a = hexToRgb(from), b = hexToRgb(to); if (!a || !b || from === to) return;
    const w = E.frame.contentWindow, rgbRe = new RegExp('rgba?\\(\\s*' + a.join('\\s*,\\s*') + '\\s*(,\\s*1(\\.0+)?\\s*)?\\)', 'gi');
    const short = from[1] === from[2] && from[3] === from[4] && from[5] === from[6] ? '#' + from[1] + from[3] + from[5] : null;
    const hexRe = new RegExp(from + '(?![\\w-])' + (short ? '|' + short + '(?![\\w-])' : ''), 'gi');   // not the start of an #id
    const fix = t => t.replace(hexRe, to).replace(rgbRe, to);
    // stylesheets and style attributes first (that reaches :hover and the like), then whatever still shows the old colour
    E.doc.querySelectorAll('style:not([data-ee-ui])').forEach(s => { const t = fix(s.textContent); if (t !== s.textContent) s.textContent = t; });
    E.doc.querySelectorAll('[style]').forEach(el => { const t = fix(el.getAttribute('style')); if (t !== el.getAttribute('style')) el.setAttribute('style', t); });
    E.doc.querySelectorAll('[fill],[stroke]').forEach(el => ['fill', 'stroke'].forEach(k => { const v = el.getAttribute(k); if (v && fix(v) !== v) el.setAttribute(k, fix(v)); }));
    const old = 'rgb(' + a.join(', ') + ')';
    const els = [E.doc.documentElement, E.doc.body, ...E.doc.body.querySelectorAll('*')];
    const todo = [];
    for (const el of els) { if (SKIP.test(el.tagName)) continue; const cs = w.getComputedStyle(el); for (const p of COLOR_PROPS) if (cs.getPropertyValue(p) === old) todo.push([el, p]); }
    for (const [el, p] of todo) el.style.setProperty(p, to, 'important');
  }

  /* ---------- fonts ---------- */
  const firstFamily = f => (f || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
  function pageFonts() {
    const w = E.frame.contentWindow, seen = new Map();
    E.doc.querySelectorAll('h1,h2,h3,p,li,a,button,body').forEach((el, i) => { if (i > 400) return; const f = w.getComputedStyle(el).fontFamily, n = firstFamily(f); if (n && !seen.has(n)) seen.set(n, f); });
    return [...seen];
  }
  function currentFonts() {
    const st = E.doc.querySelector('style[data-ee-fonts]');
    return { head: st?.dataset.head || '', body: st?.dataset.body || '' };
  }
  function setFonts(head, body) {
    let st = E.doc.querySelector('style[data-ee-fonts]');
    if (!head && !body) { if (st) st.remove(); return; }
    if (!st) { st = E.doc.createElement('style'); st.setAttribute('data-ee-fonts', ''); E.doc.head.append(st); }
    st.dataset.head = head; st.dataset.body = body;
    const H = 'h1,h2,h3,h4,h5,h6,h1 *,h2 *,h3 *,h4 *,h5 *,h6 *';
    // icon fonts (<i>, class*=icon, material symbols) keep theirs
    st.textContent = (body ? `body,body *:not(i):not([class*=icon]):not([class*=Icon]):not([class*=material]):not([class*=fa-]){font-family:${body}!important}` : '') +
      (head ? `${H}{font-family:${head}!important}` : '');
  }

  /* ---------- the editor's layout ---------- */
  const view = () => $('editView');
  function status(t) { const s = $('eeStatus'); if (s) s.textContent = t; }
  function renderEditor() {
    view().innerHTML = `<div class="ee">
      <div class="ee-bar">
        <button type="button" class="ghost" id="eeOpen">${ic('arrow-left')} Pages</button>
        <strong class="ee-name" id="eeName"></strong>
        <button type="button" class="ghost icon-btn" id="eeUndo" title="Undo (Ctrl+Z)" aria-label="Undo">${ic('rotate-ccw')}</button>
        <button type="button" class="ghost icon-btn" id="eeRedo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${ic('rotate-cw')}</button>
        <div class="seg" id="eeDevice" role="group" aria-label="Screen"><button type="button" data-d="desktop" class="on" aria-pressed="true">${ic('laptop')} Desktop</button><button type="button" data-d="phone" aria-pressed="false">${ic('smartphone')} Phone</button></div>
        <div class="seg" id="eeMode" role="group" aria-label="Mode"><button type="button" data-m="edit" class="on" aria-pressed="true">${ic('pencil')} Edit</button><button type="button" data-m="preview" aria-pressed="false">${ic('eye')} Preview</button></div>
        <button type="button" class="primary" id="eeDl">Download</button>
      </div>
      <div class="ee-body">
        <div class="ee-stage"><div class="ee-canvas" id="eeCanvas"></div></div>
        <aside class="ee-panel" id="eePanel" aria-label="Edit this page">
          <section class="ee-grp" id="eeSel"></section>
          <div id="eeGroups"></div>
        </aside>
      </div>
      <p class="ee-status" id="eeStatus" role="status"></p>
    </div>`;
    $('eeOpen').onclick = () => { if (E.dirty) commit(); closePage(); };
    $('eeUndo').onclick = undo; $('eeRedo').onclick = redo;
    $('eeDl').onclick = download;
    $('eeDevice').onclick = e => { const b = e.target.closest('button'); if (!b) return; E.device = b.dataset.d; segOn($('eeDevice'), b); $('eeCanvas').classList.toggle('phone', E.device === 'phone'); setTimeout(drawSecBar, 260); };
    $('eeMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; E.preview = b.dataset.m === 'preview'; segOn($('eeMode'), b); if (E.preview) select(null); E.doc?.documentElement.classList.toggle('ee-edit', !E.preview); $('eePanel').classList.toggle('dim', E.preview); drawSecBar(); };
    $('eeCanvas').classList.toggle('phone', E.device === 'phone');
    segOn($('eeDevice'), $('eeDevice').querySelector('[data-d=' + E.device + ']'));
    syncUndo(); renderSelected();
  }
  const segOn = (seg, b) => seg.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  function closePage() { if (E.doc) select(null); flush(); E.frame = null; E.doc = null; renderPicker(); }
  function download() {
    if (!E.doc) return;
    if (E.dirty) commit();
    const blob = new Blob([exportHtml()], { type: 'text/html' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = (E.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-page') + '.html'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status('Downloaded. Open the file in any browser, or put it on your host.');
  }

  /* ---------- Selected: what you clicked ---------- */
  const field = (label, control, cls = '') => `<label class="ee-f ${cls}"><span>${label}</span>${control}</label>`;
  function renderSelected() {
    const box = $('eeSel'); if (!box) return;
    const el = E.sel, k = E.kind;
    if (!el) {
      box.innerHTML = `<h4>Selected</h4><p class="ee-hint">${E.doc ? 'Click words on the page to type over them. Click a picture to swap it. Click a gap to pick its whole section.' : ''}</p>`;
      return;
    }
    const w = E.frame.contentWindow, cs = w.getComputedStyle(el);
    if (k === 'text') {
      const a = el.closest('a'), href = a ? a.getAttribute('href') || '' : null;
      box.innerHTML = `<h4>Words</h4><p class="ee-hint">Type on the page to change them. Enter on a heading or button finishes.</p>
        <div class="ee-grid">
          ${field('Colour', `<input type="color" id="eeTColor" value="${hexOf(rgbOf(cs.color) || [0, 0, 0])}">`)}
          ${field('Size', `<span class="ee-step"><button type="button" class="ghost" data-size="-1" aria-label="Smaller">A−</button><output id="eeTSize">${Math.round(parseFloat(cs.fontSize))}px</output><button type="button" class="ghost" data-size="1" aria-label="Bigger">A+</button></span>`)}
          <div class="seg span2" id="eeTStyle" role="group" aria-label="Style">
            <button type="button" data-s="b" aria-pressed="${+cs.fontWeight >= 600}" class="${+cs.fontWeight >= 600 ? 'on' : ''}"><b>B</b></button>
            <button type="button" data-s="i" aria-pressed="${cs.fontStyle === 'italic'}" class="${cs.fontStyle === 'italic' ? 'on' : ''}"><i>I</i></button>
            <button type="button" data-s="left" aria-label="Align left">Left</button><button type="button" data-s="center" aria-label="Centre">Centre</button><button type="button" data-s="right" aria-label="Align right">Right</button>
          </div>
          ${a ? field('Link goes to', `<input type="text" id="eeHref" value="${esc(href)}" placeholder="https://… or #section" spellcheck="false">`, 'span2') : ''}
        </div>
        <div class="ee-acts"><button type="button" class="ghost" id="eeUp">Select its section</button><button type="button" class="ghost danger" id="eeDel">${ic('x')} Remove</button></div>`;
      $('eeTColor').oninput = e => { el.style.setProperty('color', e.target.value, 'important'); };
      $('eeTColor').onchange = () => commit('Colour changed');
      box.querySelectorAll('[data-size]').forEach(b => b.onclick = () => {
        const now = parseFloat(w.getComputedStyle(el).fontSize), next = Math.max(8, Math.round(now * (b.dataset.size > 0 ? 1.12 : 1 / 1.12)));
        el.style.setProperty('font-size', next + 'px', 'important'); $('eeTSize').textContent = next + 'px'; commit('Size changed'); drawSecBar();
      });
      $('eeTStyle').onclick = e => {
        const b = e.target.closest('button'); if (!b) return; const s = b.dataset.s, c = w.getComputedStyle(el);
        if (s === 'b') el.style.setProperty('font-weight', +c.fontWeight >= 600 ? '400' : '700', 'important');
        else if (s === 'i') el.style.setProperty('font-style', c.fontStyle === 'italic' ? 'normal' : 'italic', 'important');
        else el.style.setProperty('text-align', s, 'important');
        commit('Style changed'); renderSelected();
      };
      if (a) $('eeHref').onchange = e => {
        const v = e.target.value.trim(), ok = safeUrl(v);
        if (v && !ok) { status('That link can’t be used. Use a web address, an email (mailto:) or #a-section.'); e.target.value = a.getAttribute('href') || ''; return; }
        a.setAttribute('href', ok || '#'); commit('Link changed');
      };
    } else if (k === 'picture') {
      box.innerHTML = `<h4>Picture</h4>
        <div class="ee-thumb"><img alt="" src="${esc(el.currentSrc || el.src)}"></div>
        <div class="ee-acts"><button type="button" class="primary" id="eePicNew">${ic('image')} Replace picture</button></div>
        <div class="ee-grid">
          ${field('Describe it (for screen readers and search)', `<input type="text" id="eeAlt" value="${esc(el.getAttribute('alt') || '')}">`, 'span2')}
          ${field('Fit', `<select id="eeFit"><option value="">Keep</option><option value="cover">Fill the space</option><option value="contain">Show it all</option></select>`, 'span2')}
        </div>
        <div class="ee-acts"><button type="button" class="ghost" id="eeUp">Select its section</button><button type="button" class="ghost danger" id="eeDel">${ic('x')} Remove</button></div>
        <input type="file" id="eePicFile" accept="image/*" hidden>`;
      $('eePicNew').onclick = () => $('eePicFile').click();
      $('eePicFile').onchange = async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        try { status('Adding your picture…'); setPicture(el, await readPicture(f)); commit('Picture replaced'); renderSelected(); }
        catch (err) { status(err.message); }
      };
      $('eeAlt').onchange = e => { el.setAttribute('alt', e.target.value); commit('Description changed'); };
      $('eeFit').onchange = e => { if (e.target.value) el.style.setProperty('object-fit', e.target.value, 'important'); else el.style.removeProperty('object-fit'); commit('Fit changed'); };
    } else if (k === 'section') {
      const all = sections(), i = all.indexOf(el), bg = rgbOf(cs.backgroundColor);
      const title = (el.querySelector('h1,h2,h3')?.textContent || el.getAttribute('aria-label') || el.id || el.localName).trim().slice(0, 60);
      box.innerHTML = `<h4>Section ${i + 1} of ${all.length}</h4><p class="ee-hint">${esc(title)}</p>
        <div class="ee-acts wrap">
          <button type="button" class="ghost" data-op="up" ${i <= 0 ? 'disabled' : ''}>${ic('arrow-up')} Move up</button>
          <button type="button" class="ghost" data-op="down" ${i >= all.length - 1 ? 'disabled' : ''}>${ic('arrow-down')} Move down</button>
          <button type="button" class="ghost" data-op="copy">${ic('copy')} Duplicate</button>
          <button type="button" class="ghost danger" data-op="remove">${ic('x')} Remove</button>
        </div>
        <div class="ee-grid">${field('Background', `<input type="color" id="eeSecBg" value="${bg ? hexOf(bg) : '#ffffff'}">`)}
          ${field('Space above and below', `<select id="eeSecPad"><option value="">Keep</option><option value="24px">Small</option><option value="64px">Medium</option><option value="120px">Large</option></select>`)}</div>`;
      box.querySelectorAll('[data-op]').forEach(b => b.onclick = () => sectionOp(b.dataset.op, el));
      $('eeSecBg').oninput = e => el.style.setProperty('background-color', e.target.value, 'important');
      $('eeSecBg').onchange = () => commit('Background changed');
      $('eeSecPad').onchange = e => { const v = e.target.value; if (v) { el.style.setProperty('padding-top', v, 'important'); el.style.setProperty('padding-bottom', v, 'important'); } commit('Spacing changed'); drawSecBar(); };
    }
    const up = $('eeUp'); if (up) up.onclick = () => { const s = sectionOf(el); select(s, s ? 'section' : null); };
    const del = $('eeDel'); if (del) del.onclick = removeSel;
  }

  /* ---------- the panel's groups: Colours, Fonts, Page, and any added by other files ---------- */
  const api = { get doc() { return E.doc; }, get selected() { return E.sel; }, commit: l => commit(l), status: t => status(t) };
  function addGroup(g) { if (!g || !g.id || E.groups.some(x => x.id === g.id)) return; E.groups.push(g); if (E.doc) renderGroups(); }
  function renderGroups() {
    const host = $('eeGroups'); if (!host || !E.doc) return;
    const shut = new Map([...host.children].map(d => [d.dataset.group, d.open]));   // keep groups as they were
    host.replaceChildren();
    for (const g of E.groups) {
      const d = document.createElement('details'); d.className = 'ee-grp'; d.open = shut.has(g.id) ? shut.get(g.id) : g.open !== false; d.dataset.group = g.id;
      d.innerHTML = `<summary>${esc(g.title)}</summary><div class="ee-gbody"></div>`;
      host.append(d);
      try { g.render(d.querySelector('.ee-gbody'), api); } catch (err) { console.error(err); d.remove(); }
    }
    renderSelected();
  }

  addGroup({ id: 'colours', title: 'Colours', render(box) {
    const list = palette();
    box.innerHTML = `<p class="ee-hint">The page’s main colours. Change one and it changes everywhere.</p><div class="ee-swatches">${list.map(h => `<label class="ee-sw" title="${h}"><input type="color" value="${h}" data-was="${h}"><span style="background:${h}"></span></label>`).join('')}</div>`;
    box.querySelectorAll('input[type=color]').forEach(inp => {
      inp.oninput = e => { e.target.nextElementSibling.style.background = e.target.value; };
      inp.onchange = e => { const was = e.target.dataset.was, to = e.target.value; status('Changing colour…'); swapColor(was, to); e.target.dataset.was = to; e.target.parentElement.title = to; commit('Colour changed everywhere'); };
    });
  } });

  addGroup({ id: 'fonts', title: 'Fonts', render(box) {
    const used = pageFonts(), cur = currentFonts();
    const opts = sel => `<option value="">Keep the page’s</option>` +
      (used.length ? `<optgroup label="On this page">${used.map(([n, f]) => `<option value="${esc(f)}" ${f === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>` : '') +
      `<optgroup label="Safe on every computer">${SAFE_FONTS.map(([n, f]) => `<option value="${esc(f)}" ${f === sel ? 'selected' : ''}>${n}</option>`).join('')}</optgroup>`;
    box.innerHTML = `<div class="ee-grid">${field('Headings', `<select id="eeFHead">${opts(cur.head)}</select>`, 'span2')}${field('Everything else', `<select id="eeFBody">${opts(cur.body)}</select>`, 'span2')}</div>`;
    const go = () => { setFonts($('eeFHead').value, $('eeFBody').value); commit('Fonts changed'); drawSecBar(); };
    $('eeFHead').onchange = go; $('eeFBody').onchange = go;
  } });

  addGroup({ id: 'page', title: 'Page details', open: false, render(box) {
    const d = E.doc, desc = d.querySelector('meta[name="description" i]');
    box.innerHTML = `<div class="ee-grid">${field('Title in the browser tab', `<input type="text" id="eeTitle" value="${esc(d.title)}">`, 'span2')}
      ${field('Description for search results', `<textarea id="eeDesc" rows="3">${esc(desc ? desc.getAttribute('content') || '' : '')}</textarea>`, 'span2')}</div>`;
    $('eeTitle').onchange = e => { d.title = e.target.value; commit('Title changed'); };
    $('eeDesc').onchange = e => {
      let m = d.querySelector('meta[name="description" i]');
      if (!m) { m = d.createElement('meta'); m.setAttribute('name', 'description'); d.head.append(m); }
      m.setAttribute('content', e.target.value); commit('Description changed');
    };
  } });

  /* ---------- choosing a page ---------- */
  const STARTER = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fern &amp; Field</title>
<style>
*{box-sizing:border-box}body{margin:0;font:17px/1.6 Georgia,serif;color:#1f2a24;background:#f6f3ec}
header{display:flex;justify-content:space-between;align-items:center;padding:22px 6vw}header b{font-size:22px}nav a{margin-left:22px;color:inherit;text-decoration:none;font:15px system-ui,sans-serif}
.hero{padding:9vw 6vw 7vw;display:grid;grid-template-columns:1.1fr 1fr;gap:5vw;align-items:center}
.hero h1{font-size:clamp(40px,6vw,76px);line-height:1.02;margin:0 0 18px;font-weight:400}
.hero p{max-width:34em;margin:0 0 26px}.btn{display:inline-block;background:#2f5d46;color:#fff;padding:13px 24px;border-radius:999px;text-decoration:none;font:600 15px system-ui,sans-serif}
.hero img,.about img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:18px;display:block}
.cards{padding:5vw 6vw;display:grid;grid-template-columns:repeat(3,1fr);gap:22px;background:#fff}
.cards h2{grid-column:1/-1;font-weight:400;font-size:38px;margin:0 0 6px}.card{padding:26px;border:1px solid #e3dccd;border-radius:16px}.card h3{margin:0 0 6px;font-size:21px}.card p{margin:0;font-size:16px;color:#4b5650}
.about{padding:7vw 6vw;display:grid;grid-template-columns:1fr 1fr;gap:5vw;align-items:center}.about h2{font-weight:400;font-size:38px;margin:0 0 12px}
.cta{margin:0 6vw 6vw;padding:5vw;border-radius:24px;background:#2f5d46;color:#f6f3ec;text-align:center}.cta h2{font-weight:400;font-size:40px;margin:0 0 10px}.cta .btn{background:#f6f3ec;color:#2f5d46}
footer{padding:28px 6vw;font:14px system-ui,sans-serif;color:#5d665f;display:flex;justify-content:space-between}
@media(max-width:760px){.hero,.about,.cards{grid-template-columns:1fr}nav{display:none}}
</style></head><body>
<header><b>Fern &amp; Field</b><nav><a href="#what">What we do</a><a href="#about">About</a><a href="#contact">Contact</a></nav></header>
<section class="hero"><div><h1>Gardens that look after themselves.</h1><p>We plan, plant and care for small gardens across the city, with plants that suit your light, your soil and your week.</p><a class="btn" href="#contact">Book a visit</a></div>
<img alt="A green garden" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 600'%3E%3Crect width='800' height='600' fill='%23cfd8c4'/%3E%3Ccircle cx='620' cy='150' r='70' fill='%23f1d58a'/%3E%3Cpath d='M0 430 Q200 330 400 420 T800 400 V600 H0Z' fill='%237d9b76'/%3E%3Cpath d='M0 500 Q250 420 520 500 T800 480 V600 H0Z' fill='%232f5d46'/%3E%3C/svg%3E"></section>
<section class="cards" id="what"><h2>What we do</h2><div class="card"><h3>Plan</h3><p>A walk round your space and a simple drawing of what could grow where.</p></div><div class="card"><h3>Plant</h3><p>We bring the plants, the soil and the tools, and leave it tidy.</p></div><div class="card"><h3>Care</h3><p>Visits through the year to prune, feed and swap what didn’t thrive.</p></div></section>
<section class="about" id="about"><img alt="Hands planting a seedling" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 600'%3E%3Crect width='800' height='600' fill='%23e6dcc6'/%3E%3Cpath d='M400 520 V300' stroke='%232f5d46' stroke-width='14'/%3E%3Cpath d='M400 360 C320 340 290 270 300 220 C360 230 400 280 400 360Z M400 330 C470 300 520 240 510 190 C450 200 405 250 400 330Z' fill='%237d9b76'/%3E%3Crect y='500' width='800' height='100' fill='%23a2825c'/%3E%3C/svg%3E"><div><h2>Small team, big on soil</h2><p>We’re three gardeners who think the best garden is the one you actually enjoy. No pesticides, no plastic grass, and no garden too small.</p></div></section>
<section class="cta" id="contact"><h2>Let’s grow something.</h2><p>Tell us about your garden and we’ll come and have a look.</p><a class="btn" href="mailto:hello@example.com">Email us</a></section>
<footer><span>© Fern &amp; Field</span><span>hello@example.com</span></footer>
</body></html>`;

  async function renderPicker() {
    const v = view(); if (!v) return;
    const styles = [...(state.styles || []), ...(state.saved || []).filter(s => !(state.styles || []).some(x => x.id === s.id))].filter(s => s && s.pal && !s._built && !s.story).slice(0, 24);
    const mine = !!state.srcPrep;
    v.innerHTML = `<div class="ee-pick">
      <div class="ee-cards">
        <button type="button" class="ee-card" id="eeDraft" hidden><span class="ee-ic">${ic('history')}</span><b>Carry on editing</b><small id="eeDraftName"></small></button>
        <button type="button" class="ee-card" id="eeMine" ${mine ? '' : 'hidden'}><span class="ee-ic">${ic('file')}</span><b>My site</b><small>The page you linked or dropped in, as it is</small></button>
        <button type="button" class="ee-card" id="eeFileBtn"><span class="ee-ic">${ic('import')}</span><b>A page from my computer</b><small>Any .html file</small></button>
        <button type="button" class="ee-card" id="eeStarter"><span class="ee-ic">${ic('plus')}</span><b>A simple starter page</b><small>A small business page to make your own</small></button>
      </div>
      ${styles.length ? `<h3 class="ee-sub">Or one of your styles</h3><div class="ee-styles">${styles.map((s, i) => `<button type="button" class="ee-style" data-i="${i}"><span class="sw">${[s.pal.bg, s.pal.surface, s.pal.accent, s.pal.text].map(c => `<i style="background:${esc(c)}"></i>`).join('')}</span><b>${esc(s.name)}</b><small>${esc(s.label || '')}${s.live ? ' · animated' : ''}</small></button>`).join('')}</div>`
        : `<p class="ee-hint">Styles you make in Explore show up here too.</p>`}
      <input type="file" id="eeFile" accept=".html,.htm,text/html" hidden>
    </div>`;
    $('eeMine').onclick = () => open(state.srcPrep, { name: state.model?.brand || 'My site', from: 'mine', base: state.base });
    $('eeFileBtn').onclick = () => $('eeFile').click();
    $('eeFile').onchange = e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      if (f.size > 30 * 1024 * 1024) { toast('That file is over 30 MB'); return; }
      f.text().then(t => open(t, { name: f.name.replace(/\.html?$/i, ''), from: 'file' }));
    };
    $('eeStarter').onclick = () => open(STARTER, { name: 'Fern & Field', from: 'starter' });
    v.querySelectorAll('.ee-style').forEach(b => b.onclick = () => openStyle(styles[+b.dataset.i]));
    const d = await readDraft();
    if (d && d.html && view().querySelector('#eeDraft')) {
      $('eeDraft').hidden = false; $('eeDraftName').textContent = d.name + ' · ' + new Date(d.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
      $('eeDraft').onclick = () => open(d.html, { name: d.name, from: d.from, live: d.live });
    }
  }
  async function openStyle(s) {
    try {
      // a saved style needs your site read first
      if (!state.model && !s.originalPage) {
        if (!$('src').value.trim()) return toast('Link to your site or drop in its HTML first');
        busy('Reading your site…'); if (!await loadSource()) return;
      }
      busy('Opening ' + s.name + '…'); await restoreDesign(s); open(renderPage(viewModel(), s, { base: state.base }), { name: s.name, from: 'style', live: !!s.live }); }
    catch (e) { console.error(e); toast('That style couldn’t be opened here'); }
    finally { busy(null); }
  }

  VIEWS.edit = () => { if (!E.frame) renderPicker(); else if (E.doc) setTimeout(drawSecBar, 50); };

  // the full preview gets "Easy edit": the same page, in this tab
  const btn = document.createElement('button');
  btn.className = 'ghost'; btn.id = 'eeFromModal'; btn.textContent = 'Easy edit'; btn.title = 'Open this page in the Easy editor';
  $('mVar').before(btn);
  btn.onclick = () => { const s = state.current; if (!s) return; closeModal(); setView('edit').then(() => openStyle(s)); };
  MODAL_HOOKS.push(() => { const s = state.current; btn.hidden = !s || !!s._built || !!s.story || !!s._tgt; });

  window.easyEditor = { addGroup, open, get doc() { return E.doc; } };
  // tests reach the pure parts through this
  window.__easyEditTest = { hold, rgbOf, hexOf, hexToRgb, firstFamily };
})();
