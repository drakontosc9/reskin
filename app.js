/* Reskin app UI: Explore, Saved, Advanced, Components. Needs engine.js. */
/* =========================================================
   6. APP
   ========================================================= */
const $ = id => document.getElementById(id);
const VIEWS = {};   // extra tabs (builder.js registers Component + Build)
const VIEW_BANNERS = {   // each extra tab's heading and one line under it
  build: ['Build your site', 'Move parts around, swap in components, and choose when each part shows.'],
  studio: ['Studio', 'Pick a template, collect components, then drop them onto your page.'],
  component: ['Component', 'Preview one component on its own, try variations, then add it to your site.'],
};
const NO_SITE_VIEWS = new Set(['components', 'component', 'templates', 'library']);   // tabs that work before you've pasted a site
const PAGE_PASSES = [];   // (html, style) => html, run on every page Reskin renders (motion.js: your content and motion edits)
const MODAL_HOOKS = [];   // (html, style) => void, run after the full preview shows a page (motion.js: editor buttons)
function renderPage(m, s, opt) { let html = s.originalPage || renderSite(m, s, opt); for (const pass of PAGE_PASSES) html = pass(html, s, opt); return html; }
// store (your work and settings) comes from storage.js
const state = {
  model: null, srcKey: null, srcName: '', srcAssets: new Map(), base: '',
  tgt: null,  // { name, text, kind, assets, tokens, viewHtml, missing, error }
  styles: [], mood: 'all', view: 'all', varOf: null, saved: store.get('reskin.saved', []), current: null,
  srcTokens: null,  // measured look of the user's own site (brand colour, font) — used by animated remixes
  srcPrep: null, themeColor: null, autoBrand: null,
  palette: null,    // Advanced tab: chosen palette { name, accent, bg?, text? }
  heroType: 'auto', // Advanced tab: center | left | split | big
  assign: {},       // Advanced tab: which image goes where (logo / hero / cards / galleries)
  extraImgs: [],    // images the user added in the Advanced tab
  pickIdx: null, advStyle: null,
};

/* the content model with the Advanced-tab image choices applied */
function viewModel() {
  const m = state.model, A = state.assign;
  if (!m || !Object.keys(A).length) return m;
  const v = structuredClone(m);
  if ('logo' in A) v.logo = A.logo;
  if (A.hideName) v.hideName = true;
  if ('hero' in A) v.hero.img = A.hero;
  for (const k in A.cards || {}) { const [si, ci] = k.split(':').map(Number); if (v.sections[si] && v.sections[si].cards[ci]) v.sections[si].cards[ci].img = A.cards[k]; }
  for (const k in A.gal || {}) { const s = v.sections[k]; if (s) { s.imgs = A.gal[k]; if (s.kind === 'cta' && s.imgs.length) s.kind = 'text'; } }
  return v;
}

/* ---- messages: one stack at the bottom, newest last, at most 3. A second message never wipes out the first one's
   Undo: plain messages leave first, and the timers wait while the pointer is over the stack. ---- */
const TOASTS = { box: null, items: [], paused: false };
function toastBox() {
  if (TOASTS.box) return TOASTS.box;
  const b = TOASTS.box = document.createElement('div'); b.className = 'toast-stack'; b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite');
  b.addEventListener('mouseenter', () => { TOASTS.paused = true; TOASTS.items.forEach(i => clearTimeout(i.t)); });
  b.addEventListener('mouseleave', () => { TOASTS.paused = false; TOASTS.items.forEach(toastTimer); });
  document.body.appendChild(b); return b;
}
function toastTimer(it) { clearTimeout(it.t); if (!TOASTS.paused) it.t = setTimeout(() => toastGone(it), it.ms); }
function toastGone(it) {
  const i = TOASTS.items.indexOf(it); if (i < 0) return; TOASTS.items.splice(i, 1); clearTimeout(it.t);
  it.el.classList.remove('show'); it.el.classList.add('leaving'); setTimeout(() => it.el.remove(), 220);
  if (it.undo) undoLabels();
}
// { text, ms, undo: fn, more: [{ label, short, run }], loud }  → the item (so it can be closed early)
function pushToast(o) {
  const box = toastBox(), plain = !o.undo && !(o.more && o.more.length);
  // the same plain message again: one message that counts
  const same = plain && TOASTS.items.find(i => i.plain && i.text === o.text);
  // a message about the same thing (o.key) replaces the one before it, so trying looks one after another shows one notice
  if (o.key) TOASTS.items.filter(i => i.key === o.key).forEach(toastGone);
  if (same) { same.n++; same.el.querySelector('.tst-n').textContent = '×' + same.n; same.ms = o.ms || 2200; toastTimer(same); return same; }
  const el = document.createElement('div'); el.className = 'tst' + (plain ? '' : ' tst-act');
  if (o.loud) el.setAttribute('aria-live', 'assertive');
  const more = (o.more || []).filter(x => x && x.run);
  el.innerHTML = `<span class="tst-t">${esc(o.text)}</span><span class="tst-n"></span>${more.map((x, i) => `<button type="button" class="tst-more" data-i="${i}">${esc(x.short || x.label)}</button>`).join('')}${o.undo ? '<button type="button" class="tst-undo">Undo</button>' : ''}`;
  const it = { el, text: o.text, plain, key: o.key, n: 1, ms: o.ms || (plain ? 2200 : 8000) };
  // an older Undo also takes back what came after it: it says so, and the newer Undo messages go with it
  if (o.undo) { it.undo = true; el.querySelector('.tst-undo').onclick = () => { if (it.used || TOASTS.items.indexOf(it) < 0) return; it.used = true; TOASTS.items.slice(TOASTS.items.indexOf(it)).filter(i => i.undo).forEach(toastGone); o.undo(); }; }
  el.querySelectorAll('.tst-more').forEach(b => b.onclick = () => { toastGone(it); more[+b.dataset.i].run(); });
  box.appendChild(el); TOASTS.items.push(it); requestAnimationFrame(() => el.classList.add('show'));
  // more than 3: the oldest plain message goes first; messages you can undo are the last to go
  while (TOASTS.items.length > 3) toastGone(TOASTS.items.find(i => i.plain && i !== it) || TOASTS.items[0]);
  undoLabels(); toastTimer(it); return it;
}
function undoLabels() {
  const us = TOASTS.items.filter(i => i.undo);
  us.forEach((u, k) => { const later = us.length - 1 - k, b = u.el.querySelector('.tst-undo'); if (!b) return;
    b.textContent = later ? `Undo (+${later} later)` : 'Undo';
    b.title = later ? `Also takes back the ${later} change${later > 1 ? 's' : ''} made after this one` : ''; });
}
// Pro is how much the page moves: motion levels 3 and 4 (engine.js, MOTION_LEVELS). Every look's layout, type, buttons
// and parts are free, expert looks included. "I'd pay for this" is how we learn whether people want Pro.
const PRO_TAG = '<span class="pro-tag">Pro</span>';
// until there's a way to pay, levels 3 and 4 are locked. ?pro=1 in the address unlocks them in this browser (for testing), ?pro=0 locks them again
{ const q = new URLSearchParams(location.search).get('pro'); if (q === '1' || q === '0') store.set('reskin.proUnlocked', q === '1'); }
// an account with Pro (cloud.js checkPro) unlocks them too
const proOpen = () => !!(store.get('reskin.proUnlocked', false) || store.get('reskin.proAccount', false));
const motionFor = p => Math.min(motionLevel(p && p.motion), proOpen() ? 4 : 2);
function proOffer(st, lvl) {
  // with Pro open there's nothing to sell: just say where the motion plays (Edit holds the page still)
  if (lvl && proOpen()) { pushToast({ key: 'pro', text: `${MOTION_LEVELS[lvl].name} motion plays in full in Browse: ${lvl >= 4 ? "slideshows, the glass and the pointer effects" : "slideshows"} wait while you edit.`, ms: 6000 }); return; }
  const text = lvl ? `${MOTION_LEVELS[lvl].name} motion is part of Pro, coming soon. Levels 1 and 2 are free.`
    : `${st.label}'s layout, type and parts are free. Its full scroll story is Cinematic motion (level 3), part of Pro.`;
  pushToast({ key: 'pro', text, ms: 10000, more: [{ label: 'I’d pay for this', run: () => proInterest(st || { label: 'Motion ' + MOTION_LEVELS[lvl].name }) }] });
}
function proInterest(st) {
  const said = store.get('reskin.proInterest', []);
  // counted once per look in each browser; the demo site keeps the count (demo-worker/worker.mjs), elsewhere nothing answers
  if (!said.some(x => x.look === st.label)) {
    said.push({ look: st.label, at: new Date().toISOString() });
    store.set('reskin.proInterest', said);
    fetch('api/pro-interest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ look: st.label }) }).catch(() => {});
  }
  toast('Thanks. That tells us to build more expert looks.', 3500);
}
function toast(msg, ms = 2200) { return pushToast({ text: msg, ms }); }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function busy(msg) {
  const b = $('gen');
  if (msg) { b.disabled = true; b.innerHTML = `<span class="spin"></span>${esc(msg)}`; }
  else { b.disabled = false; b.innerHTML = 'Generate styles <span>→</span>'; }
}
function shakeSrc() { const c = $('srcCard'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); }

/* ---- source (my site) ---- */
const wrapRendered = res => `<!doctype html><html><head><title>${esc(res.title || '')}</title></head><body>${res.html}</body></html>`;
// a link, and nothing else → its full address (or '')
const onlyLink = v => { const s = String(v || '').trim(); if (/\s/.test(s) || !/^(https?:\/\/)?[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(s) || /^[\w-]+\.(tsx?|jsx?|html?|css)$/i.test(s)) return ''; return s.replace(/^(?!https?:\/\/)/i, 'https://').replace(/^http:/i, 'https:'); };
// the page at a link, in plain words when it can't be had
async function pageAt(link) {
  let html = '';
  try { html = await siteText(link); } catch (e) { throw new Error(`Couldn’t read ${new URL(link).hostname}. Check the link’s spelling. If it’s right, the site may not let others read it: you can still save the page (Ctrl+S, “Webpage, Complete”) and drop it here with its folder.`); }
  const words = html.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (words.length < 120) throw new Error(`${new URL(link).hostname} only appears once its scripts have run, so there’s nothing to read yet. Open it, save the page (Ctrl+S, “Webpage, Complete”) and drop it here with its folder.`);
  return html;
}
// a page read from a link: its CSS and pictures are there too (and its own <base>, if it has one, starts from there)
function withAddress(html, link) {
  const own = new DOMParser().parseFromString(html, 'text/html').querySelector('base[href]');
  let at = link; try { const u = own && new URL(own.getAttribute('href'), link); if (u && /^https?:$/.test(u.protocol)) at = u.href; } catch {}
  const base = `<base href="${esc(at)}">`;
  return /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, m => m + base) : base + html;
}
// a stylesheet's addresses, written in full: they start from the stylesheet, not from the page it's put in
const cssFrom = (css, at) => {
  const full = u => { try { return /^(data:|#)/i.test(u) ? u : new URL(u, at).href.replace(/["\\\n]/g, encodeURIComponent); } catch { return u; } };
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => `url("${full(u.trim())}")`).replace(/(@import\s+)(['"])([^'"]+)\2/gi, (m, a, q, u) => `${a}"${full(u)}"`);
};
// The stylesheets of a page read from a link, put inside it: a browser won't say what's in another site's stylesheet,
// and its fonts are in there. One that can't be read stays a link.
async function withStyles(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), base = doc.querySelector('base[href]').href;
  await Promise.all([...doc.querySelectorAll('link[rel~="stylesheet"][href]')].slice(0, 20).map(async l => {
    try {
      const at = new URL(l.getAttribute('href'), base); if (at.protocol !== 'https:') return;
      const css = await siteText(at.href); if (/^\s*<(!doctype|html)/i.test(css)) return;   // an error page
      const st = doc.createElement('style'); if (l.media) st.media = l.media; st.dataset.href = at.href;
      st.textContent = cssFrom(css, at.href).replace(/<\/style/gi, '<\\/style'); l.replaceWith(st);
    } catch {}
  }));
  await scriptStyles(doc, base);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
// Stylesheets a page's own script adds once it has loaded (a loader that fetches the rest after a small "essential" sheet).
// Reading from a link never runs those scripts, so the page would arrive half-styled: its layout, hero and popups'
// rules missing. Look in the site's own scripts for the .css files they name, and put those in too.
async function scriptStyles(doc, base) {
  const origin = new URL(base).origin, have = new Set([...doc.querySelectorAll('style[data-href],link[rel~="stylesheet"][href]')].map(e => (e.dataset.href || e.href).split("?")[0]));
  const srcs = [...doc.querySelectorAll('script[src]')].map(sc => { try { return new URL(sc.getAttribute('src'), base); } catch { return null; } })
    .filter(u => u && u.origin === origin && !TRACKER_SRC.test(u.href)).slice(0, 6);
  const dirs = [...doc.querySelectorAll('style[data-href]')].map(e => new URL('./', e.dataset.href).href);
  const found = [];
  await Promise.all(srcs.map(async u => {
    let js = ''; try { js = await siteText(u.href); } catch { return; }
    if (js.length > 3e6 || /^\s*<(!doctype|html)/i.test(js)) return;
    for (const m of js.matchAll(/["'`]([^"'`\s<>()]{1,200}?\.css)(\?[^"'`\s<>()]*)?["'`]/g)) {
      const lit = m[1]; if (/^(data:|blob:)/.test(lit) || /\/(vendor|node_modules)\//.test(lit)) continue;
      // where the script means it: next to the script, from the theme folder above it, from the site root, beside the page's sheets
      const tries = [lit, '..' + (lit[0] === '/' ? '' : '/') + lit].map(x => { try { return new URL(x, u).href; } catch { return null; } })
        .concat(dirs.map(d => new URL(lit.split('/').pop(), d).href), [new URL(lit, base).href]);
      found.push(tries.filter((x, i, a) => x && a.indexOf(x) === i && new URL(x).origin === origin));
    }
  }));
  let left = 8;
  for (const tries of found.slice(0, 4)) {
    for (const at of tries) {
      if (!left-- ) return; if (have.has(at.split('?')[0])) break;
      let css = ''; try { css = await siteText(at); } catch { continue; }
      if (!css.trim() || /^\s*</.test(css) || !/[{}]/.test(css)) continue;
      const st = doc.createElement('style'); st.dataset.href = at; st.textContent = cssFrom(css, at).replace(/<\/style/gi, '<\\/style');
      doc.body.append(st); have.add(at.split('?')[0]); break;
    }
  }
}
async function loadSource() {
  const link = onlyLink($('src').value);
  if (link) {
    busy('Reading your site…');
    const was = $('src').value, page = await pageAt(link);
    if ($('src').value !== was) { toast('You changed the box while it was loading, so it was left as you have it'); return false; }
    $('src').value = page; $('base').value = link; state.srcName = ''; state.srcAssets = new Map();
  }
  const text = $('src').value.trim();
  if (!text) { shakeSrc(); toast('Paste or drop your site first'); return false; }
  let base = $('base').value.trim();
  if (base && !/^https?:\/\//i.test(base)) base = 'https://' + base;
  try { if (base) new URL(base); } catch { base = ''; }
  // no link given: a saved page usually says where it came from, and its pictures are there
  if (!base && !/^\s*(import|export)\b/.test(text)) { const own = ownAddress(new DOMParser().parseFromString(text, 'text/html')); if (own) base = own.href; }
  const key = text.length + '|' + text.slice(0, 200) + '|' + text.slice(-200) + '|' + state.srcAssets.size + '|' + base;
  if (state.srcKey === key && state.model) return true;
  const kind = detectKind(text, state.srcName);
  let html, code = null;
  state.srcTokens = null; state.srcPrep = null;
  if (kind === 'tsx') {
    busy('Rendering your component…');
    const res = await runSandbox(id => tsxDoc(text, id));
    html = wrapRendered(res); state.srcTokens = res.tokens;
  } else {
    const prep = await prepareHtml(text, state.srcAssets);
    html = prep.html; state.srcPrep = prep.html; code = prep.code;
    if (prep.runScripts) { busy('Running your page…'); const res = await runSandbox(id => withProbe(prep.html, id)); html = wrapRendered(res); state.srcTokens = res.tokens; }
  }
  state.model = extract(html, { base, code });
  state.srcKey = key;
  state.assign = {}; state.pickIdx = null;
  // a <meta name="theme-color"> is the clearest brand colour a plain page can give us
  const tc = /<meta[^>]+name=["']theme-color["'][^>]*content=["']([^"']+)/i.exec(text) || /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']theme-color/i.exec(text);
  state.themeColor = tc ? cssToRgb(tc[1]) : null;
  updateAutoBrand();
  state.base = base;
  lostPictures();
  const m = state.model, imgs = (m.hero.img ? 1 : 0) + m.sections.reduce((n, s) => n + s.imgs.length + s.cards.filter(c => c.img).length, 0);
  $('found').innerHTML = `Read <b>${esc(m.brand || 'your site')}</b>${kind === 'tsx' ? ' (React)' : ''} · ${m.nav.length} links · ${m.sections.length} sections · ${imgs} images`;
  return true;
}

/* ---- target (look like…) ---- */
// a design from a link, or from a page's or component's code
function newDesign(text, name, assets = new Map()) {
  const link = onlyLink(text);
  return { name: link ? new URL(link).hostname.replace(/^www\./, '') : name, text, kind: link ? 'html' : detectKind(text, name), assets, tokens: null, link };
}
function setTarget(t) {
  state.tgt = t;
  renderTargetCard();
}
function renderTargetCard() {
  const t = state.tgt, body = $('tgtBody');
  $('tClear').hidden = !t;
  if (!t) {
    body.innerHTML = `<form class="t-link" id="tLinkForm"><input id="tLink" placeholder="Paste a template’s or site’s link" aria-label="Link of the design to copy" autocomplete="off" spellcheck="false" inputmode="url"><button class="ghost" type="submit">Use it</button></form>
      <div class="drop" id="tDrop"><b>Or drop a design here</b><span>A saved page with its _files folder (drop both, or a .zip of them), or a React component (.tsx / .jsx)</span><div class="exts"><span class="kind">htm</span><span class="kind">html</span><span class="kind">zip</span><span class="kind">tsx</span><span class="kind">jsx</span></div><button type="button" class="ghost" id="tFolder">Choose a folder</button></div>`;
    $('tDrop').onclick = e => { if (!e.target.closest('#tFolder')) $('tfile').click(); };
    $('tFolder').onclick = () => pickFolder(useTargetFiles);
    $('tLinkForm').onsubmit = e => {
      e.preventDefault(); const v = $('tLink').value.trim();
      if (onlyLink(v)) useDesign(newDesign(v)); else { toast('Paste a link, like example.com'); $('tLink').focus(); }
    };
    return;
  }
  if (t.kind === 'kit') {
    body.innerHTML = `<div class="filechip"><span class="kind dark">kit</span><div class="nm"><b>${esc(t.name)}</b><span>Merged from a component collection · design sampled ✓</span></div><div class="sw">${swatches(t.tokens)}</div></div><div class="tprev" id="tPrev"></div>`;
    mountScaled($('tPrev'), t.viewHtml);
    return;
  }
  if (t.pasting) {
    body.innerHTML = `<textarea id="tSrc" spellcheck="false" placeholder="Paste the link, HTML or TSX of the design you want to copy">${esc(t.text)}</textarea>`;
    $('tSrc').oninput = e => { t.text = e.target.value; t.kind = detectKind(t.text); t.tokens = null; t.error = null; t.viewHtml = null; };
    return;
  }
  const status = t.error ? `<div class="warn err">${esc(t.error)}</div>` : '';
  const miss = t.missing && t.missing.length && !t.link ? `<div class="warn">${missingNote(t.missing)} <button type="button" class="ghost" id="tAddFolder">Add its folder</button></div>` : '';
  const from = t.guessed && !(t.missing && t.missing.length) ? `<div class="warn">Its CSS and images load from <b>${esc(t.guessed)}</b>, the address the page gives for itself. If it looks wrong, drop the page together with its folder.</div>` : '';
  const sizeKb = Math.round(t.text.length / 1024);
  const sw = t.tokens ? `<div class="sw">${swatches(t.tokens)}</div>` : '';
  body.innerHTML = `<div class="filechip"><span class="kind dark">${t.link ? 'link' : t.kind === 'tsx' ? 'tsx' : (t.name.split('.').pop() || 'html').slice(0, 4)}</span>
    <div class="nm"><b>${esc(t.name)}</b><span>${t.link ? 'From its link' : sizeKb + ' KB'}${t.assets.size ? ` · ${t.assets.size} linked files` : ''}${t.tokens ? ' · design sampled ✓' : ' · will be sampled when you generate'}</span></div>${sw}</div>
    ${status}${miss}${from}<div class="tprev" id="tPrev">${t.viewHtml ? '' : '<div class="ph">Preview appears after sampling</div>'}</div>`;
  if (t.viewHtml) mountScaled($('tPrev'), t.viewHtml);
  if ($('tAddFolder')) $('tAddFolder').onclick = () => pickFolder(addTargetAssets);
}
function swatches(T) {
  return [T.bg, T.surface, T.accent, T.text].filter(Boolean).map(c => `<i style="background:${Cx.css(c)}"></i>`).join('');
}
function mountScaled(box, html) {
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts');
  f.setAttribute('tabindex', '-1');
  f.srcdoc = html;
  box.appendChild(f);
  const fit = () => { const w = box.clientWidth; if (w) f.style.transform = `scale(${w / 1280})`; };
  fit(); new ResizeObserver(fit).observe(box);
}
/* ---- the user's brand: colour + font measured from their own page ---- */
function cssToRgb(c) {
  const cx = (cssToRgb.cx = cssToRgb.cx || Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }));
  cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#0000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data; return d[3] ? [d[0], d[1], d[2], 1] : null;
}
const rgbToHex = c => '#' + c.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
function updateAutoBrand() {
  const ST = state.srcTokens, colorful = c => c && Cx.chroma(c) > 0.2;
  state.autoBrand = colorful(state.themeColor) ? state.themeColor
    : ST && colorful(ST.accent) ? ST.accent
    : ST && ST.btn && colorful(ST.btn.bg) ? ST.btn.bg : null;
}
async function measureSource() {
  if (state.srcTokens || !state.srcPrep) return;
  try { state.srcTokens = (await runSandbox(id => withProbe(state.srcPrep, id), 12000)).tokens; } catch { /* plain pages may have nothing to measure */ }
  updateAutoBrand();
}
const userFontUsable = () => {
  const ST = state.srcTokens; if (!ST) return false;
  return !!(ST.faces || (ST.fontLinks && ST.fontLinks.length) || !/^(times|serif|"times new roman"|times new roman)$/i.test(firstFamily(ST.bodyFont)));
};
/* animated remixes: the target page itself, keeping all of its effects */
function liveStyle(T, o) {
  const accent = o.recolor && brandColor() ? brandColor() : (T.accent || (T.btn && T.btn.bg) || T.text);
  return {
    id: newId(), arch: 'target', live: true, target: T.name, label: `Like ${T.name} · animated`, name: o.name,
    fontLabel: o.myFont ? `Your font (${firstFamily(state.srcTokens.bodyFont)})` : firstFamily(T.headFont),
    recolor: !!o.recolor, myFont: !!o.myFont,
    pal: { bg: Cx.css(T.bg), surface: Cx.css(T.surface || T.bg), accent: Cx.css(accent), text: Cx.css(T.text) },
  };
}
function liveStyles(T) {
  if (!state.tgt || !state.tgt.liveBase) return [];
  const out = [liveStyle(T, { name: 'Animated remix', recolor: true })];
  if (brandColor()) out.push(liveStyle(T, { name: 'Animated · original colours' }));
  if (userFontUsable()) out.push(liveStyle(T, { name: 'Animated · your font', recolor: true, myFont: true }));
  return out;
}

// The design a saved remix runs: the one that's loaded now, or one read again from the component it came from.
const DESIGNS = new Map();
function designFor(s) { return [state.tgt, DESIGNS.get(s.target)].find(t => t && t.tokens && t.liveBase && t.name === s.target) || null; }
function restoreDesign(s) {
  if (!s.live || designFor(s)) return Promise.resolve(false);
  const c = comps.list.find(x => x.name === s.target); if (!c) return Promise.resolve(false);
  let t = DESIGNS.get(s.target);
  if (!t || t.text !== c.code) DESIGNS.set(s.target, t = { name: c.name, text: c.code, kind: c.kind, assets: new Map(), tokens: null });
  return (t.loading || (t.loading = loadTarget(t).catch(() => {}))).then(() => !!designFor(s));   // a failed read is an answer (false), not an error to cache
}
async function loadTarget(t = state.tgt) {
  if (!t || t.tokens || !t.text.trim()) return;
  t.pasting = false; t.error = null;
  if (onlyLink(t.text)) {   // a link, typed, pasted or dropped: the page there
    Object.assign(t, newDesign(t.text, '', t.assets));
    try { t.text = await withStyles(withAddress(await pageAt(t.link), t.link)); } catch (e) { t.error = e.message; renderTargetCard(); return; }
  }
  try {
    let viewHtml, liveHtml;
    if (t.kind === 'tsx') viewHtml = tsxDoc(t.text, 'view');
    else { const prep = await prepareHtml(t.text, t.assets); t.missing = prep.missing; t.guessed = prep.guessed; viewHtml = prep.html; liveHtml = prep.liveHtml; }
    const res = await runSandbox(id => t.kind === 'tsx' ? tsxDoc(t.text, id) : withProbe(viewHtml, id));
    t.tokens = { ...res.tokens, name: t.name };
    t.viewHtml = viewHtml;
    t.liveBase = t.kind === 'tsx' ? tsxDoc(t.text, 'live') : liveHtml || viewHtml;   // the remix runs the design's own scripts
  } catch (e) {
    t.error = `Couldn't read this design: ${e.message}`;
  }
  renderTargetCard();
}

/* ---- generation ---- */
function featuredStyle(i) {
  const plans = {
    0: ['Project Index', 'swiss', 4, 'big', 'rows', 'bar', 0, `
      .hero{border-bottom:2px solid currentColor}
      .hero h1{font-size:clamp(42px,calc(10vw * var(--fit,1)),158px);line-height:.96;letter-spacing:-.065em;text-wrap:balance}
      .hero p{max-width:40ch}
      .cards .card{border-top:1px solid currentColor;padding-block:28px}
      .cards .num{color:#bc2616;font:600 15px monospace}
      @media(min-width:820px){.hero .hero-text{display:grid;grid-template-columns:3fr 2fr;gap:18px}
      .hero .hero-text>*{grid-column:1/-1;margin:0}.hero .hero-text>p{grid-column:1}
      .cards .card:has(.card-img){display:grid;grid-template-columns:1fr 2fr;align-items:center;gap:4vw}}
      @media(hover:hover){.card:hover h3{text-decoration:underline;text-underline-offset:.16em}}
    `],
    2: ['Product Tour', 'studio', 224, 'split', 'filled', 'pill', 1, `
      .hero{background-image:radial-gradient(ellipse at 95% 40%,#547cff29,transparent 56%)}
      .hero-visual{padding:12px;border:1px solid #435db429;box-shadow:0 24px 60px #22367721;border-radius:24px}
      .hero-stats{display:flex;flex-wrap:wrap;border-top:1px solid #24388830;padding-top:22px}
      .cards .card{border-radius:20px;box-shadow:0 8px 30px #1129650c}
      @media(min-width:850px){.cards:has(.card:nth-child(3)){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
      .cards .card:first-child:nth-last-child(odd){grid-column:1/-1;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:28px}
      .cards .card:first-child:nth-last-child(odd) .card-img{max-width:38vw}}
    `],
    4: ['Field Journal', 'editorial', 152, 'left', 'lead', 'center', 0, `
      .nav{border-bottom:3px double currentColor}
      .hero .hero-text{max-width:1050px;margin-inline:auto;text-align:center}
      .hero .hero-text p{max-width:53ch;margin-inline:auto}
      .hero .hero-media img{aspect-ratio:2.2;object-fit:cover}
      .eyebrow,.card .num{font:600 12px monospace;letter-spacing:.12em;text-transform:uppercase}
      .sec .prose{max-width:64ch;margin-inline:auto;font:1.2rem/1.68 Georgia,serif}
      .sec .prose p:first-child:first-letter{float:left;font:4.2em/.84 Georgia;margin:5px 8px 0 0}
      .quote blockquote{border-block:1px solid currentColor;padding-block:1em}
      @media(min-width:850px){.gallery:has(img:nth-child(3)){display:grid;grid-template-columns:2fr 1fr;gap:12px}
      .gallery>img:first-child{grid-row:span 2;height:100%;object-fit:cover}}
    `]
  };
  if (!plans[i]) return null;
  const [name,arch,hue,hero,cards,nav,font,css] = plans[i];
  const s = makeStyle(arch,{hue,font:ARCH[arch].fonts[font],layout:{hero,cards,nav,heads:'stack',heroPad:88,secPad:80}});
  s.name=name;
  s.extraCss=css+`
    .hero h1,.card h3{overflow-wrap:anywhere;text-wrap:balance}
    .hero-text,.card>div{min-width:0}
    @media(max-width:650px){.hero h1{font-size:clamp(32px,10vw,54px)}.hero .wrap{gap:24px}.hero .hero-media img{aspect-ratio:1.3}}
    @media(prefers-reduced-motion:no-preference) and (hover:hover){.card .card-img{transition:scale .38s ease}.card:hover .card-img{scale:1.025}}
  `;
  return s;
}



function batch(n, mood, fresh) {
  if (mood === 'target') {
    const T = state.tgt.tokens, out = [];
    if (fresh) out.push(...liveStyles(T), targetStyle(T, { exact: true }));
    while (out.length < n) out.push(targetStyle(T));
    return out;
  }
  const out = [], order = shuffle(ARCH_IDS.filter(id => !ARCH[id].pro)), pros = shuffle(ARCH_IDS.filter(id => ARCH[id].pro)), used = [];
  const proAt = [1, 7];   // all styles: the expert (Pro) looks at these places, so they're seen without being the whole batch
  for (let i = 0, k = 0; i < n; i++) {
    const p = proAt.indexOf(i), arch = mood !== 'all' ? mood : p >= 0 && pros[p] ? pros[p] : order[k++ % order.length];
    let hue; for (let t = 0; t < 8; t++) { hue = R(0, 360); if (used.slice(-3).every(u => Math.min(Math.abs(u - hue), 360 - Math.abs(u - hue)) > 45)) break; }
    used.push(hue);
    out.push((fresh && mood === "all" && featuredStyle(i)) || makeStyle(arch, { hue }));
  }
  return out;
}
function variations(base) {
  if (base.arch === 'target') {
    const T = state.tgt && state.tgt.tokens;
    if (!T || T.name !== base.target) { toast('Load that design again to make variations of it'); return null; }
    if (base.live) return [...liveStyles(T).filter(s => s.name !== base.name), ...Array.from({ length: 6 }, () => targetStyle(T))];
    return Array.from({ length: 9 }, (_, i) => targetStyle(T, i < 3 ? { nav: base.nav, accent: base.accentRgb } : i < 6 ? { hero: base.hero, cards: base.cards } : {}));
  }
  const arch = ARCH[base.arch] ? base.arch : OLD_ARCH[base.arch] || 'swiss', A = ARCH[arch], same = arch === base.arch;
  return Array.from({ length: 9 }, (_, i) => {
    let o;
    if (i < 3) o = { hue: base.hue, font: pick(A.fonts.filter(x => x.d !== base.font.d)) || base.font };
    else if (i < 6) o = { hue: base.hue + R(-30, 30), font: same ? base.font : undefined };
    else o = same ? { font: base.font, layout: { nav: base.nav, hero: base.hero, cards: base.cards } } : {};
    return makeStyle(arch, o);
  });
}

async function generate() {
  if ($('gen').disabled) return;
  try {
    busy('Reading your site…');
    if (!await loadSource()) return;
    if (state.tgt && state.tgt.text.trim() && !state.tgt.tokens) {
      busy('Sampling the design…');
      await loadTarget();
      if (state.tgt && state.tgt.error) toast(state.tgt.error, 4000);   // the target may have been cleared meanwhile
    }
    const hasT = !!(state.tgt && state.tgt.tokens);
    if (hasT) { busy('Reading your brand…'); await measureSource(); }
    if (hasT) state.mood = 'target'; else if (state.mood === 'target') state.mood = 'all';
    renderChips();
    state.styles = batch(12, state.mood, true);
    state.varOf = null;
    $('results').hidden = false;
    setView('studio');   // Studio is the stage: your page + a filmstrip of these styles
    
  } catch (e) {
    console.error(e);
    toast(e.message || 'Something went wrong', 4000);
  } finally { busy(null); }
}

async function setView(v) {
  state.view = v;
  document.querySelectorAll('#tabs button').forEach(b => { const on = b.dataset.view === v; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (NO_SITE_VIEWS.has(v) || v === 'studio' && !state.model && !$('src').value.trim()) {   // Studio with nothing pasted shows ways to start (stories.js)
    $('results').hidden = false; renderGrid(); $('results').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (!state.model) {
    // nothing pasted yet: Explore is just the box to paste into, and the other tabs send you there
    if (!$('src').value.trim()) { $('results').hidden = true; if (v !== 'all') { setView('all'); shakeSrc(); toast('Link to your site or drop in its HTML first'); } return; }
    try { busy('Reading your site…'); if (!await loadSource()) return; } catch (e) { toast(e.message, 4000); return; } finally { busy(null); }
  }
  $('results').hidden = false;   // the site may have been read elsewhere (e.g. opening a project), so always show the workspace
  renderGrid();
  if (VIEWS[v]) $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });   // Studio / Build / Component live below the intro
}

function renderChips() {
  const chips = [...(state.tgt && state.tgt.tokens ? [['target', `Like ${state.tgt.name}`]] : []), ['all', 'All styles'], ...ARCH_IDS.map(id => [id, ARCH[id].label + (ARCH[id].pro ? ' · Pro' : '')])];
  $('chips').innerHTML = chips.map(([id, l]) => `<button data-mood="${id}" class="${state.mood === id ? 'on' : ''} ${id === 'target' ? 'tg' : ''}">${id === 'target' ? ic('sparkles') + ' ' : ''}${esc(l)}</button>`).join('');
}

const ICON_HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5C19 15.6 12 20 12 20z"/></svg>';
const ICON_VAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>';
const isSaved = s => state.saved.some(x => x.id === s.id);

// a saved style can be shown in the Library before you've pasted a site: its small preview then uses a made-up page
const STAND_IN = `<title>Your site</title><header><nav><a href="#a">Work</a><a href="#b">About</a><a href="#c">Contact</a></nav></header>
  <h1>Your headline goes here</h1><p>Paste your site and this preview shows your own words and pictures.</p><a class="btn" href="#a">Get started</a>
  <section id="a"><h2>What you do</h2>${['First', 'Second', 'Third'].map(n => `<div><h3>${n} thing</h3><p>A short line about it.</p></div>`).join('')}</section>`;
const tileModel = () => viewModel() || (tileModel.made = tileModel.made || extract(STAND_IN));
function tile(s) {
  const el = document.createElement('article');
  el.className = 'tile';
  const p = s.pal;
  const acc = s.live && s.recolor && brandColor() ? Cx.css(brandColor()) : p.accent;
  const sw = [p.bg, p.surface, acc, p.text].map(c => `<i style="background:${c}"></i>`).join('');
  el.innerHTML = `<div class="thumb">${s.live ? '<span class="badge">' + ic('sparkles') + ' Animated · keeps its effects</span>' : s.exact ? '<span class="badge">Closest static match</span>' : ''}<div class="hov"><span>Preview</span></div></div>
    <div class="meta"><div class="txt"><h3>${s.pro ? PRO_TAG : ''}${esc(s.name)}</h3><p>${esc(s.label)} · ${esc(s.fontLabel)}</p></div>
    <div class="sw">${sw}</div>
    <button class="icon var" title="More like this">${ICON_VAR}</button>
    <button class="icon heart ${isSaved(s) ? 'on' : ''}" title="Save">${ICON_HEART}</button></div>`;
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', sandboxFor(s)); f.setAttribute('tabindex', '-1'); f.title = s.name;
  f.srcdoc = renderPage(tileModel(), s, { preview: true, thumb: true, base: state.base });
  restoreDesign(s).then(ok => { if (ok && f.isConnected) f.srcdoc = renderPage(tileModel(), s, { preview: true, thumb: true, base: state.base }); });
  el.querySelector('.thumb').prepend(f);
  const th = el.querySelector('.thumb'); th.onclick = () => openModal(s);
  th.tabIndex = 0; th.setAttribute('role', 'button'); th.setAttribute('aria-label', `Preview ${s.name}`);
  th.onkeydown = e => { if (e.target === th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openModal(s); } };
  el.querySelector('.var').onclick = () => showVariations(s);
  el.querySelector('.heart').onclick = e => { toggleSave(s); e.currentTarget.classList.toggle('on', isSaved(s)); };
  return el;
}

function renderGrid() {
  const g = $('grid');
  g.innerHTML = '';
  document.querySelectorAll('[data-viewbox]').forEach(el => { el.hidden = el.dataset.viewbox !== state.view; });
  if (VIEWS[state.view]) {
    g.style.display = 'none'; $('adv').hidden = true; $('comps').hidden = true;
    $('chips').style.display = 'none'; $('moreWrap').style.display = 'none';
    const [title, line] = VIEW_BANNERS[state.view] || VIEW_BANNERS.component;
    $('banner').innerHTML = `<h2>${title}</h2><span class="found">${line}</span>`;
    VIEWS[state.view]();
    updateSavedCount();
    return;
  }
  const adv = state.view === 'advanced', cv = state.view === 'components';
  $('adv').hidden = !adv;
  $('comps').hidden = !cv;
  g.style.display = adv || cv ? 'none' : '';
  if (cv) {
    $('chips').style.display = 'none';
    $('moreWrap').style.display = 'none';
    $('banner').innerHTML = `<h2>Components</h2><span class="found">Save UI pieces you like, group them into collections, then use one — or a whole collection — as the design for your site.</span>`;
    renderComps();
    return;
  }
  if (adv) {
    $('chips').style.display = 'none';
    $('moreWrap').style.display = 'none';
    $('banner').innerHTML = `<h2>Advanced · images</h2><span class="found">Drag images from your site into the logo, hero and feature slots. Your choices apply to every style.</span>`;
    if (!state.styles.length) state.styles = batch(12, state.mood, true);
    renderAdvanced();
    updateSavedCount();
    return;
  }
  let list;
  if (state.view === 'saved') {
    list = state.saved;
    $('banner').innerHTML = `<h2>Saved styles</h2><span class="found">Applied to the site you pasted</span>`;
    $('chips').style.display = 'none';
    $('moreWrap').style.display = 'none';
    if (!list.length) g.innerHTML = '<div class="empty">No saved styles yet — tap the heart on any style you like.</div>';
  } else {
    list = state.styles;
    $('chips').style.display = '';
    $('moreWrap').style.display = '';
    if (state.varOf) {
      $('banner').innerHTML = `<h2>More like “${esc(state.varOf.name)}”</h2><button class="ghost" id="backAll">← Back</button>`;
      $('backAll').onclick = () => { state.varOf = null; state.styles = batch(12, state.mood, true); renderGrid(); };
    } else if (state.mood === 'target' && state.tgt && state.tgt.tokens) {
      const T = state.tgt.tokens;
      const layout = T.side ? 'sidebar app layout' : T.topbar ? 'top-bar layout' : 'single page';
      $('banner').innerHTML = `<div class="tsum"><div class="tprev" id="bPrev"></div><div><h2>Your site, like ${esc(state.tgt.name)}</h2>
        <p>Sampled: ${esc(firstFamily(T.headFont))} headings · ${esc(firstFamily(T.bodyFont))} text · ${T.card ? Math.round(T.card.radius) + 'px corners' : 'flat'} · ${layout}${Cx.lum(T.bg) < .3 ? ' · dark' : ''}</p>
        <div class="sw">${swatches(T)}${T.palette.slice(1, 4).map(c => `<i style="background:${Cx.css(c)}"></i>`).join('')}</div></div></div>`;
      mountScaled($('bPrev'), state.tgt.viewHtml);
    } else $('banner').innerHTML = '';
  }
  list.forEach(s => g.appendChild(tile(s)));
  fitThumbs();
  updateSavedCount();
}

function appendMore() {
  const more = state.varOf ? variations(state.varOf) : batch(12, state.mood, false);
  if (!more) return;
  state.styles.push(...more);
  more.forEach(s => $('grid').appendChild(tile(s)));
  fitThumbs();
}
function showVariations(s) {
  if (!state.model) return toast('Paste your site on the Explore tab first');
  const v = variations(s); if (!v) return;
  state.varOf = s;
  state.styles = [s, ...v];
  setView('studio');
  $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function toggleSave(s) {
  if (isSaved(s)) state.saved = state.saved.filter(x => x.id !== s.id);
  else state.saved.unshift(s);
  store.set('reskin.saved', state.saved);
  const said = isSaved(s) ? `Saved “${s.name}”` : 'Removed from saved';
  store.flush().then(() => { if (!SAVE.failed.has('styles')) toast(said); });
  updateSavedCount();
  if (state.view === 'saved') renderGrid();
}
function updateSavedCount() { $('savedCount').textContent = state.saved.length ? `(${state.saved.length})` : ''; }
function fitThumbs() { const t = document.querySelector('.thumb'); if (t && t.clientWidth) $('grid').style.setProperty('--s', t.clientWidth / 1280); }
new ResizeObserver(fitThumbs).observe($('grid'));

/* ---- Advanced tab: drag images into logo / hero / feature slots ---- */
const cssUrl = s => String(s).replace(/['"()\\\s]/g, c => encodeURIComponent(c));
// pictures it can't find: say so once, with the one thing that fixes it
function lostPictures() {
  const lost = state.base ? 0 : state.model.images.filter(i => i && i.src && !/^(data:|blob:|https?:|\/\/)/i.test(i.src)).length;
  if (lost) pushToast({ text: `${lost} picture${lost > 1 ? 's are' : ' is'} missing: the page doesn’t say where ${lost > 1 ? 'they are' : 'it is'}`, ms: 12000, more: [{ label: 'Add my site’s link', run: () => { setView('all'); if (!document.querySelector('.intro.st-open')) document.querySelector('.st-more')?.click(); $('base').focus(); $('base').scrollIntoView({ block: 'center' }); } }] });
}
const resolveSrc = src => {
  if (/^(data:|blob:|https?:)/i.test(src)) return src;
  if (state.base) { try { return new URL(src, state.base).href; } catch {} }
  return src;
};
const pool = () => [...state.model.images, ...state.extraImgs];

function assignSlot(key, im) {
  const A = state.assign, val = im ? { src: im.src, alt: im.alt || '' } : null;
  if (key === 'logo') A.logo = val;
  else if (key === 'hero') A.hero = val;
  else if (key.startsWith('card:')) (A.cards || (A.cards = {}))[key.slice(5)] = val;
  else if (key.startsWith('gal:')) {
    const si = key.slice(4), cur = (A.gal && A.gal[si]) || viewModel().sections[si].imgs.slice();
    if (val && !cur.some(x => x.src === val.src)) cur.push(val);
    (A.gal || (A.gal = {}))[si] = cur;
  }
  state.pickIdx = null;
  renderAdvanced();
}
function removeGalleryImg(si, ii) {
  const A = state.assign, cur = ((A.gal && A.gal[si]) || viewModel().sections[si].imgs).slice();
  cur.splice(ii, 1);
  (A.gal || (A.gal = {}))[si] = cur;
  renderAdvanced();
}
async function addImageFiles(files) {
  const added = []; let big = 0;
  for (const f of files) {
    if (!/^image\//.test(f.type)) continue;
    if (f.size > 8e6) { big++; continue; }
    const d = await readDataUrl(f);
    if (d) { const im = { src: d, alt: f.name.replace(/\.[^.]+$/, '') }; state.extraImgs.push(im); added.push(im); }
  }
  if (!added.length) toast(big ? `That picture is too big. Pictures must be under 8 MB.` : 'Drop image files (PNG, JPG, SVG, WebP…)');
  return added;
}

function renderAdvanced() {
  const v = viewModel(), A = state.assign, imgs = pool();
  const used = new Set([v.logo && v.logo.src, v.hero.img && v.hero.img.src, ...v.sections.flatMap(s => [...s.cards.map(c => c.img && c.img.src), ...s.imgs.map(i => i.src)])].filter(Boolean));
  const th = im => im ? `style="background-image:url('${cssUrl(resolveSrc(im.src))}')"` : '';
  const slot = (key, title, sub, im) => `<div class="slot ${im ? 'filled' : ''}" data-slot="${key}"><div class="th" ${th(im)}>${im ? '' : '+'}</div><div class="lb"><b>${esc(title)}</b><span>${esc(im ? sub : 'Drop an image here')}</span></div>${im ? `<button class="x" data-clear="${key}" title="Remove">×</button>` : ''}</div>`;
  const pk = state.paletteKey || 'none';
  const palBtn = (key, label, colors) => `<button class="pal ${pk === key ? 'on' : ''}" data-pal="${key}" title="${esc(label)}"><span class="pal-sw">${colors.map(c => `<i style="background:${c}"></i>`).join('')}</span><span>${esc(label)}</span></button>`;
  const look = `<h4>Colour palette</h4><div class="pals">
      ${palBtn('none', "Each style's own", ['conic-gradient(#ff5b37,#ffc93c,#3ccf91,#3c8cff,#a45bff,#ff5b37)'])}
      ${state.autoBrand ? palBtn('auto', 'From your site', [Cx.css(state.autoBrand)]) : ''}
      ${PALETTES.map((P, i) => palBtn('p' + i, P.name, [P.bg ? Cx.css(P.bg) : '#fff', Cx.css(P.accent)])).join('')}
      <label class="pal ${pk === 'custom' ? 'on' : ''}" title="Pick any colour"><span class="pal-sw"><input type="color" id="palCustom" value="${rgbToHex(state.palette && pk === 'custom' ? state.palette.accent : brandColor() || [255, 91, 55])}"></span><span>Custom…</span></label>
    </div>
    <h4>Hero type</h4><div class="seg heroseg">${[['auto', 'Per style'], ['center', 'Centered'], ['left', 'Left'], ['split', 'Split + image'], ['big', 'Huge type']].map(([k, l]) => `<button data-hero="${k}" class="${(state.heroType || 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="note">Palette and hero apply to every generated style. Animated remixes take your palette colour but keep the original page's hero.</p>`;
  let slots = look + `<h4>Brand</h4><div class="slot-row">${slot('logo', 'Logo', 'Shown in the nav and footer', v.logo)}</div>
    <label class="chk"><input type="checkbox" id="hideName" ${A.hideName ? 'checked' : ''}> Logo only (hide the site name “${esc(v.brand)}”)</label>
    <h4>Hero</h4><div class="slot-row">${slot('hero', 'Hero image', String(v.hero.title || '').slice(0, 40), v.hero.img)}</div>`;
  v.sections.forEach((s, si) => {
    const title = s.title || (s.intro[0] || '').slice(0, 40) || `Section ${si + 1}`;
    let inner = s.cards.map((c, ci) => slot(`card:${si}:${ci}`, c.title, 'Feature card image', c.img)).join('');
    if (s.kind !== 'quote') inner += `<div class="slot wide ${s.imgs.length ? 'filled' : ''}" data-slot="gal:${si}"><div class="gal">${s.imgs.length ? s.imgs.map((im, ii) => `<i data-galrm="${si}:${ii}" title="Remove" style="background-image:url('${cssUrl(resolveSrc(im.src))}')"></i>`).join('') : ''}</div><div class="lb" style="flex:none;text-align:right"><span>${s.imgs.length ? 'Drop to add more' : 'Drop images to add a gallery'}</span></div></div>`;
    slots += `<h4>${s.cards.length ? 'Features' : 'Section'} · ${esc(title)}</h4><div class="slot-row">${inner}</div>`;
  });

  const options = [];
  const seenIds = new Set();
  [state.current, ...state.styles, ...state.saved].forEach(s => { if (s && !seenIds.has(s.id)) { seenIds.add(s.id); options.push(s); } });
  if (!options.some(s => s.id === state.advStyle)) state.advStyle = options[0] && options[0].id;

  $('adv').innerHTML = `
    <div class="panel pool"><h3>Images on your site</h3>
      <p>${imgs.length ? 'Drag one onto a slot, or click it and then click a slot.' : 'No images found in your site. Add some below.'}</p>
      <div class="pool-grid">${imgs.map((im, i) => `<div class="pimg ${used.has(im.src) ? 'used' : ''} ${state.pickIdx === i ? 'sel' : ''}" draggable="true" data-i="${i}" title="${esc(im.alt || im.src.slice(0, 80))}"><img src="${esc(resolveSrc(im.src))}" alt="" onerror="this.parentNode.classList.add('broken')"></div>`).join('')}</div>
      <div class="addimg" id="addImg">+ Add your own images<br><small>drop files here or click</small></div>
      <input type="file" id="imgFile" accept="image/*" multiple hidden></div>
    <div class="panel slots ${state.pickIdx != null ? 'pickmode' : ''}" id="slots"><h3>Where images go</h3><p>${state.pickIdx != null ? 'Now click a slot to place the selected image.' : 'Your page and every style use these choices.'}</p>${slots}
      <div style="margin-top:18px"><button class="ghost" id="advReset">Reset to detected images</button></div></div>
    <div class="panel advprev"><div class="advbar">Preview <select id="advStyle">${options.map(s => `<option value="${s.id}" ${s.id === state.advStyle ? 'selected' : ''}>${esc(s.name)} — ${esc(s.label)}</option>`).join('')}</select></div><div class="advframe" id="advFrame"></div></div>`;

  // pool: drag or click-to-pick
  $('adv').querySelectorAll('.pimg').forEach(el => {
    el.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', 'reskin-img:' + el.dataset.i); e.dataTransfer.effectAllowed = 'copy'; });
    el.onclick = () => { state.pickIdx = state.pickIdx === +el.dataset.i ? null : +el.dataset.i; renderAdvancedLight(); };
  });
  // slots: drop target, click target, clear buttons
  $('adv').querySelectorAll('.slot').forEach(el => {
    const key = el.dataset.slot;
    el.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('dragover'); });
    el.addEventListener('dragleave', () => el.classList.remove('dragover'));
    el.addEventListener('drop', async e => {
      e.preventDefault(); e.stopPropagation(); el.classList.remove('dragover');
      const d = e.dataTransfer.getData('text/plain');
      if (d && d.startsWith('reskin-img:')) return assignSlot(key, pool()[+d.slice(11)]);
      const added = await addImageFiles(await filesFromDrop(e.dataTransfer));
      if (!added.length) return;
      if (key.startsWith('gal:')) { added.slice(0, -1).forEach(im => assignSlotQuiet(key, im)); }
      assignSlot(key, added[added.length - 1]);
    });
    el.addEventListener('click', e => {
      if (e.target.closest('[data-clear],[data-galrm]')) return;
      if (state.pickIdx != null) assignSlot(key, pool()[state.pickIdx]);
    });
  });
  $('adv').querySelectorAll('[data-clear]').forEach(b => b.onclick = () => assignSlot(b.dataset.clear, null));
  $('adv').querySelectorAll('[data-galrm]').forEach(b => b.onclick = () => { const [si, ii] = b.dataset.galrm.split(':').map(Number); removeGalleryImg(si, ii); });
  $('hideName').onchange = e => { state.assign.hideName = e.target.checked; renderAdvanced(); };
  $('adv').querySelectorAll('[data-pal]').forEach(b => b.onclick = () => {
    const k = b.dataset.pal;
    state.paletteKey = k;
    state.palette = k === 'none' ? null : k === 'auto' ? { name: 'Your site', accent: state.autoBrand } : PALETTES[+k.slice(1)];
    renderAdvanced();
  });
  $('palCustom').onchange = e => { state.paletteKey = 'custom'; state.palette = { name: 'Custom', accent: cssToRgb(e.target.value) }; renderAdvanced(); };
  $('adv').querySelectorAll('[data-hero]').forEach(b => b.onclick = () => { state.heroType = b.dataset.hero; renderAdvanced(); });
  $('advReset').onclick = () => { state.assign = {}; state.pickIdx = null; renderAdvanced(); };
  $('advStyle').onchange = e => { state.advStyle = e.target.value; renderAdvPreview(); };
  const add = $('addImg');
  add.onclick = () => $('imgFile').click();
  $('imgFile').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; if ((await addImageFiles(fs)).length) renderAdvanced(); };
  add.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); add.classList.add('dragover'); });
  add.addEventListener('dragleave', () => add.classList.remove('dragover'));
  add.addEventListener('drop', async e => { e.preventDefault(); e.stopPropagation(); add.classList.remove('dragover'); if ((await addImageFiles(await filesFromDrop(e.dataTransfer))).length) renderAdvanced(); });
  renderAdvPreview();
}
function assignSlotQuiet(key, im) { const r = renderAdvanced; renderAdvanced = () => {}; try { assignSlot(key, im); } finally { renderAdvanced = r; } }
// selection only: update classes without reloading the preview
function renderAdvancedLight() {
  $('adv').querySelectorAll('.pimg').forEach(el => el.classList.toggle('sel', +el.dataset.i === state.pickIdx));
  $('slots').classList.toggle('pickmode', state.pickIdx != null);
  $('slots').querySelector('p').textContent = state.pickIdx != null ? 'Now click a slot to place the selected image.' : 'Your page and every style use these choices.';
}
function renderAdvPreview() {
  const box = $('advFrame'); if (!box) return;
  const all = [state.current, ...state.styles, ...state.saved].filter(Boolean);
  const s = all.find(x => x.id === state.advStyle) || all[0];
  if (!s) { box.innerHTML = '<div class="empty">Generate styles first</div>'; return; }
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', sandboxFor(s)); f.setAttribute('tabindex', '-1');
  f.srcdoc = renderPage(viewModel(), s, { preview: true, base: state.base });
  box.replaceChildren(f);
  const fit = () => { if (box.clientWidth) f.style.transform = `scale(${box.clientWidth / 1280})`; };
  fit(); new ResizeObserver(fit).observe(box);
}

/* =========================================================
   7. COMPONENTS: save UI pieces from uiverse / MUI / 21st.dev (or your own),
      group them into collections, and use one — or a whole collection — as the design.
   ========================================================= */
const comps = {
  list: store.get('reskin.components', []),
  filter: 'All', pasting: false, busy: false,
  save() {
    stampComponents(comps.list);
    store.set('reskin.components', comps.list);
    if (window.Cloud) Cloud.syncComponents(comps.list);
  },
  collections() { return [...new Set(['My kit', ...comps.list.map(c => c.collection)])]; },
};

// When each component was last changed by a person, so syncing can tell which copy is newer. What Reskin works out
// by itself (colours, category, libraries…) doesn't count: opening an old copy must not make it look newer.
const compMarks = new Map();
function compMark(c) {
  const { updated, tokens, libs, cat, catV, frozen, frozenV, _pp, ...made } = c, s = JSON.stringify(made);
  let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) | 0;
  return s.length + ':' + h;
}
function markComponents(list) { compMarks.clear(); list.forEach(c => compMarks.set(c.id, compMark(c))); }
function stampComponents(list) {
  list.forEach(c => { const m = compMark(c); if (compMarks.get(c.id) !== m) { c.updated = Date.now(); compMarks.set(c.id, m); } });
}
markComponents(comps.list);

// Link import goes through a small proxy: the Cloudflare Worker (cloudflare-proxy/), or serve.py's /proxy locally.
const DEFAULT_PROXY = 'https://reskin-proxy.eyeisivan.workers.dev';   // the Cloudflare Worker in cloudflare-proxy/
// '' means serve.py's own (/proxy), when that's what Reskin is running from
const proxyBase = () => (store.get('reskin.proxy', '') || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '' : DEFAULT_PROXY)).replace(/\/+$/, '');
// Fetch text from a component site: direct if the site allows it, otherwise through the proxy
async function siteText(url) {
  const blocksDirect = /^https:\/\/(www\.)?(uiverse\.io|21st\.dev|mui\.com)\//.test(url);   // these sites refuse cross-site fetches
  if (!blocksDirect) { try { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (r.ok) return await r.text(); } catch {} }
  const P = proxyBase();
  if (!P && location.protocol === 'file:') throw new Error('To import by link, run “python serve.py” or set the link proxy address below');
  let r;
  try { r = await fetch((P ? P + '/?url=' : '/proxy?url=') + encodeURIComponent(url), { signal: AbortSignal.timeout(30000) }); }
  catch { throw new Error(P ? 'Couldn’t reach the link proxy — check its address below' : 'Couldn’t reach serve.py'); }
  const t = await r.text();
  if (!r.ok) throw new Error(!P && r.status === 404 && !/answered/.test(t) ? 'Link import needs a proxy: run “python serve.py”, or set the Cloudflare proxy address below' : t);
  return t;
}
const titleCase = s => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
// A pasted component's name, from what it is: its component name (React), else what it's called in its markup
// (the first element's class: "card", "pricing-table") and its first heading or button ("Card · Start your capstone")
function guessCompName(code, kind) {
  const fn = (/(?:export\s+default\s+function|function|const)\s+([A-Z]\w*)/.exec(code) || [])[1];
  if (kind === 'tsx' || fn) return fn ? titleCase(fn.replace(/([a-z])([A-Z])/g, '$1 $2')) : 'Pasted component';
  try {
    const body = new DOMParser().parseFromString(code, 'text/html').body;
    const GENERIC = /^(container|wrapper|wrap|root|app|main|inner|outer|content|box|holder|layout|flex|grid|row|col|d-flex|w-full|relative)$/i;
    let role = '';
    for (const el of body.querySelectorAll('*')) {
      const cls = [...el.classList].find(c => /^[a-z][a-z-]{2,24}$/i.test(c) && !GENERIC.test(c) && !/^(p|m|px|py|mx|my|text|bg|flex|grid|gap|w|h|rounded|shadow|border|font|items|justify)-/.test(c));
      if (cls) { role = titleCase(cls); break; }
    }
    const label = [...body.querySelectorAll('h1,h2,h3,h4,button,a,label')].map(e => e.textContent.trim().replace(/\s+/g, ' ')).find(t => t && t.length <= 32) || '';
    const name = role && label ? `${role} · ${label}` : role || label;
    return name ? name.slice(0, 48) : 'Pasted component';
  } catch { return 'Pasted component'; }
}
const uiverseDoc = (html, css) => `<!doctype html><html><head><meta charset="utf-8"><style>${css.replace(/<\/style/gi, '')}</style><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif}</style></head><body>${html}</body></html>`;

/* ---- install commands: "npx shadcn add …" brings the component's own code; "npm install …" uses the package ---- */
// → { adds: what a registry command adds (links, @registry/name or a name), pkgs: packages, rest: everything else }
function parseInstall(text) {
  const out = { adds: [], pkgs: [], rest: [] };
  const words = s => s.replace(/\s(?:-c|--cwd|-p|--path|--registry|--filter)[\s=]+\S+/g, ' ').split(/\s+/).map(w => w.replace(/^["'`]|["'`]$/g, '')).filter(w => w && !w.startsWith('-'));
  String(text || '').replace(/\\\r?\n/g, ' ').split(/\r?\n/).forEach(line => line.split(/\s*&&\s*/).some((part, i, all) => {
    const s = ' ' + part.trim().replace(/^[$>]\s+/, '').replace(/^`|`$/g, '');
    const add = /^ (?:npx|bunx|(?:pnpm|yarn) dlx|npm exec)(?: -\S+)* (\S+) add(\s.+)$/.exec(s), get = /^ (?:npm (?:install|i|add)|pnpm (?:add|install|i)|yarn add|bun (?:add|install|i))(\s.+)$/.exec(s);
    // only shadcn's own names can be looked up; any other tool needs the link to its component
    if (add) out.adds.push(...words(add[2]).filter(w => /^https?:\/\//.test(w) || (/^shadcn(-ui)?(@|$)/.test(add[1]) && /^(@[\w-]+\/)?[\w-]+$/.test(w))));
    // shortcut: a version in the command is ignored (the newest is used), until imports can be pinned one by one
    else if (get) out.pkgs.push(...words(get[1]).map(w => (/^((?:@[\w.-]+\/)?[\w.-]+)(?:@[^\s/]+)?$/.exec(w) || [])[1]).filter(Boolean));
    else { out.rest.push(all.length > 1 ? line : part); return true; }
    return false;
  }));
  return { ...out, rest: out.rest.join('\n').replace(/^(?:```\w*|\s)*$/, '') };
}
// Packages components use, but which show nothing on their own
const HELPER_PKGS = /^(react|react-dom|next|motion|framer-motion|gsap|@gsap\/react|clsx|tailwind-merge|class-variance-authority|lucide-react|tailwindcss.*|@types\/.*|typescript|three|@react-three\/.*|@radix-ui\/.*|radix-ui|react-hook-form|zod)$/;
let regList = null;   // shadcn's list of registries (1.2 MB): only fetched for an @registry/name
async function registryDirectory() {
  if (!regList) regList = JSON.parse(await siteText('https://raw.githubusercontent.com/shadcn-ui/ui/main/apps/v4/registry/directory.json')).filter(r => r && typeof r.name === 'string' && typeof r.url === 'string');
  return regList;
}
async function addToUrl(name) {
  if (/^https?:/.test(name)) return name;
  const [, ns, item] = /^(?:(@[\w-]+)\/)?([\w-]+)$/.exec(name);
  if (!ns || ns === '@shadcn') return `https://ui.shadcn.com/r/styles/new-york-v4/${item}.json`;
  const reg = (await registryDirectory()).find(r => r.name === ns);
  if (!reg || !/^https:\/\//.test(reg.url)) throw new Error(`“${ns}” isn’t in shadcn’s list of registries. Paste the link to the component instead.`);
  return reg.url.replace('{name}', item).replace('{style}', 'new-york-v4');
}
// A package's own component. Its code only ever runs in the component's sandboxed frame, so which of its exports to
// show is decided there: the default one, the one named like the package, else the first component.
async function fromPackage(pkg) {
  let d = null; try { d = JSON.parse(await siteText(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}/latest`)); } catch {}
  if (!d || !d.name) throw new Error(`Couldn’t find “${pkg}” on npm`);
  if (!{ ...d.peerDependencies, ...d.dependencies }.react) throw new Error(`“${pkg}” isn’t a React component. If a component uses it, paste that component’s code: Reskin loads its packages by itself.`);
  const short = pkg.split('/').pop().replace(/^react-|-react$/g, ''), name = titleCase(short).replace(/\W/g, '').replace(/^(?![A-Z])/, 'C');
  return { name: titleCase(short), source: 'npm', url: `https://www.npmjs.com/package/${pkg}`, kind: 'tsx', deps: [pkg], code: `import * as Lib from ${JSON.stringify(pkg)};

// From: npm install ${pkg}
const isComponent = (v) => typeof v === "function" || !!(v && v.$$typeof);
const names = Object.keys(Lib).filter((k) => /^[A-Z]/.test(k) && isComponent(Lib[k]));
const Main = isComponent(Lib.default) ? Lib.default : Lib[names.find((k) => k.toLowerCase() === ${JSON.stringify(name.toLowerCase())}) || names[0]];

export default function ${name}Demo() {
  return <Main />;
}
` };
}
// → the components the commands install; null when there are none, or when there's code too (its packages load by themselves)
async function importInstall(text) {
  const { adds, pkgs, rest } = parseInstall(text);
  if ((!adds.length && !pkgs.length) || /[<{]/.test(rest)) return null;
  const items = [];
  for (const a of [...new Set(adds)]) {
    const url = await addToUrl(a), got = await fromRegistry(url, new URL(url)) || (/\.json$/.test(url) ? null : await fromRegistry(url + '.json', new URL(url)));   // some only redirect there, which a browser can't follow
    items.push(...(got || (a === url ? await importByLink(url) : [])));
    if (!got && a !== url) throw new Error(`Couldn’t find “${a}”. Check its name, or paste its code.`);
  }
  if (adds.length) return items;   // packages next to it are the ones it needs
  const own = [...new Set(pkgs)].filter(p => !HELPER_PKGS.test(p));
  if (!own.length) throw new Error('Those packages are helpers that show nothing on their own. Paste the code of the component that uses them: Reskin loads its packages by itself.');
  for (const p of own) items.push(await fromPackage(p));
  return items;
}

async function importByLink(raw) {
  let url; try { url = new URL(raw.trim().replace(/^(?!https?:)/, 'https://')); } catch { throw new Error('That doesn’t look like a link'); }
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'uiverse.io') {
    const page = await siteText(url.href);
    const grab = k => { const m = new RegExp('"' + k + '":("(?:[^"\\\\]|\\\\.)*")').exec(page); return m ? JSON.parse(m[1]) : null; };
    const html = grab('html'), css = grab('css') || '';
    if (!html) throw new Error('Couldn’t find the element on that uiverse page. Open a single element (uiverse.io/<author>/<name>).');
    const parts = url.pathname.split('/').filter(Boolean);
    return [{ name: titleCase(parts[1] || 'uiverse element'), source: 'uiverse', url: url.href, kind: 'html', code: uiverseDoc(html, css) }];
  }
  if (host === 'mui.com') {
    const slug = (/\/react-([a-z0-9-]+)/.exec(url.pathname) || [])[1];
    if (!slug) throw new Error('Use a MUI component page, e.g. mui.com/material-ui/react-button/');
    const api = 'https://api.github.com/repos/mui/material-ui/contents/docs/data/material/components';
    const dirs = JSON.parse(await siteText(api + '?ref=master')).map(d => d.name);
    const want = [slug, slug + 's', slug.replace(/y$/, 'ies'), slug + 'es', slug.replace(/-/g, '')];
    const dir = want.find(w => dirs.includes(w)) || dirs.find(d => d.startsWith(slug)) || dirs.find(d => slug.startsWith(d.replace(/s$/, '')));
    if (!dir) throw new Error(`No MUI demos found for “${slug}”`);
    let demos = JSON.parse(await siteText(`${api}/${dir}/demos?ref=master`)).filter(d => d.type === 'dir').map(d => d.name);
    const hash = url.hash.replace('#', '').replace(/-?(button|buttons)$/, '');
    if (hash) demos.sort((a, b) => (b.includes(hash) ? 1 : 0) - (a.includes(hash) ? 1 : 0));
    demos = demos.filter(d => d !== 'base-demo').slice(0, 6);
    const out = [];
    for (const d of demos) {
      const files = JSON.parse(await siteText(`${api}/${dir}/demos/${d}?ref=master`));
      const f = files.find(x => /\.tsx$/.test(x.name) && !/^(index|client)\./.test(x.name)) || files.find(x => /\.(tsx|jsx|js)$/.test(x.name) && !/^(index|client)\./.test(x.name));
      if (!f) continue;
      out.push({ name: titleCase(f.name.replace(/\.\w+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2')), source: 'MUI', url: `https://mui.com/material-ui/react-${slug}/#${d}`, kind: 'tsx', code: await siteText(f.download_url) });
    }
    if (!out.length) throw new Error('Found the MUI page but none of its demos could be read');
    return out;
  }
  if (host === '21st.dev') {
    const seg = url.pathname.split('/').filter(Boolean);
    if (seg.length >= 2 && seg[0] !== 'r') { try { const got = await fromRegistry(`${url.origin}/r/${seg[0]}/${seg[1]}`, url); if (got) return got; } catch {} }
    const page = await siteText(url.href);
    const blocks = [...page.matchAll(/<pre class="shiki[^"]*"[^>]*><code>([\s\S]*?)<\/code><\/pre>/g)].map(m => {
      return new DOMParser().parseFromString(m[1], 'text/html').body.textContent;
    });
    if (!blocks.length) throw new Error('No code found on that 21st.dev page');
    const parts = url.pathname.split('/').filter(Boolean);
    return [{ name: titleCase(parts[parts.length - 1]), source: '21st.dev', url: url.href, kind: 'tsx', code: blocks.join('\n\n'),
      note: 'Only the usage example is public. For the real component, use “Copy code” on 21st.dev and paste it here.' }];
  }
  if (host === 'raw.githubusercontent.com' || host === 'gist.githubusercontent.com') {
    const code = await siteText(url.href), name = url.pathname.split('/').pop();
    return [{ name: titleCase(name.replace(/\.\w+$/, '')), source: 'GitHub', url: url.href, kind: detectKind(code, name), code }];
  }
  {
    const seg = url.pathname.split('/').filter(Boolean), last = (seg[seg.length - 1] || '').replace(/\.json$/, '');
    const tries = /\/r\/[^/]+(\.json)?$/.test(url.pathname) ? [url.href] : last ? [`${url.origin}/r/${last}.json`, `${url.origin}/r/${last}`] : [];
    for (const t of tries) { try { const got = await fromRegistry(t, url); if (got) return got; } catch {} }
  }
  throw new Error('Links from uiverse.io, mui.com, 21st.dev, shadcn-style registries or raw GitHub files are supported — for anything else, paste the code');
}
// A shadcn-style registry item (/r/<name>.json): its code, the packages it needs, and its theme variables
async function fromRegistry(jsonUrl, page) {
  let d; try { d = JSON.parse(await siteText(jsonUrl)); } catch { return null; }
  const files = (d && d.files || []).filter(f => f && typeof f.content === 'string');
  const main = files.find(f => /\.(tsx|jsx)$/.test(f.path || '') && /registry:(ui|component|block|example)/.test(f.type || '')) || files.find(f => /\.(tsx|jsx)$/.test(f.path || ''));
  if (!main) return null;
  const parts = files.filter(f => /\.(tsx?|jsx?|css)$/.test(f.path || '')).map(f => ({ name: f.path.split('/').pop(), code: f.content }));
  const vars = {};
  if (d.cssVars) { Object.assign(vars, d.cssVars.theme || {}, d.cssVars.light || {}); }
  const cv = {}; Object.entries(vars).forEach(([k, v]) => { cv[k.startsWith('--') ? k : '--' + k] = String(v); });
  return [{ name: d.title || titleCase(d.name || main.path.split('/').pop().replace(/\.\w+$/, '')), source: new URL(page.href).hostname.replace(/^www\./, ''), url: page.href, kind: 'tsx',
    code: joinFiles(parts) || main.content, deps: d.dependencies || [], registry: { json: jsonUrl, origin: new URL(jsonUrl).origin, cssVars: cv, description: d.description || '' } }];
}

/* ---- "Checking our libraries…": what an import needs to look right, worked out once and saved with it ---- */
const SHADCN_VARS = new Set([...SHADCN_CSS.matchAll(/(--[\w-]+):/g)].map(m => m[1]));
const siteThemes = new Map();   // origin -> its theme variables (one fetch per site)
async function themeOfSite(origin) {
  if (siteThemes.has(origin)) return siteThemes.get(origin);
  const p = (async () => {
    const html = await siteText(origin + '/'), theme = {};
    const hrefs = [...html.matchAll(/<link[^>]+rel=["']?stylesheet["']?[^>]*>/gi)].map(m => (/href=["']([^"']+)/.exec(m[0]) || [])[1]).filter(Boolean)
      .concat([...html.matchAll(/href=["']([^"']+\.css(?:\?[^"']*)?)["']/gi)].map(m => m[1]));
    for (const h of [...new Set(hrefs)].slice(0, 6)) { try { Object.entries(themeVarsFromCss(await siteText(new URL(h, origin + '/').href))).forEach(([k, v]) => { if (!(k in theme)) theme[k] = v; }); } catch {} }
    for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) Object.entries(themeVarsFromCss(m[1])).forEach(([k, v]) => { if (!(k in theme)) theme[k] = v; });
    return theme;
  })().catch(() => ({}));
  siteThemes.set(origin, p); return p;
}
async function checkLibraries(c, say) {
  if (c.kind !== 'tsx') return c;
  const code = splitBundle(c.code).js + '\n' + splitBundle(c.code).css, steps = [];
  const tw = wantsTw4(code) ? 4 : 3;
  if (tw === 4) steps.push('Tailwind 4');
  const deps = [...new Set([...(c.deps || []), ...[...code.matchAll(/from\s+['"]([^'"./@][^'"]*|@[^'"/]+\/[^'"]+)['"]/g)].map(m => m[1].split('/').slice(0, m[1].startsWith('@') ? 2 : 1).join('/'))])].filter(d => !/^(react|react-dom|next)$/.test(d));
  if (deps.length) steps.push(deps.slice(0, 3).join(', ') + (deps.length > 3 ? ` +${deps.length - 3}` : ''));
  say && say(steps);
  // colour / motion variables: the registry's own, then the site it comes from, then sensible values by name
  let vars = { ...(c.registry && c.registry.cssVars || {}) }, from = null;
  const missing = () => usedVars(code).filter(n => !(n in vars) && !SHADCN_VARS.has(n) && !new RegExp(`${n.replace(/[-]/g, '\\-')}\\s*:`).test(code));
  const origin = c.registry ? c.registry.origin : c.url ? (() => { try { return new URL(c.url).origin; } catch { return null; } })() : null;
  if (missing().length && origin) {
    say && say([...steps, 'theme from ' + new URL(origin).hostname]);
    const theme = await themeOfSite(origin), got = varsFor(code, theme);
    if (Object.keys(got).length) { vars = { ...got, ...vars }; from = new URL(origin).hostname; }
  }
  const guessed = missing(); guessed.forEach(n => { const v = fallbackVar(n); if (v) vars[n] = v; });
  c.libs = { tw, vars: Object.keys(vars).length ? vars : null, from, guessed: guessed.length || 0, deps };
  // one real render with those libraries: it also reads the component's colours for later (brand matching)
  try { const res = await runSandbox(id => tsxDoc(c.code, id, typeof mountFor === 'function' ? mountFor(c) : null, { libs: c.libs }), 25000); if (res && res.tokens) { const t = res.tokens; c.tokens = { accent: t.accent, btnBg: t.btn && t.btn.bg, bg: t.bg, text: t.text, btn: t.btn || null }; } c.libs.ok = true; }
  catch (e) { c.libs.ok = false; c.libs.why = String(e.message || e).slice(0, 160); }
  return c;
}
const libsLine = c => { const L = c.libs; if (!L) return ''; const b = []; if (L.tw === 4) b.push('Tailwind 4'); if (L.from) b.push(`${L.from} colours`); if (L.deps && L.deps.length) b.push(L.deps.slice(0, 2).join(', ')); return b.join(' · '); };
// components saved before library checking existed: check once in the background, then redraw what shows them
const libQueue = new Set();
function ensureLibs(c, after) {
  if (!c || c.kind !== 'tsx' || c.libs || libQueue.has(c.id)) return;
  libQueue.add(c.id);
  checkLibraries(c).then(() => { libQueue.delete(c.id); comps.save(); after && after(); }).catch(() => libQueue.delete(c.id));
}
// every import passes through here: show "Checking our libraries…", then save
async function readyComps(items) {
  const code = items.filter(c => c.kind === 'tsx');
  if (!code.length) return items;
  let t = $('libCheck'); if (!t) { t = document.createElement('div'); t.id = 'libCheck'; t.className = 'lib-check'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  const show = (name, steps) => { t.innerHTML = `<i class="lc-spin" aria-hidden="true"></i><span><b>Checking our libraries…</b>${name ? ` <small>${esc(name)}</small>` : ''}${steps && steps.length ? `<em>adding ${esc(steps.join(' · '))}</em>` : ''}</span>`; t.classList.add('show'); };
  try { for (const c of code) { show(c.name, []); await checkLibraries(c, steps => show(c.name, steps)); } }
  finally { t.classList.remove('show'); }
  return items;
}


async function addComps(items) {
  const coll = $('cColl') ? $('cColl').value : 'My kit';
  await readyComps(items);
  items.forEach(c => comps.list.unshift({ id: newId(), collection: coll, created: Date.now(), ...c }));
  comps.save();
  renderComps();
  const bad = items.filter(c => c.libs && c.libs.ok === false), extra = items.length === 1 && libsLine(items[0]);
  toast((items.length > 1 ? `Saved ${items.length} components to “${coll}”` : `Saved “${items[0].name}” to “${coll}”`) + (extra ? ` · ${extra}` : '') +
    (bad.length ? ` — ${bad.length > 1 ? bad.length + ' of them' : 'it'} didn’t render here yet: ${bad[0].libs.why}` : ''), bad.length || extra ? 6000 : 3000);
}
// extra: props for this one placement (Studio), on top of the component's own settings (Library)
const compDoc = (c, extra) => c.kind === 'tsx' ? tsxDoc(c.code, 'comp', typeof mountFor === 'function' ? mountFor(c, extra) : null, { libs: c.libs }) : reviveSaved(c.code);
// Page-saving extensions (SavePage WE) switch every script off when they save: type="text/plain".
// Scripts that were saved *inside* the file are turned back on; ones that lived on the original site can't load
// from here (the browser blocks them), and analytics are left off.
function reviveSaved(html) {
  if (!/data-savepage-type/.test(html)) return html;
  return html.replace(/<script\b([^>]*)>/gi, (m, attrs) => {
    if (!/data-savepage-type/.test(attrs) || /data-savepage-src/.test(attrs)) return m;
    const t = (/data-savepage-type="([^"]*)"/.exec(attrs) || [])[1] || '';
    if (/json/.test(t)) return m;
    return '<script' + attrs.replace(/\s*type="text\/plain"/, '').replace(/\s*data-savepage-type="[^"]*"/, '') + (t ? ` type="${t}"` : '') + '>';
  });
}
// a saved page whose app code didn't come with it: it looks right but nothing reacts
function frozenInfo(c) {
  if (c.kind === 'tsx' || c.icon) return null;
  if (c.frozenV === 2) return c.frozen || null;
  const html = String(c.code || ''); let from = (/<meta name="savepage-url" content="([^"]+)"/.exec(html) || [])[1] || (/saved from url=\(\d+\)(\S+)/.exec(html) || [])[1] || null, host = '';
  try { const u = new URL(from); if (/^https?:$/.test(u.protocol)) host = u.hostname; else from = null; } catch { from = null; }   // only a real web address; a relative or javascript: one is not a link
  let lost = 0, kept = 0;
  html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, body) => {
    if (/json|text\/plain(?![\s\S]*data-savepage-type)/.test(attrs) && !/data-savepage/.test(attrs)) return m;
    if (/data-savepage-src/.test(attrs) && /type="module"|data-savepage-type="module"/.test(attrs)) lost++;
    else if (/data-savepage-src/.test(attrs)) { if (!/gtag|analytics|insights|beacon|center-stage/.test(attrs)) lost++; }
    else if (body.trim().length > 200 || /\ssrc="(data:|blob:)/.test(attrs)) kept++;
    return m;
  });
  const appRoot = /<div[^>]+id="(root|__next|app|__nuxt)"/.test(html);
  c.frozen = lost && (!kept || appRoot) ? { from, why: 'Its app code stayed on ' + (host || 'the original site') + ' when it was saved.' } : null;
  c.frozenV = 2;
  return c.frozen;
}
// thumbnails: same page, centred so small pieces (a button, a card) fill the tile
// Runs in the thumbnail: finds what the component draws and centres it, bigger when it's small. A full page is left as it is.
// real: at its own size, only moved to the middle (left/top, not a transform: its own fixed parts stay where they should)
function __rkThumbFit(real) {
  function fit() {
    var W = innerWidth, H = innerHeight, b = document.body, box = null; if (!b || !W || !H) return;   // not laid out yet
    if (real) { b.style.position = 'relative'; b.style.left = b.style.top = '0px'; }
    else { b.style.transform = 'none'; b.style.setProperty('overflow', 'visible', 'important'); }
    b.querySelectorAll('*').forEach(function (el) {
      var r = el.getBoundingClientRect(), s = getComputedStyle(el);
      if (r.width < 2 || r.height < 2 || s.visibility === 'hidden' || s.opacity === '0' || /^(SCRIPT|STYLE)$/.test(el.tagName)) return;
      if (r.width >= W * .98 && r.height >= H * .98) return;   // a backdrop behind it
      var words = [].some.call(el.childNodes, function (n) { return n.nodeType === 3 && n.nodeValue.trim(); });
      if (!words && !/^(IMG|SVG|CANVAS|VIDEO|INPUT|TEXTAREA|SELECT|BUTTON)$/i.test(el.tagName) && s.backgroundImage === 'none' && /^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor) && s.boxShadow === 'none' && !parseFloat(s.borderTopWidth) && !parseFloat(s.borderBottomWidth)) return;
      box = box ? [Math.min(box[0], r.left), Math.min(box[1], r.top), Math.max(box[2], r.right), Math.max(box[3], r.bottom)] : [r.left, r.top, r.right, r.bottom];
    });
    if (!box) return;
    var w = box[2] - box[0], h = box[3] - box[1];
    if (real) { b.style.left = w < W * .95 ? Math.round((W - w) / 2 - box[0]) + 'px' : '0px'; b.style.top = h < H * .95 && !scrollY ? Math.round((H - h) / 2 - box[1]) + 'px' : '0px'; return; }
    var k = h > H * 1.6 ? 0 : w >= W * .95 && w <= W * 1.02 ? Math.min(1, H * .9 / h) : Math.max(.3, Math.min(3.5, W * .8 / w, H * .62 / h));
    if (!k) { b.style.transform = ''; return; }
    var o = b.getBoundingClientRect(), x = W / 2 - o.left - (box[0] - o.left + w / 2) * k, y = H / 2 - o.top - (box[1] - o.top + h / 2) * k;
    b.style.transformOrigin = '0 0'; b.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + k + ')';
  }
  addEventListener('load', fit); [300, 1200, 3000].forEach(function (t) { setTimeout(fit, t); });
}
const inMiddle = html => injectEnd(html, `<style>html{overflow-x:clip}</style><script>(${__rkThumbFit})(true);<\/script>`);
const compThumbDoc = c => {
  const center = c.kind === 'tsx' ? 'html,body{min-height:100%}body{margin:0}#root{min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box}' : '';
  const style = `<style>${center}${THUMB_CSS}</style>`;
  const html = compDoc(c), i = html.toLowerCase().indexOf('</head>');
  const out = i >= 0 ? html.slice(0, i) + style + html.slice(i) : style + html;
  return injectEnd(out, `<script>(${__rkThumbFit})();<\/script>`);
};

function renderComps() {
  const box = $('comps');
  const colls = comps.collections();
  const shown = comps.list.filter(c => comps.filter === 'All' || c.collection === comps.filter);
  box.innerHTML = `
    <div class="cadd" id="cAdd">
      <input id="cLink" placeholder="Paste a component’s link, a whole library’s link or an install command — uiverse.io/…, 21st.dev/…, npx shadcn add …">
      <select id="cColl" title="Save into collection">${colls.map(n => `<option ${n === (comps.filter !== 'All' ? comps.filter : 'My kit') ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="__new">+ New collection…</option></select>
      <button class="primary" id="cAddLink">${comps.busy ? '<span class="spin"></span>Fetching…' : 'Add'}</button>
      <button class="ghost" id="cPasteBtn">Paste code</button>
      <button class="ghost" id="cFileBtn">Upload</button>
      ${comps.pasting ? `<div class="cpaste"><textarea id="cCode" spellcheck="false" placeholder="Paste HTML (+ <style>) or a React component (TSX/JSX) — one file, or all its files at once, e.g. 21st.dev's “Copy all files” — or an install command: npx shadcn add …, npm install …"></textarea>
        <div class="row"><input id="cName" placeholder="Name (optional)"><button class="ghost" id="cMore" title="For a component split into several files: paste one, press this, paste the next">+ Another file</button><button class="primary" id="cSavePaste">Save component</button></div></div>` : ''}
    </div>
    <div class="csrc">Browse: <a href="https://uiverse.io" target="_blank" rel="noopener">uiverse.io</a> · <a href="https://mui.com/material-ui/all-components/" target="_blank" rel="noopener">MUI</a> · <a href="https://21st.dev/community/components" target="_blank" rel="noopener">21st.dev</a> — open a component there, copy its address, paste it above. You can also drop .html / .tsx files here.
      <span style="margin-left:auto">Link proxy <input id="cProxy" value="${esc(store.get('reskin.proxy', '') || DEFAULT_PROXY)}" placeholder="${location.protocol === 'file:' ? 'https://reskin-proxy….workers.dev' : 'serve.py (built in)'}" style="font:inherit;font-size:12px;border:1px solid var(--line);border-radius:7px;padding:3px 8px;width:260px"></span></div>
    <div class="ctools"><div class="chips" id="cChips">${['All', ...colls].map(n => `<button data-coll="${esc(n)}" class="${comps.filter === n ? 'on' : ''}">${esc(n)} <small>${n === 'All' ? comps.list.length : comps.list.filter(c => c.collection === n).length}</small></button>`).join('')}</div>
      ${comps.filter !== 'All' && shown.length ? `<button class="primary" id="cUseKit">Use “${esc(comps.filter)}” as the design →</button>` : ''}</div>
    <div class="cgrid">${shown.length ? '' : '<div class="empty">No components yet. Paste a link from uiverse, MUI or 21st.dev above.</div>'}</div>`;
  const grid = box.querySelector('.cgrid');
  shown.forEach(c => {
    const t = document.createElement('div'); t.className = 'ctile';
    t.innerHTML = `<div class="cthumb"><span class="src">${esc(c.source)}</span></div>
      <div class="cmeta"><b title="${esc(c.name)}">${esc(c.name)}</b>${c.note ? `<span class="note">${esc(c.note)}</span>` : ''}
        <div class="row"><select data-move>${colls.map(n => `<option ${n === c.collection ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="__new">+ New…</option></select>
        <button class="ghost" data-use>Use as design</button><button class="icon" data-del title="Remove from Library" aria-label="Remove ${esc(c.name)} from Library">${ic('x')}</button></div></div>`;
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('tabindex', '-1'); f.setAttribute('loading', 'lazy');
    f.srcdoc = compThumbDoc(c);
    const th = t.querySelector('.cthumb'); th.appendChild(f);
    const fit = () => { if (th.clientWidth) f.style.transform = `scale(${th.clientWidth / 600})`; };
    fit(); new ResizeObserver(fit).observe(th);
    t.querySelector('[data-use]').onclick = () => useCompAsDesign(c);
    t.querySelector('[data-del]').onclick = () => removeComp(c.id);
    t.querySelector('[data-move]').onchange = e => { let v = e.target.value; if (v === '__new') v = prompt('New collection name')?.trim(); if (v) { c.collection = v; comps.save(); } renderComps(); };
    grid.appendChild(t);
  });

  $('cColl').onchange = e => { if (e.target.value === '__new') { const n = prompt('New collection name')?.trim(); if (n) { comps.filter = n; comps.newColl = n; } renderComps(); if (n) { const o = document.createElement('option'); o.textContent = n; o.selected = true; $('cColl').prepend(o); } } };
  $('cAddLink').onclick = async () => {
    const v = $('cLink').value.trim(); if (!v || comps.busy) return;
    comps.busy = true; const coll = $('cColl').value; renderComps(); $('cColl').value = coll;
    try { const items = (await importInstall(v)) || await importByLink(v); comps.busy = false; renderComps(); $('cColl').value = coll; addComps(items); }
    catch (e) {
      comps.busy = false; renderComps(); $('cLink').value = v;
      // not one component: a whole library, then
      if (/\s/.test(v)) return toast(e.message, 5000);
      try { if (await addLibrary(v)) { $('cLink').value = ''; renderLibrary(); } } catch (e2) { toast(e2.message, 7000); }
    }
  };
  $('cLink').onkeydown = e => { if (e.key === 'Enter') $('cAddLink').click(); };
  $('cProxy').onchange = e => { const v = e.target.value.trim(); store.set('reskin.proxy', v === DEFAULT_PROXY ? '' : v); toast(v ? 'Link proxy saved' : 'Using the built-in proxy'); };
  $('cPasteBtn').onclick = () => { comps.pasting = !comps.pasting; renderComps(); if (comps.pasting) $('cCode').focus(); };
  if (comps.pasting) $('cMore').onclick = () => { nextFile($('cCode')); };
  if (comps.pasting) $('cSavePaste').onclick = async () => {
    const pasted = $('cCode').value.trim(), btn = $('cSavePaste'), called = $('cName').value.trim();
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const got = await importInstall(pasted);
      if (got) { comps.pasting = false; if (called && got.length === 1) got[0].name = called; return addComps(got); }
    } catch (e) { return toast(e.message, 7000); } finally { btn.disabled = false; }   // what you pasted stays
    const code = mergePastedFiles(parseInstall(pasted).rest.trim()); if (!code.trim()) return;   // one file, or all of them at once
    const kind = detectKind(code), name = $('cName').value.trim() || guessCompName(code, kind);
    comps.pasting = false;
    addComps([{ name, source: 'pasted', kind, code: kind === 'html' && !/<html|<body/i.test(code) ? uiverseDoc(code.replace(/<style[\s\S]*?<\/style>/gi, ''), [...code.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n')) : code }]);
  };
  $('cFileBtn').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.html,.htm,.tsx,.jsx,.ts,.js,.css'; i.onchange = () => addCompFiles([...i.files]); i.click(); };
  box.querySelectorAll('[data-coll]').forEach(b => b.onclick = () => { comps.filter = b.dataset.coll; renderComps(); });
  if ($('cUseKit')) $('cUseKit').onclick = () => useKitAsDesign(comps.filter);
  const add = $('cAdd');
  add.ondragover = e => { e.preventDefault(); add.classList.add('dragover'); };
  add.ondragleave = () => add.classList.remove('dragover');
  add.ondrop = async e => { e.preventDefault(); e.stopPropagation(); add.classList.remove('dragover'); const fs = await filesFromDrop(e.dataTransfer); if (fs.length) addCompFiles(fs); else { const t = e.dataTransfer.getData('text'); if (t) { $('cLink').value = t; $('cAddLink').click(); } } };
}
// a divider after what's pasted so far, ready for the next file
function nextFile(box) {
  const t = box.value.trimEnd(); if (!t) return box.focus();
  const first = /^\s*\/\/ --- file 1 ---/.test(t) ? t : '// --- file 1 ---\n' + t, n = (first.match(/^\/\/ --- file \d+ ---$/gm) || []).length + 1;
  box.value = `${first}\n\n// --- file ${n} ---\n`; box.focus(); box.selectionStart = box.selectionEnd = box.value.length; box.scrollTop = box.scrollHeight;
}
const readCode = files => Promise.all(files.filter(f => /\.(html?|tsx|jsx|ts|js|css|scss)$/i.test(f.name)).map(async f => ({ name: f.name, code: await f.text() })));
async function codeItems(files) {
  const { items, helpers } = groupCodeFiles(await readCode(files));
  if (helpers.length) toast(`${helpers.map(f => f.name).join(', ')} can’t be shown alone. Choose ${helpers.length > 1 ? 'them' : 'it'} together with the component’s other files, or open the component and use “Add files”.`, 7000);
  return { helpers, items: items.map(x => ({ name: titleCase(x.name), source: 'file', kind: x.kind, code: x.code })) };
}
async function addCompFiles(files) {
  const { items, helpers } = await codeItems(files);
  if (items.length) addComps(items); else if (!helpers.length) toast('Drop .html, .tsx, .jsx, .ts, .js or .css files');
}

// One component -> the target design (animated remix + matched styles)
async function useCompAsDesign(c) {
  setTarget({ name: c.name, text: c.code, kind: c.kind, assets: new Map(), tokens: null });
  await switchToTarget();
}
// A whole collection -> sample each component, merge into one design (button from one, card from another…)
async function useKitAsDesign(coll) {
  const items = comps.list.filter(c => c.collection === coll);
  busy(`Sampling ${items.length} components…`);
  toast(`Sampling ${items.length} components from “${coll}”…`, 4000);
  const toks = [];
  for (const c of items) {
    try { const res = await runSandbox(id => c.kind === 'tsx' ? tsxDoc(c.code, id, null, { libs: c.libs }) : withProbe(c.code, id), 20000); toks.push(res.tokens); } catch {}
  }
  busy(null);
  if (!toks.length) { toast('None of the components in this collection could be read', 4000); return; }
  const T = { ...toks[0], palette: [] };
  toks.forEach(t => {
    if (!T.btn && t.btn) T.btn = t.btn;
    if (t.btn && t.btn.bg && Cx.chroma(t.btn.bg) > Cx.chroma((T.btn && T.btn.bg) || [0, 0, 0])) T.btn = t.btn;
    if (!T.card && t.card) T.card = t.card;
    if (!T.accent && t.accent) T.accent = t.accent;
    if ((t.headSize || 0) > (T.headSize || 0)) Object.assign(T, { headFont: t.headFont, headWeight: t.headWeight, headSize: t.headSize, headLs: t.headLs, headCaps: t.headCaps });
    if (!T.side && t.side) T.side = t.side;
    (t.palette || []).forEach(c => { if (T.palette.length < 6 && T.palette.every(p => Cx.dist(p, c) > 60)) T.palette.push(c); });
    if (t.faces && !T.faces.includes(t.faces.slice(0, 60))) T.faces = (T.faces + '\n' + t.faces).slice(0, 1.5e6);
    T.fontLinks = [...new Set([...(T.fontLinks || []), ...(t.fontLinks || [])])];
  });
  T.name = `kit “${coll}”`;
  state.tgt = { name: T.name, text: '', kind: 'kit', assets: new Map(), tokens: T, viewHtml: compDoc(items[0]), liveBase: null };
  renderTargetCard();
  await switchToTarget();
}
async function switchToTarget() {
  try {
    busy('Reading your site…');
    if (!await loadSource()) { setView('all'); return; }
    if (!state.tgt) return;
    if (!state.tgt.tokens) { busy('Sampling the design…'); await loadTarget(); }
    if (!state.tgt || !state.tgt.tokens) { if (state.tgt) toast(state.tgt.error || 'Couldn’t read that design', 5000); return; }
    busy('Reading your brand…'); await measureSource();
    state.mood = 'target'; renderChips();
    state.styles = batch(12, 'target', true); state.varOf = null;
    $('results').hidden = false;
    setView('studio');
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { toast(e.message, 5000); } finally { busy(null); }
}

/* ---- modal ---- */
// static styles never need scripts; animated remixes run the target's own scripts (still isolated from this app)
const sandboxFor = s => (s.live ? 'allow-scripts ' : '') + 'allow-popups allow-popups-to-escape-sandbox';
// phones overlay their scrollbars: at phone width, don't let a classic scrollbar eat the 390px frame (preview only, not downloads)
const PREVIEW_CSS = '<style data-rk-ui>@media (max-width:480px){html{scrollbar-width:none}html::-webkit-scrollbar{display:none}}</style>';
const injectPreviewCss = html => { const i = html.toLowerCase().indexOf('</head>'); return i >= 0 ? html.slice(0, i) + PREVIEW_CSS + html.slice(i) : PREVIEW_CSS + html; };
function setModalDoc(html, s) {
  const built = !!(state.current && state.current._built);
  $('mSave').hidden = built; $('mVar').hidden = built;
  // a fresh iframe each time — reusing one and swapping srcdoc could leave it blank
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', sandboxFor(s)); f.title = 'Full preview';
  $('mStage').replaceChildren(f);
  f.srcdoc = injectPreviewCss(html);
  for (const hook of MODAL_HOOKS) hook(html, s);
}
function openModal(s) {
  if (!state.model && !s.originalPage) return toast('Paste your site on the Explore tab first');   // the full preview is your own page
  state.current = s;
  $('mName').textContent = s.name;
  $('mInfo').textContent = `${s.label} · ${s.fontLabel}`;
  $('mSave').innerHTML = saveLabel(isSaved(s));
  $('modal').hidden = false;
  document.body.style.overflow = 'hidden';
  const show = () => setModalDoc(renderPage(viewModel(), s, { preview: true, base: state.base }), s);
  show();
  restoreDesign(s).then(ok => { if (ok && state.current === s && !$('modal').hidden) show(); });
}
function closeModal() { $('modal').hidden = true; document.body.style.overflow = ''; $('mStage').replaceChildren(); }
const fullHtml = () => state.current && state.current._built ? composeDoc({}) : renderPage(viewModel(), state.current, { base: state.base });
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// the Save button: an outline heart, filled once it's saved
const saveLabel = (on, long) => on ? `${ic('heart', 'ic-on')} Saved` : `${ic('heart')} ${long ? 'Save this style' : 'Save'}`;
function renderHearts() {
  const list = state.view === 'saved' ? state.saved : state.styles;
  [...document.querySelectorAll('.tile')].forEach((t, i) => list[i] && t.querySelector('.heart').classList.toggle('on', isSaved(list[i])));
}
$('mClose').onclick = closeModal;
$('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
$('mVar').onclick = () => { const s = state.current; closeModal(); showVariations(s); };
$('mSave').onclick = () => { toggleSave(state.current); $('mSave').innerHTML = saveLabel(isSaved(state.current)); renderHearts(); };
$('mCopy').onclick = async () => {
  try { await navigator.clipboard.writeText(fullHtml()); toast('HTML copied to clipboard'); }
  catch { const ta = document.createElement('textarea'); ta.value = fullHtml(); document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('HTML copied'); }
};
$('mDl').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([fullHtml()], { type: 'text/html' }));
  a.download = `${slug(state.model?.brand || 'site')}-${slug(state.current.name)}.html`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Downloaded');
};
$('device').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  document.querySelectorAll('#device button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  $('mStage').classList.toggle('mobile', b.dataset.d === 'mobile');
};

/* ---- inputs: upload, paste, drag & drop ---- */
async function useSourceFiles(files) {
  const { main, assets } = splitFiles(await pageFiles(files));
  if (!main) { toast('Drop an .html, .htm, .tsx or .jsx file'); return; }
  $('src').value = await main.text();
  state.srcName = main.name; state.srcAssets = assets; state.srcKey = null;
  const info = $('srcInfo');
  info.hidden = false;
  info.innerHTML = `Loaded <b>${esc(main.name)}</b>${assets.size ? ` with ${assets.size} linked files` : ''}.`;
  info.className = 'warn';
  info.style.cssText = 'color:var(--ink);background:#f3f7ee;border-color:#d6e6c6';
}
async function useTargetFiles(files) {
  files = await pageFiles(files);
  const { main, assets } = splitFiles(files);
  const t = state.tgt;
  // just the _files folder (or its pictures and CSS), after the page: they belong to the page that's already here
  if (!main && t && !t.link && !t.pasting && t.kind !== 'kit') return addTargetAssets(files);
  if (!main) { toast('Drop an .html, .htm, .tsx or .jsx file, or a .zip of a saved page'); return; }
  await useDesign(newDesign(await main.text(), main.name, assets));
}
async function addTargetAssets(files) {
  const t = state.tgt; if (!t) return;
  files = await pageFiles(files);
  files.forEach(f => t.assets.set(f.name.toLowerCase(), f));
  const was = (t.missing || []).length;
  Object.assign(t, { tokens: null, viewHtml: null, liveBase: null, missing: null, error: null });
  busy('Reading the page with its files…');
  try { await loadTarget(t); } finally { busy(null); }
  const left = (t.missing || []).length;
  toast(left ? `Added ${files.length} file${files.length > 1 ? 's' : ''}. ${left} of ${was} linked files are still missing.` : `Added ${files.length} file${files.length > 1 ? 's' : ''}: all its linked files load now.`, 4000);
  if (state.model && t.tokens && state.mood === 'target') { await measureSource(); state.styles = batch(12, 'target', true); state.varOf = null; setView('studio'); }
}
async function useDesign(t) {
  setTarget(t);
  if (t.link && !state.model) {   // read now, so you can see it and any problem with the link
    busy('Reading that page…');
    try { await loadTarget(t); } finally { busy(null); }
  }
  else if (state.model) { // already generated once: sample right away and switch to it
    busy('Sampling the design…');
    try { await loadTarget(); await measureSource(); if (!state.tgt) return; if (state.tgt.tokens) { state.mood = 'target'; renderChips(); state.styles = batch(12, 'target', true); state.varOf = null; setView('studio'); } else toast(state.tgt.error, 4000); }
    finally { busy(null); }
  }
}
function dropZone(el, handler) {
  let depth = 0;
  el.addEventListener('dragenter', e => { e.preventDefault(); depth++; el.classList.add('dragover'); });
  el.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; el.classList.remove('dragover'); } });
  el.addEventListener('dragover', e => e.preventDefault());
  el.addEventListener('drop', async e => {
    e.preventDefault(); e.stopPropagation(); depth = 0; el.classList.remove('dragover');
    const files = await filesFromDrop(e.dataTransfer);
    if (files.length) handler(files);
    else { const t = e.dataTransfer.getData('text'); if (t) handler([new File([t], 'dropped.html')]); }
  });
}
dropZone($('srcCard'), useSourceFiles);
dropZone($('tgtCard'), useTargetFiles);
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => e.preventDefault());

$('upload').onclick = () => $('file').click();
$('file').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) useSourceFiles(fs); };
$('tPick').onclick = () => $('tfile').click();
$('tfile').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) useTargetFiles(fs); };
$('tPaste').onclick = () => { setTarget({ name: 'pasted design', text: '', kind: 'html', assets: new Map(), tokens: null, pasting: true }); $('tSrc').focus(); };
$('tClear').onclick = () => { setTarget(null); if (state.mood === 'target') { state.mood = 'all'; renderChips(); } };
$('clear').onclick = () => { $('src').value = ''; state.srcName = ''; state.srcAssets = new Map(); state.srcKey = null; $('srcInfo').hidden = true; $('src').focus(); };
$('src').addEventListener('input', () => { state.srcKey = null; });
$('gen').onclick = generate;
$('more').onclick = appendMore;
$('chips').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  state.mood = b.dataset.mood; state.varOf = null; renderChips();
  state.styles = batch(12, state.mood, true); renderGrid();
};
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('modal').hidden && !$('modal').classList.contains('docked')) closeModal();   // a template docked in Studio stays open
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && (!VIEWS[state.view] || e.target.closest && e.target.closest('.intro'))) generate();
});

$('src').value = '';
renderTargetCard();
renderChips();
updateSavedCount();
