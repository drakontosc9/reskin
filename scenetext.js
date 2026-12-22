/* Words in scenes: what both editors (easyedit.js, motion.js) use to reach text that a normal click or edit misses.

   1. Words laid over a scene. Pages often let clicks pass through them (pointer-events: none), so a click lands on
      the canvas. through(x, y) finds the words you can see at that point.
   2. Words the page's own scripts write: captions that change as you scroll, text split into letters, a second
      language. watch() notices what the page writes, and puts an edit back when the page writes the old words again.
      prepare() changes the words before those scripts run, so their effects still play on the new ones.
   3. Words drawn by code, on a canvas or on a picture that a 3D scene uses. sceneHook() goes first in <head>, lists what
      gets drawn and swaps it on the way.

   through, watch and sceneHook are copied into pages as text, so each one stands alone. */
(() => {
  /* ---------- 1. the words you can see at a point ---------- */
  // textOf: (element) => the element whose words to edit, or null
  function through(x, y, textOf) {
    var D = document, W = window, S = through.sheet;
    // for a moment every element takes clicks, so the browser's own hit test sees the ones that let them pass
    if (!S) { S = through.sheet = new CSSStyleSheet(); S.replaceSync('*{pointer-events:auto!important}'); }
    var was = [].slice.call(D.adoptedStyleSheets), list;
    try { D.adoptedStyleSheets = was.concat(S); list = D.elementsFromPoint(x, y); } finally { D.adoptedStyleSheets = was; }
    for (var i = 0; i < list.length; i++) {
      var el = list[i], o = 1, cs = W.getComputedStyle(el);
      if (el === D.body || el === D.documentElement) return null;
      if (el.closest('[data-ee-ui],[data-rk-ui]')) continue;
      for (var n = el; n && o > 0.15; n = n.parentElement) o *= +W.getComputedStyle(n).opacity;
      if (o <= 0.15 || cs.visibility === 'hidden') continue;
      var t = textOf(el);
      if (t) return t;
      // the page's own cursor sits right where the click is
      if (cs.pointerEvents === 'none' && el.offsetWidth <= 160 && el.offsetHeight <= 160) continue;
      // something solid: whatever is under it can't be seen
      if (/^(img|video|iframe)$/i.test(el.localName)) return null;
      if (el.localName === 'canvas') { if (W.__rkScene && W.__rkScene.solid(el)) return null; continue; }
      var a = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor), p = a ? a[1].split(/[,/]/) : [];
      if (cs.backgroundImage !== 'none' || p.length === 3 || p.length === 4 && parseFloat(p[3]) > 0.9) return null;
    }
    return null;
  }

  // a word cut into letters or a line cut into words: edit the whole of it, not the one piece that was clicked
  function whole(el) {
    for (var i = 0; i < 3 && el; i++) {
      var p = el.parentElement, t = el.textContent.trim(), k = p && p.children;
      if (!p || p === document.body || k.length < 3 || k.length > 200 || t.length > 24) break;
      var lone = [].every.call(k, function (c) { return /^(span|i|b|em|strong|div)$/.test(c.localName) && c.textContent.trim().length <= 24 && !c.querySelector('a,button,img,input'); });
      // letters stand close together, on one line. A calendar or a keypad doesn't.
      var em = parseFloat(getComputedStyle(el).fontSize) * .5, close = [].every.call(k, function (c, j) { if (!j) return true; var a = k[j - 1].getBoundingClientRect(), b = c.getBoundingClientRect(); return b.top >= a.bottom - 2 || Math.abs(b.left - a.right) < em; });
      var letters = lone && close && /[^\d\s]{2}/.test(p.textContent.replace(/\s/g, '')) && [].filter.call(k, function (c) { return c.textContent.trim().length <= 2; }).length >= k.length * .7;
      var words = lone && i > 0 && /^inline/.test(getComputedStyle(el).display);
      if (!letters && !words) break;
      el = p;
    }
    return el;
  }

  /* ---------- 2. words the page's scripts write ---------- */
  // get(): the word edits now, as { path, was, text, html }. put(edit, el) writes one. busy(): the element being typed in.
  function watch(get, put, busy, onWrite) {
    var seen = new WeakMap(), norm = function (t) { return String(t).replace(/\s+/g, ' ').trim(); };
    var at = function (p) { try { return document.querySelector(p); } catch (e) { return null; } };
    // a text is settled once it has stood still for a moment; letters that scramble on the way don't count
    var settled = function (el) {
      var s = seen.get(el), out = s ? Object.keys(s.texts) : [], now = norm(el.textContent);
      if (out.indexOf(now) < 0) out.push(now);
      return out;
    };
    var note = function (el, before) {
      var now = performance.now(), s = seen.get(el);
      if (!s) { s = { texts: Object.create(null), at: [], text: before }; seen.set(el, s); }
      var last = s.at[s.at.length - 1];
      if (s.text && (last == null || now - last > 400) && Object.keys(s.texts).length < 20) s.texts[s.text] = 1;
      s.text = norm(el.textContent); s.at.push(now); if (s.at.length > 12) s.at.shift();
    };
    var tries = new WeakMap();   // a page that insists on its own words wins after a few goes, or the two would take turns forever
    var may = function (el) { var now = performance.now(), t = (tries.get(el) || []).filter(function (x) { return now - x < 2000; }); if (t.length >= 8) return false; t.push(now); tries.set(el, t); return true; };
    var fix = function () {
      var b = busy && busy();
      var all = get(); all.forEach(function (o, i) {
        if (all.some(function (x, j) { return j > i && x.path === o.path && x.was === o.was && x.slot === o.slot; })) return;   // typed over again since
        if (!o.was || norm(o.was) === norm(o.text)) return;
        var el = at(o.path);
        if (el && el !== b && norm(el.textContent) === norm(o.was) && may(el)) put(o, el);
      });
    };
    var mo = new MutationObserver(function (records) {
      var done = new Set();
      records.forEach(function (r) {
        var el = r.type === 'characterData' ? r.target.parentElement : r.target;
        if (!el || el.nodeType !== 1 || el === document.body || done.has(el)) return;
        if (r.type === 'childList' && ![].some.call(r.addedNodes, function (n) { return n.nodeType === 3 || n.nodeType === 1 && !n.hasAttribute('data-ee-ui'); })) return;
        done.add(el);
        if (!onWrite) return;
        note(el, r.type === 'characterData' ? norm(r.oldValue || '') : norm([].map.call(r.removedNodes, function (n) { return n.textContent; }).join('')));
        onWrite(el);
      });
      if (done.size) { fix(); mo.takeRecords(); }
    });
    mo.observe(document.body, { childList: true, characterData: true, characterDataOldValue: true, subtree: true });
    fix();
    return {
      // rewritten many times in the last second: a readout, not words
      live: function (el) { var s = seen.get(el), now = performance.now(); return !!s && s.at.filter(function (t) { return now - t < 1000; }).length >= 4; },
      settled: settled,
      written: function (el) { return seen.has(el); },
      skip: function () { mo.takeRecords(); },
    };
  }

  /* ---------- 3. words drawn by code ---------- */
  // swaps: [[was, now], …]
  function sceneHook(swaps) {
    var W = window, map = new Map(swaps), back = new Map(), items = new Map(), solid = new WeakSet();
    if (W.__rkScene) { swaps.forEach(function (s) { W.__rkScene.set(s[0], s[1]); }); return; }
    var worth = function (t) { return t.trim().length > 1 && /[^\s\d.,:;%+\-–—/×x*()<>=[\]{}#|]/.test(t); };
    [W.CanvasRenderingContext2D, W.OffscreenCanvasRenderingContext2D].forEach(function (C) {
      if (C) ['fillText', 'strokeText', 'measureText'].forEach(function (m) {
        var real = C.prototype[m]; if (typeof real !== 'function') return;
        C.prototype[m] = function (t) {
          var a = [].slice.call(arguments), was = String(t), now = map.has(was) ? map.get(was) : was; a[0] = now;
          var lk = !this.__rkOwn && W.__rkScene.lookFor && W.__rkScene.lookFor(this.canvas), font0 = lk && (lk.font || lk.weight) ? this.font : null;
          if (font0) this.font = W.__rkScene.restyle(font0, lk);
          if (m !== 'measureText' && !this.__rkOwn && worth(was) && (items.has(was) || items.size < 200)) {
            // where it lands on the canvas, so a click can find it
            var f = /(\d+(?:\.\d+)?)px/.exec(this.font), h = f ? +f[1] : 10, w = 0;
            try { w = C.prototype.measureText.real.call(this, now).width; } catch (e) {}
            var x = +a[1] || 0, y = +a[2] || 0, al = this.textAlign, bl = this.textBaseline, M = this.getTransform();
            if (al === 'center') x -= w / 2; else if (al === 'right' || al === 'end') x -= w;
            if (bl === 'middle') y -= h / 2; else if (bl !== 'top' && bl !== 'hanging') y -= h * .85;
            var xs = [], ys = [];
            [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(function (p) { xs.push(M.a * p[0] + M.c * p[1] + M.e); ys.push(M.b * p[0] + M.d * p[1] + M.f); });
            var seen = items.get(was); items.set(was, { n: seen ? seen.n + 1 : 1, was: was, canvas: this.canvas, at: performance.now(), box: [Math.min.apply(0, xs), Math.min.apply(0, ys), Math.max.apply(0, xs), Math.max.apply(0, ys)] });
          }
          var out = real.apply(this, a); if (font0) this.font = font0; return out;
        };
        C.prototype[m].real = real;
      });
    });
    var ctx = W.HTMLCanvasElement && W.HTMLCanvasElement.prototype.getContext;
    if (ctx) W.HTMLCanvasElement.prototype.getContext = function (type, opt) { if (opt && opt.alpha === false) solid.add(this); return ctx.apply(this, arguments); };
    W.__rkScene = {
      set: function (was, now) { if (was === now) map.delete(was); else map.set(was, now); },
      get: function (was) { return map.has(was) ? map.get(was) : was; },
      drawnAt: function (was) { var i = items.get(was); return i ? i.at : 0; },
      once: function (was) { var i = items.get(was); return !!i && i.n < 4; },   // not part of a moving picture: it won't be drawn again by itself
      solid: function (c) { return solid.has(c); },
      list: function () { var out = []; items.forEach(function (i) { out.push([i.was, W.__rkScene.get(i.was)]); }); return out; },
      // the words drawn at a point of the window, latest first
      pick: function (x, y) {
        var hit = null;
        items.forEach(function (i) {
          var c = i.canvas; if (!c || !c.getBoundingClientRect || !c.isConnected) return;
          var r = c.getBoundingClientRect(), px = (x - r.left) * c.width / r.width, py = (y - r.top) * c.height / r.height, b = i.box;
          if (px >= b[0] && px <= b[2] && py >= b[1] && py <= b[3] && (!hit || i.at > hit.at)) hit = i;
        });
        if (!hit) return null;
        var q = hit.canvas.getBoundingClientRect(), kx = q.width / hit.canvas.width, ky = q.height / hit.canvas.height;
        return { was: hit.was, now: W.__rkScene.get(hit.was), box: [q.left + hit.box[0] * kx, q.top + hit.box[1] * ky, q.left + hit.box[2] * kx, q.top + hit.box[3] * ky] };
      },
    };
  }
  /* ---------- changing words before the page's scripts run ---------- */
  const norm = t => String(t).replace(/\s+/g, ' ').trim();
  const reEsc = c => c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  // a string in script source that says exactly these words, however it's quoted or escaped
  function literalRe(words) {
    const hex = (pre, n, w) => { const h = n.toString(16).padStart(w, '0'), H = h.toUpperCase(); return '\\\\' + pre + (h === H ? h : '(?:' + h + '|' + H + ')'); };
    const one = c => /\s/.test(c) ? '(?:\\s|\\\\n|\\\\t|\\\\u00a0|\\\\xa0)+'
      : '(?:' + [reEsc(c), /['"`]/.test(c) ? '\\\\' + c : '', hex('u', c.charCodeAt(0), 4), c.charCodeAt(0) < 256 ? hex('x', c.charCodeAt(0), 2) : ''].filter(Boolean).join('|') + ')';
    return new RegExp('(["\'`])' + norm(words).split('').map(one).join('') + '\\1', 'g');
  }
  const literal = (q, words) => q + words.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029').replace(/</g, '\\x3c')
    .replace(/["'`]|\$(?=\{)/g, '\\$&') + q;   // every kind of quote: these words may sit inside a longer string
  const parses = code => { try { new Function(code); return true; } catch (e) { return false; } };   // read, never run
  const CODE = /(<script\b(?![^>]*\ssrc\s*=)(?![^>]*\btype\s*=\s*["']?(?!module\b|text\/javascript|application\/javascript))(?![^>]*\sdata-(?:rk|easy|ee)-)[^>]*>)([\s\S]*?)(<\/script>)/gi;
  // edits marked deep: words that a script splits into pieces or scrambles. Only whole sentences: one word could be a name in the code.
  function prepare(html, ops) {
    const deep = ops.filter(o => o && o.t === 'html' && o.deep && o.was && /\S\s+\S/.test(norm(o.was)) && norm(o.was).length >= 8);
    if (!deep.length) return html;
    const again = /__NEXT_DATA__|self\.__next_f|data-reactroot|__NUXT__|data-server-rendered|data-sveltekit/i.test(html);   // a framework checks the markup against its own copy
    for (const o of deep) {
      const was = norm(o.was), re = literalRe(was);
      html = html.replace(CODE, (m, a, code, z) => { const now = code.replace(re, (m0, q) => literal(q, o.text)); return now === code || !/module/i.test(a) && !parses(now) && parses(code) ? m : a + now + z; });
      if (again) continue;
      // the same words in the markup, between two tags
      const t = was.split(' ').map(w => reEsc(esc(w)).replace(/&quot;|&#39;/g, c => '(?:' + c + '|' + (c === '&quot;' ? '"' : "'") + ')')).join('\\s+');
      let n = 0; const mark = new RegExp('(>\\s*)' + t + '(?=\\s*</)', 'g');
      html.replace(mark, () => { n++; return ''; });
      if (n === 1) html = html.replace(mark, (m, a) => a + esc(o.text));
    }
    return html;
  }
  window.sceneText = { through, whole, watch, sceneHook, prepare, literalRe };
})();
