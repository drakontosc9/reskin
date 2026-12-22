/* Easy editor tab: open a page, click words to type over them, click a picture to swap it, move, copy or hide whole
   sections, change the page's colours and fonts, then download it. Needs app.js (VIEWS, NO_SITE_VIEWS, MODAL_HOOKS)
   and engine.js (esc, safeUrl, injectHeadStart, jsonForScript, SRCDOC_SHIM).

   The page runs as itself, scripts and all, in a frame with sandbox="allow-scripts" and no allow-same-origin, so its
   scenes, loaders and rotating words work while you edit and it can't reach Reskin. A small agent (agent() below) is
   added to the page: it draws the outlines and the section bar, makes the words you click typeable, and reports back
   with postMessage. Only plain data crosses.

   Every change is an edit (an "op": { t, path, … }) kept in a list. Undo drops the last one and reloads the page with
   the rest. apply() replays the list: in the editor, and in the download. A page with no scripts downloads with the
   edits written into its markup; a page with scripts downloads as it was, plus apply() and the list, so its own
   scripts start as before and the edits land on top.

   Adding a group to the side panel (for example scene or cursor controls):
     easyEditor.addGroup({ id, title, render(box, api), select(info, api) })
   render runs each time a page opens, select each time the selection changes (info: what the agent reported, or null).
   api: { selected, act(op), status(text) }. act sends an edit to the page and keeps it, so Undo and the draft see it.
   Ops it understands: css { path, prop, value }, attr { path, name, value }, html { path, html }, img { path, url },
   hide / copy { path }, move { path, ref, after }, swap { from, to }, fonts { head, body }, title { v }, desc { v }. The scene ones (scene, word3, drawn) are scenepanel.js's: apply() leaves them alone.
   An html op also carries what the words said before (was). only: the page swaps other words into the same place, so the
   edit belongs to those words alone. deep: a script splits or scrambles the words, so they're changed before it runs.
   scenetext.js has the parts that deal with words over and inside scenes. */
(() => {
  const DRAFT_DB = 'reskin-easy-editor';
  const SAFE_FONTS = [['Georgia', 'Georgia, serif'], ['Times', '"Times New Roman", Times, serif'], ['Palatino', 'Palatino, "Palatino Linotype", "Book Antiqua", serif'],
    ['Arial', 'Arial, Helvetica, sans-serif'], ['Verdana', 'Verdana, Geneva, sans-serif'], ['Trebuchet', '"Trebuchet MS", Tahoma, sans-serif'],
    ['System', 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'], ['Courier', '"Courier New", Courier, monospace'], ['Impact', 'Impact, "Arial Black", sans-serif']];

  const E = { frame: null, src: '', name: '', from: '', ops: [], fut: [], info: null, ready: false, saveT: 0, device: 'desktop', preview: false,
    groups: [], palette: [], fonts: [], scroll: 0, token: '', changedAt: 0, sentAt: 0, notedAt: 0 };

  VIEW_BANNERS.edit = ['Easy editor', 'Click any words to type over them, or a picture to swap it. Move, copy or hide whole sections, then download your page.'];
  NO_SITE_VIEWS.add('edit');

  /* ---------- apply: replays edits on a document. Stringified into pages, so it must stay self-contained. ---------- */
  function apply(doc, ops, again, found) {
    // found: the elements the first pass edited. The second pass uses them, since a later move or copy changes what a path points to
    // again: a second pass after the page's scripts ran; only edits that are safe to repeat
    var REPEAT = { css: 1, attr: 1, html: 1, img: 1, hide: 1, swap: 1, fonts: 1, title: 1, desc: 1 };
    var q = function (p) { try { return p ? doc.querySelector(p) : null; } catch (e) { return null; } };
    var rgb = function (c) { var m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(c || ''); if (!m) return null; var a = m[4] == null ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4]; return a < 0.98 ? null : [+m[1], +m[2], +m[3]]; };
    var hex = function (h) { var m = /^#?([0-9a-f]{6})$/i.exec(h || ''); return m ? [0, 2, 4].map(function (i) { return parseInt(m[1].slice(i, i + 2), 16); }) : null; };
    var win = doc.defaultView, norm = function (t) { return String(t).replace(/\s+/g, ' ').trim(); };
    for (var k = 0; k < ops.length; k++) {
      var o = ops[k];
      if (!o || again && !REPEAT[o.t]) continue;
      if (o.t === 'html' && o.was != null && ops.some(function (x, j) { return j > k && x && x.t === 'html' && x.path === o.path && x.was === o.was; })) continue;   // typed over again since
      try {
        if (o.t === 'fonts') {
          var st = doc.querySelector('style[data-ee-fonts]');
          if (!o.head && !o.body) { if (st) st.remove(); continue; }
          if (!st) { st = doc.createElement('style'); st.setAttribute('data-ee-fonts', ''); (doc.head || doc.documentElement).appendChild(st); }
          var H = 'h1,h2,h3,h4,h5,h6,h1 *,h2 *,h3 *,h4 *,h5 *,h6 *';
          st.textContent = (o.body ? 'body,body *:not(i):not([class*=icon]):not([class*=Icon]):not([class*=material]):not([class*=fa-]){font-family:' + o.body + '!important}' : '') + (o.head ? H + '{font-family:' + o.head + '!important}' : '');
          continue;
        }
        if (o.t === 'title') { doc.title = o.v; continue; }
        if (o.t === 'desc') { var md = doc.querySelector('meta[name="description" i]'); if (!md) { md = doc.createElement('meta'); md.setAttribute('name', 'description'); (doc.head || doc.documentElement).appendChild(md); } md.setAttribute('content', o.v); continue; }
        if (o.t === 'swap') {
          var a = hex(o.from); if (!a || !hex(o.to)) continue;
          var rgbRe = new RegExp('rgba?\\(\\s*' + a.join('\\s*,\\s*') + '\\s*(,\\s*1(\\.0+)?\\s*)?\\)', 'gi');
          var f = o.from.toLowerCase(), sh = f[1] === f[2] && f[3] === f[4] && f[5] === f[6] ? '#' + f[1] + f[3] + f[5] : null;
          var hexRe = new RegExp(f + '(?![0-9a-f])' + (sh ? '|' + sh + '(?![0-9a-f])' : ''), 'gi');
          var fix = function (t) { return t.replace(/([:,\s(]|^)(#[0-9a-f]{3,8})(?![0-9a-f])/gi, function (m0, pre, h) { return pre + h.replace(hexRe, o.to); }).replace(rgbRe, o.to); };
          doc.querySelectorAll('style:not([data-ee-ui])').forEach(function (s) { var t = fix(s.textContent); if (t !== s.textContent) s.textContent = t; });
          doc.querySelectorAll('[style]').forEach(function (el) { var v = el.getAttribute('style'), t = fix(v); if (t !== v) el.setAttribute('style', t); });
          if (win && doc.body) {
            var old = 'rgb(' + a.join(', ') + ')', props = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'fill', 'stroke'], todo = [];
            [doc.documentElement, doc.body].concat([].slice.call(doc.body.querySelectorAll('*'), 0, 8000)).forEach(function (el) {
              if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(el.tagName) || el.closest('[data-ee-ui]')) return;
              var cs = win.getComputedStyle(el); props.forEach(function (p) { if (cs.getPropertyValue(p) === old) todo.push([el, p]); });
            });
            todo.forEach(function (x) { x[0].style.setProperty(x[1], o.to, 'important'); });
          }
          continue;
        }
        var el = found && found[k] && found[k].isConnected ? found[k] : q(o.path); if (!el) continue;
        if (found) found[k] = el;
        if (o.t === 'css') el.style.setProperty(o.prop, o.value, 'important');
        else if (o.t === 'attr') el.setAttribute(o.name, o.value);
        else if (o.t === 'html') {
          if (o.only && norm(el.textContent) !== norm(o.was) || o.deep && norm(el.textContent) === norm(o.text)) continue;
          var br = (o.html.match(/<br\b/gi) || []).length; if (el.textContent !== o.text || el.getElementsByTagName('br').length !== br) el.innerHTML = o.html;   // a script that split the words into spans keeps them
        }
        else if (o.t === 'img') {
          if (el.localName === 'img') {
            ['srcset', 'data-srcset', 'sizes'].forEach(function (n) { el.removeAttribute(n); });
            var pic = el.closest('picture'); if (pic) pic.querySelectorAll('source').forEach(function (s) { s.removeAttribute('srcset'); });
            if (el.getAttribute('src') !== o.url) el.setAttribute('src', o.url);
            if (el.hasAttribute('data-src')) el.setAttribute('data-src', o.url);
            el.loading = 'eager';
          } else el.style.setProperty('background-image', 'url("' + o.url + '")', 'important');
        }
        else if (o.t === 'hide') el.style.setProperty('display', 'none', 'important');
        else if (o.t === 'copy') { var c = el.cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); }); el.after(c); }
        else if (o.t === 'move') { var ref = q(o.ref); if (ref && ref !== el) { if (o.after) ref.after(el); else ref.before(el); } }
      } catch (e) {}
    }
  }
  // the download's copy: replays the edits once the page is read, and the safe ones again after its scripts ran
  function runtime(apply, ops, watch) {
    var found = [];
    apply(document, ops, false, found);
    var again = function () { apply(document, ops, true, found); };
    if (document.readyState !== 'complete') addEventListener('load', function () { again(); setTimeout(again, 1500); }, { once: true }); else setTimeout(again, 500);
    if (watch) watch(function () { return ops; }, function (o) { apply(document, [o], true); });   // when the page writes the old words again
  }

  /* ---------- the agent: runs inside the page. Stringified, so self-contained; it gets apply() as its first argument. ---------- */
  function agent(apply, ops, opt, watch, through, whole) {
    var D = document, W = window, edit = !opt.preview, sel = null, kind = null, hov = null, hovSec = null, before = '', found = [], was = '', live = false, typed = false, W2 = null, word = null;
    var norm = function (t) { return String(t).replace(/\s+/g, ' ').trim(); };
    ops = ops.slice();   // kept up to date, so an edit goes back in when the page writes the old words again
    var TEXT_SEL = 'h1,h2,h3,h4,h5,h6,p,li,a,button,blockquote,figcaption,label,td,th,dt,dd,summary,cite,small,q';
    var SKIP = /^(SCRIPT|STYLE|TEMPLATE|LINK|META|NOSCRIPT|BR|HR|BASE|TITLE|HEAD)$/;
    var send = function (d) { d.ee = opt.token; parent.postMessage(d, '*'); };
    apply(D, ops, false, found);
    // the editor's own marks: outlines, and a bar over the section under the pointer (in a shadow root, so page CSS can't reach it)
    var st = D.createElement('style'); st.setAttribute('data-ee-ui', '');
    st.textContent = 'html{overscroll-behavior:contain}html.ee-edit [data-ee-hover]{outline:2px dashed rgba(255,91,55,.8)!important;outline-offset:2px!important;cursor:pointer!important}' +
      'html.ee-edit [data-ee-on]{outline:2px solid #ff5b37!important;outline-offset:2px!important}html.ee-edit [data-ee-sec]{outline:2px solid rgba(60,140,255,.9)!important;outline-offset:-2px!important}' +
      'html.ee-edit [data-ee-on]{pointer-events:auto!important}html.ee-edit [contenteditable]{cursor:text!important;caret-color:#ff5b37;-webkit-user-select:text!important;user-select:text!important}';
    (D.head || D.documentElement).appendChild(st);
    var host = D.createElement('div'); host.setAttribute('data-ee-ui', ''); host.style.cssText = 'position:fixed;z-index:2147483647;top:0;left:0;display:none';
    var sh = host.attachShadow({ mode: 'closed' });
    sh.innerHTML = '<style>div{display:flex;gap:2px;background:#151413;color:#fff;border-radius:10px;padding:3px;box-shadow:0 6px 20px rgba(0,0,0,.35);font:500 12.5px/1 system-ui,sans-serif}' +
      'button{all:unset;cursor:pointer;height:30px;padding:0 9px;border-radius:7px;display:inline-flex;align-items:center;gap:6px}button:hover{background:rgba(255,255,255,.15)}button[disabled]{opacity:.35;pointer-events:none}button:focus-visible{outline:2px solid #ff5b37}</style>' +
      '<div role="toolbar" aria-label="Section"><button data-op="pick">Section</button><button data-op="up" aria-label="Move up" title="Move up">↑</button><button data-op="down" aria-label="Move down" title="Move down">↓</button><button data-op="copy" title="Duplicate">Copy</button><button data-op="hide" title="Hide this section">Hide</button></div>';
    sh.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && hovSec) secOp(b.dataset.op, hovSec); e.stopPropagation(); });
    var mark = D.createElement('div'); mark.setAttribute('data-ee-ui', '');   // a frame round words that aren't elements
    var frameWord = function (w, on) { var b = w && w.box; if (!b) { if (!word) mark.style.display = 'none'; return; } mark.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:2px ' + (on ? 'solid #ff5b37' : 'dashed rgba(255,91,55,.8)') + ';left:' + (b[0] - 5) + 'px;top:' + (b[1] - 5) + 'px;width:' + (b[2] - b[0] + 6) + 'px;height:' + (b[3] - b[1] + 6) + 'px'; if (!mark.isConnected) D.body.appendChild(mark); };
    var mount = function () { if (D.body && !host.isConnected) D.body.appendChild(host); };
    mount();
    D.documentElement.classList.toggle('ee-edit', edit);

    var pathOf = function (el) {
      if (el === D.body) return 'body'; if (el === D.documentElement) return 'html';
      var p = '';
      for (var n = el; n && n !== D.body; n = n.parentElement) {
        if (!n.parentElement || !/^[a-z][a-z0-9-]*$/i.test(n.localName)) return null;
        p = '>' + n.localName + ':nth-child(' + ([].indexOf.call(n.parentElement.children, n) + 1) + ')' + p;
      }
      return n === D.body ? 'body' + p : null;
    };
    var ui = function (el) { return el && el.closest && el.closest('[data-ee-ui]'); };
    var own = function (el) { return [].some.call(el.childNodes, function (n) { return n.nodeType === 3 && n.data.trim(); }); };
    var textOf = function (el) { var t = textAt(el); return t && whole(t); };
    var textAt = function (el) {
      for (var n = el; n && n !== D.body; n = n.parentElement) { if (n.closest('svg') && n.localName !== 'svg') continue; if (n.matches(TEXT_SEL) && n.textContent.trim()) return n; }
      return el !== D.body && own(el) ? el : null;
    };
    var picOf = function (el) {
      if (el.localName === 'img') return el;
      var pic = el.closest('picture'); if (pic) return pic.querySelector('img');
      if (el.localName === 'video') return null;
      return null;
    };
    var shown = function (el) { if (SKIP.test(el.tagName) || ui(el)) return false; var r = el.getBoundingClientRect(); return r.height > 8 && r.width > 8; };
    var secRoot = function () { var r = D.body; for (var i = 0; i < 8; i++) { var k = [].filter.call(r.children, shown); if (k.length === 1 && k[0].children.length) r = k[0]; else break; } return r; };
    var secOf = function (el) { var root = secRoot(); for (var n = el; n; n = n.parentElement) if (n.parentElement === root) return shown(n) ? n : null; return null; };
    var secs = function () { return [].filter.call(secRoot().children, shown); };
    var hex = function (c) { var m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(c || ''); if (!m) return null; var a = m[4] == null ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4]; if (a < 0.98) return null; return '#' + [m[1], m[2], m[3]].map(function (v) { return (+v).toString(16).padStart(2, '0'); }).join(''); };

    var MARKS = ['data-ee-on', 'data-ee-sec', 'data-ee-hover'];
    var clean = function (el) { var c = el.cloneNode(true); MARKS.concat('contenteditable').forEach(function (a) { c.removeAttribute(a); c.querySelectorAll('[' + a + ']').forEach(function (n) { n.removeAttribute(a); }); }); return c; };
    function info() {
      if (kind === 'word') return { kind: 'word', word: word };
      if (!sel || !sel.isConnected) return null;
      var cs = getComputedStyle(sel), d = { kind: kind, path: pathOf(sel), live: live };
      if (kind === 'text') {
        var a = sel.closest('a');
        d.color = hex(cs.color) || '#000000'; d.size = Math.round(parseFloat(cs.fontSize)); d.bold = +cs.fontWeight >= 600; d.italic = cs.fontStyle === 'italic'; d.align = cs.textAlign;
        if (a) { d.href = a.getAttribute('href') || ''; d.link = pathOf(a); }
      } else if (kind === 'picture') { d.src = (sel.currentSrc || sel.src || '').slice(0, 400000); d.alt = sel.getAttribute('alt') || ''; d.fit = cs.objectFit; }
      else if (kind === 'section') {
        var all = secs(); d.index = all.indexOf(sel); d.count = all.length; d.bg = hex(cs.backgroundColor);
        d.title = ((sel.querySelector('h1,h2,h3') || {}).textContent || sel.getAttribute('aria-label') || sel.id || sel.localName).trim().slice(0, 60);
        d.tag = sel.localName;
      }
      return d;
    }
    function hover(el) { if (hov === el) return; if (hov) hov.removeAttribute('data-ee-hover'); hov = el && el !== sel ? el : null; if (hov) hov.setAttribute('data-ee-hover', ''); }
    function endTyping() {
      if (!sel || kind !== 'text' || !sel.hasAttribute('contenteditable')) return;
      var c = clean(sel), html = c.innerHTML;
      if (html === before) return;
      before = html;
      var p = typed && pathOf(sel); typed = false; if (!p) return;
      var o = { t: 'html', path: p, html: html, text: c.textContent, was: was };
      if (flags.only) o.only = 1; if (flags.deep) o.deep = 1;
      ops.push(o); if (ops.length > 1) { var l = ops[ops.length - 2]; if (l.t === 'html' && l.path === p && l.was === was) ops.splice(ops.length - 2, 1); }
      send({ op: o });
    }
    // how the page treats these words: only = it puts other words in the same place, deep = a script splits or scrambles them
    var flags = {};
    function readWords(el) {
      was = norm(el.textContent); live = !!W2 && W2.live(el);
      var kids = el.children, cut = kids.length > 2 && [].every.call(kids, function (n) { return /^(span|div|i|b)$/.test(n.localName); });
      flags = { only: !!W2 && W2.settled(el).length > 1, deep: cut || !!W2 && W2.written(el) };
      if (flags.deep) flags.deep = [].filter.call(D.querySelectorAll(TEXT_SEL + ',span,div'), function (n) { return n.childElementCount < 200 && n.textContent.length < was.length * 2 + 20 && norm(n.textContent) === was && !n.contains(el) && !el.contains(n); }).length === 0;
    }
    function select(el, k, name) {
      endTyping();
      if (sel) { sel.removeAttribute('data-ee-on'); sel.removeAttribute('data-ee-sec'); if (sel._eeCe) { sel.removeAttribute('contenteditable'); sel._eeCe = null; } }
      sel = el && el.isConnected ? el : null; kind = sel ? k : null; live = false; typed = false;
      word = null; if (k === 'word') { kind = k; word = name; }
      mark.style.display = 'none';
      if (sel) {
        hover(null);
        sel.setAttribute(k === 'section' ? 'data-ee-sec' : 'data-ee-on', '');
        if (k === 'text') readWords(sel);
        if (k === 'text' && !live && !sel.isContentEditable) {
          try { sel.contentEditable = 'plaintext-only'; } catch (e) {}
          if (sel.contentEditable !== 'plaintext-only') sel.contentEditable = 'true';
          sel._eeCe = 1;
          sel.focus({ preventScroll: true });
        }
        if (k === 'text') before = clean(sel).innerHTML;
        if (k === 'section') hovSec = sel;
      }
      bar(); send({ sel: info() });
    }
    function caret(e) {
      var r = D.caretRangeFromPoint ? D.caretRangeFromPoint(e.clientX, e.clientY) : null, s = W.getSelection();
      if (!r && D.caretPositionFromPoint) { var p = D.caretPositionFromPoint(e.clientX, e.clientY); if (p) { r = D.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); } }
      if (r && s) { s.removeAllRanges(); s.addRange(r); }
    }
    function bar() {
      var s = kind === 'section' ? sel : hovSec;
      if (!edit || !s || !s.isConnected) { host.style.display = 'none'; return; }
      hovSec = s; mount();
      var r = s.getBoundingClientRect(), vh = innerHeight;
      if (r.bottom < 30 || r.top > vh - 30 || r.height < 44) { host.style.display = 'none'; return; }
      host.style.display = 'block';
      host.style.top = Math.min(Math.max(r.top + 8, 8), vh - 44) + 'px';
      host.style.left = 'auto'; host.style.right = Math.max(8, D.documentElement.clientWidth - r.right + 8) + 'px';
      var all = secs(), i = all.indexOf(s), btns = sh.querySelectorAll('button');
      btns[1].disabled = i <= 0; btns[2].disabled = i < 0 || i >= all.length - 1;
    }
    function secOp(op, s) {
      if (op === 'pick') return select(s, 'section');
      var all = secs(), i = all.indexOf(s), o = null, p = pathOf(s);
      if (!p) return;
      if (op === 'up' && i > 0) o = { t: 'move', path: p, ref: pathOf(all[i - 1]), after: false };
      else if (op === 'down' && i >= 0 && i < all.length - 1) o = { t: 'move', path: p, ref: pathOf(all[i + 1]), after: true };
      else if (op === 'copy') o = { t: 'copy', path: p };
      else if (op === 'hide') o = { t: 'hide', path: p };
      if (!o) return;
      if (sel && s.contains(sel) && sel !== s) select(null);
      s.removeAttribute('data-ee-sec'); s.removeAttribute('data-ee-hover');
      apply(D, [o], false); send({ op: o });
      if (op === 'hide') { select(null); hovSec = null; }
      else { if (sel === s) s.setAttribute('data-ee-sec', ''); s.scrollIntoView({ block: 'nearest' }); }
      bar(); send({ sel: info() });
    }

    // clicks pick things while editing; in Preview the page is yours to use
    W.addEventListener('click', function (e) {
      if (!edit || ui(e.target)) return;
      var t = e.target.nodeType === 1 ? e.target : e.target.parentElement; if (!t) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (t.isContentEditable && sel && sel.contains(t)) return;
      var p = picOf(t); if (p) return select(p, 'picture');
      var x = textOf(t) || through(e.clientX, e.clientY, textOf); if (x) { select(x, 'text'); caret(e); return; }
      var wd = W.__rkScene && W.__rkScene.pickWord && W.__rkScene.pickWord(e.clientX, e.clientY); if (wd) { select(null, 'word', wd); return frameWord(wd, true); }
      var s = secOf(t); select(s, s ? 'section' : null);
    }, true);
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'auxclick', 'contextmenu', 'submit', 'dragstart'].forEach(function (n) {
      W.addEventListener(n, function (e) { if (!edit || ui(e.target)) return; if (e.target.isContentEditable && n !== 'submit' && n !== 'dragstart') { e.stopPropagation(); return; } if (n === 'submit' || n === 'dragstart') e.preventDefault(); e.stopImmediatePropagation(); }, true);
    });
    W.addEventListener('pointerover', function (e) {
      if (!edit) return; var t = e.target.nodeType === 1 ? e.target : null;
      if (!t || ui(t) || t === D.body || t === D.documentElement) return hover(null);
      var x = picOf(t) || textOf(t); hover(x);
      if (x) e.stopImmediatePropagation();   // words hold still while you edit: no scramble or letter effect under the pointer
      var s = secOf(t); if (s !== hovSec && !(kind === 'section')) { hovSec = s; bar(); }
    }, true);
    ['mouseover', 'pointerenter', 'mouseenter'].forEach(function (n) {
      W.addEventListener(n, function (e) { var t = e.target; if (edit && t && t.nodeType === 1 && !ui(t) && textOf(t)) e.stopImmediatePropagation(); }, true);
    });
    // words that let the pointer pass through show up as you move over them too
    var moveT = 0;
    W.addEventListener('pointermove', function (e) {
      var t = e.target; if (!edit || !t || t.nodeType !== 1 || ui(t) || e.timeStamp - moveT < 80) return;
      moveT = e.timeStamp; if (picOf(t) || textOf(t)) { if (!word) mark.style.display = 'none'; return; }
      var x = through(e.clientX, e.clientY, textOf); hover(x);
      if (!word) frameWord(!x && W.__rkScene && W.__rkScene.pickWord ? W.__rkScene.pickWord(e.clientX, e.clientY) : null);
    }, true);
    W.addEventListener('scroll', function () { bar(); mark.style.display = 'none'; clearTimeout(W.__eeSc); W.__eeSc = setTimeout(function () { send({ scroll: scrollY }); }, 200); }, true);
    W.addEventListener('resize', bar);
    // typing: the page's own key handlers don't see it
    W.addEventListener('input', function (e) { if (sel && sel.contains(e.target)) { typed = true; endTyping(); if (W2) W2.skip(); } }, true);
    W.addEventListener('paste', function (e) { if (!sel || !sel.isContentEditable) return; e.preventDefault(); D.execCommand('insertText', false, (e.clipboardData && e.clipboardData.getData('text/plain')) || ''); }, true);
    W.addEventListener('keydown', function (e) {
      if (!edit) return;
      var inText = sel && sel.isContentEditable && sel.contains(e.target), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (inText) {
        e.stopImmediatePropagation();
        if (e.key === 'Escape') { e.preventDefault(); var s = secOf(sel); select(s, s ? 'section' : null); }
        else if (e.key === 'Enter' && !e.shiftKey && /^(H[1-6]|A|BUTTON|LABEL|SUMMARY|DT|TH|TD|SMALL|CITE|Q)$/.test(sel.tagName)) { e.preventDefault(); select(null); }
        else if (e.key === 'Enter') {   // a real <br>: a typed newline would vanish once the box stops being editable
          e.preventDefault(); var g = W.getSelection(); if (!g.rangeCount) return;
          var r = g.getRangeAt(0), br = D.createElement('br'); r.deleteContents(); r.insertNode(br);
          if (!br.nextSibling || br.nextSibling.nodeType === 3 && !br.nextSibling.data) br.after(D.createElement('br'));
          r.setStartAfter(br); r.collapse(true); g.removeAllRanges(); g.addRange(r); typed = true; endTyping(); if (W2) W2.skip();
        }
        else if (e.key === ' ' && sel.closest('button,summary')) { e.preventDefault(); D.execCommand('insertText', false, ' '); }   // Space would press the button instead of typing
        return;
      }
      var mine = e.target === D.body || e.target === D.documentElement || !e.target.closest('input,textarea,select,[contenteditable]');
      if (!mine) return;
      if (mod && k === 'z') { e.preventDefault(); e.stopImmediatePropagation(); send({ key: e.shiftKey ? 'redo' : 'undo' }); }
      else if (mod && k === 'y') { e.preventDefault(); e.stopImmediatePropagation(); send({ key: 'redo' }); }
      else if (e.key === 'Escape') { e.stopImmediatePropagation(); if (kind === 'text' || kind === 'picture') { var s2 = secOf(sel); select(s2, s2 ? 'section' : null); } else select(null); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && kind === 'section') { e.preventDefault(); e.stopImmediatePropagation(); secOp('hide', sel); }
    }, true);

    // what the editor asks for
    W.addEventListener('message', function (e) {
      if (e.source !== parent || !e.data || e.data.ee !== opt.token) return;
      var d = e.data;
      if (d.op) { endTyping(); ops.push(d.op); apply(D, [d.op], false);
       if (d.op.t === 'hide' && sel) select(null); send({ sel: info() }); if (d.op.t === 'swap' || d.op.t === 'fonts') look(); }
      if ('preview' in d) { edit = !d.preview; D.documentElement.classList.toggle('ee-edit', edit); if (!edit) { select(null); hover(null); } bar(); }
      if (d.deselect) select(null);
      if (d.section && sel) { var s = kind === 'section' ? sel : secOf(sel); if (d.section === 'pick') select(s, s ? 'section' : null); else if (s) secOp(d.section, s); }
      if (d.flush) { endTyping(); send({ flushed: 1 }); }
      if (d.look) look();
    });
    // the page's main colours and fonts, for the side panel
    function look() {
      var score = {}, fonts = [], seen = {};
      var add = function (c, n) { var h = hex(c); if (h) score[h] = (score[h] || 0) + n; };
      var els = [D.documentElement, D.body].concat([].slice.call(D.body.querySelectorAll('*'), 0, 5000));
      els.forEach(function (el) {
        if (SKIP.test(el.tagName) || ui(el)) return;
        var cs = getComputedStyle(el), r = el.getBoundingClientRect(), area = r.width * r.height;
        if (!area && el !== D.documentElement) return;
        add(cs.backgroundColor, Math.sqrt(area) / 4);
        if (own(el)) { add(cs.color, 6); var f = cs.fontFamily, n = f.split(',')[0].trim().replace(/^["']|["']$/g, ''); if (n && !seen[n] && fonts.length < 8) { seen[n] = 1; fonts.push([n, f]); } }
        if (parseFloat(cs.borderTopWidth) > 0) add(cs.borderTopColor, 2);
      });
      send({ look: { palette: Object.keys(score).sort(function (a, b) { return score[b] - score[a]; }).slice(0, 10), fonts: fonts } });
    }
    // the page wrote into the words you're typing in: go on from what it says now
    W2 = watch(function () { return ops; }, function (o) { apply(D, [o], true); }, function () { return kind === 'text' ? sel : null; }, function (el) {
      if (kind !== 'text' || !sel || !(el === sel || sel.contains(el))) return;
      var now = norm(sel.textContent), mine = ops[ops.length - 1];
      if (mine && mine.t === 'html' && mine.was === was && now === was && norm(mine.text) !== was) { sel.innerHTML = mine.html; W2.skip(); }
      else if (now !== was) readWords(sel);
      before = clean(sel).innerHTML;
    });
    var ready = function () { mount(); if (opt.scroll) scrollTo(0, opt.scroll); send({ ready: 1 }); setTimeout(look, 300); };
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', ready, { once: true }); else ready();
    addEventListener('load', function () { apply(D, ops, true, found); if (W2) W2.skip(); mount(); if (opt.scroll) scrollTo(0, opt.scroll); look(); }, { once: true });
  }

  /* ---------- export ---------- */
  const hasScripts = html => /<script\b(?![^>]*\btype\s*=\s*["']?(application\/(ld\+)?json|text\/(template|x-template|html)|importmap)\b)/i.test(html);
  // a colour change can be written into the markup only if the page writes that colour out; a linked stylesheet, a colour
  // name or hsl() is found only by looking at the page as it's drawn, so those changes go along as a script
  function unwritten(html, ops) {
    return ops.filter(o => o.t === 'swap').some(o => {
      const h = String(o.from).slice(1), rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join('\\s*,\\s*');
      const short = h[0] === h[1] && h[2] === h[3] && h[4] === h[5] ? '|#' + h[0] + h[2] + h[4] + '(?![0-9a-f])' : '';
      const name = /^ffffff$/i.test(h) ? 'white' : /^000000$/.test(h) ? 'black' : '';
      return /<link\b[^>]*stylesheet/i.test(html) || name && new RegExp(':\\s*' + name + '\\b', 'i').test(html) || !new RegExp('#' + h + short + '|rgba?\\(\\s*' + rgb, 'i').test(html);
    });
  }
  function exportHtml() {
    const ops = E.ops;
    if (!ops.length) return E.src;
    const doc = new DOMParser().parseFromString(E.src, 'text/html');
    const dt = /^\s*(<!doctype[^>]*>)/i.exec(E.src);
    const live = hasScripts(E.src);
    if (!live && !unwritten(E.src, ops)) { apply(doc, ops, false); return (dt ? dt[1] : '<!DOCTYPE html>') + '\n' + doc.documentElement.outerHTML; }
    // a page with scripts: its markup stays as it was (so they start the same), apart from the title and description.
    // A page without them that needs the script for a colour gets the same.
    apply(doc, ops.filter(o => o.t === 'title' || o.t === 'desc'), false);
    const s = doc.createElement('script'); s.setAttribute('data-easy-edits', '');
    s.textContent = '(' + runtime + ')(' + apply + ',' + jsonForScript(ops) + (ops.some(o => o.t === 'html' && o.was) ? ',' + sceneText.watch : '') + ')';
    (doc.body || doc.documentElement).appendChild(s);
    return prepared((dt ? dt[1] : '<!DOCTYPE html>') + '\n' + doc.documentElement.outerHTML, ops, false);
  }
  // before the page's own scripts: the hook for words drawn by code, and words those scripts go on to split or scramble
  function prepared(html, ops, editing) {
    html = sceneText.prepare(html, ops);
    return injectHeadStart(html, sceneTag(ops, editing));
  }

  /* ---------- the draft: your last page and its edits, kept in this browser ---------- */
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
  function queueDraft() { clearTimeout(E.saveT); E.saveT = setTimeout(saveDraft, 1000); }
  function saveDraft() {
    clearTimeout(E.saveT); E.saveT = 0;
    if (!E.frame) return;
    const d = { name: E.name, from: E.from, src: E.src, ops: E.ops, at: Date.now() };
    workNow();
    draftOp('readwrite', s => s.put(d, 'last')).then(() => { status('Saved in this browser. Download when you want the file.'); E.unsaved = false; workNow(); }).catch(() => { E.unsaved = true; workNow(); status('Couldn’t keep a copy in this browser. Download to keep your changes.'); });
  }

  /* ---------- edits ---------- */
  const send = d => { if (E.frame && E.frame.contentWindow) E.frame.contentWindow.postMessage(Object.assign({ ee: E.token }, d), '*'); };
  // more typing in the same words. The same place can hold other words later (a caption that changes as you scroll): that's a new edit.
  const sameWords = (last, op) => { const n = t => String(t).replace(/\s+/g, ' ').trim(); if (last.was == null || op.was == null || last.was === op.was) return true; if (n(last.text) !== op.was) return false; op.was = last.was; return true; };
  // keep an edit the page already made (typing, the section bar)
  function keep(op, label) {
    const last = E.ops[E.ops.length - 1];
    // typing in the same words again replaces the last edit, and so does dragging a colour picker
    if (last && last.path === op.path && last.t === op.t && (op.t === 'html' && sameWords(last, op) || op.t === 'css' && last.prop === op.prop || op.t === 'attr' && last.name === op.name)) E.ops[E.ops.length - 1] = op;
    else E.ops.push(op);
    E.fut = []; E.changedAt = Date.now(); syncUndo(); queueDraft();
    if (label) status(label);
  }
  // make an edit from the panel: send it to the page and keep it
  function act(op, label) { send({ op }); keep(op, label); }
  function reload() { mount(); }
  function undo() {
    if (!E.ops.length) return;
    E.fut.push(E.ops.pop()); E.changedAt = Date.now(); syncUndo(); queueDraft(); status('Undone'); reload();
  }
  function redo() {
    if (!E.fut.length) return;
    const op = E.fut.pop(); E.ops.push(op); E.changedAt = Date.now(); syncUndo(); queueDraft(); status('Redone'); send({ op });
    if (/^(move|copy|scene|word3|drawn)$/.test(op.t)) reload();
  }
  function syncUndo() { const u = $('eeUndo'), r = $('eeRedo'); if (u) u.disabled = !E.ops.length; if (r) r.disabled = !E.fut.length; }

  addEventListener('message', e => { if (E.frame && e.source === E.frame.contentWindow && e.data && e.data.rkScene && scene) scene.message(e.data); });
  addEventListener('message', e => {
    if (!E.frame || e.source !== E.frame.contentWindow || !e.data || e.data.ee !== E.token) return;
    const d = e.data;
    if (d.ready) { E.ready = true; $('eeLoading')?.setAttribute('hidden', ''); }
    if (d.op) keep(d.op, { move: 'Section moved', copy: 'Section copied', hide: 'Section hidden. Undo brings it back.', html: 'Words changed' }[d.op.t]);
    if ('sel' in d) {
      const at = document.activeElement, picking = at && at.type === 'color' && $('eeSel')?.contains(at) && E.info && d.sel && E.info.path === d.sel.path;
      if (!picking) { E.info = d.sel; renderSelected(); }   // rebuilding the panel would shut an open colour picker
      for (const g of E.groups) if (g.select) try { g.select(E.info, api); } catch (err) { console.error(err); }
    }
    if (d.look) { E.palette = d.look.palette || []; E.fonts = d.look.fonts || []; renderGroups(); }
    if (d.scroll != null) E.scroll = d.scroll;
    if (d.key === 'undo') undo(); else if (d.key === 'redo') redo();
  });

  /* ---------- opening a page ---------- */
  function open(html, o = {}) {
    if (E.saveT) saveDraft();
    html = String(html || '');
    if (o.base && !/<base\b/i.test(html)) html = injectHeadStart(html, '<base href="' + esc(o.base) + '">');
    if (!/<(html|head|body)[\s>]/i.test(html)) html = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>' + html + '</body></html>';
    const had = takeScene(html); html = had.html;   // a page downloaded from here before: its scene edits go on being edits
    E.src = html; E.name = o.name || 'My page'; E.from = o.from || ''; E.ops = had.ops.concat(o.ops || []); E.fut = []; E.info = null; E.scroll = 0;
    E.preview = false; E.palette = []; E.fonts = []; E.unsaved = false; E.changedAt = E.ops.length ? Date.now() : 0;
    renderEditor(); mount();
    $('eeName').textContent = E.name;
    status('Click any words to type, or a picture to swap it. Preview lets you use the page.');
  }
  // (re)loads the page with its edits. A fresh token each time, so an old frame's messages are ignored.
  function mount() {
    E.token = 'ee' + crypto.getRandomValues(new Uint32Array(2)).join('');
    E.ready = false; E.info = null;
    const opt = { token: E.token, preview: E.preview, scroll: E.scroll };
    let html = injectPreviewCss(E.src);
    if (hasScripts(E.src)) html = prepared(html, E.ops, true);
    if (hasScripts(E.src) && typeof SRCDOC_SHIM === 'string') html = injectHeadStart(html, SRCDOC_SHIM);
    html = injectEnd(html, '<script data-ee-ui>(' + agent + ')(' + apply + ',' + jsonForScript(E.ops) + ',' + jsonForScript(opt) + ',' + sceneText.watch + ',' + sceneText.through + ',' + sceneText.whole + ')<\/script>');
    const f = E.frame = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');   // the page runs, in its own origin: it can't reach Reskin
    f.title = 'Your page, ready to edit';
    f.srcdoc = html;
    const load = $('eeLoading'); if (load) load.hidden = false;
    clearTimeout(E.loadT); E.loadT = setTimeout(() => { if (!E.ready) $('eeLoading')?.setAttribute('hidden', ''); }, 15000);
    $('eeCanvas').replaceChildren(f);
    if (scene) scene.clear();
    renderSelected();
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
        <button type="button" class="ghost" id="eeStudio" title="Make this page your site, and restyle it in Studio">Use in Studio</button>
        <button type="button" class="primary" id="eeDl">Download</button>
      </div>
      <div class="ee-body">
        <div class="ee-stage"><div class="ee-canvas" id="eeCanvas"></div><div class="ee-loading" id="eeLoading" role="status" hidden><span></span>Loading your page…</div></div>
        <aside class="ee-panel" id="eePanel" aria-label="Edit this page">
          <section class="ee-grp" id="eeSel"></section>
          <div id="eeGroups"></div>
        </aside>
      </div>
      <p class="ee-status" id="eeStatus" role="status"></p>
    </div>`;
    $('eeOpen').onclick = closePage;
    $('eeUndo').onclick = undo; $('eeRedo').onclick = redo;
    $('eeDl').onclick = download;
    $('eeStudio').onclick = toStudio;
    $('eeDevice').onclick = e => { const b = e.target.closest('button'); if (!b) return; E.device = b.dataset.d; segOn($('eeDevice'), b); $('eeCanvas').classList.toggle('phone', E.device === 'phone'); };
    $('eeMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; E.preview = b.dataset.m === 'preview'; segOn($('eeMode'), b); send({ preview: E.preview }); $('eePanel').classList.toggle('dim', E.preview); status(E.preview ? 'Preview: click, scroll and play with the page. Switch back to Edit to change it.' : 'Click any words to type, or a picture to swap it.'); };
    $('eeCanvas').classList.toggle('phone', E.device === 'phone');
    segOn($('eeDevice'), $('eeDevice').querySelector('[data-d=' + E.device + ']'));
    syncUndo(); renderSelected();
  }
  const segOn = (seg, b) => seg.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  function closePage() { if (E.saveT) saveDraft(); E.frame = null; renderPicker(); }
  const fileName = () => (E.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-page') + '.html';
  function download() {
    if (!E.frame) return;
    const blob = new Blob([exportHtml()], { type: 'text/html' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName(); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status('Downloaded. Open the file in any browser, or put it on your host.');
  }
  // Studio restyles your site: this page, with your edits, becomes the site in Explore's box
  function toStudio() {
    if (!E.frame) return;
    if (E.saveT) saveDraft();
    if (docked()) closeModal();   // a template waiting in Studio makes way
    E.sentAt = Date.now();
    if (E.from !== 'mine') $('base').value = '';   // another site's link must not resolve this page's pictures
    const html = exportHtml();
    // A page that runs its own code (a 3D scene, words that change language, menus) would lose all of that if Studio
    // rebuilt it in a new style, so it opens in Studio as it is. New styles are one click away if you want them.
    if (hasScripts(E.src) && typeof openInStudio === 'function') {
      const s = { id: newId(), name: E.name || fileName(), live: true, originalPage: html, fromEasy: true };
      openInStudio(s, 'From the Easy editor, running as it is · Kept until you close this tab. Download to keep it.');
      pushToast({ key: 'ee-studio', text: `“${s.name}” is in Studio as it is, with its own code running.`, ms: 9000,
        more: [{ label: 'Make new styles from it', short: 'New styles', run: () => restyle(html) }] });
      return;
    }
    restyle(html);
  }
  // Studio's styles: the page becomes your site and is rebuilt in each style. Its scripts don't come along.
  function restyle(html) {
    $('src').value = html; state.srcName = fileName(); state.srcAssets = new Map(); state.srcKey = null;
    const info = $('srcInfo'); if (info) info.hidden = true;
    toast(hasScripts(E.src) ? 'Making styles from your page. Styles are rebuilt without its own code, so 3D scenes and scripted parts won’t come along.' : 'Your page is now your site. Making styles for it…', hasScripts(E.src) ? 6000 : 2200);
    generate();
  }

  /* ---------- Selected: what you clicked ---------- */
  const field = (label, control, cls = '') => `<label class="ee-f ${cls}"><span>${label}</span>${control}</label>`;
  const okColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#000000';
  function renderSelected() {
    const box = $('eeSel'); if (!box) return;
    const d = E.info, k = d && d.kind;
    if (k === 'word' && d.word) {
      const w = d.word;
      box.innerHTML = `<h4>Words in the scene</h4><p class="ee-hint">${w.t === 'word3' && w.n > 1 ? `Made of ${+w.n} separate pieces. Type the whole word and each piece gets its letter.` : 'The page’s code draws these. Change them here.'}</p><div class="ee-grid">${field('Words', `<input type="text" id="eeWord" maxlength="200" value="${esc(w.now)}">`, 'span2')}</div>`;
      $('eeWord').onchange = e => scene.setWord(w, e.target.value);
      $('eeWord').focus({ preventScroll: true }); $('eeWord').select();
      return;
    }
    if (!d || !d.path) {
      box.innerHTML = `<h4>Selected</h4><p class="ee-hint">${E.frame ? 'Click words on the page to type over them. Click a picture to swap it. Click a gap to pick its whole section. Use Preview to click through intros and menus.' : ''}</p>`;
      return;
    }
    const p = d.path;
    if (k === 'text') {
      box.innerHTML = `<h4>Words</h4><p class="ee-hint">${d.live ? 'The page keeps rewriting this while it runs, like a live number, so it can’t be typed over. You can still change how it looks.' : 'Type on the page to change them. Enter on a heading or button finishes.'}</p>
        <div class="ee-grid">
          ${field('Colour', `<input type="color" id="eeTColor" value="${okColor(d.color)}">`)}
          ${field('Size', `<span class="ee-step"><button type="button" class="ghost" data-size="-1" aria-label="Smaller">A−</button><output id="eeTSize">${+d.size || 16}px</output><button type="button" class="ghost" data-size="1" aria-label="Bigger">A+</button></span>`)}
          <div class="seg span2" id="eeTStyle" role="group" aria-label="Style">
            <button type="button" data-s="b" aria-pressed="${!!d.bold}" class="${d.bold ? 'on' : ''}"><b>B</b></button>
            <button type="button" data-s="i" aria-pressed="${!!d.italic}" class="${d.italic ? 'on' : ''}"><i>I</i></button>
            <button type="button" data-s="left" aria-label="Align left">Left</button><button type="button" data-s="center" aria-label="Centre">Centre</button><button type="button" data-s="right" aria-label="Align right">Right</button>
          </div>
          ${d.link ? field('Link goes to', `<input type="text" id="eeHref" value="${esc(d.href)}" placeholder="https://… or #section" spellcheck="false">`, 'span2') : ''}
        </div>
        <div class="ee-acts"><button type="button" class="ghost" id="eeUp">Select its section</button></div>`;
      $('eeTColor').oninput = e => act({ t: 'css', path: p, prop: 'color', value: e.target.value });
      $('eeTColor').onchange = () => status('Colour changed');
      box.querySelectorAll('[data-size]').forEach(b => b.onclick = () => {
        const now = parseInt($('eeTSize').textContent) || 16, next = Math.max(8, Math.round(now * (b.dataset.size > 0 ? 1.12 : 1 / 1.12)));
        $('eeTSize').textContent = next + 'px'; act({ t: 'css', path: p, prop: 'font-size', value: next + 'px' }, 'Size changed');
      });
      $('eeTStyle').onclick = e => {
        const b = e.target.closest('button'); if (!b) return; const s = b.dataset.s;
        if (s === 'b') { d.bold = !d.bold; act({ t: 'css', path: p, prop: 'font-weight', value: d.bold ? '700' : '400' }, 'Style changed'); }
        else if (s === 'i') { d.italic = !d.italic; act({ t: 'css', path: p, prop: 'font-style', value: d.italic ? 'italic' : 'normal' }, 'Style changed'); }
        else act({ t: 'css', path: p, prop: 'text-align', value: s }, 'Aligned ' + s);
      };
      if (d.link) $('eeHref').onchange = e => {
        const v = e.target.value.trim(), ok = safeUrl(v);
        if (v && !ok) { status('That link can’t be used. Use a web address, an email (mailto:) or #a-section.'); e.target.value = d.href; return; }
        d.href = ok || '#'; act({ t: 'attr', path: d.link, name: 'href', value: d.href }, 'Link changed');
      };
    } else if (k === 'picture') {
      box.innerHTML = `<h4>Picture</h4>
        <div class="ee-thumb"><img alt=""></div>
        <div class="ee-acts"><button type="button" class="primary" id="eePicNew">${ic('image')} Replace picture</button></div>
        <div class="ee-grid">
          ${field('Describe it (for screen readers and search)', `<input type="text" id="eeAlt" value="${esc(d.alt)}">`, 'span2')}
          ${field('Fit', `<select id="eeFit"><option value="">Keep</option><option value="cover">Fill the space</option><option value="contain">Show it all</option></select>`, 'span2')}
        </div>
        <div class="ee-acts"><button type="button" class="ghost" id="eeUp">Select its section</button></div>
        <input type="file" id="eePicFile" accept="image/*" hidden>`;
      const th = box.querySelector('.ee-thumb img'), src = safeUrl(d.src) || (/^data:image\//i.test(d.src || '') ? d.src : '');
      if (src) th.src = src;
      $('eePicNew').onclick = () => $('eePicFile').click();
      $('eePicFile').onchange = async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        try { status('Adding your picture…'); const url = await readPicture(f); d.src = url; th.src = url; act({ t: 'img', path: p, url }, 'Picture replaced'); }
        catch (err) { status(err.message); }
      };
      $('eeAlt').onchange = e => { d.alt = e.target.value; act({ t: 'attr', path: p, name: 'alt', value: e.target.value }, 'Description changed'); };
      $('eeFit').onchange = e => { if (e.target.value) act({ t: 'css', path: p, prop: 'object-fit', value: e.target.value }, 'Fit changed'); };
    } else if (k === 'section') {
      box.innerHTML = `<h4>Section ${+d.index + 1} of ${+d.count}</h4><p class="ee-hint">${esc(d.title)}</p>
        <div class="ee-acts wrap">
          <button type="button" class="ghost" data-op="up" ${d.index <= 0 ? 'disabled' : ''}>${ic('arrow-up')} Move up</button>
          <button type="button" class="ghost" data-op="down" ${d.index >= d.count - 1 ? 'disabled' : ''}>${ic('arrow-down')} Move down</button>
          <button type="button" class="ghost" data-op="copy">${ic('copy')} Duplicate</button>
          <button type="button" class="ghost danger" data-op="hide">${ic('eye-off')} Hide</button>
        </div>
        <div class="ee-grid">${field('Background', `<input type="color" id="eeSecBg" value="${d.bg ? okColor(d.bg) : '#ffffff'}">`)}
          ${field('Space above and below', `<select id="eeSecPad"><option value="">Keep</option><option value="24px">Small</option><option value="64px">Medium</option><option value="120px">Large</option></select>`)}</div>`;
      box.querySelectorAll('[data-op]').forEach(b => b.onclick = () => send({ section: b.dataset.op }));
      $('eeSecBg').oninput = e => act({ t: 'css', path: p, prop: 'background-color', value: e.target.value });
      $('eeSecBg').onchange = () => status('Background changed');
      $('eeSecPad').onchange = e => { const v = e.target.value; if (!v) return; act({ t: 'css', path: p, prop: 'padding-top', value: v }); act({ t: 'css', path: p, prop: 'padding-bottom', value: v }, 'Spacing changed'); };
    }
    const up = $('eeUp'); if (up) up.onclick = () => send({ section: 'pick' });
  }

  /* ---------- pictures ---------- */
  // a big photo is shrunk so the page stays light: at most 2000px wide, as JPEG (PNG keeps its kind)
  function readPicture(file) {
    return new Promise((ok, no) => {
      if (!/^image\/(png|jpe?g|webp|gif|avif)$/.test(file.type)) return no(new Error('That isn’t a picture Reskin can use (PNG, JPEG, WebP, GIF or AVIF)'));
      if (file.size > 25 * 1024 * 1024) return no(new Error('That picture is over 25 MB'));
      const fr = new FileReader();
      fr.onerror = () => no(new Error('Couldn’t read that picture'));
      fr.onload = () => {
        const url = fr.result;
        if (file.size < 600 * 1024 || /gif/.test(file.type)) return ok(url);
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

  /* ---------- the panel's groups: Colours, Fonts, Page, and any added by other files ---------- */
  const api = { get selected() { return E.info; }, act: (op, label) => act(op, label), status: t => status(t) };
  function addGroup(g) { if (!g || !g.id || E.groups.some(x => x.id === g.id)) return; E.groups.push(g); if (E.frame) renderGroups(); }
  function renderGroups() {
    const host = $('eeGroups'); if (!host || !E.frame) return;
    const open = {}; host.querySelectorAll('details[data-group]').forEach(d => open[d.dataset.group] = d.open);
    host.replaceChildren();
    for (const g of E.groups) {
      const d = document.createElement('details'); d.className = 'ee-grp'; d.open = g.id in open ? open[g.id] : g.open !== false; d.dataset.group = g.id;
      d.innerHTML = `<summary>${esc(g.title)}</summary><div class="ee-gbody"></div>`;
      host.append(d);
      try { g.render(d.querySelector('.ee-gbody'), api); } catch (err) { console.error(err); d.remove(); }
    }
  }
  const lastOp = t => [...E.ops].reverse().find(o => o.t === t);

  addGroup({ id: 'colours', title: 'Colours', render(box) {
    const list = E.palette.filter(h => /^#[0-9a-f]{6}$/i.test(h));
    box.innerHTML = list.length ? `<p class="ee-hint">The page’s main colours. Change one and it changes everywhere.</p><div class="ee-swatches">${list.map(h => `<label class="ee-sw" title="${h}"><input type="color" value="${h}" data-was="${h}" aria-label="Colour ${h}"><span style="background:${h}"></span></label>`).join('')}</div>`
      : `<p class="ee-hint">Reading the page’s colours…</p>`;
    box.querySelectorAll('input[type=color]').forEach(inp => {
      inp.oninput = e => { e.target.nextElementSibling.style.background = e.target.value; };
      inp.onchange = e => { const was = e.target.dataset.was, to = e.target.value; if (was === to) return; e.target.dataset.was = to; act({ t: 'swap', from: was, to }, 'Colour changed everywhere'); };
    });
  } });

  addGroup({ id: 'fonts', title: 'Fonts', render(box) {
    const cur = lastOp('fonts') || { head: '', body: '' };
    const opts = sel => `<option value="">Keep the page’s</option>` +
      (E.fonts.length ? `<optgroup label="On this page">${E.fonts.map(([n, f]) => `<option value="${esc(f)}" ${f === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>` : '') +
      `<optgroup label="Safe on every computer">${SAFE_FONTS.map(([n, f]) => `<option value="${esc(f)}" ${f === sel ? 'selected' : ''}>${n}</option>`).join('')}</optgroup>`;
    box.innerHTML = `<div class="ee-grid">${field('Headings', `<select id="eeFHead">${opts(cur.head)}</select>`, 'span2')}${field('Everything else', `<select id="eeFBody">${opts(cur.body)}</select>`, 'span2')}</div>`;
    // a font value goes into a style rule, so only names, quotes, commas, spaces and hyphens
    const clean = v => String(v || '').replace(/[^\w\s,"'-]/g, '');
    const go = () => act({ t: 'fonts', head: clean($('eeFHead').value), body: clean($('eeFBody').value) }, 'Fonts changed');
    $('eeFHead').onchange = go; $('eeFBody').onchange = go;
  } });

  addGroup({ id: 'page', title: 'Page details', open: false, render(box) {
    const doc = new DOMParser().parseFromString(E.src, 'text/html'), t = lastOp('title'), dsc = lastOp('desc');
    const title = t ? t.v : doc.title, desc = dsc ? dsc.v : (doc.querySelector('meta[name="description" i]')?.getAttribute('content') || '');
    box.innerHTML = `<div class="ee-grid">${field('Title in the browser tab', `<input type="text" id="eeTitle" value="${esc(title)}">`, 'span2')}
      ${field('Description for search results', `<textarea id="eeDesc" rows="3">${esc(desc)}</textarea>`, 'span2')}</div>`;
    $('eeTitle').onchange = e => act({ t: 'title', v: e.target.value }, 'Title changed');
    $('eeDesc').onchange = e => act({ t: 'desc', v: e.target.value }, 'Description changed');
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
        <button type="button" class="ee-card" id="eeDraft" hidden><span class="ee-ic">${ic('history')}</span><b id="eeDraftName">Carry on editing</b><small id="eeDraftWhen"></small></button>
        <button type="button" class="ee-card" id="eeFileBtn"><span class="ee-ic">${ic('import')}</span><b>Open an HTML file</b><small>A page from your computer, saved pages too. It stays in this browser.</small></button>
        <button type="button" class="ee-card" id="eeMine" ${mine ? '' : 'hidden'}><span class="ee-ic">${ic('file')}</span><b>My site</b><small>The page you linked or dropped in on Explore</small></button>
        <button type="button" class="ee-card" id="eeStudioPage" hidden><span class="ee-ic">${ic('layout-grid')}</span><b id="eeStudioName">My Studio page</b><small>Your site in the style you picked in Studio, to fine-tune by hand</small></button>
        <button type="button" class="ee-card" id="eeStarter"><span class="ee-ic">${ic('plus')}</span><b>A simple starter page</b><small>A small business page to make your own</small></button>
      </div>
      ${styles.length ? `<h3 class="ee-sub">Or one of your styles</h3><div class="ee-styles">${styles.map((s, i) => `<button type="button" class="ee-style" data-i="${i}"><span class="sw">${[s.pal.bg, s.pal.surface, s.pal.accent, s.pal.text].map(c => `<i style="background:${esc(c)}"></i>`).join('')}</span><b>${esc(s.name)}</b><small>${esc(s.label || '')}${s.live ? ' · animated' : ''}</small></button>`).join('')}</div>`
        : `<p class="ee-hint">Styles you make in Explore show up here too.</p>`}
    </div>`;
    $('eeMine').onclick = () => open(state.srcPrep, { name: state.model?.brand || 'My site', from: 'mine', base: state.base });
    $('eeFileBtn').onclick = pickFile;
    if (state.model && typeof B !== 'undefined' && B.project && B.project.style) {
      $('eeStudioPage').hidden = false; $('eeStudioName').textContent = 'My Studio page: ' + (B.project.name || state.model.brand || 'your site');
      $('eeStudioPage').onclick = () => { try { open(composeDoc({}), { name: (B.project.name || 'My site') + ' (from Studio)', from: 'studio', base: state.base }); } catch (e) { console.error(e); toast('Your Studio page couldn’t be opened here'); } };
    }
    $('eeStarter').onclick = () => open(STARTER, { name: 'Fern & Field', from: 'starter' });
    v.querySelectorAll('.ee-style').forEach(b => b.onclick = () => openStyle(styles[+b.dataset.i]));
    const d = await readDraft();
    if (d && (d.src || d.html) && view().querySelector('#eeDraft')) {
      $('eeDraft').hidden = false; $('eeDraftName').textContent = 'Carry on: ' + d.name;
      $('eeDraftWhen').textContent = 'Last changed ' + new Date(d.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
      $('eeDraft').onclick = () => open(d.src || d.html, { name: d.name, from: d.from, ops: d.ops || [] });
    }
  }
  // one file picker for the Easy editor and the Templates tab's "Your own HTML file"
  const fileInput = document.createElement('input');
  fileInput.type = 'file'; fileInput.accept = '.html,.htm,text/html'; fileInput.hidden = true; document.body.append(fileInput);
  fileInput.onchange = () => {
    const f = fileInput.files[0]; fileInput.value = ''; if (!f) return;
    if (f.size > 30 * 1024 * 1024) { toast('That file is over 30 MB'); return; }
    f.text().then(t => { if (state.view !== 'edit') setView('edit'); open(t, { name: f.name.replace(/\.html?$/i, ''), from: 'file' }); });
  };
  function pickFile() { fileInput.click(); }
  async function openStyle(s) {
    try {
      // a saved style needs your site read first
      if (!state.model && !s.originalPage) {
        if (!$('src').value.trim()) return toast('Link to your site or drop in its HTML first');
        busy('Reading your site…'); if (!await loadSource()) return;
      }
      busy('Opening ' + s.name + '…'); await restoreDesign(s); open(renderPage(viewModel(), s, { base: state.base }), { name: s.name, from: 'style' }); }
    catch (e) { console.error(e); toast('That style couldn’t be opened here'); }
    finally { busy(null); }
  }

  VIEWS.edit = () => { if (!E.frame) renderPicker(); };
  addEventListener('keydown', e => {
    if (state.view !== 'edit' || !E.frame || e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
    const k = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); }
  });
  addEventListener('pagehide', () => { if (E.saveT) saveDraft(); });

  /* ---------- one current page: what you're working on, where, and whether it's kept, in the header on every tab ---------- */
  const now = document.createElement('div');
  now.className = 'work-now'; now.id = 'workNow'; now.setAttribute('role', 'status'); now.hidden = true;
  $('tabs').after(now);
  const docked = () => { const m = $('modal'); return m && m.classList.contains('docked') && !m.hidden; };
  function workNow() {
    const v = state.view; let where = '', name = '', kept = '';
    if (v === 'edit' && E.frame) { where = 'Easy editor'; name = E.name; kept = E.saveT ? 'Saving…' : E.unsaved ? 'Not saved · Download to keep it' : E.ops.length ? 'Saved in this browser' : 'No changes yet'; }
    else if (v === 'studio' && docked() && state.current) { where = state.current.fromEasy ? 'Studio' : 'Template'; name = state.current.name; kept = 'Kept until you close this tab · Download to keep it'; }
    else if (v === 'studio' && state.model && typeof B !== 'undefined' && B.project) { where = 'Studio'; name = B.project.name || state.model.brand || 'Your site'; kept = 'Saved in this browser'; }
    now.hidden = !where;
    const html = where ? `<b>${esc(where)}</b><span>${esc(name)}</span><small>${esc(kept)}</small>` : '';
    if (where && now.innerHTML !== html) { now.innerHTML = html; now.title = `${where}: ${name}. ${kept}`; }
  }
  // Studio restyles your site from Explore's box; Easy editor changes that Studio doesn't have yet are offered, not lost
  function studioNote() {
    if (state.view !== 'studio' || !E.frame || !E.ops.length || (docked() && !(state.current && state.current.fromEasy)) || E.changedAt <= Math.max(E.sentAt || 0, E.notedAt || 0)) return;
    E.notedAt = E.changedAt;
    pushToast({ key: 'ee-studio', ms: 14000, text: `“${E.name}” has changes in the Easy editor that Studio doesn’t have yet.`,
      more: [{ label: 'Bring them into Studio', short: 'Bring them in', run: toStudio }, { label: 'Back to the Easy editor', short: 'Easy editor', run: () => setView('edit') }] });
  }
  {
    const sv = setView;
    setView = async function () { const r = await sv.apply(this, arguments); workNow(); studioNote(); return r; };
  }
  setInterval(() => { if (!document.hidden) workNow(); }, 1500);

  // the full preview gets "Easy edit": the same page, in this tab
  const btn = document.createElement('button');
  btn.className = 'ghost'; btn.id = 'eeFromModal'; btn.textContent = 'Easy edit'; btn.title = 'Open this page in the Easy editor';
  $('mVar').before(btn);
  btn.onclick = () => { const s = state.current; if (!s) return; closeModal(); setView('edit').then(() => openStyle(s)); };
  MODAL_HOOKS.push(() => { const s = state.current; btn.hidden = !s || !!s._built || !!s.story || !!s._tgt; });

  // the Scene group (scenepanel.js): variants, props and the words inside a scene
  let scene = null;
  function setScene(make) {
    scene = make({ ops: () => E.ops, act: keep, reload, send: d => E.frame?.contentWindow?.postMessage(d, '*') });
    addGroup({ id: 'scene', title: 'Scene', render(box) { if (!hasScripts(E.src)) return box.closest('details').remove(); box.append(scene.el); scene.draw(); } });
    E.groups.unshift(E.groups.pop());
  }
  window.easyEditor = { addGroup, open, pickFile, scene: setScene };
  // tests reach the pure parts through this
  window.__easyEditTest = { apply, hasScripts, runtime, unwritten };
})();
