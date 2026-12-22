/* Cursor group in the full preview's Edit panel: change what follows the pointer on any page, or design a new cursor.
   Needs app.js (PAGE_PASSES), engine.js (injectHeadStart, jsonForScript) and motion.js (window.editPanel).

   How it works
   - Finding: the page is sent pretend pointer moves, and whatever keeps up with them is its cursor. No names or
     frameworks are assumed. Runs only in the editor (find() in cursorRuntime).
   - Changing: one script at the top of <head> (cursorRuntime) marks the cursor's parts and says what the pointer is
     over (normal, link, button, picture, scene). The looks are plain CSS written against those marks (cursorCss).
   - Saving: an edit is {cursor: config} in style.edits, a whole snapshot each time, so Undo just drops the last one. */

/* ---------- plain helpers (tests/cursor.test.js) ---------- */
const CUR_STATES = ['normal', 'link', 'button', 'picture', 'scene'];
const CUR_SHAPES = ['circle', 'rounded', 'square', 'diamond', 'cross', 'star'];
const CUR_CLIPS = {
  diamond: 'polygon(50% 0,100% 50%,50% 100%,0 50%)',
  cross: 'polygon(44% 0,56% 0,56% 44%,100% 44%,100% 56%,56% 56%,56% 100%,44% 100%,44% 56%,0 56%,0 44%,44% 44%)',
  star: 'polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)',
};
// A saved edit comes from storage or a file, and what was found comes from the page: keep only what has the right shape.
// Pictures are kept once, in config.images {key: data URL}; a look only names one.
function cleanImages(m) {
  const out = {}; for (const [k, v] of Object.entries(m && typeof m === 'object' ? m : {}).slice(0, 40))
    if (/^[a-z0-9]{1,24}$/.test(k) && typeof v === 'string' && v.length < 3e6 && /^data:image\/(png|jpeg|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(v)) out[k] = v;
  return out;
}
function cleanLook(l, images) {
  const out = {}, hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  if (!l || typeof l !== 'object') return out;
  const num = (k, lo, hi) => { if (Number.isFinite(l[k])) out[k] = Math.min(hi, Math.max(lo, l[k])); };
  num('size', 1, 400); num('line', 0, 40); num('glow', 0, 120); num('opacity', 0, 100);
  if (CUR_SHAPES.includes(l.shape)) out.shape = l.shape;
  if (l.fill === 'none' || hex(l.fill)) out.fill = l.fill;
  for (const k of ['lineColor', 'glowColor']) if (hex(l[k])) out[k] = l[k];
  if (typeof l.invert === 'boolean') out.invert = l.invert;
  if (typeof l.label === 'string' && l.label.trim()) out.label = l.label.trim().slice(0, 24);
  if (typeof l.image === 'string' && images && Object.hasOwn(images, l.image)) out.image = l.image;
  return out;
}
function cleanPlace(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.path) || p.path.length > 60) return null;
  const path = p.path.filter(x => Array.isArray(x) && typeof x[0] === 'string' && /^[a-z][a-z0-9-]*$/i.test(x[0]) && Number.isInteger(x[1]) && x[1] >= 0).map(x => [x[0], x[1]]);
  if (path.length !== p.path.length) return null;
  const out = { path };
  if (typeof p.cls === 'string' && /^[\w-]{1,80}$/.test(p.cls)) out.cls = p.cls;
  return out;
}
function cleanCursor(c) {
  if (!c || typeof c !== 'object') return null;
  const images = cleanImages(c.images), used = {};
  const mover = m => {
    const looks = {};
    for (const s of CUR_STATES) { const l = cleanLook(m && m.looks && m.looks[s], images); if (l.image) used[l.image] = images[l.image]; if (Object.keys(l).length) looks[s] = l; }
    const out = { looks };
    if (m && Number.isFinite(m.trail)) out.trail = Math.min(100, Math.max(0, m.trail));
    if (m && m.springy === true) out.springy = true;
    return out;
  };
  const places = l => (Array.isArray(l) ? l : []).slice(0, 80).map(cleanPlace).filter(Boolean), h = c.hover || {}, out = {
    mode: ['keep', 'own', 'normal'].includes(c.mode) ? c.mode : 'keep',
    parts: (Array.isArray(c.parts) ? c.parts : []).slice(0, 4).map(p => {
      const place = cleanPlace(p && p.place); if (!place) return null;
      const m = { place, ...mover(p) }; if (Number.isFinite(p.inner) && p.inner > 0) m.inner = p.inner; return m;
    }).filter(Boolean),
    own: mover(c.own), hover: {},
  };
  if (['grow', 'lift', 'glow', 'pull'].includes(h.button)) out.hover.button = h.button;
  if (['underline', 'fade', 'grow'].includes(h.link)) out.hover.link = h.link;
  const pull = places(h.pullOn), text = places(h.textOn);
  if (Number.isFinite(h.pull) && pull.length) { out.hover.pull = Math.min(300, Math.max(0, h.pull)); out.hover.pullOn = pull; }
  if (h.text === false && text.length) { out.hover.text = false; out.hover.textOn = text; }
  if (Object.keys(used).length) out.images = used;
  return out;
}
// nothing changed yet, or changed back: pages go out without the script
const curIdle = c => !c || (c.mode === 'keep' && !Object.keys(c.hover).length && c.parts.every(p => p.trail == null && !Object.keys(p.looks).length));
// Reskin moves a part itself once its size or trail is changed: that keeps it centred, whatever way the page placed it.
const curMoves = p => p.trail != null || (!p.inner && Object.values(p.looks).some(l => l.size != null));
function lookCss(l, inner) {
  const d = [], put = (k, v) => d.push(k + ':' + v + '!important');
  if (l.size != null) {
    if (inner) put('scale', String(+(l.size / inner).toFixed(3)));
    else { put('box-sizing', 'border-box'); for (const k of ['width', 'height']) { put(k, l.size + 'px'); put('min-' + k, '0'); put('max-' + k, 'none'); } }
  }
  if (l.shape) { put('border-radius', { circle: '50%', rounded: '28%' }[l.shape] || '0'); put('clip-path', CUR_CLIPS[l.shape] || 'none'); }
  if (l.fill) { put('background-color', l.fill === 'none' ? 'transparent' : l.fill); if (!l.image) put('background-image', 'none'); }
  if (l.image) { put('background-image', 'var(--rk-cur-' + l.image + ')'); put('background-size', 'contain'); put('background-position', 'center'); put('background-repeat', 'no-repeat'); }
  // outline and glow share one shadow, so either one replaces the page's own outline and glow
  if (l.line != null || l.glow != null) {
    const s = []; if (l.line) s.push('inset 0 0 0 ' + l.line + 'px ' + (l.lineColor || '#ffffff')); if (l.glow) s.push('0 0 ' + l.glow + 'px ' + (l.glowColor || '#ffffff'));
    if (l.line != null) put('border', '0'); put('box-shadow', s.join(',') || 'none');
  }
  if (l.opacity != null) put('opacity', String(l.opacity / 100));
  if (l.invert != null) put('mix-blend-mode', l.invert ? 'difference' : 'normal');
  return d.join(';');
}
function cursorCss(c) {
  const css = [], rule = (s, d) => { if (d) css.push(s + '{' + d + '}'); };
  const ease = ['width', 'height', 'background-color', 'border-radius', 'box-shadow', 'opacity', 'scale'].map(k => k + ' .25s').join(',');
  const at = 'left:0!important;top:0!important;right:auto!important;bottom:auto!important;margin:0!important;position:fixed!important;translate:none!important;rotate:none!important;'
    + 'transform:translate3d(calc(var(--rk-x,-200px) - 50%),calc(var(--rk-y,-200px) - 50%),0)!important;transition:' + ease + '!important';
  if (c.mode === 'keep') c.parts.forEach((p, i) => {
    if (curMoves(p)) rule(`[data-rk-cur-part="${i}"]`, at + (p.inner ? '' : ';scale:none!important'));
    // pictures and scenes look like Normal until they get a look of their own; links and buttons keep the page's
    const looks = { ...p.looks }; for (const s of ['picture', 'scene']) if (looks.normal) looks[s] = { ...looks.normal, ...looks[s] };
    for (const s of CUR_STATES) if (looks[s]) rule(`[data-rk-cur-look="${i}"][data-rk-cur-over="${s}"]`, lookCss(looks[s], p.inner));
  });
  else {
    const own = c.mode === 'own', fine = [];
    if (own) {
      rule('[data-rk-cursor-own]', at + ';pointer-events:none;z-index:2147483646;display:grid;place-items:center;visibility:hidden;font:600 12px/1 system-ui,sans-serif;color:#fff;white-space:nowrap');
      rule('[data-rk-cursor-own].on', 'visibility:visible');
      rule('[data-rk-cursor-own]', lookCss({ shape: 'circle', size: 16, fill: '#ff5b37', ...c.own.looks.normal }));   // the normal look is the base of the others
      for (const s of CUR_STATES.slice(1)) if (c.own.looks[s]) rule(`[data-rk-cursor-own][data-rk-cur-over="${s}"]`, lookCss(c.own.looks[s]));
      fine.push('html,html *{cursor:none!important}');
    } else fine.push('html,html *{cursor:auto!important}html :is(a[href],a[href] *,button,button *,[role=button],select,summary,label){cursor:pointer!important}');
    fine.push('html :is(input:not([type=button],[type=submit],[type=checkbox],[type=radio],[type=range]),textarea,[contenteditable=true]){cursor:text!important}');
    css.push('@media(hover:hover) and (pointer:fine){' + fine.join('') + '[data-rk-cur-part],.rk-ring{visibility:hidden!important;opacity:0!important}}');
  }
  const btn = '[data-rk-cur-btn]', link = 'a[href]:not([data-rk-cur-btn])', b = c.hover.button, l = c.hover.link;
  if (b === 'grow' || b === 'lift' || b === 'glow') {
    rule(btn, 'transition:scale .25s,translate .25s,box-shadow .25s,background-color .25s,color .25s!important');
    rule(btn + ':hover', { grow: 'scale:1.07!important', lift: 'translate:0 -4px!important;box-shadow:0 10px 24px #0003!important', glow: 'box-shadow:0 0 26px 2px currentColor!important' }[b]);
  }
  if (b === 'pull') rule(btn, 'translate:var(--rk-px,0px) var(--rk-py,0px)!important;transition:translate .18s ease-out!important');
  if (l) {
    rule(link, 'transition:scale .2s,opacity .2s,text-underline-offset .2s!important');
    rule(link + ':hover', { underline: 'text-decoration:underline!important;text-decoration-thickness:1px!important;text-underline-offset:.3em!important', fade: 'opacity:.55!important', grow: 'scale:1.06!important' }[l]);
  }
  return css.join('\n');
}

/* ---------- in the page: first thing in <head> ---------- */
// Self-contained: its source text is put in the page. watch = in the editor (takes changes, and can look for the cursor).
function cursorRuntime(cfg, css, watch) {
  if (window.__rkCursor) return; window.__rkCursor = 1;
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const mark = document.createElement('style'); mark.setAttribute('data-rk-cursor-css', '');
  let movers = [], x = innerWidth / 2, y = innerHeight / 2, over = 'normal', seen = false, hold = null, running = false, last = 0, own = null, lastTarget = null, finding = false;

  /* hover handlers the page puts on its own elements: how strongly a button is pulled, and text effects, are changed here */
  const add = EventTarget.prototype.addEventListener, drop = EventTarget.prototype.removeEventListener, wrapped = new WeakMap(), heard = [];
  const KINDS = /^(pointer|mouse)(move|enter|over)$/, uses = c => c.hover.pull != null || c.hover.text === false;
  let pullEls = new Set(), textEls = new Set();
  if (watch || uses(cfg)) {
    EventTarget.prototype.addEventListener = function (type, fn, opt) {
      if (!(this instanceof Element) || !fn || !KINDS.test(type)) return add.call(this, type, fn, opt);
      if (watch) heard.push([this, type]);
      let w = wrapped.get(fn);
      if (!w) wrapped.set(fn, w = function (e) {
        const el = e.currentTarget, move = /move$/.test(e.type);
        if (!move && textEls.has(el)) return;
        const call = ev => typeof fn === 'function' ? fn.call(this, ev) : fn.handleEvent(ev);
        if (!move || cfg.hover.pull == null || !pullEls.has(el)) return call(e);
        // the handler hears a pointer nearer to (or further from) the middle, so it pulls less (or more)
        const r = el.getBoundingClientRect(), k = cfg.hover.pull / 100, dx = (r.left + r.width / 2 - e.clientX) * (1 - k), dy = (r.top + r.height / 2 - e.clientY) * (1 - k);
        return call(new Proxy(e, { get(t, p) { const v = t[p]; return typeof v === 'function' ? v.bind(t) : /^(client|page|offset|layer|screen)?X$/i.test(p) ? v + dx : /^(client|page|offset|layer|screen)?Y$/i.test(p) ? v + dy : v; } }));
      });
      return add.call(this, type, w, opt);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opt) {
      if (this instanceof Element && fn && KINDS.test(type) && wrapped.has(fn)) drop.call(this, type, wrapped.get(fn), opt);
      return drop.call(this, type, fn, opt);
    };
  }

  /* where an element is: a class only it has, else its place counted without Reskin's own elements */
  const mine = el => [...el.attributes].some(a => /^data-rk-(ui|cursor)/.test(a.name));
  const kids = (p, tag) => [...p.children].filter(e => e.localName === tag && !mine(e));
  function place(el) {
    const path = []; for (let n = el; n && n !== document.body; n = n.parentElement) { if (!n.parentElement) return null; path.unshift([n.localName, kids(n.parentElement, n.localName).indexOf(n)]); }
    const names = [...el.classList].filter(c => /^[\w-]{1,80}$/.test(c) && document.getElementsByClassName(c).length === 1);
    const cls = names.find(c => /cur|point|follow|dot|ring|mouse/i.test(c)) || names[0]; return cls ? { path, cls } : { path };
  }
  function resolve(p) {
    if (p.cls) { const l = document.getElementsByClassName(p.cls); if (l.length === 1) return l[0]; }
    let n = document.body; for (const [tag, i] of p.path) { n = n && kids(n, tag)[i]; } return n && n !== document.body ? n : null;
  }
  // what shows: a wrapper with nothing painted hands over to the first painted element inside it
  const painted = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return r.width > 1 && (!/^rgba\(.*, 0\)$|^transparent$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none' || /^(img|svg|canvas|video)$/.test(e.localName)); };
  const shown = el => painted(el) ? el : [...el.querySelectorAll('*')].slice(0, 40).find(painted) || el;

  const isBtn = new WeakMap();
  function button(el) {
    if (!isBtn.has(el)) {
      let b = el.matches('button,[role=button],input[type=submit],input[type=button]') || /(^|[\s_-])(btn|button|cta|pill)/i.test(el.getAttribute('class') || '');
      if (!b) { const s = getComputedStyle(el); b = parseFloat(s.paddingLeft) >= 8 && parseFloat(s.paddingTop) >= 4 && (!/^rgba\(.*, 0\)$/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || /inset/.test(s.boxShadow)); }
      isBtn.set(el, b);
    }
    return isBtn.get(el);
  }
  function kindAt(t) {
    if (!t || !t.closest) return 'normal';
    const press = t.closest('a[href],button,[role=button],input[type=submit],input[type=button],summary');
    if (press) return button(press) ? 'button' : 'link';
    if (t.closest('img,picture,video')) return 'picture';
    if (t.localName === 'canvas') return 'scene';
    const under = document.elementsFromPoint(x, y);
    if (under.some(e => e.localName === 'canvas' && e.getBoundingClientRect().width > 160)) return 'scene';
    return under.slice(0, 4).some(e => /^(img|video)$/.test(e.localName)) ? 'picture' : 'normal';
  }
  const setOver = k => { over = k; for (const m of movers) if (m.look.getAttribute('data-rk-cur-over') !== k) m.look.setAttribute('data-rk-cur-over', k); label(); };
  function label() { if (!own) return; const l = cfg.own.looks, t = ((l[over] || {}).label ?? (l.normal || {}).label) || ''; if (own.textContent !== t) own.textContent = t; }

  /* movement: the same speed on a 60 Hz and a 144 Hz screen */
  function step(now) {
    const dt = Math.min(.25, (now - last) / 1000 || .016); last = now; let busy = false;
    for (const m of movers) {
      if (!m.moves || !m.el.isConnected) continue;
      const tau = still ? 0 : (m.set.trail ?? 0) * .004;
      if (!tau) { m.x = x; m.y = y; m.vx = m.vy = 0; }
      else if (m.set.springy) { const w = 2.6 / tau, n = Math.max(1, Math.ceil(dt * w * 4)), h = dt / n; for (let i = 0; i < n; i++) { m.vx += ((x - m.x) * w * w - .7 * w * m.vx) * h; m.vy += ((y - m.y) * w * w - .7 * w * m.vy) * h; m.x += m.vx * h; m.y += m.vy * h; } }
      else { const k = 1 - Math.exp(-dt / tau); m.x += (x - m.x) * k; m.y += (y - m.y) * k; }
      if (Math.abs(x - m.x) + Math.abs(y - m.y) + (Math.abs(m.vx) + Math.abs(m.vy)) / 60 > .2) busy = true;
      put(m);
      // a page that moves a whole wrapper (smooth scrolling) shifts what's "fixed" inside it: measure and cancel that
      if (m.el !== own) { const r = m.el.getBoundingClientRect(), ex = r.left + r.width / 2 - m.x, ey = r.top + r.height / 2 - m.y; if (Math.abs(ex) + Math.abs(ey) > 1) { m.ox -= ex; m.oy -= ey; put(m); busy = busy || !m.fixed; m.fixed = true; } }
    }
    if (busy) requestAnimationFrame(step); else running = false;
  }
  const put = m => { m.el.style.setProperty('--rk-x', (m.x + m.ox).toFixed(1) + 'px'); m.el.style.setProperty('--rk-y', (m.y + m.oy).toFixed(1) + 'px'); };
  const wake = () => { if (!running && movers.some(m => m.moves)) { running = true; last = performance.now(); requestAnimationFrame(step); } };
  const mover = (el, look, set, moves) => ({ el, look, set, moves, x, y, vx: 0, vy: 0, ox: 0, oy: 0 });

  const sheet = () => css + Object.entries(cfg.images || {}).map(([k, v]) => `\n:root{--rk-cur-${k}:url("${v}")}`).join('');
  function bind() {
    if (!document.body || finding) return;
    if (!mark.isConnected) (document.head || document.documentElement).append(mark);
    const text = sheet(); if (mark.textContent !== text) mark.textContent = text;
    // parts are marked in every mode: a designed cursor hides them
    cfg.parts.forEach((p, i) => {
      const el = resolve(p.place), old = movers.find(m => m.i === i);
      const moves = cfg.mode === 'keep' && (p.trail != null || (!p.inner && Object.values(p.looks).some(l => l.size != null)));
      if (old && old.el === el && old.look.isConnected) { old.set = p; if (moves && !old.moves) { old.x = x; old.y = y; } old.moves = moves; return; }
      if (old) movers = movers.filter(m => m !== old);
      if (!el) return;
      const look = p.inner ? shown(el) : el, m = mover(el, look, p, moves); m.i = i;
      el.setAttribute('data-rk-cur-part', i); look.setAttribute('data-rk-cur-look', i); look.setAttribute('data-rk-cur-over', over); movers.push(m); if (seen) put(m);
    });
    if (cfg.mode === 'own' && fine) {
      if (!own) { own = document.createElement('div'); own.setAttribute('data-rk-cursor-own', ''); own.setAttribute('aria-hidden', 'true'); own.setAttribute('data-rk-cur-over', over); movers.push(mover(own, own, cfg.own, true)); }
      movers.find(m => m.el === own).set = cfg.own;
      if (!own.isConnected) document.documentElement.append(own);
      own.classList.toggle('on', seen); label();
    } else if (own) { own.remove(); movers = movers.filter(m => m.el !== own); own = null; }
    if (cfg.hover.button) document.querySelectorAll('a[href],button,[role=button],input[type=submit]').forEach(e => { if (!e.hasAttribute('data-rk-cur-btn') && button(e)) e.setAttribute('data-rk-cur-btn', ''); });
    pullEls = new Set((cfg.hover.pullOn || []).map(resolve)); textEls = new Set(cfg.hover.text === false ? cfg.hover.textOn.map(resolve) : []);
    wake();
  }
  let pulled = null;
  function pull(t) {
    const b = cfg.hover.button === 'pull' && fine && !still && t && t.closest ? t.closest('[data-rk-cur-btn]') : null;
    if (pulled && pulled !== b) { pulled.style.removeProperty('--rk-px'); pulled.style.removeProperty('--rk-py'); }
    pulled = b; if (!b) return;
    const r = b.getBoundingClientRect(), s = b.style, px = parseFloat(s.getPropertyValue('--rk-px')) || 0, py = parseFloat(s.getPropertyValue('--rk-py')) || 0;
    s.setProperty('--rk-px', ((x - (r.left + r.width / 2 - px)) * .25).toFixed(1) + 'px'); s.setProperty('--rk-py', ((y - (r.top + r.height / 2 - py)) * .3).toFixed(1) + 'px');
  }
  add.call(window, 'pointermove', e => {
    if (finding || (e.pointerType && e.pointerType !== 'mouse') || (hold && !e.isTrusted)) return;
    x = e.clientX; y = e.clientY; hold = null;
    if (!seen) { seen = true; for (const m of movers) { m.x = x; m.y = y; } if (own) own.classList.add('on'); }
    if (e.target !== lastTarget || e.target.localName === 'canvas') { lastTarget = e.target; setOver(kindAt(e.target)); }
    pull(e.target); wake();
  }, true);
  add.call(document, 'mouseleave', () => { if (own && !hold) own.classList.remove('on'); seen = false; pull(null); });
  // pages add their cursor late, or build it again
  const again = () => { bind(); if (Date.now() - born < 20000 || movers.some(m => !m.el.isConnected)) return; clearInterval(timer); timer = setInterval(bind, 4000); };
  const born = Date.now(); let timer = setInterval(again, 500);
  if (document.readyState === 'loading') add.call(document, 'DOMContentLoaded', bind); else bind();
  if (!watch) return;

  /* ---------- editor only ---------- */
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // a while, and at least n frames: heavy pages draw slowly, and their cursor moves once a frame
  const settle = async (ms, n) => { const t = performance.now(); while (n-- > 0 && performance.now() - t < 2500) await new Promise(r => { requestAnimationFrame(r); setTimeout(r, 800); }); await wait(Math.max(0, ms - performance.now() + t)); };
  let at = null;
  function fake(px, py) {
    const t = document.elementFromPoint(px, py) || document.body, o = { clientX: px, clientY: py, screenX: px, screenY: py, bubbles: true, cancelable: true, composed: true, view: window }, P = { ...o, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    const fire = (el, n, extra) => { el.dispatchEvent(new PointerEvent('pointer' + n, { ...P, ...extra })); el.dispatchEvent(new MouseEvent('mouse' + n, { ...o, ...extra })); };
    if (t !== at) {
      const old = at && at.isConnected ? at : null; at = t;
      if (old) { fire(old, 'out', { relatedTarget: t }); for (let e = old; e && !e.contains(t); e = e.parentElement) fire(e, 'leave', { bubbles: false, relatedTarget: t }); }
      fire(t, 'over', { relatedTarget: old }); const up = []; for (let e = t; e && !(old && e.contains(old)); e = e.parentElement) up.unshift(e);
      for (const e of up) fire(e, 'enter', { bubbles: false, relatedTarget: old });
    }
    fire(t, 'move');
  }
  const mid = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const hexOf = c => { const n = String(c).match(/[\d.]+/g); return n && n.length >= 3 && !(n.length > 3 && +n[3] === 0) ? '#' + n.slice(0, 3).map(v => Math.round(+v).toString(16).padStart(2, '0')).join('') : null; };
  function lookOf(el) {
    const s = getComputedStyle(el), r = el.getBoundingClientRect(), rad = parseFloat(s.borderTopLeftRadius) || 0, pct = /%/.test(s.borderTopLeftRadius);
    const ring = /^(rgba?\([^)]*\)) 0px 0px 0px ([\d.]+)px inset/.exec(s.boxShadow), line = parseFloat(s.borderTopWidth) || (ring ? +ring[2] : 0);
    return { size: Math.round(r.width), shape: rad >= (pct ? 45 : r.width * .45) && r.width ? 'circle' : rad > 0 ? 'rounded' : 'square', fill: hexOf(s.backgroundColor) || 'none', line, lineColor: hexOf(parseFloat(s.borderTopWidth) ? s.borderTopColor : ring ? ring[1] : '') || '#ffffff', opacity: Math.round(s.opacity * 100), invert: s.mixBlendMode === 'difference' };
  }
  async function find() {
    if (finding) return; finding = true;
    // look at the page as it came: set Reskin's own changes aside for a moment
    mark.remove(); if (own) own.remove();
    const W = innerWidth, H = innerHeight, all = [...document.body.querySelectorAll('*')].filter(e => (e instanceof HTMLElement || e instanceof SVGElement) && !e.closest('script,style,noscript,canvas,[data-rk-ui]') && !(e.ownerSVGElement)).slice(0, 15000);
    const spots = [[W * .3, H * .4], [W * .7, H * .62], [W * .45, H * .78]], off = (a, b, p, q) => Math.hypot(b[0] - a[0] - q[0] + p[0], b[1] - a[1] - q[1] + p[1]);
    let from = [W / 2, H / 2], maybe = null; const seenAt = [];
    try {
      fake(...from); await wait(60);
      for (const q of spots) {
        for (let i = 1; i <= 5; i++) { fake(from[0] + (q[0] - from[0]) * i / 5, from[1] + (q[1] - from[1]) * i / 5); await wait(16); }
        await settle(700, 8);
        // trailing cursors are still arriving: wait until nothing that might be one is moving
        const pool = maybe || all; let was = pool.map(mid);
        for (let n = 0; n < 14; n++) { await settle(180, 3); const now = pool.map(mid); const busy = now.some((m, i) => m[2] < W * .5 && Math.hypot(m[0] - was[i][0], m[1] - was[i][1]) > 1.5 && Math.hypot(m[0] - q[0], m[1] - q[1]) < 400); was = now; if (!busy) break; }
        const now = new Map(pool.map((e, i) => [e, was[i]])); seenAt.push(now);
        if (seenAt.length > 1) maybe = pool.filter(e => { const b = now.get(e); return !(b[2] > W * .6 && b[3] > H * .6) && off(seenAt[seenAt.length - 2].get(e), b, from, q) < 14 && Math.hypot(b[0] - q[0], b[1] - q[1]) < 160; });
        from = q;
      }
      let got = maybe.filter(e => !maybe.some(o => o !== e && o.contains(e))).slice(0, 4);
      // how far behind each one trails: jump, and time it
      fake(...spots[0]); await settle(900, 22);
      const parts = got.map(el => { const look = shown(el), p = { place: place(el), look: lookOf(look), name: String(el.getAttribute('class') || el.localName).split(/\s+/)[0].slice(0, 30), ms: 0 }; const w = Math.round(look.getBoundingClientRect().width); if (look !== el && w > 2) p.inner = w; return p; });
      const start = got.map(mid), D = Math.hypot(spots[1][0] - spots[0][0], spots[1][1] - spots[0][1]), t0 = performance.now(), done = got.map(() => 0); fake(...spots[1]);
      while (performance.now() - t0 < 1500 && done.some(d => !d)) { got.forEach((e, i) => { const m = mid(e); if (!done[i] && Math.hypot(m[0] - start[i][0], m[1] - start[i][1]) > D * .9) done[i] = performance.now() - t0; }); await new Promise(r => requestAnimationFrame(r)); }
      parts.forEach((p, i) => { p.ms = Math.round(done[i] || 1500); });
      // hover effects on what can be pressed: does it move with the pointer, do its words change?
      const pulls = [], texts = [], keyOf = e => e.localName + '.' + (e.getAttribute('class') || ''), tried = new Set();
      const own1 = (e, re) => heard.some(([el, t]) => el === e && re.test(t));
      const press = [...document.querySelectorAll('a,button,[role=button]')], like = (e, re) => press.filter(o => keyOf(o) === keyOf(e) && own1(o, re));
      for (const e of press) {
        const r = e.getBoundingClientRect(); if (tried.size >= 6 || r.width < 8 || r.top < 0 || r.left < 0 || r.right > W || r.bottom > H || tried.has(keyOf(e)) || !(own1(e, /move$/) || own1(e, /enter$|over$/))) continue;
        tried.add(keyOf(e)); const words = e.textContent, tr = getComputedStyle(e).transform + getComputedStyle(e).translate;
        fake(r.left + r.width / 2, r.top + r.height / 2); await wait(30); fake(r.left + r.width * .85, r.top + r.height * .7); await wait(110);
        const changed = e.textContent !== words; await wait(350);
        if (changed && own1(e, /enter$|over$/)) texts.push(...like(e, /enter$|over$/));
        if (own1(e, /move$/) && getComputedStyle(e).transform + getComputedStyle(e).translate !== tr) pulls.push(...like(e, /move$/));
        fake(...spots[2]); await wait(420);
      }
      let hides = false, art = false; for (const e of [document.documentElement, document.body, ...press.slice(0, 5)]) { const c = getComputedStyle(e).cursor; if (c === 'none') hides = true; if (/^url/.test(c)) art = true; }
      parent.postMessage({ rkCursorFound: { parts, hides, art, pullOn: pulls.map(place).filter(Boolean), textOn: texts.map(place).filter(Boolean) } }, '*');
    } catch (e) { parent.postMessage({ rkCursorFound: { parts: [], failed: true, pullOn: [], textOn: [] } }, '*'); }
    finding = false; bind();
  }
  add.call(window, 'message', e => {
    if (e.source !== parent || !e.data) return; const d = e.data;
    if (d.rkCursorSet) { cfg = d.rkCursorSet.cfg; css = d.rkCursorSet.css; lastTarget = null; bind(); if (hold) setOver(hold); }
    if (d.rkCursorFind) find();
    // show one state while it's being edited; the page's own pointer handling takes over when the real pointer comes back
    if (d.rkCursorHold && !finding) {
      // go to a real one of these, so what the page does there shows too
      if (hold !== d.rkCursorHold || !seen) {
        const s = { link: 'a[href]', button: 'a[href],button,[role=button]', picture: 'img,video', scene: 'canvas' }[d.rkCursorHold];
        const spot = s && [...document.querySelectorAll(s)].slice(0, 400).map(e => e.getBoundingClientRect()).filter(r => r.width > 12 && r.height > 8)
          .map(r => [Math.max(r.left, 0) / 2 + Math.min(r.right, innerWidth) / 2, Math.max(r.top, 0) / 2 + Math.min(r.bottom, innerHeight) / 2]).find(([a, b]) => { if (a <= 0 || b <= 0 || a >= innerWidth || b >= innerHeight) return false; x = a; y = b; return kindAt(document.elementFromPoint(a, b)) === d.rkCursorHold; });
        [x, y] = spot || [innerWidth / 2, innerHeight / 2]; if (!seen) for (const m of movers) { m.x = x; m.y = y; }
        hold = d.rkCursorHold; fake(x, y);
      }
      seen = true; if (own) own.classList.add('on'); setOver(hold); movers.forEach(m => m.moves && put(m)); wake();
    }
  });
}
// the config sits on the tag's first line, so a downloaded page opened again still knows it
const cursorTag = (cfg, watch, nonce) => `<script data-rk-cursor${nonce ? ` nonce="${nonce}"` : ''}>window.__rkCursorCfg=${jsonForScript(cfg)}\n;(${String(cursorRuntime).replace(/<\/script/gi, '<\\/script')})(window.__rkCursorCfg,${jsonForScript(cursorCss(cfg))},${!!watch})</script>`;
const dropCursorTag = html => html.replace(/<script data-rk-cursor[^>]*>[\s\S]*?<\/script>/, '');
function cursorInPage(html) {
  const m = /<script data-rk-cursor[^>]*>window\.__rkCursorCfg=(.*)\n/.exec(html || ''); if (!m) return null;
  try { return cleanCursor(JSON.parse(m[1])); } catch { return null; }
}
// edits hold no pictures: they're in style.cursorImages, once
function cursorOf(s) {
  const l = (s && s.edits || []).filter(e => e.cursor); return l.length ? cleanCursor({ ...l[l.length - 1].cursor, images: s.cursorImages }) : s ? cursorInPage(s.originalPage) : null;
}
const EMPTY_CURSOR = () => cleanCursor({});

/* ---------- the panel ---------- */
if (typeof window !== 'undefined' && window.editPanel) (() => {
  PAGE_PASSES.push((html, s, opt) => { 
    if (!s || !(s.edits || []).some(e => e.cursor)) return html;   // a reopened download keeps the script it came with
    const c = cursorOf(s); html = dropCursorTag(html); return curIdle(c) || (opt && opt.thumb) ? html : injectHeadStart(html, cursorTag(c, false));
  });
  // A page Reskin made has its scripts off in the preview. Show its cursor there: this one script runs, nothing else does.
  MODAL_HOOKS.push((html, s) => {
    const c = s && !s.live && state.current === s && (s.edits || []).some(e => e.cursor) ? cursorOf(s) : null; if (curIdle(c)) return;
    const nonce = crypto.randomUUID().replace(/-/g, ''), f = document.createElement('iframe');
    f.title = 'Full preview'; f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
    f.srcdoc = injectPreviewCss(injectHeadStart(dropCursorTag(html), `<meta http-equiv="Content-Security-Policy" content="script-src 'nonce-${nonce}'">` + cursorTag(c, false, nonce)));
    $('mStage').replaceChildren(f);
  });

  const STATE_NAMES = { normal: 'Normal', link: 'Links', button: 'Buttons', picture: 'Pictures', scene: 'Scene' };
  const field = (id, label, control, cls = '') => `<label class="rk-f ${cls}" for="${id}"><span>${label}</span>${control.replace('>', ` id="${id}">`)}</label>`;
  const options = l => l.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  const box = document.createElement('details'); box.className = 'rk-grp rk-cur'; box.id = 'rkCursor';
  box.innerHTML = `<summary><h4>Cursor</h4></summary><div class="rk-cur-in">
    <p class="rk-empty" id="rcNote" role="status"></p>
    <div class="rk-grid">
      ${field('rcMode', 'Pointer on this page', `<select>${options([['keep', 'The page’s own'], ['own', 'One I design'], ['normal', 'The normal arrow']])}</select>`, 'span2')}
      ${field('rcPart', 'Part', '<select></select>', 'span2')}
    </div>
    <div id="rcLook"><div class="seg" id="rcState" role="group" aria-label="When the pointer is over">${CUR_STATES.map(s => `<button type="button" data-s="${s}">${STATE_NAMES[s]}</button>`).join('')}</div>
      <div class="rk-grid">
        ${field('rcShape', 'Shape', `<select>${options([['', 'Keep'], ['circle', 'Circle'], ['rounded', 'Rounded square'], ['square', 'Square'], ['diamond', 'Diamond'], ['cross', 'Plus'], ['star', 'Star']])}</select>`)}
        ${field('rcSize', 'Size (px)', '<input type="number" min="1" max="400">')}
        ${field('rcFillOn', 'Fill', `<select>${options([['', 'Keep'], ['none', 'None'], ['color', 'Colour']])}</select>`)}
        ${field('rcFill', 'Fill colour', '<input type="color">')}
        ${field('rcLine', 'Outline (px)', '<input type="number" min="0" max="40">')}
        ${field('rcLineColor', 'Outline colour', '<input type="color">')}
        ${field('rcGlow', 'Glow (px)', '<input type="number" min="0" max="120">')}
        ${field('rcGlowColor', 'Glow colour', '<input type="color" value="#ffffff">')}
        ${field('rcOpacity', 'Opacity (%)', '<input type="number" min="0" max="100">')}
        ${field('rcInvert', 'Invert what’s behind', `<select>${options([['', 'Keep'], ['on', 'On'], ['off', 'Off']])}</select>`)}
        ${field('rcLabel', 'Words inside', '<input type="text" maxlength="24" placeholder="View">', 'span2')}
        ${field('rcImage', 'Picture as the cursor', '<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif">', 'span2')}
      </div>
      <div class="rk-acts"><button type="button" class="ghost" id="rcAll">Use for all</button><button type="button" class="ghost" id="rcClear">Clear</button></div>
      <h5 class="rk-sub">Movement</h5>
      <div class="rk-grid">
        ${field('rcTrail', 'Trails behind <output id="rcTrailOut"></output>', '<input type="range" min="0" max="100">', 'span2')}
        <label class="rk-f rk-check span2"><input type="checkbox" id="rcSpring">Springy</label>
      </div></div>
    <h5 class="rk-sub">Hover effects</h5>
    <div class="rk-grid">
      ${field('rcBtn', 'Buttons', `<select>${options([['', 'Keep'], ['grow', 'Grow'], ['lift', 'Lift'], ['glow', 'Glow'], ['pull', 'Pull to pointer']])}</select>`)}
      ${field('rcLink', 'Links', `<select>${options([['', 'Keep'], ['underline', 'Underline'], ['fade', 'Fade'], ['grow', 'Grow']])}</select>`)}
      ${field('rcPull', 'The page’s own button pull <output id="rcPullOut"></output>', '<input type="range" min="0" max="300" step="10">', 'span2')}
      <label class="rk-f rk-check span2"><input type="checkbox" id="rcText">Keep the page’s text effect on links</label>
    </div>
    <div class="rk-acts"><button type="button" class="ghost" id="rcFind">Look again</button></div></div>`;
  const q = id => box.querySelector('#' + id), row = (id, on) => { q(id).closest('label').hidden = !on; };
  let cfg = EMPTY_CURSOR(), found = null, part = 0, stateNow = 'normal', live = false, looking = 0, key = null;
  const target = () => cfg.mode === 'own' ? cfg.own : cfg.parts[part];
  const push = () => { const c = cleanCursor(cfg); editPanel.send({ rkCursorSet: { cfg: c, css: cursorCss(c) } }); };
  const hold = () => editPanel.send({ rkCursorHold: stateNow });

  function draw() {
    const own = cfg.mode === 'own', m = cfg.mode === 'normal' ? null : target(), base = !own && found && found.parts[part] ? found.parts[part].look : null;
    q('rcMode').value = cfg.mode; q('rcMode').options[0].textContent = found && !found.parts.length ? 'Leave as it is' : 'The page’s own';
    q('rcPart').replaceChildren(...cfg.parts.map((p, i) => new Option(`${found && found.parts[i] ? found.parts[i].name : 'Part ' + (i + 1)}${found && found.parts[i] ? found.parts[i].look.size > 2 ? ` · ${found.parts[i].look.size} px` : ' · shows on hover' : ''}`, i))); q('rcPart').value = part;
    row('rcPart', cfg.mode === 'keep' && cfg.parts.length > 1); q('rcLook').hidden = !m; if (!m) { hovers(); return; }
    box.querySelectorAll('#rcState button').forEach(b => { const on = b.dataset.s === stateNow; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    // what shows when a field is empty: the page's own value, or the designed cursor's normal look
    const asNormal = !own && /picture|scene/.test(stateNow) && !!m.looks.normal, l = m.looks[stateNow] || {}, back = own ? { shape: 'circle', size: 16, fill: '#ff5b37', line: 0, opacity: 100, ...(stateNow === 'normal' ? {} : m.looks.normal) } : asNormal || stateNow === 'normal' ? { ...base, ...(asNormal ? m.looks.normal : {}) } : {};
    q('rcShape').value = l.shape || ''; q('rcShape').options[0].textContent = own ? (stateNow === 'normal' ? 'Circle (default)' : 'Same as Normal') : asNormal ? 'Same as Normal' : 'Keep';
    for (const [id, k] of [['rcSize', 'size'], ['rcLine', 'line'], ['rcGlow', 'glow'], ['rcOpacity', 'opacity']]) { q(id).value = l[k] ?? ''; q(id).placeholder = (k === 'size' && back[k] < 3 ? null : back[k]) ?? 'Keep'; }
    q('rcFillOn').value = l.fill ? (l.fill === 'none' ? 'none' : 'color') : ''; q('rcFill').value = l.fill && l.fill !== 'none' ? l.fill : back.fill && back.fill !== 'none' ? back.fill : '#ff5b37';
    row('rcFill', l.fill && l.fill !== 'none'); row('rcGlowColor', !!l.glow);
    q('rcLineColor').value = l.lineColor || back.lineColor || '#ffffff'; q('rcGlowColor').value = l.glowColor || back.glowColor || '#ffffff';
    q('rcInvert').value = l.invert == null ? '' : l.invert ? 'on' : 'off'; q('rcLabel').value = l.label || ''; row('rcLabel', own); q('rcImage').value = '';
    const clipped = CUR_CLIPS[l.shape || (own ? back.shape : '')]; for (const id of ['rcLine', 'rcLineColor', 'rcGlow']) row(id, !clipped); if (clipped) row('rcGlowColor', false);   // cut-out shapes would cut these off
    const seenTrail = !own && found && found.parts[part] ? Math.min(100, Math.round((found.parts[part].ms < 40 ? 0 : found.parts[part].ms) / 9.2)) : 0;
    q('rcTrail').value = m.trail ?? seenTrail; trailText(m.trail); q('rcSpring').checked = !!m.springy;
    hovers();
  }
  const trailText = v => { q('rcTrailOut').textContent = v == null ? (cfg.mode === 'own' ? '· sticks to it' : '· as the page has it') : v === 0 ? '· sticks to it' : `· ${(v * .0092).toFixed(2)} s`; };
  function hovers() {
    q('rcBtn').value = cfg.hover.button || ''; q('rcLink').value = cfg.hover.link || '';
    row('rcPull', !!(cfg.hover.pullOn || found && found.pullOn.length)); q('rcPull').value = cfg.hover.pull ?? 100; q('rcPullOut').textContent = `· ${q('rcPull').value}%`;
    row('rcText', !!(cfg.hover.textOn || found && found.textOn.length)); q('rcText').checked = cfg.hover.text !== false;
  }
  function note() {
    const n = cfg.parts.length;
    q('rcNote').textContent = looking ? 'Looking for this page’s cursor. This takes a few seconds.' : !live ? 'Design a cursor for this page, or add hover effects.'
      : n ? `Found this page’s cursor${n > 1 ? `, in ${n} parts` : ''}. Pick what the pointer is over, then change how it looks there.`
        : !found ? '' : found.failed ? 'This page stopped the search. You can still design a cursor.'
          : found.hides ? 'This page hides the arrow, but nothing was found in its place. It may be drawn inside a scene, or only show in some spots.' : found.art ? 'This page uses a picture as its arrow. Pick “One I design” to replace it.' : 'This page has no cursor of its own. Pick “One I design” to add one.';
    q('rcFind').hidden = !live; q('rcFind').disabled = !!looking; box.classList.toggle('busy', !!looking);
  }
  function look() {
    if (!live || looking) return;
    editPanel.play(); editPanel.send({ rkCursorFind: true });
    looking = setTimeout(() => { looking = 0; found = found || { parts: [], failed: true, pullOn: [], textOn: [] }; note(); draw(); }, 60000); note();
  }
  function commit() {
    const s = state.current, c = cleanCursor(cfg), was = cursorOf(s); if (JSON.stringify(c) === JSON.stringify(was || EMPTY_CURSOR())) return;
    // finding a cursor isn't an edit: only keep it once something about it changed
    const { images, ...rest } = c; if (images) s.cursorImages = { ...s.cursorImages, ...images };
    (s.edits ??= []).push({ cursor: rest }); if (s.cursorImages) { const kept = new Set(JSON.stringify(s.edits.filter(e => e.cursor)).match(/"image":"[a-z0-9]+"/g)); for (const k of Object.keys(s.cursorImages)) if (!kept.has(`"image":"${k}"`)) delete s.cursorImages[k]; }
    editPanel.save();
  }
  function change(e) {
    const id = e.target.id, v = e.target.value, n = v === '' ? null : +v, m = target();
    const put = (o, k, val) => { if (val == null || val === '' || Number.isNaN(val)) delete o[k]; else o[k] = val; };
    if (id === 'rcMode') { cfg.mode = v; if (v === 'own' && !Object.keys(cfg.own.looks).length) cfg.own = { looks: { normal: { shape: 'circle', size: 16, fill: '#ff5b37' }, link: { size: 48, fill: 'none', line: 2, lineColor: '#ff5b37' }, button: { size: 48, fill: 'none', line: 2, lineColor: '#ff5b37' } }, trail: 12 }; }
    else if (id === 'rcPart') { part = +v; draw(); hold(); return; }
    else if (id === 'rcBtn') put(cfg.hover, 'button', v);
    else if (id === 'rcLink') put(cfg.hover, 'link', v);
    else if (id === 'rcPull') { cfg.hover.pull = n; cfg.hover.pullOn = cfg.hover.pullOn || found.pullOn; }
    else if (id === 'rcText') { if (e.target.checked) delete cfg.hover.text; else { cfg.hover.text = false; cfg.hover.textOn = cfg.hover.textOn || found.textOn; } }
    else if (!m) return;
    else if (id === 'rcTrail') m.trail = n;
    else if (id === 'rcSpring') { m.springy = e.target.checked; if (m.trail == null || m.trail < 10) m.trail = 25; }
    else {
      const l = m.looks[stateNow] = m.looks[stateNow] || {};
      if (id === 'rcShape') put(l, 'shape', v);
      if (id === 'rcSize') put(l, 'size', n); if (id === 'rcLine') { put(l, 'line', n); if (n) l.lineColor = q('rcLineColor').value; }
      if (id === 'rcGlow') { put(l, 'glow', n); if (n) l.glowColor = q('rcGlowColor').value; } if (id === 'rcOpacity') put(l, 'opacity', n);
      if (id === 'rcFillOn') put(l, 'fill', v === 'color' ? q('rcFill').value : v); if (id === 'rcFill') l.fill = v;
      if (id === 'rcLineColor') { l.lineColor = v; if (l.line == null) l.line = found && found.parts[part] && cfg.mode === 'keep' && found.parts[part].look.line || 2; }
      if (id === 'rcGlowColor') { l.glowColor = v; if (l.glow == null) l.glow = 20; }
      if (id === 'rcInvert') put(l, 'invert', v ? v === 'on' : null); if (id === 'rcLabel') put(l, 'label', v);
      if (!Object.keys(l).length) delete m.looks[stateNow];
    }
    push(); if (cfg.mode !== 'normal' && !/^rc(Btn|Link|Pull|Text)$/.test(id)) hold();
  }
  box.addEventListener('input', e => { if (e.target.type === 'file') return; change(e); if (e.target.type === 'range') { trailText(target()?.trail); q('rcPullOut').textContent = `· ${q('rcPull').value}%`; } });
  box.addEventListener('change', async e => {
    if (e.target.id === 'rcImage') {
      const f = e.target.files[0], owner = key; if (!f) return;
      if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(f.type)) return toast('Choose a PNG, JPEG, WebP, GIF or AVIF');
      if (f.size > 1.5e6) return toast('Choose a picture under 1.5 MB');
      const url = await new Promise(r => { const d = new FileReader(); d.onload = () => r(d.result); d.onerror = () => r(null); d.readAsDataURL(f); });
      const m = target(); if (!url || owner !== key || !m) return;
      const l = m.looks[stateNow] = m.looks[stateNow] || {}; const pic = 'p' + Date.now().toString(36); cfg.images = { ...cfg.images, [pic]: url }; Object.assign(l, { image: pic, fill: 'none', shape: 'square', line: 0 }); l.size = l.size || 48; push(); hold();
    }
    if (e.target.id !== 'rcPart') commit(); draw(); note();
  });
  q('rcState').onclick = e => { const b = e.target.closest('button'); if (!b) return; stateNow = b.dataset.s; draw(); hold(); };
  q('rcAll').onclick = () => { const m = target(), l = m && m.looks[stateNow]; if (!l) return toast('Change something in this look first'); for (const s of CUR_STATES) m.looks[s] = { ...l }; push(); commit(); draw(); };
  q('rcClear').onclick = () => { const m = target(); if (!m || !m.looks[stateNow]) return; delete m.looks[stateNow]; push(); commit(); draw(); hold(); };
  q('rcFind').onclick = look;
  box.addEventListener('toggle', () => { if (box.open && !found) look(); });

  editPanel.add({
    el: box,
    // the page is about to load in the editor: same script as a download, but listening
    mount(html, s, nonce) {
      const k = s.id || s.name; if (k !== key) { found = null; part = 0; stateNow = 'normal'; key = k; box.open = false; }
      clearTimeout(looking); looking = 0; live = !!s.live; cfg = cursorOf(s) || EMPTY_CURSOR();
      if (found && !cfg.parts.length) cfg.parts = structuredClone(found.parts).map(p => cleanCursor({ parts: [p] }).parts[0]).filter(Boolean);
      part = Math.min(part, Math.max(0, cfg.parts.length - 1)); draw(); note();
      return injectHeadStart(dropCursorTag(html), cursorTag(cleanCursor(cfg), true, nonce));
    },
    message(d) {
      const f = d.rkCursorFound; if (!f || typeof f !== 'object') return;
      clearTimeout(looking); looking = 0;
      const parts = (Array.isArray(f.parts) ? f.parts : []).slice(0, 4).filter(p => p && cleanPlace(p.place) && p.look).map(p => ({ place: cleanPlace(p.place), look: { line: 0, ...cleanLook(p.look), size: Math.round(+p.look.size) || 0 }, name: String(p.name || 'Part').slice(0, 30), ms: Math.max(0, +p.ms || 0), ...(p.inner > 0 ? { inner: +p.inner } : {}) }));
      const places = l => (Array.isArray(l) ? l : []).slice(0, 80).map(cleanPlace).filter(Boolean);
      found = { parts, hides: !!f.hides, art: !!f.art, failed: !!f.failed, pullOn: places(f.pullOn), textOn: places(f.textOn) };
      // keep the changes made to parts that are still here
      const old = cfg.parts, same = (a, b) => JSON.stringify(a.place) === JSON.stringify(b.place) || (a.place.cls && a.place.cls === b.place.cls);
      if (parts.length) cfg.parts = parts.map(p => { const o = old.find(x => same(x, p)); return { looks: {}, ...(o || {}), place: p.place, ...(p.inner ? { inner: p.inner } : {}) }; });
      // changed parts that didn't show up this time (some only appear in places) stay
      if (parts.length) cfg.parts.push(...old.filter(o => !parts.some(p => same(o, p)) && (o.trail != null || Object.keys(o.looks).length)).slice(0, 4 - cfg.parts.length));
      part = 0; push(); draw(); note();
    },
    end() { clearTimeout(looking); looking = 0; },
  });
})();
if (typeof module !== 'undefined') module.exports = { cleanCursor, cursorInPage, curIdle, cleanLook, cleanPlace, cursorCss, lookCss, curMoves };
