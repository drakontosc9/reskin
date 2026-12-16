/* Reskin — "Edit this page": the panel. The extension puts it on a live site in its own frame (edit-host.js) after
   loading Reskin's sample helper into the page (sample-agent.js, with motionkit.js and grabkit.js). The same controls as
   the Sample page: words, type, colours, size, corners, Brand slots, animations with a timeline, the page's own CSS
   animations, hold motion, save as PNG or SVG. Everything the page says is untrusted and checked here.
   Your edits are kept in this browser for that page (chrome.storage.local) and put back when you open the editor again. */
(() => {
  const q = s => document.querySelector(s), M = RkMotion;
  // which page this is comes from background.js (the tab's own address), by a ticket only this panel was given
  const ticket = new URLSearchParams(location.search).get('t') || '';
  let KEY = '';
  const say = t => { q('.ed-say').textContent = t; };
  const send = msg => parent.postMessage(Object.assign({ rkSampleDo: true }, msg), '*');
  const str = (v, n = 300) => String(v == null ? '' : v).slice(0, n), arr = v => (Array.isArray(v) ? v : []);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const HEXRE = /^#[0-9a-f]{6}$/i, FONTRE = /^[A-Za-z0-9][\w \-]{0,59}$/;
  const place = a => (a && typeof a.was === 'string' && a.was ? { copy: Number.isInteger(a.copy) ? a.copy : null, was: str(a.was, 4000), n: Math.max(0, +a.n || 0), pic: !!a.pic, el: !!a.el } : null);
  const same = (a, b) => !!a && !!b && a.copy === b.copy && a.pic === b.pic && !!a.el === !!b.el && a.was === b.was && a.n === b.n;
  const hex = rgb => '#' + rgb.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
  const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

  let info = null, sel = null, spots = [], cssAnims = new Map(), swaps = new Map(), grabbing = '';

  /* ---------- kept edits ---------- */
  let saveT = 0;
  function keep() {
    if (!KEY) return;
    clearTimeout(saveT);
    saveT = setTimeout(() => chrome.storage.local.set({ [KEY]: { spots, cssAnims: Object.fromEntries(cssAnims), swaps: [...swaps], at: Date.now() } }).catch(() => say('Your edits couldn’t be kept: the browser’s storage for extensions is full.')), 300);
  }

  /* ---------- what the page says ---------- */
  addEventListener('message', e => {
    const d = e.data; if (e.source !== parent || !d || !d.rkSample) return;
    if (d.info) { info = clean(d.info); draw(); }
    if (d.error) say('The page couldn’t be read: ' + str(d.error, 140));
    if (d.picked) showPicked(d.picked);
    if (d.edited && d.edited.at) {   // typed straight onto the page
      const a = place(d.edited.at), now = str(d.edited.now, 600); if (!a) return;
      spots = spots.filter(s => !(s.text != null && same(s.at, a))); if (now && now !== str(d.edited.was, 600)) spots.push({ at: a, text: now });
      if (sel && same(sel.at, a)) q('.sm-sel textarea').value = now;
      keep();
    }
    if (d.close) send({ rkSampleDo: 'edit', on: false });   // the extension's button was pressed again: the page goes back to normal clicks
    if (d.grabbed && grabbing) { const k = grabbing; grabbing = ''; if (d.grabbed.kind === k) saveGrab(d.grabbed); }   // only an answer to your own click
  });
  function clean(i) {
    const m = i.motion && typeof i.motion === 'object' ? i.motion : {}, c = m.css && typeof m.css === 'object' ? m.css : {};
    return { title: str(i.title), fonts: i.fonts ? { display: str(i.fonts.display, 80), body: str(i.fonts.body, 80) } : null,
      pal: arr(i.pal).filter(p => p && arr(p.rgb).length === 3 && p.rgb.every(Number.isFinite)).slice(0, 8).map(p => ({ rgb: p.rgb.map(Number), role: str(p.role, 10) })),
      motion: m, anims: arr(c.animations).filter(a => a && a.css && typeof a.name === 'string' && a.name).slice(0, 12).map(a => ({ name: str(a.name, 120), dur: str(a.dur, 12), props: arr(a.props).map(x => str(x, 30)).slice(0, 4) })) };
  }

  /* ---------- the panel ---------- */
  function brandRoles(pal) {
    const n = { bg: 0, text: 0, line: 0, accent: 0 }, base = { bg: 'Background', text: 'Text', line: 'Line' };
    return pal.map(p => { const k = base[p.role] && !n[p.role] ? p.role : 'accent'; n[k]++; return k === 'accent' ? (n.accent === 1 ? 'Accent' : 'Accent ' + n.accent) : base[k]; });
  }
  function draw() {
    if (!info) return;
    const roles = brandRoles(info.pal);
    q('.sm-colors').innerHTML = info.pal.map((p, i) => {
      const from = hex(p.rgb), now = swaps.get(from) || from;
      return `<div class="sm-brand"><b>${esc(roles[i])}</b><input type="text" data-hex="${from}" value="${now.slice(1).toUpperCase()}" maxlength="7" spellcheck="false" aria-label="${esc(roles[i])} colour, hex"><input type="color" data-from="${from}" value="${now}" aria-label="Pick the ${esc(roles[i])} colour"></div>`;
    }).join('') || '<p class="sm-note">No colours found.</p>';
    const D = describe(info.motion);
    q('.sm-moves').innerHTML = D.map(x => `<dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd>`).join('');
    q('.sm-cssanim-note').textContent = info.anims.length ? 'Change how long the page’s own CSS animations take and how they ease.' : 'No CSS animations running yet. Scroll the page, then read it again.';
    q('.sm-cssanims').innerHTML = info.anims.map(a => {
      const t = cssAnims.get(a.name) || {}, d = t.dur != null ? t.dur : parseFloat(a.dur) || '';
      return `<div class="sm-cssanim" data-name="${esc(a.name)}"><span title="${esc(a.name)} · ${esc(a.props.join(', '))}">${esc(a.name)}</span>
        <input type="number" min="0.05" max="60" step="0.05" value="${d}" aria-label="${esc(a.name)}: seconds">
        <select aria-label="${esc(a.name)}: easing"><option value="">As built</option>${M.EASES.map(x => `<option value="${x.id}" ${t.ease === x.id ? 'selected' : ''}>${x.name}</option>`).join('')}</select></div>`;
    }).join('');
    const fl = new Set([info.fonts && info.fonts.display, info.fonts && info.fonts.body, 'Inter', 'Fraunces', 'Space Grotesk', 'Instrument Serif', 'Unbounded', 'Manrope', 'DM Serif Display', 'Archivo Black', 'Bricolage Grotesque', 'JetBrains Mono', 'Playfair Display', 'Syne', 'Sora', 'Outfit', 'DM Sans'].filter(Boolean));
    q('#smFontList').innerHTML = [...fl].map(f => `<option value="${esc(f)}">`).join('');
  }
  // the readout, from the untrusted report: only plain values are shown
  function describe(m) {
    const out = [], n = v => (Number.isFinite(+v) ? +v : 0);
    if (m.gsap && typeof m.gsap === 'object') out.push(['GSAP ' + str(m.gsap.version, 12), `${n(m.gsap.tweens)} tweens`]);
    if (m.scrollTriggers && typeof m.scrollTriggers === 'object') out.push(['Scroll-linked', `${n(m.scrollTriggers.n)} ScrollTriggers`]);
    if (typeof m.smooth === 'string' && m.smooth) out.push(['Smooth scroll', str(m.smooth, 30)]);
    if (info.anims.length) out.push(['CSS animations', info.anims.slice(0, 5).map(a => `${a.name} (${a.dur})`).join(' · ')]);
    if (m.css && n(m.css.transitions)) out.push(['Transitions', `${n(m.css.transitions)} rules`]);
    if (arr(m.webgl).length) out.push(['WebGL', `${arr(m.webgl).length} canvas${arr(m.webgl).length === 1 ? '' : 'es'}`]);
    const libs = m.libs && typeof m.libs === 'object' ? Object.keys(m.libs).filter(k => m.libs[k] && k !== 'three').map(k => str(k, 30)).slice(0, 12) : [];
    if (m.libs && m.libs.three) libs.unshift('three.js');
    if (libs.length) out.push(['Uses', libs.join(', ')]);
    if (!out.length) out.push(['Motion', 'Nothing moving found yet.']);
    return out;
  }
  // Brand: your colours, live
  function look() { send({ rkSampleDo: 'look', recipe: swaps.size ? { swap: [...swaps].map(([a, b]) => [rgbOf(a), rgbOf(b)]) } : null, font: null }); keep(); }
  q('.sm-colors').addEventListener('input', e => {
    const c = e.target.closest('input[type=color]'), hx = e.target.closest('[data-hex]');
    if (c) { swaps.set(c.dataset.from, c.value); c.previousElementSibling.value = c.value.slice(1).toUpperCase(); }
    else if (hx) { const v = '#' + hx.value.replace(/^#/, '').trim().toLowerCase(); if (!HEXRE.test(v)) return; swaps.set(hx.dataset.hex, v); hx.nextElementSibling.value = v; }
    else return;
    clearTimeout(look.t); look.t = setTimeout(look, 60);
  });
  q('.sm-cssanims').addEventListener('change', e => {
    const row = e.target.closest('.sm-cssanim'); if (!row) return;
    const name = row.dataset.name, raw = row.querySelector('input').value, dur = +raw, ease = row.querySelector('select').value;
    const own = info.anims.find(a => a.name === name), ownDur = own ? parseFloat(own.dur) : NaN;
    const t = { dur: raw !== '' && dur >= 0.05 && dur <= 60 && dur !== ownDur ? dur : null, ease: ease || null };
    if (t.dur == null && !t.ease) cssAnims.delete(name); else cssAnims.set(name, t);
    send({ rkSampleDo: 'css-anim', name, dur: t.dur, ease: t.ease || '' }); keep();
  });

  /* ---------- the thing you clicked ---------- */
  const selBox = q('.sm-sel');
  function showPicked(p) {
    const a = place(p.at); if (!a) return;
    const css = p.css && typeof p.css === 'object' ? p.css : {}, c = {};
    for (const k of ['color', 'fill', 'line']) if (HEXRE.test(css[k] || '')) c[k] = css[k];
    if (+css.size >= 0.2 && +css.size <= 4) c.size = +css.size;
    if (['as-is', 'square', 'round', 'pill', 'circle'].includes(css.radius)) c.radius = css.radius;
    if (css.hide) c.hide = true;
    if (typeof css.font === 'string' && FONTRE.test(css.font)) c.font = css.font;
    for (const [k, lo, hi] of [['fs', 4, 400], ['lh', 50, 300], ['ls', -20, 50]]) if (css[k] !== '' && css[k] != null && +css[k] >= lo && +css[k] <= hi) c[k] = +css[k];
    if (['left', 'center', 'right'].includes(css.align)) c.align = css.align;
    const words = str(p.words, 600), kind = p.pic ? 'Picture' : words ? 'Words' : p.svg ? 'Shape (SVG)' : 'Shape';
    sel = { at: a, css: c, words, pic: p.pic ? { key: str(p.pic.key, 4000), at: place(p.pic.at), w: +p.pic.w || 0, h: +p.pic.h || 0 } : null };
    sel.label = (words ? '“' + (words.length > 28 ? words.slice(0, 26) + '…' : words) + '”' : kind).slice(0, 40);
    selBox.hidden = false;
    q('.sm-sel-name').textContent = `${kind} · ${+p.w || 0}×${+p.h || 0}${words ? ' · “' + (words.length > 50 ? words.slice(0, 47) + '…' : words) + '”' : ''}`;
    q('.sm-sel-words').hidden = !words; q('.sm-sel textarea').value = str(p.now, 600);
    const now = { color: str(p.color, 7), fill: str(p.fill, 7), line: str(p.line, 7) };
    for (const i of selBox.querySelectorAll('input[type=color]')) { const v = c[i.dataset.css] || now[i.dataset.css]; i.value = HEXRE.test(v) ? v : '#000000'; }
    const r = selBox.querySelector('input[type=range]'); r.value = c.size || 1; r.nextElementSibling.textContent = Math.round(r.value * 100) + '%';
    for (const b of selBox.querySelectorAll('[data-radius]')) b.setAttribute('aria-checked', b.dataset.radius === (c.radius || 'as-is'));
    selBox.querySelector('[data-css=hide]').checked = !!c.hide;
    q('[data-do=pic-replace]').hidden = !sel.pic; q('[data-do=grab-svg]').hidden = !p.svg;
    const t = p.type && typeof p.type === 'object' ? p.type : null;
    q('.sm-type').hidden = !t;
    if (t) {
      const v = (k, d) => (c[k] != null ? c[k] : d);
      q('[data-type=font]').value = v('font', str(t.font, 60)); q('[data-type=fs]').value = v('fs', Math.round(+t.fs || 16));
      q('[data-type=lh]').value = v('lh', Math.round(+t.lh || 120)); q('[data-type=ls]').value = v('ls', Math.round(+t.ls || 0));
      const al = v('align', /^(left|center|right)$/.test(t.align) ? t.align : t.align === 'start' ? 'left' : t.align === 'end' ? 'right' : '');
      for (const b of selBox.querySelectorAll('[data-align]')) b.setAttribute('aria-checked', b.dataset.align === al);
    }
    sel.anim = arr(p.anim).map(M.cleanAnim).filter(Boolean).slice(0, 8);
    drawAnims(); drawTimeline();
    say(sel.pic ? 'Picture selected: replace it, or style it here.' : words ? 'Type on the page, or style it here.' : 'Shape selected: style or animate it here.');
  }
  function styleSel(k, v) {
    if (!sel) return;
    if (v == null || v === false || v === '') delete sel.css[k]; else sel.css[k] = v;
    const css = { ...sel.css }, any = Object.keys(css).length;
    spots = spots.filter(s => !(s.css && same(s.at, sel.at)));
    if (any) spots.push({ at: sel.at, css });
    send(any ? { rkSampleDo: 'spot', spot: { at: sel.at, css } } : { rkSampleDo: 'unspot', at: sel.at }); keep();
  }
  selBox.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('input[type=color]')) styleSel(t.dataset.css, t.value);
    if (t.matches('input[type=range]')) { t.nextElementSibling.textContent = Math.round(t.value * 100) + '%'; clearTimeout(t.__t); t.__t = setTimeout(() => styleSel('size', +t.value === 1 ? null : +t.value), 40); }
    if (t.matches('textarea') && sel) {
      clearTimeout(t.__t); t.__t = setTimeout(() => {
        const now = t.value.trim(); spots = spots.filter(s => !(s.text != null && same(s.at, sel.at))); if (now && now !== sel.words) spots.push({ at: sel.at, text: now });
        send({ rkSampleDo: 'spot', spot: { at: sel.at, text: now || sel.words } }); keep();
      }, 200);
    }
    const ty = t.closest('[data-type]');
    if (ty && ty.dataset.type !== 'font' && sel) {
      const k = ty.dataset.type, v = ty.value === '' ? null : +ty.value, ok = { fs: [4, 400], lh: [50, 300], ls: [-20, 50] }[k];
      clearTimeout(ty.__t); ty.__t = setTimeout(() => styleSel(k, v != null && v >= ok[0] && v <= ok[1] ? v : null), 60);
    }
  });
  selBox.addEventListener('change', e => {
    if (e.target.matches('[data-css=hide]')) styleSel('hide', e.target.checked);
    if (e.target.matches('[data-type=font]')) { const f = e.target.value.trim(); styleSel('font', FONTRE.test(f) ? f : null); }
  });
  selBox.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !sel) return;
    if (b.dataset.radius) { for (const x of selBox.querySelectorAll('[data-radius]')) x.setAttribute('aria-checked', x === b); styleSel('radius', b.dataset.radius === 'as-is' ? null : b.dataset.radius); }
    if (b.dataset.align) { const on = b.getAttribute('aria-checked') !== 'true'; for (const x of selBox.querySelectorAll('[data-align]')) x.setAttribute('aria-checked', on && x === b); styleSel('align', on ? b.dataset.align : null); }
    if (b.dataset.do === 'pic-replace') q('#smPic').click();
    if (b.dataset.do === 'sel-reset') { sel.css = {}; styleSel('size', null); send({ rkSampleDo: 'select', at: sel.at }); say('Its own style is back.'); }
    if (b.dataset.do === 'grab-png' || b.dataset.do === 'grab-svg') { grabbing = b.dataset.do.slice(5); setTimeout(() => { grabbing = ''; }, 15000); say('Drawing it…'); send({ rkSampleDo: 'grab', at: sel.at, kind: grabbing }); }
  });
  // your picture, at most 2000px across
  q('#smPic').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file || !sel || !sel.pic) return;
    try {
      const bmp = await createImageBitmap(file), max = Math.min(2000, Math.max(400, Math.round(Math.max(sel.pic.w, sel.pic.h) * 2))), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const url = c.toDataURL(/png|gif|webp|svg/.test(file.type) ? 'image/webp' : 'image/jpeg', 0.86), at = sel.pic.at || sel.at;
      spots = spots.filter(s => !(s.pic && same(s.at, at))); spots.push({ at, pic: url });
      send({ rkSampleDo: 'pic', at, to: url }); keep(); say('Your picture is in.');
    } catch (err) { say('That picture couldn’t be opened.'); }
  });
  // Design / Animate
  const tabs = [...selBox.querySelectorAll('[role=tab]')];
  function tab(to) { for (const b of tabs) { const on = b === to; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; q('#' + b.getAttribute('aria-controls')).hidden = !on; } }
  q('.sm-tabs').addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (b) tab(b); });
  q('.sm-tabs').addEventListener('keydown', e => {
    const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    const to = e.key === 'Home' ? tabs[0] : e.key === 'End' ? tabs[tabs.length - 1] : /^Arrow(Left|Right)$/.test(e.key) ? tabs[(i + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length] : null;
    if (to) { tab(to); to.focus(); e.preventDefault(); }
  });

  /* ---------- Animate ---------- */
  const icon = ease => `<svg viewBox="0 0 36 28" aria-hidden="true"><path d="${M.curvePath(ease, 36, 28)}"/></svg>`;
  const animBox = q('.sm-anims');
  function drawAnims() {
    if (!sel) return;
    animBox.innerHTML = sel.anim.map((a, i) => {
      const P = M.PROPS.find(x => x.id === a.prop), custom = typeof a.ease === 'object', opt = (k, v, t) => `<option value="${v}" ${a[k] === v ? 'selected' : ''}>${t}</option>`;
      return `<div class="sm-anim" data-anim="${i}">
        <div class="sm-anim-top"><select data-k="prop" aria-label="What it animates">${M.PROPS.map(x => opt('prop', x.id, x.name)).join('')}</select><button type="button" class="sm-icon" data-do="anim-del" aria-label="Remove this animation">×</button></div>
        <div class="sm-type-row"><label class="sm-num"><span>From</span><input type="number" data-k="from" value="${a.from}" aria-label="From"><i>${P.unit}</i></label><label class="sm-num"><span>To</span><input type="number" data-k="to" value="${a.to}" aria-label="To"><i>${P.unit}</i></label></div>
        <div class="sm-type-row"><label class="sm-num"><span>Duration</span><input type="number" data-k="dur" value="${a.dur}" min="0.05" max="20" step="0.05" aria-label="Duration in seconds"><i>s</i></label><label class="sm-num"><span>Delay</span><input type="number" data-k="delay" value="${a.delay}" min="0" max="20" step="0.05" aria-label="Delay in seconds"><i>s</i></label></div>
        <div class="sm-type-row"><select data-k="start" aria-label="When it starts">${opt('start', 'view', 'When it scrolls into view')}${opt('start', 'load', 'Right away')}${opt('start', 'hover', 'On hover')}</select><select data-k="repeat" aria-label="Repeat">${opt('repeat', 'once', 'Once')}${opt('repeat', 'loop', 'Loop')}${opt('repeat', 'yoyo', 'Back and forth')}</select></div>
        <div class="sm-eases" role="radiogroup" aria-label="Easing">${M.EASES.map(x => `<button type="button" role="radio" class="sm-ease" data-ease="${x.id}" aria-checked="${!custom && a.ease === x.id}">${icon(x.id)}${x.name}</button>`).join('')}<button type="button" role="radio" class="sm-ease" data-ease="custom" aria-checked="${custom}">${icon(custom ? a.ease : { bezier: [0.5, 0, 0.2, 1] })}Custom</button></div>
        <div class="sm-bez" ${custom ? '' : 'hidden'}>${[0, 1, 2, 3].map(j => `<input type="number" step="0.01" data-bez="${j}" value="${custom ? a.ease.bezier[j] : [0.5, 0, 0.2, 1][j]}" aria-label="Curve ${['x1', 'y1', 'x2', 'y2'][j]}">`).join('')}</div>
      </div>`;
    }).join('') || '<p class="sm-note">No animations on this yet.</p>';
  }
  function saveAnims(play) {
    if (!sel) return;
    spots = spots.filter(s => !(s.anim && same(s.at, sel.at)));
    if (sel.anim.length) spots.push({ at: sel.at, anim: sel.anim.slice(), label: sel.label });
    send(sel.anim.length ? { rkSampleDo: 'spot', spot: { at: sel.at, anim: sel.anim }, play } : { rkSampleDo: 'unspot', at: sel.at, kind: 'anim' });
    drawTimeline(); keep();
  }
  animBox.addEventListener('input', e => {
    const c = e.target.closest('.sm-anim'), k = e.target.dataset.k, j = e.target.dataset.bez; if (!c || !sel) return;
    const a = { ...sel.anim[+c.dataset.anim] };
    if (j != null) a.ease = { bezier: [...c.querySelectorAll('[data-bez]')].map(x => +x.value) };
    else if (k && e.target.tagName === 'INPUT') { if (e.target.value === '') return; a[k] = +e.target.value; } else return;
    const n = M.cleanAnim(a); if (!n) return; sel.anim[+c.dataset.anim] = n;
    clearTimeout(animBox.__t); animBox.__t = setTimeout(() => { saveAnims(true); if (j != null) c.querySelector('[data-ease=custom] path').setAttribute('d', M.curvePath(n.ease, 36, 28)); }, 150);
  });
  animBox.addEventListener('change', e => {
    const c = e.target.closest('.sm-anim'), k = e.target.dataset.k; if (!c || !sel || e.target.tagName !== 'SELECT') return;
    const i = +c.dataset.anim, a = { ...sel.anim[i], [k]: e.target.value };
    if (k === 'prop') { const P = M.PROPS.find(x => x.id === a.prop); a.from = P.from; a.to = P.to; }
    const n = M.cleanAnim(a); if (!n) return; sel.anim[i] = n; saveAnims(true);
    if (k === 'prop') { drawAnims(); animBox.querySelector(`[data-anim="${i}"] select`).focus(); }
  });
  animBox.addEventListener('click', e => {
    const b = e.target.closest('button'), c = e.target.closest('.sm-anim'); if (!b || !c || !sel) return;
    const i = +c.dataset.anim;
    if (b.dataset.do === 'anim-del') { sel.anim.splice(i, 1); saveAnims(false); drawAnims(); q('[data-do=anim-add]').focus(); return; }
    if (b.dataset.ease) {
      const ease = b.dataset.ease === 'custom' ? { bezier: [...c.querySelectorAll('[data-bez]')].map(x => +x.value) } : b.dataset.ease;
      const n = M.cleanAnim({ ...sel.anim[i], ease }); if (!n) return; sel.anim[i] = n;
      for (const x of c.querySelectorAll('[data-ease]')) x.setAttribute('aria-checked', x === b);
      c.querySelector('.sm-bez').hidden = b.dataset.ease !== 'custom'; saveAnims(true);
    }
  });
  animBox.addEventListener('keydown', e => {
    const b = e.target.closest('.sm-ease'); if (!b || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
    const all = [...b.parentElement.querySelectorAll('.sm-ease')], to = all[(all.indexOf(b) + (/Up|Left/.test(e.key) ? -1 : 1) + all.length) % all.length];
    e.preventDefault(); to.focus(); to.click();
  });
  q('[data-do=anim-add]').addEventListener('click', () => {
    if (!sel) return; if (sel.anim.length >= 8) return say('Eight animations on one element is the most.');
    const used = new Set(sel.anim.map(a => a.prop)), P = M.PROPS.find(x => !used.has(x.id)) || M.PROPS[0], last = sel.anim[sel.anim.length - 1];
    sel.anim.push(M.cleanAnim({ prop: P.id, from: P.from, to: P.to, dur: 1, delay: last ? last.delay : 0, ease: 'slow-down', start: last ? last.start : 'view' }));
    saveAnims(true); drawAnims(); const cards = animBox.querySelectorAll('.sm-anim'); cards[cards.length - 1].querySelector('select').focus();
  });

  /* ---------- the timeline ---------- */
  const tl = q('.sm-tl'), tlRows = q('.sm-tl-rows'), range = q('.sm-tl-range');
  const animSpots = () => spots.filter(s => s.anim && s.anim.length);
  const span = () => Math.max(2, Math.ceil(Math.max(0, ...animSpots().flatMap(s => s.anim.map(a => a.delay + a.dur))) + 0.5));
  function drawTimeline() {
    const list = animSpots(); tl.hidden = !list.length; if (!list.length) return;
    const T = span(); range.max = T * 1000;
    q('.sm-tl-ruler').innerHTML = Array.from({ length: T + 1 }, (_, i) => `<span style="left:${i / T * 100}%">${i}s</span>`).join('');
    tlRows.innerHTML = list.flatMap((s, si) => s.anim.map((a, ai) => {
      const P = M.PROPS.find(x => x.id === a.prop), on = sel && same(sel.at, s.at), name = `${esc(s.label || 'Element')} · ${esc(P.name)}`;
      return `<div class="sm-tl-row ${on ? 'on' : ''}"><button type="button" data-spot="${si}" title="${name}">${name}</button>
        <div class="sm-tl-track"><span class="sm-tl-bar" tabindex="0" role="slider" aria-label="${name}: start time. Arrow keys move it, Shift with arrows changes how long" aria-valuemin="0" aria-valuemax="20" aria-valuenow="${a.delay}" aria-valuetext="starts at ${a.delay}s, lasts ${a.dur}s" data-spot="${si}" data-a="${ai}" style="left:${a.delay / T * 100}%;width:${a.dur / T * 100}%"><i></i></span></div></div>`;
    })).join('');
  }
  function retime(s, ai, n) {
    s.anim[ai] = n; send({ rkSampleDo: 'spot', spot: { at: s.at, anim: s.anim }, play: true });
    if (sel && same(sel.at, s.at)) { sel.anim = s.anim.slice(); drawAnims(); }
    keep();
  }
  tlRows.addEventListener('click', e => { const b = e.target.closest('button[data-spot]'), s = b && animSpots()[+b.dataset.spot]; if (s) { send({ rkSampleDo: 'select', at: s.at }); tab(tabs[1]); } });
  tlRows.addEventListener('pointerdown', e => {
    const bar = e.target.closest('.sm-tl-bar'); if (!bar) return;
    const s = animSpots()[+bar.dataset.spot], ai = +bar.dataset.a; if (!s) return;
    const track = bar.parentElement.getBoundingClientRect(), T = span(), end = e.target.tagName === 'I', x0 = e.clientX, a0 = { ...s.anim[ai] };
    bar.setPointerCapture(e.pointerId); e.preventDefault();
    let n = null;
    const move = ev => {
      const dt = Math.round((ev.clientX - x0) / track.width * T * 20) / 20;
      n = M.cleanAnim(end ? { ...a0, dur: Math.max(0.05, a0.dur + dt) } : { ...a0, delay: Math.max(0, a0.delay + dt) }); if (!n) return;
      bar.style.left = n.delay / T * 100 + '%'; bar.style.width = n.dur / T * 100 + '%';
    };
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); if (n) retime(s, ai, n); drawTimeline(); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  });
  tlRows.addEventListener('keydown', e => {
    const bar = e.target.closest('.sm-tl-bar'); if (!bar || !/^Arrow(Left|Right)$/.test(e.key)) return;
    const s = animSpots()[+bar.dataset.spot], ai = +bar.dataset.a; if (!s) return;
    e.preventDefault(); const d = e.key === 'ArrowLeft' ? -0.05 : 0.05, a0 = s.anim[ai];
    const n = M.cleanAnim(e.shiftKey ? { ...a0, dur: Math.max(0.05, a0.dur + d) } : { ...a0, delay: Math.max(0, a0.delay + d) }); if (!n) return;
    retime(s, ai, n); const key = `[data-spot="${bar.dataset.spot}"][data-a="${ai}"]`; drawTimeline(); const again = tlRows.querySelector('.sm-tl-bar' + key); if (again) again.focus();
  });
  q('.sm-tl-play').addEventListener('click', () => { range.value = 0; send({ rkSampleDo: 'anim-play' }); });
  range.addEventListener('input', () => send({ rkSampleDo: 'anim-seek', t: +range.value }));

  /* ---------- saving the selected element as a picture ---------- */
  // an SVG that could run anything (scripts, event handlers, embedded pages, javascript: links) isn't saved at all
  const risky = t => /<script|<foreignObject|<iframe|<embed|<object|<handler|javascript:|data:text\/html|[\s\/"']on[a-z]+\s*=/i.test(t);
  function saveGrab(g) {
    const ok = g.kind === 'png' ? typeof g.data === 'string' && /^data:image\/png;base64,/.test(g.data) : typeof g.data === 'string' && /^\s*<svg[\s>]/.test(g.data) && !risky(g.data);
    if (!ok) return say(g.kind === 'png' ? 'That one couldn’t be drawn as a picture (it uses pictures or fonts from another site).' : 'That SVG wasn’t saved: it isn’t one, or it carries scripts.');
    const a = document.createElement('a'), blob = g.kind === 'svg' ? new Blob([g.data], { type: 'image/svg+xml' }) : null;
    a.href = blob ? URL.createObjectURL(blob) : g.data; a.download = `${(sel && sel.label || 'element').replace(/[^\w -]+/g, '').trim() || 'element'}.${g.kind}`;
    document.body.append(a); a.click(); a.remove(); if (blob) setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say(`Saved it as ${g.kind.toUpperCase()}.`);
  }

  /* ---------- the panel's own buttons ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('button[data-do]'); if (!b) return;
    if (b.dataset.do === 'close') { send({ rkSampleDo: 'edit', on: false }); parent.postMessage({ rkPanel: 'close' }, '*'); }
    if (b.dataset.do === 'side') parent.postMessage({ rkPanel: 'side' }, '*');
    if (b.dataset.do === 'reread') { send({ rkSampleDo: 'read' }); say('Read again.'); }
    if (b.dataset.do === 'pause') { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); send({ rkSampleDo: 'pause', on }); say(on ? 'Motion held. Press Hold all motion again to let it run.' : 'Motion is running again.'); }
    if (b.dataset.do === 'clear') {
      for (const s of spots) if (s.css) send({ rkSampleDo: 'unspot', at: s.at }); else if (s.anim) send({ rkSampleDo: 'unspot', at: s.at, kind: 'anim' });
      for (const name of cssAnims.keys()) send({ rkSampleDo: 'css-anim', name, dur: null, ease: '' });
      const words = spots.some(s => s.text != null || s.pic);
      spots = []; cssAnims = new Map(); swaps = new Map(); look(); if (KEY) chrome.storage.local.remove(KEY);
      sel = null; selBox.hidden = true; drawTimeline(); draw();
      say(words ? 'Cleared. Reload the page to get its own words and pictures back.' : 'Cleared: the page is as built.');
    }
  });

  /* ---------- start: your kept edits are already on the page (background.js passed them in) ---------- */
  chrome.storage.session.get('panel:' + ticket).then(t => {
    const p = ticket && t['panel:' + ticket];
    if (!p || typeof p.page !== 'string') { say('Open the editor from the Reskin button on the page you want to edit.'); throw new Error('no ticket'); }
    KEY = 'edit:' + p.page;
    chrome.storage.session.remove('panel:' + ticket);   // used once
    return chrome.storage.local.get(KEY);
  }).then(r => {
    const k = r[KEY] || {};
    spots = arr(k.spots).map(x => ({ at: place(x && x.at), text: x && typeof x.text === 'string' ? str(x.text, 600) : undefined, pic: x && typeof x.pic === 'string' && /^data:image\//.test(x.pic) ? x.pic : undefined,
      css: x && x.css && typeof x.css === 'object' ? x.css : undefined, anim: x && Array.isArray(x.anim) ? x.anim.map(M.cleanAnim).filter(Boolean).slice(0, 8) : undefined, label: x && typeof x.label === 'string' ? str(x.label, 40) : undefined }))
      .filter(x => x.at && (x.text != null || x.pic || x.css || (x.anim && x.anim.length)));
    cssAnims = new Map(Object.entries(k.cssAnims && typeof k.cssAnims === 'object' ? k.cssAnims : {}).slice(0, 40).map(([n, v]) => [str(n, 120), { dur: +(v && v.dur) >= 0.05 && +v.dur <= 60 ? +v.dur : null, ease: v && M.EASES.some(e => e.id === v.ease) ? v.ease : null }]));
    swaps = new Map(arr(k.swaps).filter(x => Array.isArray(x) && HEXRE.test(x[0]) && HEXRE.test(x[1])));
    drawTimeline();
    // the helper may have been on this page since an earlier visit (or another address, after the site changed pages): it gets them again
    for (const s of spots) {
      if (s.pic) send({ rkSampleDo: 'pic', at: s.at, to: s.pic });
      else send({ rkSampleDo: 'spot', spot: s.css ? { at: s.at, css: s.css } : s.anim ? { at: s.at, anim: s.anim } : { at: s.at, text: s.text } });
    }
    for (const [name, t] of cssAnims) send({ rkSampleDo: 'css-anim', name, dur: t.dur, ease: t.ease || '' });
    if (swaps.size) look();
    if (spots.length || swaps.size) say('Your edits on this page are back. Click anything to keep going.');
    send({ rkSampleDo: 'edit', on: true }); send({ rkSampleDo: 'read' });
  }).catch(() => {});
})();
