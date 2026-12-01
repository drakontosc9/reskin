/* Reskin — copy a part of a page, and the picker that lets you click one.
   Shared: grab.js puts both inside the pages Reskin shows; the browser extension (extension/) runs them on any site.
   After changing this file, run `python extension/pack.py`. */

/* ------------------------------------------------------------------ runs inside the page */
// el → { html, name, kind }. Self-contained: it is serialised into pages with `${__rkPart}`.
function __rkPart(el) {
  var doc = document, win = window, web = /^https?:$/.test(location.protocol);   // web: a real site (the extension), not a page Reskin shows
  if (el.classList && el.classList.contains('rk-block') && el.children.length === 1) el = el.firstElementChild;
  var RK = /(^|\s)rk-[\w-]*/g;
  var isRk = function (n) { return n.nodeType === 1 && ((n.className && typeof n.className === 'string' && /(^|\s)rk-(tag|bar|ring|drop|tool|hl-box|pick)/.test(n.className)) || n.hasAttribute('data-rk-ui')); };
  // ---- what it is, for its name
  var tag = el.tagName.toLowerCase(), cls = typeof el.className === 'string' ? el.className : '';
  var kind = /^(header|nav)$/.test(tag) || /(^|\s)nav(\s|$|-)/.test(cls) || el.querySelector(':scope > nav, :scope > .wrap > nav') ? 'Navigation'
    : tag === 'footer' ? 'Footer'
    : /^h[1-6]$/.test(tag) ? 'Heading'
    : tag === 'button' || /(^|\s)btn(\s|$)/.test(cls) || (tag === 'a' && /btn|button/.test(cls)) ? 'Button'
    : tag === 'img' || tag === 'picture' || tag === 'svg' ? 'Picture'
    : tag === 'form' ? 'Form'
    : /card/.test(cls) || tag === 'article' ? 'Card'
    : tag === 'section' || /(^|\s)(sec|hero|section)(\s|$|-)/.test(cls) || el.getBoundingClientRect().width > innerWidth * 0.9 ? 'Section'
    : tag === 'ul' || tag === 'ol' ? 'List' : tag === 'a' ? 'Link' : tag === 'blockquote' || tag === 'figure' ? 'Quote' : 'Part';
  var h = el.matches('h1,h2,h3,h4') ? el : el.querySelector('h1,h2,h3,h4,blockquote,b,strong');
  var words = ((h || el).textContent || el.getAttribute('aria-label') || el.getAttribute('alt') || '').trim().replace(/\s+/g, ' ');
  if (words.length > 34) words = words.slice(0, 32).replace(/\s+\S*$/, '') + '…';
  var name = kind === 'Navigation' || kind === 'Footer' || !words ? kind : kind + ' · ' + words;

  // ---- the element, cleaned
  var abs = function (u) { if (!u || /^(data:|blob:|#|mailto:|tel:|javascript:)/i.test(u)) return u; try { return new URL(u, doc.baseURI).href; } catch (e) { return u; } };
  var cssUrls = function (s, base) { return s.replace(/url\((['"]?)(?!data:|https?:|#)([^'")]+)\1\)/g, function (m, q, u) { try { return 'url(' + q + new URL(u, base).href + q + ')'; } catch (e) { return m; } }); };
  var clone = el.cloneNode(true);
  var all = [clone].concat([].slice.call(clone.querySelectorAll('*')));
  var live = [el].concat([].slice.call(el.querySelectorAll('*')));
  all.forEach(function (n, i) {
    var src = live[i];
    if (!n.parentNode && n !== clone) return;
    var t = n.tagName.toLowerCase();
    if (t === 'script' || t === 'noscript' || (t === 'iframe' && /rk-comp/.test(n.className)) || isRk(n)) { if (n !== clone) n.remove(); return; }
    [].slice.call(n.attributes).forEach(function (a) { if (/^data-rk|^contenteditable$|^draggable$|^spellcheck$/.test(a.name)) n.removeAttribute(a.name); });
    if (typeof n.className === 'string' && RK.test(n.className)) { var c = n.className.replace(RK, ' ').trim(); if (c) n.className = c; else n.removeAttribute('class'); }
    RK.lastIndex = 0;
    if (t === 'img' && src) { var s = src.currentSrc || src.src; if (s) n.setAttribute('src', s); n.removeAttribute('srcset'); n.removeAttribute('loading'); }
    if ((t === 'source') && n.getAttribute('srcset')) n.setAttribute('srcset', n.getAttribute('srcset').split(',').map(function (p) { var b = p.trim().split(/\s+/); b[0] = abs(b[0]); return b.join(' '); }).join(', '));
    if (t === 'a' && n.getAttribute('href')) { var hr = n.getAttribute('href'); if (/^about:srcdoc/.test(hr)) n.setAttribute('href', hr.replace(/^about:srcdoc/, '') || '#'); }
    if (web) {
      [].slice.call(n.attributes).forEach(function (a) {
        if (/^on/i.test(a.name)) n.removeAttribute(a.name);   // its code isn't coming along
        else if (/^(href|src|poster|action|formaction|data|xlink:href)$/.test(a.name)) n.setAttribute(a.name, abs(a.value));
        else if (a.name === 'style' && /url\(/.test(a.value)) n.setAttribute('style', cssUrls(a.value, doc.baseURI));
      });
      if (t === 'input' && /^(hidden|password)$/i.test(n.type)) n.removeAttribute('value');   // sign-in tokens and the like
    }
    if (n.getAttribute('style') && /opacity:\s*0\.28/.test(n.getAttribute('style'))) n.style.opacity = '';   // Studio's "hidden" marker
  });

  // ---- its ancestors, as see-through shells (selectors and inheritance still work, their boxes don't show)
  var chain = []; for (var a = el.parentElement; a && a !== doc.body && a !== doc.documentElement; a = a.parentElement) chain.unshift(a);
  var attrs = function (n, extra) {
    var out = '';
    [].slice.call(n.attributes).forEach(function (at) {
      if (/^(on|data-rk|data-block$|contenteditable|draggable)/i.test(at.name) || at.name === 'style') return;
      var v = at.value; if (at.name === 'class') { v = v.replace(RK, ' ').trim(); RK.lastIndex = 0; if (!v) return; }
      out += ' ' + at.name + '="' + v.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"';
    });
    var st = (web ? cssUrls(n.getAttribute('style') || '', doc.baseURI) : n.getAttribute('style') || '').replace(/opacity:\s*0\.28;?/, '').trim();
    if (extra) st = (st ? st.replace(/;?$/, ';') : '') + extra;
    return out + (st ? ' style="' + st.replace(/"/g, '&quot;') + '"' : '');
  };
  var open = chain.map(function (n) { return '<' + n.tagName.toLowerCase() + attrs(n, 'display:contents!important') + '>'; }).join('');
  var close = chain.slice().reverse().map(function (n) { return '</' + n.tagName.toLowerCase() + '>'; }).join('');

  // ---- icons drawn from elsewhere on the page (<use href="#x">)
  var sprite = '', drawn = {};
  [].slice.call(clone.querySelectorAll('use')).forEach(function (u) {
    var h = u.getAttribute('href') || u.getAttribute('xlink:href') || '', d = h[0] === '#' && !drawn[h] && doc.getElementById(h.slice(1));
    if (d && !el.contains(d)) { drawn[h] = 1; sprite += d.outerHTML; }
  });
  if (sprite) close += '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' + sprite + '</svg>';

  // ---- the CSS that styles it
  var ctx = chain.concat([doc.body, doc.documentElement]);
  var splitSel = function (s) { var out = [], d = 0, cur = ''; for (var i = 0; i < s.length; i++) { var ch = s[i]; if (ch === '(' || ch === '[') d++; if (ch === ')' || ch === ']') d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  var bare = function (s) { return s.replace(/::?[a-zA-Z-]+(?!\()/g, '').replace(/::?(?:-webkit-|-moz-)?[a-z-]+\((?:[^()]|\([^()]*\))*\)/g, function (m) { return /^:(not|is|where|has|nth-|matches)/.test(m) ? m : ''; }).trim() || '*'; };
  var hits = function (sel) {
    if (/(^|[\s.#\[])(rk-|data-rk)/.test(sel) && splitSel(sel).every(function (x) { return /rk-|data-rk/.test(x); })) return false;   // Reskin's own studio styles
    return splitSel(sel).some(function (one) {
      var b = bare(one);
      try { return el.matches(b) || !!el.querySelector(b) || ctx.some(function (n) { return n.matches(b); }); } catch (e) { return true; }   // can't test it: keep it
    });
  };
  var keyframes = {}, links = [], used = [], imports = '';
  var walk = function (rules, base) {
    var out = '';
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.type === 1) { if (hits(r.selectorText)) out += r.cssText + '\n'; }
      else if (r.type === 4 || r.type === 12 || (win.CSSLayerBlockRule && r instanceof CSSLayerBlockRule) || (win.CSSContainerRule && r instanceof CSSContainerRule)) {
        var inner = walk(r.cssRules, base); if (inner) out += r.cssText.slice(0, r.cssText.indexOf('{')) + '{\n' + inner + '}\n';
      }
      else if (r.type === 7) keyframes[r.name] = r.cssText;
      else if (r.type === 3) imports += (base ? r.cssText.replace(r.href, new URL(r.href, base).href) : r.cssText) + '\n';   // @import only works at the very top
      else if (r.type === 5) out += r.cssText + '\n';   // @font-face
      else if (r.cssText && !r.selectorText && r.type !== 1) out += r.cssText + '\n';   // @property, @layer names…
      if (base && out) out = cssUrls(out, base);
    }
    return out;
  };
  var css = '';
  [].slice.call(doc.styleSheets).forEach(function (sh) {
    var own = sh.ownerNode;
    if (own && own.hasAttribute && own.hasAttribute('data-rk-ui')) return;
    var rules; try { rules = sh.cssRules; } catch (e) { rules = null; }
    if (!rules) { if (sh.href) links.push('<link rel="stylesheet" href="' + sh.href.replace(/"/g, '&quot;') + '"' + (sh.media && sh.media.mediaText ? ' media="' + sh.media.mediaText + '"' : '') + '>'); return; }
    var got = walk(rules, sh.href || (web ? doc.baseURI : null));
    if (got && sh.media && sh.media.mediaText && sh.media.mediaText !== 'all') got = '@media ' + sh.media.mediaText + '{\n' + got + '}\n';
    css += got;
  });
  Object.keys(keyframes).forEach(function (k) { if (css.indexOf(k) >= 0) used.push(keyframes[k]); });
  css = imports + css + used.join('\n');
  [].slice.call(doc.querySelectorAll('link[rel~="preconnect"]')).forEach(function (l) { links.unshift(l.outerHTML); });

  // ---- how it sat on its page: what was behind it, how wide it was
  var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  var clear = function (s) { return !s.backgroundImage || s.backgroundImage === 'none' ? /rgba\(\d+,\s*\d+,\s*\d+,\s*0\)|transparent/.test(s.backgroundColor) : false; };
  // a plain colour keeps light words readable; a card's picture or gradient isn't part of it
  var behind = '';
  if (clear(cs) && kind !== 'Button') for (var b = el.parentElement; b; b = b.parentElement) { var bs = getComputedStyle(b); if (!clear(bs)) { behind = /gradient|url/.test(bs.backgroundImage) ? '' : bs.backgroundColor; break; } }
  var narrow = r.width < innerWidth * 0.9 && kind !== 'Navigation' && kind !== 'Footer';
  clone.setAttribute('data-part', kind.toLowerCase());
  var fit = 'html,body{margin:0}' + 'html,body{background:' + (behind || 'transparent') + '!important}' +
    (narrow ? '\n[data-part]{max-width:' + Math.ceil(r.width) + 'px;margin-left:auto!important;margin-right:auto!important;box-sizing:border-box}' : '\n[data-part]{width:100%}');
  var base = doc.querySelector('base[href^="http"]');
  var htmlAttrs = attrs(doc.documentElement), bodyAttrs = attrs(doc.body);
  var html = '<!doctype html>\n<html' + htmlAttrs + '>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>' + name.replace(/</g, '&lt;') + '</title>\n' +
    (base ? '<base href="' + base.getAttribute('href').replace(/"/g, '&quot;') + '">\n' : '') + links.join('\n') + '\n<style>\n' + css + '</style>\n<style>/* how it sat on its page */\n' + fit + '\n</style>\n</head>\n<body' + bodyAttrs + '>\n' +
    open + clone.outerHTML + close + '\n</body>\n</html>';
  return { html: html, name: name, kind: kind, w: Math.round(r.width), h: Math.round(r.height) };
}

// The pick mode inside a page: hover outlines the part under the pointer, ↑ / ↓ make it bigger / smaller,
// click saves it, Esc stops. Turned on and off by messages ({ rkPick: true | false }).
// The extension passes `send` and gets back the on/off switch instead: a site that isn't ours must neither see nor
// send these messages, and only real clicks and keys count there.
function __rkPicker(send) {
  var ON = false, cur = null, stack = [], box, lab, inner = null;   // inner: the component frame the pointer is in
  var tell = send || function (m) { parent.postMessage(m, '*'); };
  function frames(m) { if (!send) for (var i = 0; i < window.length; i++) window[i].postMessage(m, '*'); }
  function childOf(src) { for (var i = 0; i < window.length; i++) if (window[i] === src) return true; return false; }
  function ui() {
    if (box) return;
    var st = document.createElement('style'); st.setAttribute('data-rk-ui', '');
    st.textContent = '.rk-pick-box{position:fixed;z-index:2147483646;pointer-events:none;outline:2px solid #ff5b37;outline-offset:1px;background:rgba(255,91,55,.08);border-radius:3px;transition:all .08s ease-out;display:none}' +
      '.rk-pick-lab{position:fixed;z-index:2147483647;pointer-events:none;font:600 12px/1.2 system-ui,sans-serif;background:#ff5b37;color:#fff;padding:5px 8px;border-radius:6px;white-space:nowrap;display:none;box-shadow:0 2px 8px rgba(0,0,0,.2)}.rk-pick-lab small{font-weight:400;opacity:.85;margin-left:6px}' +
      'html.rk-picking,html.rk-picking *{cursor:copy!important}' + (send ? 'html.rk-picking :is(iframe,frame){pointer-events:none!important}' : '');
    document.head.appendChild(st);
    box = document.createElement('div'); box.className = 'rk-pick-box'; box.setAttribute('data-rk-ui', '');
    lab = document.createElement('div'); lab.className = 'rk-pick-lab'; lab.setAttribute('data-rk-ui', '');
    document.body.appendChild(box); document.body.appendChild(lab);
  }
  var SEM = /^(header|nav|footer|section|article|aside|form|figure|blockquote|ul|ol|li|table|button|img|picture|svg|video|h1|h2|h3|h4|h5|h6|p|a|input|select|textarea|label)$/;
  function own(el) {   // has a box of its own you can see
    var s = getComputedStyle(el);
    return (s.backgroundImage !== 'none') || !/rgba\(\d+,\s*\d+,\s*\d+,\s*0\)|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderLeftWidth) > 0 || (s.boxShadow && s.boxShadow !== 'none');
  }
  function meaningful(el) {
    for (var n = el; n && n.nodeType === 1 && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (n.hasAttribute('data-rk-ui')) return null;
      if (n.tagName === 'IFRAME' && (n.hasAttribute('data-rke') || /(^|\s)rk-comp(\s|$)/.test(n.className))) return null;   // its own picker takes over in there
      var r = n.getBoundingClientRect(), t = n.tagName.toLowerCase();
      if (r.width < 24 || r.height < 16) continue;
      if (/^(span|b|i|em|strong|small|code|br)$/.test(t) && !own(n)) continue;
      if (SEM.test(t) || own(n) || /card|btn|button|nav|hero|section|tile|panel|item/i.test(typeof n.className === 'string' ? n.className : '')) return n;
    }
    return null;
  }
  function what(n) {
    var t = n.tagName.toLowerCase(), c = typeof n.className === 'string' ? n.className : '';
    var k = /^(header|nav)$/.test(t) ? 'Navigation' : t === 'footer' ? 'Footer' : /^h[1-6]$/.test(t) ? 'Heading' : t === 'button' || /btn|button/.test(c) ? 'Button' : t === 'img' || t === 'svg' || t === 'picture' ? 'Picture' : t === 'form' ? 'Form' : /card/.test(c) || t === 'article' ? 'Card' : t === 'p' ? 'Text' : t === 'a' ? 'Link' : t === 'li' ? 'Item' : t === 'ul' || t === 'ol' ? 'List' : t === 'section' || n.getBoundingClientRect().width > innerWidth * 0.9 ? 'Section' : 'Part';
    if (isFrame(n)) return 'A page inside this one<small>click to pick inside it · ↑ bigger</small>';
    var r = n.getBoundingClientRect();
    return k + '<small>' + Math.round(r.width) + ' × ' + Math.round(r.height) + ' · click to save · ↑ bigger · ↓ smaller</small>';
  }
  // A page inside this one (only the extension can go in). It would take the pointer for itself, so it can't while
  // picking: it's looked up instead.
  var isFrame = function (n) { return !!send && !!n && /^I?FRAME$/.test(n.tagName); };
  function frameAt(x, y) {
    if (!send) return null;
    var over = [].some.call(document.querySelectorAll('iframe,frame'), function (f) { var r = f.getBoundingClientRect(); return r.width >= 24 && r.height >= 16 && x >= r.left && x < r.right && y >= r.top && y < r.bottom; });
    if (!over) return null;
    var c = document.documentElement.classList; c.remove('rk-picking'); var el = document.elementFromPoint(x, y); c.add('rk-picking');
    return isFrame(el) ? el : null;
  }
  function take(n) {
    if (isFrame(n)) return tell({ rkFrame: n });
    try { tell({ rkPartSaved: __rkPart(n) }); } catch (err) { tell({ rkPartSaved: null, why: String(err && err.message || err) }); }
  }
  function show(n) {
    if (n) { inner = null; tell({ rkPickHere: true }); }
    cur = n; if (!n) { box.style.display = lab.style.display = 'none'; return; }
    var r = n.getBoundingClientRect();
    box.style.display = 'block'; box.style.left = r.left + 'px'; box.style.top = r.top + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
    lab.innerHTML = what(n); lab.style.display = 'block';
    var ly = r.top > 34 ? r.top - 30 : Math.min(r.bottom + 6, innerHeight - 30);
    lab.style.left = Math.max(6, Math.min(r.left, innerWidth - lab.offsetWidth - 6)) + 'px'; lab.style.top = ly + 'px';
  }
  function set(on) {
    ON = on; ui(); document.documentElement.classList.toggle('rk-picking', on);
    if (!on) { show(null); stack = []; inner = null; }
    frames({ rkPick: on });
  }
  document.addEventListener('mousemove', function (e) { if (!ON) return; stack = []; show(frameAt(e.clientX, e.clientY) || meaningful(e.target)); }, true);
  addEventListener('scroll', function () { if (ON && cur) show(cur); }, { passive: true });
  document.addEventListener('mouseleave', function () { if (ON) show(null); });
  ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'submit'].forEach(function (k) { document.addEventListener(k, function (e) { if (ON) { e.preventDefault(); e.stopPropagation(); } }, true); });
  document.addEventListener('click', function (e) {
    if (!ON || (send && !e.isTrusted)) return; e.preventDefault(); e.stopPropagation();
    var f = frameAt(e.clientX, e.clientY), n = cur && cur.contains(f || e.target) ? cur : f || meaningful(e.target); if (!n) return;   // what you clicked (or the bigger part around it you chose with ↑)
    take(n);
  }, true);
  document.addEventListener('keydown', function (e) {
    if (!ON || (send && !e.isTrusted)) return;
    if (e.key === 'Escape') { e.preventDefault(); set(false); tell({ rkPickEnd: true }); }
    if (inner && /^(ArrowUp|ArrowDown|Enter)$/.test(e.key)) { e.preventDefault(); inner.postMessage({ rkPickKey: e.key }, '*'); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') e.preventDefault();   // even with nothing bigger or smaller to pick, the page stays put
    if (e.key === 'ArrowUp' && cur && cur.parentElement && cur.parentElement !== document.body) { stack.push(cur); show(cur.parentElement); }
    if (e.key === 'ArrowDown' && stack.length) show(stack.pop());
    if (e.key === 'Enter' && cur) { e.preventDefault(); take(cur); }
  }, true);
  if (send) return set;
  addEventListener('message', function (e) {
    var d = e.data || {};
    if (childOf(e.source)) {   // from a component on this page: pass it on
      if (d.rkPickReady) e.source.postMessage({ rkPick: ON }, '*');
      if (d.rkPickHere && ON) { if (cur) show(null); inner = e.source; }
      if (ON && 'rkPartSaved' in d) tell({ rkPartSaved: d.rkPartSaved, why: d.why });
      if (ON && d.rkPickEnd) { set(false); tell({ rkPickEnd: true }); }
      return;
    }
    if (e.source !== parent) return;
    if ('rkPick' in d) set(!!d.rkPick);
    if (d.rkPickKey && ON) document.dispatchEvent(new KeyboardEvent('keydown', { key: d.rkPickKey }));
  });
  tell({ rkPickReady: true });
}
