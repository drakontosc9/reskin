/* Reskin Studio — one tab, three connected workspaces on the same project:
   - Site:      pick a template (look) for your existing page
   - Component: save UI pieces into your account (or this browser)
   - Editor:    drag a component onto a button / heading / card / section of your page;
                Studio asks a few plain questions (new or replacing? what does it say? what happens on click?)
                and writes the code behind the scenes.
   Edits live in B.project.edits and are applied by a small runtime inside the composed page,
   so the Build tab, "Open full page" and "Download site" all include them.
   Needs engine.js, app.js, builder.js. */

const S = {
  device: 'desktop',
  drag: null,          // component id being dragged from the rail
  swapFor: null,       // { editId | blockId } waiting for "pick the component to swap in"
  flash: null,         // component to highlight in the rail (e.g. from the Library)
  addAt: null,         // { scope, pos } waiting for "pick the component to add there"
  tab: 'add',          // the side panel: add | sections | styles
  sec: null,           // the section you're working on
  look: 'edit',        // the stage: edit | try (links work) | code
  live: null,          // the stage's frame, once it's ready to be updated in place
  html: '',            // what it's showing
  stageKey: '',        // and which page of which project that is
  edits: [],
  matched: null,       // design already applied to the page on import
  mode: 'edit',        // (kept for older code paths in builder.js / shell.js)
}
const TILE_SIZES = [['auto', 'Auto', 'Picks a size from the component’s shape'], ['s', 'Small', '1×1'], ['wide', 'Wide', '2×1'], ['tall', 'Tall', '1×2'], ['big', 'Big', '2×2'], ['band', 'Band', 'full width, 1 row'], ['full', 'Full width', 'full width, 2 rows']];
const sizeName = v => (TILE_SIZES.find(x => x[0] === v) || TILE_SIZES[0])[1];
const KIND_NAMES = { button: 'button', link: 'link', heading: 'heading', text: 'text', image: 'image', card: 'card', section: 'section', node: 'part' };
const isClicky = k => k === 'button' || k === 'link';
const quote = s => `“${String(s || '').trim().slice(0, 40)}${String(s || '').trim().length > 40 ? '…' : ''}”`;
const newEditId = () => 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function projectEdits() {
  const p = B.project; if (!p.edits) p.edits = [];
  // a section can be removed in Build: drop the changes that pointed into it
  const ok = sc => sc === 'nav' || sc === 'footer' || p.blocks.some(b => b.id === sc);
  if (p.edits.some(e => !ok(e.target.scope))) p.edits = p.edits.filter(e => ok(e.target.scope));
  return p.edits;
}
const editById = id => (B.project && B.project.edits || []).find(e => e.id === id);
const sameAddr = (a, b) => a && b && a.scope === b.scope && a.kind === b.kind && a.idx === b.idx && (a.path || '') === (b.path || '');
function blockLabel(id) { const b = B.project.blocks.find(x => x.id === id); return b ? b.label : 'that part'; }

/* ------------------------------------------------------------------ code that runs inside the page */
// Runs inside one component's frame. The frame never sizes itself: it reports where its content is
// (box) and how far it reaches (sw/sh), and the page decides how big the frame is. That's what stops
// full-screen components (min-h-screen, 100vh) from growing forever.
function __rkElem(D) {
  var SEL = 'button,a,[role=button],input[type=submit],input[type=button]';
  function label() {
    if (!D.text) return;
    var b = document.querySelector(SEL); if (!b) return;
    if (b.tagName === 'INPUT') { b.value = D.text; return; }
    if (!b.offsetHeight && performance.now() < 4000) return;   // its frame isn't laid out yet: its own size comes first (called again)
    if (!b.__rkH) b.__rkH = b.offsetHeight;
    var w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), best = null, n;
    while ((n = w.nextNode())) if (n.nodeValue.trim() && (!best || n.nodeValue.trim().length > best.nodeValue.trim().length)) best = n;
    if (best) { if (best.nodeValue.trim() !== D.text) best.nodeValue = D.text; } else b.appendChild(document.createTextNode(D.text));
    roomFor(b);
  }
  // made for an icon or fewer words: let it grow to hold these, keeping its height, its ends and its icon beside them
  function roomFor(b) {
    var h = b.__rkH, cs = getComputedStyle(b); if (b.__rkRoom || !h) return;
    // what's inside, as drawn: a button that centres its contents doesn't report them as overflowing
    var rg = document.createRange(); rg.selectNodeContents(b); var q = rg.getBoundingClientRect(), r = b.getBoundingClientRect(), round = /%/.test(cs.borderTopLeftRadius) || parseFloat(cs.borderTopLeftRadius) >= h / 2 - 1;
    var side = round ? Math.min(h * .2, 10) : 0;   // words may not run into a round end
    if (q.left >= r.left + side && q.right <= r.right - side && q.top >= r.top - 1 && q.bottom <= r.bottom + 1 && b.offsetHeight <= h + 2) return;
    b.__rkRoom = true;
    var pad = function (v) { return Math.max(parseFloat(v) || 0, Math.round(h * .38)) + 'px'; }, long = D.text.length > 34;
    var css = { 'box-sizing': 'border-box', width: 'max-content', 'min-width': h + 'px', 'max-width': long ? '320px' : 'none', height: 'auto', 'min-height': h + 'px', 'max-height': 'none', 'aspect-ratio': 'auto',
      'padding-left': pad(cs.paddingLeft), 'padding-right': pad(cs.paddingRight), 'white-space': long ? 'normal' : 'nowrap', flex: 'none' };
    if (/%/.test(cs.borderTopLeftRadius)) css['border-radius'] = '999px';   // a circle becomes a pill
    if (b.querySelector('svg,img') && !/flex/.test(cs.display)) { css.display = 'inline-flex'; }
    if (b.querySelector('svg,img')) { css['flex-direction'] = 'row'; css['align-items'] = 'center'; css['justify-content'] = 'center'; css.gap = '8px'; }
    for (var k in css) b.style.setProperty(k, css[k], 'important');
  }
  // The part of an element you can see: what its overflow-hidden parents cut off doesn't count (a ripple growing inside
  // a button). Ask for parents before their children; fixed and absolute ones are only cut by what holds them.
  function seenPart() {
    var info = new Map(), none = { flow: null, abs: null, fix: null };
    return function (el) {
      var cs = getComputedStyle(el), r = el.getBoundingClientRect(), up = info.get(el.parentElement) || none;
      var c = cs.position === 'fixed' ? up.fix : cs.position === 'absolute' ? up.abs : up.flow;
      var L = r.left, T = r.top, R = r.right, B = r.bottom;
      var out = c ? { left: Math.max(L, c.left), top: Math.max(T, c.top), right: Math.min(R, c.right), bottom: Math.min(B, c.bottom) } : { left: L, top: T, right: R, bottom: B };
      var cutX = cs.overflowX !== 'visible', cutY = cs.overflowY !== 'visible', inner = c;
      if ((cutX || cutY) && !/^(inline|contents)$/.test(cs.display)) inner = {
        left: cutX ? out.left : c ? c.left : -1e9, right: cutX ? out.right : c ? c.right : 1e9, top: cutY ? out.top : c ? c.top : -1e9, bottom: cutY ? out.bottom : c ? c.bottom : 1e9 };
      var moved = (cs.transform && cs.transform !== 'none') || (cs.filter && cs.filter !== 'none');
      info.set(el, { flow: inner, abs: moved || cs.position !== 'static' ? inner : up.abs, fix: moved ? inner : up.fix });
      out.width = out.right - out.left; out.height = out.bottom - out.top;
      return out;
    };
  }
  // where the content is, ignoring full-screen wrappers (a min-h-screen div is not "content")
  function box() {
    if (!document.body) return null;
    var vw = innerWidth, vh = innerHeight, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, all = document.body.getElementsByTagName('*');
    var part = seenPart();
    BG = opaque(document.body) || opaque(document.documentElement) || darkCanvas(); var stage = [document.documentElement, document.body];
    for (var i = 0; i < all.length && i < 3000; i++) {
      var el = all[i]; if (/^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT|BR)$/.test(el.tagName)) continue;
      var r = part(el); if (r.width < 1 || r.height < 1) continue;
      // a full-screen wrapper: its colour is the backdrop — but a full-screen canvas, video or picture IS the
      // component (a WebGL lens, a shader), not staging
      if (r.width >= vw * 0.97 && r.height >= vh * 0.9 && !/^(CANVAS|VIDEO|IMG|SVG|IFRAME|PICTURE)$/i.test(el.tagName)) { BG = opaque(el) || BG; stage.push(el); continue; }
      if (r.width >= vw * 0.97 && bare(el)) continue;   // a full-width layout wrapper (React's #root, a flex row) isn't content either
      x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
    }
    if (x1 <= x0) return null;
    // the content brings its own surface (a white card on a grey demo page): the backdrop was only staging
    if (BG) for (var j = 0; j < all.length && j < 3000; j++) {
      var q = all[j].getBoundingClientRect();
      if (Math.abs(q.left - x0) < 3 && Math.abs(q.top - y0) < 3 && Math.abs(q.right - x1) < 3 && Math.abs(q.bottom - y1) < 3) { if (opaque(all[j])) { BG = null; unstage(stage); } break; }
    }
    // in a pop-up there's only the component: what it sat on becomes the colour the page is dimmed with, so it still reads
    if (POP) { if (BG) { POPBG = BG; unstage(stage); } BG = POPBG || darkWords(); }
    return { x: Math.floor(x0 + scrollX), y: Math.floor(y0 + scrollY), w: Math.ceil(x1 - x0), h: Math.ceil(y1 - y0), full: (x1 - x0) >= vw * 0.85 && (y1 - y0) >= vh * 0.6 };
  }
  // the colour the component sits on, if it brings its own (a dark card UI on a black page); null = see-through
  var BG = null, POP = !!D.pop, POPBG = null;
  function opaque(el) {
    if (!el) return null; var c = getComputedStyle(el), m = /rgba?\(([^)]+)\)/.exec(c.backgroundColor);
    if (c.backgroundImage && c.backgroundImage !== 'none') return c.backgroundImage.indexOf('gradient') >= 0 ? c.backgroundImage : null;
    if (!m) return null; var a = m[1].split(','); return a.length < 4 || +a[3] > 0.5 ? c.backgroundColor : null;
  }
  // A dark color-scheme with no background of its own: in a frame on a light page, the browser fills it with black.
  function darkCanvas() {
    var s = getComputedStyle(document.documentElement).colorScheme;
    return /dark/.test(s) && (!/light/.test(s) || matchMedia('(prefers-color-scheme:dark)').matches) ? 'rgb(18, 18, 18)' : null;
  }
  // what it sat on, taken away. Its fields and buttons stay dark if they were.
  function unstage(stage) {
    stage.forEach(function (x) { x.style.setProperty('background', 'transparent', 'important'); });
    if (!darkCanvas()) return;
    var ink = getComputedStyle(document.body).color;
    document.body.style.setProperty('color-scheme', 'dark', 'important'); document.documentElement.style.setProperty('color-scheme', 'light', 'important');
    if (getComputedStyle(document.body).color !== ink) document.body.style.color = ink;   // it was the browser's own light words
  }
  // any colour as [r, g, b, a], however it's written (Tailwind 4 uses oklch)
  var INK = null, INKS = {};
  function rgba(c) {
    if (INKS[c]) return INKS[c];
    INK = INK || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    INK.clearRect(0, 0, 1, 1); INK.fillStyle = c; INK.fillRect(0, 0, 1, 1);
    return INKS[c] = INK.getImageData(0, 0, 1, 1).data;
  }
  // in a pop-up, with nothing behind its words: white if most are dark (they'd be lost on the dimmed page), else null
  function darkWords() {
    var dark = 0, light = 0, w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      var len = n.nodeValue.trim().length, el = n.parentElement; if (!len || !el.getClientRects().length) continue;
      var c = rgba(getComputedStyle(el).color), on = false; if (c[3] < 100) continue;
      for (; el && !on; el = el.parentElement) { var cs = getComputedStyle(el); on = cs.backgroundImage !== 'none' || rgba(cs.backgroundColor)[3] > 127; }
      if (on) continue;
      if (c[0] * .3 + c[1] * .59 + c[2] * .11 < 128) dark += len; else light += len;
    }
    return dark > light ? '#fff' : null;
  }
  // nothing of its own to see: no colour, border, shadow, words or media — only holds other things
  function bare(el) {
    if (/^(IMG|SVG|CANVAS|VIDEO|INPUT|BUTTON|TEXTAREA|SELECT|IFRAME|HR)$/i.test(el.tagName) || opaque(el)) return false;
    var c = getComputedStyle(el);
    if (parseFloat(c.borderTopWidth) || parseFloat(c.borderBottomWidth) || (c.boxShadow && c.boxShadow !== 'none')) return false;
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return false;
    return true;
  }
  // pointed at just now: a hover effect may be playing (or still ending)
  var hovAt = -1e9;
  ['mousemove', 'mouseout'].forEach(function (t) { document.addEventListener(t, function () { hovAt = performance.now(); }, { capture: true, passive: true }); });
  // ---- it's Reskin's own menu (appbar.js): anything clickable that says where it goes asks to go there.
  // The words are compared without spaces or counts ("Library (7)"), once or repeated (a hover effect often holds them twice).
  var appN = null, appAt = null, appShown = null;   // where you are · what the component was last told (or chosen in it)
  function wordsOf(el) { return (el.textContent || '').replace(/\s+/g, '').replace(/[(\[]?\d+\+?[)\]]?/g, '').toLowerCase(); }
  function goesTo(el) {
    var t = wordsOf(el);
    for (var i = 0; t && i < D.app.length; i++) if (t.split(D.app[i].text.replace(/\s+/g, '').toLowerCase()).join('') === '') return D.app[i];
    return null;
  }
  function recount(el) {   // a saved copy still has the count from when it was saved
    for (var n, w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); (n = w.nextNode());) { var v = n.nodeValue.replace(/\d+\+?/, appN); if (v !== n.nodeValue) n.nodeValue = v; }
  }
  // A saved copy has none of its page's code, so what looked chosen then would look chosen for good. If one place looks
  // different from all the others (it, or what holds it), that look follows where you are.
  var LOOK = null, LOOKS = ['class', 'style', 'aria-selected', 'aria-current', 'data-state', 'data-active'];
  function looksOf(el) { return LOOKS.map(function (a) { var v = (el.getAttribute(a) || '').trim(); return a === 'class' ? v.split(/\s+/).sort().join(' ') || null : v || null; }); }
  function moveLook(all) {
    if (!appAt) return;
    if (!LOOK) {
      var views = [], els = [];
      all.forEach(function (el) { var g = goesTo(el); if (g && g.main && shown(el) && views.indexOf(g.view) < 0) { views.push(g.view); els.push(el); } });
      for (var up = 0; els.length > 2 && up < 3 && !LOOK; up++) {
        if (els.some(function (x, i) { return !x || x === document.body || els.indexOf(x) !== i; })) break;   // they share it: it can't say which is chosen
        var sig = els.map(function (x) { return JSON.stringify(looksOf(x)); });
        var odd = sig.map(function (s, i) { return i; }).filter(function (i) { return sig.indexOf(sig[i]) === sig.lastIndexOf(sig[i]); });
        if (odd.length === 1) LOOK = { views: views, els: els, on: looksOf(els[odd[0]]), off: looksOf(els[(odd[0] + 1) % els.length]) };
        els = els.map(function (x) { return x && x.parentElement; });
      }
      if (!LOOK) return;
      document.documentElement.setAttribute('data-rk-look', '');
    }
    if (LOOK.at === appAt) return; LOOK.at = appAt;
    LOOK.els.forEach(function (el, i) {
      var want = LOOK.views[i] === appAt ? LOOK.on : LOOK.off;
      LOOKS.forEach(function (a, k) { if (want[k] == null) el.removeAttribute(a); else el.setAttribute(a, want[k]); });
      el.removeAttribute('data-rk-at');   // marked again below
    });
  }
  function appLinks() {   // marks where you are, and says which places can be reached right now
    var can = {}, here = null, all = document.querySelectorAll('a,button,[role=menuitem],[role=tab],[role=link],[role=button]');
    if (D.still) moveLook(all);
    all.forEach(function (el) {
      var g = goesTo(el); if (!g || !g.main) return;
      if (g.view === 'library' && appN != null) recount(el);
      var r = el.getBoundingClientRect(), at = g.view === appAt;
      if (shown(el) && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) { can[g.view] = 1; if (at && !here) here = el; }
      if (at !== (el.getAttribute('data-rk-at') === '1')) { if (at) { el.setAttribute('data-rk-at', '1'); el.setAttribute('aria-current', 'page'); } else { el.removeAttribute('data-rk-at'); el.removeAttribute('aria-current'); } }
    });
    // a menu that lights up what you choose (a sliding pill) only knows about clicks: give it one, unless it opens something
    if (here && appShown !== appAt) { appShown = appAt; if (!here.hasAttribute('aria-haspopup') && !here.hasAttribute('aria-expanded')) here.click(); }
    return Object.keys(can).length;
  }
  if (D.app) {
    var ast = document.createElement('style'); ast.textContent = 'html:not([data-rk-look]) [data-rk-at]{text-decoration:underline!important;text-decoration-thickness:2px!important;text-underline-offset:.4em!important}';
    (document.head || document.documentElement).appendChild(ast);
    addEventListener('click', function (e) {
      for (var el = e.target; el && el.nodeType === 1 && el !== document.body; el = el.parentElement) {
        var g = goesTo(el);
        if (!g) { if (partOf(el) !== el || !wordsOf(el)) continue; break; }   // its icon, its count or one of its letters was pressed: look further out
        if (partOf(el) === el) { if (el.closest('a[href]')) e.preventDefault(); if (e.isTrusted) { appShown = g.view; parent.postMessage({ rkApp: g.view }, '*'); } return; }
      }
    }, true);
    addEventListener('message', function (e) { if (e.source === parent && e.data && 'rkAppAt' in e.data) { appAt = e.data.rkAppAt; appN = e.data.n; report(); } });
  }
  // ---- a modal it opens covers the whole page, not just its own frame: the page lifts this frame over everything
  // until it closes. Only one that's opened by pressing something counts, never one that's simply there.
  var MODAL = false, modalT = null, pressed = -1e9;
  var mst = document.createElement('style');
  mst.textContent = 'html[data-rk-modal],html[data-rk-modal] body{background:transparent!important}html[data-rk-modal] body{visibility:hidden!important}html[data-rk-modal] [data-rk-over]{visibility:visible!important}';
  (document.head || document.documentElement).appendChild(mst);
  function modals() {
    var out = [];
    document.querySelectorAll('dialog[open],[aria-modal="true"],[role=dialog],[role=alertdialog]').forEach(function (el) {
      var over = el.matches('[aria-modal="true"]'); try { over = over || el.matches(':modal'); } catch (x) {}
      if (over && shown(el)) out.push(el);
    });
    // one that's only a fixed cover over everything, with something on it
    if (!out.length) document.querySelectorAll('body *').forEach(function (el) {
      if (out.length > 4) return; var cs = getComputedStyle(el); if (cs.position !== 'fixed' || cs.pointerEvents === 'none' || el.__rkWasThere) return;
      var r = el.getBoundingClientRect(); if (r.width >= innerWidth * .97 && r.height >= innerHeight * .97 && shown(el) && cs.opacity !== '0') out.push(el);
    });
    return out;
  }
  function modalCheck() {
    var list = MODAL || performance.now() - pressed < 1500 ? modals() : [], on = list.length > 0;
    if (on) {   // it, and what's drawn with it (a dimmed cover beside its panel)
      document.querySelectorAll('[data-rk-over]').forEach(function (x) { if (list.indexOf(x) < 0 && getComputedStyle(x).position !== 'fixed') x.removeAttribute('data-rk-over'); });
      list.forEach(function (el) { el.setAttribute('data-rk-over', ''); for (var p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') p.setAttribute('data-rk-over', ''); });
      document.querySelectorAll('body *').forEach(function (el) { if (!el.__rkWasThere && getComputedStyle(el).position === 'fixed') el.setAttribute('data-rk-over', ''); });
    }
    if (on === MODAL) return;
    MODAL = on; document.documentElement.toggleAttribute('data-rk-modal', on);
    if (!on) document.querySelectorAll('[data-rk-over]').forEach(function (x) { x.removeAttribute('data-rk-over'); });
    clearInterval(modalT); if (on) modalT = setInterval(modalCheck, 120);
    parent.postMessage({ rkModal: on }, '*');
    if (!on) { last = ''; setTimeout(report, 80); }
  }
  ['click', 'keydown'].forEach(function (t) { document.addEventListener(t, function (e) {
    if (PICK || WORDS || (t === 'keydown' && !/^(Enter| )$/.test(e.key))) return;
    if (!MODAL) document.querySelectorAll('body *').forEach(function (el) { if (getComputedStyle(el).position === 'fixed' && shown(el)) el.__rkWasThere = true; });
    pressed = performance.now(); [0, 60, 250, 700].forEach(function (ms) { setTimeout(modalCheck, ms); });
  }, true); });
  // linked to one of your buttons, a component that's a modal opens straight away: not its own button first
  if (D.pop) [250, 900, 2200].forEach(function (ms) { setTimeout(function () {
    if (MODAL || modals().length) return;
    var dlg = document.querySelector('dialog:not([open])'), b = dlg ? null : document.querySelector('[aria-haspopup="dialog"]');
    if (!dlg && !b) return;
    pressed = performance.now();
    if (dlg) try { dlg.showModal(); } catch (x) {} else b.click();
    [0, 60, 250].forEach(function (t) { setTimeout(modalCheck, t); });
  }, ms); });
  ['close', 'cancel', 'toggle'].forEach(function (t) { document.addEventListener(t, function () { setTimeout(modalCheck, 0); }, true); });
  var last = '';
  function report() {
    if (MODAL) return;   // its size while it's over the page isn't its size on it
    var b = box(), de = document.documentElement;
    var msg = { rkE: D.id, box: b, bg: BG, err: window.__reskinErr || null, sw: de.scrollWidth, sh: de.scrollHeight, vw: innerWidth, vh: innerHeight };
    if (D.app) { msg.links = appLinks(); msg.clicks = document.querySelectorAll('a,button,summary,input,select,[role=button],[role=menuitem],[role=tab],[role=link],[onclick],[tabindex]').length; }
    if (D.mode === 'crop') msg.hov = document.documentElement.matches(':hover') || performance.now() - hovAt < 1500 || (document.hasFocus() && document.activeElement && document.activeElement.matches('input,textarea,select,[contenteditable]'));
    var k = JSON.stringify(msg); if (k !== last) { last = k; parent.postMessage(msg, '*'); }
  }
  // pointed at, pressed or typed in: it may be opening, so its size is followed as it happens
  if (D.mode === 'crop') {
    var followTo = 0, following = false, follow = function () { report(); if (performance.now() < followTo) requestAnimationFrame(follow); else following = false; };
    ['mouseover', 'mouseout', 'click', 'focusin', 'focusout', 'transitionrun', 'transitionend'].forEach(function (t) {
      document.addEventListener(t, function () { if (t === 'focusout') hovAt = performance.now(); followTo = performance.now() + 700; if (!following) { following = true; requestAnimationFrame(follow); } }, { capture: true, passive: true });
    });
  }
  // ---- parts of the component that are linked to the site (a folder, a file, a menu item…)
  // the clickable thing is the outermost element of a pointer-cursor run (cursor is inherited), or a real control
  function partOf(el) {
    var best = null;
    for (var x = el; x && x.nodeType === 1 && x !== document.body; x = x.parentElement) {
      if (x.matches('button,a,[role=button],[role=menuitem],[role=tab],input,select,textarea,summary,label')) return x;
      if (getComputedStyle(x).cursor === 'pointer') best = x; else if (best) break;
    }
    return best || el;
  }
  function labelOf(el) {
    var t = (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || el.innerText || el.textContent || '').trim().split('\n')[0];
    return t.replace(/\s+/g, ' ').slice(0, 40) || ({ div: 'Box', span: 'Text', a: 'Link', button: 'Button', img: 'Picture', svg: 'Icon', li: 'List item', ul: 'List', section: 'Section', article: 'Card', canvas: 'Animation', video: 'Video', input: 'Field' })[el.tagName.toLowerCase()] || 'Part';
  }
  function pathOf(el) {
    var parts = [];
    for (var x = el; x && x !== document.body && x.parentElement; x = x.parentElement) {
      var i = 1, s = x; while ((s = s.previousElementSibling)) if (s.tagName === x.tagName) i++;
      parts.unshift(x.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
    }
    return 'body>' + parts.join('>');
  }
  function resolve(l) {   // by its place in the page; if the component re-arranged itself, by its words
    var el = null; try { el = document.querySelector(l.path); } catch (e) {}
    if (el && (!l.label || labelOf(el) === l.label)) return el;
    var all = document.body.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) if (labelOf(all[i]) === l.label && partOf(all[i]) === all[i]) return all[i];
    return el;
  }
  var LINKS = D.links || [], PICK = false, ph = null;
  var pst = document.createElement('style');
  pst.textContent = '[data-rk-ph]{outline:2px dashed #ff5b37!important;outline-offset:2px;cursor:crosshair!important}[data-rk-linked]{outline:2px solid #2f9e5b!important;outline-offset:2px}';
  (document.head || document.documentElement).appendChild(pst);
  function markLinked(on) {
    document.querySelectorAll('[data-rk-linked]').forEach(function (x) { x.removeAttribute('data-rk-linked'); });
    if (on) LINKS.forEach(function (l) { var el = resolve(l); if (el) el.setAttribute('data-rk-linked', ''); });
  }
  document.addEventListener('click', function () { parent.postMessage({ rkElClick: D.id }, '*'); }, true);   // so the page knows which section you're in
  addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.rkFix && FX) FX.on(d.rkFix);
    if (d.rkReport) { last = ''; report(); }   // it was moved: the page wants its size again
    if (d.rkListParts) {
      var seen = [], parts = [], all = document.body ? document.body.getElementsByTagName('*') : [];
      for (var i = 0; i < all.length && parts.length < 40; i++) {
        var el = all[i]; if (/^(SCRIPT|STYLE|SVG|PATH|svg|path)$/.test(el.tagName)) continue;
        var pt = partOf(el); if (pt !== el || seen.indexOf(el) >= 0) continue;
        var isCtl = el.matches('button,a,[role=button],[role=menuitem],[role=tab],summary,label') || getComputedStyle(el).cursor === 'pointer';
        var r = el.getBoundingClientRect(); if (!isCtl || r.width < 4 || r.height < 4) continue;
        seen.push(el); parts.push({ path: pathOf(el), label: labelOf(el) });
      }
      parent.postMessage({ rkPartsOf: { id: D.id, parts: parts } }, '*');
    }
    if ('rkPickMode' in d) { PICK = d.rkPickMode || false; if (!PICK && ph) { ph.removeAttribute('data-rk-ph'); ph = null; } markLinked(PICK === true); }
    if (d.rkPickParent) { var cur = resolve(d.rkPickParent), up = cur && cur.parentElement; if (up && up !== document.body && up !== document.documentElement) parent.postMessage({ rkInnerPick: { id: D.id, path: pathOf(up), label: labelOf(up), detail: true, cs: snap(up) } }, '*'); }
    if (d.rkInnerSet) { var it = d.rkInnerSet, at = -1; INNER.forEach(function (x, i) { if (x.path === it.path) at = i; }); if (at >= 0) INNER[at] = it; else INNER.push(it); applyInner(it); }
  });
  // "Something isn't right" (fix.js): finds and fixes problems in here too
  var FX = D.fix && window.__rkFix ? __rkFix({ inside: true, addr: function (el) { return { path: pathOf(el), label: labelOf(el) }; }, find: resolve, post: function (m) { parent.postMessage(m, '*'); } }) : null;
  // "Edit in detail": any part can be chosen (not just clickable ones), and its edits are applied here
  var INNER = D.inner || [];
  function detailOf(el) { if (el.closest && el.closest('svg')) return el.closest('svg'); return el; }
  function snap(el) {
    var cs = getComputedStyle(el), own = '';
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) own += n.nodeValue;
    var bg = cs.backgroundColor; for (var x = el; x && (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent'); x = x.parentElement) bg = getComputedStyle(x).backgroundColor;
    return { color: cs.color, bg: bg, fs: parseFloat(cs.fontSize), pad: parseFloat(cs.paddingTop), mt: parseFloat(cs.marginTop), mb: parseFloat(cs.marginBottom), radius: parseFloat(cs.borderTopLeftRadius), align: cs.textAlign,
      text: own.trim() ? (el.innerText || el.textContent || '').trim().slice(0, 400) : null, tag: el.tagName.toLowerCase() };
  }
  function setTxt(el, t) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), best = null, n;
    while ((n = w.nextNode())) if (n.nodeValue.trim() && (!best || n.nodeValue.trim().length > best.nodeValue.trim().length)) best = n;
    if (best) { if (best.nodeValue !== t) best.nodeValue = t; } else el.textContent = t;
  }
  function applyInner(it) {
    var el = resolve(it); if (!el) return;
    if (it.text != null) setTxt(el, it.text);
    if (it.style) Object.keys(it.style).forEach(function (k) { if (it.style[k] === '' || it.style[k] == null) el.style.removeProperty(k); else el.style.setProperty(k, it.style[k], 'important'); });
    if (it.hide) el.style.setProperty('display', 'none', 'important'); else if (el.style.getPropertyPriority('display') === 'important' && el.style.display === 'none') el.style.removeProperty('display');
  }
  function applyAllInner() { INNER.forEach(applyInner); }
  document.addEventListener('mousemove', function (e) {
    if (!PICK) return; var el = e.altKey ? null : PICK === 'detail' ? detailOf(e.target) : partOf(e.target);
    if (ph && ph !== el) ph.removeAttribute('data-rk-ph'); ph = el; if (el) el.setAttribute('data-rk-ph', '');
  }, true);
  document.addEventListener('click', function (e) {
    if (PICK) {
      if (e.altKey) { setTimeout(function () { markLinked(true); }, 400); return; }   // Alt-click: use it normally (open a folder first…)
      e.preventDefault(); e.stopPropagation();
      var el = PICK === 'detail' ? detailOf(e.target) : partOf(e.target);
      parent.postMessage({ rkInnerPick: { id: D.id, path: pathOf(el), label: labelOf(el), detail: PICK === 'detail', cs: snap(el) } }, '*');
      return;
    }
    for (var i = 0; i < LINKS.length; i++) {
      var el2 = resolve(LINKS[i]);
      if (el2 && el2.contains(e.target)) {
        if (e.target.closest('a[href]')) e.preventDefault();   // the part keeps its own effect, but doesn't navigate the frame
        e.stopImmediatePropagation(); parent.postMessage({ rkAct: D.id, link: i, at: edges(el2) }, '*'); return;   // only this link, not the whole component's action too
      }
    }
  }, true);

  if (D.act) document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest(SEL);
    if (!t && D.mode === 'fit') return;
    e.preventDefault(); parent.postMessage({ rkAct: D.id, at: t && edges(t) }, '*');
  }, true);
  function edges(el) { var r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }
  function controlAt(t) {   // the button or link under the pointer, if any
    var el = partOf(t); if (!el || el === document.body) return null;
    var ctl = el.matches('button,a,[role=button],[role=menuitem],[role=tab],summary,input[type=submit],input[type=button]') || getComputedStyle(el).cursor === 'pointer';
    return ctl ? { path: pathOf(el), label: labelOf(el) } : null;
  }
  document.addEventListener('contextmenu', function (e) { if (WORDS) return; e.preventDefault(); parent.postMessage({ rkElCtx: D.id, x: e.clientX, y: e.clientY, part: controlAt(e.target) }, '*'); }, true);
  // the component's own links: "#" goes nowhere; a real address opens on the page, not inside this little frame
  document.addEventListener('click', function (e) {
    if (PICK || WORDS || e.defaultPrevented) return;
    var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    var h = a.getAttribute('href') || ''; e.preventDefault();
    // a site link carried in ("/pricing", "#about") is relative to the site, not to this frame
    if (h && h !== '#' && safeUrl(h)) parent.postMessage({ rkGo: /^[a-z][\w+.-]*:/i.test(h) ? a.href : h, newTab: a.target === '_blank' }, '*');
  });
  // ---- a navigation bar standing in for the site's own: its menu gets the site's links, brand and call to action.
  // The menu is the biggest group of same-shaped clickable items with words (icons stay); found once, re-found only
  // if the component re-renders them away.
  var NAV = D.nav || null;
  function words(el) { return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim(); }
  function shown(el) { var r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none'; }
  function navFill() {
    if (!NAV || !document.body) return;
    var marked = document.querySelectorAll('[data-rk-nav]');
    if (marked.length && Array.prototype.every.call(marked, function (x) { return x.isConnected; })) return;
    document.querySelectorAll('[data-rk-navclone]').forEach(function (x) { x.remove(); });
    document.querySelectorAll('[data-rk-navhid]').forEach(function (x) { x.style.removeProperty('display'); x.removeAttribute('data-rk-navhid'); });
    var CL = 'a,button,[role=menuitem],[role=tab],[role=link]';
    var cand = Array.prototype.filter.call(document.body.querySelectorAll(CL), function (a) {
      var t = words(a); return t && t.length <= 30 && shown(a) && !(a.parentElement && a.parentElement.closest(CL));
    });
    var look = function (a) { var s = getComputedStyle(a); return [a.tagName, s.display, s.fontSize, s.fontWeight, s.textTransform, s.paddingTop, s.paddingLeft].join('|'); }, groups = {};
    cand.forEach(function (a) { (groups[look(a)] = groups[look(a)] || []).push(a); });
    var menu = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (x, y) { return y.length - x.length; })[0] || [];
    var items = menu.filter(function (a) { return !a.matches('[class*="logo" i],[class*="brand" i]'); });   // a logo that looks like the links isn't one
    if (items.length > 1) menu = items;
    if (menu.length < 2) return;
    var first = menu[0], last = menu[menu.length - 1];
    var before = function (a, b) { return !!(a.compareDocumentPosition(b) & 4); };
    // where each item sits: the biggest box around it (an <li>, a wrapper) that holds no other item, so hiding one never hides the rest
    var slot = function (a) { var x = a; while (x.parentElement && !menu.some(function (m) { return m !== a && x.parentElement.contains(m); })) x = x.parentElement; return x; };
    var links = NAV.links || [];
    if (links.length) {
      menu.forEach(function (a, i) {
        a.setAttribute('data-rk-nav', i);
        if (i < links.length) { setTxt(a, links[i].text); if (a.tagName === 'A') a.setAttribute('href', links[i].href || '#'); }
        else { var s = slot(a); s.style.setProperty('display', 'none', 'important'); s.setAttribute('data-rk-navhid', ''); }
      });
      var src = slot(last);
      for (var k = menu.length; k < links.length; k++) {
        var cl = src.cloneNode(true); cl.setAttribute('data-rk-navclone', ''); cl.removeAttribute('data-rk-nav');
        cl.querySelectorAll('[data-rk-nav]').forEach(function (x) { x.removeAttribute('data-rk-nav'); });
        src.parentNode.insertBefore(cl, src.nextSibling); src = cl;
        var ca = cl.matches(CL) ? cl : cl.querySelector(CL) || cl;
        setTxt(ca, links[k].text); if (ca.tagName === 'A') ca.setAttribute('href', links[k].href || '#');
      }
    } else first.setAttribute('data-rk-nav', 0);
    // the call to action: a clickable that isn't part of the menu, after it
    if (NAV.cta) {
      var cta = cand.filter(function (a) { return menu.indexOf(a) < 0 && before(last, a); }).pop();
      if (cta) { setTxt(cta, NAV.cta.text); if (cta.tagName === 'A') cta.setAttribute('href', NAV.cta.href || '#'); }
    }
    // the brand: a logo-ish element, else the first short words before the menu
    if (NAV.brand) {
      var b = document.querySelector('[class*="logo" i],[class*="brand" i]');
      if (b && (menu.some(function (a) { return b.contains(a) || a.contains(b); }) || !words(b))) b = null;
      if (!b) {
        var all = document.body.getElementsByTagName('*');
        for (var j = 0; j < all.length && all[j] !== first; j++) { var el = all[j]; if (/^(SCRIPT|STYLE)$/.test(el.tagName) || !ownText(el) || !shown(el)) continue; if (words(el).length <= 40 && !el.contains(first)) { b = el; break; } }
      }
      if (b && before(b, first)) setTxt(b, NAV.brand);
    }
  }
  var WORDS = false, wEl = null, wWas = '', wHtml = '';
  var wst = document.createElement('style');
  wst.textContent = '[data-rk-w]{outline:2px dashed #2f6bff!important;outline-offset:2px;cursor:text!important}[contenteditable=true][data-rk-wed]{outline:2px solid #2f6bff!important;outline-offset:2px}';
  (document.head || document.documentElement).appendChild(wst);
  function ownText(el) { for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true; return false; }
  function wordsAt(t) { for (var x = t; x && x.nodeType === 1 && x !== document.body; x = x.parentElement) if (ownText(x)) return x; return null; }
  function wordsDone(save) {
    var el = wEl; if (!el) return; wEl = null; el.contentEditable = 'false'; el.removeAttribute('data-rk-wed');
    var t = el.innerText.replace(/\s+/g, ' ').trim();
    if (!save || !t) { el.innerHTML = wHtml; return; }   // put the markup back as it was (icons, links), not just its text
    if (t !== wWas.replace(/\s+/g, ' ').trim()) {
      var it = { path: pathOf(el), label: wWas.trim().slice(0, 40), text: t, was: wWas.replace(/\s+/g, ' ').trim() }, at = -1;
      INNER.forEach(function (x, i) { if (x.path === it.path) at = i; }); if (at >= 0) INNER[at].text = t; else INNER.push(it);
      parent.postMessage({ rkElWords: D.id, item: it }, '*');
    }
  }
  function wordsMode(on) {
    WORDS = on; if (!on) { wordsDone(true); document.querySelectorAll('[data-rk-w]').forEach(function (x) { x.removeAttribute('data-rk-w'); }); }
  }
  document.addEventListener('mouseover', function (e) {
    if (!WORDS) return; document.querySelectorAll('[data-rk-w]').forEach(function (x) { x.removeAttribute('data-rk-w'); });
    var el = wordsAt(e.target); if (el && el !== wEl) el.setAttribute('data-rk-w', '');
  }, true);
  function wordsStart(el) {
    wordsDone(true); wEl = el; wWas = el.innerText; wHtml = el.innerHTML; el.removeAttribute('data-rk-w'); el.setAttribute('data-rk-wed', '');
    el.contentEditable = 'true'; el.focus();
    var r = document.createRange(); r.selectNodeContents(el); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r);
  }
  document.addEventListener('click', function (e) {
    if (!WORDS && !(wEl && wEl.contains(e.target))) return;
    e.preventDefault(); e.stopPropagation(); if (!WORDS) return;   // clicking inside the words you're typing only moves the caret
    var el = wordsAt(e.target); if (!el || el === wEl) return;
    wordsStart(el);
  }, true);
  // in the editor, double-click any words in the component to type over them, just like the page's own words
  var tipEl = null;
  // press and hold the component (mouse or pen) to pick it up and move it. Never on its own controls — anything you
  // press, type in, drag or scrub keeps working — and never on touch, where a long press selects text.
  if (D.edit) {
    var HOLD = null, swallow = false;
    var CONTROL = 'input,textarea,select,button,a[href],label,summary,[contenteditable],[draggable="true"],[role=slider],[role=scrollbar],[role=button],[role=tab],[role=link],[tabindex]:not([tabindex="-1"]),canvas,video,audio,iframe';
    var say = function (k, e) { parent.postMessage({ rkHold: { id: D.id, phase: k, x: e.clientX, y: e.clientY } }, '*'); };
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch' || e.button !== 0 || PICK || WORDS || wEl) return;
      var t = e.target; if (!t || !t.closest || t.closest(CONTROL)) return;
      if (/^(grab|grabbing|move|pointer|col-resize|row-resize|ew-resize|ns-resize|crosshair)$/.test(getComputedStyle(t).cursor)) return;
      var x0 = e.clientX, y0 = e.clientY, p0 = { clientX: x0, clientY: y0 };
      // a moment in, the page shows a ring filling up under the pointer, so the hold is something you can see coming
      HOLD = { on: false, armed: false, x0: x0, y0: y0,
        a: setTimeout(function () { if (HOLD && !HOLD.on) { HOLD.armed = true; say('arm', p0); } }, 150),
        t: setTimeout(function () { if (!HOLD) return; HOLD.on = true; swallow = true; say('start', p0); }, 450) };
    }, true);
    var unhold = function () { if (!HOLD) return; clearTimeout(HOLD.a); clearTimeout(HOLD.t); if (HOLD.armed && !HOLD.on) parent.postMessage({ rkHold: { id: D.id, phase: 'disarm' } }, '*'); HOLD = null; };
    document.addEventListener('pointermove', function (e) {
      if (!HOLD) return;
      if (!HOLD.on) { if (Math.abs(e.clientX - HOLD.x0) + Math.abs(e.clientY - HOLD.y0) > 6) unhold(); return; }
      e.preventDefault(); say('move', e);
    }, true);
    document.addEventListener('pointerup', function (e) {
      if (!HOLD) return;
      if (HOLD.on) { e.preventDefault(); e.stopPropagation(); say('end', e); clearTimeout(HOLD.a); HOLD = null; return; }
      unhold();
    }, true);
    document.addEventListener('pointercancel', unhold, true);
    document.addEventListener('click', function (e) { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener('keydown', function (e) { if (HOLD && HOLD.on && e.key === 'Escape') { clearTimeout(HOLD.t); clearTimeout(HOLD.a); HOLD = null; swallow = false; parent.postMessage({ rkHold: { id: D.id, phase: 'cancel' } }, '*'); } }, true);
    document.addEventListener('selectstart', function (e) { if (HOLD && HOLD.on) e.preventDefault(); }, true);
  }
  if (D.edit) {
    document.addEventListener('dblclick', function (e) {
      if (PICK || WORDS) return; var el = wordsAt(e.target); if (!el || el === wEl) return;
      e.preventDefault(); e.stopPropagation(); wordsStart(el);
      if (tipEl) { tipEl = null; parent.postMessage({ rkElTip: D.id, on: false }, '*'); }
    }, true);
    document.addEventListener('focusout', function (e) { if (wEl && e.target === wEl && !WORDS) wordsDone(true); }, true);
    document.addEventListener('mousemove', function (e) {
      var w = PICK || WORDS || wEl ? null : wordsAt(e.target);
      if (w || tipEl) parent.postMessage({ rkElTip: D.id, on: !!w, x: e.clientX, y: e.clientY }, '*');
      tipEl = w;
    }, true);
    document.addEventListener('mouseout', function (e) { if (!e.relatedTarget && tipEl) { tipEl = null; parent.postMessage({ rkElTip: D.id, on: false }, '*'); } });
  }
  document.addEventListener('keydown', function (e) {
    if (!WORDS && !wEl) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); wordsDone(true); }
    if (e.key === 'Escape') { e.preventDefault(); if (wEl) wordsDone(false); else { wordsMode(false); parent.postMessage({ rkElWordsEnd: D.id }, '*'); } }
  }, true);
  addEventListener('message', function (e) { var d = e.data || {}; if ('rkWords' in d) wordsMode(!!d.rkWords); });
  addEventListener('load', function () { label(); navFill(); applyAllInner(); report(); });
  addEventListener('resize', function () { setTimeout(report, 60); });
  // frameworks may re-render after load: keep re-applying the edits for a while, then on every change
  var n = 0, iv = setInterval(function () { if (n < 12) label(); navFill(); applyAllInner(); report(); if (++n > 25) { clearInterval(iv); setInterval(report, 2000); } }, 350);
  var reT = 0; if (INNER.length || NAV) try { new MutationObserver(function () { clearTimeout(reT); reT = setTimeout(function () { navFill(); applyAllInner(); }, 60); }).observe(document.documentElement, { subtree: true, childList: true }); } catch (e) {}
}

// the page runtime: applies edits (bento tiles, swapped buttons), runs click actions,
// and (in the editor) lets you pick / drop onto parts of the page
function __rkStudio(EDITS, MODE, IC) {
  // what came with the page (an update swaps it); what's drawn on top of it is marked data-rk-ui and stays
  var ownNode = function (x) { return !x.hasAttribute('data-rk-ui') && !/^(META|TITLE|BASE|SCRIPT)$/.test(x.tagName); };
  var HEAD = Array.prototype.filter.call(document.head.children, ownNode), OLD = {}, PARK = null, FX = null, SMALL = null;
  // move something without restarting the frames in it, where the browser can
  function put(box, node, ref) {
    if (box.moveBefore && box.isConnected && node.isConnected) try { box.moveBefore(node, ref || null); return; } catch (x) {}
    box.insertBefore(node, ref || null);
  }
  IC = IC || {};   // Reskin's icons for the toolbar drawn on your page (icons.js lives in the app, not in this page)
  var KINDS = { button: 'a.btn,button.btn,.btns a', link: 'ul a', image: 'img', heading: 'h1,h2,h3', text: 'p,blockquote', card: 'article.card,figure.quote,.list li:not(.rk-li)' };
  var ORDER = ['button', 'link', 'image', 'heading', 'text', 'card'], ONLY = null;
  var SIZES = { s: [1, 1], wide: [2, 1], tall: [1, 2], big: [2, 2], full: [4, 2], band: [4, 1] };
  function root(scope) {
    if (scope === 'nav') return document.querySelector('header.nav,aside.side');
    if (scope === 'footer') return document.querySelector('footer');
    return document.querySelector('.rk-block[data-block="' + scope + '"]');
  }
  // put on the page by Reskin: not counted when saying where something is, so adding more never points it elsewhere
  function added(el) { return /(^|\s)(rk-e|rk-li|rk-bento-row|rk-pair)(\s|$)/.test(el.getAttribute('class') || ''); }
  function sigOf(el) { return el.tagName.toLowerCase() + (el.getAttribute('class') || '').split(/\s+/).filter(function (c) { return c && !/^rk-/.test(c); }).map(function (c) { return '.' + c; }).join(''); }
  // where any element is: what kind it is and which one, or else its place in its section
  // Once something has moved, counting gives wrong answers: each part keeps the address it had before any move (__rkAt),
  // and AT finds it again by that address. Both are only there when the page has moves.
  var AT = null;
  function atKey(t) { return [t.scope, t.kind, t.idx, t.path || ''].join('|'); }
  function stamp() {
    var at = {};
    document.querySelectorAll('.rk-block,header.nav,aside.side,footer').forEach(function (r) {
      r.querySelectorAll('*').forEach(function (el) { var a = addrOf(el); if (a) { el.__rkAt = a; at[atKey(a)] = el; } });
    });
    AT = at;
  }
  function addrOf(el) {
    if (el.__rkAt) return el.__rkAt;
    var sc = scopeOf(el), r = sc && root(sc); if (!r || el.closest('.rk-e,.rk-bento-row')) return null;
    if (el === r) return { scope: sc, kind: 'section', idx: 0 };
    for (var i = 0; i < ORDER.length; i++) if (el.matches(KINDS[ORDER[i]])) { var at = Array.prototype.indexOf.call(r.querySelectorAll(KINDS[ORDER[i]]), el); if (at >= 0) return { scope: sc, kind: ORDER[i], idx: at }; }
    var parts = [];
    for (var x = el; x && x !== r; x = x.parentElement) {
      var n = 1; for (var s = x.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === x.tagName && !added(s)) n++;
      parts.unshift(x.tagName.toLowerCase() + ':nth-of-type(' + n + ')');
    }
    return { scope: sc, kind: 'node', idx: 0, path: parts.join('>'), sig: sigOf(el) };
  }
  function find(t) {
    var r = root(t.scope); if (t.kind === 'section') return r;
    if (AT) { var was = AT[atKey(t)]; return was && (!t.sig || t.sig === was.__rkAt.sig) ? was : null; }
    if (!r) return null;
    if (t.kind === 'node') {
      var el = r;
      (t.path ? t.path.split('>') : []).forEach(function (s) {
        var m = /^([\w-]+):nth-of-type\((\d+)\)$/.exec(s), n = m ? +m[2] : 0;
        el = el && m ? Array.prototype.filter.call(el.children, function (k) { return k.tagName.toLowerCase() === m[1] && !added(k); })[n - 1] || null : null;
      });
      return el && (!t.sig || t.sig === sigOf(el)) ? el : null;   // a different style can have something else there: leave that alone
    }
    return r.querySelectorAll(KINDS[t.kind])[t.idx] || null;
  }
  function scopeOf(el) {
    var b = el.closest('.rk-block'); if (b) return b.getAttribute('data-block');
    if (el.closest('header.nav,aside.side')) return 'nav';
    if (el.closest('footer')) return 'footer';
    return null;
  }
  function info(el, kind) {
    var h = (kind === 'card' || kind === 'section') && el.querySelector('h1,h2,h3,h4,b,blockquote');
    var txt = kind === 'image' ? (el.getAttribute('alt') || 'image') : ((h || el).innerText || (h || el).textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    // previews point in-page links at "about:srcdoc#…" so they scroll the preview; keep the site's real link
    return { kind: kind, label: txt, href: (el.getAttribute && el.getAttribute('href') || '').replace(/^about:srcdoc/, '') };
  }
  function targetOf(node) {
    for (var el = node; el && el.nodeType === 1 && el !== document.body; el = el.parentElement) {
      if (el.classList.contains('rk-tag')) return null;
      var eid = el.getAttribute('data-rk-edit');
      if (eid && !ONLY) return { el: el, editId: eid };
      var was = el.__rkAt;
      if (was && KINDS[was.kind]) return { el: el, addr: was, info: info(el, was.kind) };
      var kinds = was ? [] : ONLY || ORDER;
      for (var i = 0; i < kinds.length; i++) {
        var k = kinds[i];
        if (el.matches(KINDS[k])) {
          var sc = scopeOf(el); if (!sc) continue;
          var idx = Array.prototype.indexOf.call(root(sc).querySelectorAll(KINDS[k]), el);
          if (idx >= 0) return { el: el, addr: { scope: sc, kind: k, idx: idx }, info: info(el, k) };
        }
      }
      if (eid) return { el: el, editId: eid };
      if (!ONLY && el.classList.contains('rk-block')) return { el: el, addr: { scope: el.getAttribute('data-block'), kind: 'section', idx: 0 }, info: info(el, 'section') };
    }
    return null;
  }
  function frame(id, doc, title) {
    if (OLD[id] && OLD[id].f._doc === doc) return OLD[id].f;   // nothing in it changed: the one that's already running
    var f = document.createElement('iframe'); f._doc = doc;
    f.setAttribute('data-rke', id); f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox'); f.title = title;
    f.style.cssText = 'position:absolute;left:0;top:0;border:0;background:transparent;transform-origin:0 0;color-scheme:normal';
    f.srcdoc = doc; return f;
  }

  // ---- frames: "crop" shows just the content (buttons), "fit" scales the content into a tile
  // scroll this page only (scrollIntoView would also scroll the editor page around the preview)
  function goTo(el, where) {
    var r = el.getBoundingClientRect(), y = scrollY, top = Math.max(0, r.top + y - (where === 'center' ? (innerHeight - r.height) / 2 : 0));
    scrollTo({ top: top, behavior: 'smooth' });
    setTimeout(function () { if (scrollY === y) scrollTo({ top: top, behavior: 'instant' }); }, 500);   // the browser can drop a smooth scroll
  }
  var F = window.__rkFrames = {};   // frame state (handy when debugging a layout)
  var PAD = 14, CROP_W = 900, CROP_H = 360, CROP_MAXW = 560, CROP_MAXH = 240, WAIT = 9000;
  var BAR_H = 600;   // a navigation bar's frame: tall enough to measure it; the tile shows just the bar
  function fit(k) {
    if (k.pop) { k.f.style.width = k.vw + 'px'; k.f.style.height = k.vh + 'px'; k.f.style.transform = 'scale(' + k.s + ')'; return; }
    if (k.bar) { var bw = k.tile.clientWidth; if (!bw) return; k.vw = Math.round(bw / k.s); k.vh = BAR_H; k.f.style.width = k.vw + 'px'; k.f.style.height = BAR_H + 'px'; k.f.style.transform = 'scale(' + k.s + ')'; return; }
    var tw = k.tile.clientWidth, th = k.tile.clientHeight; if (!tw || !th) return;
    k.vw = Math.round(tw / k.s); k.vh = Math.round(th / k.s);
    k.f.style.width = k.vw + 'px'; k.f.style.height = k.vh + 'px'; k.f.style.transform = 'scale(' + k.s + ')';
  }
  function setSize(tile, size, rows) {
    var cr = SIZES[size] || SIZES.big;
    tile.className = tile.className.replace(/\brk-[cr]\d\b/g, '').trim() + ' rk-c' + cr[0] + ' rk-r' + (rows || cr[1]);
    tile.style.setProperty('--rkc', cr[0]);   // its width in columns, for a centred tile that spans the row
  }
  function resize(k, size, rows) { setSize(k.tile, size, rows); k.s = 1; k.adj = 0; fit(k); }
  // Auto size: judge the content's shape at the starting 2×2 tile (and once more if it went full width), then never again
  function autoSize(k, b, d) {
    var colW = (k.tile.clientWidth - 20) / 2, ar = b.w / Math.max(b.h, 1);
    if (b.full || d.sh > d.vh * 1.3 || d.sw > d.vw * 1.1 || b.h > d.vh * 1.15 || b.w > d.vw * 1.1) return 'full';   // wants more room than a 2×2 tile
    if (ar >= 2.4) return b.w > colW * 2.2 ? 'band' : 'wide';
    if (ar <= 0.7) return 'tall';
    return b.w < colW * 1.1 && b.h < 170 ? 's' : 'big';
  }
  // nothing showed (needs a prop, crashed, offline): say so in the editor; on the real site, step aside
  function empty(k, why) {
    if (k.seen || k.emptyShown || k.gone) return; k.emptyShown = true;
    if (k.mode === 'crop') { k.wrap.style.display = 'none'; if (k.orig) k.orig.style.display = ''; if (MODE !== 'edit') return; }
    var host = k.mode === 'crop' ? k.wrap : k.tile; if (!host) return;
    if (MODE !== 'edit') { k.tile.style.display = 'none'; return; }
    var n = document.createElement('div'); n.className = 'rk-empty';
    n.textContent = why ? 'This component stopped working here. It probably needs data Reskin can’t guess (a list, some settings). Set it in Library, or swap it.' : 'Nothing showed up. This component may need a picture or some text. Set it in Library, or swap it.';
    if (why) n.title = String(why).slice(0, 200);
    if (k.mode === 'crop') { n.style.cssText = 'position:absolute;z-index:5;max-width:260px'; host.parentNode.insertBefore(n, host.nextSibling); } else host.appendChild(n);
  }
  function settle(k, d) {   // the backdrop it brings, and its content centred in the tile
    k.tile.style.background = d.bg || 'transparent';
    var ox = 0, oy = 0;
    if (d.box && !d.box.full) {
      var tw = k.tile.clientWidth, th = k.tile.clientHeight, s = k.s;
      if (d.box.w * s < tw) ox = Math.round((tw - d.box.w * s) / 2 - d.box.x * s);
      if (d.box.h * s < th) oy = Math.round((th - d.box.h * s) / 2 - d.box.y * s);
    }
    k.f.style.left = ox + 'px'; k.f.style.top = oy + 'px';
  }
  function onReport(d) {
    var k = F[d.rkE]; if (!k) return;
    if (d.err && !d.box) return empty(k, d.err);
    if (d.box) { k.seen = true; var em = k.tile && k.tile.querySelector('.rk-empty'); if (em) em.remove(); }
    if (k.mode === 'crop') {
      if (!d.box) return;
      // a small hover effect fits in the room around it: making more would push its neighbours around
      // While it's being used, a bigger one (a search button that opens) goes over what's around it: it keeps the room
      // and the scale it had at rest.
      var o = k.rest, b = d.box, used = o && d.hov;
      if (used && !k.out && Math.max(Math.abs(b.x - o.x), Math.abs(b.y - o.y), Math.abs(b.x + b.w - o.x - o.w), Math.abs(b.y + b.h - o.y - o.h)) <= PAD) return;
      if (!used) k.rest = o = b;
      k.out = used;
      // a big component dropped on a button is shown smaller, so it can't push the page around
      // (smaller still when it's added to the menu, which has to keep room for the links)
      var s = Math.min(1, (k.menu ? 240 : CROP_MAXW) / o.w, (k.menu ? 48 : CROP_MAXH) / o.h);
      k.wrap.style.width = Math.round(d.box.w * s + 2 * PAD) + 'px'; k.wrap.style.height = Math.round(d.box.h * s + 2 * PAD) + 'px';
      k.f.style.transform = s < 1 ? 'scale(' + s + ')' : '';
      k.f.style.left = Math.round(PAD - d.box.x * s) + 'px'; k.f.style.top = Math.round(PAD - d.box.y * s) + 'px';
      var el = Math.round((o.x - b.x) * s), er = Math.round((b.w - o.w) * s) - el, et = Math.round((o.y - b.y) * s), eb = Math.round((b.h - o.h) * s) - et;
      var room = function (by) { k.wrap.style.margin = [et, er + by, eb, el - by].map(function (v) { return -(PAD + v) + 'px'; }).join(' '); };
      room(0); k.wrap.style.zIndex = used ? 50 : '';
      if (used) {   // kept on the screen
        var wr = k.wrap.getBoundingClientRect(), wide = document.documentElement.clientWidth, off = wr.right - PAD > wide ? wide - wr.right + PAD : wr.left + PAD < 0 ? -wr.left - PAD : 0;
        if (off && wr.width <= wide) room(off);
      }
      k.wrap.style.visibility = 'visible'; return;
    }
    if (!k.vw || Math.abs(d.vw - k.vw) > 3 || Math.abs(d.vh - k.vh) > 3) return;   // a report from before the last resize
    if (k.pop) {   // only the component: the pop-up is exactly its size (and room for its shadow)
      if (!d.box) return;
      var tall = Math.min(1600, Math.max(d.sh, d.box.h + 24));
      if (k.adj < 3 && tall > k.vh + 2) { k.adj++; k.vh = tall; return fit(k); }
      var room = 24, pw = d.box.w + 2 * room, ph = d.box.h + 2 * room;
      k.s = Math.min(1, (innerWidth - 16) / pw, (innerHeight - 16) / ph); fit(k);
      k.tile.style.width = Math.round(pw * k.s) + 'px'; k.tile.style.height = Math.round(ph * k.s) + 'px';
      k.f.style.left = Math.round((room - d.box.x) * k.s) + 'px'; k.f.style.top = Math.round((room - d.box.y) * k.s) + 'px';
      if (k.over) k.over.style.background = !d.bg ? '' : /gradient/.test(d.bg) ? d.bg : 'color-mix(in srgb,' + d.bg + ' 86%,transparent)';
      if (k.over) k.over.classList.add('rk-up');
      return;
    }
    if (k.bar) {   // in the navigation's place: as tall as the bar, centred, smaller only if it's wider than the page
      if (!d.box) return;
      var bw = k.tile.clientWidth;
      if (k.adj < 3 && d.box.w * k.s > bw + 2) { k.adj++; k.s = Math.max(0.3, k.s * bw / (d.box.w * k.s)); fit(k); return; }
      var wide = d.box.w * k.s >= bw * 0.9, pad = wide ? 0 : 14;   // room for its shadow
      k.tile.style.height = Math.round(d.box.h * k.s + 2 * pad) + 'px';
      k.f.style.left = (wide ? Math.round(-d.box.x * k.s) : Math.round((bw - d.box.w * k.s) / 2 - d.box.x * k.s)) + 'px';
      k.f.style.top = Math.round(pad - d.box.y * k.s) + 'px';
      k.tile.style.background = wide && d.bg ? d.bg : 'transparent';
      return;
    }
    // how much room the content needs: its scroll extent, or its own box (centred content can overflow upwards too)
    var needW = Math.max(d.sw, d.box ? d.box.w + 24 : 0), needH = Math.max(d.sh, d.box ? d.box.h + 24 : 0);
    if (d.box && !d.box.full) { needW = Math.max(needW, d.box.x + d.box.w + 12); needH = Math.max(needH, d.box.y + d.box.h + 12, d.box.y < 0 ? d.box.h - d.box.y + 24 : 0); }
    if (k.auto && k.stage === 0 && d.box) {
      var size = autoSize(k, d.box, d); k.stage = size === 'full' ? 1 : 2; resize(k, size);
      if (!(Math.abs(d.vw - k.vw) <= 3 && Math.abs(d.vh - k.vh) <= 3)) return;   // the tile changed size: wait for a report at the new size
    }
    if (k.auto && k.stage === 1 && k.vw) {
      // full width: enough rows to show it at ~70% of its natural size, 2–4 rows
      k.stage = 2; var rows = Math.max(2, Math.min(4, Math.round(needH * 0.7 / 170)));
      if (rows !== 2) { resize(k, 'full', rows); if (!(Math.abs(d.vw - k.vw) <= 3 && Math.abs(d.vh - k.vh) <= 3)) return; }
    }
    // too big for the tile? scale it down (a few steps at most, so nothing can oscillate)
    if (k.adj < 4 && (needW > k.vw + 2 || needH > k.vh + 2)) { k.adj++; k.s = Math.max(0.2, k.s * Math.min(k.vw / needW, k.vh / needH)); fit(k); return; }
    // scaled down but now has lots of spare room (responsive content re-flowed into a wider layout): grow back once.
    // Only early on, so the last step is always a shrink that fits.
    var bw = d.box ? d.box.w + 24 : 0, bh = d.box ? d.box.h + 24 : 0;
    // Auto tiles: once it fits, give back rows it doesn't use (same width, so the layout inside doesn't change)
    if (k.auto && k.stage === 2 && d.box && !d.box.full) {
      k.stage = 3;
      var m = /rk-r(\d)/.exec(k.tile.className), cur = m ? +m[1] : 2, need = Math.max(1, Math.ceil((bh * k.s + 20) / 170));
      if (need < cur) { k.tile.className = k.tile.className.replace(/\brk-r\d\b/, 'rk-r' + need); fit(k); return; }
    }
    if (k.adj <= 1 && k.s < 1 && d.box && !d.box.full && bw < k.vw * 0.7 && bh < k.vh * 0.7) {
      k.adj++; k.s = Math.min(1, k.s * Math.min(k.vw / bw, k.vh / bh) * 0.92); fit(k); return;
    }
    settle(k, d);
  }
  function cropFrame(e, el) {
    var w = document.createElement('span');
    w.className = 'rk-e rk-crop'; w.setAttribute('data-rk-edit', e.id);
    var r = el.getBoundingClientRect();
    w.style.cssText = 'display:inline-block;position:relative;overflow:hidden;vertical-align:middle;margin:-' + PAD + 'px;visibility:hidden;width:' + Math.round(r.width + 2 * PAD) + 'px;height:' + Math.round(r.height + 2 * PAD) + 'px';
    var f = frame(e.id, e.doc, 'component'); f.style.width = CROP_W + 'px'; f.style.height = CROP_H + 'px';
    if (f.isConnected) PARK.appendChild(w);
    put(w, f); var k = F[e.id] = { mode: 'crop', f: f, wrap: w, orig: e.mode === 'replace' ? el : null, menu: e.mode !== 'replace' && e.target.scope === 'nav' };
    var was = OLD[e.id] && OLD[e.id].f === f && OLD[e.id].k;
    if (was) { k.seen = was.seen; k.rest = was.rest; k.out = was.out; ['width', 'height', 'visibility'].forEach(function (p) { w.style[p] = was.wrap.style[p]; }); if (f.contentWindow) f.contentWindow.postMessage({ rkReport: true }, '*'); }
    setTimeout(function () { empty(k); }, WAIT);
    return w;
  }
  function tileFrame(id, doc, tile, auto, row) {
    var f = frame(id, doc, 'component'), e = byId[id]; put(tile, f);
    var k = F[id] = { mode: 'fit', f: f, tile: tile, s: 1, adj: 0, auto: auto, stage: row ? 1 : 0, look: e ? JSON.stringify([e.layout, e.width, e.mode === 'beside']) : '' };
    var was = OLD[id] && OLD[id].f === f && OLD[id].k;
    if (was) {
      k.seen = was.seen;
      if (was.look === k.look) {   // the same size as before: keep how it was fitted, so it doesn't jump
        ['s', 'adj', 'stage', 'vw', 'vh'].forEach(function (p) { k[p] = was[p]; });
        if (auto) { tile.className = tile.className.replace(/\brk-[cr]\d\b/g, '').trim() + ' ' + (was.tile.className.match(/\brk-[cr]\d\b/g) || []).join(' '); tile.style.setProperty('--rkc', was.tile.style.getPropertyValue('--rkc')); }
        if (was.bar) tile.style.height = was.tile.style.height;
        tile.style.background = was.tile.style.background;
      }
      if (f.contentWindow) f.contentWindow.postMessage({ rkReport: true }, '*');
    }
    setTimeout(function () { empty(k); }, WAIT);
    if (window.ResizeObserver) new ResizeObserver(function () { fit(k); }).observe(tile);
    setTimeout(function () { fit(k); }, 0);
    return k;
  }
  // Bento: the tile joins the grid it's dropped into (cards, gallery…) and the rest reflows around it;
  // anywhere else it gets a bento row of its own (shared with other tiles dropped at the same spot)
  function isGroup(p) { var d = getComputedStyle(p).display; return /grid|flex/.test(d) && p.children.length >= 2 && !p.classList.contains('btns'); }
  // what stands where el was: its replacement, if it has one, so "before el" is before that too
  function shown(el) { return el.__rkIn && el.__rkIn.parentNode === el.parentNode ? el.__rkIn : el; }
  function bentoSpot(el, e) {
    var p = el.parentElement, before = e.mode === 'before';
    if (e.target.kind !== 'section' && p && isGroup(p)) {
      if (!p.classList.contains('rk-bento')) { p.classList.add('rk-bento'); Array.prototype.forEach.call(p.children, function (c) { c.classList.add('rk-cell'); }); }
      return { box: p, before: before ? shown(el) : e.mode === 'replace' ? el : el.nextSibling };
    }
    var next = before ? el.previousElementSibling : el.nextElementSibling;
    if (next && next.classList.contains('rk-bento-row') && next.classList.contains('rk-before') === before) return { box: next.querySelector('.rk-bento'), before: null };
    var row;
    if (e.target.kind === 'section') { row = document.createElement('section'); row.className = 'sec rk-bento-row'; row.innerHTML = '<div class="wrap"><div class="rk-bento"></div></div>'; }
    else { row = document.createElement('div'); row.className = 'rk-bento-row'; row.innerHTML = '<div class="rk-bento"></div>'; }
    if (before) row.classList.add('rk-before');
    el.parentNode.insertBefore(row, before ? el : el.nextSibling);
    return { box: row.querySelector('.rk-bento'), before: null };
  }

  // ---- apply the edits (find every target first, so replacing one doesn't shift the others)
  var byId = {};
  function setText(el, t) {
    if (!el.children.length) { el.textContent = t; return; }
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), best = null, n;
    while ((n = w.nextNode())) if (n.nodeValue.trim() && (!best || n.nodeValue.trim().length > best.nodeValue.trim().length)) best = n;
    if (best) best.nodeValue = t; else el.appendChild(document.createTextNode(t));
  }
  // ---- beside another component (a search bar next to your navbar): the two share one row. The row takes the
  //      first one's place, height and stickiness; each new one sits on the side it was dropped.
  function besideTile(e) {
    var anchor = document.querySelector('[data-rk-edit="' + e.besideOf + '"]');
    if (!anchor || !e.doc) return;
    var pair = anchor.parentElement && anchor.parentElement.classList.contains('rk-pair') ? anchor.parentElement : null;
    if (!pair) {
      pair = document.createElement('div'); pair.className = 'rk-pair' + (anchor.classList.contains('rk-navbar') ? ' rk-pair-bar' : '');
      anchor.parentNode.insertBefore(pair, anchor); put(pair, anchor);
      if (anchor.style.position === 'sticky') { pair.style.position = 'sticky'; pair.style.top = '0'; anchor.style.position = ''; }
    }
    var h = Math.round(anchor.getBoundingClientRect().height) || parseInt(anchor.style.height, 10) || 64;
    var tile = document.createElement('div');
    tile.className = 'rk-e rk-tile rk-beside' + (anchor.classList.contains('rk-navbar') ? ' rk-navbar' : ''); tile.setAttribute('data-rk-edit', e.id);
    tile.style.cssText = 'height:' + Math.max(48, h) + 'px;flex:0 1 ' + (e.width || 340) + 'px;min-width:160px';
    pair.insertBefore(tile, e.side === 'left' ? anchor : anchor.nextSibling);
    tileFrame(e.id, e.doc, tile, false).bar = true;
  }
  function applyEdit(e) {
    if (e.mode === 'beside') { besideTile(e); return; }
    var el = e._el; if (!el || e.mode === 'move') return;
    if (e.mode === 'text') { setText(el, e.text || ''); return; }
    if (e.mode === 'style' && e.max) {   // only on screens up to this wide
      el.setAttribute('data-rk-s', ((el.getAttribute('data-rk-s') || '') + ' ' + e.id).trim());
      if (!SMALL) { SMALL = document.createElement('style'); SMALL.setAttribute('data-rk-ui', ''); document.head.appendChild(SMALL); }
      SMALL.textContent += '@media (max-width:' + (+e.max) + 'px){[data-rk-s~="' + e.id + '"]{' + Object.keys(e.style || {}).map(function (k) { return k + ':' + String(e.style[k]).replace(/[{}<>;]/g, '') + '!important'; }).join(';') + '}}\n';
      return;
    }
    if (e.mode === 'style') { Object.keys(e.style || {}).forEach(function (k) { if (e.style[k] !== '' && e.style[k] != null) el.style.setProperty(k, e.style[k], 'important'); }); return; }
    if (e.mode === 'hide') {
      if (MODE === 'edit') { el.style.opacity = '.28'; el.style.outline = '2px dashed #9a948b'; el.title = 'Hidden on your site — right-click to show it again'; }
      else el.style.display = 'none';
      return;
    }
    if (e.doc && e.inline) {
      var w = cropFrame(e, el), row = el.parentNode, item = null, at = el;
      // next to a link in a menu: an item of its own, so it's spaced like the others
      if (e.mode !== 'replace' && row && row.tagName === 'LI') { item = document.createElement('li'); item.className = 'rk-li'; at = row; row = row.parentNode; }
      // a tall component in a row of buttons shouldn't stretch its neighbours
      if (row && row.nodeType === 1 && /flex|grid/.test(getComputedStyle(row).display)) row.style.alignItems = 'center';
      if (e.mode === 'replace') { put(row, w, el); el.style.display = 'none'; el.__rkIn = w; }
      else {
        var ref = e.mode === 'before' ? shown(at) : at.nextSibling;
        if (item) { row.insertBefore(item, ref); put(item, w); } else put(row, w, ref);
      }
    } else if (e.doc) {
      var L = e.layout || { flow: true, size: 'auto' };
      var tile = document.createElement('div');
      tile.className = 'rk-e rk-tile' + (L.center === 'alone' ? ' rk-alone' : L.center ? ' rk-center' : '') + (L.bar ? ' rk-navbar' : ''); tile.setAttribute('data-rk-edit', e.id);
      if (L.bar) {
        // the site's navigation, replaced: the bar takes its place (and stays at the top if the old one did)
        var nr = el.getBoundingClientRect(), pos = getComputedStyle(el).position;
        var side = el.matches('aside.side') && el.parentElement.classList.contains('shell');   // a sidebar layout: the bar goes on top
        tile.style.cssText = 'width:100%;height:' + Math.max(40, Math.round(L.h || (side ? 64 : nr.height))) + 'px' + (side || pos === 'sticky' || pos === 'fixed' ? ';position:sticky;top:0' : '');
        if (side) { el.parentElement.style.gridTemplateColumns = 'minmax(0,1fr)'; el.parentElement.parentNode.insertBefore(tile, el.parentElement); }
        else el.parentNode.insertBefore(tile, el);
        el.style.display = 'none';
        tileFrame(e.id, e.doc, tile, false).bar = true;
        return;
      }
      if (L.flow) {
        if (L.size === 'custom' && L.cols) { tile.className += ' rk-c' + L.cols + ' rk-r' + (L.rows || 1); tile.style.setProperty('--rkc', L.cols); }   // resized by hand
        else setSize(tile, L.size === 'auto' ? (L.row ? 'full' : 'big') : L.size);
        var spot = bentoSpot(el, e);
        spot.box.insertBefore(tile, spot.before && spot.before.parentNode === spot.box ? spot.before : null);
      } else {
        // keep everything where it is: take the old element's exact space (or a band below it)
        var r = el.getBoundingClientRect(), cr = SIZES[L.size] || SIZES.big;
        tile.style.cssText = 'width:100%;height:' + Math.max(e.mode === 'replace' ? Math.round(r.height) : cr[1] * 170, 120) + 'px';
        el.parentNode.insertBefore(tile, e.mode === 'after' ? el.nextSibling : el);
      }
      if (e.mode === 'replace') { el.style.display = 'none'; el.__rkIn = tile; }
      tileFrame(e.id, e.doc, tile, L.flow && L.size === 'auto', L.flow && L.size === 'auto' && L.row);
    } else if (e.action && (MODE === 'try' || MODE === 'live')) {   // a part of your own page that does something (wire.js)
      el.setAttribute('data-rk-act', e.id);
      if (!el.matches('a[href],button')) { el.tabIndex = 0; el.setAttribute('role', 'button'); el.style.cursor = 'pointer'; }
      if (e.action.type === 'menu') {
        el.setAttribute('aria-haspopup', 'true'); el.setAttribute('aria-expanded', 'false');
        if (e.action.hover) { el.addEventListener('mouseenter', function () { openMenu(e, el); }); el.addEventListener('mouseleave', menuSoon); }
      }
    }
  }
  // a part of the page moved next to another: in the order they were made, so each lands where it did when you moved it
  function applyMove(e) {
    var el = e._el, to = e._to; if (!el || !to || el.contains(to)) return;
    var own = e.target.kind === 'link' && el.parentElement.tagName === 'LI' ? el.parentElement : null;
    var item = to.parentElement.tagName === 'LI' && to.parentElement.children.length === 1 ? to.parentElement : to;   // a link in a menu: its list item
    var n = item.tagName === 'LI' && own ? own : el;
    if (n.contains(to)) return;
    if (item.tagName === 'LI' && n.tagName !== 'LI') { n = document.createElement('li'); n.className = 'rk-li'; }
    put(item.parentNode, n, e.pos === 'before' ? item : item.nextSibling);
    if (n !== el && n !== own) put(n, el);
    if (own && n !== own && !own.children.length) own.remove();
  }
  function applyEdits() {
    AT = null; byId = {}; if (SMALL) SMALL.textContent = '';
    EDITS.forEach(function (e) { e._el = find(e.target); e._to = e.to ? find(e.to) : null; byId[e.id] = e; });
    if (FX) FX.after(find);
    var moves = EDITS.filter(function (e) { return e.mode === 'move'; });
    if (moves.length) { stamp(); moves.forEach(applyMove); }   // before the rest, so what's placed next to a part goes with it
    EDITS.forEach(applyEdit);
    if (MODE === 'try' || MODE === 'live') EDITS.forEach(function (e) {   // sections that stay hidden until something shows them
      [e.action].concat((e.links || []).map(function (l) { return l.action; })).forEach(function (a) { var b = a && a.type === 'toggle' && a.hidden && root(a.block); if (b) b.style.display = 'none'; });
    });
  }
  applyEdits();

  // ---- actions
  var pop = null;
  function closePop() { var p = pop; pop = null; if (p) { if (p.close && p.open) p.close(); p.remove(); if (p.__rkBack && p.__rkBack.isConnected) p.__rkBack.focus({ preventScroll: true }); } }
  // a list of links: in a dropdown or a side menu
  function linkList(items) {
    var ul = document.createElement('ul'); ul.className = 'rk-links';
    (items || []).forEach(function (it) {
      var li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.textContent = it.text;
      b.addEventListener('click', function (ev) { ev.stopPropagation(); closePop(); closeMenu(); go(it.to); });
      li.appendChild(b); ul.appendChild(li);
    });
    return ul;
  }
  // in the page's own colours: the first background behind it that can't be seen through
  function wear(box, from) {
    for (var el = from || document.body; el; el = el.parentElement) { var bg = getComputedStyle(el).backgroundColor; if (!/^(transparent|rgba\(.*, ?0(\.\d+)?\))$/.test(bg)) { box.style.background = bg; box.style.color = getComputedStyle(el).color; return; } }
    box.style.background = '#fff'; box.style.color = '#1d1b19';
  }
  var menu = null, menuT = null;   // the open dropdown: { id, box, el }
  function closeMenu(back) {
    clearTimeout(menuT); var m = menu; menu = null; if (!m) return;
    m.box.remove(); if (m.el) { m.el.setAttribute('aria-expanded', 'false'); if (back) m.el.focus(); }
  }
  function menuSoon() { clearTimeout(menuT); menuT = setTimeout(closeMenu, 250); }
  // at: the part it's under, or (in a component) where its button is
  function openMenu(e, at, keys) {
    clearTimeout(menuT);
    if (menu && menu.id === e.id) { if (!e.action.hover) closeMenu(); return; }
    closeMenu();
    var el = at && at.nodeType ? at : null, r = el ? el.getBoundingClientRect() : at, box = document.createElement('div'); if (!r) return;
    box.className = 'rk-menu'; wear(box, el && el.closest('header.nav,aside.side,.rk-block')); box.appendChild(linkList(e.action.items));
    document.body.appendChild(box); menu = { id: e.id, box: box, el: el };
    box.style.left = Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8)) + 'px';
    box.style.top = Math.max(8, r.bottom + 6 + box.offsetHeight > innerHeight && r.top > box.offsetHeight + 6 ? r.top - 6 - box.offsetHeight : r.bottom + 6) + 'px';
    if (e.action.hover) { box.addEventListener('mouseenter', function () { clearTimeout(menuT); }); box.addEventListener('mouseleave', menuSoon); }
    if (el) el.setAttribute('aria-expanded', 'true');
    if (keys && box.querySelector('button')) box.querySelector('button').focus();
  }
  function openDrawer(e) {
    closePop(); closeMenu();
    var d = document.createElement('dialog'); d.className = 'rk-drawer' + (e.action.side === 'left' ? ' rk-left' : ''); d.setAttribute('aria-label', 'Menu'); wear(d);
    d.innerHTML = '<button class="rk-pop-x" aria-label="Close" type="button">×</button>';
    document.body.appendChild(d); pop = d;
    d.addEventListener('close', function () { if (pop === d) closePop(); });   // it's told late: by then something else may be open
    d.addEventListener('click', function (ev) { if (ev.target === d || ev.target.classList.contains('rk-pop-x')) closePop(); });
    d.showModal();
    if (e.popDoc) { var box = document.createElement('div'); box.className = 'rk-drawer-in'; d.appendChild(box); tileFrame('pop-' + e.id, e.popDoc, box, false); }
    else d.appendChild(linkList(e.action.items));
  }
  function openPop(e) {
    closePop();
    var d = document.createElement('div'); d.className = 'rk-pop-bg'; d.__rkBack = document.activeElement;
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Pop-up');
    d.innerHTML = '<div class="rk-pop-box"><div class="rk-pop-in"></div><button class="rk-pop-x" aria-label="Close" type="button">×</button></div>';
    document.body.appendChild(d); pop = d;
    var k = tileFrame('pop-' + e.id, e.popDoc, d.querySelector('.rk-pop-in'), false);
    k.pop = true; k.over = d; k.vw = Math.min(720, innerWidth - 32); k.vh = Math.min(640, innerHeight - 32); fit(k);
    setTimeout(function () { d.classList.add('rk-up'); }, 4000);   // whatever happens, it's shown
    d.querySelector('.rk-pop-x').focus({ preventScroll: true });
    d.addEventListener('click', function (ev) { if (ev.target === d || ev.target.classList.contains('rk-pop-x')) closePop(); });
  }
  function run(e, at, keys) {
    var a = e.action; if (!a || MODE === 'edit' || MODE === 'show') return;
    if (a.type === 'popup' && e.popDoc) openPop(e);
    else if (a.type === 'menu') openMenu(e, at, keys);
    else if (a.type === 'drawer') openDrawer(e);
    else if (a.type === 'toggle') { var b = root(a.block), off = b && b.style.display === 'none'; if (b) { b.style.display = off ? '' : 'none'; if (off) goTo(b); } }
    else go(a);
  }
  function go(a) {
    if (a.type === 'page' && a.href) { var pl = document.createElement('a'); pl.href = a.href; document.body.appendChild(pl); pl.click(); pl.remove(); }   // like a link in your menu: pages.js follows it in the preview
    if (a.type === 'keep' && a.href) {   // "goes where the old button went": scroll in the page for #links, else follow it
      if (a.href.charAt(0) === '#') { var to = a.href.length > 1 && document.getElementById(a.href.slice(1)); if (to) goTo(to); else if (a.href === '#') scrollTo({ top: 0, behavior: 'smooth' }); }
      else if (safeUrl(a.href)) { if (MODE === 'try') window.open(a.href, '_blank', 'noopener'); else location.href = a.href; }
    }
    if (a.type === 'link' && a.href && safeUrl(a.href)) { if (a.newTab || MODE === 'try') window.open(a.href, '_blank', 'noopener'); else location.href = a.href; }
    if (a.type === 'section') { var t = document.querySelector('.rk-block[data-block="' + a.block + '"]'); if (t) goTo(t); }
    if (a.type === 'top') scrollTo({ top: 0, behavior: 'smooth' });
  }
  addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { closePop(); closeMenu(true); } });
  addEventListener('scroll', function () { closeMenu(); }, { passive: true });
  addEventListener('blur', function () { closeMenu(); });   // pressed inside a component
  document.addEventListener('pointerdown', function (ev) { if (menu && !menu.box.contains(ev.target) && !(menu.el && menu.el.contains(ev.target))) closeMenu(); });
  // a component opened a modal of its own: its frame goes over the whole page, and back when it closes
  var LIFT = null;
  function drop() {
    var f = LIFT; LIFT = null; document.documentElement.style.removeProperty('overflow'); if (!f) return;
    try { f.hidePopover(); } catch (x) {} f.removeAttribute('popover'); f.classList.remove('rk-lift');
  }
  function lift(f) {
    if (LIFT === f) return; drop(); LIFT = f;
    f.classList.add('rk-lift'); document.documentElement.style.setProperty('overflow', 'hidden');
    if (f.showPopover) { f.setAttribute('popover', 'manual'); try { f.showPopover(); } catch (x) { f.removeAttribute('popover'); } }   // above everything, whatever it's inside
  }
  addEventListener('message', function (ev) {
    var d = ev.data || {};
    if ('rkModal' in d) {
      if (!d.rkModal) { if (LIFT && LIFT.contentWindow === ev.source) { var inPop = pop && pop.contains(LIFT); drop(); if (inPop) closePop(); } return; }
      document.querySelectorAll('iframe[data-rke],iframe[data-rk]').forEach(function (f) { if (f.contentWindow === ev.source) { if (pop && pop.contains(f)) pop.classList.add('rk-own'); lift(f); } });
      return;
    }
    if (d.rkE) onReport(d);
    if (d.rkGo && typeof d.rkGo === 'string' && MODE !== 'edit' && MODE !== 'show' && Object.keys(F).some(function (k) { return F[k].f && F[k].f.contentWindow === ev.source; }) && safeUrl(d.rkGo)) {   // only from our own frames, and only a link
      d.rkGo = d.rkGo.trim();
      if (d.rkGo.charAt(0) === '#') { var to = d.rkGo.length > 1 && document.getElementById(d.rkGo.slice(1)); if (to) goTo(to); }
      else if (d.newTab || MODE === 'try') window.open(d.rkGo, '_blank', 'noopener'); else location.href = d.rkGo;
    }
    if (d.rkElTip && MODE === 'edit' && F[d.rkElTip]) {   // words inside a component: the same hint as the page's own words
      var tt = document.querySelector('.rk-tag'); if (!tt) return;
      if (!d.on) { tt.style.display = 'none'; return; }
      var fr = F[d.rkElTip].f.getBoundingClientRect(), fs = fr.width / (F[d.rkElTip].f.offsetWidth || fr.width), tx = fr.left + d.x * fs, ty = fr.top + d.y * fs;
      tt.textContent = 'Double-click to edit the words'; tt.style.display = 'block';
      tt.style.left = Math.min(tx + 14, innerWidth - tt.offsetWidth - 8) + 'px'; tt.style.top = Math.max(ty - 30, 6) + 'px';
    }
    if (d.rkElCtx || d.rkElWords || d.rkElWordsEnd) {
      var id = d.rkElCtx || d.rkElWords || d.rkElWordsEnd, k = F[id]; if (!k || k.f.contentWindow !== ev.source) return;   // a component speaks only for itself
      if (d.rkElWords) return parent.postMessage({ rkInnerWords: { editId: id, item: d.item } }, '*');
      if (d.rkElWordsEnd) { (k.tile || k.wrap).classList.remove('rk-wording'); return; }
      var r = k.f.getBoundingClientRect(), sc = r.width / (k.f.offsetWidth || r.width);
      parent.postMessage({ rkCtx: { addr: null, info: null, editId: id, part: d.part || null }, x: r.left + d.x * sc, y: r.top + d.y * sc }, '*');
    }
    if (d.rkWordsIn) {   // "Change its words": that component's words become clickable; everything else stays put
      Object.keys(F).forEach(function (id) { var k = F[id], on = id === d.rkWordsIn; if (k.f.contentWindow) k.f.contentWindow.postMessage({ rkWords: on }, '*'); (k.tile || k.wrap).classList.toggle('rk-wording', on); });
      var w = document.querySelector('[data-rk-edit="' + d.rkWordsIn + '"]'); if (w) goTo(w, 'center');
    }
    if (d.rkWordsOff) Object.keys(F).forEach(function (id) { var k = F[id]; if (k.f.contentWindow) k.f.contentWindow.postMessage({ rkWords: false }, '*'); (k.tile || k.wrap).classList.remove('rk-wording'); });
    if (d.rkAct && byId[d.rkAct]) {
      var be = byId[d.rkAct];
      var ak = F[d.rkAct], fr2 = ak && ak.f.getBoundingClientRect(), z = fr2 ? fr2.width / (ak.f.offsetWidth || fr2.width) : 1;
      if (!ak || ak.f.contentWindow !== ev.source) return;
      var at = d.at && d.at.length === 4 ? { left: fr2.left + d.at[0] * z, top: fr2.top + d.at[1] * z, right: fr2.left + d.at[2] * z, bottom: fr2.top + d.at[3] * z } : fr2;
      if (d.link != null) { var l = (be.links || [])[d.link]; if (l) run({ id: be.id + '-' + d.link, action: l.action, popDoc: l.popDoc }, at); }
      else run(be, at);
    }
  });

  var st = document.createElement('style');
  st.textContent =
    '.rk-bento{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;grid-auto-rows:minmax(150px,auto)!important;grid-auto-flow:row dense!important;gap:20px!important;align-items:stretch!important}' +
    '.rk-bento>*{min-width:0!important;margin:0!important;grid-column:span 1}.rk-bento-row>.rk-bento{margin:28px 0}' +
    '.rk-tile{position:relative;overflow:hidden;border-radius:var(--r,14px);min-height:150px}' +
    '.rk-wording{outline:3px solid #2f6bff!important;outline-offset:4px}' +
    '.rk-tile.rk-navbar{min-height:0;border-radius:0;z-index:40}' +
    '.rk-pair{display:flex;align-items:stretch;gap:12px;width:100%;position:relative}.rk-pair-bar{z-index:40;gap:0}' +
    '.rk-pair>.rk-e:not(.rk-beside){flex:1 1 auto;width:auto!important;min-width:0}.rk-pair>.rk-beside{min-height:0}' +
    '@media (max-width:700px){.rk-pair{flex-wrap:wrap}.rk-pair>.rk-e{flex:1 1 100%!important}}' +
    '.rk-empty{position:absolute;inset:10px;display:grid;place-items:center;text-align:center;padding:14px;border:2px dashed #c9c2b8;border-radius:12px;background:rgba(250,248,245,.94);color:#57524b;font:500 13px/1.45 Inter,system-ui,sans-serif}' +
    '.rk-bento>.rk-c1{grid-column:span 1}.rk-bento>.rk-c2{grid-column:span 2}.rk-bento>.rk-c4{grid-column:1/-1}' +
    '.rk-bento-row .rk-bento>.rk-alone:only-child,.rk-bento>.rk-tile.rk-center{grid-column:1/-1;justify-self:center;width:calc(var(--rkc,2) * (100% - 60px) / 4 + (var(--rkc,2) - 1) * 20px)}' +
    '.rk-bento>.rk-r1{grid-row:span 1}.rk-bento>.rk-r2{grid-row:span 2}.rk-bento>.rk-r3{grid-row:span 3}.rk-bento>.rk-r4{grid-row:span 4}' +
    '@media (max-width:900px){.rk-bento{grid-template-columns:repeat(2,minmax(0,1fr))!important}}' +
    '@media (max-width:900px){.rk-bento-row .rk-bento>.rk-alone:only-child,.rk-bento>.rk-tile.rk-center{width:calc(min(var(--rkc,2),2) * (100% - 20px) / 2 + (min(var(--rkc,2),2) - 1) * 20px)}}' +
    '@media (max-width:560px){.rk-bento{grid-template-columns:1fr!important}.rk-bento>.rk-c2,.rk-bento>.rk-c3{grid-column:1/-1}.rk-bento-row .rk-bento>.rk-alone:only-child,.rk-bento>.rk-tile.rk-center{width:100%}}' +
    '.rk-pop-bg{position:fixed;inset:0;z-index:2147483000;background:rgba(15,14,13,.55);display:grid;place-items:center;padding:16px;animation:rkFade .2s ease}' +
    '.rk-pop-bg{backdrop-filter:blur(6px);transition:background .2s}.rk-pop-box{position:relative;visibility:hidden}.rk-up>.rk-pop-box{visibility:visible}.rk-pop-bg.rk-own{background:none!important;backdrop-filter:none}.rk-own .rk-pop-x{display:none}.rk-own .rk-lift{visibility:visible}' +
    '.rk-pop-in{position:relative;min-width:120px;min-height:60px;max-width:100vw;overflow:hidden}' +
    '.rk-pop-x{position:absolute;top:8px;right:8px;z-index:1;width:36px;height:36px;border-radius:50%;border:0;background:#fff;color:#1d1b19;box-shadow:0 2px 12px rgba(0,0,0,.3);font-size:20px;line-height:1;cursor:pointer}.rk-pop-bg .rk-pop-x{position:fixed;top:16px;right:16px;visibility:visible}' +
    // a component's own modal: its frame, over the whole page (nothing in it reloads)
    '.rk-lift{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;height:100dvh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;transform:none!important;background:transparent!important;z-index:2147483000!important;opacity:1!important;overflow:hidden}' +
    '.rk-menu{position:fixed;z-index:2147483000;min-width:180px;max-width:min(320px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;padding:6px;border-radius:min(var(--r,12px),16px);border:1px solid color-mix(in srgb,currentColor 16%,transparent);box-shadow:0 18px 50px rgba(0,0,0,.2);animation:rkFade .15s ease}' +
    '.rk-links{list-style:none!important;margin:0!important;padding:0!important}.rk-links li{margin:0!important;padding:0!important;border:0!important}' +
    '.rk-links button{display:block;width:100%;padding:11px 14px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;font-size:15px;text-align:left;cursor:pointer}.rk-links button:hover,.rk-links button:focus-visible{background:color-mix(in srgb,currentColor 10%,transparent)}' +
    '.rk-drawer{position:fixed;inset:0 0 0 auto;margin:0;width:min(400px,88vw);height:100dvh;max-width:none;max-height:none;border:0;padding:56px 16px 16px;overflow:auto;box-sizing:border-box;box-shadow:0 0 60px rgba(0,0,0,.3);animation:rkSlide .25s ease}.rk-drawer.rk-left{inset:0 auto 0 0;--rk-from:-100%}' +
    '.rk-drawer::backdrop{background:rgba(15,14,13,.55)}.rk-drawer-in{position:relative;width:100%;height:calc(100dvh - 72px);overflow:hidden}' +
    '@keyframes rkSlide{from{transform:translateX(var(--rk-from,100%))}}@media (prefers-reduced-motion:reduce){.rk-menu,.rk-drawer{animation:none}}' +
    '@keyframes rkFade{from{opacity:0}}' +
    (MODE === 'edit' ? '[data-rk-hov]{outline:2px dashed #ff5b37!important;outline-offset:3px;cursor:pointer}[data-rk-on]{outline:3px solid #ff5b37!important;outline-offset:3px}' +
      '[data-rk-drop]{outline:3px solid #2f6bff!important;outline-offset:3px;background-color:rgba(47,107,255,.08)!important}' +
      '[data-rk-playing]{outline:3px solid #2f9e5b!important;outline-offset:3px}' +
      '.rk-bento{outline:1px dashed rgba(47,107,255,.35);outline-offset:8px}' +
      '.rk-tag{position:fixed;z-index:2147483001;pointer-events:none;font:600 11.5px/1 Inter,system-ui,sans-serif;background:#1d1b19;color:#fff;padding:5px 8px;border-radius:6px;white-space:nowrap;max-width:60vw;overflow:hidden;text-overflow:ellipsis;display:none}' : '');
  document.head.appendChild(st);

  if (MODE !== 'edit') {
    document.addEventListener('click', function (ev) {
      var el = ev.target.closest && ev.target.closest('[data-rk-act],[data-rk-edit]'); if (!el) return;
      var e = byId[el.getAttribute('data-rk-act') || el.getAttribute('data-rk-edit')]; if (!e || !e.action) return;
      ev.preventDefault(); ev.stopPropagation(); run(e, el, ev.detail === 0);
    }, true);
    document.addEventListener('keydown', function (ev) {
      var el = ev.target; if ((ev.key === 'Enter' || ev.key === ' ') && el.matches && el.matches('[data-rk-act][role=button]:not(a[href],button)')) { ev.preventDefault(); el.click(); }
    });
    return;
  }

  // ---- the stage: components work as they normally do; while something is dragged, the page shows
  //      exactly where it would land (replace a button · add it here · a new section between two)
  function mk(cls) { var d = document.createElement('div'); d.className = cls; d.setAttribute('data-rk-ui', ''); document.body.appendChild(d); return d; }
  var sst = document.createElement('style');
  sst.textContent = 'body.rk-dragging iframe{pointer-events:none!important}' +
    'body{padding-bottom:78px!important}' +   // room to scroll past the app's bottom bar
    '.rk-sec{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:2px;padding:4px;background:#1d1b19;color:#fff;border-radius:11px;box-shadow:0 8px 24px rgba(0,0,0,.3);font:600 12px/1 Inter,system-ui,sans-serif}' +
    '.rk-sec b{padding:0 8px 0 7px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}' +
    '.rk-sec button{border:0;background:none;color:inherit;font:inherit;min-width:30px;height:30px;padding:0 7px;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap}.rk-sec button:hover{background:rgba(255,255,255,.15)}.rk-sec button:disabled{opacity:.35;cursor:default}' +
    '.rk-sec button:focus-visible{outline:2px solid #8fb1ff}.rk-sec svg{width:15px;height:15px}' +
    '.rk-sec-add{transform:translate(-50%,-50%);background:#2f6bff;padding:2px}' +
    '.rk-sec-ol{position:fixed;z-index:2147482999;pointer-events:none;border:2px solid rgba(47,107,255,.55);border-radius:3px}' +
    'body.rk-dragging :is(.rk-sec,.rk-sec-ol),body.rk-fixing :is(.rk-sec,.rk-sec-ol,.rk-bar,.rk-rs,.rk-tag){display:none!important}' +
    '.rk-ol{position:fixed;z-index:2147483002;pointer-events:none;border:3px solid #2f6bff;border-radius:12px;background:rgba(47,107,255,.08);display:none;transition:left .1s,top .1s,width .1s,height .1s}' +
    '.rk-ol.rk-slot{display:grid;place-items:center;border:2px dashed #2f6bff;background:rgba(47,107,255,.2);border-radius:8px;transition:none}.rk-ol.rk-slot::before{content:"+";color:#fff;background:#2f6bff;border-radius:50%;width:20px;height:20px;font:700 16px/20px system-ui,sans-serif;text-align:center}' +
    '.rk-line{position:fixed;z-index:2147483002;pointer-events:none;height:4px;margin-top:-2px;border-radius:4px;background:#2f6bff;box-shadow:0 0 0 5px rgba(47,107,255,.16);display:none;transition:top .1s}' +
    '.rk-pill{position:fixed;z-index:2147483003;pointer-events:none;font:600 12.5px/1 Inter,system-ui,sans-serif;background:#2f6bff;color:#fff;padding:7px 12px;border-radius:99px;box-shadow:0 6px 20px rgba(47,107,255,.35);white-space:nowrap;display:none;transform:translate(-50%,-50%)}' +
    '.rk-bar{position:fixed;z-index:2147483004;display:none;gap:2px;padding:4px;background:#1d1b19;border-radius:11px;box-shadow:0 10px 28px rgba(0,0,0,.32)}' +
    '.rk-bar svg{width:14px;height:14px;vertical-align:-2px;margin-right:2px}' +
    '.rk-bar button{border:0;background:none;color:#fff;font:600 12px/1 Inter,system-ui,sans-serif;padding:8px 10px;border-radius:8px;cursor:pointer;white-space:nowrap}.rk-bar button:hover{background:rgba(255,255,255,.15)}' +
    '.rk-hl{outline:2px dashed rgba(47,107,255,.55)!important;outline-offset:4px}' +
    '.rk-tag{position:fixed;z-index:2147483001;pointer-events:none;font:600 11.5px/1 Inter,system-ui,sans-serif;background:#1d1b19;color:#fff;padding:5px 8px;border-radius:6px;display:none}' +
    // moving: the lifted component fades and lets the pointer through; the tag says what letting go will do
    '.rk-lifted{opacity:.35!important;pointer-events:none!important;outline:2px dashed #2f6bff!important;outline-offset:3px}.rk-mvtag{z-index:2147483005;background:#2f6bff}' +
    'body.rk-moving,body.rk-moving *{cursor:grabbing!important;user-select:none!important}.rk-bar .rk-grip{cursor:grab;touch-action:none}' +
    // pressing and holding a component: a ring fills under the pointer until it lifts
    '@property --rkp{syntax:"<angle>";inherits:false;initial-value:0turn}' +
    '.rk-ring{position:fixed;z-index:2147483005;pointer-events:none;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;display:none;background:conic-gradient(#2f6bff var(--rkp),rgba(47,107,255,.2) 0);-webkit-mask:radial-gradient(circle,transparent 12px,#000 13px);mask:radial-gradient(circle,transparent 12px,#000 13px)}' +
    '.rk-ring.on{display:block;animation:rkRing .3s linear forwards}@keyframes rkRing{to{--rkp:1turn}}' +
    '@media (prefers-reduced-motion:reduce){.rk-ring.on{animation:none;--rkp:1turn}}' +
    // the resize corner (or edge, for a row's width / a bar's height)
    '.rk-rs{position:fixed;z-index:2147483004;display:none;width:28px;height:28px;border-radius:9px;background:#1d1b19;box-shadow:0 6px 18px rgba(0,0,0,.3);touch-action:none}' +
    '.rk-rs::after{content:"";position:absolute;inset:8px;border-right:2.5px solid #fff;border-bottom:2.5px solid #fff;border-radius:0 0 3px 0}' +
    '.rk-rs-grid{cursor:nwse-resize}.rk-rs-w{cursor:ew-resize}.rk-rs-w::after{inset:7px 12px;border-bottom:0;border-left:2.5px solid #fff;border-radius:0}.rk-rs-h{cursor:ns-resize}.rk-rs-h::after{inset:12px 7px;border-right:0;border-top:2.5px solid #fff;border-radius:0}' +
    '.rk-bento>.rk-c3{grid-column:span 3}';
  document.head.appendChild(sst);
  var ol = mk('rk-ol'), line = mk('rk-line'), pill = mk('rk-pill'), bar = mk('rk-bar'), tag = mk('rk-tag');
  setTimeout(function () { parent.postMessage({ rkReady: true }, '*'); }, 0);
  // where you are on the page, so a re-render (a move, a resize, a new style) puts you back there
  var scT = null; addEventListener('scroll', function () { clearTimeout(scT); scT = setTimeout(function () { parent.postMessage({ rkScrollAt: Math.round(scrollY) }, '*'); }, 150); }, { passive: true });
  function plain(t) { return t ? { addr: t.addr || null, info: t.info || null, editId: t.editId || null } : null; }
  function blocksOnPage() { return Array.prototype.filter.call(document.querySelectorAll('.rk-block'), function (b) { return b.offsetHeight > 0; }); }
  var clicky = function (k) { return k === 'button' || k === 'link'; };
  var NAVISH = false;   // the app says whether what's being carried is a navigation bar
  // which edge of a box the pointer is at: its sides if it's in a row with others, else its top and bottom.
  // mid: how much of the middle isn't an edge (replace, swap); 0 = the nearer half
  function edgeOf(x, y, r, inRow, mid) {
    var at = inRow ? x - r.left : y - r.top, len = inRow ? r.right - r.left : r.bottom - r.top, zone = Math.min(len * (1 - mid) / 2, mid ? 180 : len);
    return at < zone ? (inRow ? 'left' : 'top') : at > len - zone ? (inRow ? 'right' : 'bottom') : null;
  }
  var SIDE = { left: 'on the left', right: 'on the right', top: 'above', bottom: 'below' };
  function posOf(side) { return side === 'left' || side === 'top' ? 'before' : 'after'; }
  // is it in a row with others? (a link in a menu: its list item)
  function inRow(el) {
    var me = el.parentElement && el.parentElement.tagName === 'LI' ? el.parentElement : el, r = me.getBoundingClientRect(), sibs = me.parentElement ? me.parentElement.children : [];
    for (var i = 0; i < sibs.length; i++) {
      var q = sibs[i].getBoundingClientRect();
      if (sibs[i] !== me && q.width && q.height && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > Math.min(q.height, r.height) / 2) return true;
    }
    return false;
  }
  function addTo(t, side, label) {
    var it = { side: side, pos: posOf(side), el: t.el, label: label || 'Add it ' + SIDE[side] };
    if (t.editId) { it.kind = 'next'; it.editId = t.editId; it.own = !!t.el.closest('.rk-bento-row'); }
    else { it.kind = 'here'; it.addr = t.addr; it.info = t.info; }
    return it;
  }
  // in the space around buttons and links: beside the nearest one
  function addNear(x, y, node) {
    var box = node && node.closest && node.closest('.rk-block,header.nav,aside.side,footer'); if (!box) return null;
    var best = null, d = 41;
    Array.prototype.forEach.call(box.querySelectorAll(KINDS.button + ',' + KINDS.link + ',.rk-crop'), function (el) {
      var r = el.getBoundingClientRect(); if (!r.width || el.classList.contains('rk-lifted')) return;
      var n = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      if (n < d) { d = n; best = el; }
    });
    var t = best && targetOf(best); if (!t) return null;
    return addTo(t, edgeOf(x, y, t.el.getBoundingClientRect(), inRow(t.el) || t.addr && t.addr.kind === 'button', 0) || 'right');
  }
  function intentAt(x, y, node) {
    var bs = blocksOnPage(), EDGE = 30;
    for (var i = 0; i < bs.length; i++) {
      var r = bs[i].getBoundingClientRect();
      if (y < r.top - 2 || y > r.bottom + 2) continue;
      if (y - r.top < EDGE) return { kind: 'gap', scope: bs[i ? i - 1 : 0].getAttribute('data-block'), pos: i ? 'after' : 'before', y: r.top, x0: r.left, x1: r.right };
      if (r.bottom - y < EDGE) return { kind: 'gap', scope: bs[i].getAttribute('data-block'), y: r.bottom, x0: r.left, x1: r.right };
      break;
    }
    var t = targetOf(node);
    if (t && t.editId) {
      // a component already on your page: its left or right edge puts the new one beside it, the middle swaps it
      // (a wide one's top or bottom edge puts it above or below; in a button's place, or among cards, it joins that row)
      var er = t.el.getBoundingClientRect(), crop = t.el.classList.contains('rk-crop'), bar = t.el.classList.contains('rk-navbar'), tile = t.el.classList.contains('rk-tile') && !t.el.classList.contains('rk-beside');
      var grid = t.el.parentElement, part = tile && grid.classList.contains('rk-bento') && er.width < grid.getBoundingClientRect().width * 0.9, sd;
      if (crop || part) { sd = edgeOf(x, y, er, part || inRow(t.el) || er.width >= er.height, 0.44); if (sd) return addTo(t, sd); }
      else {
        sd = tile && !bar && Math.min(y - er.top, er.bottom - y) < Math.min(x - er.left, er.right - x) && edgeOf(x, y, er, false, 0.5);
        if (sd) return addTo(t, sd);
        sd = er.width >= 120 && edgeOf(x, y, er, true, 0.44);
        if (sd) return { kind: 'beside', side: sd, editId: t.editId, el: t.el, label: 'Add it beside this, ' + SIDE[sd] };
      }
      return { kind: 'swap', editId: t.editId, el: t.el, label: 'Swap this component · edges add next to it' };
    }
    // the site's navigation: a navigation component takes its place (with the site's links); anything else goes next to
    // a link or button in it, on one replaces just that one, and on an empty stretch of the bar replaces the bar
    var nav = node && node.closest && node.closest('header.nav,aside.side');
    var near = !NAVISH && (!t || t.addr.kind === 'section') && addNear(x, y, node);
    if (near) return near;
    if (nav && (NAVISH || !t || !clicky(t.addr.kind))) return { kind: 'nav', el: nav, label: 'Replace your navigation — keeps your links' };
    if (!t) return null;
    var k = t.addr.kind;
    if (clicky(k)) {   // its edges add next to it, the middle replaces it
      var ce = edgeOf(x, y, t.el.getBoundingClientRect(), k === 'button' || inRow(t.el), 0.44);
      return ce ? addTo(t, ce) : { kind: 'replace', addr: t.addr, info: t.info, el: t.el, label: 'Replace “' + (t.info.label || 'button').slice(0, 28) + '” · edges add next to it' };
    }
    if (k === 'section') {
      if (t.el.querySelector('iframe.rk-comp')) return { kind: 'swapblock', scope: t.addr.scope, el: t.el, label: 'Swap this component' };
      var rr = t.el.getBoundingClientRect();
      return { kind: 'gap', scope: t.addr.scope, y: rr.bottom, x0: rr.left, x1: rr.right };
    }
    // words or a picture in a card: the card's own edges still add next to the card
    var card = k !== 'card' && t.el.closest(KINDS.card), ct = card && targetOf(card), cs = ct && ct.addr && edgeOf(x, y, card.getBoundingClientRect(), inRow(card), 0.7);
    if (cs) return addTo(ct, cs);
    // a card in a grid: left or right of it; anything else gets its own row, above or below
    return addTo(t, edgeOf(x, y, t.el.getBoundingClientRect(), isGroup(t.el.parentElement) && inRow(t.el), 0) || 'bottom');
  }
  // any part of your own page: a button, a heading… or else the piece with words or a drawing in it, or its section
  function partAt(node) {
    var t = targetOf(node); if (!t || t.editId || t.addr.kind !== 'section') return t && !t.editId ? t : null;
    var svg = node.closest('svg'), el = svg || node, own = svg || Array.prototype.some.call(el.childNodes, function (c) { return c.nodeType === 3 && c.nodeValue.trim(); });
    var a = own && el !== t.el && addrOf(el);
    return a ? { el: el, addr: a, info: info(el, 'node') } : t;
  }
  var shared = function (sc) { return sc === 'nav' || sc === 'footer' ? sc : ''; };   // these are on every page: what's in them stays in them
  // moving a part: before or after the nearest other part. Moving a section: between two others.
  function partDrop(x, y, node) {
    var from = MV.part, box = node && node.closest && node.closest('.rk-block,header.nav,aside.side,footer'); if (!box) return null;
    var r = box.getBoundingClientRect();
    if (from.addr.kind === 'section') {
      if (box === MV.el || !box.classList.contains('rk-block')) return null;
      var up = y < (r.top + r.bottom) / 2;
      return { kind: 'gap', scope: box.getAttribute('data-block'), pos: up ? 'before' : 'after', y: up ? r.top : r.bottom, x0: r.left, x1: r.right, label: 'Move the section here' };
    }
    if (shared(scopeOf(box)) !== shared(from.addr.scope)) return null;
    var free = function (t) { return t && t.addr.kind !== 'section' && !MV.el.contains(t.el) && t.el.offsetParent !== null && shared(t.addr.scope) === shared(from.addr.scope); };
    var t = partAt(node), card = from.addr.kind === 'card' && node.closest(KINDS.card);
    if (card) t = partAt(card);   // a card goes among the cards, not inside one
    if (!free(t)) {
      var d = Infinity; t = null;
      box.querySelectorAll(from.addr.kind === 'card' && box.querySelector(KINDS.card) ? KINDS.card : ORDER.map(function (k) { return KINDS[k]; }).join(',')).forEach(function (el) {
        var q = el.getBoundingClientRect(), n = Math.hypot(Math.max(q.left - x, 0, x - q.right), Math.max(q.top - y, 0, y - q.bottom));
        if (q.width && n < d) { var c = partAt(el); if (free(c)) { d = n; t = c; } }
      });
    }
    if (!t) return null;
    var side = edgeOf(x, y, t.el.getBoundingClientRect(), inRow(t.el), 0) || 'bottom';
    return addTo(t, side, 'Move it ' + SIDE[side]);
  }
  // what the app needs to know about a drop
  function dropOf(it) { return it && { kind: it.kind, addr: it.addr || null, info: it.info || null, editId: it.editId || null, scope: it.scope || null, side: it.side || null, pos: it.pos || null, own: !!it.own }; }
  function hideDrop() { ol.style.display = line.style.display = pill.style.display = 'none'; }
  function showDrop(it) {
    hideDrop(); if (!it) return;
    ol.classList.toggle('rk-slot', !!it.side);
    if (it.kind === 'gap') {
      line.style.display = 'block'; line.style.left = (it.x0 + 12) + 'px'; line.style.width = Math.max(0, it.x1 - it.x0 - 24) + 'px'; line.style.top = it.y + 'px';
      pill.textContent = it.label || '＋ New section here'; pill.style.display = 'block'; pill.style.left = ((it.x0 + it.x1) / 2) + 'px'; pill.style.top = it.y + 'px';
      return;
    }
    var r = it.el.getBoundingClientRect();
    if (it.side) {   // it's added, nothing is replaced: an empty slot on the edge where it'll go
      var T = 28, tall = it.side === 'left' || it.side === 'right', w = tall ? T : r.width, h = tall ? Math.max(T, r.height) : T;
      var sx = it.side === 'left' ? r.left - T : it.side === 'right' ? r.right : r.left, sy = it.side === 'top' ? r.top - T : it.side === 'bottom' ? r.bottom : r.top + (r.height - h) / 2;
      sx = Math.max(2, Math.min(innerWidth - w - 2, sx));
      ol.style.display = 'grid'; ol.style.left = sx + 'px'; ol.style.top = sy + 'px'; ol.style.width = w + 'px'; ol.style.height = h + 'px';
      pill.textContent = it.label; pill.style.display = 'block';
      var half = pill.offsetWidth / 2 + 8;
      pill.style.left = Math.max(half, Math.min(innerWidth - half, sx + w / 2)) + 'px'; pill.style.top = (sy >= 36 ? sy - 20 : Math.min(innerHeight - 20, sy + h + 20)) + 'px';   // above it: what you're carrying is drawn below the pointer
      return;
    }
    ol.style.display = 'block'; ol.style.left = (r.left - 6) + 'px'; ol.style.top = (r.top - 6) + 'px'; ol.style.width = (r.width + 12) + 'px'; ol.style.height = (r.height + 12) + 'px';
    pill.textContent = it.label; pill.style.display = 'block'; var pw = pill.offsetWidth / 2 + 8; pill.style.left = Math.max(pw, Math.min(innerWidth - pw, r.left + r.width / 2)) + 'px'; pill.style.top = Math.max(16, r.top - 6) + 'px';
  }
  var dragT = null;
  function dragging(on) { document.body.classList.toggle('rk-dragging', !!on); if (!on) hideDrop(); hideBar(); }
  document.addEventListener('dragenter', function () { dragging(true); });
  document.addEventListener('dragover', function (ev) {
    ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    dragging(true); clearTimeout(dragT); dragT = setTimeout(function () { dragging(false); }, 600);
    showDrop(intentAt(ev.clientX, ev.clientY, ev.target));
  });
  document.addEventListener('dragleave', function (ev) { if (!ev.relatedTarget) { hideDrop(); } });
  document.addEventListener('drop', function (ev) {
    ev.preventDefault();
    var it = intentAt(ev.clientX, ev.clientY, ev.target); dragging(false);
    if (!it) return;
    var dt = ev.dataTransfer, files = dt && dt.files ? Array.prototype.slice.call(dt.files) : [];
    var text = dt ? (dt.getData('text/uri-list') || dt.getData('text/plain') || '') : '';
    parent.postMessage({ rkDrop: dropOf(it), files: files, text: text }, '*');
  });

  // ---- a small toolbar on whatever component you point at
  var barFor = null, barT = null;
  function hideBar() { bar.style.display = 'none'; barFor = null; if (typeof rs !== 'undefined' && !RS) rs.style.display = 'none'; document.querySelectorAll('.rk-hl').forEach(function (x) { x.classList.remove('rk-hl'); }); }
  function boxOf(node) {
    if (!node || !node.closest) return null;
    var e = node.closest('[data-rk-edit]'); if (e && e.querySelector('iframe')) return { el: e, editId: e.getAttribute('data-rk-edit') };
    var b = node.closest('.rk-block'); if (b && b.querySelector('iframe.rk-comp') && (node.tagName === 'IFRAME' || node === b)) return { el: b, blockId: b.getAttribute('data-block') };
    return null;
  }
  // on a big component, inside its top edge; on a small one that would cover it, so just above (or below, at the top of the page)
  function barTop(r) { var h = bar.offsetHeight; return Math.max(6, r.height >= 140 ? r.top + 8 : r.top >= h + 6 ? r.top - h : r.bottom); }
  function showBar(bx) {
    if (barFor && barFor.el === bx.el) return;
    hideBar(); barFor = bx; bx.el.classList.add('rk-hl');
    var tile = bx.editId && bx.el.classList.contains('rk-tile') && !bx.el.classList.contains('rk-navbar');
    bar.innerHTML = (bx.editId ? '<button data-a="move" class="rk-grip" title="Move it: drag to a new spot (or press and hold the component itself) · Esc cancels">' + (IC.move || '') + ' Move</button>' : '') + (tile ? '<button data-a="size" title="Change its size">' + (IC.size || '') + ' Size</button>' : '') + (bx.editId && !bx.el.classList.contains('rk-navbar') ? '<button data-a="place" title="Centre it, or make it its own section">' + (IC.place || '') + ' Place</button>' : '') + '<button data-a="swap" title="Drag another component onto it, or pick one">' + (IC.swap || '') + ' Swap</button><button data-a="remove" title="Take it off the page">' + (IC.remove || '') + ' Remove</button>';
    var r = bx.el.getBoundingClientRect();
    bar.style.display = 'flex'; bar.style.left = Math.max(6, Math.min(r.right - bar.offsetWidth - 6, innerWidth - bar.offsetWidth - 6)) + 'px'; bar.style.top = barTop(r) + 'px';
    if (bx.editId) placeRs(bx.el);
  }
  document.addEventListener('mouseover', function (ev) {
    if (document.body.classList.contains('rk-dragging') || document.querySelector('.rk-wording')) return;
    if (bar.contains(ev.target) || ev.target === rs) { clearTimeout(barT); return; }
    var bx = boxOf(ev.target);
    if (bx) { clearTimeout(barT); showBar(bx); } else { clearTimeout(barT); barT = setTimeout(hideBar, 350); }
  });
  addEventListener('scroll', function () { if (barFor) { var r = barFor.el.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return hideBar(); bar.style.top = barTop(r) + 'px'; if (barFor.editId) placeRs(barFor.el); } }, { passive: true });
  bar.addEventListener('click', function (ev) {
    var b = ev.target.closest('button'); if (!b || !barFor || b.getAttribute('data-a') === 'move') return;
    var br = b.getBoundingClientRect();
    parent.postMessage({ rkTool: { action: b.getAttribute('data-a'), editId: barFor.editId || null, blockId: barFor.blockId || null, x: br.left, y: br.bottom + 4 } }, '*');
    hideBar();
  });

  // ---- a change to the page, made in place: the page's own parts are swapped, the components that didn't change keep
  //      running, and you stay where you are. Nothing reloads.
  PARK = mk('rk-park'); PARK.style.cssText = 'position:absolute;left:-99999px;top:0;width:1200px;height:0;overflow:hidden';
  function update(d) {
    drop();
    if (editing) finishText(true);
    if (MV) moveDone(false);
    if (RS) resizeDone(false);
    hideBar(); tag.style.display = 'none'; FX && FX.before();
    var y = d.top != null ? d.top : scrollY, nd = new DOMParser().parseFromString(d.html, 'text/html'), comp = {};
    OLD = {};
    Object.keys(F).forEach(function (id) { var k = F[id]; k.gone = true; if (k.f.isConnected) { OLD[id] = { f: k.f, k: k }; put(PARK, k.f); } delete F[id]; });
    var same = function (a, b) { return a.getAttribute('srcdoc') === b.getAttribute('srcdoc') && a.getAttribute('src') === b.getAttribute('src'); };
    document.querySelectorAll('iframe[data-rk]').forEach(function (f) { comp[f.getAttribute('data-rk')] = f; put(PARK, f); });
    // styles and fonts: the ones that are the same stay, so nothing is drawn without them
    var left = HEAD.slice(), prev = null;
    HEAD = Array.prototype.filter.call(nd.head.children, ownNode).map(function (n) {
      var html = n.outerHTML, at = -1; left.forEach(function (o, i) { if (at < 0 && o.outerHTML === html) at = i; });
      var el = at >= 0 ? left.splice(at, 1)[0] : document.importNode(n, true);
      if (at < 0) document.head.insertBefore(el, prev ? prev.nextSibling : document.head.firstChild);
      return (prev = el);
    });
    left.forEach(function (o) { o.remove(); });
    // the page
    nd.querySelectorAll('iframe[data-rk]').forEach(function (n) {
      var id = n.getAttribute('data-rk'), o = comp[id]; if (!o || !same(o, n)) return;
      var here = nd.createElement('span'); here.setAttribute('data-rk-keep', id); n.replaceWith(here);
    });
    Array.prototype.filter.call(document.body.children, ownNode).forEach(function (n) { n.remove(); });
    var first = document.body.firstChild;
    Array.prototype.filter.call(nd.body.children, ownNode).forEach(function (n) { document.body.insertBefore(document.importNode(n, true), first); });
    document.querySelectorAll('[data-rk-keep]').forEach(function (h) { put(h.parentNode, comp[h.getAttribute('data-rk-keep')], h); h.remove(); });
    EDITS = d.edits; applyEdits();
    OLD = {}; PARK.replaceChildren();
    scrollTo({ top: y, behavior: 'instant' });
    placeSec(); if (FX) FX.mark();
  }

  // ---- "Something isn't right" (fix.js): here for the page, and passed on to the component it's about
  FX = window.__rkFix ? __rkFix({ addr: addrOf, find: find, post: function (m) { if (!('rkFixHover' in m)) parent.postMessage(m, '*'); },
    area: function (el) { return el.closest('.rk-block,header.nav,aside.side,footer'); },
    areas: function () { return Array.prototype.filter.call(document.querySelectorAll('.rk-block,header.nav,aside.side,footer'), function (x) { return x.offsetHeight > 0; }); },
    frames: function () { return Object.keys(F).filter(function (id) { return byId[id]; }).concat(Array.prototype.map.call(document.querySelectorAll('iframe.rk-comp'), function (f) { return f.getAttribute('data-rk'); })); } }) : null;
  addEventListener('message', function (ev) {
    var d = ev.data || {}, all = Array.prototype.slice.call(document.querySelectorAll('iframe[data-rke],iframe.rk-comp')), idOf = function (f) { return f.getAttribute('data-rke') || f.getAttribute('data-rk'); };
    if (d.rkFix && FX && ev.source === parent) {
      var q = d.rkFix, every = q.op === 'pick' || q.op === 'clear';
      document.body.classList.toggle('rk-fixing', q.op !== 'clear'); if (q.op !== 'clear') hideBar();
      if (!q.id || every) FX.on(q);
      all.forEach(function (f) { if ((every || idOf(f) === q.id) && f.contentWindow) f.contentWindow.postMessage(d, '*'); });
    } else if (('rkFixed' in d || 'rkFixSel' in d || 'rkFixHover' in d) && ev.source !== parent) {
      var from = all.filter(function (f) { return f.contentWindow === ev.source; })[0]; if (!from) return;
      if (d.rkFixHover) { FX && FX.quiet(); return; }
      parent.postMessage('rkFixed' in d ? { rkFixed: d.rkFixed } : { rkFixSel: d.rkFixSel, id: idOf(from) }, '*');
    }
  });

  // ---- the section you're on: its name and what you can do with it, and a way to add one below
  var sb = mk('rk-sec'), sa = mk('rk-sec rk-sec-add'), so = mk('rk-sec-ol'), SEC = null;
  function placeSec() {
    var el = SEC && root(SEC.id), r = el && el.getBoundingClientRect(), on = !!r && r.height > 0 && r.bottom > 50 && r.top < innerHeight - 20;
    [sb, so].forEach(function (x) { x.style.display = on ? '' : 'none'; });
    sa.style.display = on && r.bottom > 60 && r.bottom < innerHeight - 78 ? '' : 'none';
    if (!on) return;
    so.style.left = r.left + 1 + 'px'; so.style.top = r.top + 1 + 'px'; so.style.width = r.width - 2 + 'px'; so.style.height = r.height - 2 + 'px';
    sb.style.left = Math.max(8, r.left + 12) + 'px'; sb.style.top = Math.max(8, r.top + 10) + 'px';
    sa.style.left = r.left + r.width / 2 + 'px'; sa.style.top = r.bottom + 'px';
  }
  function secBtn(a, icon, title, off) { return '<button type="button" data-s="' + a + '" title="' + title + '" aria-label="' + title + '"' + (off ? ' disabled' : '') + '>' + (icon || '') + '</button>'; }
  function setSec(d) {
    SEC = d;
    if (d) {
      sb.innerHTML = '<b></b>' + secBtn('up', IC.up, 'Move this section up', d.first) + secBtn('down', IC.down, 'Move this section down', d.last) + secBtn('hide', IC.hide, 'Hide this section') + (IC.set ? secBtn('set', IC.set + ' Settings', 'Section settings: words, colours, spacing, motion') : '');
      sb.querySelector('b').textContent = d.name;
      sa.innerHTML = '<button type="button" data-s="add" title="Add a section below this one">' + (IC.plus || '+') + ' Add section below</button>';
      var el = root(d.id); if (el && d.scroll) goTo(el);
    }
    placeSec();
  }
  [sb, sa].forEach(function (x) { x.addEventListener('click', function (ev) {
    var b = ev.target.closest('button'); if (b && SEC) parent.postMessage({ rkSecDo: { id: SEC.id, action: b.getAttribute('data-s') } }, '*');
  }); });
  addEventListener('scroll', placeSec, { passive: true }); addEventListener('resize', placeSec);
  if (window.ResizeObserver) new ResizeObserver(placeSec).observe(document.body);   // components load, and the page grows
  // the section something is in; a component in a row of its own belongs to the section it was added to
  function secOf(el) {
    var b = el && el.closest && el.closest('.rk-block'); if (b) return b.getAttribute('data-block');
    var row = el && el.closest && el.closest('.rk-bento-row'), c = el && el.closest && el.closest('[data-rk-edit]') || row && row.querySelector('[data-rk-edit]');
    var e = c && byId[c.getAttribute('data-rk-edit')]; return e ? e.target.scope : null;
  }
  function pickSec(el) { var id = secOf(el); if (id) parent.postMessage({ rkSecPick: id }, '*'); }
  document.addEventListener('click', function (ev) { if (!(ev.target.closest && ev.target.closest('[data-rk-ui]'))) pickSec(ev.target); });
  document.addEventListener('keydown', function (ev) {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || document.querySelector('[contenteditable="true"],[contenteditable="plaintext-only"]')) return;
    var k = ev.key.toLowerCase(); if (k === 'z' || k === 'y') { ev.preventDefault(); parent.postMessage({ rkHist: k === 'y' || ev.shiftKey ? 1 : -1 }, '*'); }
  });

  // ---- move any part of your own page the same way: press and hold it. (Moving a placed component is just below.)
  var PH = null;
  function ringAt(x, y) { ring.classList.remove('on'); ring.style.left = x + 'px'; ring.style.top = y + 'px'; void ring.offsetWidth; ring.classList.add('on'); }
  function unhold() { if (!PH) return; clearTimeout(PH.a); clearTimeout(PH.t); PH = null; ring.classList.remove('on'); }
  document.addEventListener('pointerdown', function (ev) {
    unhold();
    var n = ev.target;
    if (ev.pointerType === 'touch' || ev.button !== 0 || MV || RS || editing || document.body.classList.contains('rk-fixing') || document.body.classList.contains('rk-dragging')) return;
    if (!n.closest || n.closest('[data-rk-ui],.rk-e,iframe,input,textarea,select,video,audio,[contenteditable="true"]')) return;
    var part = partAt(n); if (!part) return;
    var x = ev.clientX, y = ev.clientY;
    PH = { x: x, y: y, a: setTimeout(function () { ringAt(x, y); }, 150), t: setTimeout(function () {
      unhold(); if (MV || editing || !part.el.isConnected) return;
      grab(ev); getSelection().removeAllRanges(); tag.style.display = 'none'; liftStart({ part: part, el: part.el, src: 'part' }, x, y);
    }, 450) };
  });
  document.addEventListener('pointermove', function (ev) { if (PH && Math.abs(ev.clientX - PH.x) + Math.abs(ev.clientY - PH.y) > 6) unhold(); }, true);
  ['pointerup', 'pointercancel', 'scroll'].forEach(function (k) { document.addEventListener(k, unhold, true); });
  addEventListener('blur', unhold);
  document.addEventListener('dragstart', function (ev) { ev.preventDefault(); });   // the browser's own drag of a picture or link would take the pointer away

  // ---- move a placed component: the ✥ Move grip, or press and hold the component (its frame tells us). It's lifted,
  //      the page shows the same drop spots as a drag, and it lands where you let go. Esc puts it back.
  //      Let go without moving and it stays picked up: it follows the pointer and the next click puts it down.
  var MV = null;
  var mvTag = mk('rk-tag rk-mvtag'), ring = mk('rk-ring');
  // the click that ends a move or a resize lands on whatever is under the pointer; it isn't meant for that
  var eatClick = false;
  function eatNextClick() { eatClick = true; setTimeout(function () { eatClick = false; }, 0); }
  document.addEventListener('click', function (ev) { if (eatClick) { eatClick = false; ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  function moveStart(id, x, y, src) {
    var el = document.querySelector('[data-rk-edit="' + id + '"]'); if (!el || MV) return;
    liftStart({ id: id, el: el, src: src || 'grip' }, x, y);
  }
  function liftStart(m, x, y) {
    hideBar(); ring.classList.remove('on'); MV = Object.assign({ it: null, x0: x, y0: y, moved: false, sticky: false }, m);
    document.body.classList.add('rk-dragging', 'rk-moving'); m.el.classList.add('rk-lifted');
    try { focus(); } catch (e) {}   // so Esc reaches us (pressing the grip doesn't move focus here by itself)
    moveTo(x, y);
  }
  // released: drop it where it is, or, if it never moved, keep holding it until the next click
  function moveRelease() {
    if (!MV) return;
    // a hold's release can reach us twice (from the component's frame and from the page): count it once
    var now = Date.now(); if (MV.src === 'hold' && MV.relAt && now - MV.relAt < 150) return; MV.relAt = now;
    if (!MV.moved && !MV.sticky) { MV.sticky = true; eatNextClick(); moveTo(MV.x, MV.y); return; }
    moveDone(true);
  }
  function moveTo(x, y) {
    if (!MV) return;
    if (!MV.moved && Math.abs(x - MV.x0) + Math.abs(y - MV.y0) > 6) MV.moved = true;
    // near the top or bottom of the page view: keep scrolling that way, so anywhere on the page can be reached
    MV.x = x; MV.y = y; var edge = Math.min(70, innerHeight * 0.12);
    MV.dy = y < edge ? -Math.ceil((edge - y) / 4) : y > innerHeight - edge ? Math.ceil((y - innerHeight + edge) / 4) : 0;
    if (MV.dy && !MV.iv) MV.iv = setInterval(function () { if (!MV || !MV.dy) return; scrollBy(0, MV.dy); var mx = MV.x, my = MV.y; MV.dy = 0; moveTo(mx, my); }, 30);
    var under = document.elementFromPoint(x, y), it = MV.part ? partDrop(x, y, under) : intentAt(x, y, under);
    // never onto itself, or beside something that sits beside it
    if (!MV.part && it && (it.editId === MV.id || (it.el && (MV.el.contains(it.el) || it.el.contains(MV.el))))) it = null;
    MV.it = it; showDrop(it);
    mvTag.textContent = it ? (it.kind === 'gap' ? 'Move it here' : it.kind === 'swap' ? 'Trade places with it' : it.label.replace(/^Add it/, 'Move it')) : MV.sticky ? 'Click where it should go · Esc puts it back' : 'Move it… (Esc puts it back)';
    mvTag.style.display = 'block'; mvTag.style.left = Math.min(x + 16, innerWidth - mvTag.offsetWidth - 8) + 'px'; mvTag.style.top = Math.max(y - 34, 6) + 'px';
  }
  function moveDone(keep) {
    if (!MV) return; var m = MV; MV = null; clearInterval(m.iv); eatNextClick();
    document.body.classList.remove('rk-dragging', 'rk-moving'); m.el.classList.remove('rk-lifted'); hideDrop(); mvTag.style.display = 'none';
    if (keep && m.it && m.part) parent.postMessage({ rkMovePart: { addr: m.part.addr, info: m.part.info, drop: dropOf(m.it) } }, '*');
    else if (keep && m.it) parent.postMessage({ rkMove: { editId: m.id, drop: dropOf(m.it) } }, '*');
  }
  bar.addEventListener('pointerdown', function (ev) {
    var b = ev.target.closest('[data-a="move"]'); if (!b || !barFor || !barFor.editId) return;
    ev.preventDefault(); grab(ev); moveStart(barFor.editId, ev.clientX, ev.clientY);
  });
  // keep getting the pointer while it's held, even when it wanders over the toolbar or off the page
  function grab(ev) { try { document.documentElement.setPointerCapture(ev.pointerId); } catch (e) {} }
  document.addEventListener('pointermove', function (ev) {
    // the button came up somewhere we never heard about (outside the window): finish with what's shown
    if (ev.buttons === 0 && ev.pointerType === 'mouse') { if (MV && !MV.sticky && MV.src !== 'hold') { moveRelease(); return; } if (RS) { resizeDone(true); return; } }
    if (MV) moveTo(ev.clientX, ev.clientY); if (RS) resizeTo(ev.clientX, ev.clientY);
  });
  // while it's picked up, a press on the page is the drop, not a click on what's under it
  document.addEventListener('pointerdown', function (ev) { if (MV && MV.sticky) { ev.preventDefault(); ev.stopPropagation(); grab(ev); } }, true);
  document.addEventListener('pointerup', function () { if (MV) moveRelease(); if (RS) resizeDone(true); });
  document.addEventListener('pointercancel', function () { if (MV && !MV.sticky) moveDone(false); if (RS) resizeDone(false); });
  addEventListener('blur', function () { if (MV && !MV.sticky && MV.src !== 'hold') moveDone(false); if (RS) resizeDone(false); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && (MV || RS)) { ev.preventDefault(); if (MV) moveDone(false); if (RS) resizeDone(false); } }, true);
  // a hold inside a component: only from that component's own frame, in that frame's coordinates
  function fromFrame(ev, id) {
    var f = document.querySelector('iframe[data-rke="' + id + '"]'); if (!f || f.contentWindow !== ev.source) return null;
    var r = f.getBoundingClientRect(), sx = f.offsetWidth ? r.width / f.offsetWidth : 1, sy = f.offsetHeight ? r.height / f.offsetHeight : 1;
    return function (x, y) { return [r.left + x * sx, r.top + y * sy]; };
  }

  // ---- resize a placed component with its corner: a tile in the grid snaps to columns and rows (like the Size
  //      presets, so phones still stack it); an item beside a navbar changes its width; a navbar row its height
  var rs = mk('rk-rs'), RS = null;
  rs.title = 'Drag to resize · Size → Auto puts it back';
  function rsKind(el) {
    if (!el.classList.contains('rk-tile')) return null;
    if (el.classList.contains('rk-beside')) return 'w';
    if (el.classList.contains('rk-navbar')) return 'h';
    if (el.parentElement && el.parentElement.classList.contains('rk-bento')) return 'grid';
    return null;
  }
  function placeRs(el) {
    var k = rsKind(el); if (!k) { rs.style.display = 'none'; return; }
    var r = el.getBoundingClientRect();
    rs.className = 'rk-rs rk-rs-' + k; rs.style.display = 'block';
    rs.style.left = (k === 'h' ? r.left + r.width / 2 - 14 : r.right - 14) + 'px'; rs.style.top = (k === 'w' ? r.top + r.height / 2 - 14 : r.bottom - 14) + 'px';
  }
  var rsLast = null;
  rs.addEventListener('dblclick', function (ev) { ev.preventDefault(); if (rsLast) parent.postMessage({ rkResize: { editId: rsLast, reset: true } }, '*'); });
  rs.addEventListener('pointerdown', function (ev) {
    if (!barFor || !barFor.editId) return; ev.preventDefault(); grab(ev);
    var el = barFor.el, r = el.getBoundingClientRect(), k = rsKind(el); if (!k) return;
    rsLast = barFor.editId;
    RS = { id: barFor.editId, el: el, k: k, x0: ev.clientX, y0: ev.clientY, w0: r.width, h0: r.height, was: el.getAttribute('style') || '', cls: el.className };
    hideBar(); rs.style.display = 'block'; document.body.classList.add('rk-dragging');
  });
  function gridOf(el) {
    var g = el.parentElement, cs = getComputedStyle(g), cols = cs.gridTemplateColumns.split(' ').length || 4, gap = parseFloat(cs.columnGap) || 20;
    return { cols: cols, colW: (g.clientWidth - gap * (cols - 1)) / cols, gap: gap, rowH: 170 };
  }
  function resizeTo(x, y) {
    var s = RS, dx = x - s.x0, dy = y - s.y0, txt;
    if (s.k === 'grid') {
      var g = gridOf(s.el), c = Math.max(1, Math.min(g.cols, Math.round((s.w0 + dx + g.gap) / (g.colW + g.gap)))), rws = Math.max(1, Math.min(4, Math.round((s.h0 + dy) / g.rowH)));
      s.el.className = s.el.className.replace(/\brk-[cr]\d\b/g, '').trim() + ' rk-c' + c + ' rk-r' + rws; s.cols = c; s.rows = rws;
      txt = c + (c > 1 ? ' columns' : ' column') + ' × ' + rws + (rws > 1 ? ' rows' : ' row');
    } else if (s.k === 'w') { s.w = Math.max(160, Math.round(s.w0 + dx)); s.el.style.flex = '0 1 ' + s.w + 'px'; txt = s.w + ' px wide'; }
    else { s.h = Math.max(40, Math.round(s.h0 + dy)); s.el.style.height = s.h + 'px'; Array.prototype.forEach.call((s.el.parentElement.classList.contains('rk-pair') ? s.el.parentElement : s.el).querySelectorAll('.rk-beside'), function (b) { b.style.height = s.h + 'px'; }); txt = s.h + ' px tall'; }
    var r = s.el.getBoundingClientRect();
    mvTag.textContent = txt; mvTag.style.display = 'block'; mvTag.style.left = Math.min(r.right - mvTag.offsetWidth, innerWidth - mvTag.offsetWidth - 8) + 'px'; mvTag.style.top = Math.min(r.bottom + 8, innerHeight - 30) + 'px';
    placeRs(s.el);
  }
  function resizeDone(keep) {
    var s = RS; if (!s) return; RS = null; eatNextClick(); document.body.classList.remove('rk-dragging'); mvTag.style.display = 'none'; rs.style.display = 'none';
    if (!keep || (s.cols == null && s.w == null && s.h == null)) { s.el.className = s.cls; s.el.setAttribute('style', s.was); if (keep) placeRs(s.el); return; }   // a click, not a drag: the handle stays (a double-click resets)
    parent.postMessage({ rkResize: { editId: s.id, cols: s.cols || null, rows: s.rows || null, w: s.w || null, h: s.h || null } }, '*');
  }

  // ---- words: double-click to type them; right-click for the few things you might want
  var editing = null, before = '', beforeHtml = '';
  var TEXTY = { heading: 1, text: 1, button: 1, link: 1, node: 1 };
  // the words under the pointer that aren't a heading, a paragraph… (the small line over a headline, a figure's label).
  // Not for dragging: there, they're still part of their section.
  function wordsAt(node) {
    var t = targetOf(node); if (!t || t.editId || t.addr.kind !== 'section') return t;
    for (var el = node; el && el !== t.el; el = el.parentElement) {
      if (!Array.prototype.some.call(el.childNodes, function (n) { return n.nodeType === 3 && n.nodeValue.trim(); }) || /^(SELECT|OPTION|TEXTAREA)$/.test(el.tagName)) continue;
      var at = addrOf(el); if (!at) return t;
      var about = info(el, 'node'); about.words = true; return { el: el, addr: at, info: about };
    }
    return t;
  }
  // as typed: a style that shows words in capitals doesn't change them
  function typed(el) { return getComputedStyle(el).textTransform === 'none' ? el.innerText : el.textContent; }
  function startText(el, addr) {
    if (editing) finishText(true);
    editing = el; before = typed(el); beforeHtml = el.innerHTML; editing._addr = addr;
    el.contentEditable = 'true'; el.style.outline = '2px solid #2f6bff'; el.style.outlineOffset = '3px'; el.focus();
    var r = document.createRange(); r.selectNodeContents(el); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r);
  }
  function finishText(save) {
    var el = editing; if (!el) return; editing = null;
    el.contentEditable = 'false'; el.style.outline = ''; el.style.outlineOffset = '';
    var t = typed(el).replace(/\s+/g, ' ').trim();
    if (!save || !t) { el.innerHTML = beforeHtml; return; }
    if (t !== before.replace(/\s+/g, ' ').trim()) parent.postMessage({ rkText: { addr: el._addr, text: t, was: before.trim() } }, '*');
  }
  document.addEventListener('keydown', function (ev) {
    if (!editing) return;
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); finishText(true); }
    if (ev.key === 'Escape') { ev.preventDefault(); finishText(false); }
  }, true);
  document.addEventListener('focusout', function (ev) { if (editing && ev.target === editing) finishText(true); }, true);
  document.addEventListener('click', function (ev) {
    if (editing && editing.contains(ev.target)) return;
    if (editing) finishText(true);
    if (ev.target.closest && ev.target.closest('a[href]')) ev.preventDefault();   // your page's own links don't navigate the stage
  }, true);
  document.addEventListener('dblclick', function (ev) {
    var t = wordsAt(ev.target); if (!t || !t.addr || !TEXTY[t.addr.kind]) return;
    ev.preventDefault(); startText(t.el, t.addr);
  }, true);
  document.addEventListener('mousemove', function (ev) {
    if (editing || document.body.classList.contains('rk-dragging')) { tag.style.display = 'none'; return; }
    var t = wordsAt(ev.target);
    if (t && t.addr && TEXTY[t.addr.kind]) { tag.textContent = 'Double-click to edit the words · hold to move'; tag.style.display = 'block'; tag.style.left = Math.min(ev.clientX + 14, innerWidth - tag.offsetWidth - 8) + 'px'; tag.style.top = Math.max(ev.clientY - 30, 6) + 'px'; }
    else tag.style.display = 'none';
  });
  document.addEventListener('mouseleave', function () { tag.style.display = 'none'; });
  document.addEventListener('contextmenu', function (ev) {
    var t = wordsAt(ev.target); if (!t) return;
    ev.preventDefault(); if (editing) finishText(true);
    parent.postMessage({ rkCtx: plain(t), x: ev.clientX, y: ev.clientY, hidden: t.el.style.opacity === '0.28' }, '*');
  }, true);
  document.addEventListener('submit', function (ev) { ev.preventDefault(); }, true);
  addEventListener('message', function (ev) {
    var d = ev.data || {};
    if ('rkDragging' in d) dragging(d.rkDragging);
    if (d.rkEsc && (MV || RS)) { if (MV) moveDone(false); if (RS) resizeDone(false); }   // Esc pressed while the app had focus
    if (d.rkHold && d.rkHold.id) {
      var h = d.rkHold, at = fromFrame(ev, h.id); if (!at) return;
      if (h.phase === 'arm' && !MV) { var pa = at(h.x, h.y); ringAt(pa[0], pa[1]); }
      else if (h.phase === 'disarm') ring.classList.remove('on');
      else if (h.phase === 'start') { var p0 = at(h.x, h.y); moveStart(h.id, p0[0], p0[1], 'hold'); }
      else if (h.phase === 'move' && MV && !MV.sticky) { var p1 = at(h.x, h.y); moveTo(p1[0], p1[1]); }
      else if (h.phase === 'end' && MV && !MV.sticky) { var p2 = at(h.x, h.y); moveTo(p2[0], p2[1]); moveRelease(); }
      else if (h.phase === 'cancel') moveDone(false);
    }
    if ('rkSec' in d) setSec(d.rkSec);
    if (d.rkElClick) document.querySelectorAll('iframe[data-rke],iframe[data-rk]').forEach(function (f) { if (f.contentWindow === ev.source) pickSec(f); });
    if (d.rkUpdate && ev.source === parent) {
      try { update(d.rkUpdate); parent.postMessage({ rkUpdated: true }, '*'); }
      catch (err) { console.error('[reskin]', err); parent.postMessage({ rkUpdated: false }, '*'); }
    }
    if ('rkNavish' in d) NAVISH = !!d.rkNavish;
    // carried in from the Library: the app sends where the pointer is; show where it would land, and drop it there
    if ('rkCarry' in d) {
      if (!d.rkCarry) { dragging(false); return; }
      dragging(true); clearTimeout(dragT);
      showDrop(intentAt(d.rkCarry.x, d.rkCarry.y, document.elementFromPoint(d.rkCarry.x, d.rkCarry.y)));
    }
    if (d.rkCarryDrop) {
      var p = d.rkCarryDrop, it = intentAt(p.x, p.y, document.elementFromPoint(p.x, p.y)); dragging(false);
      parent.postMessage({ rkDrop: dropOf(it), carried: true }, '*');
    }
    if (d.rkScrollBy) scrollBy(0, d.rkScrollBy);
    // back where you were: the page may still be growing (fonts, components loading), so keep trying for a moment
    if (d.rkScrollTo != null) { var sy = d.rkScrollTo, tries = 0; (function go() { scrollTo({ top: sy, behavior: 'instant' }); if (Math.abs(scrollY - sy) > 4 && tries++ < 30) setTimeout(go, 100); })(); }
    if (d.rkEditText) { var te = find(d.rkEditText); if (te) startText(te, d.rkEditText); }
    if ('rkHi' in d) {
      var el = null, h = d.rkHi;
      if (h && h.editId) el = document.querySelector('[data-rk-edit="' + h.editId + '"]');
      else if (h && h.addr) el = find(h.addr);
      if (el && d.scroll) goTo(el, 'center');
      if (el && d.flash) { el.classList.add('rk-hl'); setTimeout(function () { el.classList.remove('rk-hl'); }, 1600); }
    }
  });
}
/* ------------------------------------------------------------------ building the edits into the page */
// mode: 'crop' (a button: shown at its real size) or 'fit' (a tile or popup: scaled to fit)
function elemDoc(c, e, mode, act, edit, pick) {
  const html = compBlockDoc(c, { fill: 'own', recolor: !!e.recolor, props: e.props });
  const css = mode === 'crop'
    ? '<style>html{overflow:hidden!important}html,body{background:transparent!important}</style>'
    : '<style>html{overflow:hidden!important}</style>';
  const links = (e.links || []).map(l => ({ path: l.path, label: l.label }));
  return injectEnd(html, css + `<script>${safeUrl};${edit && typeof __rkFix === 'function' ? __rkFix + ';' : ''}(${__rkElem})(${jsonForScript({ id: e.id, text: e.text || null, mode, act: !!act, pop: !!e.pop, links, inner: e.inner || [], nav: e.navFill ? navFillFor(c, e, e.app ? e.app.model : undefined) : null, app: e.app ? e.app.goes : null, still: !!e.app && c.kind === 'html' && !/<script/i.test(c.code), edit: !!edit, fix: !!edit })});<\/script>` + (pick ? pickerScript() : ''));
}
/* ---- a navigation bar from the Library standing in for the site's own ----
   Navish by structure only: a <nav> / role=navigation in it, or a setting that is a list of links. */
const LINK_LABEL = /^(label|title|name|text)$/i, LINK_HREF = /^(href|url|link|to|path)$/i;
function typeKeys(code, name) {   // the fields of `interface Name { … }` / `type Name = { … }`
  const m = new RegExp(`(?:interface\\s+${name}\\b[^{]*|type\\s+${name}\\s*=\\s*)\\{`).exec(code); if (!m) return null;
  const open = m.index + m[0].length - 1, close = matchBrace(code, open); if (close < 0) return null;
  const txt = code.slice(open + 1, close).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  return splitTop(txt.replace(/;/g, ',').replace(/\n/g, ',')).map(p => /^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)(\?)?\s*:\s*([\s\S]+)$/.exec(p)).filter(Boolean).map(x => ({ name: x[1], opt: !!x[2], type: x[3].trim() }));
}
// the setting that takes a list of links, if it's one Reskin can fill on its own (label + address, plain words)
function linkListProp(c) {
  const P = parseProps(c); if (!P) return null;
  const code = splitBundle(c.code).js, TY = (P.samples && P.samples.types) || {};
  for (const f of P.fields) {
    const arr = /^(?:readonly\s+)?([A-Z]\w*)\[\]$|^Array<([A-Z]\w*)>$/.exec(TY[f.name] || ''); if (!arr) continue;
    const keys = typeKeys(code, arr[1] || arr[2]); if (!keys) continue;
    const lab = keys.find(k => LINK_LABEL.test(k.name)), href = keys.find(k => LINK_HREF.test(k.name)); if (!lab || !href) continue;
    const fillable = keys.every(k => k.opt || k === lab || k === href || /^(string|number|boolean)\b/.test(k.type));
    return { name: f.name, lab: lab.name, href: href.name, keys, fillable };
  }
  return null;
}
function isNavish(c) {
  if (!c) return false;
  if (/<nav\b|role=["'{]*navigation/i.test(c.code)) return true;
  return !!linkListProp(c);
}
// a navigation component's settings, filled from the site: its list of links, and its brand / call to action if it names them
function navPropsFor(c, m = state.model) {
  const out = {}, done = { links: false, brand: false, cta: false };
  const P = parseProps(c); if (!P || !m) return { props: out, done };
  const L = linkListProp(c);
  if (L && L.fillable && m.nav.length) {
    out[L.name] = m.nav.slice(0, 8).map((n, i) => {
      const o = { [L.lab]: n.text, [L.href]: n.href || '#' };
      L.keys.forEach(k => { if (k.opt || k.name in o) return; o[k.name] = /^number/.test(k.type) ? i : /^boolean/.test(k.type) ? i === 0 && /active|current|selected/i.test(k.name) : /^(id|key|value|slug)$/i.test(k.name) ? n.text.toLowerCase().replace(/\W+/g, '-') : n.text; });
      return o;
    });
    done.links = true;
  }
  const TY = (P.samples && P.samples.types) || {};
  P.fields.forEach(f => {
    if (f.type !== 'text' || (TY[f.name] && !/^string\b/.test(TY[f.name]))) return;
    if (m.brand && /^(brand|brandName|logoText|siteName|siteTitle|company|companyName)$/i.test(f.name)) { out[f.name] = m.brand; done.brand = true; }
    if (m.navCta && /^(cta|ctaText|ctaLabel|buttonText|buttonLabel|actionText|actionLabel)$/i.test(f.name)) { out[f.name] = m.navCta.text; done.cta = true; }
    if (m.navCta && /^(ctaHref|ctaUrl|ctaLink|buttonHref|buttonUrl|buttonLink|actionHref|actionUrl)$/i.test(f.name)) out[f.name] = m.navCta.href || '#';
  });
  return { props: out, done };
}
// what the frame fills in itself, for whatever the settings didn't cover
function navFillFor(c, e, m = state.model) {
  if (!m) return null;
  const d = e.navFill || {};
  return { links: d.links ? [] : m.nav.slice(0, 8), brand: d.brand ? null : m.brand || null, cta: d.cta ? null : m.navCta || null };
}
// on its own in a row, a component sits in the middle, unless you've put it at the side ('alone'); true: always in the middle
const sitsAt = e => (e.layout && e.layout.center != null ? e.layout.center : 'alone');
// called by composeDoc (builder.js); mode: edit (Studio editor) · show (Build tab) · try (previews) · live (downloaded site)
function studioScript(p, mode, pick) {
  const edits = (p.edits || []).map(e => {
    const c = e.compId && compById(e.compId), inline = isClicky(e.target.kind);
    if (c && mode === 'edit') ensureLibs(c, () => { if (state.view === 'studio') renderStudioPreview(); });
    const act = a => wireOut(a, wirePageHref(mode === 'live')), pops = a => a && (a.type === 'popup' || a.type === 'drawer') && a.compId && compById(a.compId);
    const pc = pops(e.action);
    return {
      id: e.id, target: e.target, mode: e.mode, inline, action: act(e.action), layout: { flow: true, size: 'auto', ...e.layout, ...(!e.layout || e.layout.flow ? { center: sitsAt(e) } : {}) }, text: e.mode === 'text' ? e.text : undefined, style: e.mode === 'style' ? e.style : undefined, max: e.max || undefined, to: e.to || undefined, pos: e.pos || undefined,
      besideOf: e.besideOf || null, side: e.side || null, width: e.width || null,
      links: (e.links || []).map((l, i) => { const lc = pops(l.action); return { action: act(l.action), popDoc: lc ? elemDoc(lc, { id: 'pop-' + e.id + '-' + i, recolor: e.recolor, pop: l.action.type === 'popup' }, 'fit', false) : null }; }),
      doc: c && e.mode !== 'action' ? elemDoc(c, { ...e, text: inline ? e.text : null }, inline ? 'crop' : 'fit', !!e.action, mode === 'edit', pick) : null,
      popDoc: pc ? elemDoc(pc, { id: 'pop-' + e.id, recolor: e.recolor, pop: e.action.type === 'popup' }, 'fit', false) : null,
    };
  });
  if (mode === 'edit') S.edits = edits;   // an update to the stage needs them on their own too
  if (!edits.length && mode !== 'edit') return '';
  const icons = mode === 'edit' ? { move: ic('move'), size: ic('unfold-vertical'), place: ic('layout-grid'), swap: ic('arrow-left-right'), remove: ic('x'), up: ic('arrow-up'), down: ic('arrow-down'), hide: ic('eye-off'), plus: ic('plus'), ...(typeof renderInsp === 'function' ? { set: ic('sliders-horizontal') } : {}) } : {};   // Settings: only where section settings exist
  return `<script>${safeUrl};${mode === 'edit' && typeof __rkFix === 'function' ? __rkFix + ';' : ''}(${__rkStudio})(${jsonForScript(edits)}, ${JSON.stringify(mode)}, ${jsonForScript(icons)});<\/script>`;
}
// "make all my buttons look like this one"
function btnCssFrom(b) {
  if (!b) return '';
  const c = x => Array.isArray(x) ? Cx.css(x) : x;
  const r = b.radius >= 999 ? '999px' : (b.radius || 0) + 'px';
  return `.btn:not(.alt){background:${c(b.bg)}!important;color:${c(b.text)}!important;border-radius:${r}!important;font-weight:${b.weight}!important;text-transform:${b.transform || 'none'}!important;letter-spacing:${b.ls === 'normal' ? 'normal' : b.ls}!important;box-shadow:${b.shadow || 'none'}!important;border:${b.bw || 0}px solid ${b.bw ? c(b.border) : 'transparent'}!important}
.btn.alt{color:${c(b.bg)}!important;border:2px solid ${c(b.bg)}!important;border-radius:${r}!important;background:transparent!important}`;
}

/* ------------------------------------------------------------------ describing a change in words */

/* ------------------------------------------------------------------ the Studio tab: one stage */
// your page in the middle, components on the left, questions on the right, styles in a filmstrip below
function renderStudio() {
  const box = $('studioView');
  if (typeof atTool === 'function' && !atTool()) return parkStudio();   // the landing page is in front: it's drawn when you get to it (land.js)
  if (!state.model) { box.innerHTML = '<div class="bx-panel bx-empty">Paste your site on the Explore tab first.</div>'; return; }
  ensureProject(); projectEdits();
  $('banner').innerHTML = store.get('reskin.guided', false) ? '' : `<div class="st-guide" role="note"><b>How it works</b><ol>
    <li><b>Styles</b>: click one and your page tries it on.</li><li><b>Add</b>: drag a button, menu or section onto your page.</li>
    <li>Double-click any words on your page to change them.</li><li><b>Download</b> when you like it.</li></ol>
    <button class="ghost" id="guideOk" type="button">Got it</button></div>`;
  if ($('guideOk')) $('guideOk').onclick = () => { store.set('reskin.guided', true); $('banner').innerHTML = ''; };
  const T = state.tgt && state.tgt.tokens;
  if (T && state.mood === 'target' && S.matched !== T.name) {
    S.matched = T.name;
    const exact = state.styles.find(st => st.exact && !st.live);
    if (exact) { B.project.style = exact; saveProject(); toast(`Your page — and Reskin — now look like “${T.name}”. Try the others below.`, 4500); }
  }
  const tabs = [['add', 'Add', 'plus'], ['sections', 'Sections', 'layers-2'], ['styles', 'Styles', 'sparkles']];
  if (!$('wsSide')) box.innerHTML = `<div class="ws">
    <div class="ws-scrim" id="wsScrim"></div>
    <aside class="bx-panel ws-side" id="wsSide" aria-label="Tools">
      <div class="ws-tabs">${tabs.map(([k, l, i]) => `<button type="button" data-tab="${k}">${ic(i)} ${l}</button>`).join('')}</div>
      <div class="ws-pane st-rail" id="wsAdd"></div><div class="ws-pane" id="wsSections"></div><div class="ws-pane film" id="stFilm"></div>
    </aside>
    <div class="ws-main" id="stBody"></div></div>`;
  $('wsSide').querySelectorAll('[data-tab]').forEach(b => b.onclick = () => wsTab(b.dataset.tab));
  $('wsScrim').onclick = () => wsPanel(false);
  document.body.classList.add('in-studio');
  histNote();
  renderEditorWs();
  renderFilm();
  if (typeof wearStyle === 'function') wearStyle(B.project.style);
}
// Studio not on screen (another view, or the landing page in front of it): take its pages out, or they keep running
// in the background (the stage and a dozen style thumbnails, each a whole page). Your work is saved; it's all drawn again on return.
function parkStudio() {
  const box = $('studioView'); if (!box || !box.firstChild) return;
  if (CARRY.id) carryCancel();
  box.replaceChildren(); S.live = null; S.stageKey = null; S.html = null;
}
const goWs = ws => { if (ws === 'component') return setView('library'); if (state.view !== 'studio') setView('studio'); else renderStudio(); };

// the stage's toolbar, shared by every mode
function stToolbar() {
  const btn = (id, icon, title, cls = '') => `<button class="ws-btn ${cls}" id="${id}" type="button" title="${title}" aria-label="${title}">${ic(icon)}</button>`;
  const dev = [['desktop', 'laptop', 'Desktop'], ['tablet', 'tablet', 'Tablet'], ['mobile', 'smartphone', 'Phone']];
  return `<div class="bx-panel st-tool" title="${esc(B.project.name)}">
      ${btn('wsMenu', 'menu', 'Add, sections and styles', 'ws-menu')}
      <div class="ws-pages"></div>
      <div class="ws-tools">
        ${btn('stUndo', 'rotate-ccw', 'Undo (Ctrl+Z)')}${btn('stRedo', 'rotate-cw', 'Redo (Ctrl+Shift+Z)')}
        <div class="seg" id="stDev" role="group" aria-label="Screen size">${dev.map(([k, i, l]) => `<button type="button" data-d="${k}" class="${S.device === k ? 'on' : ''}" aria-pressed="${S.device === k}" title="${l}" aria-label="${l}">${ic(i)}</button>`).join('')}</div>
        ${btn('stGear', 'settings', 'Page settings: colours, hero, images')}${btn('stOpen', 'square-arrow-up-right', 'Open full page')}
        <button class="st-save quiet" id="stSave" type="button">${ic('check')} Saved</button>
        <button class="primary ws-dl" id="stDl" type="button" title="Download your site" aria-label="Download your site">${ic('arrow-down-to-line')} <span>Download</span></button>
      </div></div>`;
}
function wireStToolbar() {
  const p = B.project;
  $('wsMenu').onclick = () => wsPanel(!document.body.classList.contains('ws-open'));
  $('stUndo').onclick = () => histGo(-1); $('stRedo').onclick = () => histGo(1); paintHist();
  $('stDev').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; S.device = b.dataset.d;
    $('stDev').querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    const fr = $('stFrame'); if (fr) fr.className = 'bx-frame ' + S.device;
  };
  $('stGear').onclick = () => openGear();
  paintSave(false); $('stSave').onclick = () => { if (SAVE.state === 'ok') toast('Your page is saved in this browser'); else if (SAVE.state === 'full' && !SAVE.failed.has('page')) setView('library'); else $('stDl').click(); };
  $('stOpen').onclick = () => {
    state.current = { ...p.style, name: p.name, label: 'Your built page', id: 'built-' + p.id, _built: true };
    $('mName').textContent = p.name; $('mInfo').textContent = 'Your page · buttons work like on the real site';
    $('modal').hidden = false; document.body.style.overflow = 'hidden';
    setModalDoc(composeDoc({ preview: true }), { live: true });
  };
  $('stDl').onclick = () => exportSite(p);
}


// the finished site as a file, for the project that's open
async function exportSite(p) {
  // components that run code fetch their packages when the page opens: fix today's versions so it keeps working the same
  const used = usedOnAllPages(p).filter(c => c.kind === 'tsx');   // every page's components
  let note = '';
  if (used.length) {
    toast('Fixing package versions…', 2000);
    const { pins, missed } = await pinPackages(used.map(c => c.code));
    EXPORT_PINS = pins;
    note = ` · its components load React and their packages from the internet when the page opens${missed.length ? ` (couldn’t fix the version of ${missed.join(', ')} — check you’re online)` : ', versions fixed'}`;
  }
  let what; try { what = downloadSite(p); } finally { EXPORT_PINS = null; }   // one page: one .html; several: a .zip (pages.js)
  toast('Downloaded — ' + what + ', with your changes' + note, note ? 7000 : 3000);
}

// the filmstrip: every generated style, live on your page; click one to put it on
function renderFilm() {
  const box = $('stFilm'); if (!box || !B.project) return;
  const p = B.project;
  if (!state.styles.length) state.styles = batch(12, state.mood, true);
  const list = [], seen = new Set();
  [p.style, ...state.styles].forEach(st => { if (st && !seen.has(st.id)) { seen.add(st.id); list.push(st); } });
  const moods = [['all', 'All'], ...(state.tgt && state.tgt.tokens ? [['target', 'Like ' + state.tgt.name]] : []), ...ARCH_IDS.map(id => [id, ARCH[id].label + (ARCH[id].pro ? ' · Pro' : '')])];
  box.innerHTML = `<div class="film-h"><b>Styles</b>
      <div class="chips film-moods">${moods.map(([k, l]) => `<button data-mood="${k}" class="${state.mood === k && !state.varOf ? 'on' : ''}">${k === 'target' ? ic('sparkles') + ' ' : ''}${esc(l)}</button>`).join('')}</div>
      <span class="sp"></span>
      ${state.tgt && state.tgt.tokens ? `<button class="ghost" id="filmMotion" title="What the design animates, and how it's built">${ic('sparkles')} How it moves</button>` : ''}
      <button class="ghost" id="filmImport" title="Use a template, or any site, from its link">${ic('import')} Import a template</button>
      <button class="ghost" id="filmLike" title="Variations of the style on your page">More like this</button>
      <button class="ghost" id="filmShuffle" title="A fresh batch">⟳ Shuffle</button>
      <button class="ghost" id="filmSave">${saveLabel(isSaved(p.style), true)}</button></div>
    ${motionPicker(p)}
    ${state.varOf ? `<p class="found" style="margin:0 0 8px">More like “${esc(state.varOf.name)}”</p>` : ''}
    <div class="film-strip" id="filmStrip"></div>`;
  wireMotion(p);
  const strip = $('filmStrip');
  list.forEach(st => {
    const el = document.createElement('div');
    el.className = 'film-item' + (st.id === p.style.id ? ' on' : '') + (st.live ? ' live' : ''); el.dataset.id = st.id; el.tabIndex = 0;
    el.innerHTML = `<div class="film-th"><button class="film-zoom" title="Full preview" aria-label="Full preview">${ic('square-arrow-up-right')}</button></div><b>${st.pro ? PRO_TAG : ''}${esc(st.name)}</b><small>${st.live ? ic('sparkles') + ' animated · preview only' : st.pro ? 'Expert look · story at level 3' : esc(st.label)}</small>`;
    const f = document.createElement('iframe'); f.setAttribute('sandbox', sandboxFor(st)); f.setAttribute('tabindex', '-1'); f.setAttribute('loading', 'lazy'); f.title = st.name;
    f.srcdoc = renderSite(viewModel(), st, { preview: true, thumb: true, base: state.base });
    const th = el.querySelector('.film-th'), fit = () => { if (th.clientWidth) f.style.transform = `scale(${th.clientWidth / 1280})`; };
    th.prepend(f); fit(); new ResizeObserver(fit).observe(th);
    const use = () => {
      if (st.live) { openModal(st); return; }
      // a live effect belongs to the page, not the look: it stays on when you try another style
      p.style = p.style && p.style.fx && !st.fx && !st.live ? { ...st, fx: p.style.fx } : st; saveProject(); restStyle(null);   // chosen, even if it's the one night mode set aside
      strip.querySelectorAll('.film-item').forEach(x => x.classList.toggle('on', x.dataset.id === st.id));
      $('filmSave').innerHTML = saveLabel(isSaved(st), true);
      if (typeof wearStyle === 'function') wearStyle(st);
      renderStudioPreview();
      const t = document.querySelector('.st-tool h3'); if (t) t.firstChild.textContent = p.name + ' ';
      if (st.pro && motionFor(p) < 3) proOffer(st);
    };
    el.onclick = e => { if (e.target.closest('.film-zoom')) { openModal(st); return; } use(); };
    el.onkeydown = e => { if (e.target !== el) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); use(); } };   // the zoom button inside keeps its own Enter
    strip.appendChild(el);
  });
  box.querySelectorAll('[data-mood]').forEach(b => b.onclick = () => { state.mood = b.dataset.mood; state.varOf = null; state.styles = batch(12, state.mood, true); renderFilm(); });
  $('filmImport').onclick = templateDialog;
  $('filmLike').onclick = () => showVariations(p.style);
  if ($('filmMotion')) $('filmMotion').onclick = () => showMotion();
  $('filmShuffle').onclick = () => { state.varOf = null; state.styles = batch(12, state.mood, true); renderFilm(); };
  $('filmSave').onclick = () => { toggleSave(p.style); $('filmSave').innerHTML = saveLabel(isSaved(p.style), true); };
}

/* ---- How much your page moves: a slider with four notches (engine.js MOTION_LEVELS). 1 and 2 are free; 3 and 4 are
   Pro and locked until there's a way to pay (app.js proOpen). The APG slider is the native range input. ---- */
function motionPicker(p) {
  const now = motionFor(p), say = n => `${n} · ${MOTION_LEVELS[n].name}${MOTION_LEVELS[n].pro && !proOpen() ? ' (Pro, locked)' : ''}`;
  return `<div class="mo" role="group" aria-labelledby="moL">
    <div class="mo-top"><label id="moL" for="moR">Motion</label><small id="moSay">${esc(MOTION_LEVELS[now].say)}</small></div>
    <input type="range" id="moR" min="1" max="4" step="1" value="${now}" list="moTicks" aria-valuetext="${esc(say(now))}" aria-describedby="moSay">
    <datalist id="moTicks">${[1, 2, 3, 4].map(n => `<option value="${n}"></option>`).join('')}</datalist>
    <div class="mo-n" aria-hidden="true">${[1, 2, 3, 4].map(n => `<button type="button" tabindex="-1" data-l="${n}" class="${n === now ? 'on' : ''}${MOTION_LEVELS[n].pro && !proOpen() ? ' locked' : ''}">${MOTION_LEVELS[n].name}</button>`).join('')}<span class="mo-pro">${proOpen() ? '' : ic('lock') + ' '}Pro</span></div>
  </div>`;
}
function wireMotion(p) {
  const r = $('moR'); if (!r) return;
  const set = n => {
    n = motionLevel(n);
    if (MOTION_LEVELS[n].pro && !proOpen()) { r.value = motionFor(p); proOffer(null, n); return; }   // locked: it stays where it was
    if (n === motionFor(p)) return;
    p.motion = n; saveProject(); S.live = null; renderFilm(); renderStudioPreview();   // a fresh stage: the motion is in its <html> and scripts
    $('moR') && $('moR').focus();
    if (MOTION_LEVELS[n].pro) proOffer(null, n);
  };
  r.onchange = () => set(r.value);
  r.oninput = () => { const n = +r.value; if (MOTION_LEVELS[n].pro && !proOpen()) { r.value = motionFor(p); proOffer(null, n); } };
  document.querySelectorAll('.mo-n [data-l]').forEach(b => b.onclick = () => set(+b.dataset.l));
}

/* ---- "Restyle my whole site to match what I add" ----
   One saved choice, shown wherever components get added. When it's on, a component you put on your page also hands
   its look to your whole site: its colours, fonts and button shape become your page's template (the exact match).
   Undo puts your template back. */
const ADOPT = { on: store.get('reskin.adoptStyle', false) };
const adoptBox = id => `<label class="adopt-box" title="When you put a component on your page, your whole site takes its colours, fonts and button shape"><input type="checkbox" id="${id}" ${ADOPT.on ? 'checked' : ''}><span>Restyle my whole site to match what I add</span></label>`;
function wireAdopt(id) {
  const b = $(id); if (!b) return;
  b.onchange = () => {
    ADOPT.on = b.checked; store.set('reskin.adoptStyle', ADOPT.on);
    document.querySelectorAll('.adopt-box input').forEach(x => { x.checked = ADOPT.on; });
    toast(ADOPT.on ? 'Components you add will restyle your whole site' : 'Components you add keep your site’s style', 3000);
  };
}
async function adoptCompStyle(c, from = {}) {
  const p = B.project; if (!p || !c) return;
  toast(`Reading “${c.name}”’s style…`, 2500);
  const why = await wearDesign({ name: c.name, text: c.code, kind: c.kind, assets: new Map(), tokens: null }, from);
  if (why) { if (from.msg) toastUndo(from.msg, from.snap, from.more); toast(`Couldn’t read “${c.name}”’s style — your site keeps its own`, 4500); }
}
// Your whole page in a design's closest match, with Undo → '' or what went wrong.
// from: msg, snap, more (what else Undo takes back) · keep: also save the style · stop: true if it's not wanted any more
async function wearDesign(t, from = {}) {
  const p = B.project;
  try { await loadTarget(t); } catch (e) { t.error = e.message; }
  if (from.stop && from.stop()) return '';
  if (!t.tokens) return t.error || 'Its design couldn’t be read.';
  try { await measureSource(); } catch (e) {}
  if (from.stop && from.stop()) return '';
  if (B.project !== p) return 'You opened another project meanwhile, so nothing was changed.';
  const was = { style: p.style, tgt: state.tgt, styles: state.styles, mood: state.mood, varOf: state.varOf };
  setTarget(t);
  state.mood = 'target'; state.styles = batch(12, 'target', true); state.varOf = null;
  const st = state.styles.find(s => s.exact && !s.live) || state.styles.find(s => !s.live);
  if (!st) return 'Its design couldn’t be read.';
  const keep = saved => { state.saved = saved; store.set('reskin.saved', saved); updateSavedCount(); };
  if (from.keep) { st.name = t.name.slice(0, 60); keep([st, ...state.saved]); }
  p.style = st; saveProject();
  if (state.view === 'studio') renderStudio(); else if (typeof wearStyle === 'function') wearStyle(null);
  toastUndo(`${from.msg ? from.msg + ' — and your' : 'Your'} whole site now wears “${t.name}”’s style${from.keep ? '. It’s saved in your Library' : ''}`, () => {
    if (from.keep) keep(state.saved.filter(x => x.id !== st.id));
    p.style = was.style; Object.assign(state, { tgt: was.tgt, styles: was.styles, mood: was.mood, varOf: was.varOf });
    if (from.snap) restorePage(from.snap); else saveProject();
    if (state.view === 'studio') renderStudio();
  }, from.more);
  return '';
}
function templateDialog() {
  const d = document.createElement('dialog'), q = s => d.querySelector(s); d.className = 'signin lb-dlg'; d.setAttribute('aria-labelledby', 'tiTitle');
  d.innerHTML = `<form method="dialog"><h2 id="tiTitle">Import a template</h2><p class="si-sub">Paste the link of a template, or of any site you like. Your page takes its colours, fonts, shapes and closest layout. Your words and pictures stay.</p>
    <label class="ss-field">Link<input id="tiIn" placeholder="example.com" autocomplete="off" spellcheck="false" inputmode="url"></label>
    <p class="si-err" id="tiErr" role="alert" hidden></p>
    <input type="file" id="tiFile" multiple hidden>
    <div class="si-row"><button type="button" class="ghost" id="tiUp" title="A saved page (choose the files in its _files folder too), or a React component">Upload a file</button><button type="button" class="ghost" id="tiNo">Cancel</button><button type="submit" class="primary" id="tiGo">Import</button></div></form>`;
  const say = m => { q('#tiErr').textContent = m; q('#tiErr').hidden = !m; };
  let on = false;
  const use = async t => {
    if (on) return; on = true; say(''); q('#tiGo').disabled = q('#tiUp').disabled = true; q('#tiGo').textContent = 'Reading it…';
    const why = await wearDesign(t, { keep: true, stop: () => !d.open });
    on = false; q('#tiGo').disabled = q('#tiUp').disabled = false; q('#tiGo').textContent = 'Import';
    if (why) say(why); else d.close();
  };
  q('form').onsubmit = e => { e.preventDefault(); const v = q('#tiIn').value.trim(); if (onlyLink(v)) use(newDesign(v)); else say('Paste a link, like example.com.'); };
  q('#tiUp').onclick = () => q('#tiFile').click();
  q('#tiFile').onchange = async e => {
    const fs = [...e.target.files]; e.target.value = ''; const { main, assets } = splitFiles(await pageFiles(fs));
    if (main) use(newDesign(await main.text(), main.name, assets)); else say('Choose an .html, .htm, .tsx or .jsx file.');
  };
  q('#tiNo').onclick = () => d.close();
  d.addEventListener('close', () => d.remove(), { once: true });
  document.body.appendChild(d); d.showModal(); q('#tiIn').focus();
}

function applyStyleDialog(c) {
  if (!state.model) return toast('Paste your site on the Explore tab first');
  ensureProject();   // the Library can be open before Studio has been
  const d = document.createElement('div'); d.className = 'st-dlg'; d.__back = document.activeElement;
  d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', `Apply ${c.name}’s style`);
  d.innerHTML = `<div class="st-dlg-box"><h3>Apply “${esc(c.name)}”’s style to…</h3>
    ${c.id && compById(c.id) ? `<button class="st-opt" data-a="btns"><b>Just my buttons</b><span>Every button on your site gets this component’s colour, shape and lettering.</span></button>
    <button class="st-opt" data-a="site"><b>My whole site</b><span>New templates built from this component’s colours, fonts and effects. You pick one in Site.</span></button>` : '<p class="st-muted">That component has been deleted.</p>'}
    ${B.project.btnCss ? '<button class="st-opt" data-a="undo"><b>Put my buttons back</b><span>Remove the button style you applied earlier.</span></button>' : ''}
    <div class="bx-row" style="justify-content:flex-end;margin-top:6px"><button class="ghost" data-a="x">Cancel</button></div></div>`;
  document.body.appendChild(d); (d.querySelector('.st-opt') || d.querySelector('button')).focus();
  d.onclick = async e => {
    const a = (e.target.closest('[data-a]') || {}).dataset?.a;
    if (e.target === d || a === 'x') return d.remove();
    if (!a) return;
    d.remove();
    if (a === 'undo') { B.project.btnCss = ''; B.project.btnFrom = null; saveProject(); toast('Your buttons are back to the template’s style'); return renderStudio(); }
    if (a === 'btns') {
      toast('Reading the component…');
      const tk = await ensureCompTokens(c);
      if (!tk.btn) { toast('Couldn’t find a button in that component to copy', 4000); return; }
      B.project.btnCss = btnCssFrom(tk.btn); B.project.btnFrom = c.id; saveProject();
      toast(`All your buttons now look like “${c.name}”`);
      return goWs('editor');
    }
    if (a === 'site') {
      setTarget({ name: c.name, text: c.code, kind: c.kind, assets: new Map(), tokens: null });
      try {
        busy('Sampling the design…'); await loadTarget();
        if (!state.tgt.tokens) { toast(state.tgt.error || 'Couldn’t read that component', 5000); return; }
        busy('Reading your brand…'); await measureSource();
        state.mood = 'target'; renderChips(); state.styles = batch(12, 'target', true); state.varOf = null;
      } finally { busy(null); }
      toast(`New templates in the style of “${c.name}”`);
      goWs('site');
    }
  };
}

/* ---- 3. Editor ---- */
function renderEditorWs() {
  if (!$('wsAdd')) return;   // Studio is parked (an Undo from a toast, after leaving it)
  if (S.swapFor || S.addAt || S.flash) S.tab = 'add';
  const addBlock = S.addAt && blockById(S.addAt.scope); if (!addBlock) S.addAt = null;
  // the list of components is only rebuilt when they change (each one is a running preview)
  const railKey = JSON.stringify(comps.list, (k, v) => k[0] === '_' || k === 'tokens' ? undefined : v), freshRail = $('wsAdd')._key !== railKey;
  if (freshRail) $('wsAdd').innerHTML = `
        <form class="st-add" id="stAdd">
          <input id="stAddIn" placeholder="Paste a component’s or library’s link, code or an install command — uiverse, 21st.dev, React Bits, MUI…" autocomplete="off">
          <div class="bx-row"><button class="primary" id="stAddGo" type="submit">Add</button><button class="ghost" type="button" id="stAddFile">Upload a file</button></div>
          <p class="st-muted">Or drop a file — or drag a component’s link from another tab — straight onto your page.</p>
          ${adoptBox('stAdopt')}
        </form>
        <div id="stAsk"></div><div id="stRecent"></div><div id="stLibs"></div>
        <div class="st-chips" id="stRail">${comps.list.length ? '' : '<div class="bx-empty">No components yet. Paste a link above to add your first.</div>'}</div>`;
  $('wsAdd')._key = railKey;
  $('stAsk').innerHTML = `${S.swapFor ? `<div class="st-banner st-swapbar"><span>${ic('arrow-left-right')} Pick the component to swap in</span><button class="ghost" id="stSwapX" type="button">Cancel</button></div>`
          : S.addAt ? `<div class="st-banner st-swapbar"><span>${ic('plus')} Pick a component to add below “${esc(addBlock.label)}”</span><button class="ghost" id="stSwapX" type="button">Cancel</button></div>`
          : '<p class="ws-tip">Drag one onto your page, or click it and then click where it goes.</p>'}`;
  const look = (k, icon, label, title) => `<button type="button" data-look="${k}" title="${title}" aria-label="${title}" aria-pressed="${S.look === k}">${ic(icon)} <span>${label}</span></button>`;
  if ($('stFrame')) {   // the stage stays as it is; only its toolbar is redrawn
    document.querySelector('#stBody .st-tool').outerHTML = stToolbar();
    $('wsDock').querySelectorAll('[data-look]').forEach(b => b.setAttribute('aria-pressed', b.dataset.look === S.look));
  } else $('stBody').innerHTML = `
      <div class="st-prev">${stToolbar()}
        <div class="bx-panel st-stage"><div class="bx-frame ${S.device}" id="stFrame"></div><div class="st-drop-hint" id="stDropHint">Drop it on your page</div>
          <div class="ws-dock" id="wsDock" role="toolbar" aria-label="Page">${look('edit', 'pencil', 'Edit', 'Edit your page')}${look('try', 'pointer', 'Browse', 'Browse it: links and buttons work')}<i></i><button type="button" id="wsAddSec" title="Add a section below the one you’re on" aria-label="Add a section">${ic('plus')} <span>Section</span></button><i></i>${look('code', 'code', 'Code', 'See your page’s code')}<button type="button" id="wsCheck" title="Find and fix things that overflow, overlap, aren’t lined up or are hard to read" aria-label="Check my page">${ic('square-check')} <span>Check</span></button></div>
        </div>
      </div>`;
  $('wsDock').querySelectorAll('[data-look]').forEach(b => b.onclick = () => setLook(b.dataset.look));
  $('wsCheck').onclick = () => fixCheck();
  $('wsAddSec').onclick = () => secDo(S.sec || (shownBlocks().pop() || {}).id, 'add');
  wsTab(S.tab, true);
  renderSections();
  const rail = $('stRail');
  const chip = c => {
    const el = document.createElement('div');
    el.className = 'st-chip' + (S.flash === c.id ? ' flash' : '') + (S.swapFor || S.addAt ? ' pickable' : '') + (CARRY.id === c.id ? ' armed' : ''); el.dataset.c = c.id;
    el.title = S.swapFor ? 'Swap this one in' : S.addAt ? 'Add this one' : 'Drag it onto your page — or click it, then click where it should go';
    el.innerHTML = `<div class="th"></div><span>${esc(c.name)}</span><small>${esc(c.source)}</small>`;
    const th = el.querySelector('.th');
    if (c.icon) th.innerHTML = `<img alt="" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.svg)}" style="width:44px;height:44px;margin:auto;display:block;position:relative;top:50%;transform:translateY(-50%)">`;
    else { const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('tabindex', '-1'); f.setAttribute('loading', 'lazy'); f.srcdoc = compThumbDoc(c); th.appendChild(f); const fit = () => { if (th.clientWidth) f.style.transform = `scale(${th.clientWidth / 600})`; }; fit(); new ResizeObserver(fit).observe(th); }
    // drag it onto the page, or click it and then click where it should go (the same carry as the Library's cards)
    const pick = e => {
      if (S.swapFor) { const w = S.swapFor; S.swapFor = null; return placeComp(c.id, w.editId ? { kind: 'swap', editId: w.editId } : { kind: 'swapblock', scope: w.blockId }); }
      if (S.addAt) return placeComp(c.id, { kind: 'gap', ...S.addAt });
      if (CARRY.id === c.id) return carryCancel();   // clicking it again puts it back
      startCarry(c, e.clientX, e.clientY, { sticky: true });
    };
    makeCarryable(el, c, pick);
    // the keyboard does what a click does: the same pick, from the middle of the chip
    el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', `${c.name}: ${S.swapFor ? 'swap this one in' : S.addAt ? 'add it here' : 'pick it, then choose where it goes'}`);
    el.addEventListener('keydown', e => { if (e.target !== el || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); const r = el.getBoundingClientRect(); pick({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); });
    return el;
  };
  if (freshRail) comps.list.forEach(c => rail.appendChild(chip(c)));
  const used = store.get('reskin.recent', []).map(compById).filter(Boolean).slice(0, 4), recent = $('stRecent'), usedKey = used.map(c => c.id + (c.updated || '')).join();
  if (recent._key !== usedKey) {
    recent._key = usedKey; recent.innerHTML = used.length ? '<h4 class="lb-nav">Recently used</h4><div class="st-chips"></div>' : '';
    used.forEach(c => recent.lastElementChild.appendChild(chip(c)));
  }
  $('wsAdd').querySelectorAll('#stRail .st-chip,#stRecent .st-chip').forEach(el => {
    el.classList.toggle('pickable', !!(S.swapFor || S.addAt)); el.classList.toggle('flash', S.flash === el.dataset.c); el.classList.toggle('armed', CARRY.id === el.dataset.c);
    el.title = S.swapFor ? 'Swap this one in' : S.addAt ? 'Add this one' : 'Drag it onto your page — or click it, then click where it should go';
  });
  if (S.flash) LIBS.studio = '';   // the one that's just been added is in yours
  paintStudioLibs();
  S.flash = null;
  if ($('stSwapX')) $('stSwapX').onclick = () => { S.swapFor = S.addAt = null; renderEditorWs(); };
  const addPasted = async v => {
    const at = S.addAt, id = await importDropped([], v);
    if (id && at && S.addAt === at) { $('stAddIn').value = ''; placeComp(id, { kind: 'gap', ...at }); return; }
    if (id) { $('stAddIn').value = ''; S.flash = id; renderEditorWs(); toast(`Added “${compById(id).name}” — drag it onto your page`, 3500); }
  };
  $('stAdd').onsubmit = async e => { e.preventDefault(); const v = $('stAddIn').value.trim(); if (v) addPasted(v); };
  wireAdopt('stAdopt');
  // a one-line field would squash pasted code (one file or "Copy all files") into a single line: take it whole, add it now
  $('stAddIn').onpaste = e => {
    const t = (e.clipboardData && e.clipboardData.getData('text')) || '';
    if (!/\n/.test(t.trim())) return;
    e.preventDefault(); toast('Adding the pasted code…', 2000); addPasted(t);
  };
  $('stAddFile').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.html,.htm,.tsx,.jsx,.ts,.js,.css,image/*'; i.onchange = async () => { const id = await importDropped([...i.files], ''); if (id) { S.flash = id; renderEditorWs(); toast('Added — drag it onto your page'); } }; i.click(); };
  wireStToolbar();
  renderStudioPreview();
}

/* ---- placing: what you drop lands where the page showed it would, with sensible defaults; Undo is one click ---- */
// _page: the page it was taken on (a project can have several, pages.js) — Undo goes back there first
const snapshotPage = () => JSON.stringify({ edits: B.project.edits || [], blocks: B.project.blocks, btnCss: B.project.btnCss || '', btnFrom: B.project.btnFrom || null, _page: B.project.pageId || 'home' });
function restorePage(snap) { const o = JSON.parse(snap), pg = o._page; delete o._page; if (pg && typeof loadPage === 'function' && pg !== (B.project.pageId || 'home')) loadPage(B.project, pg); Object.assign(B.project, o); saveProject(); renderEditorWs(); }
// a message with Undo (and sometimes a quick follow-up like "Centre it"); opts.ms for how long it stays
function toastUndo(msg, snap, more, opts) {
  more = (more || []).filter(x => x && x.run);
  return pushToast({ text: msg, more, ms: (opts && opts.ms) || (more.length ? 10000 : 8000), loud: !!(opts && opts.loud),
    undo: () => { typeof snap === 'function' ? snap() : restorePage(snap); toast('Undone'); } });
}
// Remove a component from the Library. If it's on your page it comes off the page too (a component it replaced gives
// your own section back). No "are you sure?": it happens at once, the message says exactly what went, Undo puts both back.
function removeComp(id) {
  const at = comps.list.findIndex(x => x.id === id); if (at < 0) return;
  const c = comps.list[at], p = typeof B !== 'undefined' && B.project;
  const usesIt = e => e.compId === id || (e.action && e.action.compId === id);
  // take it off the page that's loaded in p.edits / p.blocks; returns how many places it was
  const strip = () => {
    const blocks = (p.blocks || []).filter(b => b.kind === 'comp' && b.compId === id), k = (p.edits || []).filter(usesIt).length + blocks.length;
    if (!k) return 0;
    p.edits = (p.edits || []).filter(e => !usesIt(e));
    let orphan; while ((orphan = p.edits.find(e => e.besideOf && !p.edits.some(x => x.id === e.besideOf)))) p.edits = withoutEdit(p.edits, orphan.id);   // what sat beside it goes too
    blocks.forEach(b => { const i = p.blocks.indexOf(b); if (i >= 0) p.blocks.splice(i, 1, ...(b.replaces ? siteBlocks((typeof pageModel === 'function' ? pageModel() : state.model)).filter(x => x.ref === b.replaces) : [])); });
    return k;
  };
  // several pages: every page loses it (each visited with loadPage, the one place pages change hands); Undo restores them all
  const many = p && typeof loadPage === 'function' && p.pages && p.pages.length > 1;
  const pageSnap = !p ? null : many ? pagesSnap(p) : snapshotPage();
  comps.list.splice(at, 1);
  let n = p ? strip() : 0, onPages = n ? 1 : 0;
  if (many) { const back = curPageId(p); try { for (const pg of pagesOf(p)) if (pg.id !== back) { loadPage(p, pg.id); const k = strip(); n += k; if (k) onPages++; } } finally { loadPage(p, back); } }
  if (p && n) saveProject();
  comps.save();
  if (INS.compId === id) insStop();
  const redraw = () => { const y = scrollY; if (LIB.detail && !compById(LIB.detail)) LIB.detail = null; if (state.view === 'library') renderLibrary(); else renderComps(); if (n && typeof renderEditorWs === 'function') try { renderEditorWs(); } catch (e) {} scrollTo({ top: y, behavior: 'instant' }); };
  const dels = () => [...$('comps').querySelectorAll('.ctile:not([hidden]) [data-del]')], was = dels().indexOf(document.activeElement);
  redraw();
  if (was >= 0) { const left = dels(), next = left[Math.min(was, left.length - 1)]; if (next) next.focus({ preventScroll: true }); }
  toastUndo(`Removed “${c.name}” from your Library${n ? ` and your ${onPages > 1 ? `pages (${n} places on ${onPages} pages)` : `page${n > 1 ? ` (${n} places)` : ''}`}` : ''}`, () => {
    comps.list.splice(Math.min(at, comps.list.length), 0, c); comps.save();
    if (pageSnap) (many ? pagesRestore : restorePage)(pageSnap);
    redraw();
  }, null, { ms: n ? 12000 : 8000, loud: true });
}
/* ---- move and resize what's on your page ----
   Moving changes where the component sits, never what it is: same edit (so its settings, words, links and anything
   beside it come along), new place. Dropped on another component, the two trade places. One Undo. */
const PLACE_KEYS = ['target', 'mode', 'layout', 'besideOf', 'side', 'targetLabel', 'targetHref', 'text', 'action'];
function orderEdits(list) {   // something beside another comes after it, so the page can draw them in order
  const out = [], seen = new Set(); let rest = list.slice(), guard = 0;
  while (rest.length && guard++ < 60) {
    const next = [];
    rest.forEach(e => { if (!e.besideOf || seen.has(e.besideOf) || !list.some(x => x.id === e.besideOf)) { out.push(e); seen.add(e.id); } else next.push(e); });
    if (next.length === rest.length) { out.push(...next); break; }
    rest = next;
  }
  return out;
}
// Next to a component already on the page, as one of its neighbours (not tied to it, like "beside": removing one keeps
// the other). It gets the same target, and its place in the list says which comes first. Those in a row of their own
// are drawn in list order; those put after a button or a card go right after it, so the last in the list is nearest.
function nextTo(list, anchorId, pos, own) {
  let a = list.find(e => e.id === anchorId);
  for (let n = 0; a && a.besideOf && n < 20; n++) a = list.find(e => e.id === a.besideOf);
  if (!a) return null;
  if (!own && a.mode === 'replace') return { a, mode: pos, at: list.length };
  const mode = a.mode === 'before' ? 'before' : 'after', back = !own && mode === 'after';
  return { a, mode, at: list.indexOf(a) + ((pos === 'after') !== back ? 1 : 0) };
}
const posMode = it => it.pos === 'before' ? 'before' : 'after';
const gapLabel = it => (it.pos === 'before' ? 'above ' : '') + blockLabel(it.scope);
function moveEdit(id, it) {
  const e = editById(id); if (!e || !it) return;
  const snap = snapshotPage(), name = (compById(e.compId) || {}).name || 'it';
  const sitsBeside = (eid, other) => { for (let x = editById(eid), n = 0; x && n < 20; x = x.besideOf && editById(x.besideOf), n++) if (x.id === other) return true; return false; };
  let msg;
  if (it.kind === 'swap') {
    const o = editById(it.editId); if (!o || o.id === e.id) return;
    PLACE_KEYS.forEach(k => { const t = e[k]; e[k] = o[k]; o[k] = t; });
    if (e.besideOf === e.id) e.besideOf = o.id; if (o.besideOf === o.id) o.besideOf = e.id;   // they were side by side
    msg = `“${name}” and “${(compById(o.compId) || {}).name || 'it'}” traded places`;
  } else {
    if (it.kind === 'beside' && sitsBeside(it.editId, e.id)) { toast('It can’t go beside something that sits beside it'); return; }
    const rest = projectEdits().filter(x => x !== e), near = it.kind === 'next' && nextTo(projectEdits(), it.editId, it.pos, it.own);
    if (near && near.a === e) { toast('It can’t go next to something that sits beside it'); return; }
    let at = rest.length;   // newly placed things go last among their neighbours, like a fresh drop
    const size = e.layout && !e.layout.bar ? { size: e.layout.size || 'auto', cols: e.layout.cols, rows: e.layout.rows } : { size: 'auto' };
    const keepAction = e.action && e.action.type !== 'keep' ? e.action : null;
    delete e.besideOf; delete e.side; e.text = null; e.action = keepAction; delete e.targetHref;
    if (it.kind === 'replace') {
      const href = it.info && it.info.href && it.info.href.replace(/^about:srcdoc/, '');
      Object.assign(e, { target: it.addr, mode: 'replace', targetLabel: (it.info && it.info.label) || '', targetHref: href || '', text: (it.info && it.info.label) || null });
      if (!keepAction && href && href !== '#') e.action = { type: 'keep', href };
      msg = `Moved “${name}” into “${((it.info && it.info.label) || 'the button').slice(0, 30)}”’s place`;
    } else if (near) {
      at = nextTo(rest, it.editId, it.pos, it.own).at;
      Object.assign(e, { target: near.a.target, mode: near.mode, targetLabel: near.a.targetLabel || '', layout: { flow: true, ...size, ...(near.a.layout && near.a.layout.row ? { row: true } : {}) } });
      msg = `Moved “${name}” next to “${(compById(near.a.compId) || {}).name || 'it'}”`;
    } else if (it.kind === 'here') { Object.assign(e, { target: it.addr, mode: posMode(it), targetLabel: (it.info && it.info.label) || '', layout: { flow: true, ...size } }); msg = `Moved “${name}”`; }
    else if (it.kind === 'gap') { Object.assign(e, { target: { scope: it.scope, kind: 'section', idx: 0 }, mode: posMode(it), targetLabel: gapLabel(it), layout: { flow: true, ...size, row: true } }); msg = `Moved “${name}” to its own section`; }
    else if (it.kind === 'beside') {
      const a = editById(it.editId); if (!a) return;
      Object.assign(e, { target: a.target, mode: 'beside', besideOf: a.id, side: it.side === 'left' ? 'left' : 'right', targetLabel: `beside “${(compById(a.compId) || {}).name || 'it'}”`, layout: { bar: !!(a.layout && a.layout.bar) } });
      msg = `Moved “${name}” beside “${(compById(a.compId) || {}).name || 'it'}”`;
    } else if (it.kind === 'nav') { Object.assign(e, { target: { scope: 'nav', kind: 'section', idx: 0 }, mode: 'replace', targetLabel: 'your navigation', layout: { bar: true } }); msg = `“${name}” is your navigation now`; }
    else { toast('It can’t go there — try next to something, between two sections, or on a button'); return; }
    rest.splice(at, 0, e); B.project.edits = rest;
  }
  B.project.edits = orderEdits(projectEdits());
  saveProject(); renderEditorWs(); toastUndo(msg, snap);
}
// any part of your own page, moved: a section changes its place in the list, anything else is saved as a move
function movePart(m) {
  const it = m.drop, snap = snapshotPage(), all = B.project.blocks, edits = projectEdits();
  let name = (m.info && m.info.label || '').slice(0, 30);
  if (m.addr.kind === 'section') {
    const b = blockById(m.addr.scope), to = blockById(it.scope); if (!b || !to || b === to) return;
    const rest = all.filter(x => x !== b);
    rest.splice(rest.indexOf(to) + (it.pos === 'after' ? 1 : 0), 0, b);
    if (rest.every((x, i) => x === all[i])) return;
    B.project.blocks = rest; name = b.label; S.sec = b.id;
  } else {
    if (!it.addr || sameAddr(m.addr, it.addr)) return;
    // moved twice in a row: only the last one counts. Earlier ones stay, since other moves may have been made next to it.
    const moves = edits.filter(e => e.mode === 'move'), last = moves[moves.length - 1];
    if (last && sameAddr(last.target, m.addr)) edits.splice(edits.indexOf(last), 1);
    edits.push({ id: newEditId(), target: m.addr, targetLabel: name, mode: 'move', to: it.addr, pos: posMode(it) });
  }
  saveProject(); renderStudioPreview(); toastUndo(name ? `Moved “${name}”` : 'Moved it', snap);
}
function resizeEdit(r) {
  const e = editById(r.editId); if (!e) return;
  const snap = snapshotPage(), L = e.layout || (e.layout = { flow: true, size: 'auto' });
  let msg = 'Resized';
  if (r.reset) { if (L.size === 'custom') L.size = 'auto'; delete L.cols; delete L.rows; delete L.h; delete e.width; msg = 'Back to its automatic size'; }
  else if (r.cols) { Object.assign(L, { flow: true, size: 'custom', cols: r.cols, rows: r.rows || 1 }); msg = `Resized to ${r.cols} × ${r.rows || 1}`; }
  else if (r.w) { e.width = r.w; msg = `${r.w} px wide`; }
  else if (r.h) { L.h = r.h; msg = `${r.h} px tall`; }
  saveProject(); renderStudioPreview(); toastUndo(msg, snap);
}
// an edit gone, and whatever sat beside it (a search bar next to a navbar you removed)
function withoutEdit(list, id) {
  const gone = new Set([id]); let grew = true;
  while (grew) { grew = false; list.forEach(e => { if (e.besideOf && gone.has(e.besideOf) && !gone.has(e.id)) { gone.add(e.id); grew = true; } }); }
  return list.filter(e => !gone.has(e.id));
}
function placeComp(compId, it) {
  const c = compById(compId); if (!c || !it) return;
  S.addAt = null; wsPanel(false);
  store.set('reskin.recent', [c.id, ...store.get('reskin.recent', []).filter(id => id !== c.id)].slice(0, 12));
  ensureLibs(c, () => { if (state.view === 'studio') renderStudioPreview(); });
  const snap = snapshotPage(), edits = projectEdits(), recolor = !!(brandColor() && c.tokens && (c.tokens.accent || c.tokens.btnBg));
  let msg = '', placed = null;   // placed: something with a place of its own to choose
  if (it.kind === 'swap') {
    const e = editById(it.editId); if (!e) return;
    e.compId = c.id; delete e.inner; delete e.props; delete e.links; msg = `Swapped in “${c.name}”`;
    if (e.layout && e.layout.bar) { const np = navPropsFor(c); e.navFill = np.done; if (Object.keys(np.props).length) e.props = np.props; }
  } else if (it.kind === 'beside') {
    // next to a component already on your page (a search bar beside your navbar): they share one row
    const a = editById(it.editId); if (!a) return;
    const an = (compById(a.compId) || {}).name || 'it';
    edits.push({ id: newEditId(), target: a.target, targetLabel: `beside “${an}”`, mode: 'beside', besideOf: a.id, side: it.side === 'left' ? 'left' : 'right', compId: c.id, recolor, layout: { bar: !!(a.layout && a.layout.bar) } });
    msg = `“${c.name}” sits ${it.side === 'left' ? 'left of' : 'beside'} “${an}”`;
  } else if (it.kind === 'swapblock') {
    const b = blockById(it.scope); if (!b) return;
    b.compId = c.id; b.label = c.name; delete b.inner; delete b.props; msg = `Swapped in “${c.name}”`;
  } else if (it.kind === 'replace') {
    const href = it.info && it.info.href && it.info.href.replace(/^about:srcdoc/, '');
    edits.push({ id: newEditId(), target: it.addr, targetLabel: (it.info && it.info.label) || '', targetHref: href || '', mode: 'replace', compId: c.id,
      text: (it.info && it.info.label) || null, recolor, action: href && href !== '#' ? { type: 'keep', href } : null });
    msg = `“${c.name}” replaced “${((it.info && it.info.label) || 'the button').slice(0, 30)}” — same words, same link`;
  } else if (it.kind === 'next') {
    const near = nextTo(edits, it.editId, it.pos, it.own); if (!near) return;
    placed = { id: newEditId(), target: near.a.target, targetLabel: near.a.targetLabel || '', mode: near.mode, compId: c.id, recolor, layout: { flow: true, size: 'auto', ...(near.a.layout && near.a.layout.row ? { row: true } : {}) } };
    edits.splice(near.at, 0, placed); B.project.edits = orderEdits(edits);
    msg = `Added “${c.name}” next to “${(compById(near.a.compId) || {}).name || 'it'}”`;
  } else if (it.kind === 'here') {
    edits.push({ id: newEditId(), target: it.addr, targetLabel: (it.info && it.info.label) || '', mode: posMode(it), compId: c.id, recolor, layout: { flow: true, size: 'auto' } });
    msg = `Added “${c.name}”${it.info && it.info.label ? ` next to “${it.info.label.slice(0, 30)}”` : ''} — nothing was replaced`;
  } else if (it.kind === 'gap') {
    edits.push({ id: newEditId(), target: { scope: it.scope, kind: 'section', idx: 0 }, targetLabel: gapLabel(it), mode: posMode(it), compId: c.id, recolor, layout: { flow: true, size: 'auto' } });
    edits[edits.length - 1].layout.row = true; msg = `Added “${c.name}” as a new section`;
  } else if (it.kind === 'nav') {
    // your navigation, replaced: the bar shows your links, brand and call to action; Undo or Remove gives yours back
    const np = navPropsFor(c);
    edits.push({ id: newEditId(), target: { scope: 'nav', kind: 'section', idx: 0 }, targetLabel: 'your navigation', mode: 'replace', compId: c.id, recolor,
      layout: { bar: true }, navFill: np.done, ...(Object.keys(np.props).length ? { props: np.props } : {}) });
    msg = `“${c.name}” is your navigation now — with your links`;
  } else return;
  saveProject(); renderEditorWs();
  // right after a drop: where it should sit, without hunting for a menu
  if (['replace', 'here', 'gap'].includes(it.kind)) placed = edits[edits.length - 1];
  const more = placed ? placeItems(placed).map(x => ({ ...x, short: /^Center/.test(x.label) ? 'Center' : /side$/.test(x.label) ? 'To the side' : /section/.test(x.label) ? 'Own section' : x.label })) : [];
  // "restyle my whole site to match what I add": the drop and the restyle are one step, undone together
  if (ADOPT.on) adoptCompStyle(c, { snap, more, msg }); else toastUndo(msg, snap, more);
  if (!c.tokens) ensureCompTokens(c);   // read its colours for next time (brand-colour matching)
}
// A page's pictures: the files dropped with it go inside it; the rest get their full address, from where the page is
// (its link, or what it says about itself)
async function withPictures(html, files, link) {
  const doc = new DOMParser().parseFromString(html, 'text/html'); wakePictures(doc);
  const own = ownAddress(doc), base = link || (own && own.href) || '', byName = new Map([...(files || [])].filter(f => /^image\//.test(f.type)).map(f => [f.name.toLowerCase(), f]));
  let changed = html.includes('data-src') || html.includes('<noscript'), lost = 0;
  for (const el of doc.querySelectorAll('img[src],source[src],video[poster],image[href]')) for (const a of ['src', 'poster', 'href']) {
    const v = el.getAttribute(a); if (!v || /^(data:|blob:|https?:|\/\/|#)/i.test(v)) continue;
    let name = v.split(/[?#]/)[0].split('/').pop(); try { name = decodeURIComponent(name); } catch {}
    const f = byName.get(name.toLowerCase()), data = f && f.size < 6e6 ? await readDataUrl(f) : '';
    let to = data || ''; if (!to && base) try { to = new URL(v, base).href; } catch {}
    if (to) { el.setAttribute(a, to); el.removeAttribute('srcset'); changed = true; } else lost++;
  }
  if (lost) toast(`${lost} picture${lost > 1 ? 's' : ''} couldn’t be found. Drop the page together with its pictures, or paste its link instead`, 7000);
  return changed ? (/^\s*<!doctype/i.test(html) ? '<!doctype html>' : '') + (/<html|<body/i.test(html) ? doc.documentElement.outerHTML : doc.head.innerHTML + doc.body.innerHTML) : html;
}
// anything dropped from outside Reskin (a file, a link, some code) becomes a component first
async function importDropped(files, text) {
  try {
    const items = [], pages = [...(files || [])].some(f => /\.html?$/i.test(f.name));   // pictures dropped with a page belong to it
    for (const f of files || []) {
      if (/^image\//.test(f.type) && !pages) {
        const src = await readDataUrl(f); if (!src) continue;
        items.push({ name: titleCase(f.name.replace(/\.\w+$/, '')), source: 'picture', kind: 'html', code: `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}body{min-height:100vh;display:grid;place-items:center}img{max-width:100%;max-height:100vh;object-fit:contain;border-radius:12px}</style></head><body><img src="${src}" alt=""></body></html>` });
      }
    }
    const got = await codeItems([...(files || [])]); items.push(...got.items);
    if (!items.length && got.helpers.length) return null;
    text = (text || '').trim();
    if (!items.length && text && !/^reskin-component:/.test(text)) {
      const first = text.split(/\s+/)[0], got = await importInstall(text);
      if (got) items.push(...got);
      else if (/^https?:\/\//.test(first) || (first === text && /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(text) && !/^[\w-]+\.(tsx?|jsx?|html?|css)$/i.test(text))) { toast('Fetching the component…', 2500);
        try { items.push(...await importByLink(first)); }
        catch (e) {   // not one component: a whole library, then
          if (!await addLibrary(first)) return null;
          if (state.view === 'studio') { if ($('stAddIn')) $('stAddIn').value = ''; renderEditorWs(); } else if (state.view === 'library') renderLibrary();
          return null;
        }
      }
      else if (/[<{]|^\s*(import|export|const|function|\/\/)/.test(text)) { text = mergePastedFiles(parseInstall(text).rest.trim()); const kind = detectKind(text); items.push({ name: guessCompName(text, kind), source: 'pasted', kind, code: text }); }
    }
    if (!items.length) { if (text || (files && files.length)) toast('That isn’t a component Reskin can use — try a link, code, an .html/.tsx file or a picture', 4500); return null; }
    for (const c of items) if (c.kind === 'html') c.code = await withPictures(c.code, files, c.url);
    await readyComps(items);
    items.forEach(c => comps.list.unshift({ id: newId(), collection: 'My kit', created: Date.now(), ...c }));
    comps.save();
    return comps.list[0].id;
  } catch (e) { toast(e.message || 'Couldn’t add that', 4500); return null; }
}

// Esc in the app also puts back whatever the page is moving or resizing (focus may not be inside the page)
addEventListener('keydown', e => { if (e.key === 'Escape' && state.view === 'studio' && !CARRY.id) stPost({ rkEsc: true }); });
function stPost(msg) { const f = $('stFrame') && $('stFrame').querySelector('iframe'); if (f && f.contentWindow) f.contentWindow.postMessage(msg, '*'); }
/* ---- carry a component from the Library to your page: press and hold a card, it comes with you to Studio ----
   The stage is a sandboxed frame, so while carrying it ignores the pointer and the app tells it where the pointer
   is; the page shows the same live preview as a drag from the rail. */
const CARRY = { id: null, ghost: null, hint: null, scroll: 0, iv: 0, at: null, ready: false, drop: null, sticky: false, sx: 0, sy: 0 };
function stageRect() { const f = $('stFrame') && $('stFrame').querySelector('iframe'); return f ? f.getBoundingClientRect() : null; }
// opts.sticky: picked up by a click, so it follows the pointer until the next click (on the page: drop; elsewhere: put back)
function startCarry(c, x, y, opts) {
  if (CARRY.id) endCarry();
  CARRY.id = c.id; S.drag = c.id; CARRY.sticky = !!(opts && opts.sticky); CARRY.sx = x; CARRY.sy = y;
  const g = CARRY.ghost = document.createElement('div'); g.className = 'carry-ghost';
  g.innerHTML = `<b>${esc(c.name)}</b><span>${CARRY.sticky ? 'Click on your page to put it there' : 'Drop it on your page'}</span>`;
  document.body.appendChild(g); moveGhost(x, y);
  document.body.classList.add('carrying');
  document.querySelectorAll(`.st-chip[data-c="${c.id}"]`).forEach(x => x.classList.add('armed'));
  const other = S.look !== 'edit'; if (other) setLook('edit');   // it can only be put down while editing
  wsPanel(false);
  CARRY.ready = !other && state.view === 'studio' && !!stageRect();
  if (state.view !== 'studio') setView('studio');
  let seen = false; try { seen = !!localStorage.getItem('reskin.carryTip'); localStorage.setItem('reskin.carryTip', '1'); } catch {}
  if (seen) return carryListen();
  const h = CARRY.hint = document.createElement('div'); h.className = 'carry-hint';
  h.innerHTML = '<b>Edges add</b> next to what’s there (a dashed + shows where) · the <b>middle</b> of a button or component <b>replaces</b> it · between sections: <b>a full-width row</b> · on Reskin’s <b>top bar</b>: its new menu · <kbd>Esc</kbd> to cancel';
  document.body.appendChild(h); setTimeout(() => h.classList.add('fade'), 6000);
  carryListen();
}
const carried = () => compById(CARRY.id) || libPeek(CARRY.id);   // a library's component isn't one of yours until it's placed
function carryListen() {
  stPost({ rkNavish: isNavish(carried()) });
  addEventListener('blur', carryBlur); addEventListener('pointercancel', carryPCancel, true);
  addEventListener('pointerdown', carryDown, true);
  addEventListener('pointermove', carryMove, true); addEventListener('pointerup', carryUp, true);
  addEventListener('wheel', carryWheel, { capture: true, passive: false }); addEventListener('keydown', carryKey, true);
  CARRY.iv = setInterval(() => { if (CARRY.scroll) stPost({ rkScrollBy: CARRY.scroll }); }, 16);
}
function moveGhost(x, y) { if (CARRY.ghost) CARRY.ghost.style.transform = `translate(${x + 14}px,${y + 14}px)`; }
function carryMove(e) {
  moveGhost(e.clientX, e.clientY);
  const r = stageRect(), on = r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  CARRY.at = on ? { x: e.clientX - r.left, y: e.clientY - r.top } : null;
  CARRY.bar = !on && overAppBar(e.clientX, e.clientY);
  if (CARRY.ghost) { CARRY.ghost.classList.toggle('over', !!on); CARRY.ghost.classList.toggle('bar', CARRY.bar); }
  stPost({ rkCarry: CARRY.at });
  // near the top or bottom of the stage, the page scrolls by itself
  const EDGE = 70; CARRY.scroll = on ? (CARRY.at.y < EDGE ? -Math.ceil((EDGE - CARRY.at.y) / 5) : CARRY.at.y > r.height - EDGE ? Math.ceil((CARRY.at.y - (r.height - EDGE)) / 5) : 0) : 0;
}
function carryWheel(e) { if (!CARRY.at) return; e.preventDefault(); stPost({ rkScrollBy: e.deltaY }); setTimeout(() => stPost({ rkCarry: CARRY.at }), 30); }
function carryCancel() { if (!CARRY.id) return; stPost({ rkCarry: null }); S.drag = null; endCarry(); toast('Put back'); }
// a held drag ends if the window loses the pointer; a click-carry waits for its click (a touch scroll, say, doesn't drop it)
function carryBlur() { if (!CARRY.sticky) carryCancel(); }
function carryPCancel() { if (!CARRY.sticky) carryCancel(); }
function carryKey(e) { if (e.key === 'Escape') { e.preventDefault(); carryCancel(); } }
// while carrying, a press is only ever the drop: it never reaches the button, card or chip underneath
function carryDown(e) { if (CARRY.sticky) { e.preventDefault(); e.stopPropagation(); } }
// the click that follows the drop would land on whatever is under the pointer
function eatAppClick() { const f = e => { e.preventDefault(); e.stopImmediatePropagation(); }; addEventListener('click', f, { capture: true, once: true }); setTimeout(() => removeEventListener('click', f, true), 0); }
function carryUp(e) {
  if (!CARRY.id) return;
  if (e) {
    // picked up and let go on the spot (a hold without moving): keep carrying; the next click places it
    if (!CARRY.sticky && Math.hypot(e.clientX - CARRY.sx, e.clientY - CARRY.sy) < 8) {
      CARRY.sticky = true; e.stopPropagation(); eatAppClick();
      if (CARRY.ghost) CARRY.ghost.querySelector('span').textContent = 'Click on your page to put it there';
      return;
    }
    carryMove(e); e.stopPropagation(); eatAppClick();
  }
  if (CARRY.bar) { const id = CARRY.id; stPost({ rkCarry: null }); S.drag = null; endCarry(); libReal(id).then(x => x && setAppBar(x)); return; }
  if (CARRY.at) {
    CARRY.scroll = 0; clearInterval(CARRY.iv); CARRY.drop = CARRY.at;
    if (CARRY.ghost) CARRY.ghost.classList.add('landing');
    if (CARRY.ready) stPost({ rkCarryDrop: CARRY.drop });   // otherwise it's sent the moment the page is ready
    clearTimeout(CARRY.dropT); CARRY.dropT = setTimeout(() => { if (CARRY.id) { endCarry(); toast('Your page didn’t load in time — try again'); } }, 8000);
    return;
  }
  if (CARRY.sticky) return carryCancel();   // clicked away from the page
  stPost({ rkCarry: null }); S.drag = null; endCarry(); toast('Not placed — let go over your page to put it there');
}
function endCarry() {
  clearTimeout(CARRY.dropT);   // a late timer must not end a carry that began after it
  removeEventListener('pointermove', carryMove, true); removeEventListener('pointerup', carryUp, true);
  removeEventListener('pointerdown', carryDown, true);
  removeEventListener('wheel', carryWheel, true); removeEventListener('keydown', carryKey, true);
  removeEventListener('blur', carryBlur); removeEventListener('pointercancel', carryPCancel, true);
  clearInterval(CARRY.iv); CARRY.scroll = 0;
  if (CARRY.ghost) CARRY.ghost.remove(); if (CARRY.hint) CARRY.hint.remove();
  document.querySelectorAll('.st-chip.armed').forEach(x => x.classList.remove('armed'));
  document.body.classList.remove('carrying'); overAppBar(-1, -1); stPost({ rkNavish: false });
  CARRY.id = CARRY.ghost = CARRY.hint = CARRY.at = CARRY.drop = null; CARRY.ready = false; CARRY.sticky = false; CARRY.bar = false;
}
// press and hold (or press and move) on a card to pick it up; a plain click goes to onClick(event)
function makeCarryable(el, c, onClick) {
  let t = 0, sx = 0, sy = 0, picked = false, down = false;
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button,a,input,select,textarea,label')) return;
    down = true; picked = false; sx = e.clientX; sy = e.clientY;
    clearTimeout(t); t = setTimeout(() => { if (down) { picked = true; startCarry(c, sx, sy); } }, 280);
  });
  el.addEventListener('pointermove', e => {
    if (!down || picked || e.pointerType === 'touch') return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) { clearTimeout(t); picked = true; startCarry(c, e.clientX, e.clientY); }
  });
  const stop = () => { down = false; clearTimeout(t); };
  el.addEventListener('pointerup', e => { const wasPicked = picked, was = down; stop(); if (was && !wasPicked && onClick && (!el.querySelector('.cthumb') || e.target.closest('.cthumb'))) onClick(e); });
  el.addEventListener('pointercancel', stop);
  el.addEventListener('dragstart', e => e.preventDefault());   // no native image drag on the thumbnail
}

function renderStudioPreview() {
  const box = $('stFrame'); if (!box) return;
  renderSections();
  if (S.look === 'code') return renderCode(box);
  const html = injectPreviewCss(S.look === 'try' ? composeDoc({ preview: true }) : composeDoc({ preview: true, rules: false, studio: 'edit' }));
  const key = B.project.id + '|' + (B.project.pageId || 'home'), now = box.querySelector('iframe'), moved = S.stageKey !== key;
  S.stageKey = key;
  if (S.look === 'edit' && now && now === S.live) {   // already open: change it in place
    if (html !== S.html) { S.html = html; stPost({ rkUpdate: { html, edits: S.edits, top: moved ? 0 : null } }); } else stageShown();
    return;
  }
  S.live = null; S.html = html;
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox'); f.title = 'Your page';
  f.srcdoc = html;
  box.replaceChildren(f);
}
// the stage shows the latest page: go to what was just changed, and say which section you're on
function stageShown() {
  if (S.reveal) { stPost({ rkHi: { editId: S.reveal }, scroll: true }); S.reveal = null; }
  sendSec(S.secScroll); S.secScroll = false;
}

// messages from the editor preview
addEventListener('message', e => {
  const d = e.data || {};
  if (state.view !== 'studio' || !$('stFrame')) return;
  const f = $('stFrame').querySelector('iframe'); if (!f || e.source !== f.contentWindow) return;
  if ('rkScrollAt' in d) { S.scrollAt = d.rkScrollAt; S.scrollFor = B.project && B.project.id; return; }
  if ('rkUpdated' in d) { if (d.rkUpdated) stageShown(); else { S.live = null; renderStudioPreview(); } return; }
  if (d.rkReady) S.live = f;
  if (d.rkReady && !S.reveal && S.scrollAt && B.project && S.scrollFor === B.project.id) stPost({ rkScrollTo: S.scrollAt });   // back where you were
  if (d.rkReady) stageShown();
  if (d.rkSecPick) {   // clicked on the page: show which one it is in the list
    if (!blockById(d.rkSecPick)) return;
    if (S.sec !== d.rkSecPick) pickSec(d.rkSecPick, false);
    if (!S.swapFor && !S.addAt && !CARRY.id) wsTab('sections');
    showSec(); return;
  }
  if (d.rkSecDo) { secDo(d.rkSecDo.id, d.rkSecDo.action); return; }
  if (d.rkHist) { histGo(d.rkHist); return; }
  if (d.rkReady) {   // a fresh stage (after a tab switch or a re-render): pick up where the carry is
    if (CARRY.id) { CARRY.ready = true; stPost({ rkNavish: isNavish(carried()) }); if (CARRY.drop) stPost({ rkCarryDrop: CARRY.drop }); else if (CARRY.at) stPost({ rkCarry: CARRY.at }); }
    return;
  }
  if (d.rkMove) { moveEdit(d.rkMove.editId, d.rkMove.drop); return; }
  if (d.rkMovePart) { movePart(d.rkMovePart); return; }
  if (d.rkResize) { resizeEdit(d.rkResize); return; }
  if ('rkDrop' in d) {
    const it = d.rkDrop; let compId = S.drag; S.drag = null;
    if (d.carried) { endCarry(); if (!it) { toast('Drop it on a button, next to something, or between two sections'); return; } }
    const here = () => (B.project ? B.project.id : '') + '|' + (B.project && B.project.pageId || 'home'), was = here();
    (async () => {
      compId = compId ? await libReal(compId) : await importDropped(d.files, d.text);
      if (compId && here() !== was) return toast(`“${compById(compId).name}” is in your components: you’d gone to another page, so it wasn’t placed`, 5000);
      if (compId) placeComp(compId, it);
    })();
    return;
  }
  if (d.rkTool) {
    const t = d.rkTool, snap = snapshotPage();
    if (t.action === 'remove') {
      if (t.editId) { const e = editById(t.editId); B.project.edits = withoutEdit(projectEdits(), t.editId); saveProject(); renderEditorWs(); toastUndo(`Removed “${(compById(e && e.compId) || {}).name || 'it'}”`, snap); }
      else if (t.blockId) { removeBlock(t.blockId); toastUndo('Removed it', snap); }
    }
    if (t.action === 'swap') { S.swapFor = { editId: t.editId, blockId: t.blockId }; renderEditorWs(); toast('Pick the component to swap in — or drag one onto it'); }
    if (t.action === 'place' && t.editId) {
      const items = placeItems(editById(t.editId)), fr = $('stFrame').querySelector('iframe').getBoundingClientRect();
      if (items.length) { CTX_AT.x = fr.left + (t.x || 0); CTX_AT.y = fr.top + (t.y || 0); openCtx(CTX_AT.x, CTX_AT.y, items); }
      else toast('It sits in a button’s place — swap it, or drag it somewhere else');
    }
    if (t.action === 'size' && t.editId) {
      const e = editById(t.editId), order = ['auto', 's', 'wide', 'big', 'band', 'full'];
      const L = e.layout || (e.layout = { flow: true, size: 'auto' }), next = order[(order.indexOf(L.size) + 1) % order.length];
      L.size = next; L.flow = true; saveProject(); renderStudioPreview(); toast('Size: ' + sizeName(next));
    }
    return;
  }
  if (d.rkInnerWords) {
    const e = editById(d.rkInnerWords.editId), it = d.rkInnerWords.item; if (!e || !it || typeof it.text !== 'string') return;
    const snap = snapshotPage(), c = compById(e.compId), how = innerWords(e, c, it);
    saveProject(); if (how !== 'inner') { S.reveal = e.id; renderStudioPreview(); }   // shown again with the new setting, where you were
    toastUndo(`Changed to “${it.text.slice(0, 40)}”`, snap); return;
  }
  if (d.rkText) { saveTextEdit(d.rkText.addr, d.rkText.text, d.rkText.was); return; }
  if (d.rkCtx) {
    const fr = $('stFrame').querySelector('iframe').getBoundingClientRect();
    CTX_AT.x = fr.left + d.x; CTX_AT.y = fr.top + d.y;
    const rest = ctxItems(d.rkCtx), id = d.rkCtx.editId;
    openCtx(CTX_AT.x, CTX_AT.y, [{ label: 'Something isn’t right…', icon: ic('triangle-alert'), run: () => fixLast(id) }, { label: 'Select an element…', icon: ic('pointer'), run: () => fixPick() }, ...(rest.length ? ['-', ...rest] : [])]);
    return;
  }
});

/* ---- the node view: wire parts (left) to where they go (right) ---- */

/* ---- "Edit in detail": one section or component on its own, every part editable ---- */
const blockById = id => B.project.blocks.find(b => b.id === id);
function removeBlock(id) {
  const arr = B.project.blocks, b = blockById(id); if (!b) return;
  const i = arr.indexOf(b);
  if (b.replaces) arr.splice(i, 1, ...siteBlocks((typeof pageModel === 'function' ? pageModel() : state.model)).filter(x => x.ref === b.replaces)); else arr.splice(i, 1);
  B.project.edits = projectEdits().filter(e => e.target.scope !== id);
  saveProject(); toast(`Removed “${b.label}”${b.replaces ? ' — your own section is back' : ''}`); renderEditorWs();
}
const toHex = c => { try { return rgbToHex(cssToRgb(c)); } catch { return '#000000'; } };

// words typed inside a placed component go where they'll last: the button's own words; else the one setting that
// held exactly those words (a title, a link in its list); else this placement's override for that spot
function innerWords(e, c, it) {
  if (isClicky(e.target.kind) && it.was && it.was === (e.text || '').trim()) { e.text = it.text; return 'text'; }
  const P = c && c.kind === 'tsx' && it.was ? parseProps(c) : null;
  if (P) {
    // what it shows with: its own defaults, then what's set (by its demo, the Library, this placement)
    const M = mountFor(c, e.props), all = {}, hits = [];
    P.fields.forEach(f => { if (f.def !== undefined) all[f.name] = f.def; });
    Object.assign(all, M ? M.props : {});
    const walk = (v, path) => { if (typeof v === 'string') { if (v.replace(/\s+/g, ' ').trim() === it.was) hits.push(path); } else if (v && typeof v === 'object') Object.keys(v).forEach(k => walk(v[k], path.concat(k))); };
    Object.keys(all).forEach(k => walk(all[k], [k]));
    if (hits.length === 1) {
      const top = hits[0][0], props = { ...(e.props || {}) };
      props[top] = hits[0].length === 1 ? it.text : JSON.parse(JSON.stringify(all[top]));
      if (hits[0].length > 1) { let o = props[top]; hits[0].slice(1, -1).forEach(k => { o = o[k]; }); o[hits[0][hits[0].length - 1]] = it.text; }
      // only if it will really be shown with that setting (not left to its own demo)
      if (mountFor(c, props)) { e.props = props; return 'props'; }
    }
  }
  const inner = e.inner || (e.inner = []), ex = inner.find(x => x.path === it.path);
  if (ex) ex.text = it.text; else inner.push({ path: it.path, label: it.label, text: it.text });
  return 'inner';
}

/* ---- right-click menu ---- */
function saveTextEdit(addr, text, was) {
  const edits = projectEdits(), ex = edits.find(e => e.mode === 'text' && sameAddr(e.target, addr));
  if (ex) ex.text = text; else edits.push({ id: newEditId(), target: addr, targetLabel: was || '', mode: 'text', text });
  saveProject(); toast(`Text changed to “${text.slice(0, 40)}”`);
}
// Esc in the app (focus may be outside the stage) also ends "change its words"
function wordsEscape() {
  addEventListener('keydown', function off(ev) { if (ev.key !== 'Escape') return; removeEventListener('keydown', off, true); stPost({ rkWordsOff: true }); }, true);
}
const CTX_AT = { x: 0, y: 0 };
// where a component's button can go: your page's sections, your site's own links, or any address
// Where a placed component sits: centred in its row, or a full-width section of its own. One list, shown after a drop,
// in the hover toolbar's Place button and in the right-click menu.
function placeItems(e) {
  if (!e || !compById(e.compId) || (e.layout && e.layout.bar)) return [];   // a navigation bar sits where your navigation was
  const L = e.layout || { flow: true, size: 'auto' }, own = !!L.row && e.target.kind === 'section', out = [];
  // in a button's place it already sits where the button was: nothing to centre
  if (!isClicky(e.target.kind)) out.push({ label: sitsAt(e) ? 'Put it at the side' : 'Center it', icon: ic('unfold-horizontal'), run: () => placeSet(e, 'center') });
  if (!own) out.push({ label: 'Make it its own section', icon: ic('panel-top'), hint: 'full width', run: () => placeSet(e, 'section') });
  return out;
}
function placeSet(e, what) {
  const snap = snapshotPage(), L = e.layout || (e.layout = { flow: true, size: 'auto' });
  if (what === 'center') { L.center = !sitsAt(e); L.flow = true; }
  if (what === 'section') {
    // a component that took a button's place leaves that button hidden, not back
    if (e.mode === 'replace') projectEdits().push({ id: newEditId(), target: e.target, targetLabel: e.targetLabel || '', mode: 'hide' });
    e.target = { scope: e.target.scope, kind: 'section', idx: 0 }; e.mode = 'after'; e.targetLabel = blockLabel(e.target.scope);
    L.flow = true; L.row = true; L.size = 'auto'; delete e.action;
  }
  saveProject(); renderStudioPreview();
  toastUndo(what === 'center' ? (L.center ? 'Centred' : 'Back to the side') : 'Now a section of its own', snap);
}
function ctxItems(t) {
  const edits = projectEdits(), items = [];
  if (t.editId) {
    const e = editById(t.editId), c = e && compById(e.compId), snap = snapshotPage();
    if (!c) return [{ label: 'Remove', icon: ic('x'), danger: true, run: () => { B.project.edits = withoutEdit(edits, t.editId); saveProject(); renderEditorWs(); toastUndo('Removed', snap); } }];
    const wire = wireItem(t); if (wire) items.push(wire, '-');
    // rework it, in place: its words, its colours; anything deeper lives on its Library page
    if (isClicky(e.target.kind)) items.push({ label: 'Change its words', icon: ic('pencil'), run: () => { const v = prompt('What should it say?', e.text || e.targetLabel || ''); if (v != null && v.trim()) { e.text = v.trim(); saveProject(); renderStudioPreview(); } } });
    else items.push({ label: 'Change its words', icon: ic('pencil'), hint: 'click the words, type', run: () => { stPost({ rkWordsIn: e.id }); toast('Click any words in it and type · Enter saves · Esc when done', 5000); wordsEscape(); } });
    const canMatch = !!(pageAccent() && c.tokens && (c.tokens.accent || c.tokens.btnBg));
    if (canMatch) items.push({ label: e.recolor ? 'Use its own colours' : 'Match my site’s colours', icon: ic('sliders-horizontal'), run: () => { e.recolor = !e.recolor; saveProject(); renderStudioPreview(); toastUndo(e.recolor ? 'Now in your site’s colours' : 'Back to its own colours', snap); } });
    if (parseProps(c) && parseProps(c).fields.length) items.push({ label: 'More options…', icon: ic('settings'), hint: 'in Library', run: () => { LIB.detail = c.id; setView('library'); } });
    const pl = placeItems(e); if (pl.length) items.push('-', ...pl);
    items.push('-');
    items.push({ label: 'Swap for another component', icon: ic('arrow-left-right'), run: () => { S.swapFor = { editId: e.id }; renderEditorWs(); } });
    items.push({ label: 'Remove', icon: ic('x'), danger: true, run: () => { B.project.edits = withoutEdit(edits, t.editId); saveProject(); renderEditorWs(); toastUndo('Removed', snap); } });
    return items;
  }
  const a = t.addr, snap = snapshotPage();
  // any part of your page can become a Library component (grab.js)
  const save = typeof partStageScript === 'function' && !(blockById(a.scope) && blockById(a.scope).kind === 'comp') ? [
    { label: `Save this ${a.scope === 'nav' && a.kind === 'section' ? 'menu bar' : a.scope === 'footer' && a.kind === 'section' ? 'footer' : KIND_NAMES[a.kind] || 'part'} to your Library`, icon: ic('import'), hint: 'keeps its look', run: () => stPost({ rkPartAt: { kind: a.kind } }) },
    ...(a.kind !== 'section' ? [{ label: `Save the whole ${a.scope === 'nav' ? 'menu bar' : a.scope === 'footer' ? 'footer' : 'section'} to your Library`, icon: ic('import'), run: () => stPost({ rkPartAt: { kind: 'section' } }) }] : []),
  ] : [];
  if (a.kind === 'section') {
    const b = blockById(a.scope);
    if (b && b.kind === 'comp') return [{ label: 'Swap for another component', icon: ic('arrow-left-right'), run: () => { S.swapFor = { blockId: b.id }; renderEditorWs(); } }, { label: 'Remove', icon: ic('x'), danger: true, run: () => { removeBlock(b.id); toastUndo('Removed', snap); } }];
    if (b) return [{ label: b.hidden ? 'Show this section' : 'Hide this section', icon: ic(b.hidden ? 'eye' : 'eye-off'), run: () => { b.hidden = !b.hidden; saveProject(); renderEditorWs(); toastUndo(b.hidden ? 'Section hidden' : 'Section shown', snap); } }, ...(save.length ? ['-', ...save] : [])];
    return save;
  }
  if ({ heading: 1, text: 1, button: 1, link: 1 }[a.kind] || (t.info && t.info.words)) items.push({ label: 'Edit the words', icon: ic('pencil'), hint: 'or double-click', run: () => stPost({ rkEditText: a }) });
  const wire = wireItem(t); if (wire) items.push(wire);
  const hid = edits.find(e => e.mode === 'hide' && sameAddr(e.target, a));
  items.push(hid ? { label: 'Show it again', icon: ic('eye'), run: () => { B.project.edits = edits.filter(x => x !== hid); saveProject(); renderStudioPreview(); } }
    : { label: 'Hide it', icon: ic('eye-off'), hint: 'removes it from your site', run: () => { edits.push({ id: newEditId(), target: a, targetLabel: t.info && t.info.label || '', mode: 'hide' }); saveProject(); renderStudioPreview(); toastUndo('Hidden', snap); } });
  const mine = edits.filter(e => sameAddr(e.target, a) && (e.mode === 'text' || e.mode === 'hide' || e.mode === 'style' || e.mode === 'move' || e.mode === 'action'));
  if (mine.length) items.push({ label: 'Back to how it was', icon: ic('history'), run: () => { B.project.edits = edits.filter(x => !mine.includes(x)); saveProject(); renderStudioPreview(); } });
  if (save.length) items.push('-', ...save);
  return items;
}

/* ---- the questions ---- */


/* ------------------------------------------------------------------ the workspace around the stage */
function wsTab(k, quiet) {
  S.tab = k; const side = $('wsSide'); if (!side) return;
  side.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === k));
  $('wsAdd').hidden = k !== 'add'; $('wsSections').hidden = k !== 'sections'; $('stFilm').hidden = k !== 'styles';
  if (quiet && (S.swapFor || S.addAt)) wsPanel(true);
  if (k === 'sections') showSec();
}
// on small screens the side panel slides over the page
function wsPanel(on) {
  const was = document.body.classList.contains('ws-open'); document.body.classList.toggle('ws-open', on);
  if (on !== was && $('wsMenu') && getComputedStyle($('wsMenu')).display !== 'none') (on ? $('wsSide').querySelector('[aria-pressed="true"]') : $('wsMenu')).focus({ preventScroll: true });
}
function setLook(k) {
  if (k !== 'edit' && $('fixer')) fixClose();
  S.look = k;
  const dock = $('wsDock'); if (dock) dock.querySelectorAll('[data-look]').forEach(b => b.setAttribute('aria-pressed', b.dataset.look === k));
  renderStudioPreview();
}
// the page as it downloads; long embedded files are shortened on screen, never in what's copied
function renderCode(box) {
  const html = composeDoc({}), d = document.createElement('div'); d.className = 'ws-code';
  d.innerHTML = `<button class="ghost" type="button">${ic('copy')} Copy</button><pre tabindex="0"></pre>`;
  d.querySelector('pre').textContent = html.replace(/(data:[\w/+.-]+(?:;[\w=-]+)*,)[^"'()\s<>]{200,}/g, '$1…');
  d.querySelector('button').onclick = async () => { try { await navigator.clipboard.writeText(html); toast('Copied your page’s code'); } catch { toast('Your browser didn’t allow copying. Use Download instead.'); } };
  box.replaceChildren(d);
}

/* ---- undo and redo: every saved change to the page, newest last ---- */
const HIST = { id: null, list: [], at: -1, busy: false, look: false };
const HIST_KEYS = ['style', 'pages', 'pageId', 'blocks', 'edits', 'btnCss', 'btnFrom', 'hideNav', 'hideFooter', 'homeSecs'];
function histNote() {
  const p = B.project, look = HIST.look; HIST.look = false;
  if (!p || B.away || HIST.busy) return;
  const snap = JSON.stringify(HIST_KEYS.map(k => p[k] === undefined ? null : p[k]));
  if (HIST.id !== p.id) Object.assign(HIST, { id: p.id, list: [snap], at: 0 });
  else if (look) HIST.list[HIST.at] = snap;
  else if (snap !== HIST.list[HIST.at]) { HIST.list = HIST.list.slice(Math.max(0, HIST.at - 48), HIST.at + 1).concat(snap); HIST.at = HIST.list.length - 1; }
  paintHist();
}
function paintHist() {
  const u = $('stUndo'), r = $('stRedo'); if (!u || !r) return;
  u.disabled = HIST.at < 1; r.disabled = HIST.at >= HIST.list.length - 1;
}
function histGo(by) {
  const p = B.project, snap = p && HIST.id === p.id && HIST.list[HIST.at + by]; if (!snap || CARRY.id) return;
  HIST.at += by; const look = JSON.stringify(p.style);
  JSON.parse(snap).forEach((v, i) => { if (v === null) delete p[HIST_KEYS[i]]; else p[HIST_KEYS[i]] = v; });
  TOASTS.items.filter(t => t.undo).forEach(toastGone);   // their Undo is for a page that's gone
  S.swapFor = S.addAt = null;
  HIST.busy = true; try { saveProject(); renderEditorWs(); } finally { HIST.busy = false; }
  if (JSON.stringify(p.style) !== look) { renderFilm(); if (typeof wearStyle === 'function') wearStyle(p.style); }
  toast(by < 0 ? 'Undone' : 'Redone', 1500);
}
{ const base = saveProject; saveProject = function () { const r = base.apply(this, arguments); histNote(); return r; }; }
addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.body.classList.contains('ws-open')) wsPanel(false);
  if (state.view !== 'studio' || !(e.ctrlKey || e.metaKey) || e.altKey || !$('modal').hidden || e.target.closest('input,textarea,select,[contenteditable]')) return;
  const k = e.key.toLowerCase(); if (k === 'z' || k === 'y') { e.preventDefault(); histGo(k === 'y' || e.shiftKey ? 1 : -1); }
});

/* ---- sections: the page's parts in order, with what you've put in each ---- */
const shownBlocks = () => B.project.blocks.filter(b => !b.hidden);
// a small sketch of what kind of section it is
function secSketch(kind) {
  const r = (x, y, w, h, o = .5, rx = 1.5) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" opacity="${o}"/>`, lines = (x, y, w) => r(x, y, w, 4, .8) + r(x, y + 8, w * .8, 3, .35) + r(x, y + 14, w * .6, 3, .35);
  const art = { hero: lines(34, 8, 52) + r(48, 30, 24, 6, 1, 3), cards: [8, 45, 82].map(x => r(x, 8, 30, 28, .2, 3) + r(x + 5, 14, 14, 4, .9) + r(x + 5, 22, 20, 3)).join(''),
    list: [8, 19, 30].map(y => r(22, y, 5, 5, 1, 2.5) + r(32, y + 1, 66, 3)).join(''), quote: r(22, 10, 76, 5, .8) + r(32, 19, 56, 5, .8) + r(46, 32, 28, 3, .35), cta: r(12, 7, 96, 30, .2, 4) + r(36, 14, 48, 4, .9) + r(48, 25, 24, 6, 1, 3),
    gallery: [8, 45, 82].map(x => r(x, 8, 30, 28, .4, 3)).join(''),
    steps: [10, 47, 84].map((x, i) => r(x + 9, 8, 8, 8, 1, 4) + (i < 2 ? r(x + 20, 11.5, 22, 1, .35) : '') + r(x, 22, 26, 4, .8) + r(x + 3, 30, 20, 3, .35)).join(''),
    pricing: [8, 45, 82].map((x, i) => r(x, i === 1 ? 4 : 8, 30, i === 1 ? 36 : 30, i === 1 ? .35 : .2, 3) + r(x + 5, i === 1 ? 10 : 14, 12, 3, .8) + r(x + 5, i === 1 ? 17 : 20, 18, 5, .9) + r(x + 5, i === 1 ? 31 : 30, 20, 4, 1, 2)).join(''),
    faq: [7, 19, 31].map(y => r(16, y, 88, 8, .2, 2) + r(20, y + 2.5, 50, 3, .8) + r(96, y + 2.5, 4, 3, .6)).join(''),
    form: r(34, 4, 52, 4, .8) + [12, 21].map(y => r(30, y, 60, 6, .2, 2)).join('') + r(30, 31, 24, 7, 1, 3), text: lines(20, 10, 80), comp: r(30, 7, 60, 30, .2, 4) + r(52, 17, 16, 10, 1, 3) }[kind];
  return `<svg class="sec-art" viewBox="0 0 120 44" fill="currentColor" aria-hidden="true">${art}</svg>`;
}
function secKind(b, m) {
  if (b.kind !== 'site') return 'comp';
  if (b.ref === 'hero') return 'hero';
  const s = m.sections[+String(b.ref).split(':')[1]]; if (!s) return 'text';
  return s.kind === 'text' && s.lists.length ? 'list' : s.kind || 'text';
}
function renderSections() {
  const box = $('wsSections'); if (!box || !B.project) return;
  const p = B.project, m = typeof pageModel === 'function' ? pageModel() : viewModel(), shown = shownBlocks(), edits = projectEdits();
  if (!shown.some(b => b.id === S.sec)) S.sec = (shown[0] || {}).id || null;
  const btn = (a, icon, title, off) => `<button type="button" class="ws-mini" data-do="${a}" title="${title}" aria-label="${title}"${off ? ' disabled' : ''}>${ic(icon)}</button>`;
  const fixed = (key, label) => `<li class="sec-fixed${p[key] ? ' off' : ''}"><span>${label}</span><button type="button" class="ws-mini" data-fix="${key}" title="${p[key] ? 'Show' : 'Hide'} the ${label.toLowerCase()}" aria-label="${p[key] ? 'Show' : 'Hide'} the ${label.toLowerCase()}">${ic(p[key] ? 'eye-off' : 'eye')}</button></li>`;
  const placed = sc => edits.filter(e => e.compId && compById(e.compId) && e.target.scope === sc);
  const top = box.scrollTop;
  const focus = document.activeElement && box.contains(document.activeElement) && document.activeElement.closest('[data-sec]') ? [document.activeElement.closest('[data-sec]').dataset.sec, document.activeElement.dataset.do] : null;
  box.innerHTML = `<ol class="sec-list">${fixed('hideNav', 'Menu bar')}${p.blocks.map((b, i) => `<li class="sec-item${b.id === S.sec ? ' on' : ''}${b.hidden ? ' off' : ''}" data-sec="${esc(b.id)}">
      <div class="sec-h"><button type="button" class="sec-pick" data-do="pick" title="Hold and drag to move it"${b.id === S.sec ? ' aria-current="true"' : ''}>${esc(b.label)}</button>${btn('up', 'arrow-up', 'Move up', i === 0)}${btn('down', 'arrow-down', 'Move down', i === p.blocks.length - 1)}${btn('hide', b.hidden ? 'eye-off' : 'eye', b.hidden ? 'Show it' : 'Hide it')}</div>
      ${secSketch(secKind(b, m))}
      ${placed(b.id).map(e => `<div class="sec-comp" data-edit="${esc(e.id)}"><button type="button" data-do="show" title="Show it on the page">${ic('puzzle')} ${esc(compById(e.compId).name)}</button>${btn('open', 'sliders-horizontal', 'Inspect and edit it in your Library')}</div>`).join('')}
    </li>`).join('')}${fixed('hideFooter', 'Footer')}</ol>
    <button type="button" class="ghost ws-wide" id="secAdd">${ic('plus')} Add a section</button>`;
  box.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { const k = b.dataset.fix; p[k] = !p[k]; saveProject(); renderStudioPreview(); const again = box.querySelector(`[data-fix="${k}"]`); if (again) again.focus(); });
  box.querySelectorAll('[data-do]').forEach(b => b.onclick = () => {
    const a = b.dataset.do, e = b.closest('[data-edit]');
    if (a === 'show') { if (S.look !== 'edit') { S.reveal = e.dataset.edit; setLook('edit'); } else stPost({ rkHi: { editId: e.dataset.edit }, scroll: true }); wsPanel(false); }
    else if (a === 'open') { LIB.detail = editById(e.dataset.edit).compId; setView('library'); }
    else secDo(b.closest('[data-sec]').dataset.sec, a);
  });
  // anywhere on a section picks it, not only its name
  box.querySelectorAll('.sec-item').forEach(li => li.onclick = e => { if (!e.target.closest('button')) secDo(li.dataset.sec, 'pick'); });
  box.onpointerdown = secPress;
  box.scrollTop = top;
  $('secAdd').onclick = () => secDo(S.sec || (shown[shown.length - 1] || {}).id, 'add');
  if (focus) { const li = [...box.querySelectorAll('[data-sec]')].find(x => x.dataset.sec === focus[0]), t = li && li.querySelector(`[data-do="${focus[1]}"]`); if (t) (t.disabled ? li.querySelector('.sec-pick') : t).focus({ preventScroll: true }); }
}
// Hold a section in the list (or press and drag it, with a mouse) to move it: a line shows where it will land.
// Esc puts it back; a plain click still picks it. The list can be redrawn meanwhile, so its rows are looked up each time.
function secPress(e) {
  const box = e.currentTarget, row = e.target.closest('.sec-item'), id = row && row.dataset.sec, who = e.pointerId;
  if (e.button || !e.isPrimary || !id || e.target.closest('button:not(.sec-pick)')) return;
  const x0 = e.clientX, y0 = e.clientY; let x = x0, y = y0, ghost = null, moved = false, drop = null, iv = 0;
  const unmark = () => box.querySelectorAll('.sec-item').forEach(li => li.classList.remove('sec-lift', 'sec-before', 'sec-after'));
  const aim = () => {
    const rows = [...box.querySelectorAll('.sec-item')], at = rows.findIndex(li => li.dataset.sec === id);
    unmark(); drop = null; if (at < 0) return end();
    rows[at].classList.add('sec-lift');
    ghost.style.transform = `translate(${x + 14}px,${y + 14}px)`;
    let to = rows.findIndex(li => { const r = li.getBoundingClientRect(); return y < r.top + r.height / 2; });
    if (to < 0) to = rows.length;
    if (!moved || to === at || to === at + 1) return;   // where it already is
    const last = to === rows.length, li = rows[last ? to - 1 : to];
    li.classList.add(last ? 'sec-after' : 'sec-before');
    drop = { scope: li.dataset.sec, pos: last ? 'after' : 'before' };
  };
  const lift = () => {
    clearTimeout(t); if (ghost) return;
    if (!blockById(id) || !box.isConnected) return end();
    try { box.setPointerCapture(who); } catch {}   // the page's frame can't take the pointer away
    ghost = document.createElement('div'); ghost.className = 'carry-ghost'; ghost.innerHTML = `<b>${esc(blockById(id).label)}</b>`;
    document.body.append(ghost); document.body.classList.add('sec-moving');
    iv = setInterval(() => {   // near the top or bottom of the list, it scrolls
      const r = box.getBoundingClientRect(), by = y < r.top + 40 ? -8 : y > r.bottom - 40 ? 8 : 0, was = box.scrollTop;
      if (by && moved) { box.scrollTop += by; if (box.scrollTop !== was) aim(); }
    }, 16);
    aim();
  };
  const t = setTimeout(lift, 300);
  const move = ev => {
    if (ev.pointerId !== who) return;
    x = ev.clientX; y = ev.clientY;
    if (Math.hypot(x - x0, y - y0) > 6) { moved = true; if (!ghost) { if (ev.pointerType !== 'mouse') return end(); lift(); } }   // by touch, moving first scrolls the list
    if (ghost) aim();
  };
  const up = ev => {
    if (ev.pointerId !== who) return;
    const held = !!ghost, to = drop; end();
    if (!held) return;
    eatAppClick();
    if (!moved) return secDo(id, 'pick');   // a slow click
    if (to) { S.secScroll = true; movePart({ addr: { scope: id, kind: 'section' }, drop: to }); showSec(); }
  };
  const key = ev => { if (ev.key === 'Escape' && ghost) { ev.preventDefault(); ev.stopPropagation(); end(); addEventListener('pointerup', eatAppClick, { capture: true, once: true }); } };
  const still = ev => { if (ghost) ev.preventDefault(); };   // once it's lifted, a finger moves it instead of scrolling
  const on = { pointermove: move, pointerup: up, pointercancel: end, blur: ev => { if (ev.target === window) end(); }, keydown: key, contextmenu: still };
  function end() {
    clearTimeout(t); clearInterval(iv); unmark(); document.body.classList.remove('sec-moving');
    if (ghost) ghost.remove(); ghost = null;
    Object.keys(on).forEach(k => removeEventListener(k, on[k], true)); box.removeEventListener('touchmove', still);
  }
  Object.keys(on).forEach(k => addEventListener(k, on[k], true)); box.addEventListener('touchmove', still, { passive: false });
}
// tell the page which section you're on
function sendSec(scroll) {
  const b = S.sec && blockById(S.sec), all = B.project.blocks;
  stPost({ rkSec: b && !b.hidden ? { id: b.id, name: b.label, first: all[0] === b, last: all[all.length - 1] === b, scroll: !!scroll } : null });
}
function pickSec(id, scroll) {
  S.sec = id;
  document.querySelectorAll('#wsSections .sec-item').forEach(li => {
    const on = li.dataset.sec === id, b = li.querySelector('.sec-pick');
    li.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  if (S.look !== 'edit') { S.secScroll = scroll; setLook('edit'); }
  else if (S.live) sendSec(scroll);
  else S.secScroll = scroll;   // the page is still loading: it's told as soon as it's ready
}
// bring the picked section into view in the list (only the list scrolls)
function showSec() {
  const pane = $('wsSections'), li = pane && pane.querySelector('.sec-item.on'); if (!li || pane.hidden) return;
  const p = pane.getBoundingClientRect(), r = li.getBoundingClientRect();
  if (r.top < p.top + 8) pane.scrollTop += r.top - p.top - 8; else if (r.bottom > p.bottom - 8) pane.scrollTop += r.bottom - p.bottom + 8;
}
function secDo(id, what) {
  const all = B.project.blocks, b = id && blockById(id), i = all.indexOf(b); if (!b) return toast('Show a section first, then add one below it');
  if (what === 'pick') { if (b.hidden) return toast(`“${b.label}” is hidden. Show it first.`); pickSec(id, true); return wsPanel(false); }
  if (what === 'set') { if (b.hidden || typeof renderInsp !== 'function') return; pickSec(id, true); wsPanel(false); S.insp = id; return renderInsp(); }
  if (what === 'add') {
    if (b.hidden) return toast(`“${b.label}” is hidden. Show it first.`);
    if (typeof openGallery === 'function') return openGallery({ scope: id, pos: 'after' });   // gallery.js
    S.swapFor = null; S.addAt = { scope: id, pos: 'after' };
    if (S.look !== 'edit') S.look = 'edit';
    return renderEditorWs();
  }
  const snap = snapshotPage();
  if (what === 'hide') { b.hidden = !b.hidden; if (!b.hidden) S.sec = id; }
  else {
    const j = i + (what === 'up' ? -1 : 1); if (j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j], all[i]]; S.sec = id;
  }
  S.secScroll = what !== 'hide';
  saveProject(); renderStudioPreview();
  toastUndo(what === 'hide' ? `${b.hidden ? 'Hid' : 'Showing'} “${b.label}”` : `Moved “${b.label}” ${what}`, snap);
}

/* ------------------------------------------------------------------ hook into the app */
VIEWS.studio = renderStudio;
