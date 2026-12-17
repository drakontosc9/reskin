/* Reskin — the helper that rides inside a sampled site (sample.html).
   A sample is a Site Saver file: the whole site, its own scripts included, replayed offline. sample.js puts this file
   into the sample right after Site Saver's shim, so it runs before the site's own scripts. Inside, it:
   - reads what makes the site move (GSAP and ScrollTrigger, CSS animations and transitions, smooth scroll, WebGL)
     and its colours, type and headings, and tells sample.js;
   - remixes the running site in place when sample.js asks: colours (its own palette, remapped), type, how fast it
     moves, and its words. The site's own code and motion are never replaced.
   The top half (RkSample) is plain functions, also used by sample.js and the tests. */
const RkSample = (() => {
  /* ---------- colour ---------- */
  const NAMED = { white: [255, 255, 255], black: [0, 0, 0], red: [255, 0, 0], blue: [0, 0, 255], green: [0, 128, 0],
    yellow: [255, 255, 0], orange: [255, 165, 0], purple: [128, 0, 128], gray: [128, 128, 128], grey: [128, 128, 128],
    silver: [192, 192, 192], navy: [0, 0, 128], teal: [0, 128, 128], whitesmoke: [245, 245, 245], gold: [255, 215, 0] };
  const NUM = String.raw`[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?`;
  const FN = String.raw`(?:rgba?|hsla?|oklch)\(\s*(?:none|${NUM}(?:%|deg|turn|rad)?)(?:[\s,/]+(?:none|${NUM}(?:%|deg|turn|rad)?)){2,3}\s*\)`;
  // url(), strings and var() names are matched first and kept as they are: "white-bg.png", var(--gold), url(#abc) aren't colours
  const KEEP = String.raw`url\([^)]*\)|"[^"]*"|'[^']*'|var\(\s*--[\w-]*`;
  const COLOR = new RegExp(String.raw`${KEEP}|(?<![-\w#.])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![-\w(])|${FN}|(?<![-\w#.])(?:${Object.keys(NAMED).join('|')})(?![-\w(])`, 'gi');
  const kept = m => /^(url\(|["']|var\()/i.test(m);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const num = (s, scale = 1) => (s === 'none' ? 0 : /%$/.test(s) ? parseFloat(s) / 100 * scale : parseFloat(s));
  const angle = s => (/turn$/.test(s) ? parseFloat(s) * 360 : /rad$/.test(s) ? parseFloat(s) * 180 / Math.PI : parseFloat(s) || 0);

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map(n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))));
  }
  // any colour the regex finds -> { rgb: [0-255 x3], a: 0-1 }, or null
  function parse(str) {
    const s = String(str).trim().toLowerCase();
    if (NAMED[s]) return { rgb: NAMED[s].slice(), a: 1 };
    let m = /^#([0-9a-f]+)$/.exec(s);
    if (m) {
      let h = m[1]; if (h.length <= 4) h = [...h].map(c => c + c).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      return { rgb: [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
    }
    m = /^(rgba?|hsla?|oklch)\((.*)\)$/.exec(s); if (!m) return null;
    const p = m[2].split(/[\s,/]+/).filter(Boolean);
    if (p.length < 3) return null;
    const a = p[3] != null ? clamp(num(p[3])) : 1;
    if (m[1][0] === 'r') return { rgb: p.slice(0, 3).map(v => Math.round(clamp(num(v, 255), 0, 255))), a };
    if (m[1][0] === 'h') return { rgb: hslToRgb(angle(p[0]), clamp(num(p[1], 1) > 1 ? num(p[1]) / 100 : num(p[1], 1)), clamp(num(p[2], 1) > 1 ? num(p[2]) / 100 : num(p[2], 1))), a };
    return { rgb: oklchToRgb([num(p[0], 1) > 1 ? num(p[0]) / 100 : num(p[0], 1), num(p[1], 0.4), angle(p[2])]), a };
  }
  const hex = ([r, g, b], a = 1) => '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('') + (a < 1 ? Math.round(a * 255).toString(16).padStart(2, '0') : '');
  const format = (c) => (c.a < 1 ? `rgba(${c.rgb.join(', ')}, ${+c.a.toFixed(3)})` : hex(c.rgb));

  // sRGB <-> OKLCH (Björn Ottosson's OKLab), so lightness and hue move the way eyes see them
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const gam = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  function rgbToOklch([r, g, b]) {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180 / Math.PI) + 360) % 360];
  }
  function oklchRaw([L, C, H]) {
    const A = C * Math.cos(H * Math.PI / 180), B = C * Math.sin(H * Math.PI / 180);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  function oklchToRgb([L, C, H]) {   // out-of-gamut colours lose chroma until they fit, keeping lightness and hue
    L = clamp(L); let c = C, v = oklchRaw([L, c, H]);
    for (let i = 0; i < 24 && v.some(x => x < -1e-4 || x > 1 + 1e-4); i++) { c *= 0.85; v = oklchRaw([L, c, H]); }
    return v.map(x => Math.round(clamp(gam(clamp(x)), 0, 255)));
  }

  /* A recipe says how to move a site's colours. All optional:
     hue: degrees to turn every coloured hue · sat: chroma multiplier · flip: swap light and dark
     tint: [hue, chroma] for the greys (so a grey page can take on a colour) · contrast: lightness spread (1 = same) */
  // your own picks first: recipe.swap = [[fromRgb, toRgb], ...]. A colour within a small distance of "from" becomes "to"
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= 14;
  function mapColor(rgb, r) {
    if (!r) return rgb.slice();
    if (r.swap) for (const [from, to] of r.swap) if (near(rgb, from)) return to.slice();
    if (!r.flip && !r.hue && r.sat == null && !r.tint && !r.contrast) return rgb.slice();
    let [L, C, H] = rgbToOklch(rgb);
    const grey = C < 0.03;
    if (r.flip) L = 1 - L * 0.94 - 0.03;                      // near-black <-> near-white, not pure
    if (r.contrast && r.contrast !== 1) L = 0.5 + (L - 0.5) * r.contrast;
    if (grey) { if (r.tint) { H = r.tint[0]; C = Math.max(C, r.tint[1] * (1 - Math.abs(L - 0.5))); } }
    else { H = (H + (r.hue || 0) + 360) % 360; C *= r.sat == null ? 1 : r.sat; }
    return oklchToRgb([L, C, H]);
  }
  // every colour in a CSS value, moved by the recipe (gradients, shadows and custom properties too)
  const rewrite = (value, recipe) => String(value).replace(COLOR, m => { if (kept(m)) return m; const c = parse(m); return c ? format({ rgb: mapColor(c.rgb, recipe), a: c.a }) : m; });
  const colorsIn = value => (String(value).match(COLOR) || []).filter(m => !kept(m)).map(parse).filter(Boolean);
  const hasColor = value => colorsIn(value).length > 0;

  // the dominant hue of a palette (weights = how much of the page wears it); null for a grey site
  function dominantHue(pal) {
    let x = 0, y = 0;
    for (const p of pal) { const [, C, H] = rgbToOklch(p.rgb); if (C < 0.04) continue; const w = p.w * C; x += w * Math.cos(H * Math.PI / 180); y += w * Math.sin(H * Math.PI / 180); }
    return Math.hypot(x, y) < 1e-6 ? null : ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
  }
  const isDark = pal => { const bg = pal.find(p => p.role === 'bg') || pal[0]; return !!bg && rgbToOklch(bg.rgb)[0] < 0.5; };

  /* ---------- variations: built from the sample's own palette ---------- */
  const PAIRS = [['Fraunces', 'Inter'], ['Space Grotesk', 'Space Grotesk'], ['Instrument Serif', 'Inter Tight'], ['Unbounded', 'Manrope'],
    ['DM Serif Display', 'Work Sans'], ['Archivo Black', 'Archivo'], ['Bricolage Grotesque', 'Inter'], ['JetBrains Mono', 'Inter']];
  const SPOTS = [['Ember', 28], ['Lagoon', 205], ['Orchid', 318], ['Moss', 135], ['Saffron', 85], ['Cobalt', 262]];
  const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

  // info: what the agent read ({ pal, fonts }). Each variation keeps the sample's layout, code and motion.
  function variations(info) {
    const pal = (info && info.pal) || [], dom = dominantHue(pal), dark = isDark(pal), out = [{ id: 'original', name: 'Original', note: 'As sampled' }];
    const far = SPOTS.map(([name, h]) => ({ name, h, gap: dom == null ? 180 : hueGap(h, dom) })).sort((a, b) => b.gap - a.gap);
    const turn = h => (dom == null ? 0 : ((h - dom + 540) % 360) - 180);
    const font = i => ({ display: PAIRS[i % PAIRS.length][0], body: PAIRS[i % PAIRS.length][1] });
    out.push({ id: 'flip', name: dark ? 'Daylight' : 'Night', note: 'Light and dark swapped', recipe: { flip: true, tint: dom == null ? null : [dom, 0.012] } });
    for (const [i, s] of far.slice(0, 3).entries()) {
      out.push({ id: 'hue-' + s.name.toLowerCase(), name: s.name, note: dom == null ? 'Greys warmed to one colour' : `Its colours turned to ${s.name.toLowerCase()}`,
        recipe: { hue: turn(s.h), sat: dom == null ? 1 : 1.12, tint: [s.h, dom == null ? 0.05 : 0.018] }, font: font(i * 2 + (dark ? 1 : 0)) });
    }
    out.push({ id: 'mono', name: 'Ink', note: 'One ink, no colour', recipe: { sat: 0, tint: [dom == null ? 60 : dom, 0.008], contrast: 1.08 }, font: font(dark ? 4 : 2) });
    out.push({ id: 'flip-spot', name: (dark ? 'Paper ' : 'Neon ') + far[0].name, note: 'Swapped and turned', recipe: { flip: true, hue: turn(far[0].h), sat: 1.2, tint: [far[0].h, 0.02] }, font: font(5) });
    return out;
  }

  /* ---------- motion speed: a clock that can run faster or slower ---------- */
  // virtual time that stays continuous when the speed changes
  function makeClock(now) {
    let speed = 1, realAt = now(), virtAt = realAt;
    return {
      get speed() { return speed; },
      set(s) { const r = now(); virtAt = virtAt + (r - realAt) * speed; realAt = r; speed = s; },
      t(r = now()) { return virtAt + (r - realAt) * speed; },
    };
  }

  // the readout in words
  function describe(m) {
    const out = [], plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    if (!m) return out;
    if (m.gsap) out.push({ k: 'GSAP ' + (m.gsap.version || ''), v: `${plural(m.gsap.tweens, 'tween')}${m.gsap.props.length ? ' moving ' + m.gsap.props.slice(0, 6).join(', ') : ''}${m.gsap.eases.length ? ' · eases ' + m.gsap.eases.slice(0, 3).join(', ') : ''}` });
    if (m.scrollTriggers) out.push({ k: 'Scroll-linked', v: `${plural(m.scrollTriggers.n, 'ScrollTrigger')}${m.scrollTriggers.scrub ? `, ${m.scrollTriggers.scrub} scrubbed` : ''}${m.scrollTriggers.pin ? `, ${m.scrollTriggers.pin} pinned` : ''}` });
    if (m.smooth) out.push({ k: 'Smooth scroll', v: m.smooth });
    if (m.css.animations.length) out.push({ k: 'CSS animations', v: m.css.animations.slice(0, 6).map(a => `${a.name} (${a.props.join(', ') || '…'}, ${a.dur})`).join(' · ') });
    if (m.css.transitions) out.push({ k: 'Hover and state changes', v: `${plural(m.css.transitions, 'transition rule')}${m.css.hoverMoves ? `, ${m.css.hoverMoves} that move on hover` : ''}` });
    if (m.css.scrollTimeline) out.push({ k: 'Scroll-driven CSS', v: plural(m.css.scrollTimeline, 'rule') });
    if (m.webgl.length) out.push({ k: 'WebGL', v: `${plural(m.webgl.length, 'canvas', )}`.replace('canvass', 'canvases') + (m.libs.three ? ` · three.js r${m.libs.three}` : '') });
    if (m.observers) out.push({ k: 'Reveal on view', v: plural(m.observers, 'IntersectionObserver') });
    const libs = Object.keys(m.libs).filter(k => m.libs[k] && k !== 'three');
    if (libs.length) out.push({ k: 'Also uses', v: libs.join(', ') });
    if (!out.length) out.push({ k: 'Motion', v: 'Nothing moving found yet. Scroll the sample, then read it again.' });
    return out;
  }

  return { parse, hex, format, rgbToOklch, oklchToRgb, mapColor, rewrite, hasColor, colorsIn, dominantHue, isDark, variations, makeClock, describe, PAIRS };
})();

/* ---------- inside the sample ---------- */
if (typeof window !== 'undefined' && window.__rkSampleCfg && !window.__rkSample) (() => {
  const cfg = window.__rkSampleCfg, S = RkSample;
  /* who it talks to: in a sample, the page around its frame (sample.js); on a live site (the extension's "Edit this page"),
     the editor panel the extension put on the page, in its own frame */
  const peer = () => { if (!cfg.live) return parent; const f = [...document.querySelectorAll('iframe[data-rk-panel]')].find(x => typeof cfg.panel === 'string' && x.src.startsWith(cfg.panel)); return f && f.contentWindow; };
  const say = msg => { const p = peer(); if (p) p.postMessage(Object.assign({ rkSample: true }, msg), '*'); };
  window.__rkSample = true;

  /* the sandbox gives the sample no storage of its own (it can't be allowed Reskin's): sites that read it would stop,
     so it gets storage that lasts while it's open */
  const memStore = () => {   // behaves like Storage, item names as properties included
    const m = new Map(), api = {
      get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => (m.has(String(k)) ? m.get(String(k)) : null),
      setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: k => { m.delete(String(k)); }, clear: () => m.clear() };
    return new Proxy(api, {
      get: (t, k) => (typeof k === 'symbol' || k in t ? t[k] : t.getItem(k) ?? undefined),
      set: (t, k, v) => { if (typeof k === 'symbol' || k in t) return false; t.setItem(k, v); return true; },
      has: (t, k) => k in t || m.has(String(k)), deleteProperty: (t, k) => { m.delete(String(k)); return true; },
      ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (t, k) => (m.has(String(k)) ? { value: m.get(String(k)), enumerable: true, configurable: true, writable: true } : undefined),
    });
  };
  for (const k of ['localStorage', 'sessionStorage']) {
    let ok = false; try { ok = !!window[k]; } catch (e) {}
    if (!ok) try { Object.defineProperty(window, k, { value: memStore(), configurable: true }); } catch (e) {}
  }
  try { void navigator.serviceWorker; } catch (e) {
    const never = new Promise(() => {});
    try { Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => ({ controller: null, ready: never, register: () => Promise.reject(new Error('No service workers in a sample')),
      getRegistration: () => Promise.resolve(undefined), getRegistrations: () => Promise.resolve([]), addEventListener() {}, removeEventListener() {}, startMessages() {} }), configurable: true }); } catch (e2) {}
  }
  try { void document.cookie; } catch (e) {
    const jar = new Map();
    try { Object.defineProperty(document, 'cookie', { configurable: true, get: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
      set: v => { const [kv, ...attrs] = String(v).split(';'), i = kv.indexOf('='), k = kv.slice(0, i).trim(), val = kv.slice(i + 1).trim();
        if (!k) return; const gone = attrs.some(x => /^\s*max-age\s*=\s*-?0/i.test(x) || (/^\s*expires\s*=/i.test(x) && Date.parse(x.split('=')[1]) < realDateNow()));
        if (gone) jar.delete(k); else jar.set(k, val); } }); } catch (e2) {}
  }

  /* time: the site's own clocks, so every kind of motion (rAF loops, WebGL shaders, GSAP, Lenis) can run slower or faster */
  const realNow = performance.now.bind(performance), clock = S.makeClock(realNow), realRaf = window.requestAnimationFrame.bind(window);
  performance.now = () => clock.t();
  window.requestAnimationFrame = cb => realRaf(t => cb(clock.t(t)));
  const realDateNow = Date.now, dateAt = realDateNow() - realNow();
  Date.now = () => Math.round(dateAt + clock.t());

  /* addresses: a sample plays from a blob: address, which has no folders, so "assets/x.webp" or "/app.js" can't be
     worked out from it. With the site's own address as the base, they resolve to the original URLs, which Site
     Saver's shim answers from the file. Links still don't leave the sample. */
  const page = window.__siteSaver && window.__siteSaver.page;
  if (page && document.head && !cfg.exported) {   // a downloaded copy plays from its own file: Site Saver's shim finds its files, and links work
    const base = document.createElement('base'); base.href = page; base.setAttribute('data-rk', '');
    document.head.insertBefore(base, document.head.firstChild);
    document.addEventListener('DOMContentLoaded', () => {   // the site's own <base> said where, relative to its address
      const theirs = [...document.querySelectorAll('base[href]')].find(b => b !== base);
      if (theirs) try { base.href = new URL(theirs.getAttribute('href'), page).href; theirs.remove(); } catch (e) {}
    });
    addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || typeof a.href !== 'string') return;
      let u; try { u = new URL(a.href); } catch (err) { return; }
      e.preventDefault();
      if (u.hash && u.href.split('#')[0] === page.split('#')[0]) { const to = document.getElementById(decodeURIComponent(u.hash.slice(1))); if (to) to.scrollIntoView({ behavior: 'smooth' }); }
      else say({ link: u.href });
    });
  }

  /* what the site turns on, noted as it happens */
  const seen = { webgl: [], observers: 0 };
  /* words drawn by code: canvas text, the text a particle effect samples to form a word, text on a WebGL texture.
     All of them pass through fillText / strokeText (and measureText to size it): yours goes in on the way. */
  const drawn = new Map(), drawMap = new Map((cfg.drawn || []).filter(w => Array.isArray(w) && typeof w[0] === 'string' && typeof w[1] === 'string'));
  for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) if (C) for (const m of ['fillText', 'strokeText', 'measureText']) {
    const real = C.prototype[m]; if (typeof real !== 'function') continue;
    C.prototype[m] = function (t, ...rest) {
      const w = String(t);
      if (m !== 'measureText' && w.trim().length > 1 && !/^[\s\d.,:%+\-–—/×x]*$/.test(w) && (drawn.has(w) || drawn.size < 120)) drawn.set(w, (drawn.get(w) || 0) + 1);
      return real.call(this, drawMap.has(w) ? drawMap.get(w) : t, ...rest);
    };
  }
  const realCtx = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type) {
    if (/webgl|webgpu/i.test(type) && !seen.webgl.includes(this)) seen.webgl.push(this);
    return realCtx.apply(this, arguments);
  };
  if (window.IntersectionObserver) {
    const IO = window.IntersectionObserver; seen.IO = IO;   // the real one, for Reskin's own reveals (not counted as the site's)
    window.IntersectionObserver = function (cb, opt) { seen.observers++; return new IO(cb, opt); };
    window.IntersectionObserver.prototype = IO.prototype;
  }

  /* words: swapped as the page is read, before the site's scripts split them into letters */
  const words = new Map((cfg.words || []).filter(w => w && w[0] && w[1] != null).map(([a, b]) => [a.replace(/\s+/g, ' ').trim(), b]));
  const norm = el => (el.textContent || '').replace(/\s+/g, ' ').trim();
  // the innermost element whose words match: its wrappers stay as they are
  function swapText(root) {
    if (!words.size || !root || root.nodeType !== 1) return;
    const list = root.matches('h1,h2,h3,h4,h5,h6,p,a,button,span,div,li') ? [root, ...root.querySelectorAll('h1,h2,h3,h4,h5,h6,p,a,button,span,div,li')] : root.querySelectorAll('h1,h2,h3,h4,h5,h6,p,a,button,span,div,li');
    for (const el of list) {
      if (el.__rkWords || !el.firstChild || el.childElementCount > 6) continue;
      const len = (el.textContent || '').length; if (len > 400) continue;
      const t = norm(el);
      if (!words.has(t) || [...el.children].some(c => norm(c) === t)) continue;
      el.textContent = words.get(t); el.__rkWords = t;
    }
  }
  if (words.size) {
    // as the page is read: new elements, and text that arrives in a later chunk
    const mo = new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) swapText(n.nodeType === 1 ? n : m.target); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', () => { swapText(document.body); setTimeout(() => mo.disconnect(), 4000); });
  }

  /* ---------- colours and type: the site's own CSS rules, rewritten in place (hover states included) ---------- */
  const orig = new Map();   // CSSStyleDeclaration -> [[prop, value, priority]] as the site wrote it
  let recipe = null, fonts = null, fontMap = null;
  function rulesOf(list, out) {
    for (const r of list) {
      if (r.style) out.push(r.style);
      if (r.cssRules) try { rulesOf(r.cssRules, out); } catch (e) {}
    }
    return out;
  }
  function decls() {
    const out = [];
    for (const sh of document.styleSheets) { if (sh.ownerNode && sh.ownerNode.hasAttribute && sh.ownerNode.hasAttribute('data-rk')) continue; try { rulesOf(sh.cssRules, out); } catch (e) {} }
    return out;
  }
  const firstFamily = v => String(v || '').split(',')[0].replace(/["']/g, '').trim().toLowerCase();
  function remember(st) {
    if (orig.has(st)) return orig.get(st);
    const list = [];
    for (let i = 0; i < st.length; i++) {
      const p = st[i], v = st.getPropertyValue(p);
      if (p === 'src' || /url\(\s*["']?data:/i.test(v)) continue;
      if (p === 'font-family' || S.hasColor(v)) list.push([p, v, st.getPropertyPriority(p)]);
    }
    orig.set(st, list);
    return list;
  }
  function paint() {
    for (const st of decls()) {
      for (const [p, v, pr] of remember(st)) {
        let nv = v;
        if (p === 'font-family' && fontMap) { const f = fontMap[firstFamily(v)]; if (f) nv = `"${f}", ${v}`; }
        else if (p !== 'font-family' && recipe) nv = S.rewrite(v, recipe);
        if (st.getPropertyValue(p) !== nv) try { st.setProperty(p, nv, pr); } catch (e) {}
      }
    }
    inlinePaint();
    // pictures drawn by code can't be recoloured rule by rule: their hue turns with the rest
    for (const c of seen.webgl) {
      if (!('rkFilter' in c.dataset)) c.dataset.rkFilter = c.style.filter;   // the site's own, put back for the original
      c.style.filter = [c.dataset.rkFilter, canvasFilter(recipe)].filter(Boolean).join(' ');
    }
  }
  // light and dark swap by inverting, which also turns every hue half way round: hue-rotate turns it back
  const canvasFilter = r => (r ? [r.flip ? 'invert(1) hue-rotate(180deg)' : '', r.hue ? `hue-rotate(${Math.round(r.hue)}deg)` : '', r.sat != null && r.sat !== 1 ? `saturate(${r.sat})` : ''].filter(Boolean).join(' ') : '');
  const inlineOrig = new Map();
  function inlinePaint() {
    for (const el of inlineOrig.keys()) if (!el.isConnected) inlineOrig.delete(el);
    for (const el of document.querySelectorAll('[style],[fill],[stroke],[stop-color]')) {
      if (el.closest('[data-rk]')) continue;
      if (!inlineOrig.has(el)) {
        const rec = {}; for (const a of ['fill', 'stroke', 'stop-color']) if (el.hasAttribute(a) && S.hasColor(el.getAttribute(a))) rec[a] = el.getAttribute(a);
        const st = el.style, css = [];
        for (let i = 0; i < st.length; i++) { const p = st[i], v = st.getPropertyValue(p); if (S.hasColor(v) && !/transform|opacity/.test(p)) css.push([p, v, st.getPropertyPriority(p)]); }
        inlineOrig.set(el, { rec, css });
      }
      const { rec, css } = inlineOrig.get(el);
      // only real changes: some sites watch their own style attributes and answer every write
      for (const a in rec) { const nv = recipe ? S.rewrite(rec[a], recipe) : rec[a]; if (el.getAttribute(a) !== nv) el.setAttribute(a, nv); }
      for (const [p, v, pr] of css) { const nv = recipe ? S.rewrite(v, recipe) : v; if (S.rewrite(el.style.getPropertyValue(p), null) !== nv && el.style.getPropertyValue(p) !== nv) el.style.setProperty(p, nv, pr); }
    }
  }
  function setFonts(f) {
    fonts = f; fontMap = null;
    let link = document.querySelector('link[data-rk=fonts]');
    if (!f) { if (link) link.remove(); return; }
    const info = read.origFonts || readFonts();
    fontMap = {};
    if (info.display) fontMap[info.display.toLowerCase()] = f.display;
    if (info.body && info.body.toLowerCase() !== (info.display || '').toLowerCase()) fontMap[info.body.toLowerCase()] = f.body;
    if (!link) { link = document.createElement('link'); link.rel = 'stylesheet'; link.setAttribute('data-rk', 'fonts'); document.head.appendChild(link); }
    link.href = 'https://fonts.googleapis.com/css2?' + [...new Set([f.display, f.body])].map(n => `family=${n.replace(/ /g, '+')}:wght@400;500;600;700;800`).join('&') + '&display=swap';
  }

  /* ---------- reading the sample ---------- */
  const read = {};
  function readFonts() {
    const big = [...document.querySelectorAll('h1,h2,[class*=title],[class*=heading]')].find(e => e.offsetHeight > 0);
    const raw = el => el && getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim();
    const bodyEl = [...document.querySelectorAll('p,li,span')].find(e => e.offsetHeight > 0 && (e.textContent || '').trim().length > 30) || document.body;
    read.fontsUsed = { display: raw(big) || raw(bodyEl), body: raw(bodyEl) };
    if (!read.origFonts && !fonts) read.origFonts = read.fontsUsed;   // what the site chose, before any remix
    return read.origFonts || read.fontsUsed;
  }
  function readPalette() {
    const tally = new Map(), add = (c, w, role) => {
      if (!c || c.a < 0.35) return; const k = S.hex(c.rgb.map(v => Math.round(v / 8) * 8));
      const t = tally.get(k) || { rgb: c.rgb, w: 0, roles: {} }; t.w += w; t.roles[role] = (t.roles[role] || 0) + w; tally.set(k, t);
    };
    const vw = innerWidth, vh = innerHeight * 3;
    let n = 0;
    for (const el of document.body ? document.body.querySelectorAll('*') : []) {
      if (++n > 4000) break;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.top > vh || r.bottom < 0) continue;
      const cs = getComputedStyle(el), area = Math.min(r.width, vw) * Math.min(r.height, vh) / (vw * 100);
      add(S.parse(cs.backgroundColor), area, 'bg');
      if (el.childNodes.length && [...el.childNodes].some(c => c.nodeType === 3 && c.textContent.trim())) add(S.parse(cs.color), 2 + el.textContent.length / 40, 'text');
      if (parseFloat(cs.borderTopWidth) > 0) add(S.parse(cs.borderTopColor), 1, 'line');
    }
    add(S.parse(getComputedStyle(document.body || document.documentElement).backgroundColor) || { rgb: [255, 255, 255], a: 1 }, 50, 'bg');
    const pal = [...tally.values()].sort((a, b) => b.w - a.w).slice(0, 8)
      .map(t => ({ rgb: t.rgb, hex: S.hex(t.rgb), w: +t.w.toFixed(2), role: Object.entries(t.roles).sort((a, b) => b[1] - a[1])[0][0] }));
    return pal;
  }
  function readMotion() {
    const m = { libs: {}, css: { animations: [], transitions: 0, hoverMoves: 0, scrollTimeline: 0 }, webgl: [], observers: seen.observers };
    const g = window.gsap;
    if (g && g.globalTimeline) {
      const kids = g.globalTimeline.getChildren(true, true, false), props = {}, eases = {};
      for (const t of kids) {
        for (const k in t.vars || {}) if (!/^(on[A-Z]|ease|duration|delay|stagger|repeat|yoyo|scrollTrigger|overwrite|immediateRender|paused|id|data|callbackScope|lazy|inherit|runBackwards|startAt|keyframes|clearProps)/.test(k)) props[k] = (props[k] || 0) + 1;
        const e = t.vars && t.vars.ease; if (typeof e === 'string') eases[e] = (eases[e] || 0) + 1;
      }
      const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(x => x[0]);
      m.gsap = { version: g.version || '', tweens: kids.length, props: top(props), eases: top(eases) };
    }
    const ST = window.ScrollTrigger || (g && g.core && g.core.globals && g.core.globals().ScrollTrigger);
    if (ST && ST.getAll) { const all = ST.getAll(); m.scrollTriggers = { n: all.length, scrub: all.filter(s => s.vars && s.vars.scrub).length, pin: all.filter(s => s.vars && s.vars.pin).length }; }
    const html = document.documentElement;
    m.smooth = window.lenis || window.Lenis || html.classList.contains('lenis') ? 'Lenis' : window.LocomotiveScroll || html.classList.contains('has-scroll-smooth') ? 'Locomotive' : '';
    // CSS: running animations, what each @keyframes moves, and transitions in the rules
    const kf = {};
    for (const sh of document.styleSheets) {
      let rules; try { rules = sh.cssRules; } catch (e) { continue; }
      const walk = list => { for (const r of list) {
        if (r.type === 7 && r.cssRules) { const p = new Set(); for (const k of r.cssRules) for (let i = 0; i < k.style.length; i++) p.add(k.style[i]); kf[r.name] = [...p].slice(0, 4); }
        else if (r.style) {
          if (r.style.transitionProperty || r.style.transition) m.css.transitions++;
          if (/:hover/.test(r.selectorText || '') && (r.style.transform || r.style.translate || r.style.scale)) m.css.hoverMoves++;
          if (/scroll|view|--/.test(r.style.getPropertyValue('animation-timeline'))) m.css.scrollTimeline++;
        }
        if (r.cssRules && r.type !== 7) walk(r.cssRules);
      } };
      walk(rules);
    }
    const names = {};
    for (const a of document.getAnimations ? document.getAnimations() : []) {
      if (a.id === 'rk') continue;   // Reskin's own (Animate panel)
      const name = a.animationName || (a.transitionProperty ? 'transition:' + a.transitionProperty : a.id || 'script');
      if (/^transition:/.test(name)) continue;
      const d = a.effect && a.effect.getTiming ? a.effect.getTiming().duration : 0;
      names[name] = names[name] || { name, css: !!a.animationName, ease: a.effect && a.effect.getTiming ? String(a.effect.getTiming().easing || '') : '', props: kf[name] || (a.effect && a.effect.getKeyframes ? [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k).filter(x => !/^(offset|easing|composite|computedOffset)$/.test(x))))].slice(0, 4) : []), dur: typeof d === 'number' ? (d / 1000).toFixed(2).replace(/\.?0+$/, '') + 's' : String(d), n: 0 };
      names[name].n++;
    }
    m.css.animations = Object.values(names).sort((a, b) => b.n - a.n);
    m.webgl = seen.webgl.map(c => ({ w: c.width, h: c.height }));
    const L = m.libs;
    L.three = (window.THREE && window.THREE.REVISION) || window.__THREE__ || '';
    L.Swiper = !!window.Swiper || !!document.querySelector('.swiper'); L.Splide = !!document.querySelector('.splide');
    L.Lottie = !!(window.lottie || window.bodymovin || document.querySelector('lottie-player,dotlottie-player'));
    L.Rive = !!window.rive; L.PixiJS = !!window.PIXI; L.Barba = !!window.barba; L.Swup = !!window.swup;
    L['Webflow interactions'] = !!(window.Webflow && document.querySelector('[data-w-id]'));
    L.Framer = !!document.querySelector('[data-framer-name],[data-framer-component-type]');
    L.Spline = !!document.querySelector('spline-viewer,canvas[data-engine*=spline]');
    L.SplitText = !!(window.SplitText || document.querySelector('.split-line,.char,[data-split]'));
    L['Anime.js'] = !!(window.anime && window.anime.timeline); L.Motion = !!(window.Motion && window.Motion.animate);
    L.AOS = !!(window.AOS || document.querySelector('[data-aos]')); L.ScrollReveal = !!window.ScrollReveal;
    L['Theatre.js'] = !!(window.Theatre || window.__TheatreJS_StudioBundle); L.Splitting = !!(window.Splitting || document.querySelector('[data-splitting]'));
    L.Velocity = !!window.Velocity; L.Matter = !!window.Matter; L.Babylon = !!window.BABYLON; L.OGL = !!document.querySelector('canvas[data-engine*=ogl]');
    return m;
  }
  function readWords() {
    const out = [], have = new Set();
    for (const el of document.querySelectorAll('h1,h2,h3,[class*=title],[class*=heading],a[class*=button],button,a[class*=btn],p')) {
      if (out.length >= 14 || !el.offsetHeight || el.closest('nav,footer,[data-rk],[class*=cookie],[id*=cookie],[class*=consent],[id*=consent],[aria-modal]')) continue;
      const t = (el.__rkWords || el.textContent || '').replace(/\s+/g, ' ').trim();   // a swapped heading is listed by its own words
      if (!t || t.length > 160 || have.has(t)) continue;
      have.add(t); out.push({ t, tag: el.tagName.toLowerCase(), size: parseFloat(getComputedStyle(el).fontSize) });
    }
    return out.sort((a, b) => b.size - a.size);
  }
  function report() {
    try {
      readFonts();
      if (!read.origPal) read.origPal = recipe ? null : readPalette();   // the palette as built: variations come from it
      say({ info: { title: document.title, url: window.__siteSaver ? window.__siteSaver.page : '', pal: read.origPal || readPalette(), fonts: read.origFonts || read.fontsUsed,
        motion: readMotion(), words: readWords(), drawn: [...drawn.keys()].slice(0, 40), sections: sectionList(), height: document.documentElement.scrollHeight, missed: window.__siteSaver ? window.__siteSaver.missed.length : 0 } });
    } catch (e) { say({ error: String(e && e.message || e) }); }
  }

  /* ---------- editing words in place ---------- */
  const TEXTY = 'h1,h2,h3,h4,h5,h6,p,a,button,span,li,label,blockquote,figcaption,small,strong,em,b,dt,dd,td,th';
  function setText(was, now) {   // from the panel: every element showing those words gets the new ones
    for (const el of document.querySelectorAll(TEXTY + ',div')) {
      if (el.closest('[data-rk]')) continue;
      const own = el.__rkWords || norm(el);
      if (own !== was || [...el.children].some(c => (c.__rkWords || norm(c)) === was)) continue;
      el.__rkWords = was; el.textContent = now || was;
    }
  }
  let editing = false, editStyle = null;
  function editMode(on) {
    editing = on;
    if (on && !editStyle) {
      editStyle = document.createElement('style'); editStyle.setAttribute('data-rk', '');
      if (cfg.live && window.CSSStyleSheet && 'replaceSync' in CSSStyleSheet.prototype) {   // a live site's CSP may refuse a <style>: a constructed sheet always applies
        const sheet = new CSSStyleSheet(); editStyle.__sheet = sheet;
        new MutationObserver((_, o) => { if (!editStyle || editStyle.__sheet !== sheet) { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(x => x !== sheet); o.disconnect(); } }).observe(document.head || document.documentElement, { childList: true });
        queueMicrotask(() => { if (editStyle && editStyle.__sheet === sheet) { sheet.replaceSync(editStyle.textContent); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; } });
      }
      editStyle.textContent = '[data-rk-editable]:hover{outline:2px dashed #ff6a45!important;outline-offset:3px!important;cursor:text!important}[contenteditable=true][data-rk-editable]{outline:2px solid #ff6a45!important;outline-offset:3px!important;-webkit-user-select:text!important;user-select:text!important;pointer-events:auto!important}'
        + '[data-rk-pic]:hover{outline:3px dashed #45b4ff!important;outline-offset:-3px!important;cursor:copy!important}'
        + '[data-rk-sel]{outline:3px solid #45b4ff!important;outline-offset:2px!important}';
      document.head.appendChild(editStyle);
    }
    for (const el of document.querySelectorAll(TEXTY)) {
      if (el.closest('[data-rk]') || !(el.textContent || '').trim() || el.childElementCount > 6) continue;
      if (on) el.setAttribute('data-rk-editable', ''); else { el.removeAttribute('data-rk-editable'); if (el.isContentEditable) el.contentEditable = 'inherit'; }
    }
    for (const el of on ? picsOnPage() : document.querySelectorAll('[data-rk-pic]')) if (on) el.setAttribute('data-rk-pic', ''); else el.removeAttribute('data-rk-pic');
    if (!on && chosen) { chosen.removeAttribute('data-rk-sel'); chosen = null; }
    if (!on && editStyle) { editStyle.remove(); editStyle = null; }
    // words and pictures the site adds or rebuilds while you edit (dials, sliders, lazy sections) can be edited too
    if (on && !editWatch) { editWatch = new MutationObserver(() => { clearTimeout(editWatch.t); editWatch.t = setTimeout(() => editing && tagNew(), 250); }); editWatch.observe(document.body, { childList: true, subtree: true }); }
    if (!on && editWatch) { editWatch.disconnect(); editWatch = null; }
  }
  let editWatch = null;
  function tagNew() {
    for (const el of document.querySelectorAll(TEXTY)) if (!el.hasAttribute('data-rk-editable') && !el.closest('[data-rk]') && (el.textContent || '').trim() && el.childElementCount <= 6) el.setAttribute('data-rk-editable', '');
    for (const el of picsOnPage()) if (!el.hasAttribute('data-rk-pic')) el.setAttribute('data-rk-pic', '');
  }
  /* pictures: an <img>, or a box with a background picture, big enough to be content */
  const bgUrl = el => ((/url\(["']?([^"')]+)["']?\)/.exec(el.style.backgroundImage || getComputedStyle(el).backgroundImage || '') || [])[1] || '');
  // a picture's name: its address, or for a picture packed into the file (a long data: address) its length and ends
  const fp = u => (u && u.length > 400 ? `${u.slice(0, 160)}…${u.length}…${u.slice(-160)}` : u || '');
  const picKey = el => fp(el.tagName === 'IMG' ? el.getAttribute('src') || '' : bgUrl(el));
  function picsOnPage() {
    const out = [];
    for (const el of document.body ? document.body.querySelectorAll('*') : []) {
      if (el.closest('[data-rk]')) continue;
      if (el.tagName === 'IMG') { if (el.getAttribute('src') && el.offsetWidth * el.offsetHeight > 1600) out.push(el); continue; }
      if (/^(SCRIPT|STYLE|svg|path|CANVAS|VIDEO)$/i.test(el.tagName)) continue;
      const u = bgUrl(el); if (u && !/^data:image\/svg/.test(u) && el.offsetWidth * el.offsetHeight > 6000) out.push(el);
    }
    return out;
  }
  // the picture under the pointer, even under an overlay or a canvas; with geo, the smallest one around the point
  function picAt(x, y, geo) {
    const hit = document.elementsFromPoint(x, y).find(n => n.hasAttribute && n.hasAttribute('data-rk-pic'));
    if (hit || !geo) return hit || null;
    let best = null, area = Infinity;
    for (const el of document.querySelectorAll('[data-rk-pic]')) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && r.width * r.height < area) { best = el; area = r.width * r.height; }
    }
    return best;
  }
  // while editing, a click picks words to type into, and doesn't fire the site's own click (links, menus, sliders)
  // words under a canvas or an overlay can still be picked: the first editable thing under the pointer
  const editTarget = e => {
    if (!editing) return null;
    const hit = e.target && e.target.closest && e.target.closest('[data-rk-editable]');
    if (hit || e.clientX == null) return hit || (document.activeElement && document.activeElement.closest && document.activeElement.closest('[contenteditable=true][data-rk-editable]'));
    const x = e.clientX, y = e.clientY, stack = document.elementsFromPoint(x, y).map(n => n.closest && n.closest('[data-rk-editable]')).find(Boolean);
    if (stack) return stack;
    // text that ignores the pointer (pointer-events: none) or sits under the site's canvas: the smallest box around the point
    let best = null, area = Infinity;
    for (const el of document.querySelectorAll('[data-rk-editable]')) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && r.width * r.height < area && getComputedStyle(el).visibility !== 'hidden') { best = el; area = r.width * r.height; }
    }
    return best;
  };
  for (const type of ['pointerdown', 'mousedown', 'click']) addEventListener(type, e => {
    if (!editing) return;
    // words you point at first, then a picture you point at, then words or a picture under something else
    // words you point at first, then a picture, then words or a picture under something else, then any shape
    let el = e.target && e.target.closest && e.target.closest('[data-rk-editable]'), pic = null, shape = null;
    if (!el && e.clientX != null) { pic = picAt(e.clientX, e.clientY, false); if (!pic) { el = editTarget(e); if (!el) { shape = shapeAt(e.clientX, e.clientY); if (!shape) pic = picAt(e.clientX, e.clientY, true); } } }
    if (!el && !pic && !shape) return;
    e.stopImmediatePropagation(); if (type === 'click') e.preventDefault();
    if (shape) { if (type === 'click') choose(shape); return; }
    if (pic) {
      if (type === 'click') { const r = pic.getBoundingClientRect(), key = pic.__rkPic || picKey(pic), a = addr(pic), only = a && a.copy == null && twinsIn(null, key, true).length === 1;
        choose(pic, { key, w: Math.round(r.width), h: Math.round(r.height), at: only ? null : a }); }
      return;
    }
    if (type === 'click') choose(el);
    if (type === 'click' && !el.isContentEditable) {
      el.__rkWords = el.__rkWords || norm(el);
      el.contentEditable = 'true'; el.focus({ preventScroll: true });   // focusing mustn't scroll: on a scroll-driven site that moves what you clicked
      const sel = getSelection(), rng = document.createRange(); rng.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(rng);   // ready to type over
    }
  }, true);
  // the shape under the pointer: the first painted box (a fill, a border, a shadow, an SVG shape) that isn't the whole page
  const SVGSHAPE = /^(path|circle|rect|ellipse|polygon|polyline|line|svg|use|g)$/i;
  function painted(el) {
    if (SVGSHAPE.test(el.tagName)) return true;
    const cs = getComputedStyle(el), bg = S.parse(cs.backgroundColor);
    return (bg && bg.a > 0.05) || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0 || cs.boxShadow !== 'none' || cs.backgroundImage !== 'none';
  }
  function shapeAt(x, y) {
    const page = innerWidth * innerHeight;
    const stack = document.elementsFromPoint(x, y).filter(n => n !== document.body && n !== document.documentElement && !n.closest('[data-rk]'));
    const small = n => { const r = n.getBoundingClientRect(); return r.width * r.height < page * 0.85 && r.width > 2 && r.height > 2; };
    return stack.find(n => small(n) && painted(n)) || stack.find(small) || null;
  }
  // the thing you clicked: outlined, and its words, colours, size and corners go to the panel
  let chosen = null;
  const rgbHex = v => { const c = S.parse(v || ''); return c && c.a > 0.05 ? S.hex(c.rgb) : ''; };
  function choose(el, pic) {
    if (chosen && chosen !== el) chosen.removeAttribute('data-rk-sel');
    chosen = el; el.setAttribute('data-rk-sel', '');
    const a = addr(el); if (!a) return;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), svg = el instanceof SVGElement, words = el.hasAttribute('data-rk-editable') || (svg && /^(text|tspan|textPath)$/i.test(el.tagName)) ? ownWords(el) : '';
    const mine = spots.find(s => s.css && same(s.at, a));
    say({ picked: { at: a, pic: pic || null, tag: el.tagName.toLowerCase(), words: words.slice(0, 600), now: words ? norm(el).slice(0, 600) : '', svg,
      color: rgbHex(svg ? cs.fill : cs.color), fill: rgbHex(svg ? cs.fill : cs.backgroundColor), line: rgbHex(cs.borderTopColor), w: Math.round(r.width), h: Math.round(r.height),
      radius: parseFloat(cs.borderTopLeftRadius) || 0, css: mine ? mine.css : {}, anim: (spots.find(s => s.anim && same(s.at, a)) || {}).anim || [],
      type: words ? { font: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), fs: Math.round(parseFloat(el.__rkCss && el.__rkCss.fs0 || cs.fontSize) || 16),
        lh: cs.lineHeight === 'normal' ? 120 : Math.round(parseFloat(cs.lineHeight) / (parseFloat(cs.fontSize) || 16) * 100), ls: Math.round((parseFloat(cs.letterSpacing) || 0) / (parseFloat(cs.fontSize) || 16) * 100), align: cs.textAlign } : null } });
  }
  const same = (a, b) => !!a && !!b && a.copy === b.copy && !!a.pic === !!b.pic && !!a.el === !!b.el && a.was === b.was && (a.n || 0) === (b.n || 0);
  /* your style on one element, on top of the site's: colour, fill, size, corners, hidden. Size uses the CSS scale
     property (font size for words), which adds to the site's own transforms instead of replacing them. */
  const HEX = /^#[0-9a-f]{6}$/i;
  function applyCss(el, c) {
    const st = el.style, imp = 'important', svg = el instanceof SVGElement;
    if (!el.__rkCss) { const cs = getComputedStyle(el); el.__rkCss = { fs: parseFloat(cs.fontSize) || 16, fs0: cs.fontSize, ff: cs.fontFamily || 'inherit' }; }
    const set = (p, v) => (v == null || v === '' ? st.removeProperty(p) : st.setProperty(p, v, imp));
    const text = !svg && !!ownWords(el) && el.childElementCount <= 6;   // words: bigger type, not a stretched box
    set(svg ? 'fill' : 'color', HEX.test(c.color || '') ? c.color : null);
    if (!svg) set('background-color', HEX.test(c.fill || '') ? c.fill : null); else if (HEX.test(c.fill || '')) set('fill', c.fill);
    set(svg ? 'stroke' : 'border-color', HEX.test(c.line || '') ? c.line : null);
    const k = +c.size; const on = k && Math.abs(k - 1) > 0.01 && k >= 0.2 && k <= 4;
    if (text) { set('font-size', on ? (el.__rkCss.fs * k).toFixed(1) + 'px' : null); set('scale', null); } else set('scale', on ? String(k) : null);
    set('border-radius', c.radius === 'square' ? '0' : c.radius === 'round' ? '14px' : c.radius === 'pill' ? '999px' : c.radius === 'circle' ? '50%' : null);
    if (c.radius === 'circle' && !svg) set('aspect-ratio', '1'); else set('aspect-ratio', null);
    if (c.radius && c.radius !== 'as-is' && !svg) set('overflow', 'hidden'); else set('overflow', null);
    set('visibility', c.hide ? 'hidden' : null);
    // type, Jitter-style: its own font, size in px, line height and letter spacing in % of the size, alignment
    const font = typeof c.font === 'string' && FONTRE.test(c.font) ? c.font : '';
    if (font) loadFont(font);
    set('font-family', font ? `"${font}", ${el.__rkCss.ff}` : null);
    if (+c.fs >= 4 && +c.fs <= 400) set('font-size', +c.fs + 'px');
    set('line-height', +c.lh >= 50 && +c.lh <= 300 ? String(+c.lh / 100) : null);
    set('letter-spacing', +c.ls >= -20 && +c.ls <= 50 && c.ls !== '' && c.ls != null ? +c.ls / 100 + 'em' : null);
    set('text-align', ['left', 'center', 'right', 'justify'].includes(c.align) ? c.align : null);
  }
  const FONTRE = /^[A-Za-z0-9][\w \-]{0,59}$/;
  // a font that isn't on the page yet comes from Google Fonts (silently nothing if it isn't one there)
  function loadFont(f) {
    if (document.querySelector(`link[data-rk-font="${f}"]`) || [...document.fonts].some(x => x.family.replace(/["']/g, '') === f)) return;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.setAttribute('data-rk', ''); l.setAttribute('data-rk-font', f);
    l.href = `https://fonts.googleapis.com/css2?family=${f.replace(/ /g, '+')}:wght@300;400;500;600;700;800&display=swap`; document.head.appendChild(l);
  }

  /* ---------- the Animate panel: your animations on one element ----------
     Web Animations on the individual translate / scale / rotate properties, so they add to the site's own transforms
     (GSAP and CSS keep theirs). Started on load, when it scrolls into view, or on hover. */
  const M = typeof RkMotion !== 'undefined' ? RkMotion : null;
  const mine = new Set();   // Reskin's running animations, for play / scrub
  function applyAnims(el, list) {
    for (const x of el.__rkAnims || []) { x.cancel(); mine.delete(x); }
    if (el.__rkWatch) { el.__rkWatch(); el.__rkWatch = null; }
    el.__rkAnims = [];
    if (!M || !el.animate) return;
    const clean = (Array.isArray(list) ? list : []).map(M.cleanAnim).filter(Boolean).slice(0, 8);
    for (const a of clean) {
      const kf = M.keyframes(a); if (!kf) continue;
      const x = el.animate(kf, { duration: a.dur * 1000, delay: a.delay * 1000, easing: M.easeCss(a.ease), iterations: a.repeat === 'once' ? 1 : Infinity,
        direction: a.repeat === 'yoyo' ? 'alternate' : 'normal', fill: 'both', composite: /^(x|y|rotate)$/.test(a.prop) ? 'add' : 'replace' });   // a move across and a move up both count
      if (x.persist) x.persist();   // kept when finished, even if another one animates the same property
      x.id = 'rk'; x.__rk = a; if (speedNow !== 1) x.playbackRate = speedNow;
      el.__rkAnims.push(x); mine.add(x);
    }
    const later = el.__rkAnims.filter(x => x.__rk.start !== 'load');
    for (const x of later) { x.pause(); x.currentTime = 0; }
    if (paused) for (const x of el.__rkAnims) { x.pause(); if (!held.includes(x)) held.push(x); }
    if (!later.length) return;
    const go = start => { for (const x of later) if (x.__rk.start === start) { x.currentTime = 0; if (paused) { if (!held.includes(x)) held.push(x); } else x.play(); } };
    const IO = seen.IO || window.IntersectionObserver;
    const io = IO ? new IO(es => { if (es.some(e => e.isIntersecting)) { go('view'); io.disconnect(); } }, { threshold: 0.15 }) : null;
    if (io && later.some(x => x.__rk.start === 'view')) io.observe(el);
    const hover = () => go('hover'); el.addEventListener('pointerenter', hover);
    el.__rkWatch = () => { if (io) io.disconnect(); el.removeEventListener('pointerenter', hover); };
  }
  function allMine() { for (const x of mine) if (!x.effect || !x.effect.target || !x.effect.target.isConnected) mine.delete(x); return [...mine]; }
  // words shown once on the page are kept by their words (put back before the site's scripts run); words shown more than
  // once, or in a copied section, are kept by where they are, so only that one changes
  addEventListener('input', e => {
    const el = editTarget(e); if (!el || !el.__rkWords) return;
    const was = el.__rkWords, a = addr(el), twins = [...document.querySelectorAll('[data-rk-editable]')].filter(x => (x.__rkWords || norm(x)) === was).length;
    say({ edited: { was, now: norm(el), at: a && (cfg.live || twins > 1 || a.copy != null) ? a : null } });   // a live page is long past parsing: kept by where it is
  }, true);
  addEventListener('keydown', e => { const el = editTarget(e); if (el && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.blur(); } if (el) e.stopImmediatePropagation(); }, true);
  addEventListener('focusout', e => { const el = editTarget(e); if (el) el.contentEditable = 'inherit'; }, true);

  /* ---------- your content in the sample's own elements ----------
     The sample's markup stays: only words and pictures change, so every animation still finds what it animates. */
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const CHROME = 'header,nav,footer,[role=banner],[role=navigation],[role=contentinfo],[data-rk],script,style,noscript,template,dialog,[aria-modal]';
  // the page's big blocks, top to bottom: descend through wrappers (smooth-scroll containers, <main>) to where it splits
  function findSections() {
    let root = document.querySelector('main') || document.body;
    const kids = el => [...el.children].filter(c => !c.matches(CHROME) && !c.hasAttribute('data-rk-copy') && visible(c) && c.getBoundingClientRect().height > 80);
    for (let i = 0; i < 8; i++) {
      const k = kids(root);
      if (k.length === 1) { root = k[0]; continue; }
      if (k.length >= 2) return k;
      break;
    }
    return kids(root);
  }
  let secs = null;
  const sectionsNow = () => (secs = secs && secs.every(e => e.isConnected) ? secs : findSections());
  // innermost elements holding words, sorted into headings, paragraphs and buttons
  function slots(sec) {
    const heads = [], paras = [], btns = [], pics = [];
    for (const el of sec.querySelectorAll('*')) {
      if (el.closest(CHROME) || /^(SCRIPT|STYLE|SVG|PATH|CANVAS|VIDEO|IFRAME)$/i.test(el.tagName)) continue;
      if (el.tagName === 'IMG') { const r = el.getBoundingClientRect(); if (r.width * r.height > 6000 && el.getAttribute('src')) pics.push({ kind: 'img', key: fp(el.getAttribute('src')), el }); continue; }
      const bg = getComputedStyle(el).backgroundImage, m = /url\(["']?([^"')]+)["']?\)/.exec(bg || '');
      if (m && !/^data:image\/svg/.test(m[1])) { const r = el.getBoundingClientRect(); if (r.width * r.height > 20000) pics.push({ kind: 'bg', key: fp(m[1]), el }); }
      // a heading or button is one slot, even when its letters or lines are split into spans for an animation
      const whole = el.parentElement && el.parentElement.closest('h1,h2,h3,h4,h5,h6,a,button,[role=button]');
      if (whole && sec.contains(whole)) continue;
      const t = norm(el);
      if (!t || t.length > 600 || (!el.matches('h1,h2,h3,h4,h5,h6,a,button,[role=button]') && [...el.children].some(c => norm(c) === t)) || !visible(el)) continue;
      const big = parseFloat(getComputedStyle(el).fontSize) >= 26;
      if (el.closest('a,button,[role=button]') && t.length <= 40) btns.push(el);
      else if (el.closest('h1,h2,h3,h4,h5,h6') || (big && t.length <= 140)) heads.push(el);
      else if (t.length >= 24) paras.push(el);
    }
    const inner = list => list.filter(e => !list.some(o => o !== e && e.contains(o)));
    return { heads: inner(heads), paras: inner(paras), btns: inner(btns), pics };
  }
  const swapsDone = { words: [], pics: [] };
  // content: [{ title, texts: [], heads: [], buttons: [], imgs: [] }] with the hero first
  function fill(content) {
    const list = sectionsNow(), keys = secKeys(), words = [], pics = [], left = [];
    list.forEach((sec, i) => {
      const c = content[i];
      if (!c) { left.push(keys[i]); return; }
      const sl = slots(sec), heads = [c.title, ...(c.heads || [])].filter(Boolean), texts = (c.texts || []).filter(Boolean), btns = (c.buttons || []).filter(Boolean), imgs = (c.imgs || []).filter(Boolean);
      sl.heads.forEach((el, k) => { if (heads[k]) words.push([norm(el), heads[k]]); });
      sl.paras.forEach((el, k) => { if (texts[k]) words.push([norm(el), texts[k]]); });
      sl.btns.forEach((el, k) => { if (btns[k]) words.push([norm(el), btns[k]]); });
      sl.pics.forEach((p, k) => { if (imgs[k]) pics.push([p.key, imgs[k]]); });
    });
    const seenW = new Set();
    return { words: words.filter(([a]) => a && !seenW.has(a) && seenW.add(a)), pics, unused: Math.max(0, content.length - list.length), left };
  }
  // pictures: an <img> by its src, a background by its url. New ones get theirs as they arrive.
  const picMap = new Map((cfg.pics || []).filter(p => p && p[0] && p[1]));
  function swapPics(root) {
    if (!picMap.size) return;
    for (const img of (root || document).querySelectorAll ? (root || document).querySelectorAll('img[src]') : []) {
      const to = picMap.get(fp(img.getAttribute('src'))); if (to && img.src !== to) { img.__rkPic = img.__rkPic || fp(img.getAttribute('src')); img.removeAttribute('srcset'); img.removeAttribute('loading'); img.src = to; const pic = img.closest('picture'); if (pic) pic.querySelectorAll('source').forEach(x => x.remove()); }
    }
    for (const el of document.body ? document.body.querySelectorAll('*') : []) {
      const bg = el.style.backgroundImage || getComputedStyle(el).backgroundImage, m = /url\(["']?([^"')]+)["']?\)/.exec(bg || '');
      if (m && picMap.has(fp(m[1])) && (el.__rkPic = el.__rkPic || fp(m[1]))) el.style.setProperty('background-image', `url("${picMap.get(fp(m[1]))}")`, 'important');
    }
  }
  if (picMap.size) new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.tagName === 'IMG' || n.querySelector)) swapPics(n.tagName === 'IMG' ? n.parentElement : n); })
    .observe(document.documentElement, { childList: true, subtree: true });

  /* the sample's sections: hide some, change their order, copy them. The same elements move, so their animations go
     with them. A copy is the section cloned as it stands: its CSS motion and hover effects come along; motion the site's
     scripts start on the original doesn't, so a copy shows its end state instead of waiting for it. */
  /* A section is known by a key made of what it is and what it says, not by its place: sites add and drop wrappers and
     loaders while they start, so "the 3rd section" can change, while "the section that says Vertical" doesn't. */
  let copies = [];   // [{ of: key of the section copied, el }], in the order you made them: copy k is "copy:k"
  const sectionsAll = () => [...sectionsNow(), ...copies.map(c => c.el).filter(Boolean)];
  function secKeys(list = sectionsNow()) {
    const seen = {};
    return list.map(el => { const k = `${el.tagName.toLowerCase()}.${(el.classList[0] || '')}|${labelOf(el).slice(0, 40)}`; seen[k] = (seen[k] || 0) + 1; return seen[k] > 1 ? `${k}#${seen[k]}` : k; });
  }
  const byKey = () => { const list = sectionsNow(), keys = secKeys(list), m = new Map(keys.map((k, i) => [k, list[i]])); copies.forEach((c, k) => { if (c.el) m.set('copy:' + k, c.el); }); return m; };
  const HIDDEN_NOW = cs => parseFloat(cs.opacity) < 0.05 || cs.visibility === 'hidden' || /inset\(\s*(9\d|100)%|polygon\(\s*0(px|%)? 0(px|%)?,\s*0(px|%)? 0/.test(cs.clipPath || '');
  function makeCopy(of) {
    const src = byKey().get(of); if (!src || /^copy:/.test(of)) return null;
    const el = src.cloneNode(true), from = [src, ...src.querySelectorAll('*')], to = [el, ...el.querySelectorAll('*')];
    from.forEach((o, k) => {
      const c = to[k]; if (!c || !c.style) return;
      const cs = getComputedStyle(o), far = /translate[XY3d]*\(\s*-?(9\d|1\d\d)%/.test(o.style.transform || '');
      if (HIDDEN_NOW(cs) || far) for (const p of ['opacity', 'visibility', 'clip-path', 'transform', 'translate']) c.style.removeProperty(p);
      if (o.__rkWords) c.__rkWords = o.__rkWords; if (o.__rkPic) c.__rkPic = o.__rkPic;
    });
    el.setAttribute('data-rk-copy', of);
    // a section laid over the page (fixed or absolute) would sit exactly on its original: the copy goes in the flow
    if (/^(fixed|absolute)$/.test(getComputedStyle(src).position)) el.style.cssText += ';position:relative!important;inset:auto!important;transform:none!important';
    return el;
  }
  /* where an element is: which one of the same words (or the same picture) it is, on the page or in one copy.
     Words and pictures stay put while a site rebuilds its wrappers as it starts, so this finds it again on a replay. */
  const ownWords = el => el.__rkWords || norm(el);
  // a shape with no words or picture of its own is known by what it is: its tag and first class ("div.dot", "svg circle")
  const sig = e => 'el:' + e.tagName.toLowerCase() + '.' + (typeof e.className === 'string' ? e.className.trim().split(/\s+/)[0] : (e.getAttribute('class') || '').split(' ')[0]);
  function twinsIn(scope, was, pic, el) {
    const out = [];
    for (const e of (scope || document.body).querySelectorAll('*')) {
      if (!scope && e.closest('[data-rk-copy],[data-rk]')) continue;
      if (el ? sig(e) === was : pic ? (e.__rkPic || picKey(e)) === was && (e.tagName === 'IMG' || e.offsetWidth * e.offsetHeight > 6000) : ownWords(e) === was && ![...e.children].some(c => ownWords(c) === was)) out.push(e);
    }
    return out;
  }
  function addr(el) {
    const host = el.closest('[data-rk-copy]'), copy = host ? copies.findIndex(c => c.el === host) : null;
    const pic = el.hasAttribute('data-rk-pic') || (el.tagName === 'IMG');
    let was = pic ? el.__rkPic || picKey(el) : ownWords(el), shape = false;
    if (!pic && (!was || was.length > 300)) { was = sig(el); shape = true; }
    if (!was) return null;
    return { copy: copy != null && copy >= 0 ? copy : null, was: was.slice(0, 4000), n: Math.max(0, twinsIn(host, was, pic, shape).indexOf(el)), pic, el: shape };
  }
  function at(a) {
    if (!a || !a.was) return null;
    const scope = a.copy != null ? copies[a.copy] && copies[a.copy].el : null; if (a.copy != null && !scope) return null;
    return twinsIn(scope, a.was, a.pic, a.el)[a.n || 0] || null;
  }
  function setPic(el, to) {
    if (!el.__rkPic) el.__rkPic = picKey(el);   // still known by its own picture, so a replay finds the same one
    if (el.tagName === 'IMG') { el.removeAttribute('srcset'); el.removeAttribute('loading'); el.src = to; const pic = el.closest('picture'); if (pic) pic.querySelectorAll('source').forEach(x => x.remove()); }
    else el.style.setProperty('background-image', `url("${to}")`, 'important');
  }
  function applySpots(list) {
    for (const s of list || []) {
      const el = at(s.at); if (!el) continue;
      if (s.css) { applyCss(el, s.css); continue; }
      if (s.anim) { if (JSON.stringify(s.anim) !== el.__rkAnimKey) { el.__rkAnimKey = JSON.stringify(s.anim); applyAnims(el, s.anim); } continue; }
      if (s.pic) { if (picKey(el) !== s.pic) setPic(el, s.pic); }
      else if (typeof s.text === 'string' && norm(el) !== s.text) { el.__rkWords = el.__rkWords || norm(el); el.textContent = s.text; if (el === chosen) choose(el); }
    }
  }
  let spots = cfg.spots || [], lay = cfg.layout || null;
  window.__rkSampleSections = () => sectionsAll();   // for tests
  function layout(l) {
    const list = sectionsNow(); if (!l || !list.length) return;
    applySpots(spots.filter(s => s.at && s.at.copy == null));   // a copy takes its original as you left it
    const want = (l.copies || []).filter(k => typeof k === 'string'), old = copies;
    copies = want.map((of, k) => (old[k] && old[k].of === of && old[k].el ? old[k] : { of, el: makeCopy(of) }));   // a copy whose section isn't there (yet) keeps its number
    for (const c of old) if (c.el && !copies.includes(c)) c.el.remove();
    const map = byKey(), keys = [...map.keys()], parentEl = list[0].parentElement;
    // what follows the last section as the page has it now (earlier moves may have put another one last)
    const here = [...list, ...copies.map(c => c.el)].filter(e => e && e.parentNode === parentEl).sort((a, b) => a.compareDocumentPosition(b) & 4 ? -1 : 1), anchor = here.length ? here[here.length - 1].nextSibling : null;
    const order = (l.order || []).filter(k => map.has(k));
    for (const k of keys) if (!order.includes(k)) {   // not placed by you: a copy right after its original, anything else where it was
      const c = /^copy:(\d+)$/.exec(k), src = c ? copies[+c[1]].of : keys[keys.indexOf(k) - 1], at = src ? order.lastIndexOf(src) : -1;
      order.splice(at < 0 ? (c ? order.length : 0) : at + 1, 0, k);
    }
    for (const k of order) parentEl.insertBefore(map.get(k), anchor && anchor.parentNode === parentEl ? anchor : null);
    for (const [k, el] of map) el.style.display = (l.hidden || []).includes(k) ? 'none' : '';
    applySpots(spots);
    refresh();
  }
  function refresh() {   // scroll-linked motion measures positions: tell it they changed
    try { const ST = window.ScrollTrigger || (window.gsap && gsap.core && gsap.core.globals().ScrollTrigger); if (ST && ST.refresh) ST.refresh(); } catch (e) {}
    try { if (window.lenis && lenis.resize) lenis.resize(); } catch (e) {}
    dispatchEvent(new Event('resize'));
  }
  // a section's name: its heading, else its biggest words, else a picture's description
  const once = t => t.replace(/(^|\s)(\S+)(?:\s+\2)+(?=\s|$)/g, '$1$2');   // “(Format) (Format) (Format)” once
  function labelOf(el) {
    const h = el.querySelector('h1,h2,h3'); if (h && ownWords(h)) return once(ownWords(h));
    let best = '', size = 0, n = 0;
    for (const t of el.querySelectorAll('p,span,div,a,li,strong,b,em,small')) {
      if (++n > 500) break; if (t.childElementCount > 3) continue;
      const w = ownWords(t); if (!w || w.length > 90 || !visible(t)) continue;
      const fs = parseFloat(getComputedStyle(t).fontSize); if (fs > size) { size = fs; best = w; }
    }
    if (best) return once(best);
    const img = el.querySelector('img[alt]:not([alt=""]),[aria-label]');
    return img ? (img.getAttribute('alt') || img.getAttribute('aria-label') || '').trim() : '';
  }
  // in page order; a section with no words of its own is named by its place
  function sectionList() {
    const map = byKey(), out = [], names = new Map();
    const els = [...map.values()].sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1));
    let n = 0;
    for (const el of els) {
      const key = [...map].find(([, e]) => e === el)[0], c = /^copy:(\d+)$/.exec(key), of = c ? copies[+c[1]].of : null;
      const name = c ? 'Copy of ' + (names.get(of) || 'a section') : labelOf(el).slice(0, 60) || `Section ${n + 1}`;
      if (!c) { names.set(key, name); n++; }
      out.push({ i: out.length, key, label: name, h: Math.round(el.getBoundingClientRect().height), copyOf: of });
    }
    return out;
  }

  /* ---------- talking to sample.js ---------- */
  // only animations that run on time: scroll-driven ones follow the scroll (and changing their rate can crash Chrome)
  const timed = () => (document.getAnimations ? document.getAnimations() : []).filter(a => !a.timeline || a.timeline === document.timeline);
  function setSpeed(s) {
    clock.set(paused ? 0 : s);   // held motion stays held when the speed changes
    if (paused) return;
    for (const a of timed()) if (a.playbackRate !== s) try { a.playbackRate = s; } catch (e) {}
  }
  let speedNow = cfg.speed || 1;
  const kindOf = s => (s.css ? 'css' : s.anim ? 'anim' : s.text != null ? 'text' : s.pic ? 'pic' : '');
  /* the site's own CSS animations, retimed from the panel (name -> { dur seconds, easing }) */
  const tweaks = new Map(Object.entries(cfg.cssAnims || {}).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => [k, { dur: +v.dur, ease: M && v.ease ? M.easeCss(v.ease) : '' }]));
  function tweak() {
    if (!tweaks.size) return;
    for (const a of document.getAnimations ? document.getAnimations() : []) {
      const t = a.animationName && tweaks.get(a.animationName); if (!t || !a.effect || !a.effect.updateTiming) continue;
      const want = {}; if (t.dur >= 0.05 && t.dur <= 60) want.duration = t.dur * 1000; if (t.ease) want.easing = t.ease;
      const now = a.effect.getTiming(); if (!a.__rkOrig) a.__rkOrig = { duration: now.duration, easing: now.easing };
      if ((want.duration == null || now.duration === want.duration) && (!want.easing || now.easing === want.easing)) continue;
      try { a.effect.updateTiming(want); } catch (e) {}
    }
  }
  setInterval(tweak, 700);
  // hold everything still while you edit: CSS and Web Animations, GSAP's clock, and the page's own clock
  let paused = false, held = [];
  function pauseAll(on) {
    paused = on;
    try { const g = window.gsap; if (g && g.globalTimeline) g.globalTimeline.paused(on); } catch (e) {}
    clock.set(on ? 0 : speedNow);
    if (on) { held = timed().filter(a => a.playState === 'running'); for (const a of held) try { a.pause(); } catch (e) {} }
    else { for (const a of held) try { a.play(); } catch (e) {} held = []; }
  }
  // CSS animations started later get the speed too
  setInterval(() => { if (speedNow !== 1 && !paused) for (const a of timed()) if (a.playbackRate !== speedNow) try { a.playbackRate = speedNow; } catch (e) {} }, 700);
  addEventListener('message', e => {
    const d = e.data; if (!e.source || e.source !== peer() || !d || !d.rkSampleDo) return;
    if (d.rkSampleDo === 'read') report();
    if (d.rkSampleDo === 'look') {
      recipe = d.recipe || null;
      if (JSON.stringify(d.font || null) !== JSON.stringify(fonts)) setFonts(d.font || null);
      paint();
    }
    if (d.rkSampleDo === 'speed') { speedNow = +d.speed || 1; setSpeed(speedNow); }
    if (d.rkSampleDo === 'scroll') scrollTo({ top: d.y || 0 });
    if (d.rkSampleDo === 'text') setText(String(d.was || ''), String(d.now || ''));
    if (d.rkSampleDo === 'edit') editMode(!!d.on);
    if (d.rkSampleDo === 'fill') say({ filled: fill(Array.isArray(d.content) ? d.content : []) });
    if (d.rkSampleDo === 'layout') { if (Array.isArray(d.spots)) spots = d.spots; lay = d.layout; layout(d.layout); report(); }
    if (d.rkSampleDo === 'spot' && d.spot && d.spot.at) {   // a style or words for one element, from the panel
      const sp = d.spot, k = kindOf(sp); spots = spots.filter(x => !(same(x.at, sp.at) && kindOf(x) === k)).concat(k ? [sp] : []);
      const el = at(sp.at); if (el) { if (sp.css) applyCss(el, sp.css); else if (sp.anim) { el.__rkAnimKey = JSON.stringify(sp.anim); applyAnims(el, sp.anim); if (d.play && !paused) for (const x of el.__rkAnims) { x.currentTime = 0; x.play(); } } else if (sp.text != null) { el.__rkWords = el.__rkWords || norm(el); el.textContent = sp.text; } }
    }
    if (d.rkSampleDo === 'unspot' && d.at) {
      const el = at(d.at), anim = d.kind === 'anim'; spots = spots.filter(x => !((anim ? x.anim : x.css) && same(x.at, d.at)));
      if (el) { if (anim) { el.__rkAnimKey = ''; applyAnims(el, []); } else applyCss(el, {}); }
    }
    // the timeline: play every animation of yours from the start, or hold them all at one moment
    if (d.rkSampleDo === 'anim-play') for (const x of allMine()) { x.currentTime = 0; if (!paused) x.play(); }   // held motion stays held
    if (d.rkSampleDo === 'anim-seek' && Number.isFinite(+d.t)) for (const x of allMine()) { x.pause(); x.currentTime = Math.max(0, +d.t); }
    if (d.rkSampleDo === 'select' && d.at) { const el = at(d.at); if (el) { el.scrollIntoView({ block: 'center' }); choose(el, el.hasAttribute('data-rk-pic') ? { key: picKey(el), at: addr(el) } : null); } }
    if (d.rkSampleDo === 'pause') pauseAll(!!d.on);
    if (d.rkSampleDo === 'css-anim' && typeof d.name === 'string') {
      const name = d.name.slice(0, 120);
      // "as built" for both: its own timing comes back
      if (d.dur == null && !d.ease) { tweaks.delete(name); for (const a of document.getAnimations()) if (a.animationName === name && a.__rkOrig) try { a.effect.updateTiming(a.__rkOrig); } catch (e) {} }
      else { tweaks.set(name, { dur: d.dur == null ? NaN : +d.dur, ease: M && d.ease ? M.easeCss(d.ease) : '' }); for (const a of document.getAnimations()) if (a.animationName === name && a.__rkOrig) try { a.effect.updateTiming(a.__rkOrig); } catch (e) {} tweak(); }
    }
    if (d.rkSampleDo === 'grab' && d.at) {
      const el = at(d.at), G = typeof RkGrab !== 'undefined' ? RkGrab : null;
      if (!el || !G) say({ grabbed: { kind: d.kind, data: null } });
      else if (d.kind === 'svg') say({ grabbed: { kind: 'svg', data: G.svgOf(el) } });
      else G.pngOf(el, 2).then(data => say({ grabbed: { kind: 'png', data } }), () => say({ grabbed: { kind: 'png', data: null } }));
    }
    if (d.rkSampleDo === 'drawn' && typeof d.was === 'string') { if (d.now) drawMap.set(d.was, String(d.now)); else drawMap.delete(d.was); }
    if (d.rkSampleDo === 'pic' && typeof d.to === 'string') {
      if (d.at) { spots = spots.filter(s => !(s.pic && JSON.stringify(s.at) === JSON.stringify(d.at))).concat([{ at: d.at, pic: d.to }]); applySpots(spots); }
      else if (d.from) { picMap.set(d.from, d.to); for (const el of document.querySelectorAll('img[src],[data-rk-pic]')) if (picKey(el) === d.from) setPic(el, d.to); swapPics(); }
      if (editing) editMode(true);
    }
  });
  // new stylesheets (a site that loads CSS later) get the current look
  let later = 0;
  new MutationObserver(ms => { if ((recipe || fonts) && !later && ms.some(m => [...m.addedNodes].some(n => n.tagName === 'STYLE' || n.tagName === 'LINK'))) later = setTimeout(() => { later = 0; paint(); }, 120); })
    .observe(document.documentElement, { childList: true, subtree: true });
  // on a live site the page has long loaded: your saved edits go straight on, and it says what it read
  if (cfg.live) setTimeout(() => { if (cfg.recipe) { recipe = cfg.recipe; paint(); } applySpots(spots); tweak(); report(); }, 0);
  addEventListener('load', () => {
    if (cfg.recipe || cfg.font) { recipe = cfg.recipe || null; if (cfg.font) setFonts(cfg.font); paint(); }
    if (speedNow !== 1) setSpeed(speedNow);
    swapPics();
    // sites drop loaders and add wrappers while they start: your layout is put in again until its sections settle
    let lastKeys = '';
    const settle = () => { const k = secKeys().join('\n'); if (k === lastKeys && settle.n) return; lastKeys = k; settle.n = 1; if (lay) layout(lay); else applySpots(spots); swapPics(); report(); };
    for (const t of [1800, 3500, 6000, 9000]) setTimeout(settle, t);
  });
  say({ hello: true });
})();

if (typeof module !== 'undefined') module.exports = RkSample;

