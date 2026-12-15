/* Reskin — Sample a site (sample.html). Demo only.
   A Site Saver file is a whole site, its own scripts included, replayed offline. It plays here in a sandboxed frame
   (scripts on, nothing else: it can't reach this page, your storage or your accounts). sample-agent.js rides inside
   it, reads what makes it move, and remixes it in place. Variations are that sample with another palette, type,
   speed or words. Nothing is uploaded: the file stays in this tab. */
(() => {
  const q = s => document.querySelector(s), S = RkSample;
  const stage = q('.sm-stage'), panel = q('.sm-panel'), say = t => { q('.sm-say').textContent = t; };
  let html = '', name = '', agentSrc = '', info = null, looks = [], look = 'original', speed = 1, words = [], width = 1440, compare = false;
  const frames = [];
  let savedLook = null;
  // a downloaded version carries Reskin's helper and your edits: take them out, so it opens like the sample with your edits on top
  function takeSaved() {
    const at = html.indexOf('<script data-rk="agent">'); if (at < 0) return null;
    const start = at + '<script data-rk="agent">window.__rkSampleCfg='.length, semi = html.indexOf(';\n', start), end = html.indexOf('</script>', semi);
    if (semi < 0 || end < 0) return null;
    let cfg = null; try { cfg = JSON.parse(html.slice(start, semi).replace(/<\\!--/g, '<!--')); } catch (e) { cfg = null; }
    html = html.slice(0, at) + html.slice(end + 9);
    return cfg && typeof cfg === 'object' ? cfg : null;
  }
  let swaps = new Map(), editing = false, waiting = 0, pics = [], lay = { order: [], hidden: [], copies: [] }, spots = [], picking = null;   // spots: edits kept by where they are ({ at, text } or { at, pic })   // swaps: your own colours, original hex -> new hex
  const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  // the chosen look, with your own colour picks on top
  function recipeNow() {
    const v = looks.find(l => l.id === look) || {};
    if (!swaps.size) return v.recipe || null;
    return Object.assign({}, v.recipe, { swap: [...swaps].map(([a, b]) => [rgbOf(a), rgbOf(b)]) });
  }   // [{ el, role: 'main' | 'original', ready }]

  /* ---------- putting the helper into the sample ---------- */
  // right after Site Saver's shim, so it runs before the site's own scripts; any other page: first thing in <head>
  function splitAt(text) {
    const shim = text.search(/<script[^>]*data-site-saver=["']?shim/i);
    if (shim >= 0) { const end = text.indexOf('</script>', shim); if (end > 0) return end + 9; }
    const head = /<head\b[^>]*>/i.exec(text); if (head) return head.index + head[0].length;
    const h = /<html\b[^>]*>/i.exec(text); return h ? h.index + h[0].length : 0;
  }
  const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  let urls = [];
  function doc(role, exported) {
    const at = splitAt(html), v = role === 'main' ? looks.find(l => l.id === look) || {} : {};
    const main = role === 'main';
    const cfg = { words: main ? words : [], drawn: main ? drawnWords : [], pics: main ? pics : [], spots: main ? spots : [], layout: main && (lay.order.length || lay.hidden.length || lay.copies.length) ? lay : null, speed, recipe: main ? recipeNow() : null, font: v.font || null, exported: !!exported };
    const inject = `<script data-rk="agent">window.__rkSampleCfg=${safe(JSON.stringify(cfg))};\n${safe(agentSrc)}</script>`;
    return new Blob([html.slice(0, at), inject, html.slice(at)], { type: 'text/html' });
  }
  function build(role) {
    const url = URL.createObjectURL(doc(role));
    urls.push(url);
    return url;
  }
  // your version as one file: the same recording, with your words, pictures, sections, colours, type and speed put in as it plays
  function download() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(doc('main', true)); a.download = `${name || 'sample'} (my version).html`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say('Downloaded your version. Open it in Chrome: it plays from the file, with its own motion and your changes.');
  }
  function frame(role) {
    const el = document.createElement('iframe');
    el.setAttribute('sandbox', 'allow-scripts');   // its own opaque origin: it can't touch Reskin
    el.title = role === 'main' ? 'Your sample, remixed' : 'The sample as it was';
    const box = document.createElement('figure'); box.className = 'sm-frame'; box.dataset.role = role;
    const cap = document.createElement('figcaption'); cap.textContent = role === 'main' ? '' : 'Original';
    box.append(el, cap);
    return { el, box, cap, role, ready: false };
  }
  function mount() {
    stage.replaceChildren();
    frames.length = 0;
    urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
    for (const role of compare ? ['original', 'main'] : ['main']) {
      const f = frame(role); frames.push(f); stage.append(f.box);
      // the original shows the sample as sampled: no look, no new words
      f.el.src = build(role);
    }
    fit(); caption();
  }
  const send = (f, msg) => f.el.contentWindow && f.el.contentWindow.postMessage(Object.assign({ rkSampleDo: true }, msg), '*');
  function apply() {
    const v = looks.find(l => l.id === look) || {};
    for (const f of frames) {
      if (f.role === 'main') send(f, { rkSampleDo: 'look', recipe: recipeNow(), font: v.font || null });   // the original keeps its own
      send(f, { rkSampleDo: 'speed', speed });
    }
    caption();
  }
  function caption() {
    const v = looks.find(l => l.id === look);
    for (const f of frames) if (f.role === 'main') f.cap.textContent = v ? `${v.name}${swaps.size ? ' + your colours' : ''}${v.font ? ' · ' + v.font.display : ''}${speed !== 1 ? ' · ' + speedName() : ''}` : '';
  }

  /* the frames are drawn at full desktop (or phone) width, then scaled to fit */
  function fit() {
    const n = frames.length, gap = 16, availW = (stage.clientWidth - gap * (n - 1)) / n, availH = stage.clientHeight - 28;
    const h = width < 600 ? 844 : 900, s = Math.min(1, availW / width, availH / h);
    for (const f of frames) {
      f.el.style.cssText = `width:${width}px;height:${h}px;transform:scale(${s})`;
      f.box.style.width = width * s + 'px'; f.box.style.height = h * s + 28 + 'px';
    }
  }
  new ResizeObserver(fit).observe(stage);

  /* ---------- what the helper says ---------- */
  addEventListener('message', e => {
    const f = frames.find(x => x.el.contentWindow === e.source), d = e.data;
    if (!f || !d || !d.rkSample) return;
    if (d.hello) { f.ready = true; if (editing && f.role === 'main') send(f, { rkSampleDo: 'edit', on: true }); }
    if (d.info && f.role === 'main') {   // it's the sample talking: nothing it says is trusted to be well formed
      const first = !info; info = clean(d.info);
      if (first) { looks = S.variations(info); if (savedLook) looks.splice(1, 0, savedLook); }
      try { draw(); } catch (err) { say('Part of what the sample said couldn’t be shown.'); }
    }
    if (d.error) say('The sample couldn’t be read: ' + d.error);
    if (d.filled && f.role === 'main') filled(d.filled);
    if (d.edited && f.role === 'main' && d.edited.at) {   // words shown more than once: kept by where they are
      const a = place(d.edited.at), now = str(d.edited.now, 400); if (!a) return;
      spots = spots.filter(s => !(s.text != null && same(s.at, a))); if (now) spots.push({ at: a, text: now });
    } else if (d.edited && f.role === 'main') {   // typed straight onto the page
      const was = str(d.edited.was, 400), now = str(d.edited.now, 400);
      words = words.filter(w => w[0] !== was); if (now && now !== was) words.push([was, now]);
      const i = [...panel.querySelectorAll('[data-was]')].find(x => x.dataset.was === was); if (i && document.activeElement !== i) i.value = now === was ? '' : now;
    }
    if (d.picked && f.role === 'main') showPicked(d.picked);
    if (d.link) say(`That link goes to ${d.link}. A sample stays on its one page.`);
  });

  const place = a => (a && typeof a.was === 'string' && a.was ? { copy: Number.isInteger(a.copy) ? a.copy : null, was: str(a.was, 4000), n: Math.max(0, +a.n || 0), pic: !!a.pic, el: !!a.el } : null);
  const same = (a, b) => !!a && !!b && a.copy === b.copy && a.pic === b.pic && !!a.el === !!b.el && a.was === b.was && a.n === b.n;
  // your picture, made small enough to keep the file light: at most 2000px across, at twice the size it shows
  async function shrink(file, w, h) {
    const bmp = await createImageBitmap(file), max = Math.min(2000, Math.max(400, Math.round(Math.max(w, h) * 2))), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL(/png|gif|webp|svg/.test(file.type) ? 'image/webp' : 'image/jpeg', 0.86);
  }
  q('#smPic').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = '';
    const p = picking; picking = null; if (!file || !p) return;
    let url; try { url = await shrink(file, p.w, p.h); } catch (err) { return say('That picture couldn’t be read. Try a JPG, PNG or WebP.'); }
    if (p.at) { spots = spots.filter(s => !(s.pic && same(s.at, p.at))); spots.push({ at: p.at, pic: url }); }
    else { pics = pics.filter(x => x[0] !== p.key); pics.push([p.key, url]); }
    frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'pic', from: p.at ? '' : p.key, at: p.at, to: url }));
    drawPics(); say('Your picture is in. Click another, or keep going.');
  });
  function drawPics() {
    const n = pics.filter(p => /^data:/.test(p[1])).length + spots.filter(s => s.pic).length, filledN = pics.length - pics.filter(p => /^data:/.test(p[1])).length;
    const k = n + filledN;
    q('.sm-pics').textContent = k ? `${k} picture${k === 1 ? '' : 's'} of yours ${k === 1 ? 'is' : 'are'} in the sample${filledN ? ` (${filledN} from your site)` : ''}. Click another to swap it too.` : 'In “Edit on the page”, click a picture on the sample to swap it.';
    q('[data-do=pics-reset]').hidden = !(n || filledN);
  }
  /* ---------- the thing you clicked on the sample: its words, colours, size, corners ---------- */
  let sel = null;   // { at, css, pic, words }
  const selBox = q('.sm-sel'), HEXRE = /^#[0-9a-f]{6}$/i;
  function showPicked(p) {
    const a = place(p.at); if (!a) return;
    const css = p.css && typeof p.css === 'object' ? p.css : {}, clean = {};
    for (const k of ['color', 'fill', 'line']) if (HEXRE.test(css[k] || '')) clean[k] = css[k];
    if (+css.size >= 0.2 && +css.size <= 4) clean.size = +css.size;
    if (['as-is', 'square', 'round', 'pill', 'circle'].includes(css.radius)) clean.radius = css.radius;
    if (css.hide) clean.hide = true;
    sel = { at: a, css: clean, words: str(p.words, 600), pic: p.pic ? { key: str(p.pic.key, 4000), at: place(p.pic.at), w: +p.pic.w || 0, h: +p.pic.h || 0 } : null };
    picking = sel.pic;
    selBox.hidden = false;
    const kind = sel.pic ? 'Picture' : sel.words ? 'Words' : p.svg ? 'Shape (SVG)' : 'Shape';
    q('.sm-sel-name').textContent = `${kind} · ${+p.w || 0}×${+p.h || 0}${sel.words ? ' · “' + (sel.words.length > 50 ? sel.words.slice(0, 47) + '…' : sel.words) + '”' : ''}`;
    q('.sm-sel-words').hidden = !sel.words; q('.sm-sel textarea').value = str(p.now, 600);
    const now = { color: str(p.color, 7), fill: str(p.fill, 7), line: str(p.line, 7) };
    for (const i of selBox.querySelectorAll('input[type=color]')) { const v = clean[i.dataset.css] || now[i.dataset.css]; i.value = HEXRE.test(v) ? v : '#000000'; i.dataset.none = HEXRE.test(v) ? '' : '1'; }
    const r = selBox.querySelector('input[type=range]'); r.value = clean.size || 1; r.nextElementSibling.textContent = Math.round(r.value * 100) + '%';
    for (const b of selBox.querySelectorAll('[data-radius]')) b.setAttribute('aria-checked', b.dataset.radius === (clean.radius || 'as-is'));
    selBox.querySelector('[data-css=hide]').checked = !!clean.hide;
    q('[data-do=pic-replace]').hidden = !sel.pic;
    say(sel.pic ? 'Picture selected: replace it, or change its size and corners.' : sel.words ? 'Type on the page or in the panel; change its colour and size in the panel.' : 'Shape selected: change its colour, size and corners in the panel.');
  }
  function styleSel(k, v) {
    if (!sel) return;
    if (v == null || v === false || v === '') delete sel.css[k]; else sel.css[k] = v;
    const css = { ...sel.css }, mineOnly = Object.keys(css).length;
    spots = spots.filter(s => !(s.css && same(s.at, sel.at)));
    if (mineOnly) spots.push({ at: sel.at, css });
    frames.filter(f => f.role === 'main').forEach(f => send(f, mineOnly ? { rkSampleDo: 'spot', spot: { at: sel.at, css } } : { rkSampleDo: 'unspot', at: sel.at }));
  }
  selBox.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('input[type=color]')) { t.dataset.none = ''; styleSel(t.dataset.css, t.value); }
    if (t.matches('input[type=range]')) { t.nextElementSibling.textContent = Math.round(t.value * 100) + '%'; clearTimeout(t.__t); t.__t = setTimeout(() => styleSel('size', +t.value === 1 ? null : +t.value), 40); }
    if (t.matches('textarea') && sel) {
      clearTimeout(t.__t); t.__t = setTimeout(() => {
        const now = t.value.trim(); spots = spots.filter(s => !(s.text != null && same(s.at, sel.at))); if (now && now !== sel.words) spots.push({ at: sel.at, text: now });
        frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'spot', spot: { at: sel.at, text: now || sel.words } }));
      }, 200);
    }
  });
  selBox.addEventListener('change', e => { if (e.target.matches('[data-css=hide]')) styleSel('hide', e.target.checked); });
  selBox.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !sel) return;
    if (b.dataset.radius) { for (const x of selBox.querySelectorAll('[data-radius]')) x.setAttribute('aria-checked', x === b); styleSel('radius', b.dataset.radius === 'as-is' ? null : b.dataset.radius); }
    if (b.dataset.do === 'pic-replace') { picking = sel.pic; q('#smPic').click(); }
    if (b.dataset.do === 'sel-reset') { sel.css = {}; styleSel('size', null); showPicked({ at: sel.at, words: sel.words, now: q('.sm-sel textarea').value, pic: sel.pic, css: {}, w: 0, h: 0 }); say('Its own style is back.'); }
  });
  /* words drawn by code */
  let drawnWords = [];
  function drawDrawn() {
    const list = (info && info.drawn) || [], mine = new Map(drawnWords);
    q('.sm-drawn-note').hidden = !!list.length;
    q('.sm-drawn').innerHTML = list.map(w => `<label><span>${esc(w.length > 60 ? w.slice(0, 57) + '…' : w)}</span><input data-drawn="${esc(w)}" value="${esc(mine.get(w) || '')}" placeholder="Your words" aria-label="Replace “${esc(w)}”"></label>`).join('');
  }
  q('.sm-drawn').addEventListener('input', e => {
    const i = e.target.closest('[data-drawn]'); if (!i) return;
    const was = i.dataset.drawn, now = i.value.trim();
    drawnWords = drawnWords.filter(x => x[0] !== was); if (now) drawnWords.push([was, now]);
    frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'drawn', was, now }));
  });
  const str = (v, n = 300) => String(v == null ? '' : v).slice(0, n), arr = v => (Array.isArray(v) ? v : []);
  function clean(i) {
    const m = i.motion && typeof i.motion === 'object' ? i.motion : {};
    return { title: str(i.title), url: str(i.url, 2000), missed: +i.missed || 0,
      fonts: i.fonts ? { display: str(i.fonts.display, 80), body: str(i.fonts.body, 80) } : null,
      pal: arr(i.pal).filter(p => p && arr(p.rgb).length === 3 && p.rgb.every(Number.isFinite)).slice(0, 8).map(p => ({ rgb: p.rgb.map(Number), w: +p.w || 0, role: str(p.role, 10) })),
      sections: arr(i.sections).filter(x => x && typeof x.key === 'string').slice(0, 80).map((x, n) => ({ i: n, key: str(x.key, 200), label: str(x.label, 70), h: +x.h || 0, copyOf: typeof x.copyOf === 'string' ? str(x.copyOf, 200) : null })),
      words: arr(i.words).filter(w => w && typeof w.t === 'string').slice(0, 14).map(w => ({ t: str(w.t, 160), tag: str(w.tag, 10), size: +w.size || 0 })),
      drawn: arr(i.drawn).filter(w => typeof w === 'string' && w.trim()).slice(0, 40).map(w => str(w, 200)),
      motion: { libs: m.libs && typeof m.libs === 'object' ? m.libs : {}, css: Object.assign({ animations: [], transitions: 0, hoverMoves: 0, scrollTimeline: 0 }, m.css), webgl: arr(m.webgl), observers: +m.observers || 0, gsap: m.gsap, scrollTriggers: m.scrollTriggers, smooth: str(m.smooth, 30) } };
  }
  const host = u => { try { return new URL(u).hostname; } catch (e) { return ''; } };

  /* ---------- the panel ---------- */
  const SPEEDS = [[0.5, 'Calm'], [1, 'As built'], [1.6, 'Lively'], [2.4, 'Rush']];
  const speedName = () => (SPEEDS.find(x => x[0] === speed) || [0, speed + '×'])[1];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function swatches(v) {
    return (info.pal || []).slice(0, 6).map(p => `<i style="background:${S.hex(v.recipe ? S.mapColor(p.rgb, v.recipe) : p.rgb)}"></i>`).join('');
  }
  function draw() {
    if (!info) return;
    q('.sm-title').textContent = info.title || name;
    q('.sm-url').textContent = host(info.url) || name;
    fontsFor(looks);
    q('.sm-looks').innerHTML = looks.map(v => `<button type="button" role="radio" class="sm-look" data-look="${v.id}" aria-checked="${v.id === look}">
      <span class="sm-sw" aria-hidden="true">${swatches(v)}</span>
      <b style="${v.font ? `font-family:'${esc(v.font.display)}'` : ''}">${esc(v.name)}</b>
      <small>${esc(v.note)}${v.font ? ' · ' + esc(v.font.display) + (v.font.body !== v.font.display ? ' + ' + esc(v.font.body) : '') : ''}</small></button>`).join('');
    q('.sm-speed').innerHTML = SPEEDS.map(([v, n]) => `<button type="button" role="radio" data-speed="${v}" aria-checked="${v === speed}">${n}</button>`).join('');
    drawSections();
    const r = recipeNow();
    q('.sm-colors').innerHTML = (info.pal || []).slice(0, 8).map(p => {
      const from = S.hex(p.rgb), now = S.hex(r ? S.mapColor(p.rgb, r) : p.rgb);
      return `<label title="${esc(p.role)}"><input type="color" data-from="${from}" value="${now}" aria-label="Change the ${esc({ bg: 'background', text: 'text', line: 'line' }[p.role] || '')} colour ${from}"><span>${now}</span></label>`;
    }).join('');
    const m = S.describe(info.motion);
    q('.sm-moves').innerHTML = m.map(x => `<dt>${esc(x.k)}</dt><dd>${esc(x.v)}</dd>`).join('');
    q('.sm-fonts').textContent = info.fonts ? `Type: ${info.fonts.display}${info.fonts.body && info.fonts.body !== info.fonts.display ? ' and ' + info.fonts.body : ''}` : '';
    // what's typed but not put in yet survives a redraw
    const mine = new Map(words); for (const i of panel.querySelectorAll('[data-was]')) if (i.value.trim()) mine.set(i.dataset.was, i.value); else if (!words.some(w => w[0] === i.dataset.was)) mine.delete(i.dataset.was);
    const list = (info.words || []).slice(0, 10);
    q('.sm-words').innerHTML = list.length ? list.map((w, i) => `<label><span>${esc(w.tag)} · ${esc(w.t.length > 60 ? w.t.slice(0, 57) + '…' : w.t)}</span>
      <input data-was="${esc(w.t)}" value="${esc(mine.get(w.t) || '')}" placeholder="Your words" aria-label="Replace “${esc(w.t)}”" ${i === 0 ? 'id="firstWord"' : ''}></label>`).join('')
      : '<p class="sm-note">No headings found to swap.</p>';
    drawDrawn();
    q('.sm-missed').hidden = !info.missed;
    q('.sm-missed').textContent = info.missed ? `${info.missed} file${info.missed === 1 ? ' was' : 's were'} never loaded while it was recorded, so the sample asks the internet for ${info.missed === 1 ? 'it' : 'them'}.` : '';
  }
  // sections are known by keys (what each is and says); the list comes in page order, your order and copies included
  const secs = () => (info && info.sections) || [];
  const fullOrder = () => secs().map(x => x.key);
  function drawSections() {
    const all = secs();
    q('.sm-secs').innerHTML = all.length ? all.map((x, k) => `<li class="${x.copyOf == null ? '' : 'sm-copy'}"><label><input type="checkbox" data-sec="${x.i}" ${lay.hidden.includes(x.key) ? '' : 'checked'}> <span>${esc(x.label)}</span></label>
      <button type="button" class="sm-icon" data-move="${x.i}" data-by="-1" aria-label="Move “${esc(x.label)}” up" ${k ? '' : 'disabled'}>↑</button><button type="button" class="sm-icon" data-move="${x.i}" data-by="1" aria-label="Move “${esc(x.label)}” down" ${k < all.length - 1 ? '' : 'disabled'}>↓</button>`
      + (x.copyOf == null ? `<button type="button" class="sm-icon" data-dup="${x.i}" aria-label="Add a copy of “${esc(x.label)}” below it" title="Add a copy below">⧉</button>`
        : `<button type="button" class="sm-icon" data-uncopy="${x.i}" aria-label="Remove “${esc(x.label)}”" title="Remove this copy">×</button>`) + '</li>').join('')
      : '<li class="sm-note">No separate sections found in this sample.</li>';
  }
  function setLayout() {
    frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'layout', layout: lay, spots }));
    drawSections();
  }

  /* ---------- your content, into the sample's own elements ---------- */
  const DEFAULT_PROXY = 'https://reskin-proxy.eyeisivan.workers.dev';   // the same link reader Reskin uses (cloudflare-proxy/)
  async function siteHtml(url) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (r.ok) return await r.text(); } catch (e) {}
    const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), r = await fetch((local ? '/proxy?url=' : DEFAULT_PROXY + '/?url=') + encodeURIComponent(url), { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(await r.text());
    return r.text();
  }
  const loadEngine = () => window.extract ? Promise.resolve() : new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'engine.js'; sc.onload = ok; sc.onerror = () => no(new Error('Reskin’s site reader didn’t load')); document.head.append(sc); });
  // Reskin's model of a site -> what goes where: the hero first, then each section in order
  function contentOf(m, base) {
    const abs = u => { try { return new URL(u, base).href; } catch (e) { return ''; } };
    const img = i => (i && i.src ? abs(i.src) : '');
    const out = [], h = m.hero || {};
    out.push({ title: h.title || m.title, texts: h.paras || [], heads: [], buttons: (h.buttons || []).map(b => b.text), imgs: [img(h.img), ...(m.images || []).slice(0, 2).map(img)].filter(Boolean) });
    for (const sec of m.sections || []) {
      const cards = sec.cards || [];
      out.push({ title: sec.title || (cards[0] && cards[0].title) || '', heads: cards.map(c => c.title).filter(Boolean),
        texts: [...(sec.intro || []), ...cards.map(c => (c.text || []).join(' ')), ...(sec.quotes || []).map(q => q.text || '')].filter(Boolean),
        buttons: [...(sec.buttons || []), ...cards.flatMap(c => c.buttons || [])].map(b => b.text).filter(Boolean),
        imgs: [...(sec.imgs || []).map(img), ...cards.map(c => img(c.img))].filter(Boolean) });
    }
    return out;
  }
  async function fillWith(url) {
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    say(`Reading ${url}…`);
    try {
      const [html] = await Promise.all([siteHtml(url), loadEngine()]);
      const model = window.extract(html, { base: url });
      const content = contentOf(model, url);
      if (!content.some(c => c.title || c.texts.length)) return say('That page had no words Reskin could read. Try another page of your site.');
      frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'fill', content }));
      say(`Read ${content.length - 1} section${content.length === 2 ? '' : 's'} and the hero. Putting them into the sample…`);
    } catch (e) { say('Couldn’t read that site: ' + String(e && e.message || e).slice(0, 140)); }
  }
  function filled(r) {
    const W = arr(r.words).filter(w => Array.isArray(w) && w[0] && w[1]).map(w => [str(w[0], 600), str(w[1], 600)]);
    const P = arr(r.pics).filter(p => Array.isArray(p) && p[0] && /^https?:/.test(p[1])).map(p => [str(p[0], 2000), str(p[1], 2000)]);
    const keys = new Set(W.map(w => w[0])); words = [...words.filter(w => !keys.has(w[0])), ...W];
    const pk = new Set(P.map(p => p[0])); pics = [...pics.filter(p => !pk.has(p[0])), ...P];
    // sample sections with nothing of yours in them would still speak for the sample: hidden, and you can show them again
    lay = { ...lay, hidden: [...new Set([...lay.hidden, ...arr(r.left).filter(k => typeof k === 'string').map(k => str(k, 200))])] };
    info = null; mount();
    const unused = +r.unused || 0;
    say(`Your words and pictures are in: ${W.length} bits of text and ${P.length} picture${P.length === 1 ? '' : 's'}. It was replayed so the sample’s own effects animate them.` +
      (r.left && r.left.length ? ` ${r.left.length} section${r.left.length === 1 ? ' had' : 's had'} nothing of yours, so ${r.left.length === 1 ? 'it’s' : 'they’re'} hidden (see Sections).` : '') +
      (unused ? ` ${unused} of your sections didn’t fit: the sample has fewer.` : ''));
  }

  const loadedFonts = new Set();
  function fontsFor(list) {
    const want = [...new Set(list.flatMap(v => (v.font ? [v.font.display] : [])))].filter(n => !loadedFonts.has(n));
    if (!want.length) return;
    want.forEach(n => loadedFonts.add(n));
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?' + want.map(n => `family=${n.replace(/ /g, '+')}:wght@600`).join('&') + '&display=swap';
    document.head.append(l);
  }

  panel.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.look) {
      const v = looks.find(l => l.id === b.dataset.look); if (!v) return;
      look = v.id; apply(); draw();
      say(`${v.name}: the same site, same code and motion, with ${v.recipe ? 'its colours' + (v.font ? ' and type' : '') + ' remixed' : 'nothing changed'}.`);
    }
    if (b.dataset.speed) { speed = +b.dataset.speed; apply(); draw(); say(`Motion: ${speedName()}. Every clock in the sample runs at ${speed}× (GSAP, CSS, WebGL, smooth scroll).`); }
    if (b.dataset.do === 'words') {
      info = null; mount(); say(words.length || drawnWords.length ? 'Replayed with your words. They’re put in before the site’s scripts run, so its text effects animate them.' : 'Back to its own words.');
    }
    if (b.dataset.do === 'edit') {
      editing = !editing; b.setAttribute('aria-pressed', editing);
      if (!editing) { selBox.hidden = true; sel = null; }
      frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'edit', on: editing }));
      say(editing ? 'Click any words on the sample and type (Enter finishes), or click a picture to put yours in. Its links and buttons wait until you stop editing.' : 'Editing off: the sample works as normal again.');
    }
    if (b.dataset.dup) {   // a copy of a section, right below it: you can then change its words and pictures on their own
      const x = secs()[+b.dataset.dup]; if (!x || x.copyOf != null) return;
      if (lay.copies.length >= 24) return say('That’s plenty of copies for one page.');
      const key = 'copy:' + lay.copies.length, order = fullOrder(); order.splice(order.indexOf(x.key) + 1, 0, key);
      lay = { ...lay, order, copies: [...lay.copies, x.key] };
      info.sections.splice(x.i + 1, 0, { key, label: 'Copy of ' + x.label, h: 0, copyOf: x.key }); info.sections.forEach((y, n) => { y.i = n; });
      setLayout(); say('Copied. Edit its words and pictures on the page: only the copy changes.');
      const again = panel.querySelector(`[data-uncopy="${x.i + 1}"]`); if (again) again.focus();
    }
    if (b.dataset.uncopy) {
      const x = secs()[+b.dataset.uncopy], m = x && /^copy:(\d+)$/.exec(x.key); if (!m) return;
      const k = +m[1], re = key => { const c = /^copy:(\d+)$/.exec(key); return c && +c[1] > k ? 'copy:' + (+c[1] - 1) : key; };
      lay = { order: fullOrder().filter(y => y !== x.key).map(re), hidden: lay.hidden.filter(y => y !== x.key).map(re), copies: lay.copies.filter((y, j) => j !== k) };
      spots = spots.filter(s => s.at.copy !== k).map(s => (s.at.copy != null && s.at.copy > k ? { ...s, at: { ...s.at, copy: s.at.copy - 1 } } : s));
      info.sections = info.sections.filter(y => y !== x).map((y, n) => ({ ...y, i: n, key: re(y.key) }));
      setLayout(); say('That copy is gone.');
    }
    if (b.dataset.do === 'download') download();
    if (b.dataset.do === 'pics-reset') { pics = []; spots = spots.filter(s => !s.pic); info = null; mount(); drawPics(); say('Its own pictures are back.'); }
    if (b.dataset.move) {
      const order = fullOrder(), i = +b.dataset.move, k = i, to = k + +b.dataset.by;
      if (to < 0 || to >= order.length) return;
      const [key] = order.splice(k, 1); order.splice(to, 0, key); lay = { ...lay, order };
      const [row] = info.sections.splice(k, 1); info.sections.splice(to, 0, row); info.sections.forEach((y, n) => { y.i = n; });
      setLayout(); const nowAt = to;
      const again = panel.querySelector(`[data-move="${nowAt}"][data-by="${b.dataset.by}"]`); (again && !again.disabled ? again : panel.querySelector(`[data-sec="${nowAt}"]`)).focus();
      return;
    }
    if (b.dataset.do === 'fill') fillWith(q('#smSite').value.trim());
    if (b.dataset.do === 'colors-reset') { swaps = new Map(); apply(); draw(); say('Your colour picks are cleared.'); }
    if (b.dataset.do === 'reread') { frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'read' })); say('Read again.'); }
  });
  panel.addEventListener('change', e => {
    const c = e.target.closest('[data-sec]'); if (!c) return;
    const x = secs()[+c.dataset.sec]; if (!x) return; lay = { ...lay, hidden: c.checked ? lay.hidden.filter(k => k !== x.key) : [...lay.hidden, x.key] }; setLayout();
  });
  panel.addEventListener('submit', e => { e.preventDefault(); fillWith(q('#smSite').value.trim()); });
  // colours: live while you drag in the picker
  panel.addEventListener('input', e => {
    const c = e.target.closest('.sm-colors input[type=color]');
    if (c) { swaps.set(c.dataset.from, c.value); c.nextElementSibling.textContent = c.value; clearTimeout(c.__t); c.__t = setTimeout(apply, 60); return; }
    const w = e.target.closest('[data-was]');
    if (w) {   // words: live too; "Replay with my words" puts them in before the site's scripts run
      words = words.filter(x => x[0] !== w.dataset.was); if (w.value.trim()) words.push([w.dataset.was, w.value.trim()]);
      clearTimeout(w.__t); w.__t = setTimeout(() => frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'text', was: w.dataset.was, now: w.value.trim() })), 200);
    }
  });
  panel.addEventListener('keydown', e => {   // arrow keys move within a radio group
    const b = e.target.closest('[role=radio]'); if (!b || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
    const all = [...b.parentElement.querySelectorAll('[role=radio]')], i = all.indexOf(b) + (/Up|Left/.test(e.key) ? -1 : 1);
    const to = all[(i + all.length) % all.length]; e.preventDefault(); to.click();
    const again = panel.querySelector(`[role=radio][data-look="${to.dataset.look}"],[role=radio][data-speed="${to.dataset.speed}"]`); if (again) again.focus();
  });
  q('.sm-compare').addEventListener('click', e => { compare = !compare; e.currentTarget.setAttribute('aria-pressed', compare); mount(); });
  q('.sm-size').addEventListener('click', e => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    width = +b.dataset.w; for (const x of e.currentTarget.querySelectorAll('[data-w]')) x.setAttribute('aria-checked', x === b); fit();
  });

  /* ---------- opening a file ---------- */
  let opening = 0;
  async function open(file) {
    if (!file) return;
    const me = ++opening;
    if (!/\.html?$/i.test(file.name) && !/html/.test(file.type)) return say('That isn’t an HTML file. Pick a file Site Saver made (it ends in “offline.html”).');
    say(`Opening ${file.name} (${(file.size / 1048576).toFixed(1)} MB)…`);
    let text;
    try {
      [text, agentSrc] = await Promise.all([file.text(), agentSrc || fetch('sample-agent.js').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })]);
    } catch (e) { if (me === opening) say('That file couldn’t be opened. Try again, or try another sample.'); return; }
    if (me !== opening) return;   // another file was chosen meanwhile
    html = text;
    const saved = takeSaved();   // a version you downloaded earlier: its edits come back as edits, ready to change
    name = file.name.replace(/\s*offline\.html?$/i, '').replace(/\.html?$/i, '');
    if (!/data-site-saver/.test(html.slice(0, 4e6))) say('This file wasn’t made by Site Saver, so it plays without its recorded files. Opening it anyway.');
    else say(`Playing ${name}. Its own scripts are running, so what you see moving is the real thing.`);
    info = null; looks = []; look = 'original'; words = []; speed = 1; swaps = new Map(); pics = []; spots = []; picking = null; lay = { order: [], hidden: [], copies: [] }; savedLook = null; drawnWords = []; sel = null; selBox.hidden = true;
    if (saved) {
      const A = v => (Array.isArray(v) ? v : []);
      words = A(saved.words).filter(w => Array.isArray(w) && typeof w[0] === 'string' && typeof w[1] === 'string').map(w => [str(w[0], 600), str(w[1], 600)]);
      pics = A(saved.pics).filter(x => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string' && /^(https?:|data:image\/)/.test(x[1])).map(x => [str(x[0], 4000), x[1]]);
      spots = A(saved.spots).map(x => ({ at: place(x && x.at), text: x && typeof x.text === 'string' ? str(x.text, 600) : undefined, pic: x && typeof x.pic === 'string' && /^(https?:|data:image\/)/.test(x.pic) ? x.pic : undefined, css: x && x.css && typeof x.css === 'object' ? x.css : undefined })).filter(x => x.at && (x.text != null || x.pic || x.css));
      drawnWords = A(saved.drawn).filter(w => Array.isArray(w) && typeof w[0] === 'string' && typeof w[1] === 'string').map(w => [str(w[0], 200), str(w[1], 200)]);
      const L = saved.layout || {}, K = v => A(v).filter(k => typeof k === 'string').map(k => str(k, 200));
      lay = { order: K(L.order), hidden: K(L.hidden), copies: K(L.copies) };
      speed = [0.5, 1, 1.6, 2.4].includes(+saved.speed) ? +saved.speed : 1;
      if (saved.recipe || saved.font) savedLook = { id: 'saved', name: 'Your version', note: 'As you saved it', recipe: saved.recipe && typeof saved.recipe === 'object' ? saved.recipe : null, font: saved.font && typeof saved.font.display === 'string' ? { display: str(saved.font.display, 60), body: str(saved.font.body || saved.font.display, 60) } : null };
      if (savedLook) look = 'saved';
      name = name.replace(/\s*\(my version\)$/i, '');
      say(`Opened your version of ${name}. Your words, pictures and sections are back: turn on “Edit on the page” to keep going.`);
    }
    drawPics();
    panel.hidden = false; q('.sm-looks').innerHTML = '<p class="sm-note">Reading the sample… its variations appear here.</p>';
    clearTimeout(waiting); waiting = setTimeout(() => { if (!info && me === opening) say('The sample hasn’t answered yet: it may still be on its loader. Scroll or click it, then press “Read it again”.'); }, 12000);
    document.body.classList.add('sm-open'); mount();
  }
  for (const i of document.querySelectorAll('input[type=file]')) i.addEventListener('change', e => { open(e.target.files[0]); e.target.value = ''; });
  addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('sm-drag'); } });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('sm-drag'); });
  addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('sm-drag'); open(e.dataTransfer.files[0]); });

  window.__rkSamplePage = { open, frames, get info() { return info; } };   // for tests
})();
