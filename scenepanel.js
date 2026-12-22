/* The Scene group, in both editors: a scene's words, ready-made variants, and props (mode, typeface, weight, headline
   size, hue, saturation, brightness). It works on any scene, whatever draws it: colour changes are filters over the
   scene's box, and words are changed by scenetext.js and sceneletters.js.

   Edits (ops): scene { at, look }     a scene's look; at names its canvas: canvas:its-id, or canvas@n for the n-th on the page
                word3 { was, at, n, now }   a word built from separate 3D letters
                drawn { was, now }     words drawn by code
   sceneTag(ops, watching) is the script that goes first in <head> and carries them. Watching, it also reports to the panel.
   The Easy editor keeps these among its own ops; the full preview keeps each as { scene: op } in its style's edits. */
const SCENE_FONTS = {
  serif: ['Serif', 'Georgia, "Times New Roman", serif'],
  didone: ['Didone', '"Bodoni Moda", "Bodoni MT", Didot, "Playfair Display", serif', 'Bodoni+Moda:wght@400;700'],
  old: ['Old style', '"EB Garamond", Garamond, "Palatino Linotype", serif', 'EB+Garamond:wght@400;700'],
  sans: ['Sans', '"Helvetica Neue", Helvetica, Arial, sans-serif'],
};
const SCENE_VARIANTS = { matte: 'Matte', glitch: 'Glitch', riso: 'Riso', halftone: 'Halftone' };
// what each variant does to the picture: filters that every browser draws on the graphics card, plus a thin overlay
const SCENE_DEFS = '<filter id="rkfx-glitch" x="-5%" y="0" width="110%" height="100%" color-interpolation-filters="sRGB">' +
  '<feColorMatrix in="SourceGraphic" type="matrix" values="1.15 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r"/><feOffset in="r" dx="-3" dy="0" result="r1"><animate attributeName="dx" values="-3;-3;-14;-2;-3;-3;8;-3" keyTimes="0;.62;.64;.66;.68;.9;.92;1" dur="3.1s" calcMode="discrete" repeatCount="indefinite"/></feOffset>' +
  '<feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1.1 0 0 0  0 0 1.2 0 0  0 0 0 1 0" result="c"/><feOffset in="c" dx="3" dy="0" result="c1"><animate attributeName="dx" values="3;3;12;2;3;3;-7;3" keyTimes="0;.62;.64;.66;.68;.9;.92;1" dur="3.1s" calcMode="discrete" repeatCount="indefinite"/></feOffset><feBlend in="r1" in2="c1" mode="screen"/></filter>' +
  '<filter id="rkfx-riso" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".5 .6 .15 0 0  .5 .6 .15 0 0  .5 .6 .15 0 0  0 0 0 1 0"/>' +
  '<feComponentTransfer><feFuncR type="table" tableValues=".07 .78 .93 .98"/><feFuncG type="table" tableValues=".10 .30 .66 .93"/><feFuncB type="table" tableValues=".16 .22 .28 .80"/></feComponentTransfer></filter>';
const SCENE_FX = {
  matte: ['saturate(.45) contrast(.88) brightness(1.06)', ''],
  glitch: ['url(#rkfx-glitch) saturate(1.35) contrast(1.08)', 'background:repeating-linear-gradient(0deg,rgba(0,0,0,.28) 0 1px,transparent 1px 3px)'],
  riso: ['contrast(1.3) url(#rkfx-riso)', 'background:radial-gradient(rgba(20,16,30,.55) .6px,transparent .9px) 0 0/3px 3px,radial-gradient(rgba(255,240,210,.35) .5px,transparent .8px) 1px 2px/4px 5px;mix-blend-mode:multiply'],
  halftone: ['grayscale(1) brightness(1.5) contrast(1.7)', 'background:radial-gradient(circle,transparent 34%,rgba(0,0,0,.82) 72%) 0 0/5px 5px;mix-blend-mode:multiply'],
};
function cleanSceneLook(l) {
  const o = {}, n = (k, lo, hi, none) => { const v = Number(l[k]); if (l[k] != null && Number.isFinite(v)) { const c = Math.min(hi, Math.max(lo, v)); if (c !== none) o[k] = c; } };
  l = l && typeof l === 'object' ? l : {};
  if (Object.hasOwn(SCENE_VARIANTS, l.variant)) o.variant = l.variant;
  if (Object.hasOwn(SCENE_FONTS, l.font)) o.font = l.font;
  if (l.weight === '400' || l.weight === '700') o.weight = l.weight;
  if (l.flip === true) o.flip = true;
  n('size', .4, 2.5, 1); n('hue', -180, 180, 0); n('sat', 0, 3, 1); n('bright', .2, 2.5, 1);
  return o;
}
const SCENE_AT = /^canvas(:[\w-]{1,80}|@\d{1,4})$/;
// ops → what the page needs: the last edit of each thing
function sceneCfg(ops) {
  const looks = {}, words = new Map(), drawn = new Map(), str = (v, n) => typeof v === 'string' ? v.slice(0, n) : null;
  for (const o of ops || []) {
    if (!o) continue;
    if (o.t === 'scene' && SCENE_AT.test(o.at || '')) { const l = cleanSceneLook(o.look); if (Object.keys(l).length) looks[o.at] = l; else delete looks[o.at]; }
    if (o.t === 'word3' && str(o.was, 200) != null && str(o.now, 200) != null) words.set(o.at + '|' + o.was, { was: str(o.was, 200), at: String(o.at).slice(0, 200), n: +o.n || 0, now: str(o.now, 200) });
    if (o.t === 'drawn' && str(o.was, 400) != null && str(o.now, 400) != null) drawn.set(o.was, o.now);
  }
  return { looks, words: [...words.values()], drawn: [...drawn] };
}
const sceneBusy = c => !!(Object.keys(c.looks).length || c.words.length || c.drawn.length);

/* ---------- inside the page: finds the scenes, dresses them, and reports. Stands alone. ---------- */
function sceneRun(cfg, FX, FONTS, DEFS, watching) {
  var W = window, D = document, S = W.__rkScene, L = W.__rkLetters, looks = cfg.looks, scenes = [], sheet, over = new Map(), gone = [];
  var say = function (d) { if (watching) parent.postMessage({ rkScene: d }, '*'); };
  var own = function (el) { return [].some.call(el.childNodes, function (n) { return n.nodeType === 3 && n.data.trim(); }); };

  // a scene is a big canvas and the box around it, words included. A canvas behind the whole page is a scene by itself.
  function find() {
    var out = [];
    [].forEach.call(D.querySelectorAll('canvas'), function (c, n) {
      var w = c.offsetWidth, h = c.offsetHeight; if (w < 180 || h < 140) return;
      var p = c.parentElement, box = c;
      for (var i = 0; i < 2 && p && p !== D.body && p !== D.documentElement; i++, p = p.parentElement) {
        if (p.offsetHeight > h * 1.6 || p.offsetWidth > w * 1.6) break;
        if ([].some.call(p.querySelectorAll('*'), function (e) { return getComputedStyle(e).position === 'fixed'; })) break;   // a filter would unpin what's fixed
        box = p; if (p.textContent.trim()) break;
      }
      var at = /^[\w-]{1,80}$/.test(c.id) && D.querySelectorAll('[id="' + c.id + '"]').length === 1 ? 'canvas:' + c.id : 'canvas@' + n;
      var s = out.filter(function (x) { return x.box === box; })[0];
      if (s) { s.cvs.push(c); return; }
      var sec = c.closest('section,article,main>div,header') || box;
      var name = sec.getAttribute('aria-label') || (sec.querySelector('h1,h2,h3') || {}).textContent || sec.id || '';
      out.push({ box: box, at: at, cvs: [c], name: name.replace(/\s+/g, ' ').trim().slice(0, 40) });
    });
    return scenes = out;
  }
  function heads(s) {
    var from = s.box === s.cvs[0] ? D.body : s.box, big = [];
    [].forEach.call(from.querySelectorAll('*'), function (e) {
      if (big.length > 40 || /^(SCRIPT|STYLE|CANVAS|NOSCRIPT)$/.test(e.tagName) || !own(e) && !e.matches('h1,h2') || !e.textContent.trim() || e.closest('[data-ee-ui],[data-rk-ui]')) return;
      if (big.some(function (b) { return b.contains(e); })) return;
      if (s.box === s.cvs[0]) { var r = e.getBoundingClientRect(), q = s.cvs[0].getBoundingClientRect(); if (r.bottom < q.top || r.top > q.bottom || r.right < q.left || r.left > q.right) return; }
      if ((e.__rkFs || parseFloat(getComputedStyle(e).fontSize)) >= 26) big.push(e);
    });
    return big.sort(function (a, b) { return size(b) - size(a); });
  }
  var size = function (e) { return /[a-z]/i.test(e.textContent) ? e.__rkFs || parseFloat(getComputedStyle(e).fontSize) : 0; };
  var lum = function (c) { var m = /[\d.]+/g, a = String(c).match(m) || [0, 0, 0]; return (a[0] * .3 + a[1] * .59 + a[2] * .11) / 255; };

  function loadFont(key) {
    var f = FONTS[key]; if (!f || !f[2] || D.querySelector('link[data-rk-font="' + key + '"]')) return;
    var l = D.createElement('link'); l.rel = 'stylesheet'; l.setAttribute('data-rk-font', key); l.href = 'https://fonts.googleapis.com/css2?family=' + f[2] + '&display=swap';
    l.onload = function () { var n = f[1].split(',')[0]; Promise.all([D.fonts.load('400 40px ' + n, 'Aa'), D.fonts.load('700 40px ' + n, 'Aa')]).then(function () { if (L) L.fresh(); }, function () {}); };
    D.head.appendChild(l);
  }
  function filterOf(l) {
    var f = l.variant ? FX[l.variant][0] : '';
    if (l.flip) f += ' invert(1) hue-rotate(180deg)';
    if (l.hue) f += ' hue-rotate(' + l.hue + 'deg)'; if (l.sat != null) f += ' saturate(' + l.sat + ')'; if (l.bright != null) f += ' brightness(' + l.bright + ')';
    return f.trim();
  }
  function dress() {
    if (!D.body) return;
    find();
    if (!sheet) { sheet = D.createElement('style'); sheet.setAttribute('data-rk-scene-css', ''); (D.head || D.documentElement).appendChild(sheet); }
    var css = '', any = Object.keys(looks).length;
    if (any && !D.getElementById('rkfx-defs')) { var v = D.createElement('div'); v.id = 'rkfx-defs'; v.setAttribute('data-ee-ui', ''); v.setAttribute('aria-hidden', 'true'); v.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; v.innerHTML = '<svg width="0" height="0"><defs>' + DEFS + '</defs></svg>'; D.body.appendChild(v); }
    [].forEach.call(D.querySelectorAll('[data-rk-scene],[data-rk-head]'), function (e) { if (e.__rkFs && !any) { e.style.removeProperty('font-size'); delete e.__rkFs; } });
    scenes.forEach(function (s, i) {
      var l = looks[s.at], alone = s.box === s.cvs[0], hs = s.heads = heads(s);
      if (!l) { s.box.removeAttribute('data-rk-scene'); hs.forEach(function (h) { if (h.getAttribute('data-rk-head') === String(i)) h.removeAttribute('data-rk-head'); if (h.__rkFs) { h.style.removeProperty('font-size'); delete h.__rkFs; } }); if (over.has(s.box)) { over.get(s.box).remove(); over.delete(s.box); } return; }
      s.box.setAttribute('data-rk-scene', i);
      var f = filterOf(l); if (f) css += '[data-rk-scene="' + i + '"]' + (alone ? ',[data-rk-head="' + i + '"]' : '') + '{filter:' + f + '!important}';
      hs.forEach(function (h) {
        h.setAttribute('data-rk-head', i);
        if (l.size) { if (!h.__rkFs) h.__rkFs = parseFloat(getComputedStyle(h).fontSize); h.style.setProperty('font-size', (h.__rkFs * l.size).toFixed(1) + 'px', 'important'); }
        else if (h.__rkFs) { h.style.removeProperty('font-size'); delete h.__rkFs; }
      });
      if (l.font) { loadFont(l.font); css += '[data-rk-head="' + i + '"],[data-rk-head="' + i + '"] *{font-family:' + FONTS[l.font][1] + '!important}'; }
      if (l.weight) css += '[data-rk-head="' + i + '"],[data-rk-head="' + i + '"] *{font-weight:' + l.weight + '!important}';
      // the overlay: lines, grain or dots over the scene. It never takes clicks.
      var o = over.get(s.box), look = l.variant && FX[l.variant][1];
      if (!look) { if (o) { o.remove(); over.delete(s.box); } }
      else {
        if (!o) { o = D.createElement('div'); o.setAttribute('data-ee-ui', ''); o.setAttribute('data-rk-ui', ''); o.setAttribute('aria-hidden', 'true'); over.set(s.box, o); (alone ? s.box.parentElement : s.box).appendChild(o); }
        var fixed = alone && getComputedStyle(s.box).position === 'fixed', b = alone ? s.box : null;
        o.style.cssText = (alone ? 'position:' + (fixed ? 'fixed' : 'absolute') + ';left:' + b.offsetLeft + 'px;top:' + b.offsetTop + 'px;width:' + b.offsetWidth + 'px;height:' + b.offsetHeight + 'px;z-index:' + (getComputedStyle(b).zIndex === 'auto' ? 0 : getComputedStyle(b).zIndex) : 'position:absolute;inset:0;z-index:50') + ';pointer-events:none;' + look;
        if (!alone && getComputedStyle(s.box).position === 'static') css += '[data-rk-scene="' + i + '"]{position:relative}';
      }
    });
    if (sheet.textContent !== css) sheet.textContent = css;
    if (L) L.look(any ? { on: 1 } : {});
  }
  // the look for words inside a canvas: the scene that shows it, or the only one dressed when it can't be told (a texture)
  var plain = function (l) { return l && { font: l.font && FONTS[l.font][1], weight: l.weight, size: l.size }; };
  function lookFor(c) {
    var k = Object.keys(looks); if (!k.length) return null;
    var s = c && scenes.filter(function (x) { return x.cvs.indexOf(c) >= 0; })[0];
    return s ? plain(looks[s.at]) : k.length === 1 && !(c && c.isConnected) ? plain(looks[k[0]]) : null;
  }
  S.lookFor = lookFor; S.restyle = L ? L.restyle : function (f) { return f; }; if (L) L.lookFor = lookFor;
  cfg.words.forEach(function (w) { if (L) L.set(w); });

  /* ---------- for the panel ---------- */
  function pick(x, y) {
    var w = L && L.pick(x, y); if (w) return { t: 'word3', was: w.was, now: w.now, at: w.at, n: w.n, box: w.box };
    var d = S.pick(x, y); return d && { t: 'drawn', was: d.was, now: d.now, box: d.box };
  }
  S.pickWord = pick;
  var last = '', shotFor = null;
  function report() {
    if (!watching) return;
    var vis = 0, now = null, vh = innerHeight;
    scenes.forEach(function (s) { var r = s.cvs[0].getBoundingClientRect(), v = Math.min(r.bottom, vh) - Math.max(r.top, 0); if (v > vis) { vis = v; now = s; } });
    var words = []; try { words = L ? L.list() : []; } catch (e) {}
    var d = { scenes: scenes.slice(0, 30).map(function (s) { var h = (s.heads || [])[0]; return { at: s.at, name: s.name, light: h ? lum(getComputedStyle(h).color) < .5 : false, bold: h ? +getComputedStyle(h).fontWeight >= 600 : true, head: h ? h.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) : (words[0] || {}).now || '' }; }), now: now ? now.at : null, words: words.slice(0, 60), drawn: S.list().slice(0, 60) };
    var j = JSON.stringify(d); if (j !== last) { last = j; say(d); }
    if (now && shotFor !== now.at) { shotFor = now.at; shoot(now); }
  }
  // a small still of the scene for the variant buttons. A WebGL canvas can only be read right after it draws.
  function shoot(s) {
    var c = s.cvs[0], best = null, n = 0, t = D.createElement('canvas'); t.width = 240; t.height = Math.max(60, Math.min(240, Math.round(240 * c.offsetHeight / c.offsetWidth)));
    var q = t.getContext('2d', { willReadFrequently: true }); q.__rkOwn = 1;
    var back = '#0b0b0b'; for (var e = c; e; e = e.parentElement) { var g0 = getComputedStyle(e).backgroundColor; if (!/^rgba\(.*,\s*0(\.\d+)?\)$|transparent/.test(g0)) { back = g0; break; } }   // what shows through a see-through canvas
    (function go() {
      requestAnimationFrame(function () {
        try {
          q.fillStyle = back; q.fillRect(0, 0, t.width, t.height); s.cvs.forEach(function (x) { q.drawImage(x, 0, 0, t.width, t.height); });
          var a = q.getImageData(0, 0, t.width, t.height).data, lo = 255, hi = 0, sum = 0; for (var i = 0; i < a.length; i += 164) { var g = a[i] + a[i + 1] + a[i + 2]; sum += Math.abs(g - (a[i + 40] || 0) * 3); }
          if (!best || sum > best.sum) best = { sum: sum, url: t.toDataURL('image/jpeg', .72) };
        } catch (e) { n = 99; }
        if (++n < 14 || best && best.sum < 40 && n < 40) setTimeout(go, n % 3 * 7); else if (best) say({ shot: best.url, at: s.at });
      });
    })();
  }
  addEventListener('message', function (e) {
    var m = e.source === parent && e.data && e.data.rkSceneSet; if (!m) return;
    if (m.looks) { looks = m.looks; dress(); report(); }
    if (m.show) { var s = scenes.filter(function (x) { return x.at === m.show; })[0]; if (s) { var r = s.box.getBoundingClientRect(); if (r.bottom < 80 || r.top > innerHeight - 80) s.box.scrollIntoView({ block: 'center' }); } }
    if (m.t === 'drawn') { var t = performance.now(); S.set(m.was, m.now); setTimeout(function () { if (S.drawnAt(m.was) < t && S.once(m.was)) say({ redraw: 1 }); }, 700); }   // drawn once: the page has to start again to draw it anew
    if (m.t === 'word3' && L) { L.set(m); report(); }
  });
  var go = function () { dress(); report(); };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', go); else go();
  addEventListener('load', go);
  addEventListener('resize', function () { scenes.forEach(function (s) { (s.heads || []).forEach(function (h) { if (h.__rkFs) { h.style.removeProperty('font-size'); delete h.__rkFs; } }); }); dress(); });
  // canvases often arrive late, and words change as you scroll
  var n = 0, timer = setInterval(function () { n++; if (watching || Object.keys(looks).length && (n < 20 || n % 5 === 0)) { var k = scenes.length; if (Object.keys(looks).length || n % 3 === 0) dress(); else if (!k) find(); report(); } else if (n > 20 && !Object.keys(looks).length) clearInterval(timer); }, 1000);
}
function sceneTag(ops, watching) {
  const c = sceneCfg(ops); if (!watching && !sceneBusy(c)) return '';
  const letters = c.words.length || watching || Object.keys(c.looks).length ? sceneLetters.source + ';' : '';
  return '<script data-rk-scene-run>/*' + btoa(unescape(encodeURIComponent(JSON.stringify(c)))) + '*/' + (letters + '(' + sceneText.sceneHook + ')(' + jsonForScript(c.drawn) + ');(' + sceneRun + ')(' + [c, SCENE_FX, SCENE_FONTS, SCENE_DEFS].map(jsonForScript).join(',') + ',' + !!watching + ')').replace(/<\/script/gi, '<\\/script') + '<\/script>';
}

// a page that already carries scene edits (a download, opened again): take them out of it, as ops
function takeScene(html) {
  const ops = [], m = /<script data-rk-scene-run>\/\*([A-Za-z0-9+/=]*)\*\/[\s\S]*?<\/script>/.exec(html);
  if (!m) return { html, ops };
  try {
    const c = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    for (const at in c.looks || {}) ops.push({ t: 'scene', at, look: cleanSceneLook(c.looks[at]) });
    for (const w of c.words || []) ops.push({ t: 'word3', was: w.was, at: w.at, n: w.n, now: w.now });
    for (const d of c.drawn || []) ops.push({ t: 'drawn', was: d[0], now: d[1] });
  } catch (e) {}
  return { html: html.slice(0, m.index) + html.slice(m.index + m[0].length), ops };
}

/* ---------- the panel ---------- */
// host: { ops(), act(op, label), send(data), reload() }. Returns { el, message(data), draw(), focus(word) }
function scenePanel(host) {
  const box = document.createElement('div'); box.className = 'sp';
  let info = null, at = null, shot = {}, words = [], drew = false, drawing = false, due = false;
  const look = () => ({ ...(sceneCfg(host.ops()).looks[at] || {}) });
  const seg = (k, label, list, on) => `<div class="sp-row"><span>${label}</span><div class="sp-seg" role="group" aria-label="${label}">${list.map(([v, t]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${on === v}" class="${on === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
  const slide = (k, label, lo, hi, step, v) => `<label class="sp-row sp-slide"><span>${label}</span><input type="range" data-k="${k}" min="${lo}" max="${hi}" step="${step}" value="${v}"><output>${k === 'hue' ? Math.round(v) : (+v).toFixed(2)}</output></label>`;
  function set(k, v, label, quiet) {
    const l = look(); if (v === '' || v == null || v === false) delete l[k]; else l[k] = v;
    const clean = cleanSceneLook(l), looks = sceneCfg(host.ops()).looks; looks[at] = clean;
    host.send({ rkSceneSet: { looks } }); if (!quiet) { host.act({ t: 'scene', at, look: clean }, label); draw(); }
  }
  function draw() {
    if (!info || !info.scenes.length && !info.words.length && !info.drawn.length) { box.innerHTML = `<p class="ee-hint rk-empty">${info ? 'No moving scene found on this page.' : 'Looking for scenes on this page…'}</p>`; return; }
    const s = info.scenes.find(x => x.at === at) || info.scenes[0], l = s ? look() : {};
    let h = '';
    if (s) {
      const pic = shot[s.at] ? `<img alt="" src="${shot[s.at]}">` : '', v = l.variant || '';
      h += info.scenes.length > 1 ? `<label class="sp-row"><span>Scene</span><select data-at>${info.scenes.map((x, i) => `<option value="${esc(x.at)}" ${x === s ? 'selected' : ''}>${esc(x.name || 'Scene ' + (i + 1))}</option>`).join('')}</select></label>` : '';
      h += `<div class="sp-vars" role="group" aria-label="Variants">${[['', 'As made'], ...Object.entries(SCENE_VARIANTS)].map(([k, t]) => `<button type="button" data-var="${k}" aria-pressed="${v === k}" class="${v === k ? 'on' : ''}"><span class="sp-pic${s.light ? ' light' : ''}"><span class="sp-fx" ${k ? `style="filter:${esc(SCENE_FX[k][0])}"` : ''}>${pic}${s.head ? `<b${s.light ? ' class="ink"' : ''}>${esc(s.head)}</b>` : ''}${k && SCENE_FX[k][1] ? `<i style="${esc(SCENE_FX[k][1])}"></i>` : ''}</span></span>${t}</button>`).join('')}</div>`;
      const dark = !s.light, isDark = l.flip ? !dark : dark;
      h += `<h5 class="rk-sub">Props</h5>` + seg('mode', 'Mode', [['dark', 'Dark'], ['light', 'Light']], isDark ? 'dark' : 'light')
        + seg('font', 'Font', Object.entries(SCENE_FONTS).map(([k, f]) => [k, f[0]]), l.font || '')
        + seg('weight', 'Weight', [['400', 'Regular'], ['700', 'Bold']], l.weight || (s.bold ? '700' : '400'))
        + slide('size', 'Headline size', .4, 2.5, .05, l.size ?? 1) + slide('hue', 'Hue', -180, 180, 1, l.hue ?? 0) + slide('sat', 'Saturation', 0, 3, .05, l.sat ?? 1) + slide('bright', 'Brightness', .2, 2.5, .05, l.bright ?? 1)
        + `<div class="rk-acts ee-acts"><button type="button" class="ghost" data-reset ${Object.keys(l).length ? '' : 'disabled'}>Reset this scene</button></div>`;
    }
    words = [...info.words.map(w => ({ ...w, t: 'word3' })), ...info.drawn.map(([was, now]) => ({ t: 'drawn', was, now }))];
    if (words.length) h += `<h5 class="rk-sub">Words in the scene</h5><div class="sp-words">${words.map((w, i) => `<input type="text" data-w="${i}" maxlength="200" value="${esc(w.now)}" aria-label="${esc('Words: ' + w.was)}">`).join('')}</div>`;
    // the panel is drawn afresh; the control being used keeps the keyboard focus
    const a = box.contains(document.activeElement) ? document.activeElement.dataset : null, key = a && ['var', 'k', 'v', 'w', 'at', 'reset'].filter(k => k in a).map(k => `[data-${k}="${CSS.escape(a[k])}"]`).join('');
    drawing = true; due = false; box.innerHTML = h; drawing = false;   // taking the old control away is not someone leaving it
    if (key) box.querySelector(key)?.focus({ preventScroll: true });
  }
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !info) return;
    if ('var' in b.dataset) return set('variant', b.dataset.var, b.dataset.var ? 'Variant changed' : 'Back to how it was made');
    if ('reset' in b.dataset) { const looks = sceneCfg(host.ops()).looks; delete looks[at]; host.send({ rkSceneSet: { looks } }); host.act({ t: 'scene', at, look: {} }, 'Scene reset'); return draw(); }
    const { k, v } = b.dataset, s = info.scenes.find(x => x.at === at); if (!k || !s) return;
    if (k === 'mode') return set('flip', (v === 'light') !== !!s.light, 'Mode changed');
    if (k === 'font') return set('font', look().font === v ? '' : v, 'Font changed');
    set(k, v, 'Weight changed');
  });
  box.addEventListener('input', e => { const t = e.target; if (t.type !== 'range') return; t.nextElementSibling.textContent = t.dataset.k === 'hue' ? Math.round(t.value) : (+t.value).toFixed(2); set(t.dataset.k, +t.value, '', true); });
  box.addEventListener('change', e => {
    const t = e.target;
    if (t.type === 'range') set(t.dataset.k, +t.value, 'Scene changed');
    else if ('at' in t.dataset) { at = t.value; host.send({ rkSceneSet: { show: at } }); draw(); }
    else if ('w' in t.dataset) { const w = words[+t.dataset.w]; if (!w || w.now === t.value) return; setWord(w, t.value); }
  });
  function setWord(w, now) {
    w.now = now; const op = w.t === 'word3' ? { t: 'word3', was: w.was, at: w.at, n: w.n, now } : { t: 'drawn', was: w.was, now };
    drew = op.t === 'drawn'; host.send({ rkSceneSet: op }); host.act(op, 'Words changed');
  }
  function message(d) {
    d = d && d.rkScene; if (!d) return;
    if (d.redraw) { if (drew) { drew = false; host.reload(); } return; }   // only right after words drawn by code were changed here
    if (d.pick) { const i = words.findIndex(w => w.t === d.pick.t && w.was === d.pick.was && (w.t === 'drawn' || w.at === d.pick.at)), f = box.querySelector(`[data-w="${i}"]`); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); f.select(); } return; }
    if (typeof d.shot === 'string' && typeof d.at === 'string') { if (!/^data:image\/jpeg;base64,[a-z0-9+/=]{1,200000}$/i.test(d.shot)) return; shot[d.at] = d.shot; return idle(); }
    if (!Array.isArray(d.scenes) || !Array.isArray(d.words) || !Array.isArray(d.drawn)) return;
    const str = v => String(v ?? '').slice(0, 400);
    const next = { scenes: d.scenes.slice(0, 30).filter(x => x && SCENE_AT.test(x.at)).map(x => ({ at: x.at, name: str(x.name), head: str(x.head), light: !!x.light, bold: !!x.bold })),
      words: d.words.slice(0, 60).map(x => ({ was: str(x.was), now: str(x.now), at: str(x.at), n: +x.n || 0 })), drawn: d.drawn.slice(0, 60).filter(Array.isArray).map(x => [str(x[0]), str(x[1])]) };
    // follow the scene in view, unless one was edited or picked just now
    if (typeof d.now === 'string' && next.scenes.some(x => x.at === d.now) && !box.contains(document.activeElement)) at = d.now;
    if (!next.scenes.some(x => x.at === at)) at = next.scenes[0]?.at || null;
    info = next; idle();
  }
  // don't pull a field out from under someone typing or dragging
  const idle = () => { if (box.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName)) due = true; else draw(); };
  box.addEventListener('focusout', () => { if (!drawing) setTimeout(() => { if (due) idle(); }, 50); });
  function clear() { info = null; at = null; shot = {}; draw(); }
  draw();
  return { el: box, message, draw: idle, clear, setWord };
}
if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.body) (() => {
  // the variant buttons use the same filters as the page
  const defs = document.createElement('div'); defs.setAttribute('aria-hidden', 'true'); defs.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; defs.innerHTML = '<svg width="0" height="0"><defs>' + SCENE_DEFS + '</defs></svg>'; document.body.append(defs);
  const had = new WeakMap(), before = s => { if (!s?.originalPage) return []; if (!had.has(s)) had.set(s, takeScene(s.originalPage).ops); return had.get(s); };
  const opsOf = s => before(s).concat((s?.edits || []).map(e => e.scene).filter(Boolean));

  // the Easy editor's group
  if (window.easyEditor?.scene) easyEditor.scene(scenePanel);

  // the full preview's group
  if (window.editPanel) {
    PAGE_PASSES.push((html, s) => { const tag = s?.live ? sceneTag(opsOf(s), false) : ''; if (!s?.live) return html; const bare = takeScene(html).html; return tag ? injectHeadStart(bare, tag) : bare; });
    const p = scenePanel({ ops: () => opsOf(state.current), send: d => editPanel.send(d), reload: () => editPanel.remount(), act: op => { (state.current.edits ??= []).push({ scene: op }); editPanel.save(); } });
    const el = document.createElement('details'); el.className = 'rk-grp rk-cur'; el.id = 'rkScene'; el.open = true; el.innerHTML = '<summary><h4>Scene</h4></summary><div class="rk-cur-in"></div>'; el.lastElementChild.append(p.el);
    editPanel.add({
      el,
      mount(html, s) { el.hidden = !s.live; p.clear(); if (!s.live) return html; return injectHeadStart(takeScene(html).html, sceneTag(opsOf(s), true)); },
      message: d => p.message(d), end() {},
    });
  }
})();
if (typeof module !== 'undefined') module.exports = { sceneCfg, cleanSceneLook, sceneBusy, takeScene };
