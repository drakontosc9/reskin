/* Reskin — "Something isn't right".
   Finds layout problems (off the page, cut off, spilling out, overlapping, not lined up, hard to read) and fixes them.
   Right-click anything in Studio and say what's wrong with it, or check the whole page at three screen sizes.

   Nothing is guessed: every possible fix is tried on the page for a moment and measured. It's only offered if the
   problem is gone and nothing near it got worse. Making room comes first, then whatever moves the least. A fix is an ordinary edit
   (studio.js), so it's saved, undone and downloaded like any other: mode 'style' for your page, e.inner for a part of a
   component.

   __rkFix runs inside your page and inside each component. The rest is the app's side. Needs studio.js. */

// H: addr(el) → how to find it again (or null) · find(addr) · area(el) → the section it's in · post(message)
function __rkFix(H) {
  var D = document, W = function () { return D.documentElement.clientWidth; };
  var CS = function (el) { return getComputedStyle(el); };
  var txt = function (el) { return (el.textContent || '').replace(/\s+/g, ' ').trim(); };
  var ownWords = function (el) { for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true; return false; };
  var isUi = function (el) { return !!el.closest('[data-rk-ui]'); };
  var SKIP = /^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT|BR|HR|OPTION|IFRAME|CANVAS|VIDEO)$/i;
  function seen(el) {
    if (SKIP.test(el.tagName) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || isUi(el) || el.closest('[aria-hidden="true"]')) return false;
    var r = el.getBoundingClientRect(), s = CS(el);
    return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && +s.opacity > 0.05;
  }
  // on the move for ever, on purpose (a marquee)
  function moving(el) { for (var x = el; x && x !== D.body; x = x.parentElement) { var s = CS(x); if (s.animationName !== 'none' && /infinite/.test(s.animationIterationCount)) return true; } return false; }
  // something around it cuts it off, or scrolls, sideways
  function heldIn(el) { for (var x = el.parentElement; x && x !== D.body; x = x.parentElement) if (CS(x).overflowX !== 'visible') return true; return false; }
  function pinned(el) { for (var x = el; x && x !== D.body; x = x.parentElement) if (/fixed|sticky/.test(CS(x).position)) return true; return false; }
  // where its words really are, line by line
  function lines(el, max) {
    var out = [], tw = D.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, g = D.createRange();
    while ((n = tw.nextNode()) && out.length < (max || 60)) {
      if (!n.nodeValue.trim() || SKIP.test(n.parentNode.nodeName) || n.parentNode.closest('[data-rk-ui]')) continue;
      var s = CS(n.parentNode); if (s.visibility === 'hidden' || /absolute|fixed/.test(s.position) && n.parentNode !== el) continue;
      g.selectNodeContents(n); out.push.apply(out, g.getClientRects());
    }
    return out.filter(function (r) { return r.width > 1 && r.height > 1; });
  }
  // how far its words reach past a box; only words that start inside it (a slide waiting its turn is all outside)
  function past(el, b) {
    var most = 0;
    lines(el).forEach(function (r) {
      var inX = r.left < b.right - 1 && r.right > b.left + 1, inY = r.top < b.bottom - 1 && r.bottom > b.top + 1;
      if (inX && inY) most = Math.max(most, r.right - b.right, b.left - r.left, r.bottom - b.bottom - 3, b.top - r.top - 3);   // a line is a little taller than its letters
      else if (inX && r.top >= b.bottom - 1 && r.top < b.bottom + r.height * 3) most = Math.max(most, r.bottom - b.bottom - 3);   // the next lines down
    });
    return most;
  }
  function inView(el, ls) {
    for (var x = el; x && x !== D.body; x = x.parentElement) {
      if (CS(x).overflowY === 'visible' && CS(x).overflowX === 'visible' || CS(x).display === 'inline') continue;
      var b = x.getBoundingClientRect();
      ls = ls.map(function (r) { var o = { left: Math.max(r.left, b.left), right: Math.min(r.right, b.right), top: Math.max(r.top, b.top), bottom: Math.min(r.bottom, b.bottom) }; o.width = o.right - o.left; o.height = o.bottom - o.top; return o; }).filter(function (r) { return r.width > 1 && r.height > 3; });
    }
    return ls;
  }
  // how far it is from what's above and below it
  function gaps(el) {
    var r = el.getBoundingClientRect(), a = el, b = el;
    do a = a.previousElementSibling; while (a && !seen(a));
    do b = b.nextElementSibling; while (b && !seen(b));
    return [a ? r.top - a.getBoundingClientRect().bottom : null, b ? b.getBoundingClientRect().top - r.bottom : null];
  }
  // ---- colours
  var cv = null, memo = {};
  function rgb(c) {
    if (memo[c]) return memo[c];
    if (!cv) { cv = D.createElement('canvas'); cv.width = cv.height = 1; cv = cv.getContext('2d', { willReadFrequently: true }); }
    cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1);
    var d = cv.getImageData(0, 0, 1, 1).data; return (memo[c] = [d[0], d[1], d[2], d[3] / 255]);
  }
  function lum(c) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  // the plain colour behind it; null over a picture or a gradient, where there isn't one
  function behind(el) {
    for (var x = el; x; x = x.parentElement) {
      var s = CS(x), c = rgb(s.backgroundColor);
      if (s.backgroundImage !== 'none' || s.backdropFilter && s.backdropFilter !== 'none' || /text/.test(s.webkitBackgroundClip || '')) return null;
      if (c[3] > 0.95) return c; if (c[3] > 0.05) return null;
      if (/absolute|fixed/.test(s.position)) return null;   // over something that isn't its parent
    }
    return H.inside ? null : [255, 255, 255, 1];   // a see-through component sits on your page's colour
  }
  function reads(el) { var b = behind(el), c = rgb(CS(el).color); return b && c[3] > 0.6 && CS(el).webkitTextFillColor === CS(el).color ? ratio(c, b) : null; }

  // ---- finding problems. Each is { k, el, px, say }
  function scan(root) {
    var out = [], all = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*'), 0, 3000)).filter(function (e) { return e !== D.body && e !== D.documentElement && seen(e); });
    var add = function (k, el, px, say) { if (!out.some(function (i) { return i.k === k && (i.el === el || i.el.contains(el)); })) out.push({ k: k, el: el, px: Math.round(px), say: say }); };
    var w = W(), wide = D.documentElement.scrollWidth > w + 1, texts = [];
    all.forEach(function (el) {
      var r = el.getBoundingClientRect(), s = CS(el), over = Math.max(r.right - w, -r.left);
      if (el.classList.contains('rk-e') || el.closest('.rk-e')) return;   // a component: it checks itself
      if (over > 2 && !H.inside && !pinned(el) && !heldIn(el) && (wide || txt(el) || el.tagName === 'IMG') && !moving(el)) add('off', el, over, 'goes ' + Math.round(over) + 'px off the side of the page');
      var hid = /hidden|clip/.test(s.overflowX + s.overflowY), more = el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 4;
      var meant = s.textOverflow === 'ellipsis' || (s.webkitLineClamp && s.webkitLineClamp !== 'none') || r.width < 4;
      if (more && el.clientWidth && s.display !== 'inline' && !/auto|scroll/.test(s.overflowX + s.overflowY) && !meant && txt(el) && !moving(el)) {
        var edge = past(el, r);
        if (edge > 3) {
          if (hid) add('cut', el, edge, 'has words that are cut off');
          else if (/^(BUTTON|A|INPUT|LABEL)$/.test(el.tagName) || rgb(s.backgroundColor)[3] > 0.1 || parseFloat(s.borderTopWidth) > 0) { if (el.closest('.rk-block') !== el && el.tagName !== 'SECTION') add('spill', el, edge, 'has words that spill out of it'); }
        }
      }
      if (ownWords(el)) {
        if (texts.length < 220 && !pinned(el) && !moving(el)) { var L = inView(el, lines(el, 12)); if (L.length) texts.push({ el: el, l: L }); }
        var c = reads(el); if (c != null && c < 3) add('read', el, 0, 'is hard to read: its words and what’s behind them are too alike');
      }
    });
    // words on top of other words
    for (var i = 0; i < texts.length; i++) for (var j = i + 1; j < texts.length; j++) {
      var a = texts[i], b = texts[j]; if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      var hit = 0;
      a.l.forEach(function (p) { b.l.forEach(function (q) {
        var x = Math.min(p.right, q.right) - Math.max(p.left, q.left), y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top), low = Math.min(p.height, q.height);
        if (x > 4 && y > low * 0.35) hit = Math.max(hit, y);   // lines may touch; letters may not
      }); });
      if (hit) add('over', b.el, hit, 'overlaps “' + txt(a.el).slice(0, 24) + '”');
    }
    // nearly lined up with what's beside it, but not quite
    all.forEach(function (p) {
      var ps = CS(p); if (p.children.length < 2 || p.children.length > 24 || /baseline/.test(ps.alignItems) || !/flex|grid/.test(ps.display) || /column/.test(ps.flexDirection) && /flex/.test(ps.display)) return;
      var kids = Array.prototype.filter.call(p.children, function (k) { var s = CS(k); return seen(k) && !/absolute|fixed|sticky/.test(s.position) && s.transform === 'none' && s.alignSelf !== 'baseline' && !k.classList.contains('rk-e'); })
        .map(function (k) { var r = k.getBoundingClientRect(); return { el: k, t: r.top, b: r.bottom, m: (r.top + r.bottom) / 2, h: r.height, x: r.left }; });
      kids.forEach(function (k) {
        var row = kids.filter(function (o) { return Math.min(o.b, k.b) - Math.max(o.t, k.t) > Math.min(o.h, k.h) * 0.5; }), others = row.filter(function (o) { return o !== k; });
        if (!others.length || row.some(function (o) { return Math.max(o.h, k.h) > Math.min(o.h, k.h) * 1.6; })) return;
        var off = Math.min.apply(null, ['t', 'm', 'b'].map(function (e) { return Math.max.apply(null, others.map(function (o) { return Math.abs(o[e] - k[e]); })); }));
        var rest = others.length > 1 ? Math.min.apply(null, ['t', 'm', 'b'].map(function (e) { var v = others.map(function (o) { return o[e]; }); return Math.max.apply(null, v) - Math.min.apply(null, v); })) : (k === row[row.length - 1] ? 0 : 99);
        if (off > 2.5 && off < 16 && rest < 1.5) add('line', k.el, off, 'is ' + Math.round(off) + 'px out of line with what’s beside it');   // the others agree; it's the odd one out
      });
    });
    return out;
  }

  // ---- possible fixes: each is a list of [element, { property: value }]
  function options(el, k) {
    var s = CS(el), p = el.parentElement, ps = p ? CS(p) : s, fs = parseFloat(s.fontSize), n = function (v) { return parseFloat(v) || 0; }, px = function (v) { return Math.round(v * 10) / 10 + 'px'; };
    var wrap = { 'white-space': 'normal', 'overflow-wrap': 'anywhere' }, smaller = [0.9, 0.8, 0.7, 0.6].map(function (m) { return [[el, { 'font-size': px(Math.max(12, fs * m)) }]]; });
    var fit = { 'max-width': '100%', 'min-width': '0', 'box-sizing': 'border-box' }, mix = function (a, b) { return Object.assign({}, a, b); };
    if (k === 'off') return [[[el, fit]], [[el, mix(fit, wrap)]], [[el, mix(fit, { width: 'auto' })], [p, { 'min-width': '0' }]], [[p, { 'flex-wrap': 'wrap', 'min-width': '0' }], [el, fit]], [[p, { 'grid-template-columns': 'minmax(0,1fr)' }]],
      [[el, mix(mix(fit, wrap), { width: 'auto', 'margin-left': '0', 'margin-right': '0' })]], [[el, mix(mix(fit, wrap), { width: 'auto', left: 'auto', right: 'auto', transform: 'none' })]]].concat(smaller.map(function (o) { return [[el, mix(mix(mix(fit, wrap), { width: 'auto' }), o[0][1])]]; }));
    if (k === 'cut' || k === 'spill') return [[[el, { height: 'auto', 'max-height': 'none', 'min-height': px(el.getBoundingClientRect().height) }]], [[el, wrap]], [[el, mix(wrap, { height: 'auto', 'max-height': 'none' })]],
      [[el, { width: 'max-content', 'max-width': '100%' }]], [[el, mix(wrap, { width: 'auto', 'max-width': '100%', height: 'auto', 'max-height': 'none', 'aspect-ratio': 'auto' })]], [[el, { overflow: 'visible', height: 'auto' }]]].concat(smaller);
    if (k === 'over') {
      var gap = [8, 16, 28, 44, 64].map(function (g) { return [[el, { 'margin-top': px(n(s.marginTop) + g) }]]; });
      return [[[el, { 'margin-top': '0' }]], [[el, { position: 'static', transform: 'none' }]], [[p, { height: 'auto', 'max-height': 'none' }]], [[p, { 'flex-wrap': 'wrap', gap: '12px' }]], [[el, wrap], [p, { 'min-width': '0' }]]].concat(gap,
        [4, 8, 14].map(function (g) { return [[el, { position: 'relative', top: px(g + n(s.top)) }]]; }));
    }
    if (k === 'line' || k === 'row') return [[[el, { 'margin-top': '0', 'margin-bottom': '0' }]], [[el, { 'align-self': 'center' }]], [[p, { 'align-items': 'center' }]], [[el, { 'align-self': 'center', 'margin-top': '0', 'margin-bottom': '0' }]],
      [[p, { 'align-items': 'center' }], [el, { 'margin-top': '0', 'margin-bottom': '0', top: 'auto' }]], [[p, { 'align-items': 'stretch' }], [el, { 'margin-top': '0', 'margin-bottom': '0' }]], [[p, { display: 'flex', 'flex-wrap': 'wrap', 'align-items': 'center', gap: '12px' }], [el, { 'margin-top': '0', 'margin-bottom': '0' }]]];
    if (k === 'read') { var b = behind(el); return b ? ['#111111', '#ffffff'].filter(function (c) { return ratio(rgb(c), b) >= 4.5; }).sort(function (x, y) { return ratio(rgb(y), b) - ratio(rgb(x), b); }).map(function (c) { return [[el, { color: c, '-webkit-text-fill-color': c }]]; }) : []; }
    // ---- what you asked for
    var side = { left: ['0', 'auto', 'start'], center: ['auto', 'auto', 'center'], right: ['auto', '0', 'end'] }[k];
    if (side) {
      var m = { 'margin-left': side[0], 'margin-right': side[1], 'align-self': side[2], 'justify-self': side[2] }, t = { 'text-align': k };
      return [[[el, t]], [[el, m]], [[el, mix(m, t)]], [[el, mix(mix(m, t), { display: 'block', width: 'fit-content', 'max-width': '100%' })]], [[p, { 'justify-content': { left: 'flex-start', center: 'center', right: 'flex-end' }[k] }]], [[p, t]]];
    }
    if (k === 'words-' || k === 'words+') return [k === 'words-' ? 0.85 : 1.18, k === 'words-' ? 0.93 : 1.08].map(function (v) { return [[el, { 'font-size': px(Math.max(12, fs * v)) }]]; });
    if (k === 'all-' || k === 'all+') return [k === 'all-' ? 0.85 : 1.15, k === 'all-' ? 0.93 : 1.07].map(function (v) { return [[el, { zoom: String(Math.round(n(s.zoom || 1) * v * 100) / 100 || v) }]]; });
    if (k === 'near-y') return [16, 10, 24].map(function (g) { var q = gaps(el), m = function (v, d) { return px(Math.max(0, v, Math.min(d || 0, 200)) + g); }; return [[el, { 'margin-top': m(n(s.marginTop), q[0]), 'margin-bottom': m(n(s.marginBottom), q[1]) }]]; });   // (margins that touch count once, so add to the gap itself)
    if (k === 'near-x') return [16, 10, 6].map(function (g) { return [[el, { 'margin-left': px(Math.max(0, n(s.marginLeft)) + g), 'margin-right': px(Math.max(0, n(s.marginRight)) + g), 'max-width': 'calc(100% - ' + 2 * g + 'px)', 'box-sizing': 'border-box' }]]; });
    if (k === 'near-in') return [12, 8, 5].map(function (g) { return [[el, { padding: ['Top', 'Right', 'Bottom', 'Left'].map(function (d) { return px(n(s['padding' + d]) + g); }).join(' '), height: 'auto', 'max-height': 'none' }]]; });
    if (k === 'far') return [[[el, { 'margin-top': px(n(s.marginTop) * 0.5), 'margin-bottom': px(n(s.marginBottom) * 0.5) }]], [[p, { 'row-gap': px(n(ps.rowGap) * 0.5), 'column-gap': px(n(ps.columnGap) * 0.5) }]], [[el, { 'padding-top': px(n(s.paddingTop) * 0.6), 'padding-bottom': px(n(s.paddingBottom) * 0.6) }]],
      [[el, { 'min-height': '0', height: 'auto' }]]];
    if (k === 'lines') return [[[el, { 'line-height': String(Math.round((n(s.lineHeight) / fs || 1.2) * 1.25 * 100) / 100) }]]];
    return [];
  }
  // where an element's words (or the box itself) sit between its parent's edges
  function place(el) {
    var p = el.parentElement, ps = CS(p), q = p.getBoundingClientRect(), r = el.getBoundingClientRect(), L = q.left + parseFloat(ps.paddingLeft) + parseFloat(ps.borderLeftWidth), R = q.right - parseFloat(ps.paddingRight) - parseFloat(ps.borderRightWidth);
    if (r.width > (R - L) * 0.97) { var l = lines(el, 30); if (l.length) r = { left: Math.min.apply(null, l.map(function (x) { return x.left; })), right: Math.max.apply(null, l.map(function (x) { return x.right; })) }; }
    return { left: Math.abs(r.left - L), right: Math.abs(R - r.right), center: Math.abs((r.left + r.right) / 2 - (L + R) / 2) };
  }
  // is it fixed? was: how things were before
  function better(el, k, was, issues) {
    if (/^(off|cut|spill|over|line)$/.test(k)) return !issues.some(function (i) { return i.k === k && (i.el === el || i.el.contains(el) || el.contains(i.el)); });
    if (k === 'read') return reads(el) >= 4.5;
    if (/^(left|right|center)$/.test(k)) return place(el)[k] < 2;
    if (k === 'row') { var r = el.getBoundingClientRect(), m = (r.top + r.bottom) / 2; return Array.prototype.some.call(el.parentElement.children, function (o) { if (o === el || !seen(o)) return false; var q = o.getBoundingClientRect(); return q.bottom > r.top && q.top < r.bottom && (q.right <= r.left + 2 || q.left >= r.right - 2) && Math.abs((q.top + q.bottom) / 2 - m) < 1.5; }); }
    if (k === 'near-y') { var g0 = JSON.parse(was).pop(), g1 = gaps(el); return g1.some(function (v, i) { return v !== null && v > g0[i] + 4; }) && g1.every(function (v, i) { return v === null || v > g0[i] - 1; }) || g1[0] === null && g1[1] === null && JSON.stringify(shape(el)) !== was; }
    return JSON.stringify(shape(el)) !== was;   // a change you asked for: it has to show
  }
  function shape(el) { var r = el.getBoundingClientRect(), s = CS(el); return [r.left, r.top, r.width, r.height, s.fontSize, s.padding, s.lineHeight].concat(el.parentElement ? [el.parentElement.getBoundingClientRect().height] : [], [gaps(el)]); }
  function area(el) { return (H.area && H.area(el)) || D.body; }
  // what people would rather have: room made for the words. Breaking words comes after that, nudging after that, smaller words last
  function cost(g) {
    var has = function (p, v) { return g.set.some(function (x) { return x.style[p] !== undefined && (!v || x.style[p] === v); }); };
    return g.moved + (has('font-size') ? 1e6 : has('position', 'relative') ? 5e5 : has('overflow-wrap') ? 1e5 : 0);
  }
  function solve(el, k) {
    var sec = area(el), key = function (i) { return i.k + '|' + ids.indexOf(i.el); }, ids = Array.prototype.slice.call(sec.querySelectorAll('*'));
    var still = D.head.appendChild(D.createElement('style')); still.textContent = '*,*::before,*::after{transition:none!important}';   // measure where things end up, not where they pass through
    var old = scan(sec), had = {}, wide = D.documentElement.scrollWidth, good = [], was = JSON.stringify(shape(el)), watch = ids.slice(0, 400), at = watch.map(function (e) { return e.getBoundingClientRect(); });
    old.forEach(function (i) { had[key(i)] = i.px; });
    try {
      options(el, k).forEach(function (o) {
        var set = [], undo = [];
        o = o.filter(function (x) { return x[0] && x[0] !== D.body && x[0] !== D.documentElement && sec.contains(x[0]); });
        o.forEach(function (x) { var a = H.addr(x[0]); if (a) set.push({ addr: a, style: x[1], label: label(x[0]) }); });
        if (!o.length || set.length !== o.length) return;
        o.forEach(function (x) { undo.push([x[0], x[0].getAttribute('style')]); Object.keys(x[1]).forEach(function (p) { x[0].style.setProperty(p, x[1][p], 'important'); }); });
        var now = scan(sec), worse = now.some(function (i) { var h = had[key(i)]; return h === undefined || i.px > h + 2; }) || D.documentElement.scrollWidth > Math.max(wide, W()) + 1;
        if (!worse && better(el, k, was, now)) {
          var moved = watch.reduce(function (t, e, i) { var r = e.getBoundingClientRect(), q = at[i]; return t + Math.min(400, Math.abs(r.left - q.left) + Math.abs(r.top - q.top) + Math.abs(r.width - q.width) + Math.abs(r.height - q.height)); }, 0);
          if (!good.some(function (g) { return Math.abs(g.moved - moved) < 1 && moved > 1; })) good.push({ set: set, moved: moved });   // two ways to the same result are one
        }
        undo.reverse().forEach(function (u) { if (u[1] === null) { u[0].style.cssText = ''; u[0].getAttribute('style'); u[0].removeAttribute('style'); } else u[0].setAttribute('style', u[1]); });
      });
    } finally { still.remove(); }
    // a problem: the fix that moves the least. Something you asked for: the first that works.
    return (/^(off|cut|spill|over|line)$/.test(k) ? good.sort(function (a, b) { return cost(a) - cost(b); }) : good).slice(0, 5);
  }
  // several things at once: each one's fix is kept on while the next is worked out, so they're measured together.
  // Option j is every element's j-th way (or its best). missed: what couldn't be fixed without making something worse
  function solveAll(els, q) {
    var per = [], done = [], held = [], missed = [], found = null;
    els.forEach(function (el) {
      var i = q.kinds ? near(el, q.kinds) : null, t = q.kinds ? i && i.el : el;
      if (q.kinds && !i) return;   // not there, or a fix for one before it already took care of it
      if (!found && i) found = plain(i);
      if (done.indexOf(t) >= 0) return; done.push(t);
      var f = solve(t, q.kinds ? i.k : q.k);
      if (!f.length) { missed.push(label(el)); return; }
      per.push(f);
      f[0].set.forEach(function (x) { var e = H.find(x.addr); if (!e) return; held.push([e, e.getAttribute('style')]); Object.keys(x.style).forEach(function (p) { e.style.setProperty(p, x.style[p], 'important'); }); });
    });
    held.reverse().forEach(function (u) { if (u[1] === null) u[0].removeAttribute('style'); else u[0].setAttribute('style', u[1]); });
    var most = Math.min(5, Math.max.apply(null, per.map(function (f) { return f.length; }).concat([0]))), fixes = [];
    for (var j = 0; j < most; j++) fixes.push({ set: [].concat.apply([], per.map(function (f) { return (f[j] || f[0]).set; })) });
    return { found: found, fixes: fixes, missed: missed };
  }
  // the problem you mean: in what you picked, in something inside it, or in a box around it
  function near(el, kinds) {
    var list = scan(area(el)).filter(function (i) { return kinds.indexOf(i.k) >= 0; });
    var up = list.filter(function (i) { var d = 0; for (var x = el; x && x !== i.el; x = x.parentElement) d++; return i.el.contains(el) && d < 5; }).sort(function (a, b) { return a.el.contains(b.el) ? 1 : -1; });
    return list.filter(function (i) { return i.el === el; })[0] || list.filter(function (i) { return el.contains(i.el); })[0] || up[0] || null;
  }
  var NAMES = { A: 'Link', BUTTON: 'Button', IMG: 'Picture', UL: 'List', OL: 'List', LI: 'List item', SECTION: 'Section', ARTICLE: 'Card', NAV: 'Menu', HEADER: 'Header', FOOTER: 'Footer', P: 'Text', SPAN: 'Text', FORM: 'Form', INPUT: 'Field' };
  function label(el) { var t = txt(el); return t && t.length <= 60 ? t.slice(0, 40) : (el.getAttribute('aria-label') || el.getAttribute('alt') || NAMES[el.tagName] || (/^H\d$/.test(el.tagName) ? t.slice(0, 40) : 'Box') + (t ? ' · ' + t.slice(0, 20) + '…' : '')).slice(0, 48); }

  // ---- picking elements (one, or several: Shift-click, or "Add"), and answering the app
  var GROUP = [], HOVER = null, LAST = null, PICK = false, down = [], boxes = [];
  function draw() {
    var els = GROUP.filter(function (e) { return e.isConnected; }), hov = HOVER && HOVER.isConnected && els.indexOf(HOVER) < 0;
    if (hov) els = els.concat([HOVER]);
    els.forEach(function (el, i) {
      var b = boxes[i];
      if (!b) { b = boxes[i] = D.createElement('div'); b.setAttribute('data-rk-ui', ''); b.style.cssText = 'position:fixed;z-index:2147483001;pointer-events:none;border:2px solid #e5484d;border-radius:4px;background:rgba(229,72,77,.1);box-sizing:border-box;display:none'; }
      if (!b.isConnected) D.body.appendChild(b);
      var r = el.getBoundingClientRect(); b.style.display = 'block'; b.style.borderStyle = hov && el === HOVER ? 'dashed' : 'solid';
      b.style.left = r.left - 2 + 'px'; b.style.top = r.top - 2 + 'px'; b.style.width = r.width + 4 + 'px'; b.style.height = r.height + 4 + 'px';
    });
    for (var i = els.length; i < boxes.length; i++) boxes[i].style.display = 'none';
  }
  function mark(el) { HOVER = el; draw(); }
  addEventListener('scroll', function () { if (GROUP.length || HOVER) draw(); }, { passive: true, capture: true }); addEventListener('resize', function () { if (GROUP.length || HOVER) draw(); });
  function real(el) { for (; el && el.nodeType === 1 && el !== D.body && el !== D.documentElement; el = el.parentElement) { if (el.hasAttribute('data-rk-ui')) return null; if (el.namespaceURI === 'http://www.w3.org/1999/xhtml' && !SKIP.test(el.tagName) && !el.closest('.rk-e') && H.addr(el)) return el; } return null; }
  function about() {
    var g = GROUP = GROUP.filter(function (e) { return e.isConnected; }); if (!g.length) return null;
    var el = g[0], list = [], scans = [];
    g.forEach(function (x) {
      var a = area(x), s = scans.filter(function (o) { return o[0] === a; })[0]; if (!s) scans.push(s = [a, scan(a)]);
      s[1].forEach(function (i) { if ((i.el === x || x.contains(i.el)) && !list.some(function (o) { return o.el === i.el && o.k === i.k; })) list.push(i); });
    });
    var up = el.parentElement && real(el.parentElement), one = g.length === 1;
    return { addr: H.addr(el), label: one ? label(el) : g.length + ' elements', issues: list.slice(0, one ? 4 : 6).map(plain), up: one && !!up && up !== el, down: one && (down.length > 0 || !!first(el)), w: innerWidth,
      group: g.map(function (x) { return { addr: H.addr(x), label: label(x) }; }) };
  }
  function first(el) { return Array.prototype.filter.call(el.children, function (k) { return seen(k) && real(k) === k; })[0] || null; }
  function plain(i) { return { k: i.k, px: i.px, say: i.say, addr: H.addr(i.el), label: label(i.el) }; }
  function choose(el) { GROUP = el ? [el] : []; HOVER = null; draw(); return about(); }
  function stop() { PICK = false; HOVER = null; D.documentElement.style.removeProperty('cursor'); draw(); }
  addEventListener('contextmenu', function (e) { LAST = real(e.target); }, true);
  addEventListener('mousemove', function (e) { if (PICK) { var el = real(e.target); mark(el); if (el) H.post({ rkFixHover: true }); } }, true);
  D.addEventListener('mouseleave', function () { if (PICK) mark(null); });
  ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick'].forEach(function (t) { addEventListener(t, function (e) { if (PICK && real(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true); });
  addEventListener('click', function (e) {
    if (!PICK) return; var el = real(e.target); if (!el) return;
    e.preventDefault(); e.stopImmediatePropagation(); down = [];
    var keys = e.shiftKey || e.ctrlKey || e.metaKey;
    if (PICK === 'add' || keys) {   // in or out of the group; with Shift you can go on picking
      var at = GROUP.indexOf(el);
      if (at < 0) GROUP.push(el); else if (GROUP.length > 1) GROUP.splice(at, 1);
      if (PICK !== 'add') { HOVER = null; draw(); var a = about(); a.more = true; return H.post({ rkFixSel: a }); }
    } else GROUP = [el];
    stop(); H.post({ rkFixSel: about() });
  }, true);
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && (PICK || GROUP.length)) { stop(); GROUP = []; draw(); H.post({ rkFixSel: null }); } }, true);
  function on(q) {
    var el = q.at ? H.find(q.at) : GROUP[0], r = { n: q.n };
    if (q.op === 'pick') { PICK = q.add ? 'add' : true; if (!q.add) GROUP = []; HOVER = null; draw(); D.documentElement.style.setProperty('cursor', 'crosshair', 'important'); return; }
    if (PICK) stop();
    if (q.op === 'clear') { GROUP = []; draw(); return; }
    if (q.op === 'group') r.sel = about();
    else if (q.op === 'drop') { var at = GROUP.indexOf(el); if (at >= 0 && GROUP.length > 1) GROUP.splice(at, 1); draw(); r.sel = about(); }
    if (q.op === 'last') { down = []; r.sel = choose(LAST && LAST.isConnected ? LAST : null); }
    else if (q.op === 'show') { r.sel = choose(el); if (el && q.scroll) { var b = el.getBoundingClientRect(); scrollTo({ top: Math.max(0, b.top + scrollY - (innerHeight - b.height) / 2), behavior: 'instant' }); draw(); } }
    else if (q.op === 'up') { var u = el && el.parentElement && real(el.parentElement); if (u) down.push(el); r.sel = choose(u || el); }
    else if (q.op === 'down') { var d = down.pop(); r.sel = choose(d && d.isConnected ? d : (el && first(el)) || el); }
    else if (q.op === 'solve' && q.ats) {   // several at once
      var m = solveAll(q.ats.map(H.find).filter(Boolean), q); r.found = m.found; r.fixes = m.fixes; r.missed = m.missed;
    } else if (q.op === 'solve') {   // q.kinds: problems to look for around it · q.k: something you asked for
      var i = el && q.kinds ? near(el, q.kinds) : null, t = q.kinds ? i && i.el : el;
      r.found = i ? plain(i) : null; r.fixes = t ? solve(t, q.kinds ? i.k : q.k) : [];
    } else if (q.op === 'scan') {
      var all = []; (H.areas ? H.areas() : [D.body]).forEach(function (s) { scan(s).forEach(function (x) { if (!all.some(function (o) { return o.el === x.el && o.k === x.k; })) all.push(x); }); });
      r.issues = all.filter(function (x) { return H.addr(x.el); }).slice(0, 14).map(function (x) { var p = plain(x), f = solve(x.el, x.k)[0]; p.fix = f ? f.set : null; return p; });
      r.frames = H.frames ? H.frames() : [];
    }
    H.post({ rkFixed: r });
  }
  // your page was updated in place: find what was picked again (the same element is a new one now)
  var keep = [];
  return { on: on, quiet: function () { if (PICK) mark(null); }, scan: scan, solve: solve, solveAll: solveAll, near: near, before: function () { keep = GROUP.map(H.addr); }, after: function (find) { GROUP = keep.map(function (a) { return a && find(a); }).filter(Boolean); down = []; LAST = null; }, mark: draw };
}

if (typeof S !== 'undefined') {
/* ------------------------------------------------------------------ the app's side */
const FIX = { n: 0, wait: new Map(), sel: null, id: null, snap: null, fixes: [], i: 0, title: '', found: null, list: null, run: 0 };
// ask the page (or a component on it: id) something; it may still be starting, so ask again until it answers
function fixAsk(op, data = {}, to = null) {
  const n = ++FIX.n, msg = { rkFix: { n, op, id: FIX.id || undefined, ...data } };
  return new Promise(done => {
    let tries = 0; const send = () => { const w = to ? to.contentWindow : null; if (to) w && w.postMessage(msg, '*'); else stPost(msg); };
    const t = setInterval(() => { if (++tries > 8) { clearInterval(t); FIX.wait.delete(n); done(null); } else send(); }, 900);
    FIX.wait.set(n, r => { clearInterval(t); FIX.wait.delete(n); done(r); }); send();
  });
}
addEventListener('message', e => {
  const d = e.data || {}, f = $('stFrame') && $('stFrame').querySelector('iframe');
  if (!(f && e.source === f.contentWindow) && !(FIX.frame && e.source === FIX.frame.contentWindow)) return;
  if (d.rkFixed && FIX.wait.has(d.rkFixed.n)) FIX.wait.get(d.rkFixed.n)(d.rkFixed);
  if ('rkFixSel' in d && f && e.source === f.contentWindow && $('fixer')) {
    if (!d.rkFixSel) return fixClose();
    if (d.rkFixSel.more || d.rkFixSel.group && d.rkFixSel.group.length > 1) { FIX.id = d.id || null; return fixStart(d.rkFixSel); }   // a group: it's already marked where it is
    stPost({ rkFix: { op: 'clear' } }); FIX.id = d.id || null;
    fixAsk('show', { at: d.rkFixSel.addr }).then(r => fixStart(r && r.sel || d.rkFixSel));
  }
});
// a fix's reach: only the screens that have the problem
const fixMax = w => (w <= 640 ? 640 : w <= 900 ? 900 : 0);
const fixWhere = max => (max === 640 ? ' on phones' : max === 900 ? ' on phones and tablets' : '');
// save a fix: part of a component (id), or part of your page
function fixApply(set, id, max) {
  set.forEach(x => {
    if (id) {
      const own = editById(id) || blockById(id); if (!own) return;
      const inner = own.inner || (own.inner = []), was = inner.find(i => i.path === x.addr.path);
      if (was) was.style = { ...was.style, ...x.style }; else inner.push({ path: x.addr.path, label: x.addr.label, style: x.style });
      return;
    }
    const edits = projectEdits(), was = edits.find(e => e.mode === 'style' && sameAddr(e.target, x.addr) && (e.max || 0) === (max || 0));
    if (was) was.style = { ...was.style, ...x.style };
    else edits.push({ id: newEditId(), target: x.addr, targetLabel: x.label, mode: 'style', style: x.style, ...(max ? { max } : {}) });
  });
}

/* ---- the questions ---- */
const FIX_ASKS = [
  { k: 'out', label: 'It’s cut off or spills out', kinds: ['off', 'cut', 'spill'] },
  { k: 'over', label: 'It overlaps something', kinds: ['over'] },
  { k: 'line', label: 'It isn’t lined up', ask: 'How should it line up?', opts: [['row', 'With what’s beside it'], ['left', 'To the left'], ['center', 'In the middle'], ['right', 'To the right']] },
  { k: 'size', label: 'It’s the wrong size', ask: 'What’s wrong with its size?', opts: [['words-', 'The words are too big'], ['words+', 'The words are too small'], ['all-', 'All of it is too big'], ['all+', 'All of it is too small']] },
  { k: 'space', label: 'The spacing is off', ask: 'Where?', opts: [['near-y', 'Too close above or below'], ['near-x', 'Too close at the sides'], ['near-in', 'Too tight inside'], ['far', 'Too much space']] },
  { k: 'read', label: 'It’s hard to read', ask: 'Why?', opts: [['read', 'The colours are too alike'], ['words+', 'The words are too small'], ['lines', 'The lines are too close']] },
];
function fixBox(html, wire) {
  let b = $('fixer');
  if (!b) { b = document.createElement('section'); b.id = 'fixer'; b.className = 'fixer'; b.setAttribute('aria-label', 'Fix something'); document.body.appendChild(b); }
  b.innerHTML = `<div class="fx-h"><b>${esc(FIX.title)}</b><button type="button" class="ws-mini" data-x title="Close (Esc)" aria-label="Close">${ic('x')}</button></div><div class="fx-b" aria-live="polite">${html}</div>`;
  document.body.classList.add('fixing');
  b.querySelector('[data-x]').onclick = fixClose;
  if (wire) wire(b);
  const first = b.querySelector('.fx-b button'); if (first) first.focus({ preventScroll: true });
}
function fixClose() {
  FIX.run++; FIX.id = FIX.sel = FIX.list = null;
  if (FIX.frame) { FIX.frame.remove(); FIX.frame = null; }
  document.body.classList.remove('fixing'); if ($('fixer')) $('fixer').remove();
  stPost({ rkFix: { op: 'clear' } });
}
addEventListener('keydown', e => { if (e.key === 'Escape' && $('fixer')) fixClose(); });
const fixBtn = (attr, label, cls = '') => `<button type="button" class="${cls || 'ghost'}" ${attr}>${label}</button>`;
// pick something on the page first
function fixPick() {
  FIX.list = null; FIX.id = null; FIX.title = 'Select an element'; wsPanel(false);
  if (S.look !== 'edit') setLook('edit');
  stPost({ rkFix: { op: 'pick' } });
  fixBox('<p>Click anything on your page, or inside a component on it. Hold Shift to select more than one.</p>');
}
// add more to what's selected (or take one out), in the same place: your page, or the same component
function fixAdd() {
  FIX.title = 'Select more';
  stPost({ rkFix: { op: 'pick', add: true, id: FIX.id || undefined } });
  fixBox(`<p>Click another element to add it. Click a selected one to take it out.</p>${fixBtn('data-done', 'Done', 'fx-link')}`, b => {
    b.querySelector('[data-done]').onclick = async () => { const r = await fixAsk('group'); if (r && r.sel) fixStart(r.sel); else fixPick(); };
  });
}
const fixGroup = sel => sel.group || [{ addr: sel.addr, label: sel.label }];
const fixAt = sel => { const g = fixGroup(sel); return g.length > 1 ? { ats: g.map(x => x.addr) } : { at: sel.addr }; };
// what was just right-clicked (id: in a component)
async function fixLast(id) {
  FIX.id = id || null; FIX.list = null; FIX.title = 'Something isn’t right'; fixBox('<p>Looking at it…</p>');
  const r = await fixAsk('last');
  if (r && r.sel) fixStart(r.sel); else fixPick();
}
function fixStart(sel) {
  FIX.sel = sel; FIX.title = 'Something isn’t right';
  const max = FIX.id ? 0 : fixMax(sel.w), g = fixGroup(sel), many = g.length > 1, add = fixBtn('data-go="add" title="Select more elements to fix together (or Shift-click them)"', 'Add');
  fixBox(`${many ? `<div class="fx-el"><span>${g.length} elements</span>${add}${fixBtn('data-go="pick"', 'Start over')}</div>
    <ul class="fx-group">${g.map((x, n) => `<li><span title="${esc(x.label)}">${esc(x.label)}</span><button type="button" class="ws-mini" data-drop="${n}" title="Take it out" aria-label="Take ${esc(x.label)} out">${ic('x')}</button></li>`).join('')}</ul>`
    : `<div class="fx-el"><span title="${esc(sel.label)}">${esc(sel.label)}</span>${fixBtn(`data-go="up"${sel.up ? '' : ' disabled'} title="Select the box around it"`, 'Bigger')}${fixBtn(`data-go="down"${sel.down ? '' : ' disabled'} title="Select what’s inside it"`, 'Smaller')}${add}${fixBtn('data-go="pick"', 'Other')}</div>`}
    ${sel.issues.length ? `<p class="fx-q">I noticed:</p>${sel.issues.map((i, n) => `<div class="fx-issue"><span>${i.label === sel.label ? 'It' : `“${esc(i.label.slice(0, 30))}”`} ${esc(i.say)}.</span>${fixBtn(`data-issue="${n}"`, 'Fix it', 'primary')}</div>`).join('')}` : ''}
    <p class="fx-q">${sel.issues.length ? 'Or is it something else?' : many ? 'What’s wrong with them?' : 'What’s wrong with it?'}</p>
    <div class="fx-opts">${FIX_ASKS.map((a, n) => fixBtn(`data-ask="${n}"`, esc(a.label))).join('')}</div>
    ${max ? `<p class="fx-note">You’re looking at a small screen, so this only changes your page${fixWhere(max)}.</p>` : ''}`, b => {
    b.querySelectorAll('[data-go]').forEach(x => x.onclick = async () => {
      if (x.dataset.go === 'pick') return fixPick();
      if (x.dataset.go === 'add') return fixAdd();
      const r = await fixAsk(x.dataset.go, x.dataset.go === 'up' ? { at: sel.addr } : {}); if (r && r.sel) fixStart(r.sel);
    });
    b.querySelectorAll('[data-drop]').forEach(x => x.onclick = async () => { const r = await fixAsk('drop', { at: g[+x.dataset.drop].addr }); if (r && r.sel) fixStart(r.sel); });
    b.querySelectorAll('[data-issue]').forEach(x => x.onclick = () => { const i = sel.issues[+x.dataset.issue]; fixTry({ at: i.addr, kinds: [i.k] }); });
    b.querySelectorAll('[data-ask]').forEach(x => x.onclick = () => {
      const a = FIX_ASKS[+x.dataset.ask]; if (a.kinds) return fixTry({ ...fixAt(sel), kinds: a.kinds });
      fixBox(`<p class="fx-q">${a.ask}</p><div class="fx-opts">${a.opts.map(o => fixBtn(`data-k="${o[0]}"`, o[1])).join('')}</div>${fixBtn('data-back', 'Back', 'fx-link')}`, c => {
        c.querySelector('[data-back]').onclick = () => fixStart(sel);
        c.querySelectorAll('[data-k]').forEach(y => y.onclick = () => fixTry({ ...fixAt(sel), k: y.dataset.k }));
      });
    });
  });
}
async function fixTry(q, snap) {   // snap: how it was before the first of several small steps
  const run = ++FIX.run, sel = FIX.sel;
  fixBox('<p>Trying some fixes and measuring each one…</p>');
  const r = await fixAsk('solve', q); if (run !== FIX.run) return;
  if (!r || !r.fixes.length) {
    const none = !r ? 'That part didn’t answer. It may still be loading.' : q.kinds && !r.found ? 'I measured it and what’s around it, and couldn’t find that problem. It may be in a bigger part of the page.'
      : r.found ? 'I found the problem, but every fix I tried made something near it worse.' : 'I couldn’t do that without making something near it worse.';
    return fixBox(`<p>${none}</p><div class="fx-opts">${sel.up ? fixBtn('data-a="up"', 'Try the box around it') : ''}${fixBtn('data-a="back"', 'Something else is wrong')}${fixBtn('data-a="pick"', 'Select another element')}</div>`, b => b.querySelectorAll('[data-a]').forEach(x => x.onclick = async () => {
      if (x.dataset.a === 'pick') return fixPick();
      if (x.dataset.a === 'back') return fixStart(sel);
      const u = await fixAsk('up', { at: sel.addr }); if (!u || !u.sel) return fixStart(sel);
      FIX.sel = u.sel; fixTry({ ...q, at: u.sel.addr });
    }));
  }
  Object.assign(FIX, { fixes: r.fixes, missed: r.missed || [], i: 0, q, snap: snap || snapshotPage(), step: snapshotPage(), max: FIX.id ? 0 : fixMax(sel.w) });
  fixShow(true);
}
// show a fix on the page and ask
function fixShow(first) {
  const id = FIX.id, snap = FIX.snap;
  if (!first) fixRestore(FIX.step);
  fixApply(FIX.fixes[FIX.i].set, id, FIX.max); saveProject(); renderStudioPreview();
  const more = FIX.i < FIX.fixes.length - 1, again = FIX.q.k && !/^(read|row|left|center|right)$/.test(FIX.q.k);
  fixBox(`<p><b>${FIX.q.kinds ? 'Fixed. I measured it, and nothing near it got worse.' : 'Done. Nothing near it got worse.'}</b>${fixWhere(FIX.max) ? ` It only changes your page${fixWhere(FIX.max)}.` : ''}</p>${FIX.missed.length ? `<p class="fx-note">I couldn’t fix ${FIX.missed.map(m => `“${esc(m.slice(0, 30))}”`).join(', ')} without making something near it worse, so I left ${FIX.missed.length === 1 ? 'it' : 'them'} as ${FIX.missed.length === 1 ? 'it was' : 'they were'}.</p>` : ''}<p class="fx-q">Does it look better?</p>
    <div class="fx-opts">${fixBtn('data-a="yes"', 'Yes, keep it', 'primary')}${again ? fixBtn('data-a="more"', 'A bit more') : ''}${more ? fixBtn('data-a="next"', 'Try another way') : ''}${fixBtn('data-a="no"', 'No, put it back')}</div>`, b => b.querySelectorAll('[data-a]').forEach(x => x.onclick = async () => {
    const a = x.dataset.a;
    if (a === 'next') { FIX.i++; return fixShow(false); }
    if (a === 'more') return fixTry(FIX.q, snap);
    if (a === 'no') { fixRestore(snap); renderStudioPreview(); return fixStart(FIX.sel); }
    fixClose(); toastUndo('Fixed', snap);
  }));
}
function fixRestore(snap) { const o = JSON.parse(snap); delete o._page; Object.assign(B.project, o); saveProject(); }

/* ---- check the whole page, at three screen sizes ---- */
const FIX_SIZES = [[1280, 'Desktop'], [820, 'Tablet'], [390, 'Phone']];
async function fixScan(run, say) {
  const found = new Map();
  for (const [w, name] of FIX_SIZES) {
    if (run !== FIX.run) return null;
    say(name);
    const f = FIX.frame = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.className = 'fx-frame'; f.tabIndex = -1; f.style.width = w + 'px'; f.setAttribute('aria-hidden', 'true');
    f.srcdoc = injectPreviewCss(composeDoc({ preview: true, rules: false, studio: 'edit' }));
    await new Promise(r => { f.onload = r; document.body.appendChild(f); });
    await new Promise(r => setTimeout(r, projectEdits().some(e => e.compId) ? 4000 : 1200));   // fonts, and components starting
    const add = (r, id) => (r && r.issues || []).forEach(i => {
      const key = JSON.stringify([id || '', i.addr, i.k]), was = found.get(key);
      if (was) { was.on.push(w); was.fixes[w] = i.fix; } else found.set(key, { ...i, id: id || null, on: [w], fixes: { [w]: i.fix } });
    });
    const page = run === FIX.run ? await fixAsk('scan', { id: undefined }, f) : null;
    if (!page) { f.remove(); if (run !== FIX.run) return null; throw new Error('the page didn’t answer'); }
    add(page);
    for (const id of page.frames) { if (run !== FIX.run) break; add(await fixAsk('scan', { id }, f), id); }
    f.remove(); FIX.frame = null;
  }
  return run === FIX.run ? [...found.values()].map(i => {
    const big = Math.max(...i.on);   // the fix worked out on the biggest screen that has the problem, for that size and below
    return { ...i, fix: i.fixes[big] || i.on.map(w => i.fixes[w]).find(Boolean) || null, max: i.id ? 0 : fixMax(big), names: FIX_SIZES.filter(s => i.on.includes(s[0])).map(s => s[1]) };
  }) : null;
}
async function fixCheck(after) {
  const run = ++FIX.run; FIX.id = null; FIX.title = 'Check my page'; wsPanel(false);
  stPost({ rkFix: { op: 'clear' } });
  let list; const say = n => fixBox(`<p>${after ? 'Checking the fixes' : 'Looking for things that overflow, overlap, aren’t lined up or are hard to read'}… <b>${n}</b></p>`);
  try { list = await fixScan(run, say); } catch (e) { if (run === FIX.run) fixBox(`<p>I couldn’t check your page: ${esc(e.message)}.</p>${fixBtn('data-a', 'Try again')}`, b => { b.querySelector('[data-a]').onclick = () => fixCheck(); }); return; }
  if (!list) return;
  FIX.list = list; fixList(after);
}
function fixList(after) {
  const list = FIX.list, can = list.filter(i => i.fix); FIX.id = null; FIX.title = 'Check my page';
  const done = after ? after.n - list.filter(i => after.keys.includes(fixKey(i))).length : 0;
  fixBox(`${after ? `<p><b>Fixed ${done} of ${after.n}.</b> ${list.length ? 'What’s left:' : 'I checked again on desktop, tablet and phone, and found nothing else.'}</p>` : list.length ? `<p>${list.length} ${list.length === 1 ? 'thing' : 'things'} to look at.</p>` : '<p><b>Nothing’s wrong.</b> I checked desktop, tablet and phone.</p>'}
    ${can.length > 1 ? fixBtn('data-all', `Fix all ${can.length}`, 'primary fx-all') : ''}
    <ul class="fx-list">${list.map((i, n) => `<li><button type="button" class="fx-see" data-see="${n}" title="Show it"><b>${esc(i.label.slice(0, 40))}</b><span>${esc(i.say)} · ${i.names.length === 3 ? 'every screen' : i.names.join(', ')}</span></button>${i.fix ? fixBtn(`data-fix="${n}"`, 'Fix') : '<small>No safe fix</small>'}</li>`).join('')}</ul>
    <p class="fx-note">Something it missed? ${fixBtn('data-pick', 'Select it', 'fx-link')}</p>`, b => {
    b.querySelector('[data-pick]').onclick = fixPick;
    const fix = items => {
      const snap = snapshotPage(), keys = items.map(fixKey);
      items.forEach(i => fixApply(i.fix, i.id, i.max)); saveProject(); renderStudioPreview();
      toastUndo(items.length === 1 ? 'Fixed' : `Fixed ${items.length} things`, snap);
      fixCheck({ n: items.length, keys });   // and measure again
    };
    if (b.querySelector('[data-all]')) b.querySelector('[data-all]').onclick = () => fix(can);
    b.querySelectorAll('[data-fix]').forEach(x => x.onclick = () => fix([list[+x.dataset.fix]]));
    b.querySelectorAll('[data-see]').forEach(x => x.onclick = async () => {   // at a size that has the problem
      const i = list[+x.dataset.see], size = { Desktop: 'desktop', Tablet: 'tablet', Phone: 'mobile' }[i.names[0]];
      if (S.look !== 'edit') setLook('edit');
      if (S.device !== size) { $('stDev').querySelector(`[data-d="${size}"]`).click(); await new Promise(r => setTimeout(r, 400)); }
      stPost({ rkFix: { op: 'clear' } }); FIX.id = i.id; if (i.id) stPost({ rkHi: { editId: i.id }, scroll: true });
      await fixAsk('show', { at: i.addr, scroll: !i.id }); FIX.id = null;
    });
  });
}
const fixKey = i => JSON.stringify([i.id || '', i.addr, i.k]);
Object.assign(window, { fixLast, fixPick, fixCheck, fixClose, fixApply });
}
