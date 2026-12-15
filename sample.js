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
  let swaps = new Map(), editing = false, waiting = 0, pics = [], lay = { order: [], hidden: [] };   // swaps: your own colours, original hex -> new hex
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
  function build(role) {
    const at = splitAt(html), v = role === 'main' ? looks.find(l => l.id === look) || {} : {};
    const main = role === 'main';
    const cfg = { words: main ? words : [], pics: main ? pics : [], layout: main && (lay.order.length || lay.hidden.length) ? lay : null, speed, recipe: main ? recipeNow() : null, font: v.font || null };
    const inject = `<script data-rk="agent">window.__rkSampleCfg=${safe(JSON.stringify(cfg))};\n${safe(agentSrc)}</script>`;
    const url = URL.createObjectURL(new Blob([html.slice(0, at), inject, html.slice(at)], { type: 'text/html' }));
    urls.push(url);
    return url;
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
      if (first) looks = S.variations(info);
      try { draw(); } catch (err) { say('Part of what the sample said couldn’t be shown.'); }
    }
    if (d.error) say('The sample couldn’t be read: ' + d.error);
    if (d.filled && f.role === 'main') filled(d.filled);
    if (d.edited && f.role === 'main') {   // typed straight onto the page
      const was = str(d.edited.was, 400), now = str(d.edited.now, 400);
      words = words.filter(w => w[0] !== was); if (now && now !== was) words.push([was, now]);
      const i = [...panel.querySelectorAll('[data-was]')].find(x => x.dataset.was === was); if (i && document.activeElement !== i) i.value = now === was ? '' : now;
    }
    if (d.link) say(`That link goes to ${d.link}. A sample stays on its one page.`);
  });

  const str = (v, n = 300) => String(v == null ? '' : v).slice(0, n), arr = v => (Array.isArray(v) ? v : []);
  function clean(i) {
    const m = i.motion && typeof i.motion === 'object' ? i.motion : {};
    return { title: str(i.title), url: str(i.url, 2000), missed: +i.missed || 0,
      fonts: i.fonts ? { display: str(i.fonts.display, 80), body: str(i.fonts.body, 80) } : null,
      pal: arr(i.pal).filter(p => p && arr(p.rgb).length === 3 && p.rgb.every(Number.isFinite)).slice(0, 8).map(p => ({ rgb: p.rgb.map(Number), w: +p.w || 0, role: str(p.role, 10) })),
      sections: arr(i.sections).slice(0, 40).map(x => ({ i: +x.i || 0, label: str(x.label, 60), h: +x.h || 0 })),
      words: arr(i.words).filter(w => w && typeof w.t === 'string').slice(0, 14).map(w => ({ t: str(w.t, 160), tag: str(w.tag, 10), size: +w.size || 0 })),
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
    const list = (info.words || []).slice(0, 6);
    q('.sm-words').innerHTML = list.length ? list.map((w, i) => `<label><span>${esc(w.tag)} · ${esc(w.t.length > 60 ? w.t.slice(0, 57) + '…' : w.t)}</span>
      <input data-was="${esc(w.t)}" value="${esc(mine.get(w.t) || '')}" placeholder="Your words" aria-label="Replace “${esc(w.t)}”" ${i === 0 ? 'id="firstWord"' : ''}></label>`).join('')
      : '<p class="sm-note">No headings found to swap.</p>';
    q('.sm-missed').hidden = !info.missed;
    q('.sm-missed').textContent = info.missed ? `${info.missed} file${info.missed === 1 ? ' was' : 's were'} never loaded while it was recorded, so the sample asks the internet for ${info.missed === 1 ? 'it' : 'them'}.` : '';
  }
  function drawSections() {
    const all = info.sections || [], order = lay.order.length ? lay.order.filter(i => all[i]) : all.map(x => x.i);
    for (const x of all) if (!order.includes(x.i)) order.push(x.i);
    q('.sm-secs').innerHTML = all.length ? order.map((i, k) => { const x = all[i]; return `<li><label><input type="checkbox" data-sec="${i}" ${lay.hidden.includes(i) ? '' : 'checked'}> <span>${esc(x.label)}</span></label>
      <button type="button" class="sm-icon" data-move="${i}" data-by="-1" aria-label="Move “${esc(x.label)}” up" ${k ? '' : 'disabled'}>↑</button><button type="button" class="sm-icon" data-move="${i}" data-by="1" aria-label="Move “${esc(x.label)}” down" ${k < order.length - 1 ? '' : 'disabled'}>↓</button></li>`; }).join('')
      : '<li class="sm-note">No separate sections found in this sample.</li>';
  }
  function setLayout() {
    frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'layout', layout: lay }));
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
    lay = { order: lay.order, hidden: [...new Set([...lay.hidden, ...arr(r.left).map(Number)])] };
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
      info = null; mount(); say(words.length ? 'Replayed with your words. They’re put in before the site’s scripts run, so its text effects animate them.' : 'Back to its own words.');
    }
    if (b.dataset.do === 'edit') {
      editing = !editing; b.setAttribute('aria-pressed', editing);
      frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'edit', on: editing }));
      say(editing ? 'Click any words on the sample and type. Enter finishes. Its links and buttons wait until you stop editing.' : 'Editing off: the sample works as normal again.');
    }
    if (b.dataset.move) {
      const all = (info.sections || []).map(x => x.i), order = lay.order.length ? lay.order.slice() : all;
      for (const i of all) if (!order.includes(i)) order.push(i);
      const i = +b.dataset.move, k = order.indexOf(i), to = k + +b.dataset.by;
      if (to < 0 || to >= order.length) return;
      order.splice(k, 1); order.splice(to, 0, i); lay = { order, hidden: lay.hidden }; setLayout();
      const again = panel.querySelector(`[data-move="${i}"][data-by="${b.dataset.by}"]`); (again && !again.disabled ? again : panel.querySelector(`[data-sec="${i}"]`)).focus();
    }
    if (b.dataset.do === 'fill') fillWith(q('#smSite').value.trim());
    if (b.dataset.do === 'colors-reset') { swaps = new Map(); apply(); draw(); say('Your colour picks are cleared.'); }
    if (b.dataset.do === 'reread') { frames.filter(f => f.role === 'main').forEach(f => send(f, { rkSampleDo: 'read' })); say('Read again.'); }
  });
  panel.addEventListener('change', e => {
    const c = e.target.closest('[data-sec]'); if (!c) return;
    const i = +c.dataset.sec; lay = { order: lay.order, hidden: c.checked ? lay.hidden.filter(x => x !== i) : [...lay.hidden, i] }; setLayout();
  });
  panel.addEventListener('submit', e => { e.preventDefault(); fillWith(q('#smSite').value.trim()); });
  // colours: live while you drag in the picker
  panel.addEventListener('input', e => {
    const c = e.target.closest('input[type=color]');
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
    name = file.name.replace(/\s*offline\.html?$/i, '').replace(/\.html?$/i, '');
    if (!/data-site-saver/.test(html.slice(0, 4e6))) say('This file wasn’t made by Site Saver, so it plays without its recorded files. Opening it anyway.');
    else say(`Playing ${name}. Its own scripts are running, so what you see moving is the real thing.`);
    info = null; looks = []; look = 'original'; words = []; speed = 1; swaps = new Map(); pics = []; lay = { order: [], hidden: [] };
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
