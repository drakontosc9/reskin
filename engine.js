/* Reskin engine: sample, content extraction, sandbox (probe / React runner / live remix), styles, renderer.
   Shared by the app (app.js) and the site builder (builder.js). */
/* =========================================================
   1. SAMPLE
   ========================================================= */
// A link a page may follow: web, mail, phone, "#here" or a relative path. Anything else (javascript:, data:, vbscript:…) comes back ''.
// Spaces, tabs and control characters are ignored when the scheme is read, because browsers ignore them too ("java\tscript:").
// It is also sent into pages and components as text, so it uses nothing outside itself.
function safeUrl(u) {
  var t = String(u == null ? '' : u).trim(), m = /^([a-z][a-z0-9+.-]*):/i.exec(t.replace(/[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, ''));
  return m && !/^(https?|mailto|tel)$/i.test(m[1]) ? '' : t;
}
const SAMPLE = `<!DOCTYPE html>
<html>
<head><title>Northbound Coffee</title><meta name="theme-color" content="#b4532a"></head>
<body>
  <header>
    <div class="logo">Northbound Coffee</div>
    <nav>
      <a href="#beans">Beans</a>
      <a href="#lineup">Lineup</a>
      <a href="#visit">Visit</a>
      <a href="#lineup" class="btn">Shop now</a>
    </nav>
  </header>

  <section class="hero">
    <p>Small-batch roasters since 2014</p>
    <h1>Coffee worth waking up for</h1>
    <p>We buy directly from farms we've visited, roast twice a week, and ship within 48 hours — so every cup tastes the way it should.</p>
    <a href="#lineup" class="btn">Shop the roasts</a>
    <a href="#visit">Find our café</a>
  </section>

  <section id="beans">
    <h2>Why people switch to us</h2>
    <p>Three things we never compromise on.</p>
    <div class="features">
      <div><h3>Direct trade</h3><p>We pay farmers 2–3× the fair-trade minimum and publish every price we pay.</p></div>
      <div><h3>Roasted to order</h3><p>Every bag is dated and roasted after you order it. Nothing sits on a shelf.</p></div>
      <div><h3>Flexible subscription</h3><p>Free shipping, and you can pause, skip or swap roasts any time.</p></div>
    </div>
  </section>

  <section id="lineup">
    <h2>This month's lineup</h2>
    <ul>
      <li><strong>Ethiopia Guji</strong> — blueberry, jasmine, honey</li>
      <li><strong>Colombia Huila</strong> — red apple, caramel, cocoa</li>
      <li><strong>Kenya Nyeri</strong> — blackcurrant, grapefruit, cane sugar</li>
      <li><strong>House Espresso</strong> — chocolate, hazelnut, cherry</li>
    </ul>
  </section>

  <section>
    <blockquote>The best coffee subscription I've tried. It's the one thing I look forward to every other Tuesday.<cite>Maya R., subscriber since 2019</cite></blockquote>
  </section>

  <section id="visit">
    <h2>Come say hi</h2>
    <p>Our café and roastery is open daily 7am–5pm at 210 Harbor Street. Pull up a chair and watch us roast.</p>
    <a href="https://maps.google.com/" class="btn">Get directions</a>
  </section>

  <footer>
    <p>© 2026 Northbound Coffee Co. · Roasted in Portland</p>
    <nav><a href="#">Instagram</a> <a href="#">Wholesale</a> <a href="#">Contact</a></nav>
  </footer>
</body>
</html>`;

/* =========================================================
   2. EXTRACT CONTENT  (HTML -> plain content model)
   ========================================================= */
const clean = s => (s || '').replace(/\s+/g, ' ').trim();
const INLINE = new Set(['SPAN','STRONG','EM','B','I','A','SMALL','BR','CODE','MARK','U','SUP','SUB','TIME','ABBR','LABEL']);
const isBtn = a => /btn|button|cta/i.test(typeof a.className === 'string' ? a.className : '') || a.tagName === 'BUTTON';

// width ÷ height of a logo, without loading it: its width/height attributes, a PNG's header, or an SVG's viewBox
function logoRatio(img) {
  const w = parseFloat(img.getAttribute('width')), h = parseFloat(img.getAttribute('height'));
  if (w > 0 && h > 0) return w / h;
  const src = img.getAttribute('src') || '';
  try {
    if (/^data:image\/png;base64,/i.test(src)) {
      const b = atob(src.slice(src.indexOf(',') + 1, src.indexOf(',') + 45));
      const u32 = o => ((b.charCodeAt(o) << 24) | (b.charCodeAt(o + 1) << 16) | (b.charCodeAt(o + 2) << 8) | b.charCodeAt(o + 3)) >>> 0;
      if (b.slice(12, 16) === 'IHDR') { const pw = u32(16), ph = u32(20); if (pw && ph) return pw / ph; }
    }
    if (/^data:image\/svg\+xml/i.test(src)) {
      const svg = /;base64,/i.test(src) ? atob(src.slice(src.indexOf(',') + 1)) : decodeURIComponent(src.slice(src.indexOf(',') + 1));
      const vb = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(svg);
      if (vb && +vb[2] > 0) return +vb[1] / +vb[2];
    }
  } catch (e) {}
  return /horizontal|wordmark|logotype|lockup/i.test(src + ' ' + (img.getAttribute('class') || '')) ? 3 : null;
}
// Words only a screen reader or the keyboard finds aren't part of what the page shows. Labels of things stay
// (a link, a button, a field, a heading can be named only that way).
function dropUnseen(doc) {
  doc.querySelectorAll('a[href*="#"]').forEach(a => { if (/^skip (to|past|navigation|nav|main|links?)\b/i.test(clean(a.textContent))) a.remove(); });
  doc.querySelectorAll('.sr-only,.visually-hidden,.visuallyhidden,.screen-reader-text,.screen-reader-only').forEach(e => {
    if (/(^|\s)(sm|md|lg|xl|2xl):not-sr-only(\s|$)/.test(e.getAttribute('class') || '')) return;   // shown on bigger screens
    if (!e.closest('a[href],button,label,form,h1,h2,h3,h4,h5,h6,input,select,textarea') && !e.querySelector('h1,h2,h3,h4,h5,h6,input,select,textarea')) e.remove();
  });
  // what an app says when you change pages: its title, read out
  const title = clean(doc.title);
  doc.querySelectorAll('next-route-announcer,[class*="route-announcer"],[id*="route-announcer"]').forEach(e => e.remove());
  doc.querySelectorAll('[aria-live]').forEach(e => { if (title && !e.children.length && clean(e.textContent) === title) e.remove(); });
}
// the page's own address, if the file says (or the site most of its menu links to): { host, path }
function ownAddress(doc) {
  const of = (sel, ...attrs) => { const e = doc.querySelector(sel); return e ? attrs.map(a => e.getAttribute(a)).find(Boolean) : ''; };
  const parse = v => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? { host: u.host.replace(/^www\./, ''), path: u.pathname, href: u.href } : null; } catch { return null; } };
  // browsers write this at the top of a page they save
  const note = [...doc.childNodes, ...(doc.documentElement ? doc.documentElement.childNodes : [])].filter(n => n.nodeType === 8).map(n => (/saved from url=\(\d+\)(\S+)/.exec(n.nodeValue) || [])[1]).find(Boolean);
  for (const v of [of('meta[name="savepage-url"]', 'content'), note || '', of('link[rel="canonical"]', 'data-savepage-href', 'href'), of('meta[property="og:url"]', 'content'), of('base[href]', 'href')]) { const u = v && parse(v); if (u) return u; }
  const n = {}; doc.querySelectorAll('header a[href],nav a[href]').forEach(a => { const u = parse(a.getAttribute('href')); if (u) n[u.host] = (n[u.host] || 0) + 1; });
  const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  return top && n[top] > 1 ? { host: top, path: '', href: 'https://' + top + '/' } : null;
}
// A small drawing as a picture. It's only ever used as an image, so nothing inside it can run.
function iconUrl(svg) {
  const w = parseFloat(svg.getAttribute('width')), h = parseFloat(svg.getAttribute('height'));
  if (w > 96 || h > 96 || !(svg.getAttribute('viewBox') || (w && h)) || !svg.children.length || svg.querySelector('script,style,foreignObject,image,use,text')) return '';
  const s = new XMLSerializer().serializeToString(svg);
  return s.length > 3000 ? '' : 'data:image/svg+xml,' + encodeURIComponent(s).replace(/[()'!*]/g, c => '%' + c.charCodeAt(0).toString(16));
}
// each heading keeps its icon: inside it, or before it in the same card
function markIcons(doc) {
  const HEADS = 'h1,h2,h3,h4,h5,h6';
  doc.querySelectorAll('h2,h3,h4,h5,h6').forEach(h => {
    let svgs = [...h.querySelectorAll('svg')];
    for (let box = h.parentElement, d = 0; !svgs.length && box && box !== doc.body && d < 4 && box.querySelectorAll(HEADS).length === 1; box = box.parentElement, d++)
      svgs = [...box.querySelectorAll('svg')].filter(v => !v.closest('button') && v.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING);
    const url = svgs.length && iconUrl(svgs[0]); if (url) h.setAttribute('data-rk-icon', url);
  });
}
/* ---- parts of a page that do something: questions that open, videos, embeds, and small widgets that need the site's
   own code. The first three are made again in Reskin's page. A widget runs by itself, with its site's styles and
   scripts, in a frame that can't reach anything outside it — and only once you've given your site's link. ---- */
// a site's own styles and scripts. In a saved page the scripts are gone, but it says where they came from.
function siteFiles(doc) {
  const at = (e, k) => e.getAttribute('data-savepage-' + k) || e.getAttribute(k) || '';
  const css = [], js = [];
  doc.querySelectorAll('link[rel~="stylesheet"],style').forEach(e => {
    const href = at(e, 'href');
    if (href) { if (!/^data:/.test(href) && !/print/.test(e.getAttribute('media') || '') && !css.some(x => x.href === href)) css.push({ href }); }
    else if (e.tagName === 'STYLE' && !/^savepage/.test(e.id) && e.textContent.length < 2e5) css.push({ text: e.textContent });
  });
  for (const e of doc.querySelectorAll('script')) {
    const src = at(e, 'src'), type = e.hasAttribute('data-savepage-type') ? e.getAttribute('data-savepage-type') : e.getAttribute('type') || '';
    if (src && (type === 'module' || /\/_(next|nuxt|astro)\//.test(src))) return { css, js: [], ...rootOf(doc) };   // the page is drawn by its code: one part of it can't run alone
    if (!/^(|text\/javascript|application\/javascript)$/.test(type) || /^savepage/.test(e.id)) continue;
    if (src ? TRACKER_SRC.test(src) : !e.textContent.trim() || e.textContent.length > 60000 || isTracker(e)) continue;
    js.push(src ? { src } : { text: e.textContent });
  }
  return { css, js, ...rootOf(doc) };
}
const rootOf = doc => ({ html: doc.documentElement.getAttribute('class') || '', body: (doc.body && doc.body.getAttribute('class')) || '' });
// one part of the page as a page of its own: just it, inside the (now empty) boxes it was in, so its styles still match
function partDoc(box, at, code) {
  const self = box.cloneNode(true), esc1 = t => String(t).replace(/<\/(style|script)/gi, '<\\/$1');
  self.setAttribute('data-rk-self', '');
  self.querySelectorAll('script,noscript,iframe,h1,h2').forEach(e => e.remove());
  [self, ...self.querySelectorAll('*')].forEach(e => [...e.attributes].forEach(a => {
    const k = /^data-savepage-(src|href|poster)$/.exec(a.name);
    if (k) e.setAttribute(k[1], a.value);
    if (/^data-savepage-/.test(a.name) || /^on/.test(a.name) && !code.js.length) e.removeAttribute(a.name);
  }));
  let top = self;
  for (let p = box.parentElement; p && p.tagName !== 'BODY'; p = p.parentElement) { const c = p.cloneNode(false); c.setAttribute('data-rk-up', ''); c.appendChild(top); top = c; }
  const css = '[data-rk-up]{display:block!important;position:static!important;width:auto!important;max-width:none!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;overflow:visible!important;transform:none!important;opacity:1!important}[data-rk-up]::before,[data-rk-up]::after{content:none!important}body>:not([data-rk-up]):not([data-rk-self]){display:none!important}' +
    'html,body{margin:0!important;background:transparent!important;min-height:0!important;height:auto!important;overflow:hidden!important}body{padding:14px!important}[data-rk-self]{margin-left:auto!important;margin-right:auto!important;max-width:100%!important}';
  // says how tall it is, and that it was clicked (so Studio knows which section you're in)
  const say = '(function(){var s=document.querySelector("[data-rk-self]"),last=0;function h(){var n=Math.ceil(s.getBoundingClientRect().bottom+scrollY+14);if(Math.abs(n-last)>2){last=n;parent.postMessage({rkH:n,id:window.name},"*")}}new ResizeObserver(h).observe(s);addEventListener("load",function(){var c=getComputedStyle(s),m=/rgba?\\(([^)]+)\\)/.exec(c.backgroundColor),p=m?m[1].split(/[,\\/ ]+/):[],solid=m&&(p.length<4||+p[3]>.95);document.querySelectorAll("[data-rk-up]").forEach(function(x){if(solid)x.style.setProperty("background","none","important");else x.style.setProperty("border-radius",c.borderRadius,"important")});h()});h();addEventListener("click",function(){parent.postMessage({rkElClick:1},"*")},true)})()';
  return `<!doctype html><html class="${esc(code.html)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${esc(at)}" target="_blank">` +
    code.css.map(c => c.href ? `<link rel="stylesheet" href="${esc(new URL(c.href, at).href)}">` : `<style>${esc1(c.text)}</style>`).join('') + `<style>${css}</style></head><body class="${esc(code.body)}">${top.outerHTML}` +
    code.js.map(j => j.src ? `<script src="${esc(new URL(j.src, at).href)}"><\/script>` : `<script>${esc1(j.text)}<\/script>`).join('') + `<script>${say}<\/script></body></html>`;
}
// takes those parts out of the page, leaving a marker where each one was; returns them in order
function takeLive(doc, at, code) {
  const live = [], mark = w => { const x = doc.createElement('rk-live'); x.setAttribute('data-n', live.push(w) - 1); return x; };
  const abs = u => { try { const x = new URL(u, at || undefined); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
  const from = (e, k) => { const v = e.getAttribute('data-savepage-' + k) || e.getAttribute(k) || ''; return /^data:/.test(v) ? (v.length < 3e5 ? v : '') : v && abs(v); };
  const aside = e => !doc.contains(e) || e.closest('nav,footer,dialog,[role="dialog"],[role="menu"],[aria-modal="true"],template,noscript');
  const label = e => clean(e.getAttribute('aria-label') || e.getAttribute('title') || '').slice(0, 80);

  if (code && code.js.length && at) doc.querySelectorAll('[role="tablist"],input[type="range"],[role="slider"]').forEach(e => {
    if (aside(e) || e.closest('header,form') || live.length >= 6) return;
    const ids = [...e.querySelectorAll('[aria-controls]')].map(t => t.getAttribute('aria-controls'));
    let box = e.parentElement;
    const whole = b => b.children.length > 1 && clean(b.textContent).length > clean(e.textContent).length && ids.every(id => !doc.getElementById(id) || b.contains(doc.getElementById(id)));
    while (box && !/^(BODY|MAIN)$/.test(box.tagName) && !whole(box)) box = box.parentElement;
    if (!box || /^(BODY|MAIN)$/.test(box.tagName) || box.querySelector('h1,input[type="email"],input[type="password"],textarea')) return;   // that's the page, or a form
    const w = { t: 'run', title: label(box) || label(e) || 'Interactive part', doc: partDoc(box, at, code) };
    box.querySelectorAll('h2').forEach(h => box.before(h));   // its heading belongs to the page
    box.replaceWith(mark(w));
  });

  // a picture (or button) that plays a video
  doc.querySelectorAll('[data-video],[data-video-src],[data-video-url]').forEach(e => {
    const v = e.getAttribute('data-video') || e.getAttribute('data-video-src') || e.getAttribute('data-video-url') || '', yt = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(v), vm = /vimeo\.com\/(?:video\/)?(\d+)/.exec(v);
    const file = /\.(mp4|webm|mov|m4v)([?#]|$)/i.test(v) && abs(v); if (aside(e) || !(yt || vm || file)) return;
    const pic = e.querySelector('img'), poster = pic ? from(pic, 'src') : '';
    const w = yt ? { t: 'embed', src: 'https://www.youtube-nocookie.com/embed/' + yt[1] } : vm ? { t: 'embed', src: 'https://player.vimeo.com/video/' + vm[1] } : { t: 'video', src: file, poster };
    if (w.t === 'embed') w.wide = true;
    e.before(mark({ ...w, title: label(e) || 'Video' }));
    if (pic) pic.remove();
    e.querySelectorAll('[class*="play" i]').forEach(x => { if (clean(x.textContent).length < 24) x.remove(); });
    const box = doc.createElement('div'); box.append(...e.childNodes); e.replaceWith(box);   // any words with it stay
  });
  doc.querySelectorAll('video').forEach(e => {
    const all = [e, ...e.querySelectorAll('source')], src = all.filter(x => !x.hasAttribute('media')).concat(all).map(x => from(x, 'src')).find(Boolean);
    if (aside(e) || !src) return;
    e.replaceWith(mark({ t: 'video', src, poster: from(e, 'poster'), title: label(e) || 'Video', auto: e.hasAttribute('autoplay') && e.hasAttribute('muted') }));
  });
  doc.querySelectorAll('iframe').forEach(e => {
    const src = abs(e.getAttribute('data-savepage-src') || e.getAttribute('src') || ''), w = parseFloat(e.getAttribute('width')), h = parseFloat(e.getAttribute('height'));
    if (!/^https:/.test(src) || aside(e) || TRACKER_SRC.test(src) || /recaptcha|hcaptcha|turnstile/i.test(src) || w <= 1 || h <= 1 || e.closest('[hidden],[aria-hidden="true"]') || /display:\s*none/.test(e.getAttribute('style') || '')) return;
    e.replaceWith(mark({ t: 'embed', src, title: label(e) || 'Embedded content', wide: /youtube|vimeo|wistia|loom/.test(src), h: h > 1 ? Math.min(h, 1200) : 0 }));
  });

  // questions that open: <details>, or a button that opens the panel it names
  const faq = (title, body) => {
    const parts = [...body.querySelectorAll('p,li')].filter(x => !x.querySelector('p,li')).map(x => clean(x.textContent)).filter(Boolean);
    return { t: 'faq', title, text: parts.length && parts.join(' ').length > clean(body.textContent).length * 0.8 ? parts : [clean(body.textContent)].filter(Boolean),
      links: [...body.querySelectorAll('a[href]')].map(a => ({ text: clean(a.textContent), href: a.getAttribute('href') })).filter(l => l.text && l.href && l.href !== '#').slice(0, 4) };
  };
  doc.querySelectorAll('details').forEach(e => {
    const s = e.querySelector('summary'), title = s && clean(s.textContent); if (!title || aside(e) || e.closest('header')) return;
    s.remove(); e.replaceWith(mark(faq(title, e)));
  });
  const opens = [...doc.querySelectorAll('button[aria-expanded][aria-controls]')].map(b => [b, doc.getElementById(b.getAttribute('aria-controls'))])
    .filter(([b, p]) => p && !aside(b) && !b.closest('header') && clean(b.textContent) && clean(p.textContent).length > 30 && !p.contains(b) && !p.querySelector('nav,[role="menu"]'));
  if (opens.length > 1) opens.forEach(([b, p]) => {
    const h = b.closest('h2,h3,h4,h5,h6'), w = faq(clean(b.textContent), p); p.remove();
    (h && clean(h.textContent) === clean(b.textContent) ? h : b).replaceWith(mark(w));
  });
  return live;
}
// opts.base: your site's link. opts.code: its styles and scripts (siteFiles)
// What a page's sections mean once they're out of the page, for every site:
// - "Hover a piece to preview", "Click to keep it open": how to use a widget that doesn't come along. Said nowhere else, it's dropped.
// - A list with no title made only of short links, or of short items each said twice (a widget's desktop and phone copies),
//   is a menu (an interactive logo's parts, a jump list), not content.
// - A short label on its own ("How it works", "Service categories") belongs to what follows: the next section's
//   eyebrow above its title, or its title when it has none.
const HOWTO = /^(hover|click|tap|drag|swipe|scroll|press|pinch|move your)\b.{0,90}$/i;
const LABEL = t => t.length <= 48 && t.split(/\s+/).length <= 7 && !/[.!?:]$/.test(t);
function tidySections(list, empty) {
  list.forEach(s => {
    s.intro = s.intro.filter(t => !(HOWTO.test(t) && t.length < 120));
    const says = s.lists.map(i => i.title || i.text || '');
    if (!s.title && says.length >= 3 && says.every(t => t.length <= 40) && (s.lists.every(i => i.href) || new Set(says).size <= says.length / 2)) s.lists = [];
  });
  list = list.filter(s => !empty(s));
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const s = list[i], next = list[i + 1];
    const label = !s.title && s.intro.length === 1 && LABEL(s.intro[0]) && empty({ ...s, intro: [] });
    if (label && next && !next.eyebrow) {
      if (next.title) next.eyebrow = s.intro[0]; else next.title = s.intro[0];
      if (s.id && !next.id) next.id = s.id;
      continue;
    }
    out.push(s);
  }
  return out;
}

function extract(html, opts = {}) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), own = ownAddress(doc);
  dropUnseen(doc);
  const live = takeLive(doc, opts.base || (own && own.href) || '', opts.base ? opts.code : null);
  // forms first, while their fields are still here: a <form>, or (apps often skip the tag) any group of 2+ fields with a button.
  // Each field is named by its label, so "Project idea · Target users · Difficulty" survives the restyle.
  const FIELD = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]),textarea,select';
  const fieldName = f => {
    const id = f.getAttribute('id'), byFor = id && doc.querySelector(`label[for="${CSS.escape(id)}"]`), wrap = f.closest('label');
    let prev = f.previousElementSibling; while (prev && !clean(prev.textContent)) prev = prev.previousElementSibling;
    const lab = byFor || wrap || (prev && /^(LABEL|SPAN|P|DIV|STRONG|B)$/.test(prev.tagName) && clean(prev.textContent).length <= 40 ? prev : null) || (f.parentElement && f.parentElement.querySelector('label'));
    const t = (lab ? clean(lab.textContent.replace(f.tagName === 'SELECT' ? f.textContent : '', '')) : '') || f.getAttribute('placeholder') || f.getAttribute('aria-label') || f.name || 'Your answer';
    return t.slice(0, 40);
  };
  const markForm = (box, fields) => {
    box.setAttribute('data-rk-form', JSON.stringify(fields.map(fieldName).slice(0, 6)));
    fields.forEach(f => { const l = f.id && doc.querySelector(`label[for="${CSS.escape(f.id)}"]`); if (l) l.setAttribute('data-rk-label', ''); const w = f.closest('label'); if (w) w.setAttribute('data-rk-label', ''); });
  };
  if (doc.body) {
    // pop-ups, dialogs and drawers (newsletter modals, cart drawers, search overlays) aren't the page's content
    const aside = el => el.closest('dialog,[role="dialog"],[aria-modal="true"],[class*="modal"],[class*="popup"],[class*="drawer"],[class*="overlay"],[class*="search"],[class*="cart"]');
    doc.querySelectorAll('form').forEach(fm => { if (aside(fm)) { fm.setAttribute('data-rk-skip', ''); return; } const fs = [...fm.querySelectorAll(FIELD)]; markForm(fm, fs); });
    const loose = [...doc.body.querySelectorAll(FIELD)].filter(f => !f.closest('form') && !aside(f));
    if (loose.length >= 2) {
      let box = loose[0].parentElement; while (box && box !== doc.body && !loose.every(f => box.contains(f))) box = box.parentElement;
      if (box && box !== doc.body) { while (!box.querySelector('button,[type=submit]') && box.parentElement && box.parentElement !== doc.body) box = box.parentElement; markForm(box, loose.filter(f => box.contains(f))); }
    }
  }
  markIcons(doc);
  doc.querySelectorAll('script,style,noscript,template,iframe,svg,canvas,link,meta,select,video,audio,pre,textarea').forEach(e => e.remove());
  const m = { title: clean(doc.title), brand: '', logo: null, images: [], nav: [], navCta: null, footer: '', footerLinks: [], hero: null, sections: [] };
  // a page isn't rendered here, so separate boxes' words would run together ("Original BlackSmooth…"): space them
  if (doc.body) doc.body.querySelectorAll('*').forEach(e => { if (e.tagName === 'BR') e.replaceWith(' '); else if (!INLINE.has(e.tagName) && e.firstChild) e.append(' '); });

  // …and so would a row of small facts set apart only by its layout (<span>3 units</span><span>/</span><span>37 items</span>),
  // but not a word split into letters to animate it
  doc.querySelectorAll('p,div,li').forEach(e => {
    const k = [...e.children], mark = x => /^[/·•|–—-]$/.test(clean(x.textContent));
    if (k.length < 2 || k.some(x => x.tagName !== 'SPAN' || !(mark(x) || clean(x.textContent).length > 1)) || [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())) return;
    if (k.some(mark) || /(^|\s)((inline-)?flex|gap-\S+)(\s|$)/.test(e.getAttribute('class') || '')) k.forEach(x => x.append(' '));
  });

  // every image on the page (for the Advanced tab), before anything is removed
  const seen = new Set();
  const addImg = (src, alt) => { if (!src || seen.has(src) || m.images.length >= 80) return; seen.add(src); m.images.push({ src, alt: alt || '' }); };
  doc.querySelectorAll('img[src]').forEach(i => addImg(i.getAttribute('src'), i.alt));
  doc.querySelectorAll('[style*="url("]').forEach(e => { const u = /url\(\s*['"]?([^'")]+)/.exec(e.getAttribute('style')); if (u && !/^#/.test(u[1])) addImg(u[1], ''); });

  const LOGO_SEL = '.logo,.brand,.site-title,[class*="logo"],[class*="brand"],nav strong,header strong';
  // "bg-brand-gold" is a colour, not the brand; a badge or a button isn't either
  const named = el => /^(STRONG)$/.test(el.tagName) || /logo|brand|site-title/.test((el.getAttribute('class') || '').split(/\s+/).filter(c => !/^(\S+:)?(bg|text|border|from|via|to|ring|fill|stroke|shadow|outline|decoration|accent|caret|divide|font)-/.test(c)).join(' '));
  const ownLogo = el => named(el) && !el.closest('button,[aria-hidden="true"]') && !/logos\b|partner|client|sponsor|press|featured/i.test(typeof el.className === 'string' ? el.className : '') && el.querySelectorAll('img').length <= 1 && !el.closest('[class*="logos"],[class*="partner"],[class*="client"],[class*="marquee"],footer');
  const logo = [...doc.querySelectorAll(`header :is(${LOGO_SEL}),nav :is(${LOGO_SEL}),:is(${LOGO_SEL})[href="/"],a[href="/"] :is(${LOGO_SEL})`)].find(ownLogo) || [...doc.querySelectorAll(LOGO_SEL)].find(ownLogo) || null;
  m.brand = logo ? clean(logo.textContent) : '';
  const logoImg = logo && (logo.tagName === 'IMG' ? logo : logo.querySelector('img'));
  if (logoImg && logoImg.getAttribute('src')) m.logo = { src: logoImg.getAttribute('src'), alt: logoImg.alt || '' };
  // a wide logo is a wordmark: it already spells the name, so the name isn't written again beside it
  if (m.logo) { const r = logoRatio(logoImg); if (r && r >= 2.2) m.hideName = true; }
  if (!m.brand && logoImg) m.brand = logoImg.alt;
  // the link back to the home page usually *is* the brand: its words, its picture's alt, or its label
  const firstHead = doc.querySelector('h1,h2');
  const isHome = a => {   // saved pages spell links out in full ("https://acme.com/")
    const h = a.getAttribute('href');
    if (/^(\/|\.\/|index\.html)$/.test(h) || (h === '#' && /logo/.test(a.getAttribute('class') || ''))) return true;
    try { const u = new URL(h); return !!own && u.host.replace(/^www\./, '') === own.host && /^\/(index\.html?)?$/.test(u.pathname) && !u.search && !u.hash; } catch { return false; }
  };
  const homeName = a => {
    const im = a.querySelector('img'), hn = clean(a.textContent) || (im && clean(im.alt)) || clean(a.getAttribute('aria-label') || a.getAttribute('title') || '');
    const name = hn.replace(/\s*(home( ?page)?|go to home(page)?)\s*$/i, '').replace(/^(home|go to)\s+/i, '').replace(/\s+logo$/i, '').trim();
    return name.length >= 2 && name.length <= 40 && !/^(home|logo)$/i.test(name) ? name : '';
  };
  const homes = [...doc.querySelectorAll('a[href]')].filter(a => isHome(a) && !a.closest('footer') && (!firstHead || a.compareDocumentPosition(firstHead) & Node.DOCUMENT_POSITION_FOLLOWING));
  // the menu's own "Home" isn't it
  const home = homes.find(a => a.querySelector('img') && homeName(a)) || (homes[0] && !/^home$/i.test(clean(homes[0].textContent)) ? homes[0] : null);
  if (home) {
    m.brand = homeName(home) || m.brand;
    // its picture is the logo; sites with a dark theme often have one for each
    const pics = m.logo ? [] : [...home.querySelectorAll('img[src]')].filter(i => i.getAttribute('src')), has = (i, re) => re.test(i.getAttribute('class') || '');
    const light = pics.find(i => has(i, /(^|\s)dark:hidden(\s|$)/)), dark = pics.find(i => has(i, /(^|\s)hidden(\s|$)/) && has(i, /(^|\s)dark:(block|inline|inline-block|flex)(\s|$)/)), pic = light || pics[0];
    if (pic) {
      m.logo = { src: pic.getAttribute('src'), alt: m.brand || pic.alt || '' };
      if (dark && dark !== pic) m.logo.dark = dark.getAttribute('src');
      const r = logoRatio(pic); if (r && r >= 2.2) m.hideName = true;
    }
  }
  if (m.brand.length > 40) m.brand = '';
  const plainName = t => clean(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const declared = doc.querySelector('meta[property="og:site_name"],meta[name="application-name"],meta[name="apple-mobile-web-app-title"]');
  if (declared && clean(declared.getAttribute('content')).length >= 2 && clean(declared.getAttribute('content')).length <= 40 && (!m.brand || !home || plainName(m.brand) === plainName(declared.getAttribute('content')))) m.brand = clean(declared.getAttribute('content'));   // the same name, spelled the way the site spells it
  if (!m.brand) {   // "Raw Local Honey in Rochester | Nettie's Bees": the short part is the name
    const parts = (m.title || '').split(/\s*[|–—·]\s*|:\s+|\s+-\s+/).map(clean).filter(Boolean);
    m.brand = parts.length > 1 ? parts.reduce((a, b) => b.length < a.length ? b : a) : (parts[0] || '');
  }

  const footer = doc.querySelector('footer');
  if (footer) {
    footer.querySelectorAll('a').forEach(a => { const t = clean(a.textContent); if (t && m.footerLinks.length < 6) m.footerLinks.push({ text: t, href: a.getAttribute('href') || '#' }); });
    const p = footer.querySelector('p');
    m.footer = clean(p ? p.textContent : footer.textContent).slice(0, 200);
    footer.remove();
  }

  // nav: the menu with the most real page links — a <nav>, a header, a menu overlay, a sidebar, or just a cluster
  // of short links at the top of the page (sites built without a <nav>)
  const UTIL = /^((search|cart|bag|basket|wishlist|account|log ?in|sign ?in|menu|close|open menu|toggle|skip to( content)?|navigation menu|your shopping bag|privacy policy)\b.*|[\d\s()]+)$/i;
  const linkText = a => {   // what the link says: without hover duplicates (aria-hidden copies), else its label
    const c = a.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach(x => x.remove());
    // two labels side by side with no words of their own ("Let's talk" + "Say hi" on hover): the first is the link
    let box = c, own, parts;
    for (let d = 0; d < 4; d++) {
      own = [...box.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()); parts = [...box.children].filter(x => clean(x.textContent));
      if (own || parts.length !== 1) break; box = parts[0];
    }
    let t = (!own && parts.length >= 2 && parts.every(x => !x.querySelector('a'))) ? clean(parts[0].textContent) : clean(c.textContent);
    t = t || clean(a.getAttribute('aria-label') || a.getAttribute('title') || '');
    const w = t.split(' '), h = w.length / 2;   // "Search Search", "Shop Shop": the same words twice (rolling-text effects)
    if (w.length > 1 && w.length % 2 === 0 && w.slice(0, h).join(' ') === w.slice(h).join(' ')) t = w.slice(0, h).join(' ');
    return t;
  };
  const navLinks = el => {
    const seen = new Set(), out = [];
    el.querySelectorAll('a[href]').forEach(a => {
      const t = linkText(a); if (!t || t.length > 30 || a === home || t === m.brand || (m.brand && t.startsWith(m.brand)) || UTIL.test(t) || seen.has(t.toLowerCase())) return;
      seen.add(t.toLowerCase()); out.push({ a, t });
    });
    return out;
  };
  const inFooter = el => !!el.closest('footer,[class*="footer"],[id*="footer"]');
  const cands = [...doc.querySelectorAll('nav,header,[role="navigation"],[class*="menu"],[class*="nav"],[id*="menu"],[id*="nav"],[class*="drawer"],[class*="sidebar"],aside')].filter(el => !inFooter(el) && el !== doc.body);
  let navEl = null, best = 1;
  // real menus (<nav>, role=navigation, the header) count extra; a container with dozens of links is a page, not a menu
  cands.forEach(el => { const n = navLinks(el).length, sc = n + (el.matches('nav,[role="navigation"],header') ? 3 : 0); if (n >= 2 && n <= 40 && sc > best) { best = sc; navEl = el; } });
  if (!navEl) {   // no menu element: the first container near the top holding 3+ short links
    const firstHead = doc.querySelector('h1,h2');
    navEl = [...doc.body.querySelectorAll('div,ul')].find(el => !inFooter(el) && navLinks(el).length >= 3 && navLinks(el).length <= 10 && (!firstHead || el.compareDocumentPosition(firstHead) & Node.DOCUMENT_POSITION_FOLLOWING) && !el.querySelector('h1,h2,h3,p')) || null;
  }
  if (navEl) {
    navLinks(navEl).forEach(({ a, t }) => {
      const item = { text: t, href: a.getAttribute('href') || '#' };
      if (/^(page|true)$/.test(a.getAttribute('aria-current') || '')) item.current = true;
      if (isBtn(a) && a.tagName === 'A' && !m.navCta) m.navCta = item; else if (m.nav.length < 7) m.nav.push(item);
    });
    // a "book now" style button elsewhere in the header is the call to action
    if (!m.navCta) { const h = doc.querySelector('header'); const b = h && [...h.querySelectorAll('a[href]')].find(a => a !== navEl && !navEl.contains(a) && linkText(a) && linkText(a).length < 24 && !UTIL.test(linkText(a)) && linkText(a) !== m.brand); if (b) m.navCta = { text: linkText(b), href: b.getAttribute('href') || '#' }; }
    m.nav = m.nav.filter(n => !m.navCta || n.text !== m.navCta.text);
    if (!navEl.querySelector('h1,h2') ) navEl.remove();
    doc.querySelectorAll('nav').forEach(n => { if (!inFooter(n) && !n.querySelector('h1,h2')) n.remove(); });
  }
  if (logo && logo.isConnected) logo.remove();
  if (home && home.isConnected && m.logo && home.closest('header,nav,[class*="header"],[class*="nav"]') && !home.querySelector('h1,h2')) home.remove();   // not a picture for the page
  const mainEl = doc.querySelector('main,[role="main"]');
  m.mainId = (mainEl && mainEl.id) || 'main';
  // a logo set as a heading (<h1 class="logo">Brand</h1>) isn't the page's title
  // …only when the page has a title of its own elsewhere (on a one-screen app, the brand heading *is* the title)
  doc.querySelectorAll('header h1,header h2,a[href="/"] h1,h1 a[href="/"]').forEach(h => {
    const hh = h.closest('h1,h2') || h; if (!hh.isConnected || clean(hh.textContent) !== m.brand) return;
    const other = [...doc.querySelectorAll('h1')].some(x => x !== hh && !hh.contains(x) && clean(x.textContent) && clean(x.textContent) !== m.brand);
    if (other) hh.remove();
  });

  const blocks = [];
  let into = blocks;
  const push = b => into.push(b);
  // where a heading goes: the link in it or around it (not the "#" that links to the heading itself)
  const headLink = h => {
    const a = h.querySelector('a[href]') || h.closest('a[href]'), to = a && a.getAttribute('href');
    return !to || to === '#' || (h.id && to === '#' + h.id) || (h.contains(a) && (clean(a.textContent).length < 2 || (/^#/.test(to) && clean(a.textContent) !== clean(h.textContent)))) ? '' : to;
  };
  const onlyLink = el => { const to = [...new Set([...el.querySelectorAll('a[href]')].map(a => a.getAttribute('href')))]; return to.length === 1 && to[0] && to[0] !== '#' ? to[0] : ''; };
  // a list item that's a whole card: it has its own heading, and reading it as a card keeps (nearly) all its words
  const cardItem = li => {
    if (li.querySelector('rk-live')) return null;
    const hs = li.querySelectorAll('h2,h3,h4,h5,h6'); if (!hs.length || hs.length > 2) return null;
    const all = clean(li.textContent).length, b = [];
    const back = into; into = b; try { walk(li); } finally { into = back; }
    const h = b.find(x => x.t === 'h'); if (!h) return null;
    const card = { title: h.text, text: [], img: null, buttons: [], href: h.href || '', icon: h.icon || '' };
    let got = h.text.length;
    b.forEach(x => {
      if (x.t === 'p' && x.text !== card.title && !card.text.includes(x.text)) { got += x.text.length; if (card.text.length < 3) card.text.push(x.text); if (x.clamp && !card.clamp) card.clamp = x.clamp; }
      else if (x.t === 'img' && !card.img) card.img = x;
      else if (x.t === 'btn') { got += x.text.length; if (x.text === card.title) card.href = card.href || x.href; else card.buttons.push(x); }
      else if (x.t === 'list') { const t = x.items.map(i => [i.title, i.text].filter(Boolean).join(' ')).join(' · '); got += t.length; if (card.text.length < 3) card.text.push(t); }
      else if (x.t === 'h' && x.text === card.title) got += x.text.length;   // the same title twice (one for phones)
    });
    if (got < all * 0.6 || !(card.text.length || card.img || card.href || card.buttons.length)) return null;
    if (!card.href && !card.buttons.length) card.href = onlyLink(li);
    return card;
  };
  const listItem = li => {
    const item = listWords(li), to = onlyLink(li), a = to && li.querySelector('a[href]'), says = a && clean(a.textContent);
    if (to && (says === item.title || says === item.text || says === clean(li.textContent))) item.href = to;
    return item;
  };
  const listWords = li => {
    const first = li.querySelector('strong,b,h3,h4');
    const all = clean(li.textContent);
    if (first && all.startsWith(clean(first.textContent)) && all.length > clean(first.textContent).length + 1) {
      const t = clean(first.textContent);
      return { title: t, text: all.slice(t.length).replace(/^[\s:—–-]+/, '') };
    }
    // no bold title, but its words sit in separate pieces (<span>Free delivery</span><span>We deliver…</span>): the first
    // short piece is the title, and the pieces keep a space between them
    const leaves = [...li.querySelectorAll('*')].filter(e => !e.children.length && !/^(SVG|PATH|SCRIPT|STYLE)$/i.test(e.tagName) && clean(e.textContent)).map(e => clean(e.textContent));
    if (leaves.length >= 2 && leaves[0].length >= 3 && leaves[0].length <= 80 && leaves.slice(1).join(' ').length >= 8 && leaves.join('').replace(/\s/g, '') === all.replace(/\s/g, '')) return { title: leaves[0], text: leaves.slice(1).join(' ') };
    return { title: '', text: all };
  };
  function walk(el) {
    for (const c of el.children) {
      const t = c.tagName, txt = clean(c.textContent);
      if (t === 'RK-LIVE') { const w = live[+c.getAttribute('data-n')]; if (w) push({ t: w.t === 'faq' ? 'faq' : 'live', w }); continue; }
      if (/^(P|UL|OL|A|BUTTON|H[1-6])$/.test(t)) c.querySelectorAll('rk-live').forEach(x => { const w = live[+x.getAttribute('data-n')]; x.remove(); if (w) push({ t: w.t === 'faq' ? 'faq' : 'live', w }); });
      if (/^H[1-6]$/.test(t)) { if (txt) push({ t: 'h', lvl: +t[1], text: txt, id: c.id || '', href: headLink(c), icon: c.getAttribute('data-rk-icon') || '' }); }
      else if (t === 'P') {
        const links = [...c.querySelectorAll('a,button')];
        c.querySelectorAll('img').forEach(i => i.getAttribute('src') && push({ t: 'img', src: i.getAttribute('src'), alt: i.alt }));
        if (links.length && clean(links.map(a => a.textContent).join(' ')) === txt) links.forEach(a => push({ t: 'btn', text: clean(a.textContent), href: a.getAttribute('href') || '#' }));
        else if (txt) { const cut = /(^|\s)line-clamp-([1-9])(\s|$)/.exec(c.getAttribute('class') || ''); push({ t: 'p', text: txt, ...(cut ? { clamp: +cut[2] } : {}) }); }
      }
      else if (t === 'UL' || t === 'OL' || t === 'DL') {
        const lis = t === 'DL' ? [] : [...c.children].filter(li => li.tagName === 'LI' && clean(li.textContent));
        if (lis.length && lis.every(li => li.querySelector('h2,h3,h4,h5,h6'))) {
          const words = lis.map(listItem), cards = lis.map(cardItem);
          if (cards.every(Boolean)) cards.slice(0, 24).forEach(k => push({ t: 'card', card: k }));
          else push({ t: 'list', items: words.slice(0, 24) });
          continue;
        }
        const items = t === 'DL' ? [...c.querySelectorAll('dt')].map(dt => ({ title: clean(dt.textContent), text: clean(dt.nextElementSibling?.textContent) }))
                                 : [...c.children].filter(li => li.tagName === 'LI').map(listItem).filter(i => i.text || i.title);
        if (items.length) push({ t: 'list', items: items.slice(0, 24) });
      }
      else if (t === 'TABLE') {
        const items = [...c.querySelectorAll('tr')].map(tr => [...tr.children].map(td => clean(td.textContent)).filter(Boolean))
          .filter(r => r.length).map(r => ({ title: r[0], text: r.slice(1).join(' · ') }));
        if (items.length) push({ t: 'list', items: items.slice(0, 12) });
      }
      else if (t === 'IMG') { const s = c.getAttribute('src'); if (s && !/\.svg($|\?)/i.test(s)) push({ t: 'img', src: s, alt: c.alt }); }
      else if (t === 'PICTURE') { const i = c.querySelector('img'); if (i) push({ t: 'img', src: i.getAttribute('src'), alt: i.alt }); }
      else if (t === 'BLOCKQUOTE') {
        const cite = c.querySelector('cite,footer,figcaption'); const ct = cite ? clean(cite.textContent) : '';
        if (cite) cite.remove();
        push({ t: 'quote', text: clean(c.textContent).replace(/^["“]|["”]$/g, ''), cite: ct.replace(/^[—–-]\s*/, '') });
      }
      else if (t === 'FORM' || c.hasAttribute('data-rk-form')) {
        let fields = []; try { fields = JSON.parse(c.getAttribute('data-rk-form') || '[]'); } catch {}
        // the button that sends it: a submit, else the last button with words (custom dropdowns are wordless buttons too)
        if (c.hasAttribute('data-rk-skip')) continue;
        const bs = [...c.querySelectorAll('button,[type=submit]')].filter(b => (clean(b.textContent) || b.value) && !/^(close|cancel|dismiss|no thanks|×|x)$/i.test(clean(b.textContent) || b.value));
        let sub = bs.find(b => b.getAttribute('type') === 'submit') || bs[bs.length - 1] || null;
        if (!sub) {   // apps often put the button just after the form
          const nx = c.nextElementSibling, b = nx && (nx.matches('button,a[role=button],[type=submit]') ? nx : nx.children.length <= 2 && nx.querySelector('button'));
          if (b && clean(b.textContent).length <= 30) { sub = b; b.remove(); }
        }
        // the form's own heading or intro still comes along; its field labels don't become headings
        c.querySelectorAll('[data-rk-label],label').forEach(l => l.remove());
        if (sub) sub.setAttribute('data-rk-submit', '');
        if (c.querySelector('h1,h2,h3,h4,p')) { const keep = sub && sub.parentNode; if (sub) sub.remove(); walk(c); if (sub && keep) keep.appendChild(sub); }
        push({ t: 'form', fields: fields.length ? fields : ['Email address'], submit: sub ? (clean(sub.textContent) || sub.value || 'Submit') : 'Submit' });
      }
      else if (t === 'A' || t === 'BUTTON') {
        if (c.querySelector('h1,h2,h3,h4,h5,p,img,div,blockquote')) walk(c);
        else if (txt && txt.length < 40 && c.getAttribute('role') !== 'tab') push({ t: 'btn', text: txt, href: c.getAttribute('href') || '#' });   // (a tab does nothing on its own)
      }
      else if (/^(INPUT|HR|BR|OPTION)$/.test(t)) {}
      else {
        const sec = /^(SECTION|ARTICLE|MAIN|ASIDE)$/.test(t);
        if (sec) push({ t: 'break', id: c.id || '' });
        const kids = [...c.children];
        if (!kids.length) { if (txt) push({ t: 'p', text: txt }); }
        else if (kids.every(k => INLINE.has(k.tagName)) && !c.querySelector('h1,h2,h3,h4,h5,h6')) {   // (a link can hold a whole card)
          // a row of short links is buttons; a link holding a whole card's words is content
          if (kids.every(k => k.tagName === 'A' || k.tagName === 'BR') && kids.every(k => k.tagName !== 'A' || clean(k.textContent).length < 40)) kids.filter(k => k.tagName === 'A').forEach(a => push({ t: 'btn', text: clean(a.textContent), href: a.getAttribute('href') || '#' }));
          else if (txt) push({ t: 'p', text: txt });
        }
        else walk(c);
        if (sec) push({ t: 'break' });
      }
    }
  }
  walk(doc.body);

  let i0 = blocks.findIndex(b => b.t === 'h' && b.lvl === 1);
  if (i0 < 0) i0 = blocks.findIndex(b => b.t === 'h');
  const hero = { eyebrow: '', title: '', paras: [], buttons: [], img: null, live: [] };
  const heroLive = w => { if (w.auto && !hero.video) hero.video = w; else hero.live.push(w); };
  let rest;
  if (i0 >= 0) {
    hero.title = blocks[i0].text;
    blocks.slice(0, i0).forEach(b => {
      if (b.t === 'p' && !hero.eyebrow && b.text.length < 60) hero.eyebrow = b.text;
      else if (b.t === 'p' && hero.paras.length < 2) hero.paras.push(b.text);
      else if (b.t === 'img' && !hero.img) hero.img = b;
      else if (b.t === 'live') heroLive(b.w);
      else if (b.t === 'btn' && hero.buttons.length < 3) hero.buttons.push(b);
    });
    let j = i0 + 1;
    // a row of figures under the hero ("$0 / Setup fee", "1-Day / Response time", "24/7"): facts, not paragraphs
    const isFigure = t => /^[\s$€£¥~+<>≈#]*\d[\d.,/]*\s*(%|[kmb]\b|x\b|\+)?(\s*[-–]?\s*[a-z]{1,8})?\s*$/i.test(t) && t.length <= 14;
    let fig = null;
    for (; j < blocks.length; j++) {
      const b = blocks[j];
      if (b.t === 'h' || (b.t === 'break' && (hero.paras.length || hero.buttons.length))) break;
      if (b.t === 'p' && isFigure(b.text)) { fig = { value: b.text, label: '' }; (hero.stats = hero.stats || []).push(fig); continue; }
      if (b.t === 'p' && fig && !fig.label && b.text.split(/\s+/).length <= 4 && !/[.!?]$/.test(b.text)) { fig.label = b.text; continue; }
      fig = null;
      if (b.t === 'p') hero.paras.push(b.text);
      else if (b.t === 'btn') hero.buttons.push(b);
      else if (b.t === 'img' && !hero.img) hero.img = b;
      else if (b.t === 'live') heroLive(b.w);
      else if (b.t !== 'break') break;
    }
    rest = blocks.slice(j);
  } else {
    hero.title = m.brand || 'Welcome';
    rest = blocks;
  }
  m.hero = hero;

  const lvls = rest.filter(b => b.t === 'h').map(b => b.lvl);
  const secLvl = lvls.length ? Math.min(...lvls) : 2;
  const newSec = () => ({ title: '', intro: [], cards: [], lists: [], imgs: [], quotes: [], buttons: [], forms: [], faqs: [], live: [] });
  const empty = s => !s.faqs.length && !s.live.length && !s.title && !s.intro.length && !s.cards.length && !s.lists.length && !s.imgs.length && !s.quotes.length && !s.buttons.length && !s.forms.length;
  let cur = newSec(), card = null, held = null;
  const flush = () => { if (held) cur.imgs.push(...held.imgs); held = null; if (!empty(cur)) m.sections.push(cur); cur = newSec(); card = null; };
  // pictures that come after a card's words and just before the next heading (a row of faces over "Meet the team")
  // belong to that next card, not to the one above them
  const nextIsHead = i => { for (let k = i + 1; k < rest.length; k++) { const t = rest[k].t; if (t === 'img' || (t === 'p' && rest[k].text.length <= 4)) continue; return t === 'h' && rest[k].lvl > secLvl; } return false; };
  for (let bi = 0; bi < rest.length; bi++) {
    const b = rest[bi];
    if (b.t === 'p' && /^\(?0?\d{1,2}[.)]?\)?$/.test(b.text.trim())) continue;   // a bare running number ("01") is decoration, and lands on the wrong card
    if (held && b.t === 'p' && b.text.length <= 4) { held.badge = b.text; continue; }
    if (b.t === 'img' && card && (card.text.length || card.img) && nextIsHead(bi)) { (held = held || { imgs: [] }).imgs.push(b); continue; }
    if (held && b.t === 'h' && b.lvl > secLvl) {
      card = { title: b.text, text: [], img: held.imgs[0], buttons: [], href: b.href || '', icon: b.icon || '' };
      if (held.imgs.length > 1) { card.faces = held.imgs; if (held.badge) card.more = held.badge; }
      held = null; cur.cards.push(card); continue;
    }
    if (held && b.t !== 'img') { cur.imgs.push(...held.imgs); held = null; }
    if (b.t === 'break') { const keep = empty(cur) ? cur.id : ''; flush(); if (b.id || keep) cur.id = b.id || keep; continue; }
    if (b.t === 'h' && b.lvl <= secLvl) { const keep = empty(cur) ? cur.id : ''; flush(); cur.title = b.text; cur.id = b.id || keep || ''; cur.href = b.href || ''; cur.icon = b.icon || ''; continue; }
    if (b.t === 'live') { cur.live.push(b.w); continue; }
    if (b.t === 'faq') { cur.faqs.push(b.w); card = null; continue; }
    if (b.t === 'card') { cur.cards.push(b.card); card = null; continue; }
    if (b.t === 'h') { card = { title: b.text, text: [], img: null, buttons: [], href: b.href || '', icon: b.icon || '' }; cur.cards.push(card); continue; }
    if (card) {
      if (b.t === 'p') { if (card.text.length < 3) card.text.push(b.text); if (b.clamp && !card.clamp) card.clamp = b.clamp; continue; }
      if (b.t === 'img' && !card.img) { card.img = b; continue; }
      if (b.t === 'btn') { card.buttons.push(b); continue; }
      if (b.t === 'list') { card.text.push(b.items.map(i => [i.title, i.text].filter(Boolean).join(' ')).join(' · ')); continue; }
    }
    if (b.t === 'p') cur.intro.push(b.text);
    else if (b.t === 'img') cur.imgs.push(b);
    else if (b.t === 'list') cur.lists.push(...b.items);
    else if (b.t === 'quote') cur.quotes.push(b);
    else if (b.t === 'btn') cur.buttons.push(b);
    else if (b.t === 'form') cur.forms.push(b);
  }
  flush();
  m.sections = tidySections(m.sections, empty);

  m.sections = m.sections.slice(0, 30);
  m.sections.forEach(s => {
    s.intro = s.intro.slice(0, 4); s.cards = s.cards.slice(0, 24); s.imgs = s.imgs.slice(0, 8); s.buttons = s.buttons.slice(0, 3);
    if (s.cards.length) s.kind = 'cards';
    else if (s.quotes.length && !s.lists.length && s.intro.length <= 1) s.kind = 'quote';
    else if (!s.lists.length && s.imgs.length < 2 && (s.buttons.length || s.forms.length) && s.intro.length <= 2) s.kind = 'cta';
    else if (s.imgs.length >= 2 && s.intro.length <= 2 && !s.lists.length) s.kind = 'gallery';
    else s.kind = 'text';
    if ((s.live.length || s.faqs.length) && s.kind !== 'cards') s.kind = 'text';
  });
  if (!m.brand) m.brand = hero.title.split(' ').slice(0, 3).join(' ');
  return m;
}

/* =========================================================
   3. SANDBOX: render any page / React component safely and measure it
   ---------------------------------------------------------
   Pages run in <iframe sandbox="allow-scripts"> (opaque origin: they can't
   touch this app). A probe script inside measures the rendered result and
   posts back { html, tokens }.
   ========================================================= */

// Runs INSIDE the sandbox. Serialised with Function.toString().
function __rkClosedLayer(el, c) {
  // a layer kept hidden on purpose until the visitor opens it: a popup, a form, a menu, an overlay — not a reveal
  var W = innerWidth, H = innerHeight, r = el.getBoundingClientRect();
  if (el.closest('nav,[role="menu"],[role="dialog"],[role="alertdialog"],dialog,[aria-modal="true"],[aria-hidden="true"],[hidden],[inert],[data-rk-orig]')) return true;
  var tag = ((typeof el.className === 'string' ? el.className : '') + ' ' + el.id).toLowerCase();
  if (/popup|modal|overlay|lightbox|dialog|drawer|offcanvas|off-canvas|dropdown|tooltip|menu|flyout|is-closed|cookie|consent/.test(tag)) return true;
  if ((c.position === 'fixed' || c.position === 'absolute') && r.width * r.height >= W * H * 0.25) return true;
  if (el.querySelector('input:not([type=hidden]),textarea,select')) return true;
  return false;
}
function __probe(ID, AUTO, MAX) {
  var sent = false;
  // ---- motion: which elements rewrite their own text (typewriter / scramble), and how
  var TXT = [], txtMap = new Map();
  try {
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        var el = m.type === 'characterData' ? m.target.parentElement : m.target;
        if (!el || el.nodeType !== 1 || /^(SCRIPT|STYLE|HEAD|TITLE)$/.test(el.tagName)) return;
        var host = el.closest('h1,h2,h3,p,span,div') || el, rec = txtMap.get(host);
        if (!rec) { rec = { el: host, n: 0, lens: [] }; txtMap.set(host, rec); TXT.push(rec); }
        rec.n++; if (rec.lens.length < 60) rec.lens.push((host.textContent || '').length);
      });
    }).observe(document.documentElement, { subtree: true, characterData: true, childList: true });
  } catch (e) {}
  function readMotion() {
    var items = [], all = document.body ? document.body.getElementsByTagName('*') : [], N = Math.min(all.length, 5000);
    var sheetsTxt = [], kf = {}, hover = { lift: 0, grow: 0, glow: 0, color: 0, underline: 0, sel: [] };
    function walk(rules) {
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (r.type === 7) kf[r.name] = r.cssText;
        else if (r.type === 1 && /:hover/.test(r.selectorText)) {
          var c = r.style.cssText;
          if (/transform:[^;]*translate(Y|3d)?\(\s*-/.test(c)) hover.lift++;
          else if (/transform:[^;]*scale/.test(c)) hover.grow++;
          if (/box-shadow|filter:[^;]*(drop-shadow|brightness)/.test(c)) hover.glow++;
          if (/(^|;\s*)(background|color|border-color)/.test(c)) hover.color++;
          if (/text-decoration|background-size/.test(c)) hover.underline++;
          if (hover.sel.length < 4 && /transform|shadow/.test(c)) hover.sel.push(r.selectorText.slice(0, 60));
        } else if (r.cssRules) walk(r.cssRules);
      }
    }
    for (var si = 0; si < document.styleSheets.length; si++) { try { walk(document.styleSheets[si].cssRules); } catch (e) {} }
    // keyframes actually in use, and what they do
    var used = {}, eases = {}, durs = [];
    for (var i = 0; i < N; i++) {
      var cs = getComputedStyle(all[i]), an = cs.animationName;
      if (an && an !== 'none') an.split(',').forEach(function (n, j) {
        n = n.trim(); var u = used[n] || (used[n] = { n: 0, inf: false, dur: 0, steps: false, tags: {} });
        u.n++; u.tags[all[i].tagName.toLowerCase()] = 1;
        if (/infinite/.test(cs.animationIterationCount)) u.inf = true;
        u.dur = parseFloat((cs.animationDuration.split(',')[j] || cs.animationDuration)) * 1000;
        if (/steps/.test(cs.animationTimingFunction)) u.steps = true;
      });
      var tr = cs.transitionDuration;
      if (tr && tr !== '0s' && /^(A|BUTTON)$/.test(all[i].tagName)) { durs.push(parseFloat(tr) * 1000); var e = cs.transitionTimingFunction.split(',')[0]; eases[e] = (eases[e] || 0) + 1; }
    }
    function kind(txt, u) {
      if (/translateX\(\s*-?(50|100)%/.test(txt) && u.inf) return ['marquee', 'Things slide past in an endless loop (marquee)'];
      if (u.steps && /width/.test(txt)) return ['typewriter', 'Text types itself out (CSS steps)'];
      if (u.steps || (/opacity/.test(txt) && u.inf && u.dur <= 1500)) return ['blink', 'A blinking caret or pulse'];
      if (/blur/.test(txt) && /opacity/.test(txt)) return ['blur-in', 'Things sharpen into view (blur + fade)'];
      if (/opacity:\s*0/.test(txt) && /translate/.test(txt)) return ['fade-up', 'Things fade in while sliding into place'];
      if (/clip-path|inset\(/.test(txt)) return ['wipe', 'Things are revealed by a wipe (clip-path)'];
      if (/rotate\(\s*(360deg|1turn)/.test(txt)) return ['spin', 'Something spins'];
      if (/background-position/.test(txt)) return ['flow', 'A gradient or shine flows across'];
      if (/scale/.test(txt) && u.inf) return ['pulse', 'Something gently pulses'];
      if (/scale/.test(txt)) return ['zoom', 'Things grow into view (scale)'];
      if (/opacity/.test(txt)) return ['fade', 'Things fade in'];
      return ['custom', 'A custom animation'];
    }
    Object.keys(used).forEach(function (n) {
      var u = used[n], k = kind(kf[n] || '', u);
      items.push({ kind: k[0], title: k[1], how: 'CSS @keyframes “' + n + '” on ' + u.n + ' element' + (u.n > 1 ? 's' : '') + ' (' + Object.keys(u.tags).slice(0, 3).join(', ') + '), ' + Math.round(u.dur) + ' ms' + (u.inf ? ', looping' : ''), tech: 'css' });
    });
    // headings split into letters / words (each piece animates on its own)
    var splits = 0;
    for (var i = 0; i < N && splits < 3; i++) {
      var el = all[i], ch = el.children; if (ch.length < 5 || /^(UL|OL|NAV|SELECT|TBODY|TR|svg)$/i.test(el.tagName)) continue;
      var one = 0, words = 0;
      for (var j = 0; j < ch.length; j++) { var t = (ch[j].textContent || '').trim(); if (!ch[j].children.length && t.length === 1) one++; else if (t && !/\s/.test(t) && t.length <= 16) words++; }
      var letters = one / ch.length > 0.7, wsplit = !letters && words / ch.length > 0.8 && /^(H1|H2|H3|P|SPAN|DIV)$/.test(el.tagName) && (el.textContent || '').trim().split(/\s+/).length >= 3;
      if (!letters && !wsplit) continue;
      var a = getComputedStyle(ch[0]), b = getComputedStyle(ch[Math.min(2, ch.length - 1)]);
      var d0 = parseFloat(a.animationDelay) || parseFloat(a.transitionDelay) || 0, d2 = parseFloat(b.animationDelay) || parseFloat(b.transitionDelay) || 0;
      var step = Math.round((d2 - d0) * 1000 / Math.min(2, ch.length - 1)), js = /opacity|transform/.test(ch[0].getAttribute('style') || '');
      var vars = /--(char-)?(index|i)\b/.test((ch[0].getAttribute('style') || '') + ' ' + (ch[1].getAttribute('style') || ''));
      items.push({ kind: letters ? 'split-letters' : 'split-words', title: letters ? 'The heading arrives letter by letter' : 'The heading arrives word by word',
        how: 'The ' + el.tagName.toLowerCase() + ' “' + (el.textContent || '').trim().slice(0, 30) + '” is split into ' + ch.length + (letters ? ' letter' : ' word') + ' pieces' + (step > 0 ? ', each ' + step + ' ms after the last' : '') + (js ? ' — moved by JavaScript' : vars ? ' — staggered with a CSS index variable' : ' — staggered in CSS'),
        tech: js ? 'js' : 'css', step: step > 0 ? step : 35, letters: letters });
      splits++;
    }
    // text that rewrites itself
    TXT.filter(function (r) { return r.n >= 6 && r.el.isConnected && (r.el.textContent || '').trim(); }).sort(function (x, y) { return y.n - x.n; }).slice(0, 2).forEach(function (r) {
      var grow = 0; for (var i = 1; i < r.lens.length; i++) if (r.lens[i] >= r.lens[i - 1]) grow++;
      var typing = grow >= (r.lens.length - 1) * 0.8 && r.lens[r.lens.length - 1] > r.lens[0];
      items.push({ kind: typing ? 'typewriter' : 'scramble', title: typing ? 'Text types itself out' : 'Text scrambles before it settles',
        how: 'JavaScript rewrote “' + (r.el.textContent || '').trim().slice(0, 30) + '” ' + r.n + ' times while the page loaded', tech: 'js', tag: r.el.tagName.toLowerCase() });
    });
    // waiting to reveal on scroll
    var hidden = 0;
    for (var i = 0; i < N; i++) { var rr = all[i].getBoundingClientRect(); if (rr.top > innerHeight && rr.height > 20) { var c2 = getComputedStyle(all[i]); if (c2.opacity === '0' || (c2.transform !== 'none' && /^matrix\(1, 0, 0, 1, 0, [1-9]/.test(c2.transform))) hidden++; } }
    // the page's own code — not Reskin's probe and runners, whose source names every library it looks for
    var code = ''; Array.prototype.forEach.call(document.scripts, function (sc) {
      var t = sc.textContent || '';
      if (/__reskin|readMotion|__rkMount|__rkElem|__rkStudio|__transplant/.test(t)) return;
      if (code.length < 4e6) code += (sc.src || '') + '\n' + t.slice(0, 2e6);
    });
    // libraries announce themselves as globals once loaded (bundled sites hide their names in file names)
    var G = window, glob = [['GSAP', G.gsap || G.TweenMax], ['ScrollTrigger', G.ScrollTrigger], ['Lenis smooth scroll', G.Lenis || G.lenis || document.documentElement.classList.contains('lenis')], ['three.js', G.THREE || G.__THREE__], ['Lottie', G.lottie || G.bodymovin], ['Swiper', G.Swiper], ['AOS', G.AOS], ['Locomotive Scroll', G.LocomotiveScroll || document.querySelector('[data-scroll-container]')], ['Barba page transitions', G.barba], ['Webflow interactions', G.Webflow || document.documentElement.hasAttribute('data-wf-page')]];
    var libs = [];
    [['GSAP', /gsap|TweenMax|ScrollTrigger/], ['Framer Motion', /framer-motion|whileInView|AnimatePresence|useMotionValue/], ['Lenis smooth scroll', /lenis/i], ['AOS', /AOS\.init|data-aos/],
     ['three.js', /THREE\.|WebGLRenderer/], ['Lottie', /lottie|bodymovin/i], ['Typed.js', /new Typed\(/], ['Splitting / SplitText', /Splitting\(|SplitText/], ['Swiper', /swiper/i], ['anime.js', /anime\(\{/]]
      .forEach(function (l) { if (l[1].test(code) || (l[0] === 'AOS' && document.querySelector('[data-aos]'))) libs.push(l[0]); });
    glob.forEach(function (g) { if (g[1] && libs.indexOf(g[0]) < 0 && !(g[0] === 'ScrollTrigger' && libs.indexOf('GSAP') < 0 && !G.gsap)) libs.push(g[0]); });
    if (hidden >= 2 || /IntersectionObserver|whileInView|ScrollTrigger|data-aos/.test(code)) items.push({ kind: 'reveal', title: 'Things fade or slide in as you scroll', how: (hidden ? hidden + ' parts wait off-screen, hidden' : 'Watches the scroll position') + (/IntersectionObserver/.test(code) ? ' (IntersectionObserver)' : '') + (/ScrollTrigger/.test(code) ? ' (GSAP ScrollTrigger)' : ''), tech: 'js' });
    if (document.querySelector('canvas') && document.querySelector('canvas').getBoundingClientRect().width > innerWidth * 0.5) items.push({ kind: 'canvas', title: 'An animated background is drawn live', how: 'A full-width <canvas>' + (/webgl/i.test(code) ? ' using WebGL' : ''), tech: 'js' });
    if (/mousemove|pointermove/.test(code)) items.push({ kind: 'pointer', title: 'Things react to your mouse', how: 'Listens to pointer movement (tilt, follow or spotlight effects)', tech: 'js' });
    if (hover.lift + hover.grow + hover.glow > 0) items.push({ kind: 'hover', title: hover.lift >= hover.grow ? 'Buttons and cards lift when you point at them' : 'Things grow when you point at them', how: (hover.lift + hover.grow) + ' hover rules move or scale things' + (hover.glow ? ', ' + hover.glow + ' add a glow or shadow' : '') + (hover.sel.length ? ' — e.g. ' + hover.sel.join(', ') : ''), tech: 'css' });
    if (getComputedStyle(document.documentElement).scrollBehavior === 'smooth' || libs.indexOf('Lenis smooth scroll') >= 0) items.push({ kind: 'smooth', title: 'Scrolling glides', how: libs.indexOf('Lenis smooth scroll') >= 0 ? 'Lenis smooth-scroll library' : 'CSS scroll-behavior: smooth', tech: 'css' });
    var ease = Object.keys(eases).sort(function (a, b) { return eases[b] - eases[a]; })[0] || null;
    durs.sort(function (a, b) { return a - b; });
    // its WebGL, as watched from its first script (webfx.js): kinds of effect and how it draws, never its code
    var gl = null; try { gl = window.__rkGL ? window.__rkGL() : null; } catch (e) {}
    if (gl && gl.shaders && !items.some(function (x) { return x.kind === 'canvas'; })) items.push({ kind: 'canvas', title: 'A live 3D or shader scene is drawn', how: 'WebGL' + (gl.engine ? ' (' + gl.engine + ')' : ''), tech: 'js' });
    items.forEach(function (x) { if (x.kind === 'canvas' && gl && gl.shaders) x.how += ', ' + gl.shaders + ' shaders' + (gl.passes ? ', ' + gl.passes + ' render passes' : ''); });
    return { gl: gl, items: items, libs: libs, ease: ease, dur: durs.length ? Math.round(durs[durs.length >> 1]) : null, hover: hover.lift ? 'lift' : hover.grow ? 'grow' : hover.glow ? 'glow' : hover.color ? 'color' : null };
  }
  function post(p) { if (sent) return; sent = true; p.__reskin = ID; try { parent.postMessage(p, '*'); } catch (e) {} }
  window.__reskinFail = function (msg) { post({ error: String(msg) }); };
  // What covers the design while it's measured: a loading screen whose script never ran (or never finished), a cookie
  // or consent notice, and words still waiting for a reveal script. Read as they are, the loader's colour becomes the
  // page colour and its "0%" the headline. Set them aside first; menus and dialogs a visitor opens are left alone.
  function setAside() {
    var W = innerWidth, H = innerHeight, D = document;
    function cs(el) { return getComputedStyle(el); }
    function opaque(c) { if (c.backgroundImage && c.backgroundImage !== 'none') return true; var m = /rgba?\(([^)]+)\)/.exec(c.backgroundColor); if (!m) return false; var a = m[1].split(','); return a.length < 4 || +a[3] > 0.5; }
    function hide(el) { el.setAttribute('data-rk-aside', ''); el.style.setProperty('display', 'none', 'important'); }
    var CONSENT = /cookie|consent|gdpr|cmplz|cky-|onetrust|borlabs|cookiebot|termly|iubenda|usercentrics|klaro/i;
    var fixed = D.body ? D.body.querySelectorAll('*') : [];
    for (var i = 0; i < fixed.length && i < 6000; i++) {
      var el = fixed[i]; if (el.hasAttribute('data-rk-aside') || el.closest('[data-rk-aside]')) continue;
      var c = cs(el); if (c.position !== 'fixed' && c.position !== 'sticky' && c.position !== 'absolute') continue;
      if (c.display === 'none' || c.visibility === 'hidden') continue;
      var r = el.getBoundingClientRect(), txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      var tag = (el.id + ' ' + (typeof el.className === 'string' ? el.className : '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase();
      // a loading screen: fixed over (nearly) the whole window, solid, with little more than a word or a number on it
      if (c.position === 'fixed' && r.width >= W * 0.85 && r.height >= H * 0.85 && opaque(c) && txt.length <= 60 && el.querySelectorAll('a[href],button,input,video,iframe').length <= 1
        && (/load|preload|intro|splash|curtain|transition/.test(tag) || /^(loading|\d{1,3}\s*%|[\d\s%]+)/i.test(txt) || !txt)) { hide(el); continue; }
      // a cookie / consent notice
      if (c.position !== 'absolute' && (CONSENT.test(tag) || (/\bcookies?\b/i.test(txt) && txt.length < 900 && el.querySelectorAll('button,a').length >= 1 && r.width * r.height < W * H * 0.6))) { hide(el); continue; }
    }
    // the page was locked while loading (overflow: hidden): free it, so the rest can be scrolled to and measured
    [D.documentElement, D.body].forEach(function (x) { if (x && /hidden|clip/.test(cs(x).overflowY)) x.style.setProperty('overflow', 'visible', 'important'); });
    // words and pictures still invisible, waiting for a reveal on load or on scroll. Only the outermost hidden piece is
    // shown (showing a child of a hidden layer would float it alone over the page), and never a closed layer: a popup,
    // a form, a menu or an overlay the visitor opens
    function hid(x) { var c = cs(x); return +c.opacity < 0.05 || c.visibility === 'hidden'; }
    var all = D.body ? D.body.querySelectorAll('*') : [];
    for (var j = 0; j < all.length && j < 8000; j++) {
      var e = all[j]; if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|svg|path|g|use|defs|OPTION|BR)$/.test(e.tagName)) continue;
      var s = cs(e); if (s.display === 'none' || !hid(e)) continue;
      if (e.parentElement && e.parentElement !== D.body && hid(e.parentElement)) continue;
      if (!(e.textContent || '').trim() && !e.querySelector('img,picture,video') && !/^(IMG|PICTURE|VIDEO|FIGURE)$/.test(e.tagName)) continue;
      if (closedLayer(e, s)) continue;
      var fx = false; for (var x = e.parentElement; x && x !== D.body; x = x.parentElement) if (cs(x).position === 'fixed') { fx = true; break; }
      if (fx) continue;
      e.style.setProperty('opacity', '1', 'important'); e.style.setProperty('visibility', 'visible', 'important');
      if (s.transform !== 'none') e.style.setProperty('transform', 'none', 'important');
    }
  }
  var closedLayer = __rkClosedLayer;
  function collect() { try { setAside(); } catch (e) {} try { post(measure()); } catch (e) { post({ error: 'Could not measure the page: ' + e.message }); } }
  function measure() {
    var W = innerWidth, H = innerHeight;
    var cv = document.createElement('canvas'); cv.width = cv.height = 1;
    var cx = cv.getContext('2d', { willReadFrequently: true }), memo = {};
    function rgb(c) {
      if (!c || c === 'transparent' || c === 'none') return null;
      if (memo[c] !== undefined) return memo[c];
      cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
      var d = cx.getImageData(0, 0, 1, 1).data;
      return (memo[c] = d[3] < 10 ? null : [d[0], d[1], d[2], +(d[3] / 255).toFixed(2)]);
    }
    function key(c) { return c[0] + ',' + c[1] + ',' + c[2]; }
    function chroma(c) { return (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255; }
    function dist(a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); }
    function lum(c) { function f(v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); } return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
    function T() { var m = {}; return { add: function (k, w, v) { if (!m[k]) m[k] = { w: 0, v: v }; m[k].w += w; }, list: function () { return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.w - a.w; }); } }; }
    var cache = new Map();
    function S(el) { var s = cache.get(el); if (!s) { s = getComputedStyle(el); cache.set(el, s); } return s; }
    function box(el) {
      var r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > 4000 || r.right < 0 || r.left > W) return null;
      var s = S(el); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < 0.05) return null; return r;
    }
    function bgOf(el) { while (el && el.nodeType === 1) { var c = rgb(S(el).backgroundColor); if (c && c[3] > 0.5) return c; el = el.parentElement; } return null; }
    function zeroShadow(v) { return !v || v === 'none' || /^(\s*,?\s*rgba\(0, 0, 0, 0\)[^,]*)+$/.test(v); }
    var rootBg = rgb(S(document.body).backgroundColor) || rgb(S(document.documentElement).backgroundColor) || [255, 255, 255, 1];

    // the page colour: sampled down the page, not only in the first window — a full-screen hero (a video, a photo)
    // would otherwise pass for the whole page's colour. The first window still counts most.
    var bgT = T(), y0 = scrollY, docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    for (var sy = 0, pass = 0; pass < 5 && (pass === 0 || sy < docH - H * 0.5); pass++, sy += H) {
      if (pass) { scrollTo(0, sy); if (Math.abs(scrollY - sy) > H * 0.5) break; }
      for (var i = 0; i < 8; i++) for (var j = 0; j < 6; j++) {
        var pe = document.elementFromPoint(W * (i + .5) / 8, H * (j + .5) / 6);
        if (pass && pe && pe !== document.body && pe !== document.documentElement) { var fp = false; for (var fe = pe; fe && fe !== document.body; fe = fe.parentElement) if (S(fe).position === 'fixed') { fp = true; break; } if (fp) continue; }
        var pc = (pe && bgOf(pe)) || rootBg; bgT.add(key(pc), pass ? 1 : 1.25, pc);
      }
    }
    if (scrollY !== y0) scrollTo(0, y0);
    var bgs = bgT.list(), bg = bgs[0].v, surface = null;
    for (var k = 1; k < bgs.length; k++) if (dist(bgs[k].v, bg) > 6 && bgs[k].w >= 3) { surface = bgs[k].v; break; }

    var els = Array.prototype.slice.call(document.body.getElementsByTagName('*'), 0, 8000);
    var SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|svg|path|g|circle|rect|line|polyline|polygon|defs|use|OPTION|BR|LINK|META)$/;
    var txtT = T(), fontT = T(), accT = T(), borderT = T(), cardT = T(), heads = [], btns = [];
    els.forEach(function (el) {
      if (SKIP.test(el.tagName)) return;
      var r = box(el); if (!r) return;
      var s = S(el), tag = el.tagName;
      var own = ''; for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) own += n.nodeValue;
      own = own.replace(/\s+/g, ' ').trim();
      var fs = parseFloat(s.fontSize);
      if (own) {
        var tc = rgb(s.color);
        if (tc) { txtT.add(key(tc), own.length, tc); if (chroma(tc) > 0.28 && own.length < 60) accT.add(key(tc), 4 * chroma(tc) * Math.min(own.length, 20), tc); }
        if (fs >= 12 && fs <= 20) fontT.add(s.fontFamily, own.length, s.fontFamily);
        if (own.length >= 2 && own.length <= 140 && tag !== 'CODE' && !/mono/i.test(s.fontFamily)) heads.push({ fs: fs, s: s, tag: tag });
      }
      var b = rgb(s.backgroundColor), area = r.width * r.height;
      var btn = tag === 'BUTTON' || el.getAttribute('role') === 'button' || (tag === 'INPUT' && /submit|button/.test(el.type)) || (tag === 'A' && b && b[3] > 0.5 && r.height < 70);
      if (b && b[3] > 0.5 && dist(b, bg) > 30 && area < W * H * 0.4) { var ch = chroma(b); if (ch > 0.2) accT.add(key(b), ch * Math.sqrt(area) * (btn ? 4 : 1), b); }
      if (btn && r.width < 480 && r.height >= 24 && r.height < 80 && (el.textContent || '').trim()) btns.push({ s: s, r: r, b: b && b[3] > 0.5 ? b : null });
      var bw = parseFloat(s.borderTopWidth) || 0, bc = bw ? rgb(s.borderTopColor) : null;
      if (bc && bc[3] > 0.08 && bw < 6) borderT.add(key(bc), 1, bc);
      if (/^(DIV|SECTION|ARTICLE|LI|ASIDE|FORM|A)$/.test(tag) && r.width >= 140 && r.height >= 60 && r.width <= W * 0.85 && r.height <= 1200) {
        var shadow = !zeroShadow(s.boxShadow);
        var pb = el.parentElement ? bgOf(el.parentElement) : bg;
        var ownBg = b && b[3] > 0.3 && pb && dist(b, pb) > 8;
        var hasBorder = bc && bc[3] > 0.08 && (parseFloat(s.borderBottomWidth) || 0) > 0 && (parseFloat(s.borderLeftWidth) || 0) > 0;
        if ((hasBorder || shadow || ownBg) && (el.textContent || '').trim().length > 2) {
          var rad = parseFloat(s.borderTopLeftRadius) || 0;
          var sig = [Math.round(rad), hasBorder ? bw + '/' + key(bc) : '-', ownBg ? key(b) : '-', shadow ? s.boxShadow : '-'].join('|');
          cardT.add(sig, 1 + Math.min(area / 40000, 4), { radius: rad, bw: hasBorder ? bw : 0, border: hasBorder ? bc : null, bg: ownBg ? b : null, shadow: shadow ? s.boxShadow : 'none' });
        }
      }
    });

    // no readable surface at all (e.g. a full-screen video) -> trust the page's colour scheme
    var root = document.documentElement, darkHint = /\bdark\b/.test(root.className) || /dark/.test(S(root).colorScheme || '');
    if (bgs.length === 1 && !rgb(S(document.body).backgroundColor) && !rgb(S(root).backgroundColor) && darkHint) bg = [10, 10, 10, 1];
    // main text = the highest-contrast colour among the frequently used ones (not just the most frequent grey)
    var txts = txtT.list(), text = null, muted = null, topW = txts.length ? txts[0].w : 0;
    txts.forEach(function (t) { if (t.w >= topW * 0.2 && contrast(t.v, bg) >= 4.5 && chroma(t.v) < 0.25 && (!text || contrast(t.v, bg) > contrast(text, bg))) text = t.v; });
    if (!text) for (var a = 0; a < txts.length; a++) if (contrast(txts[a].v, bg) >= 4) { text = txts[a].v; break; }
    if (!text) text = lum(bg) > .4 ? [17, 17, 17, 1] : [240, 240, 240, 1];
    for (var a2 = 0; a2 < txts.length; a2++) { var tv = txts[a2].v, cc = contrast(tv, bg); if (dist(tv, text) > 24 && cc >= 1.8 && cc < contrast(text, bg) && chroma(tv) < 0.25) { muted = tv; break; } }

    heads.sort(function (x, y) { return y.fs - x.fs; });
    var top1 = heads[0], real = heads.filter(function (h) { return /^H[1-3]$/.test(h.tag); });
    var head = real.length && top1 && real[0].fs >= top1.fs * 0.6 ? real[0] : top1;

    var accs = accT.list(), palette = [];
    accs.forEach(function (x) { if (palette.length < 6 && palette.every(function (p) { return dist(p, x.v) > 60; })) palette.push(x.v); });
    var accent = palette[0] || null;

    var pick = null;
    btns.forEach(function (x) { if (!x.b || dist(x.b, bg) < 30) return; var sc = x.r.width * x.r.height + (accent && dist(x.b, accent) < 40 ? 1e6 : 0); if (!pick || sc > pick.sc) pick = { x: x, sc: sc }; });
    if (!pick && btns.length) pick = { x: btns[0] };
    var btn = null;
    if (pick) {
      var bs = pick.x.s, brad = parseFloat(bs.borderTopLeftRadius) || 0;
      btn = { bg: pick.x.b, text: rgb(bs.color), radius: brad >= pick.x.r.height / 2 - 1 ? 999 : brad, weight: bs.fontWeight, transform: bs.textTransform, ls: bs.letterSpacing,
        shadow: zeroShadow(bs.boxShadow) ? 'none' : bs.boxShadow, bw: parseFloat(bs.borderTopWidth) || 0, border: rgb(bs.borderTopColor), padX: parseFloat(bs.paddingLeft) || 0, padY: parseFloat(bs.paddingTop) || 0, fs: parseFloat(bs.fontSize) };
    }

    var side = null, topbar = null;
    for (var q = 0; q < els.length && (!side || !topbar); q++) {
      var e = els[q]; if (SKIP.test(e.tagName)) continue;
      var rr = e.getBoundingClientRect(); if (rr.width < 2) continue;
      if (!side && rr.left <= 4 && rr.top <= 90 && rr.height >= H * 0.6 && rr.width >= 56 && rr.width <= 360 && e.querySelectorAll('a,button,[role=link],[role=menuitem],li').length >= 4) side = e;
      if (!topbar && rr.top <= 4 && rr.width >= W * 0.6 && rr.height >= 40 && rr.height <= 120 && e.querySelectorAll('a,button').length >= 2) topbar = e;
    }
    function areaTokens(e) {
      if (!e) return null;
      var tt = T(); Array.prototype.forEach.call(e.querySelectorAll('a,span,button,li'), function (x) { var c = rgb(S(x).color); if (c && (x.textContent || '').trim()) tt.add(key(c), 1, c); });
      var r = e.getBoundingClientRect(), abg = bgOf(e) || bg, atx = tt.list()[0] ? tt.list()[0].v : text;
      // a see-through bar laid over a dark hero (white links on a video): its colour is what's under it, not the page's
      if (contrast(atx, abg) < 2.5) {
        var was = e.style.getPropertyValue('visibility'), under = null;
        e.style.setProperty('visibility', 'hidden', 'important');
        try { under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); } finally { if (was) e.style.setProperty('visibility', was); else e.style.removeProperty('visibility'); }
        var ub = under && bgOf(under);
        if (ub && contrast(atx, ub) >= 2.5) abg = ub; else { abg = bg; atx = text; }
      }
      return { bg: abg, text: atx, width: Math.round(r.width) };
    }

    var bodyFont = fontT.list()[0] ? fontT.list()[0].v : S(document.body).fontFamily;
    var headFont = head ? head.s.fontFamily : bodyFont;
    var fams = {};
    [headFont, bodyFont].join(',').split(',').forEach(function (f) { f = f.trim().replace(/^["']|["']$/g, '').toLowerCase(); if (f) fams[f] = 1; });
    var faces = [], size = 0, links = [];
    function walk(rules) {
      for (var i = 0; i < rules.length; i++) {
        var rule = rules[i];
        if (rule.type === 5) { var fam = (rule.style.getPropertyValue('font-family') || '').trim().replace(/^["']|["']$/g, '').toLowerCase(); if (fams[fam] && size < 1.5e6) { faces.push(rule.cssText); size += rule.cssText.length; } }
        else if (rule.type === 3 && /fonts\.googleapis/.test(rule.href)) links.push(rule.href);
        else if (rule.cssRules) walk(rule.cssRules);
      }
    }
    for (var si = 0; si < document.styleSheets.length; si++) { try { walk(document.styleSheets[si].cssRules); } catch (e) {} }
    Array.prototype.forEach.call(document.querySelectorAll('link[href*="fonts.googleapis.com/css"]'), function (l) { links.push(l.href); });

    var bi = S(document.body).backgroundImage, bodyBg = /gradient/.test(bi) ? bi : null;
    // a texture laid over the whole page (a honeycomb, dots, a grid): a small repeating tile on the page or on a layer
    // covering it, its ::before/::after too. Photos and one-off pictures don't count.
    var texture = (function () {
      var cand = [document.documentElement, document.body], lim = Math.min(els.length, 600);
      for (var i = 0; i < lim; i++) { var r0 = els[i].getBoundingClientRect(); if (r0.width >= W * 0.8 && r0.height >= H * 0.5 && r0.top < H) cand.push(els[i]); }
      for (var j = 0; j < cand.length; j++) {
        var parts = [null, '::before', '::after'];
        for (var k = 0; k < parts.length; k++) {
          var c = getComputedStyle(cand[j], parts[k]), img = c.backgroundImage;
          if (!img || img === 'none' || /gradient/.test(img) && !/repeating/.test(img) || c.backgroundRepeat === 'no-repeat') continue;
          var sz = c.backgroundSize, tile = /^(\d+(\.\d+)?)px/.exec(sz), small = tile && +tile[1] <= 240;
          if (!/data:image\/svg|repeating-/.test(img) && !small) continue;
          if (parts[k] && (c.content === 'none' || c.display === 'none')) continue;
          return { img: img, size: sz === 'auto' ? 'auto' : sz, opacity: +c.opacity < 1 ? +(+c.opacity).toFixed(2) : 1 };
        }
      }
      return null;
    })();
    // the shape pictures are cut to (a hexagon, a circle, an arch): the clip-path or round corners on the main images
    var imgShape = (function () {
      var imgs = Array.prototype.filter.call(document.images, function (im) { var r = im.getBoundingClientRect(); return r.width >= 120 && r.height >= 120; });
      var shapes = {};
      imgs.forEach(function (im) {
        for (var x = im, d = 0; x && d < 3; x = x.parentElement, d++) {
          var c = S(x), cp = c.clipPath;
          if (cp && cp !== 'none' && /polygon|circle|ellipse|path/.test(cp)) { shapes[cp] = (shapes[cp] || 0) + 1; break; }
          var r = x.getBoundingClientRect(); if (parseFloat(c.borderTopLeftRadius) >= Math.min(r.width, r.height) / 2 - 1 && Math.abs(r.width - r.height) < 4) { shapes['circle(50%)'] = (shapes['circle(50%)'] || 0) + 1; break; }
        }
      });
      var best = Object.keys(shapes).sort(function (a, b) { return shapes[b] - shapes[a]; })[0];
      return best && shapes[best] >= 1 ? best : null;
    })();
    // the hero: headline beside its main picture (split) or stacked
    var heroSplit = (function () {
      var h1 = document.querySelector('h1'); if (!h1) return null;
      var hr = h1.getBoundingClientRect(); if (hr.top > H) return null;
      var pics = Array.prototype.filter.call(document.querySelectorAll('img,video,canvas,svg'), function (m) { var r = m.getBoundingClientRect(); return r.width >= W * 0.18 && r.height >= 160 && r.top < H && r.bottom > hr.top; });
      return pics.some(function (m) { var r = m.getBoundingClientRect(); return r.left > hr.right - 20 || r.right < hr.left + 20; });
    })();
    var card = cardT.list()[0] ? cardT.list()[0].v : null;
    var clone = document.body.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll('script,style,noscript,template'), function (n) { n.remove(); });
    var html = clone.innerHTML; if (html.length > 3e6) html = html.slice(0, 3e6);
    var hs = head ? head.s : null;
    return {
      title: document.title, html: html,
      tokens: {
        bg: bg, surface: surface, text: text, muted: muted, accent: accent, palette: palette, btn: btn, card: card,
        border: borderT.list()[0] ? borderT.list()[0].v : null,
        headFont: headFont, headWeight: hs ? hs.fontWeight : '700', headSize: head ? head.fs : 32,
        headLs: hs && hs.letterSpacing !== 'normal' ? +(parseFloat(hs.letterSpacing) / head.fs).toFixed(3) : 0,
        headCaps: hs ? hs.textTransform === 'uppercase' : false,
        bodyFont: bodyFont, side: areaTokens(side), topbar: areaTokens(topbar), bodyBg: bodyBg, texture: texture, imgShape: imgShape, heroSplit: heroSplit,
        faces: faces.join('\n'), fontLinks: links,
        motion: (function () { try { return readMotion(); } catch (e) { return { items: [], libs: [], error: e.message }; } })()
      }
    };
  }
  function start() {
    var t0 = Date.now(), last = -1, stable = 0;
    (function tick() {
      if (sent) return;
      var n = document.body ? document.body.getElementsByTagName('*').length * 7 + (document.body.innerText || '').length : 0;
      if (n === last && n > 5) stable++; else stable = 0; last = n;
      if (stable >= 3 || Date.now() - t0 > MAX) collect(); else setTimeout(tick, 250);
    })();
  }
  window.__reskinStart = start;
  if (AUTO) {
    if (document.readyState === 'complete') setTimeout(start, 200); else addEventListener('load', function () { setTimeout(start, 200); });
    setTimeout(function () { if (!sent) start(); }, 3500);
  }
}

// ---- React / TSX inside the sandbox -------------------------------------------------
// Stand-ins for imports: used for local files ("@/components/ui/button", "./Hero") and as a
// full fallback when real npm packages can't be loaded.
function __shims(R) {
  var h = R.createElement;
  var join = function () {
    var out = [];
    (function add(a) { if (!a) return; if (typeof a === 'string' || typeof a === 'number') out.push(a); else if (Array.isArray(a)) a.forEach(add); else if (typeof a === 'object') for (var k in a) if (a[k]) out.push(k); })(Array.prototype.slice.call(arguments));
    return out.join(' ');
  };
  // like tailwind-merge: later classes win over conflicting earlier ones (uses the real one when it loaded)
  var merge = function () { var s = join.apply(null, arguments); return window.__twMerge ? window.__twMerge(s) : s; };
  var cva = function (base, cfg) { cfg = cfg || {}; return function (p) { p = p || {}; var v = cfg.variants || {}, d = cfg.defaultVariants || {}, cls = [base]; for (var k in v) { var val = p[k] != null ? p[k] : d[k]; if (val != null && v[k][val]) cls.push(v[k][val]); } cls.push(p.className, p['class']); return join(cls); }; };
  var stub = function () { var f = function () { return stub(); }; return new Proxy(f, { get: function (t, k) { if (k === Symbol.toPrimitive) return function () { return ''; }; if (k === 'then' || k === '$$typeof' || k === 'current' || k === Symbol.iterator) return undefined; if (k === 'length') return 0; return stub(); } }); };
  var ALLOWED = /^(className|style|href|src|alt|placeholder|type|defaultValue|id|role|title|htmlFor|name|defaultChecked|disabled|colSpan|rowSpan|target|rel|width|height|onClick|onChange|onSubmit|rows|cols|min|max|step|tabIndex|dangerouslySetInnerHTML)$|^(aria|data)-/;
  var cleanP = function (p) {
    var o = {}; for (var k in p) if (ALLOWED.test(k)) o[k] = p[k];
    if (p.value !== undefined && typeof p.value !== 'object' && typeof p.value !== 'function') o.defaultValue = p.value;
    if (p.checked !== undefined) o.defaultChecked = !!p.checked;
    if (p['class'] && !o.className) o.className = p['class'];
    if (o.style && typeof o.style !== 'object') delete o.style;
    return o;
  };
  var domComp = function (tag) {
    return function (p) {
      p = p || {}; var props = cleanP(p);
      if (/^(img|input|hr|br)$/.test(tag)) return tag === 'img' && !props.src ? null : h(tag, props);
      return h(tag, props, p.children);
    };
  };
  var MAP = [[/^Table$/, 'table'], [/TableHeader$/, 'thead'], [/TableBody$/, 'tbody'], [/TableFooter$/, 'tfoot'], [/TableRow$/, 'tr'], [/TableHead$/, 'th'], [/TableCell$/, 'td'], [/TableCaption$/, 'caption'],
    [/Title$/, 'h3'], [/(Description|Paragraph|Text)$/, 'p'], [/(Trigger|Button|Action|Cancel|Close|Toggle|Submit)$/, 'button'],
    [/(Image|Img)$/, 'img'], [/(Link|Anchor)$/, 'a'], [/Label$/, 'label'], [/(Separator|Divider)$/, 'hr'], [/Input$/, 'input'], [/Textarea$/, 'textarea'],
    [/(Badge|Fallback|Value|Kbd|Avatar|Checkbox|Switch|RadioGroupItem)$/, 'span'], [/^(Nav|NavigationMenu|Navbar|NavBar|Menubar)$/, 'nav'], [/^(SiteHeader|TopBar|Topbar)$/, 'header'],
    [/^(Site)?Footer$/, 'footer'], [/Section$/, 'section'], [/^(Sidebar|Aside)$/, 'aside']];
  var tagFor = function (n) { for (var i = 0; i < MAP.length; i++) if (MAP[i][0].test(n)) return MAP[i][1]; return 'div'; };
  var cache = {};
  var comp = function (name, mod) {
    var ck = mod + '|' + name; if (cache[ck]) return cache[ck];
    var C, closed = /(dialog|popover|tooltip|dropdown|hover-?card|context-?menu|select|menubar|toast|sheet|drawer|command)/i.test(mod + ' ' + name);
    if (/^(Portal|Overlay|Backdrop|Arrow|ScrollUpButton|ScrollDownButton|Thumb|Indicator|Toaster|Sonner)$/.test(name) || (closed && /(Content|Overlay|Portal|Viewport)$/.test(name))) C = function () { return null; };
    else if (/(Provider|Presence|Slot|Suspense|Fragment|AnimatePresence|LayoutGroup|MotionConfig)$/.test(name)) C = function (p) { return p && p.children !== undefined ? p.children : null; };
    else {
      var tag = tagFor(name);
      C = function (p) {
        p = p || {};
        if (p.asChild && R.isValidElement(p.children)) return R.cloneElement(p.children, { className: join(p.className, p.children.props.className) });
        var props = cleanP(p);
        if (/^(img|input|hr)$/.test(tag)) return tag === 'img' && !props.src ? null : h(tag, props);
        var kids = p.children; if (kids === undefined && /Value$/.test(name) && p.placeholder) kids = p.placeholder;
        if (tag === 'button' && !props.type) props.type = 'button';
        return h(tag, props, kids);
      };
    }
    C.displayName = name; return (cache[ck] = C);
  };
  var wrap = function (C, base) {
    return R.forwardRef(function (p, ref) {
      p = p || {};
      if (p.asChild && R.isValidElement(p.children) && typeof C === 'string') return R.cloneElement(p.children, { className: join(base, p.className, p.children.props.className) });
      var o = Object.assign({}, p, { ref: ref, className: merge(base, p.className) });
      if (typeof C === 'string') delete o.asChild;
      return h(C, o);
    });
  };
  // shadcn/ui look-alikes (same class names as the real ones)
  var BTN_V = { 'default': 'bg-primary text-primary-foreground hover:bg-primary/90', destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90', outline: 'border border-input bg-background hover:bg-accent hover:text-accent-foreground', secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80', ghost: 'hover:bg-accent hover:text-accent-foreground', link: 'text-primary underline-offset-4 hover:underline' };
  var BTN_S = { 'default': 'h-10 px-4 py-2', sm: 'h-9 rounded-md px-3', lg: 'h-11 rounded-md px-8', icon: 'h-10 w-10' };
  var Button = R.forwardRef(function (p, ref) {
    var cls = merge('inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50', BTN_V[p.variant] || BTN_V['default'], BTN_S[p.size] || BTN_S['default'], p.className);
    if (p.asChild && R.isValidElement(p.children)) return R.cloneElement(p.children, { className: join(cls, p.children.props.className) });
    var o = Object.assign({}, p, { ref: ref, className: cls }); delete o.variant; delete o.size; delete o.asChild;
    return h('button', o);
  });
  var BADGE_V = { 'default': 'border-transparent bg-primary text-primary-foreground', secondary: 'border-transparent bg-secondary text-secondary-foreground', destructive: 'border-transparent bg-destructive text-destructive-foreground', outline: 'text-foreground' };
  var Badge = function (p) { var o = Object.assign({}, p, { className: merge('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors', BADGE_V[p.variant] || BADGE_V['default'], p.className) }); delete o.variant; return h('div', o); };
  var UI = {
    Button: Button, Badge: Badge, buttonVariants: function (p) { p = p || {}; return join(BTN_V[p.variant] || BTN_V['default'], BTN_S[p.size] || BTN_S['default'], p.className); },
    Card: wrap('div', 'rounded-lg border bg-card text-card-foreground shadow-sm'),
    CardHeader: wrap('div', 'flex flex-col space-y-1.5 p-6'),
    CardTitle: wrap('h3', 'text-2xl font-semibold leading-none tracking-tight'),
    CardDescription: wrap('p', 'text-sm text-muted-foreground'),
    CardContent: wrap('div', 'p-6 pt-0'),
    CardFooter: wrap('div', 'flex items-center p-6 pt-0'),
    Input: wrap('input', 'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground'),
    Textarea: wrap('textarea', 'flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground'),
    Label: wrap('label', 'text-sm font-medium leading-none'),
    Separator: wrap('div', 'shrink-0 bg-border h-[1px] w-full'),
    Skeleton: wrap('div', 'animate-pulse rounded-md bg-muted'),
    Avatar: wrap('span', 'relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full'),
    AvatarImage: wrap('img', 'aspect-square h-full w-full'),
    AvatarFallback: wrap('span', 'flex h-full w-full items-center justify-center rounded-full bg-muted'),
  };
  var Icon = function (p) { p = p || {}; var s = p.size || 20; return h('svg', { className: p.className, width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true }, h('circle', { cx: 12, cy: 12, r: 8 })); };
  var pass = function (p) { return p && p.children !== undefined ? p.children : null; };
  var motion = new Proxy(function (C) { return C; }, { get: function (t, tag) { return typeof tag === 'string' ? domComp(tag) : undefined; } });
  var cap = function (s) { return s.replace(/(^|[-_])(\w)/g, function (a, b, c) { return c.toUpperCase(); }); };
  var load = function (spec) {
    if (spec === 'react') return R;
    if (/^react-dom(\/client)?$/.test(spec)) return window.ReactDOM;
    if (/\.(css|scss|sass|less|svg|png|jpe?g|gif|webp|avif|mp4|webm|json|glsl|frag|vert)$/.test(spec)) return { __esModule: true, 'default': '' };
    if (/^(clsx|classnames|tailwind-merge|class-variance-authority)$/.test(spec) || /(^|\/)utils$/.test(spec)) return { __esModule: true, 'default': join, clsx: join, cn: merge, twMerge: merge, cva: cva, cx: join };
    if (/lucide|react-icons|heroicons|tabler|phosphor|radix-ui\/react-icons|iconify|@mui\/icons|feather/.test(spec)) return new Proxy({ __esModule: true }, { get: function (t, k) { return k === '__esModule' ? true : Icon; } });
    if (/framer-motion|^motion(\/react)?$/.test(spec)) return new Proxy({ __esModule: true }, { get: function (t, k) { if (k === '__esModule') return true; if (k === 'motion' || k === 'm') return motion; if (typeof k !== 'string') return undefined; if (/^[A-Z]/.test(k)) return pass; return function () { return stub(); }; } });
    if (spec === 'next/link') return { __esModule: true, 'default': domComp('a') };
    if (spec === 'next/image') return { __esModule: true, 'default': domComp('img') };
    var isUi = /(^|\/)ui\//.test(spec);
    var base = spec.split('/').pop().replace(/^react-/, '');
    return new Proxy({ __esModule: true }, { get: function (t, k) {
      if (k === '__esModule') return true; if (typeof k !== 'string') return undefined;
      if (isUi && UI[k]) return UI[k];
      if (k === 'default') return comp(cap(base), spec);
      if (/^[a-z]/.test(k)) return function () { return stub(); };
      return comp(k, spec);
    } });
  };
  var get = function (spec, name) { var m = load(spec); return name === 'default' ? (m['default'] !== undefined ? m['default'] : m) : m[name]; };
  return { h: h, join: merge, wrap: wrap, load: load, get: get, UI: UI };
}

// Mounts the component's default export (or first component export).
function __rkMount(mod, onEmpty) {
  var R = window.React, root = document.getElementById('root');
  var C = mod && mod['default'], P = {}, M = window.__RK_MOUNT, wrap = false;
  var isComp = function (x) { return typeof x === 'function' || (x && typeof x === 'object' && x.$$typeof); };   // forwardRef / memo are objects
  if (!isComp(C) && mod) { C = null; for (var k in mod) if (isComp(mod[k]) && /^[A-Z]/.test(k)) { C = mod[k]; break; } }
  // component settings: show the chosen component itself, with the chosen props, centred
  if (M && mod) {
    var pick = isComp(mod[M.name]) ? mod[M.name] : mod['default'] && (mod['default'].name === M.name || mod['default'].displayName === M.name) ? mod['default'] : null;
    if (pick) { C = pick; P = M.props || {}; wrap = true; }
  }
  if (C && !root.children.length) {
    var EB = function (p) { R.Component.call(this, p); this.state = { e: null }; };
    EB.prototype = Object.create(R.Component.prototype);
    EB.getDerivedStateFromError = function (e) { window.__reskinErr = e && e.message; return { e: e }; };
    EB.prototype.render = function () { return this.state.e ? null : this.props.children; };
    var el = R.createElement(C, P);
    if (wrap) el = R.createElement('div', { style: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, boxSizing: 'border-box' } }, el);
    window.ReactDOM.createRoot(root).render(R.createElement(EB, null, el));
  }
  setTimeout(function () {
    var empty = !root.innerHTML.trim() && !document.body.innerText.trim();
    if (empty && onEmpty) return onEmpty();
    window.__rkMounted = true;
    if (empty) return window.__reskinFail && window.__reskinFail(window.__reskinErr ? 'The component crashed while rendering: ' + window.__reskinErr : 'The component rendered nothing.');
    if (window.__reskinStart) window.__reskinStart();
  }, 900);
}

// Fallback: every import is a stand-in (always works offline, no real behaviour).
function __runner() {
  try {
    var old = document.getElementById('root'), fresh = document.createElement('div'); fresh.id = 'root'; old.replaceWith(fresh);
    var K = __shims(window.React);
    // inspecting: tag the parts here too (same source, same numbers), or a component that fell back to stand-ins has nothing to click
    var plugins = ['transform-modules-commonjs']; if (window.__RK_INSPECT && window.__rkTagPlugin) plugins.unshift(window.__rkTagPlugin);
    var out = Babel.transform(window.__CODE__, { filename: 'Component.tsx', presets: [['typescript', { isTSX: true, allExtensions: true }], ['react', { runtime: 'classic' }]], plugins: plugins }).code;
    var module = { exports: {} };
    (new Function('require', 'module', 'exports', 'React', out))(K.load, module, module.exports, window.React);
    __rkMount(module.exports, null);
  } catch (e) { if (window.__reskinFail) window.__reskinFail('Could not compile the component: ' + String(e.message || e).split('\n')[0]); }
}

/* ---- click-to-edit: every element knows where it comes from in the code ----
   Inspect mode only. Each JSX element gets a number in source order (data-rk-part; data-rk-use on a component
   usage like <Button>, which passes it through to the DOM). The part map says, per number, where in the source its
   classes, inline style, words and literal values are, so the app can change the code itself. Built fresh on every
   compile, so it never goes stale. */
function __rkTagPlugin(babel) {
  var t = babel.types, MAP = window.__RK_MAP = [], n = 0;
  var COLOR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla|oklch)\(.*\))$/i;
  function rng(x) { return x && x.start != null ? { s: x.start, e: x.end } : null; }
  function str(x) { return x && x.type === 'StringLiteral' ? x : x && x.type === 'TemplateLiteral' && !x.expressions.length ? x : null; }
  function attr(node, name) { for (var i = 0; i < node.attributes.length; i++) { var a = node.attributes[i]; if (a.type === 'JSXAttribute' && a.name && a.name.name === name) return a; } return null; }
  function val(a) { return !a || !a.value ? null : a.value.type === 'JSXExpressionContainer' ? a.value.expression : a.value; }
  function classes(a) {
    var v = val(a); if (!v) return null;
    var s = str(v); if (s) return { s: s.start + 1, e: s.end - 1, v: s.type === 'StringLiteral' ? s.value : s.quasis[0].value.raw };
    if (v.type === 'CallExpression' && v.arguments.length && (s = str(v.arguments[0]))) return { s: s.start + 1, e: s.end - 1, v: s.type === 'StringLiteral' ? s.value : s.quasis[0].value.raw, via: (v.callee.name || 'fn') };
    return { dynamic: true };
  }
  function lits(node, path, out, depth) {
    if (!node || depth > 3 || out.length > 24) return;
    if (node.type === 'NumericLiteral') out.push({ path: path, s: node.start, e: node.end, raw: String(node.value), kind: 'num' });
    else if (node.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'NumericLiteral') out.push({ path: path, s: node.start, e: node.end, raw: '-' + node.argument.value, kind: 'num' });
    else if (node.type === 'StringLiteral' && COLOR.test(node.value.trim())) out.push({ path: path, s: node.start + 1, e: node.end - 1, raw: node.value, kind: 'color' });
    else if (node.type === 'ObjectExpression') node.properties.forEach(function (p) { if (p.type === 'ObjectProperty' && !p.computed) lits(p.value, path + '.' + (p.key.name || p.key.value), out, depth + 1); });
    else if (node.type === 'ArrayExpression') node.elements.forEach(function (x, i) { lits(x, path + '[' + i + ']', out, depth + 1); });
  }
  function owner(p) {
    for (var q = p; q; q = q.parentPath) {
      if (q.isFunctionDeclaration() && q.node.id) return q.node.id.name;
      if (q.isVariableDeclarator() && q.node.id && q.node.id.name && /^[A-Z]/.test(q.node.id.name)) return q.node.id.name;
    }
    return '';
  }
  function inLoop(p) { for (var q = p; q; q = q.parentPath) { if (q.isCallExpression() && q.node.callee.property && /^(map|flatMap)$/.test(q.node.callee.property.name)) return true; if (q.isFunctionDeclaration()) return false; } return false; }
  // Words can be written anywhere: in a list, a setting, a default, createElement(…). Each place is noted, with what it's for:
  // 'text' may be what's shown, 'ref' compares or looks it up (useState("Home"), tab === "Home"), so it has to stay the same.
  var WORDS = window.__RK_WORDS = [], NOT_WORDS = /^(className|class|key|id|href|src|srcSet|to|type|role|rel|target|style|variant|size|color|icon|htmlFor|data-.*|on[A-Z].*)$/;
  function word(x, v, s, e, k, role, data) { v = (v || '').trim().replace(/\s+/g, ' '); if (v && v.length < 400 && s != null && WORDS.length < 5000) WORDS.push({ v: v, s: s, e: e, k: k, role: role, data: !!data }); }
  function written(q) {
    var x = q.node, p = q.parentPath, v = x.type === 'TemplateLiteral' ? x.quasis[0].value.cooked : x.value, key = p.node.key;
    if (x.type === 'TemplateLiteral' && x.expressions.length) return;
    if (/^(Import|Export|Directive|TS)/.test(p.node.type) || p.isTaggedTemplateExpression()) return;
    if (p.isJSXAttribute()) return NOT_WORDS.test(p.node.name.name || '') ? null : word(x, v, x.start + 1, x.end - 1, 'attr', 'text');
    var js = function (role, data) { word(x, v, x.start + 1, x.end - 1, 'js', role, data); };
    if (p.isJSXExpressionContainer()) return p.parentPath.isJSXAttribute() && NOT_WORDS.test(p.parentPath.node.name.name || '') ? null : js('text');
    if (p.isObjectProperty()) return key === x && !p.node.computed ? null : NOT_WORDS.test((key && (key.name || key.value)) || '') ? null : js('text', true);
    if (p.isBinaryExpression() || p.isSwitchCase() || p.isMemberExpression()) return js('ref');
    if (p.isCallExpression()) {
      var f = p.node.callee, fn = f.name || (f.property && f.property.name) || '';
      return /^(createElement|h)$/.test(fn) ? (p.node.arguments.indexOf(x) > 1 ? js('text') : null) : js('ref');
    }
    js('text', true);
  }
  return { visitor: { Program: {
    enter: function (p) { p.traverse({ StringLiteral: written, TemplateLiteral: written, JSXText: function (q) {
      var x = q.node, lead = x.value.match(/^\s*/)[0].length, trail = x.value.match(/\s*$/)[0].length;
      if (x.value.trim() && x.end - x.start === x.value.length) word(x, x.value, x.start + lead, x.end - trail, 'jsx', 'text');
    } }); },
    exit: function () { window.__RK_DONE = true; },   // even when no part could be numbered
  }, JSXOpeningElement: function (p) {
    var node = p.node, nm = node.name;
    if (node.start == null || attr(node, 'data-rk-part') || attr(node, 'data-rk-def')) return;
    var tag = nm.type === 'JSXIdentifier' ? nm.name : nm.type === 'JSXMemberExpression' ? (nm.object.name || '') + '.' + nm.property.name : '';
    if (!tag || tag === 'Fragment' || /\.Fragment$/.test(tag)) return;
    var use = /^[A-Z]/.test(tag) || tag.indexOf('.') > 0, id = n++;
    var st = val(attr(node, 'style')), entry = { n: id, tag: tag, use: use, s: node.start, e: node.end, at: nm.end, comp: owner(p), loop: inLoop(p) };
    var hint = ['aria-label', 'title', 'alt', 'placeholder', 'id', 'role'].map(function (k) { var v = val(attr(node, k)); return v && v.type === 'StringLiteral' ? v.value : ''; }).filter(Boolean)[0];
    if (hint) entry.hint = hint;
    var ca = attr(node, 'className') || attr(node, 'class'); if (ca) entry.cls = classes(ca);
    // a picture's address, when it's written in the code: it can be swapped for another picture
    if (tag === 'img') { var sv = str(val(attr(node, 'src'))); if (sv) entry.src = { s: sv.start + 1, e: sv.end - 1, v: sv.type === 'StringLiteral' ? sv.value : sv.quasis[0].value.raw }; }
    if (st && st.type === 'ObjectExpression') entry.style = { s: st.start, e: st.end, props: st.properties.filter(function (x) { return x.type === 'ObjectProperty' && !x.computed; }).map(function (x) { return { k: x.key.name || x.key.value, s: x.value.start, e: x.value.end }; }) };
    else if (st) entry.style = { dynamic: true, s: st.start, e: st.end };   // style={someStyle}: a change wraps it, { ...(someStyle), color: … }
    var L = []; node.attributes.forEach(function (a) { if (a.type === 'JSXAttribute' && a.name && typeof a.name.name === 'string' && !/^(className|class|key|style|tabIndex|id|role|aria-.*|data-.*)$/.test(a.name.name)) lits(val(a), a.name.name, L, 0); });
    lits(st, 'style', L, 0); entry.lits = L;
    var el = p.parentPath.node, T = [];
    (el.children || []).forEach(function (c) {
      if (c.type === 'JSXText' && c.value.trim()) { var lead = c.value.match(/^\s*/)[0].length, trail = c.value.match(/\s*$/)[0].length; T.push({ s: c.start + lead, e: c.end - trail, v: c.value.trim().replace(/\s+/g, ' ') }); }
      else if (c.type === 'JSXExpressionContainer' && c.expression.type === 'StringLiteral') T.push({ s: c.expression.start + 1, e: c.expression.end - 1, v: c.expression.value, q: 1 });
    });
    entry.texts = T;
    // words handed over as settings (<Tab title="Home" />)
    entry.strs = node.attributes.filter(function (a) { return a.type === 'JSXAttribute' && typeof a.name.name === 'string' && !NOT_WORDS.test(a.name.name); }).map(function (a) {
      var x = str(val(a)); return x && x.start != null ? { v: (x.type === 'StringLiteral' ? x.value : x.quasis[0].value.cooked).trim().replace(/\s+/g, ' '), s: x.start + 1, e: x.end - 1, k: a.value === x ? 'attr' : 'js' } : null;
    }).filter(function (x) { return x && x.v; });
    // A usage (<RichButton>) passes its tag down through {...props}; the element inside the component then carries
    // both: data-rk-use (this use, written first so a spread overrides it) and data-rk-def/part (the component's own).
    var A = function (k) { return t.jsxAttribute(t.jsxIdentifier(k), t.stringLiteral(String(id))); };
    if (use) { node.attributes.unshift(A('data-rk-use')); node.attributes.push(A('data-rk-def')); } else node.attributes.push(A('data-rk-part'));
    MAP.push(entry);
  } } };
}

/* In-frame inspector: point at a part to measure it (guides, padding, gaps); click (or Enter) pins it; Esc clears;
   ↑ the part around it, ↓ back down. Its two size labels drag to resize it. Alt+click uses the component normally.
   Parts the component's own code makes can be measured, not edited. Talks to the app by postMessage only. */
function __rkInspect() {
  var doc = document, root = doc.documentElement, pinned = null, hovered = null, down = [], Z = 1, VIEW = null, sizing = null, lastView = '';
  var css = doc.createElement('style');
  css.textContent = 'html.rk-ins-on,html.rk-ins-on *{cursor:crosshair!important}html.rk-ins-sizing *{transition:none!important;animation-play-state:paused!important}' +
    '#rk-ins,#rk-hand{position:fixed;inset:0;transform-origin:0 0;pointer-events:none;z-index:2147483647;font:500 10px/1 ui-monospace,SFMono-Regular,Menlo,monospace}' +
    '#rk-ins div{position:absolute;box-sizing:border-box}' +
    '#rk-ins .g{background:#6d86ff}#rk-ins .fill{background:rgba(99,102,241,.2)}#rk-ins .pad{background:rgba(24,145,66,.5)}' +
    '#rk-ins .gap{background:rgba(30,170,90,.38);border:1px dashed #2fd06f}' +
    '#rk-ins .n{color:#fff;background:#3346b8;padding:2px 3px;border-radius:3px;transform:translate(-50%,-50%);white-space:nowrap}' +
    '#rk-ins .pin{border:1.5px solid #ff6a3d}#rk-ins .tw{border:1px dashed rgba(255,106,61,.6)}' +
    '#rk-ins .tag{padding:6px 8px;border-radius:6px;background:#111;color:#f3efe8;border:1px solid #333;white-space:nowrap;font-size:11px}' +
    '#rk-ins .tag b{color:#ff8a63;font-weight:500;margin-left:6px}' +
    '#rk-hand i{position:absolute;display:none;pointer-events:auto;touch-action:none;user-select:none;box-sizing:border-box;min-width:42px;height:24px;padding:0 6px;font:600 11px/22px ui-monospace,Menlo,monospace;text-align:center;color:#140a05;background:#ff8a63;border:1px solid #140a05;border-radius:6px}' +
    '#rk-hand .w,html.rk-size-w *{cursor:ew-resize!important}#rk-hand .h,html.rk-size-h *{cursor:ns-resize!important}';
  (doc.head || root).appendChild(css);
  var layer = doc.createElement('div'); layer.id = 'rk-ins'; root.appendChild(layer);
  var hand = doc.createElement('div'); hand.id = 'rk-hand'; root.appendChild(hand);
  root.classList.add('rk-ins-on');
  var grip = {}; ['w', 'h'].forEach(function (k) { var i = doc.createElement('i'); i.className = k; i.title = k === 'w' ? 'Drag to change its width' : 'Drag to change its height'; hand.appendChild(i); grip[k] = i; });

  // ---- which part: an element can stand for several places in the code (this use of a component, and its own element)
  var STYLE = !!window.__RK_STYLE, SELS = [], shown = [], tweaks = null;
  // plain names only (the app checks this too), leaving out ones that come and go as the page is used
  function token(el) {
    var c = (el.getAttribute('class') || '').split(/\s+/).filter(function (x) { return /^[A-Za-z][\w-]*$/.test(x) && !/^rk-|^(is|has)-|active|open|visible|hover|focus|current|scrolled|animat|in-?view|loaded/i.test(x); }).slice(0, 2);
    return el.tagName.toLowerCase() + c.map(function (x) { return '.' + x; }).join('');
  }
  function selOf(el) {
    if (!/^[a-z][a-z0-9]*$/i.test(el.tagName) || el.getRootNode() !== doc) return null;
    var s = token(el), n = 0;
    for (var p = el.parentElement; s.indexOf('.') < 0 && p && p !== doc.body && p !== root && n++ < 4; p = p.parentElement) s = token(p) + ' > ' + s;   // no name of its own: where it sits
    return s;
  }
  function ids(el) {
    if (STYLE) { var q = selOf(el), at; if (!q) return []; at = SELS.indexOf(q); if (at < 0) at = SELS.push(q) - 1; return [String(at)]; }
    var out = []; ['data-rk-use', 'data-rk-def', 'data-rk-part'].forEach(function (k) { var v = el.getAttribute(k); if (v != null && out.indexOf(v) < 0) out.push(v); }); return out;
  }
  var focusId = null;
  function idOf(el) { var l = ids(el); return focusId != null && l.indexOf(String(focusId)) >= 0 ? String(focusId) : l[0]; }
  // the component uses this element came from, nearest first. React remembers them even when a component doesn't pass its tag on.
  function usesOf(el) {
    var f = null, out = [], k, i;
    for (k in el) if (k.indexOf('__reactFiber$') === 0) { f = el[k]; break; }
    for (i = 0; f && i < 80 && out.length < 12; i++, f = f.return) {
      var p = f.memoizedProps; if (!p || typeof p !== 'object') continue;
      [p['data-rk-def'], p['data-rk-use']].forEach(function (v) { if (v != null && out.indexOf(+v) < 0) out.push(+v); });
    }
    return out;
  }
  function wordsOf(el) { var out = []; el.childNodes.forEach(function (c) { var v = c.nodeType === 3 ? c.nodeValue.trim().replace(/\s+/g, ' ') : ''; if (v && v.length < 400 && out.indexOf(v) < 0) out.push(v); }); return out.slice(0, 8); }
  // everything that changes together with it: by number, or by selector when the code has no number for it
  function like(el) { var q; if (ids(el).length) return all(idOf(el)); q = selOf(el); return q ? doc.querySelectorAll(q) : []; }
  function all(id) { return id == null ? [] : STYLE ? (SELS[id] ? doc.querySelectorAll(SELS[id]) : []) : doc.querySelectorAll('[data-rk-use="' + id + '"],[data-rk-def="' + id + '"],[data-rk-part="' + id + '"]'); }
  function up(el) { return el.parentElement || (el.getRootNode && el.getRootNode().host) || null; }
  function ours(el) { return !!(el && el.closest && el.closest('#rk-ins,#rk-hand')); }
  function seen(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  function own(el) { var s = getComputedStyle(el); return s.backgroundImage !== 'none' || !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none'; }
  var SEM = /^(header|nav|footer|main|section|article|aside|form|figure|blockquote|ul|ol|li|table|button|img|picture|svg|canvas|video|h[1-6]|p|a|input|select|textarea|label)$/;
  // a part in the code, or something the code made that reads as a part of its own
  function layerOf(el) {
    for (; el && el !== doc.body && el !== root; el = up(el)) {
      if (ours(el)) return null;
      if (!seen(el)) continue;
      if (ids(el).length) return el;
      var r = el.getBoundingClientRect();
      if (r.width >= 8 && r.height >= 8 && (SEM.test(el.tagName.toLowerCase()) || own(el))) return el;
    }
    return null;
  }
  function wholeFrame(el) { var r = el.getBoundingClientRect(); return r.width >= innerWidth * .95 && r.height >= innerHeight * .95 && el.children.length > 0; }
  // an empty layer over the content (frosted glass, a sheen, a click-catcher) means the part underneath
  function veil(el) { return !(el.textContent || '').trim() && !el.querySelector('img,svg,canvas,video,input,textarea,select,button') && !/^(IMG|SVG|CANVAS|VIDEO|INPUT|TEXTAREA|SELECT|BUTTON|PATH|CIRCLE|RECT)$/i.test(el.tagName); }
  function pickAt(e) {
    var p = layerOf((e.composedPath && e.composedPath()[0]) || e.target); if (!p) return null;
    if (veil(p) || wholeFrame(p)) {
      var st = doc.elementsFromPoint(e.clientX, e.clientY);
      for (var i = 0; i < st.length; i++) { var q = layerOf(st[i]); if (q && q !== p && !q.contains(p) && !veil(q) && !wholeFrame(q)) return q; }
    }
    return wholeFrame(p) ? null : p;   // the whole frame only when you ask for it (↑)
  }
  function name(el) {
    var t = (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || '').trim();
    if (!t) { var s = ''; el.childNodes.forEach(function (c) { if (c.nodeType === 3) s += c.nodeValue; }); t = s.trim(); }
    if (!t && el.children.length === 0) t = (el.textContent || '').trim();
    var tag = el.tagName.toLowerCase();
    var kind = { button: 'Button', a: 'Link', nav: 'Navigation', ul: 'List', li: 'List item', img: 'Picture', svg: 'Drawing', path: 'Shape', circle: 'Circle', line: 'Line', rect: 'Rectangle', g: 'Group', text: 'Label', input: 'Field', h1: 'Heading', h2: 'Heading', h3: 'Heading', p: 'Text', span: 'Text', section: 'Section', header: 'Header', footer: 'Footer' }[tag] || 'Box';
    return t ? kind + ' · ' + t.replace(/\s+/g, ' ').slice(0, 28) : kind;
  }
  function snap(el) {
    var c = getComputedStyle(el), r = el.getBoundingClientRect();
    return { color: c.color, bg: c.backgroundColor, fontSize: c.fontSize, fontWeight: c.fontWeight, pad: [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft], radius: c.borderTopLeftRadius, opacity: c.opacity, fill: c.fill, stroke: c.stroke, strokeWidth: c.strokeWidth, backdrop: c.backdropFilter || c.webkitBackdropFilter || 'none', bgImage: c.backgroundImage, src: el.tagName === 'IMG' ? el.currentSrc || el.src : '', up: !!layerOf(up(el)),
      w: Math.round(r.width), h: Math.round(r.height), gap: /flex|grid/.test(c.display) ? c.columnGap === c.rowGap ? c.rowGap : c.rowGap + ' ' + c.columnGap : '', resizable: canSize(el) };
  }

  // ---- measuring
  var N = function (v) { return Math.round(v * 10) / 10; };
  function flowKids(el) { return [].filter.call(el.children, function (k) { return !ours(k) && seen(k) && !/absolute|fixed/.test(getComputedStyle(k).position); }); }
  // the space between neighbours: side by side, or one above the other
  function between(a, b) {
    a = a.getBoundingClientRect(); b = b.getBoundingClientRect();
    var t = Math.max(a.top, b.top), bt = Math.min(a.bottom, b.bottom), l = Math.max(a.left, b.left), rt = Math.min(a.right, b.right);
    if (bt - t > 1) { var x1 = Math.min(a.right, b.right), x2 = Math.max(a.left, b.left); return x2 - x1 > .5 ? { l: x1, t: t, w: x2 - x1, h: bt - t, n: x2 - x1 } : null; }
    if (rt - l > 1) { var y1 = Math.min(a.bottom, b.bottom), y2 = Math.max(a.top, b.top); return y2 - y1 > .5 ? { l: l, t: y1, w: rt - l, h: y2 - y1, n: y2 - y1 } : null; }
    return null;
  }
  function gapsIn(el, only) {
    var k = flowKids(el), out = [];
    for (var i = 1; i < k.length && out.length < 40; i++) if (!only || k[i] === only || k[i - 1] === only) { var g = between(k[i - 1], k[i]); if (g) out.push(g); }
    return out;
  }
  function add(cls, l, t, w, h) { var d = doc.createElement('div'); d.className = cls; d.style.left = l * Z + 'px'; d.style.top = t * Z + 'px'; if (w != null) { d.style.width = Math.max(0, w * Z) + 'px'; d.style.height = Math.max(0, h * Z) + 'px'; } layer.appendChild(d); return d; }
  function num(v, x, y) { add('n', x, y).textContent = N(v); }
  function view() { return VIEW || { l: 0, t: 0, r: innerWidth, b: innerHeight }; }
  function detail(el) {
    var r = el.getBoundingClientRect(), c = getComputedStyle(el), u = 1 / Z, F = function (k) { return parseFloat(c[k]) || 0; };
    var sx = el.offsetWidth ? r.width / el.offsetWidth : 1, sy = el.offsetHeight ? r.height / el.offsetHeight : 1;   // it may be scaled
    var L = r.left + F('borderLeftWidth') * sx, T = r.top + F('borderTopWidth') * sy, R = r.right - F('borderRightWidth') * sx, B = r.bottom - F('borderBottomWidth') * sy;
    var box = !/^inline$|contents/.test(c.display) && !(el.ownerSVGElement), pl = box ? F('paddingLeft') : 0, pr = box ? F('paddingRight') : 0, pt = box ? F('paddingTop') : 0, pb = box ? F('paddingBottom') : 0;
    var l = L + pl * sx, t = T + pt * sy, rr = R - pr * sx, b = B - pb * sy, mx = (r.left + r.right) / 2, my = (r.top + r.bottom) / 2;
    add('fill', l, t, rr - l, b - t);
    if (pt) add('pad', L, T, R - L, t - T); if (pb) add('pad', L, b, R - L, B - b);
    if (pl) add('pad', L, t, l - L, b - t); if (pr) add('pad', rr, t, R - rr, b - t);
    var gaps = gapsIn(el); flowKids(el).slice(0, 20).forEach(function (k) { gaps = gaps.concat(gapsIn(k)); });
    var p = up(el); if (p && p !== root) gaps = gaps.concat(gapsIn(p, el));
    gaps = gaps.slice(0, 60);
    gaps.forEach(function (g) { add('gap', g.l, g.t, g.w, g.h); });
    [r.left, r.right].forEach(function (x) { add('g', x - u / 2, 0, u, innerHeight); });
    [r.top, r.bottom].forEach(function (y) { add('g', 0, y - u / 2, innerWidth, u); });
    gaps.forEach(function (g) { num(g.n, g.l + g.w / 2, g.t + g.h / 2); });
    if (pt) num(pt, mx, (T + t) / 2); if (pb) num(pb, mx, (b + B) / 2);
    // thin sides carry their number outside, where there's room
    if (pl) num(pl, pl * sx * Z >= 26 || r.left < 24 * u ? (L + l) / 2 : r.left - 12 * u, my);
    if (pr) num(pr, pr * sx * Z >= 26 || r.right > innerWidth - 24 * u ? (R + rr) / 2 : r.right + 12 * u, my);
  }
  function draw() {
    layer.innerHTML = '';
    if (pinned && !pinned.isConnected) pinned = null;
    if (hovered && !hovered.isConnected) hovered = null;
    var el = sizing ? pinned : hovered || pinned, u = 1 / Z, v = view();
    if (pinned) like(pinned).forEach(function (x) { if (x === pinned) return; var q = x.getBoundingClientRect(); add('tw', q.left, q.top, q.width, q.height); });
    if (el) {
      detail(el);
      var r = el.getBoundingClientRect(), twins = like(el), tag = add('tag', 0, 0);
      tag.textContent = name(el) + '  ' + N(r.width) + ' × ' + N(r.height);
      if (twins.length > 1) { var x = doc.createElement('b'); x.textContent = '×' + twins.length; tag.appendChild(x); }
      var tw = tag.offsetWidth * u, th = tag.offsetHeight * u, above = r.top - v.t > th + 14 * u;
      tag.style.left = Math.max(v.l + 4 * u, Math.min(v.r - tw - 4 * u, (r.left + r.right) / 2 - tw / 2)) * Z + 'px';
      tag.style.top = (above ? r.top - th - 10 * u : Math.max(v.t + 4 * u, Math.min(v.b - th - 4 * u, r.bottom + 36 * u))) * Z + 'px';
    }
    if (pinned) { var q = pinned.getBoundingClientRect(); add('pin', q.left, q.top, q.width, q.height); }
    grips(); tell(el);
  }
  function grips() {
    var show = pinned && canSize(pinned);
    grip.w.style.display = grip.h.style.display = show ? 'block' : 'none';
    if (!show) return;
    var r = pinned.getBoundingClientRect(), u = 1 / Z, v = view(), fit = function (x, lo, hi) { return Math.max(lo, Math.min(hi, x)); };
    grip.w.textContent = N(r.width); grip.h.textContent = N(r.height);
    var a = grip.w.getBoundingClientRect(), b = grip.h.getBoundingClientRect();
    grip.w.style.left = fit((r.left + r.right - a.width) / 2, v.l + 2 * u, v.r - a.width - 2 * u) * Z + 'px';
    grip.w.style.top = fit(r.bottom + 6 * u, v.t + 2 * u, v.b - a.height - 2 * u) * Z + 'px';
    // beside it, or inside its edge when there's no room: always somewhere you can reach
    grip.h.style.left = fit(r.right + 6 * u, v.l + 2 * u, v.r - b.width - 2 * u) * Z + 'px';
    grip.h.style.top = fit((r.top + r.bottom - b.height) / 2, v.t + 2 * u, v.b - (b.height + a.height) - 6 * u) * Z + 'px';
  }
  // the app draws the rulers beside the frame
  function tell(el) {
    var r = el && el.getBoundingClientRect(), p = pinned && pinned.getBoundingClientRect(), f = function (q) { return q ? [q.left, q.top, q.width, q.height].map(N) : null; };
    var m = { sx: N(scrollX), sy: N(scrollY), r: f(r), pin: f(p) }, s = JSON.stringify(m);
    if (s !== lastView) { lastView = s; parent.postMessage({ rkInspectView: m }, '*'); }
  }

  // ---- resizing: the contents rearrange as you drag, and it stops before anything would be cut off
  var SOLID = /^(IMG|VIDEO|CANVAS|IFRAME|INPUT|SELECT|TEXTAREA)$/i;
  function canSize(el) { return (ids(el).length > 0 || !!selOf(el)) && !el.ownerSVGElement && !/contents/.test(getComputedStyle(el).display); }
  function inside(el) { return [].slice.call(el.querySelectorAll('*'), 0, 600); }
  // what sticks out of it or is cut off inside it
  function spills(el, t) {
    var r = el.getBoundingClientRect(), out = {};
    // the padding is part of the box: contents may not move into it
    (t && t !== el ? [el, t] : [el]).forEach(function (b, n) {
      var q = b.getBoundingClientRect(), c = getComputedStyle(b), F = function (side) { return parseFloat(c['padding' + side]) + parseFloat(c['border' + side + 'Width']) || 0; };
      flowKids(b).forEach(function (x, i) { var k = x.getBoundingClientRect(); if (k.left < q.left + F('Left') - .6 || k.right > q.right - F('Right') + .6 || k.top < q.top + F('Top') - .6 || k.bottom > q.bottom - F('Bottom') + .6) out['p' + n + '.' + i] = 1; });
    });
    [el].concat(inside(el)).forEach(function (d, i) {
      if (d.clientWidth && d.scrollWidth > d.clientWidth + 1) out[i + 'x'] = 1;
      if (d.clientHeight && d.scrollHeight > d.clientHeight + 1) out[i + 'y'] = 1;
      if (!i || d.ownerSVGElement) return;
      var q = d.getBoundingClientRect();
      if (q.width && q.height && (q.right > r.right + .6 || q.bottom > r.bottom + .6 || q.left < r.left - .6 || q.top < r.top - .6)) out[i + 'o'] = 1;
    });
    return out;
  }
  function begin(el) {
    root.classList.add('rk-ins-sizing');
    var t = el, k;
    while ((k = flowKids(t)).length === 1) t = k[0];   // what holds the contents
    if (k.length < 2 || !/flex/.test(getComputedStyle(t).display) || (t !== el && !ids(t).length && !selOf(t))) t = null;
    var r = el.getBoundingClientRect(), par = up(el), pc = par && getComputedStyle(par), c = getComputedStyle(el), fix = {};
    if (c.display === 'inline') fix.display = 'inline-block';
    if (pc && /flex/.test(pc.display)) fix.flex = '0 1 auto';
    var hard = inside(el).filter(function (x) {
      var ps = x.parentElement && getComputedStyle(x.parentElement), xs = getComputedStyle(x), q = x.getBoundingClientRect();
      if (!ps || !/flex/.test(ps.display) || !q.width || parseFloat(xs.flexGrow) > 0 || /\S\s+\S/.test(x.textContent)) return false;
      return q.width < x.parentElement.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight) - 1 || /^(IMG|SVG|VIDEO|CANVAS)$/i.test(x.tagName);
    }).map(function (x) { var q = x.getBoundingClientRect(); return { x: x, w: q.width, h: q.height }; });
    return { el: el, t: t, hard: hard, st: el.getAttribute('style'), tst: t && t.getAttribute('style'), w: r.width, h: r.height, base: spills(el, t), fix: fix, dir: t && getComputedStyle(t).flexDirection, css: null };
  }
  function put(el, css) { for (var k in css) el.style.setProperty(k, css[k], 'important'); }
  function reset(s) {
    if (s.t && s.t !== s.el) { if (s.tst == null) s.t.removeAttribute('style'); else s.t.setAttribute('style', s.tst); }
    if (s.st == null) s.el.removeAttribute('style'); else s.el.setAttribute('style', s.st);
  }
  function lay(s, w, h, mode) {
    reset(s);
    var a = { 'box-sizing': 'border-box' }, b = mode === 'same' ? null : { 'flex-direction': mode, 'flex-wrap': mode === 'row' ? 'wrap' : 'nowrap' };
    for (var k in s.fix) a[k] = s.fix[k];
    if (w != null) { a.width = N(w) + 'px'; a['min-width'] = STYLE || !ids(s.el).length ? 'min-content' : '0'; a['max-width'] = '100%'; }
    // a minimum, so it still grows when its words wrap onto more lines
    if (h != null) { if (SOLID.test(s.el.tagName) || /^svg$/i.test(s.el.tagName)) a.height = N(h) + 'px'; else { a.height = 'auto'; a['min-height'] = N(h) + 'px'; a['max-height'] = 'none'; } }
    if (b && s.t === s.el) { for (k in b) a[k] = b[k]; b = null; }
    put(s.el, a); if (b) put(s.t, b);
    return { a: a, b: b };
  }
  function works(s, w, h, mode) {
    var css = lay(s, w, h, mode), now = spills(s.el, s.t), r = s.el.getBoundingClientRect();
    for (var k in now) if (!s.base[k]) return null;
    for (var i = 0; i < s.hard.length; i++) { var f = s.hard[i], fr = f.x.getBoundingClientRect(); if (fr.width < f.w - 1 || fr.height < f.h - 1) return null; }
    if (h != null && r.height > h + 1) return null;   // its contents need more
    var score = 0;
    if (s.t) {   // how closely the contents' shape matches the box's
      var l = 1e9, t = 1e9, rt = -1e9, bt = -1e9;
      flowKids(s.t).forEach(function (x) { var q = x.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); rt = Math.max(rt, q.right); bt = Math.max(bt, q.bottom); });
      score = Math.abs(Math.log(((rt - l) / Math.max(1, bt - t)) / (r.width / Math.max(1, r.height))));
    }
    return { w: w, h: h, mode: mode, css: css, score: score };
  }
  function best(s, w, h) {
    var same = works(s, w, h, 'same'), pick = same;
    if (s.t) ['row', 'column'].forEach(function (m) { var x = works(s, w, h, m); if (x && (!pick || x.score < pick.score - (pick === same ? .35 : 0))) pick = x; });   // its own layout unless another is clearly better
    return pick;
  }
  function resize(s, axis, v) {
    v = Math.max(1, v);
    var at = function (x) { return axis === 'w' ? best(s, x, null) : best(s, null, x); }, pick = at(v);
    if (!pick) {   // too small: the smallest size that still holds everything
      var bad = v, good = axis === 'w' ? s.w : s.h;
      pick = at(good);
      for (var i = 0; pick && i < 8 && Math.abs(good - bad) > .5; i++) { var mid = (good + bad) / 2, p = at(mid); if (p) { good = mid; pick = p; } else bad = mid; }
      if (pick) { var whole = at(Math.ceil(good)); if (whole) pick = whole; }
    }
    if (pick) s.css = lay(s, pick.w, pick.h, pick.mode); else { reset(s); s.css = null; }
    draw();
  }
  function finish(s, keep) {
    root.classList.remove('rk-ins-sizing', 'rk-size-w', 'rk-size-h'); sizing = null;
    if (!keep || !s.css) { reset(s); draw(); return; }
    var one = function (el, css) { var id = el === s.el ? idOf(el) : ids(el)[0]; return { n: id == null ? null : +id, sel: id == null ? selOf(el) : null, css: css }; };
    var edits = [one(s.el, s.css.a)]; if (s.css.b) edits.push(one(s.t, s.css.b));
    var r = s.el.getBoundingClientRect();
    if (STYLE) { edits.forEach(function (x) { x.sel = SELS[x.n]; }); reset(s); }   // it comes back as a rule
    parent.postMessage({ rkInspectBox: { edits: edits, w: Math.round(r.width), h: Math.round(r.height) } }, '*');
    draw();
  }
  ['w', 'h'].forEach(function (k) {
    var g = grip[k];
    g.addEventListener('pointerdown', function (e) {
      if (e.button || !pinned || sizing) return; e.preventDefault();
      g.setPointerCapture(e.pointerId); root.classList.add('rk-size-' + k); hovered = null;
      sizing = { s: begin(pinned), from: k === 'w' ? e.clientX : e.clientY, k: k, v: null, raf: 0 };
    });
    g.addEventListener('pointermove', function (e) {
      var z = sizing; if (!z || z.k !== k) return;
      z.v = (k === 'w' ? z.s.w + e.clientX : z.s.h + e.clientY) - z.from;
      if (!z.raf) z.raf = requestAnimationFrame(function () { z.raf = 0; if (sizing === z) resize(z.s, k, Math.round(z.v)); });
    });
    g.addEventListener('pointerup', function () { var z = sizing; if (!z) return; if (z.v != null) resize(z.s, k, Math.round(z.v)); finish(z.s, z.v != null); });
    g.addEventListener('pointercancel', function () { if (sizing) finish(sizing.s, false); });
  });

  // scroll inside this frame only (scrollIntoView would also scroll the app around it)
  function centre(el) {
    for (var p = up(el); p && p !== doc.body && p !== root; p = up(p)) if (/auto|scroll/.test(getComputedStyle(p).overflow)) { var a = el.getBoundingClientRect(), b = p.getBoundingClientRect(); p.scrollLeft += (a.left + a.right - b.left - b.right) / 2; p.scrollTop += (a.top + a.bottom - b.top - b.bottom) / 2; }
    var r = el.getBoundingClientRect(); scrollBy({ left: (r.left + r.right - innerWidth) / 2, top: (r.top + r.bottom - innerHeight) / 2, behavior: 'instant' });
  }
  // ---- pointing and picking
  // looks for a part until the component has drawn it (its packages may still be loading), or until you pick something else
  var seeking = 0;
  function seek(get, then) {
    var me = ++seeking, n = 0;
    (function look() { if (me !== seeking) return; var el = null; try { el = get(); } catch (x) {} if (el || n++ > 200) then(el); else setTimeout(look, 150); })();
  }
  function pin(el, quiet) {
    if (el !== pinned) focusId = null;
    pinned = el; draw();
    if (!quiet) parent.postMessage({ rkInspectPick: el ? { n: ids(el).length ? +idOf(el) : null, sel: selOf(el), at: [].indexOf.call(like(el), el), words: wordsOf(el), uses: usesOf(el), places: ids(el).map(Number), label: name(el), tag: el.tagName.toLowerCase(), count: like(el).length || 1, cs: snap(el) } : null }, '*');
  }
  function bigger() { var p = pinned && layerOf(up(pinned)); if (p) { down.push(pinned); pin(p); } }
  function smaller() { var c = down.pop(); if (c && c.isConnected && pinned.contains(c)) return pin(c); down = []; var k = pinned && [].filter.call(pinned.querySelectorAll('*'), function (x) { return layerOf(x) === x; })[0]; if (k) pin(k); }
  doc.addEventListener('mousemove', function (e) { if (sizing || ours(e.target)) return; var p = pickAt(e); if (p !== hovered) { hovered = p; draw(); } }, true);
  doc.addEventListener('mouseleave', function () { if (!sizing) { hovered = null; draw(); } });
  ['click', 'pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach(function (ev) {
    doc.addEventListener(ev, function (e) { if (e.altKey || ours(e.target)) return; e.preventDefault(); e.stopPropagation(); if (ev === 'click') { seeking++; down = []; window.focus(); pin(pickAt(e)); } }, true);
  });
  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (sizing) return finish(sizing.s, false); if (VIEW) return parent.postMessage({ rkInspectWhole: true }, '*'); pin(null); return; }
    if (/^(ArrowUp|ArrowDown|Enter)$/.test(e.key)) seeking++;
    if (pinned && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); hovered = null; if (e.key === 'ArrowUp') bigger(); else smaller(); return; }
    if (e.key === 'Enter' && doc.activeElement && layerOf(doc.activeElement)) { e.preventDefault(); down = []; pin(layerOf(doc.activeElement)); }
  }, true);
  doc.addEventListener('focusin', function (e) { var p = layerOf(e.target); if (p) { hovered = p; draw(); } });
  addEventListener('scroll', draw, true); addEventListener('resize', draw);
  setInterval(function () { if (sizing) return; if (pinned && !pinned.isConnected) pinned = all(pinned.getAttribute('data-rk-use') || pinned.getAttribute('data-rk-part'))[0] || null; if (pinned || hovered) draw(); }, 400);
  addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var d = e.data || {};
    if ('rkInspectSelect' in d) {
      var put1 = function (el) { pin(el, true); focusId = d.rkInspectSelect; pin(el); };
      if (d.rkInspectSelect == null) { seeking++; put1(null); } else seek(function () { var l = all(d.rkInspectSelect); return l[d.at] || l[0] || null; }, put1);
    }
    // a part without a number, after the code changed: the same one of those its selector matches
    if (d.rkInspectFind) seek(function () { return doc.querySelectorAll(d.rkInspectFind)[d.at || 0] || null; }, function (el) { pin(el); });
    if (d.rkInspectUp) bigger();
    if (d.rkInspectPreview) { var pv = d.rkInspectPreview, hit = []; if (pv.n != null) hit = all(pv.n); else try { hit = doc.querySelectorAll(pv.sel); } catch (x) {} hit.forEach(function (el) { if (STYLE && !shown.some(function (x) { return x[0] === el; })) shown.push([el, el.getAttribute('style')]); for (var k in pv.css) el.style.setProperty(k, pv.css[k], 'important'); }); draw(); }
    if (STYLE && typeof d.rkInspectCss === 'string') {
      if (sizing) finish(sizing.s, false);
      root.classList.add('rk-ins-sizing');   // no transitions: what's read back is the final look
      shown.forEach(function (x) { if (x[1] == null) x[0].removeAttribute('style'); else x[0].setAttribute('style', x[1]); }); shown = [];
      if (!tweaks) { tweaks = doc.createElement('style'); root.appendChild(tweaks); }
      tweaks.textContent = d.rkInspectCss;
      if (pinned) pin(pinned); else draw();
      root.classList.remove('rk-ins-sizing');
    }
    if (d.rkInspectResize && pinned && !sizing && canSize(pinned)) { var s = begin(pinned); resize(s, d.rkInspectResize.axis, d.rkInspectResize.v); finish(s, true); }
    if (d.rkInspectShow && pinned) { centre(pinned); lastView = ''; draw(); parent.postMessage({ rkInspectShown: true }, '*'); }
    if ('rkInspectZoom' in d) { Z = d.rkInspectZoom || 1; VIEW = d.view || null; layer.style.transform = hand.style.transform = Z === 1 ? '' : 'scale(' + 1 / Z + ')'; draw(); }
  });
  // the app needs the part map (TSX: made by the compiler; it may finish after this runs)
  var sent = false;
  (function send() { if (window.__RK_MAP && !sent && (window.__RK_MAP.length || window.__RK_HTML || window.__RK_DONE)) { sent = true; parent.postMessage({ rkPartMap: window.__RK_MAP, rkWords: window.__RK_WORDS || [] }, '*'); draw(); } else if (!sent) setTimeout(send, 150); })();
  parent.postMessage({ rkInspectReady: true }, '*');
}

// Compiles TSX to an ES module: npm imports -> esm.sh, local files -> stand-in modules.
function __rkTransform(code) {
  var DEPS = '?deps=react@18.3.1,react-dom@18.3.1';
  var PIN = { 'framer-motion': 'framer-motion@11.11.17', 'motion': 'motion@11.11.17', 'lucide-react': 'lucide-react@0.460.0', '@mui/material': '@mui/material@6.1.7', '@mui/icons-material': '@mui/icons-material@6.1.7', '@emotion/react': '@emotion/react@11.13.3', '@emotion/styled': '@emotion/styled@11.13.0' };
  var RADIX = { tabs: '1.1.1', accordion: '1.2.1', dialog: '1.1.2', 'switch': '1.1.1' };
  var UI_SRC = {
    tabs: "M.Tabs = P.Root; M.TabsList = w(P.List, 'inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground'); M.TabsTrigger = w(P.Trigger, 'inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium transition-all data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm'); M.TabsContent = w(P.Content, 'mt-2');",
    accordion: "M.Accordion = P.Root; M.AccordionItem = w(P.Item, 'border-b'); M.AccordionTrigger = R.forwardRef(function (p, ref) { return h(P.Header, { className: 'flex' }, h(P.Trigger, Object.assign({}, p, { ref: ref, className: j('flex flex-1 items-center justify-between py-4 font-medium transition-all hover:underline [&[data-state=open]>span]:rotate-180', p.className) }), p.children, h('span', { className: 'transition-transform' }, '▾'))); }); M.AccordionContent = R.forwardRef(function (p, ref) { return h(P.Content, Object.assign({}, p, { ref: ref, className: 'overflow-hidden text-sm' }), h('div', { className: j('pb-4 pt-0', p.className) }, p.children)); });",
    dialog: "M.Dialog = P.Root; M.DialogTrigger = P.Trigger; M.DialogPortal = P.Portal; M.DialogClose = P.Close; M.DialogOverlay = w(P.Overlay, 'fixed inset-0 z-50 bg-black/80'); M.DialogContent = R.forwardRef(function (p, ref) { return h(P.Portal, null, h(P.Overlay, { className: 'fixed inset-0 z-50 bg-black/80' }), h(P.Content, Object.assign({}, p, { ref: ref, className: j('fixed left-1/2 top-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 border bg-background p-6 shadow-lg sm:rounded-lg', p.className) }), p.children, h(P.Close, { className: 'absolute right-4 top-4 opacity-70 hover:opacity-100' }, '✕'))); }); M.DialogHeader = w('div', 'flex flex-col space-y-1.5 text-center sm:text-left'); M.DialogFooter = w('div', 'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2'); M.DialogTitle = w(P.Title, 'text-lg font-semibold leading-none tracking-tight'); M.DialogDescription = w(P.Description, 'text-sm text-muted-foreground');",
    'switch': "M.Switch = R.forwardRef(function (p, ref) { return h(P.Root, Object.assign({}, p, { ref: ref, className: j('peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors data-[state=checked]:bg-primary data-[state=unchecked]:bg-input', p.className) }), h(P.Thumb, { className: 'pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0' })); });",
  };
  var J = JSON.stringify;
  var modUrl = function (s) { return URL.createObjectURL(new Blob([s], { type: 'text/javascript' })); };
  var npm = function (spec) {
    var m = /^((?:@[^/]+\/)?[^/@]+)(@[^/]+)?(\/.*)?$/.exec(spec); if (!m) return 'https://esm.sh/' + spec + DEPS;
    return 'https://esm.sh/' + (m[2] ? m[1] + m[2] : PIN[m[1]] || (window.__RK_PINS || {})[m[1]] || m[1]) + (m[3] || '') + DEPS;
  };
  var shim = function (spec, names) {
    var ui = /(^|\/)components\/ui\/([\w-]+)$/.exec(spec), kind = ui && ui[2];
    var src = 'const S = window.__rkShim, h = S.h, w = S.wrap, j = S.join, R = window.React; const M = {};\n';
    if (kind && RADIX[kind]) src += 'import * as P from ' + J('https://esm.sh/@radix-ui/react-' + kind + '@' + RADIX[kind] + DEPS) + ';\n' + UI_SRC[kind] + '\n';
    src += names.map(function (n) { return n === 'default' ? 'export default (M["default"] || S.get(' + J(spec) + ', "default"));' : 'export const ' + n + ' = M.' + n + ' || S.get(' + J(spec) + ', ' + J(n) + ');'; }).join('\n');
    return modUrl(src);
  };
  var plugin = function (api) {
    var t = api.types;
    return { visitor: {
      ImportDeclaration: function (path) {
        var src = path.node.source.value;
        if (/\.(css|scss|sass|less)(\?.*)?$/.test(src)) { path.remove(); return; }
        if (/^(react|react-dom)(\/.*)?$/.test(src)) return;
        if (/^(\.|\/|~\/|@\/|#|src\/|next(\/|$))/.test(src)) {
          var names = [];
          path.node.specifiers.forEach(function (s) {
            if (s.type === 'ImportDefaultSpecifier') names.push('default');
            else if (s.type === 'ImportSpecifier') names.push(s.imported.name || s.imported.value);
            else {
              var b = path.scope.getBinding(s.local.name);
              (b ? b.referencePaths : []).forEach(function (r) { var p = r.parentPath; if (p && (p.isMemberExpression() || p.isJSXMemberExpression()) && p.node.property && p.node.property.name) names.push(p.node.property.name); });
            }
          });
          names = names.filter(function (n, i) { return names.indexOf(n) === i && /^[A-Za-z_$][\w$]*$/.test(n) || n === 'default' && names.indexOf(n) === i; });
          path.node.source = t.stringLiteral(shim(src, names));
        } else path.node.source = t.stringLiteral(npm(src));
      },
      ExportAllDeclaration: function (path) { path.remove(); },
      ExportNamedDeclaration: function (path) { if (path.node.source) path.remove(); },
    } };
  };
  return Babel.transform(code, { filename: 'Component.tsx', presets: [['typescript', { isTSX: true, allExtensions: true }], ['react', { runtime: 'automatic' }]], plugins: window.__RK_INSPECT && window.__rkTagPlugin ? [window.__rkTagPlugin, plugin] : [plugin] }).code;
}

// Preferred path: real React + real npm packages (framer-motion, Radix, lucide…), so things animate and click.
async function __runner2() {
  var fail = function (m) { if (window.__reskinFail) window.__reskinFail(m); };
  try {
    var Rm = await import('react'), Dm = await import('react-dom/client');
    window.React = Rm['default'] || Rm;
    window.ReactDOM = { createRoot: Dm.createRoot || (Dm['default'] && Dm['default'].createRoot) };
  } catch (e) { return fail('Could not load React (offline?): ' + e.message); }
  try { var TM = await import('https://esm.sh/tailwind-merge@2.5.4'); window.__twMerge = TM.twMerge; } catch (e) {}
  window.__rkShim = __shims(window.React);
  var src;
  try { src = __rkTransform(window.__CODE__); }
  catch (e) { return fail('Could not compile the component: ' + String(e.message || e).split('\n')[0]); }
  try {
    var mod = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    __rkMount(mod, function () { __runner(); });
  } catch (e) { console.warn('[reskin] a package failed to load, using stand-ins:', e); __runner(); }
}

/* ---------------------------------------------------------------------------------------
   LIVE REMIX: runs inside the TARGET page (its own CSS + scripts keep running, so all its
   animations stay) and swaps the target's sample content for the user's content.
   --------------------------------------------------------------------------------------- */
function __transplant(DATA) {
  var C = DATA.content, O = DATA.opts || {}, doc = document, root = doc.documentElement;
  window.__reskinStart = function () {};               // don't run the measuring probe in live pages
  // this script holds your words: left in the page, watch() would find your headline in it and never swap again
  if (doc.currentScript) doc.currentScript.remove();
  var gate = doc.createElement('style');
  var keep = O.thumb ? 'html,body{overflow:hidden!important}*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}' :'html{scroll-behavior:smooth}';
  gate.textContent = 'body{opacity:0!important}' + keep;
  (doc.head || root).appendChild(gate);
  var shown = false;
  function reveal() { if (shown) return; shown = true; gate.textContent = 'body{opacity:1;transition:opacity .35s ease}' + keep; }
  setTimeout(reveal, 12000);
  if (C && C.title) {
    doc.title = C.title;
    // frameworks that own <head> (React 19, Next.js) render their own title back in: keep the user's
    new MutationObserver(function () { if (doc.title !== C.title) doc.title = C.title; }).observe(doc.head || root, { subtree: true, childList: true, characterData: true });
  }
  // React/TSX pages: wait until the component has actually mounted (packages load from a CDN first)
  var isTsx = window.__CODE__ !== undefined;
  // anything else: its styles may still be on their way, and what isn't laid out yet wouldn't be swapped
  var ready = function () { return isTsx ? window.__rkMounted : doc.readyState === 'complete'; };

  // links: in-page anchors scroll, external links open in a new tab, everything else stays put
  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    var href = a.getAttribute('href') || '';
    if (/^#./.test(href)) { var t = doc.getElementById(href.slice(1)); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } else e.preventDefault(); return; }
    if (/^https?:\/\//i.test(href)) { a.target = '_blank'; a.rel = 'noopener'; return; }
    e.preventDefault();
  }, true);
  doc.addEventListener('submit', function (e) { e.preventDefault(); }, true);

  var mine = new Set();   // your own words, put in so far: never ones to replace, even in a copy of something already filled in
  var last = -1, stable = 0, t0 = Date.now();
  function size() { var b = doc.body; return b ? b.getElementsByTagName('*').length * 7 + (b.innerText || '').length : 0; }
  (function tick() {
    var n = size(); if (n === last && n > 10) stable++; else stable = 0; last = n;
    var limit = isTsx ? 12000 : 3000;
    if ((ready() && stable >= 2 && (doc.body.innerText || '').trim()) || Date.now() - t0 > limit) { try { apply(); } catch (e) { console.error('[reskin]', e); } reveal(); watch(); }
    else setTimeout(tick, 120);
  })();
  // The design's own scripts keep running after the swap: a hydrating app, a page-transition library or a loader can
  // render the page's original content back over it. If the user's headline goes missing, swap again once things settle.
  function watch() {
    var key = C && C.hero && C.hero.title && C.hero.title.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!key) return;
    // the menu too: a design's script that builds its own menu after load (from its own data) replaces the user's items
    var names = (C.nav || []).map(function (n) { return (n.text || '').trim(); }).filter(Boolean);
    function menu() { if (!names.length) return 0; var k = 0, all = doc.body.querySelectorAll('a,button'); for (var i = 0; i < all.length; i++) if (names.indexOf((all[i].textContent || '').trim()) >= 0) k++; return k; }
    var hadMenu = menu() > 0, menuTried = false;
    // no menu placed at all: it may still have been hidden behind an age gate, a cookie wall or an intro. Swap again
    // once a menu shows near the top.
    function menuShows() {
      var c = doc.body.querySelectorAll('header, nav, [role=navigation], [role=banner]');
      for (var i = 0; i < c.length; i++) {
        var r = c[i].getBoundingClientRect(), s = getComputedStyle(c[i]); if (r.width < 1 || r.height < 1 || s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05 || r.top > innerHeight * 0.2 || c[i].closest('footer')) continue;
        var k = 0, l = c[i].querySelectorAll('a,button'); for (var j = 0; j < l.length && k < 2; j++) { var q = l[j].getBoundingClientRect(); if (q.width > 0 && q.height > 0 && getComputedStyle(l[j]).visibility !== 'hidden') k++; }
        if (k >= 2) return true;
      }
      return false;
    }
    var redo = 0, calm = 0, prev = size(), end = Date.now() + 20000;
    var iv = setInterval(function () {
      var n = size(); calm = n === prev ? calm + 1 : 0; prev = n;
      var here = (doc.body.textContent || '').toLowerCase().replace(/\s+/g, ' ').indexOf(key) >= 0 && (hadMenu ? menu() > 0 : menuTried || !names.length || !menuShows());
      if (!here && calm >= 2 && redo < 3) { redo++; calm = 0; try { apply(); } catch (e) { console.error('[reskin]', e); } if (!hadMenu) { hadMenu = menu() > 0; menuTried = true; } }
      if (Date.now() > end || redo >= 3) clearInterval(iv);
    }, 600);
  }

  function apply() {
    if (!C) { if (O.recolor) recolor(O.recolor); return; }   // colour-only mode: keep the page's own words
    var W = innerWidth, H = innerHeight, B = doc.body;
    var done = new WeakSet(), dict = new Map();
    Array.prototype.forEach.call(doc.querySelectorAll('[data-rk-own],[data-rk-fresh]'), function (x) { x.remove(); });   // made by an earlier pass
    var SK = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|svg|path|g|defs|use|circle|rect|line|polyline|polygon|IFRAME|OPTION)$/i;
    var S = function (el) { return getComputedStyle(el); };
    var norm = function (s) { return (s || '').replace(/\s+/g, ' ').trim(); };
    var own = function (el) { var s = ''; for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) s += n.nodeValue; return norm(s); };
    var vis = function (el) { var r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; var s = S(el); return s.display !== 'none' && s.visibility !== 'hidden'; };
    // laid out but waiting for the design's own reveal (split-text titles start hidden): still the page's words to replace
    var present = function (el) { var r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || S(el).display === 'none') return false; return !el.closest('[aria-hidden="true"]'); };
    var hide = function (el) { if (el && el !== B && el !== root) { el.style.setProperty('display', 'none', 'important'); el.setAttribute('data-rk-hidden', ''); done.add(el); } };
    var inside = function (el, list) { for (var i = 0; i < list.length; i++) if (list[i] && list[i] !== el && list[i].contains(el)) return true; return false; };
    var before = function (a, b) { return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); };
    var doneUp = function (el) { for (var x = el; x && x !== B; x = x.parentElement) if (done.has(x)) return true; return false; };

    function setText(el, t) {
      if (!el) return; t = t == null ? '' : String(t); done.add(el);
      var tw = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, nodes = [], all = [];
      while ((n = tw.nextNode())) { if (/^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) continue; all.push(n); if (n.nodeValue.trim()) nodes.push(n); }
      var oldT = norm(el.textContent);
      mine.add(norm(t));
      if (oldT && oldT.length > 1 && oldT !== t && !dict.has(oldT) && !mine.has(oldT)) dict.set(oldT, t);
      if (!nodes.length) { el.appendChild(doc.createTextNode(t)); return; }
      var total = nodes.reduce(function (a, x) { return a + x.nodeValue.trim().length; }, 0), avg = total / nodes.length;
      if (nodes.length > 3 && avg <= 1.5) {                       // text split into letters (letter animations)
        if (resplit(el, t, nodes, false)) return;
        var ch = Array.from(t);
        all.forEach(function (x, i) { x.nodeValue = i < all.length - 1 ? (ch[i] || '') : ch.slice(i).join(''); });
      } else if (nodes.length > 3 && avg <= 14 && (el.textContent.match(/\s+/g) || []).length >= nodes.length - 1) {   // text split into words (word animations)
        if (resplit(el, t, nodes, true)) return;
        var words = t.split(/\s+/);
        nodes.forEach(function (x, i) {
          var lead = /^\s/.test(x.nodeValue) ? ' ' : '', trail = /\s$/.test(x.nodeValue) ? ' ' : '';
          var w = i < nodes.length - 1 ? words[i] : words.slice(i).join(' ');
          x.nodeValue = w ? lead + w + trail : '';
        });
      } else nodes.forEach(function (x, i) { x.nodeValue = i === 0 ? (/^\s/.test(x.nodeValue) ? ' ' : '') + t : ''; });
    }
    // ---- motion-aware text: understand HOW the heading animates, then do the same with the user's words
    var MOT = O.motion || { items: [] };
    var motionOf = function (k) { return (MOT.items || []).filter(function (x) { return k.test(x.kind); })[0] || null; };
    var rkCss = false;
    function motionCss() {
      if (rkCss) return; rkCss = true;
      var st = doc.createElement('style');
      st.textContent = '@keyframes rkIn{from{opacity:0;transform:translateY(.45em);filter:blur(4px)}}.rk-in{display:inline-block;animation:rkIn .7s cubic-bezier(.2,.7,.2,1) both}' +
        '@keyframes rkCaret{50%{opacity:0}}.rk-caret{display:inline-block;width:.08em;height:.9em;margin-left:.06em;vertical-align:-.08em;background:currentColor;animation:rkCaret 1s steps(1) infinite}';
      (doc.head || root).appendChild(st);
    }
    // the original stays in the page (hidden) so the design's own scripts keep a node to talk to; we show a copy
    function stand(el) {
      var copy = el.cloneNode(false); copy.removeAttribute('id');
      el.style.setProperty('display', 'none', 'important'); el.setAttribute('data-rk-orig', '');
      el.parentNode.insertBefore(copy, el.nextSibling); done.add(el); done.add(copy);
      return copy;
    }
    function resplit(el, t, nodes, byWord) {
      var pieces = nodes.map(function (n) { return n.parentNode; });
      if (pieces.some(function (x) { return x === el || !el.contains(x); })) return false;
      // the wrappers between the heading and its letters (a line, then a word…): kept, so the layout the design
      // built for them still holds — letters dropped straight into a column-flex heading would stack one per line
      var tmpl = pieces[0], chain = [];
      for (var up = tmpl.parentNode; up && up !== el; up = up.parentNode) chain.push(up);
      // each wrapper is sorted by what it held: one letter (a mask around it), one word, or the whole line
      var k = 0, per = [];
      while (k < chain.length && norm(chain[k].textContent).length <= 1) per.push(chain[k++]);
      var grp = !byWord && k < chain.length && !/\s/.test(norm(chain[k].textContent)) ? chain[k++] : null;
      var outer = chain.slice(k).reverse();
      var c0 = S(pieces[0]), c2 = S(pieces[Math.min(2, pieces.length - 1)]), gap = Math.min(2, pieces.length - 1) || 1;
      var a0 = parseFloat(c0.animationDelay) || 0, aStep = ((parseFloat(c2.animationDelay) || 0) - a0) / gap;
      var t0 = parseFloat(c0.transitionDelay) || 0, tStep = ((parseFloat(c2.transitionDelay) || 0) - t0) / gap;
      var jsMoved = /opacity|transform/.test(tmpl.getAttribute('style') || ''), animated = c0.animationName !== 'none' || aStep > 0 || tStep > 0;
      var sp = motionOf(/^split-/), step = sp && sp.step ? sp.step : 35;
      var vars = ['--i', '--index', '--char-index', '--word-index', '--char', '--delay'].filter(function (v) { return tmpl.style.getPropertyValue(v) !== ''; });
      var flex = /flex|grid/.test(S(el).display);
      var copy = stand(el), n = 0, into = copy;
      outer.forEach(function (w) {
        var c = w.cloneNode(false); c.removeAttribute('id');
        ['opacity', 'transform', 'translate', 'scale', 'rotate', 'visibility'].forEach(function (k) { c.style.removeProperty(k); });   // where its script left it mid-move
        if (c.hasAttribute('aria-label')) c.setAttribute('aria-label', t);
        into.appendChild(c); into = c;
      });
      function piece(text) {
        var x = tmpl.cloneNode(false); x.removeAttribute('id'); x.textContent = text;
        var i = n++, box = x;
        per.forEach(function (w) { var c = w.cloneNode(false); c.removeAttribute('id'); c.appendChild(box); box = c; });
        if (aStep > 0) x.style.animationDelay = (a0 + i * aStep).toFixed(3) + 's';
        if (tStep > 0) x.style.transitionDelay = (t0 + i * tStep).toFixed(3) + 's';
        vars.forEach(function (v) { x.style.setProperty(v, v === '--delay' ? (i * step) + 'ms' : String(i)); });
        if (jsMoved || !animated) {   // it was moved by JavaScript (or not at all): replay the arrival ourselves, same rhythm
          x.style.opacity = ''; x.style.transform = ''; x.style.visibility = '';
          motionCss(); x.classList.add('rk-in'); x.style.animationDelay = (i * step) + 'ms';
        }
        return box;
      }
      flex = /flex|grid/.test(S(into).display);
      var space = function () { if (!flex) return doc.createTextNode(' '); var g = doc.createElement('span'); g.textContent = ' '; g.style.display = 'inline-block'; return g; };
      var words = String(t).split(/\s+/).filter(Boolean);
      words.forEach(function (w, wi) {
        if (byWord) into.appendChild(piece(w));
        else if (grp) { var g = grp.cloneNode(false); g.removeAttribute('id'); Array.from(w).forEach(function (c) { g.appendChild(piece(c)); }); into.appendChild(g); }
        else Array.from(w).forEach(function (c) { into.appendChild(piece(c)); });
        if (wi < words.length - 1) into.appendChild(grp || byWord ? space() : piece(' '));
      });
      return true;
    }
    // text the design's JavaScript types or scrambles: show the user's words with the same effect
    function liveTitle(el, t) {
      var lv = motionOf(/^(typewriter|scramble)$/);
      if (!lv || O.thumb) return false;
      var copy = stand(el); copy.textContent = t;
      motionCss();
      if (lv.kind === 'typewriter') {
        var i = 0, caret = doc.createElement('span'); caret.className = 'rk-caret';
        copy.textContent = ''; var txt = doc.createTextNode(''); copy.appendChild(txt); copy.appendChild(caret);
        (function type() { txt.nodeValue = t.slice(0, ++i); if (i < t.length) setTimeout(type, 38 + Math.random() * 40); })();
      } else {
        var glyphs = '!<>-_\\/[]{}=+*^?#ABCDEFGHJKLMNPQRSTUVWXYZ0123456789', frame = 0, total = 28;
        (function scramble() {
          var done = Math.floor(t.length * frame / total), out = t.slice(0, done);
          for (var k = done; k < t.length; k++) out += t[k] === ' ' ? ' ' : glyphs[Math.floor(Math.random() * glyphs.length)];
          copy.textContent = out; if (frame++ < total) setTimeout(scramble, 40); else copy.textContent = t;
        })();
      }
      return true;
    }
    function unfreeze(el) {
      [el].concat(Array.prototype.slice.call(el.querySelectorAll('*'))).forEach(function (x) {
        var st = x.style; if (!st) return;
        if (x.hasAttribute('data-rk-hidden')) { st.removeProperty('display'); x.removeAttribute('data-rk-hidden'); }
        if (st.opacity === '0') st.opacity = '';
        if (st.transform && st.transform !== 'none') st.transform = '';
        if (st.visibility === 'hidden') st.visibility = '';
        if (x.id) x.removeAttribute('id');
      });
    }
    function appendP(after, text) {
      // step out of wrappers that hold only the title (a "big title" box), or the new line takes on the title's look
      var only = function (box) { return Array.prototype.filter.call(box.children, function (c) { return !c.hasAttribute('data-rk-orig') && !c.hasAttribute('data-rk-hidden') && S(c).display !== 'none'; }).length === 1; };
      // …but not out of a box pinned in place (absolute/fixed), where the title sits over a picture or video
      while (after.parentElement && after.parentElement !== B && !/^(SECTION|MAIN|HEADER|ARTICLE|BODY)$/.test(after.parentElement.tagName) && !/absolute|fixed/.test(S(after.parentElement).position) && only(after.parentElement)) after = after.parentElement;
      var p = doc.createElement('p'); p.textContent = text;
      var bs = S(B);
      p.style.cssText = 'margin-top:1rem;opacity:.8;max-width:44rem;line-height:1.6;font-size:max(1rem,' + bs.fontSize + ');font-family:' + bs.fontFamily.replace(/;/g, '') + ';font-weight:400;text-transform:none;letter-spacing:normal';
      if (S(after).textAlign === 'center' || S(after.parentElement || after).textAlign === 'center') p.style.marginInline = 'auto';
      // a row layout around the wrapper would set the line beside the title: put it inside, under the title
      var pp = after.parentElement && S(after.parentElement), row = pp && ((/flex/.test(pp.display) && !/column/.test(pp.flexDirection)) || /grid/.test(pp.display));
      if (row && after.children.length && !/^(H[1-6]|P|SPAN|A|BUTTON)$/.test(after.tagName)) after.appendChild(p); else after.after(p);
      done.add(p); return p;
    }

    // ---- regions: nav (top bar / header / sidebar) and footer
    function pickNav() {
      var hd = doc.querySelector('header, [role=banner]') || doc.querySelector('nav, [role=navigation]');
      if (hd && vis(hd)) {
        var r = hd.getBoundingClientRect();
        if (hd.querySelector('h1') || r.height > H * 0.4) hd = hd.querySelector('nav') || null;
        if (hd) return hd;
      }
      // the header is hidden (a desktop/mobile pair) or missing: the visible menu near the top, wherever it sits —
      // often laid over the hero rather than in a bar along the edge
      var shown = function (n) { return Array.prototype.filter.call(n.querySelectorAll('a,button'), vis).length; };
      var navs = Array.prototype.filter.call(B.querySelectorAll('nav, [role=navigation]'), function (n) {
        if (!vis(n) || n.closest('footer')) return false;
        var r = n.getBoundingClientRect(); return r.top + scrollY < H * 0.2 && r.height < H * 0.4 && shown(n) >= 2;
      }).filter(function (n, i, all) { return !all.some(function (o) { return o !== n && o.contains(n); }); });
      if (navs.length) return navs.sort(function (x, y) { return shown(y) - shown(x); })[0];
      var els = B.getElementsByTagName('*');
      for (var i = 0; i < els.length && i < 5000; i++) {
        var e = els[i]; if (SK.test(e.tagName)) continue;
        var rr = e.getBoundingClientRect();
        if (((rr.top <= 4 && rr.width >= W * 0.6 && rr.height >= 36 && rr.height <= 130) || (rr.left <= 4 && rr.top <= 90 && rr.height >= H * 0.6 && rr.width >= 56 && rr.width <= 360)) && e.querySelectorAll('a,button').length >= 2) return e;
      }
      // nothing on screen: the menu sits behind a button (a hamburger overlay). Fill that one, so it holds the
      // user's pages when it opens.
      var closed = Array.prototype.filter.call(B.querySelectorAll('nav, [role=navigation]'), function (n) { return !n.closest('footer') && n.querySelectorAll('a[href]').length >= 2; })[0];
      if (!closed) closed = menuBlock();
      if (closed) { navClosed = true; return closed; }
      return null;
    }
    // no <nav> at all (an overlay built from divs): the block named like a menu that holds the most page links —
    // the innermost one, never the footer or a block holding the page itself
    function menuBlock() {
      var named = Array.prototype.filter.call(B.querySelectorAll('[class*="menu" i], [id*="menu" i], [class*="nav" i]'), function (n) {
        var k = n.querySelectorAll('a[href]').length;
        return !/^(A|BUTTON|LI|BODY|MAIN)$/.test(n.tagName) && !n.closest('footer') && k >= 3 && k <= 40 && !n.querySelector('h1,main,section');
      }).map(function (n) { var d = 0; for (var x = n; x; x = x.parentElement) d++; return { n: n, k: n.querySelectorAll('a[href]').length, d: d }; });
      named.sort(function (a, b) { return b.k - a.k || b.d - a.d; });
      return named[0] ? named[0].n : null;
    }
    var navClosed = false, nav = pickNav(), foot = doc.querySelector('footer');
    var zones = [nav, foot].filter(Boolean);

    // ---- headings (tags first; otherwise the biggest text acts as the title)
    var heads = Array.prototype.slice.call(B.querySelectorAll('h1,h2,h3,h4,h5,h6')).filter(function (h) { return present(h) && norm(h.textContent) && !inside(h, zones); })
      .map(function (h) { return { el: h, lvl: +h.tagName[1], fs: parseFloat(S(h).fontSize) }; });
    var bySize = heads.slice().sort(function (a, b) { return b.fs - a.fs; });
    if (!heads.some(function (h) { return h.lvl === 1; })) {
      var big = Array.prototype.slice.call(B.querySelectorAll('div,span,p,a,strong')).filter(function (el) { var t = own(el); return t.length >= 3 && t.length <= 120 && !inside(el, zones) && vis(el); })
        .map(function (el) { return { el: el, fs: parseFloat(S(el).fontSize) }; }).sort(function (a, b) { return b.fs - a.fs; });
      // pages: the title must look like one (28px+); components with no headings at all (e.g. MUI Typography divs): the biggest text
      if (big[0] && (big[0].fs >= 28 || (!bySize.length && big[0].fs >= 16 && big[0].fs > (big[1] ? big[1].fs : 0))) && (!bySize[0] || big[0].fs > bySize[0].fs * 1.15)) heads.push({ el: big[0].el, lvl: 1, fs: big[0].fs });
      else if (bySize[0]) bySize[0].lvl = 1;
    }
    // the hero title is the first h1 — unless that h1 is a logo, hidden for search engines, a number, or far down the
    // page, or a heading near the top clearly outranks it. Then the most prominent heading in the first screen and a half.
    var solid = function (h) { var r = h.el.getBoundingClientRect(), t = norm(h.el.textContent); return r.height >= 12 && r.width >= 20 && !h.el.closest('a') && t.length >= 2 && !/^[\d\s.,:%$€£¥+\-–—]*$/.test(t); };
    var nearTop = function (h) { return h.el.getBoundingClientRect().top + scrollY < H * 1.5; };
    var first1 = heads.filter(function (h) { return h.lvl === 1; }).sort(function (a, b) { return before(a.el, b.el) ? -1 : 1; })[0];
    if (first1) {
      var lead = heads.filter(function (h) { return h.lvl <= 3 && solid(h) && nearTop(h); }).sort(function (a, b) { return b.fs - a.fs || (before(a.el, b.el) ? -1 : 1); })[0];
      if (lead && lead !== first1 && (!solid(first1) || !nearTop(first1) || lead.fs >= first1.fs * 1.25)) {
        heads = heads.filter(function (h) { return h.lvl !== 1 || h === lead; });   // the passed-over h1 (a logo, an SEO line) isn't a section title either
        lead.lvl = 1;
      }
    }
    heads.sort(function (a, b) { return a.el === b.el ? 0 : before(a.el, b.el) ? -1 : 1; });
    var h1 = heads.filter(function (h) { return h.lvl === 1; })[0] || null;
    var rest = heads.filter(function (h) { return h !== h1; });
    var secLvl = rest.length ? Math.min.apply(null, rest.map(function (h) { return h.lvl; })) : 2;
    heads.forEach(function (h) { h.el.setAttribute('data-rk-h', h === h1 ? 'top' : String(h.lvl)); });
    var secHeadEls = rest.filter(function (h) { return h.lvl === secLvl; }).map(function (h) { return h.el; });

    function climb(el, stopAt, others) {
      var cur = el;
      while (cur.parentElement && cur.parentElement !== stopAt && cur.parentElement !== B && cur.parentElement !== root &&
        !others.some(function (o) { return o !== el && cur.parentElement.contains(o); })) cur = cur.parentElement;
      return cur;
    }
    function cardsOf(box) {
      var hs = Array.prototype.slice.call(box.querySelectorAll('[data-rk-h]')).filter(function (e) { var v = e.getAttribute('data-rk-h'); return v !== 'top' && +v > secLvl && !e.hasAttribute('data-rk-hidden'); });
      return hs.map(function (hd) { return { head: hd, box: climb(hd, box, hs) }; });
    }
    function blocks(box, excl, allowZones) {
      return Array.prototype.slice.call(box.querySelectorAll('p,blockquote,figcaption,li,div,span,small,dd')).filter(function (el) {
        if (doneUp(el) || (!allowZones && inside(el, zones)) || (excl && inside(el, excl))) return false;
        if (el.closest('[data-rk-h],code,pre,label')) return false;
        var cl = el.closest('button,a'); if (cl && box.contains(cl) && cl !== box && cl.getBoundingClientRect().height < 70) return false;
        var t = el.tagName === 'P' || el.tagName === 'BLOCKQUOTE' ? norm(el.textContent) : own(el);
        if (t.length < (el.tagName === 'P' ? 2 : 20)) return false;
        if (el.querySelector('p,h1,h2,h3,h4,h5,h6,[data-rk-h]')) return false;
        return vis(el);
      });
    }
    function buttons(box, excl) {
      return Array.prototype.slice.call(box.querySelectorAll('button,a,[role=button]')).filter(function (el) {
        if (doneUp(el) || inside(el, zones) || (excl && inside(el, excl))) return false;
        if (el.parentElement && el.parentElement.closest('button,a')) return false;
        var t = norm(el.textContent); if (!t || t.length > 40 || !vis(el)) return false;
        if (el.tagName !== 'A') return true;
        var s = S(el); return !/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.paddingLeft) >= 8;
      });
    }
    function images(box, excl) {
      return Array.prototype.slice.call(box.querySelectorAll('img,[style*="background-image"]')).filter(function (el) {
        if (done.has(el) || inside(el, zones) || (excl && inside(el, excl)) || !vis(el)) return false;
        var r = el.getBoundingClientRect(); return r.width >= 60 && r.height >= 40;
      });
    }
    function setImg(el, im) {
      done.add(el);
      if (el.tagName === 'IMG') { el.removeAttribute('srcset'); el.src = im.src; el.alt = im.alt || ''; if (!el.style.objectFit) el.style.objectFit = 'cover'; }
      else el.style.backgroundImage = 'url("' + im.src + '")';
    }
    // make something a link: the one it's in (or holds), or a new one around its words
    function linkIn(el, within, href) {
      if (el.hasAttribute('data-rk-orig') && el.nextElementSibling) el = el.nextElementSibling;   // an animated title shows a copy
      var a = el.querySelector('a') || el.closest('a');
      if (!a || !(within === a || within.contains(a))) { a = doc.createElement('a'); a.style.cssText = 'color:inherit;text-decoration:none'; while (el.firstChild) a.appendChild(el.firstChild); el.appendChild(a); }
      a.setAttribute('href', href);
    }
    // a line of text, or { text, href }
    function say(el, x) { setText(el, x.href ? x.text : x); if (x.href) linkIn(el, el.parentElement || el, x.href); }
    function fillTexts(list, arr, anchor) {
      arr = (arr || []).filter(Boolean);
      list.forEach(function (el, i) { if (i >= arr.length) hide(el); else say(el, arr[i]); });
      // more of the user's lines than the target has slots: repeat the last slot (one line per item)
      var prev = list[list.length - 1];
      for (var i = list.length; i < arr.length && prev; i++) { var c = prev.cloneNode(true); unfreeze(c); prev.after(c); say(c, arr[i]); prev = c; }
      if (!list.length && arr.length && anchor) arr.forEach(function (t) { anchor = appendP(anchor, t.href ? t.text : t); if (t.href) linkIn(anchor, anchor, t.href); });
    }
    function fillButtons(list, data, anchor) {
      data = data || []; var prev = list[list.length - 1];
      if (!list.length && data.length && btnTpl && anchor) {   // no button here in the target: borrow the hero's
        var row = doc.createElement('div'); row.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;margin-top:1.5rem;justify-content:' + (S(anchor).textAlign === 'center' ? 'center' : 'flex-start');
        anchor.after(row);
        data.forEach(function (d) { var b = btnTpl.cloneNode(true); row.appendChild(b); setText(b, d.text); if (b.tagName === 'A') b.setAttribute('href', d.href || '#'); });
        return;
      }
      list.forEach(function (b, i) {
        if (i < data.length) { setText(b, data[i].text); if (b.tagName === 'A') b.setAttribute('href', data[i].href || '#'); }
        else hide(b);
      });
      for (var i = list.length; i < data.length && prev; i++) {
        var c = prev.cloneNode(true); unfreeze(c); prev.after(c); prev = c;
        setText(c, data[i].text); if (c.tagName === 'A') c.setAttribute('href', data[i].href || '#');
      }
    }

    // ---- brand + nav
    if (nav) {
      var links = Array.prototype.slice.call(nav.querySelectorAll(navClosed ? 'a[href]' : 'a,button')).filter(function (a) { return (navClosed || vis(a)) && !(a.parentElement && a.parentElement.closest('a,button') && nav.contains(a.parentElement.closest('a,button'))); });
      var brandEl = nav.querySelector('[class*="logo" i],[class*="brand" i]');
      if (!brandEl) brandEl = links.filter(function (a) { return a.querySelector('img,svg') || /^(\/|#|\.\/|index\.html?)?$/.test(a.getAttribute('href') || ''); })[0] || null;
      if (brandEl) {
        var bt = norm(brandEl.textContent);
        if (C.logo) {
          // light words: a dark background, so the logo made for one
          var lc = /(\d+)\D+(\d+)\D+(\d+)/.exec(doc.defaultView.getComputedStyle(brandEl).color), logoSrc = C.logo.dark && lc && +lc[1] + +lc[2] + +lc[3] > 480 ? C.logo.dark : C.logo.src;
          var im = brandEl.tagName === 'IMG' ? brandEl : brandEl.querySelector('img'), sv = brandEl.querySelector('svg');
          if (im) { im.removeAttribute('srcset'); im.src = logoSrc; }
          else { var ni = doc.createElement('img'); ni.src = logoSrc; ni.alt = C.brand; var hh = sv ? sv.getBoundingClientRect().height : 0; ni.style.cssText = 'height:' + (hh || 28) + 'px;width:auto;display:inline-block;vertical-align:middle'; if (sv) sv.replaceWith(ni); else brandEl.prepend(ni); }
        }
        if (bt) { setText(brandEl, C.logo && C.hideName ? '' : C.brand); if (bt.length > 1) dict.set(bt, C.brand); }
        done.add(brandEl);
        // only a picture of the design's own logo, and you have none: your name instead
        if (!C.logo && C.brand) {
          var isPic = brandEl.matches('img,svg'), pics = isPic ? [brandEl] : Array.prototype.slice.call(brandEl.querySelectorAll('img,svg')), says = false;
          // it stays if this runs again: without it, the hidden logo couldn't be found and a menu link would be taken for it
          var bname = isPic ? brandEl.nextElementSibling : brandEl.querySelector('[data-rk-name]'); if (bname && !bname.hasAttribute('data-rk-name')) bname = null;
          for (var bw = doc.createTreeWalker(brandEl, NodeFilter.SHOW_TEXT), bn; (bn = bw.nextNode());) {
            if (!norm(bn.nodeValue) || bn.parentNode.closest('svg,[data-rk-name]')) continue;
            var br = bn.parentNode.getBoundingClientRect(); if (br.width > 4 && br.height > 4 && vis(bn.parentNode)) says = true;   // not just for screen readers
          }
          if (pics.length && !says) {
            if (!bname) {
              bname = doc.createElement('span'); bname.setAttribute('data-rk-name', '');
              bname.style.cssText = 'font-size:1.25rem;font-weight:700;white-space:nowrap';
              if (isPic) brandEl.after(bname); else brandEl.appendChild(bname);
            }
            bname.textContent = C.brand; done.add(bname); pics.forEach(hide);
          }
        }
        links = links.filter(function (a) { return a !== brandEl && !brandEl.contains(a) && !a.contains(brandEl); });
      }
      links = links.filter(function (a) { var t = norm(a.textContent); return t && t.length <= 30; });
      var isCta = function (a) { var s = S(a); return a.tagName === 'BUTTON' || !/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0; };
      var ctas = links.filter(isCta), plain = links.filter(function (a) { return !isCta(a); });
      // a call to action is the link that looks different from the rest. When the menu items themselves are pills,
      // boxes or tiles, the biggest group sharing one shape is the menu; only the odd ones out stay buttons.
      if (plain.length < 2 && ctas.length >= 3) {
        var look = function (a) { var s = S(a); return [s.display, s.borderTopWidth, s.borderRadius, s.fontSize, s.fontWeight, s.textTransform, s.paddingTop, s.paddingLeft].join('|'); }, groups = {};   // shape, not colour: menus of different-coloured tiles count
        ctas.forEach(function (a) { (groups[look(a)] = groups[look(a)] || []).push(a); });
        var big = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (x, y) { return y.length - x.length; })[0];
        if (big && big.length >= 2) { plain = plain.concat(big); ctas = ctas.filter(function (a) { return big.indexOf(a) < 0; }); plain.sort(function (x, y) { return before(x, y) ? -1 : 1; }); }
      }
      // the visible bar is only a logo and an "open menu" button: the page links are in the same menu, folded away
      if (plain.length < 2 && !navClosed) {
        var folded = Array.prototype.filter.call(nav.querySelectorAll('a[href]'), function (a) { var t = norm(a.textContent); return !vis(a) && t && t.length <= 30 && a !== brandEl && !(brandEl && (brandEl.contains(a) || a.contains(brandEl))) && ctas.indexOf(a) < 0 && plain.indexOf(a) < 0; });
        if (folded.length >= 2) plain = plain.concat(folded).sort(function (x, y) { return before(x, y) ? -1 : 1; });
        else {   // the bar opens a menu that lives elsewhere in the page
          var mb = menuBlock();
          if (mb && !nav.contains(mb) && !mb.contains(nav)) plain = Array.prototype.filter.call(mb.querySelectorAll('a[href]'), function (a) { var t = norm(a.textContent); return t && t.length <= 30; });
        }
      }
      var navData = (C.nav || []).slice();
      var li = function (a) { var l = a.closest('li'); return l && nav.contains(l) ? l : a; };
      plain.forEach(function (a, i) { if (i < navData.length) { setText(a, navData[i].text); if (a.tagName === 'A') a.setAttribute('href', navData[i].href || '#'); } else hide(li(a)); });
      for (var k = plain.length; k < navData.length && plain.length; k++) {
        var src = li(plain[plain.length - 1]), cl = src.cloneNode(true); unfreeze(cl); src.parentNode.insertBefore(cl, src.nextSibling);
        var ca = cl.matches('a,button') ? cl : cl.querySelector('a,button'); if (ca) { setText(ca, navData[k].text); ca.setAttribute('href', navData[k].href || '#'); }
        plain.push(ca || cl);
      }
      // its dropdowns aren't links: ones that hold nothing of yours go too
      if (plain.length > 1) Array.prototype.forEach.call(nav.querySelectorAll('details'), function (d) {
        if (vis(d) && !Array.prototype.some.call(d.querySelectorAll('*'), function (x) { return done.has(x); })) hide(d);
      });
      ctas.forEach(function (a, i) { if (i === 0 && C.navCta) { setText(a, C.navCta.text); if (a.tagName === 'A') a.setAttribute('href', C.navCta.href || '#'); } else if (norm(a.textContent).length > 1) hide(a); });
    }

    // ---- hero
    var heroBox = h1 ? climb(h1.el, null, secHeadEls) : null;
    var btnTpl = null;   // an untouched copy of the target's main button, for sections that need one
    if (heroBox) { var hb0 = buttons(heroBox)[0]; if (hb0) { btnTpl = hb0.cloneNode(true); unfreeze(btnTpl); } }
    if (h1) {
      if (!liveTitle(h1.el, C.hero.title)) setText(h1.el, C.hero.title);
      if (heroBox) {
        var eb = Array.prototype.slice.call(heroBox.querySelectorAll('span,p,div,small,a')).filter(function (el) {
          var t = own(el); return !doneUp(el) && !inside(el, zones) && before(el, h1.el) && !el.contains(h1.el) && t.length >= 2 && t.length <= 60 && !el.querySelector('h1,h2,h3,p') && vis(el);
        })[0];
        if (eb) {
          if (C.hero.eyebrow) setText(eb, C.hero.eyebrow);
          else { var pill = eb.closest('a,span'); hide(pill && heroBox.contains(pill) && pill.getBoundingClientRect().height < 60 ? pill : eb); }   // just the label, never its container
        }
        fillTexts(blocks(heroBox), C.hero.paras, h1.el);
        fillButtons(buttons(heroBox), C.hero.buttons);
        var hi = images(heroBox); if (C.hero.img && hi[0]) setImg(hi[0], C.hero.img);
      }
    }

    // ---- sections: reuse the target's sections in order, clone when the user has more, hide the rest
    var tsecs = secHeadEls.map(function (hd) { return { head: hd, box: climb(hd, null, secHeadEls.concat(h1 ? [h1.el] : [])) }; })
      .filter(function (s) { return !(heroBox && (s.box.contains(heroBox) || heroBox.contains(s.box))) && !inside(s.box, zones); });
    // a section whose title nobody can see (it's there for search engines, over a picture) can't hold your words
    tsecs = tsecs.filter(function (s) { var r = s.head.getBoundingClientRect(), p = s.head.parentElement.getBoundingClientRect(); if (r.width > 20 && r.height > 8 && p.width > 20 && p.height > 8) return true; hide(s.box); return false; });
    function fillCard(tc, c) {
      if (tc.head) setText(tc.head, c.title);
      fillTexts(blocks(tc.box), c.text, tc.head);
      var im = images(tc.box); if (c.img && im[0]) setImg(im[0], c.img);
      if (c.buttons && c.buttons.length) fillButtons(buttons(tc.box), c.buttons);
      if (c.href && tc.head) linkIn(tc.head, tc.box, c.href);
    }
    // ---- what the design has no place for (cards in a section without any, questions, videos, widgets): made here, in
    //      the design's own fonts and colours
    var mkEl = function (tag, css, text) { var x = doc.createElement(tag); x.style.cssText = css; if (text != null) x.textContent = text; return x; };
    var rowish = function (el) { var s = S(el); return (/flex/.test(s.display) && !/column/.test(s.flexDirection)) || /grid/.test(s.display); };
    // can people see all of it where it is?
    function fits(g) {
      if (g.parentElement.closest('a,button,label,summary,p,li,h1,h2,h3,h4,h5,h6,[role="button"]')) return false;   // links inside a link, cards inside a heading
      var r = g.getBoundingClientRect(); if (r.width < Math.min(280, W * .6) || r.height < 20 || r.left < -4 || r.right > W + 4 || S(g).visibility === 'hidden') return false;
      for (var x = g.parentElement; x && x !== B; x = x.parentElement) {
        var s = S(x), q = x.getBoundingClientRect();
        if (s.position === 'fixed' || s.position === 'absolute' || (s.overflowY !== 'visible' && r.bottom > q.bottom + 4)) return false;
      }
      return true;
    }
    function ownParts(us, head) {
      var g = mkEl('div', 'display:block;box-sizing:border-box;width:100%;max-width:72rem;margin:2rem auto 0;padding:0;text-align:left;font-size:1rem;line-height:1.55;letter-spacing:normal;text-transform:none;position:relative;z-index:1;font-family:' + S(B).fontFamily.replace(/;/g, ''));
      var hf = head ? S(head).fontFamily.replace(/;/g, '') : 'inherit', line = 'color-mix(in srgb,currentColor 18%,transparent)';
      g.setAttribute('data-rk-own', '');
      if (us.ownCards) {
        var grid = mkEl('div', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:20px');
        us.cards.forEach(function (c) {
          var a = mkEl('article', 'box-sizing:border-box;min-width:0;padding:24px;border:1px solid ' + line + ';border-radius:14px;background:color-mix(in srgb,currentColor 5%,transparent)');
          if (c.img) { var im = mkEl('img', 'display:block;width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:8px;margin:0 0 16px'); im.src = c.img.src; im.alt = c.img.alt || ''; a.appendChild(im); }
          else if (c.icon) { var ic = mkEl('span', 'display:block;width:26px;height:26px;margin:0 0 14px;background:currentColor'); ic.style.setProperty('-webkit-mask', 'url("' + c.icon + '") center/contain no-repeat'); ic.style.setProperty('mask', 'url("' + c.icon + '") center/contain no-repeat'); a.appendChild(ic); }
          var t = mkEl('h3', 'margin:0 0 8px;font:600 1.15rem/1.3 ' + hf + ';letter-spacing:normal;text-transform:none;color:inherit'), to = c.href;
          if (to) { var l = mkEl('a', 'color:inherit;text-decoration:underline;text-decoration-color:' + line + ';text-underline-offset:4px', c.title); l.setAttribute('href', to); t.appendChild(l); } else t.textContent = c.title;
          a.appendChild(t);
          c.text.forEach(function (x, i) { a.appendChild(mkEl('p', 'margin:' + (i ? '12px' : '0') + ' 0 0;font-size:.95rem;line-height:1.55;color:inherit;opacity:.8' + (c.clamp && to && x.length > 60 ? ';display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;-webkit-line-clamp:' + (+c.clamp) : ''), x)); });
          (c.buttons || []).slice(0, 2).forEach(function (b) { var l = mkEl('a', 'display:inline-block;margin:14px 14px 0 0;color:inherit;font-weight:600', b.text); l.setAttribute('href', b.href || '#'); a.appendChild(l); });
          grid.appendChild(a);
        });
        g.appendChild(grid);
      }
      (us.faqs || []).forEach(function (f) {
        var d = mkEl('details', 'border-bottom:1px solid ' + line), b = mkEl('div', 'padding:0 0 18px');
        d.appendChild(mkEl('summary', 'padding:16px 0;cursor:pointer;color:inherit;font:600 1.05rem/1.35 ' + hf, f.title));
        f.text.forEach(function (x) { b.appendChild(mkEl('p', 'margin:0 0 10px;font-size:1rem;line-height:1.55;color:inherit;opacity:.8', x)); });
        f.links.forEach(function (l) { var a = mkEl('a', 'margin-right:14px;color:inherit', l.text); a.setAttribute('href', l.href); b.appendChild(a); });
        d.appendChild(b); g.appendChild(d);
      });
      if (us.liveHtml) {
        var v = mkEl('div', 'margin-top:24px'); v.innerHTML = us.liveHtml;
        Array.prototype.forEach.call(v.querySelectorAll('iframe,video'), function (x) { x.style.width = '100%'; x.style.maxWidth = '100%'; x.style.border = '0'; x.style.display = 'block'; x.style.marginBottom = '20px'; if (x.tagName === 'VIDEO' || x.classList.contains('wide')) x.style.aspectRatio = '16/9'; });
        g.appendChild(v);
      }
      return g;
    }
    // right after the section's words if it can be seen there, otherwise in a section of its own just below
    function placeOwn(g, box, anchor) {
      for (var x = anchor && box.contains(anchor) ? anchor : null; x && x !== box; x = x.parentElement) {
        if (rowish(x.parentElement)) continue;
        x.after(g); if (fits(g)) { done.add(g); return box; }
      }
      if (!rowish(box)) { box.appendChild(g); if (fits(g)) { done.add(g); return box; } }
      var s = freshSection(box); s.replaceChildren(g); g.style.marginTop = '0'; s.style.paddingTop = '24px'; done.add(s);
      if (S(s).visibility === 'hidden') s.style.setProperty('visibility', 'visible', 'important');
      return s;
    }
    if (!window.__rkLive) { window.__rkLive = true; addEventListener('message', function (e) { var d = e.data || {}; if (d.rkH) Array.prototype.forEach.call(doc.querySelectorAll('iframe.run'), function (f) { if (f.contentWindow === e.source) f.style.height = Math.min(Math.max(d.rkH, 40), 1600) + 'px'; }); }); }
    function fillSection(box, us) {
      Array.prototype.forEach.call(box.querySelectorAll('[data-rk-own]'), function (x) { x.remove(); });   // it's a copy of a section that had some
      if (us.id) box.id = us.id;
      // the target's own tab bars / toggles belong to its sample content
      Array.prototype.forEach.call(box.querySelectorAll('[role=tablist]'), hide);
      var head = box.querySelector('[data-rk-h="' + secLvl + '"]');
      if (head) { if (us.title) setText(head, us.title); else hide(head); }
      var cards = cardsOf(box), cardBoxes = cards.map(function (c) { return c.box; }), extra = [];
      var lineOf = function (it) { var t = (it.title ? it.title + ' — ' : '') + it.text; return it.href ? { text: t, href: it.href } : t; };
      var uc = us.cards.length ? us.cards : (cards.length ? us.lists.map(function (it) { return { title: it.title || it.text, text: it.title && it.text ? [it.text] : [], img: null, buttons: [], href: it.href || '' }; }) : []);
      if (cards.length) {
        var prev = cards[cards.length - 1].box;
        uc.forEach(function (c, j) {
          var tc = cards[j];
          if (!tc) {
            var tpl = cards[cards.length - 1]; tpl.head.setAttribute('data-rk-tpl', '');
            var nb = tpl.box.cloneNode(true); tpl.head.removeAttribute('data-rk-tpl');
            unfreeze(nb); prev.after(nb); prev = nb; cardBoxes.push(nb);
            var nh = nb.querySelector('[data-rk-tpl]'); if (nh) nh.removeAttribute('data-rk-tpl');
            tc = { box: nb, head: nh };
          }
          fillCard(tc, c);
        });
        cards.slice(uc.length).forEach(function (c) { hide(c.box); });
        if (us.cards.length) us.lists.forEach(function (it) { extra.push(lineOf(it)); });
      } else {
        us.ownCards = us.cards.length > 0;
        us.lists.forEach(function (it) { extra.push(lineOf(it)); });
      }
      var quotes = us.quotes.map(function (q) { return '“' + q.text + '”' + (q.cite ? ' — ' + q.cite : ''); });
      fillTexts(blocks(box, cardBoxes), us.intro.concat(quotes, extra), head || box.firstElementChild);
      var txts = box.querySelectorAll('p:not([data-rk-hidden])');
      fillButtons(buttons(box, cardBoxes), us.buttons, txts.length ? txts[txts.length - 1] : head);
      var imgs = images(box, cardBoxes); (us.imgs || []).forEach(function (im, i) { if (imgs[i]) setImg(imgs[i], im); });
      if (!us.ownCards && !us.liveHtml && !(us.faqs || []).length) return box;
      var after = Array.prototype.filter.call(box.querySelectorAll('p:not([data-rk-hidden])'), vis).pop() || head || box.lastElementChild;
      return placeOwn(ownParts(us, head), box, after);
    }
    function freshSection(after) {
      var s = doc.createElement('section'); s.setAttribute('data-rk-fresh', '');
      s.style.cssText = 'max-width:1100px;margin:0 auto;padding:72px 24px;position:relative;z-index:1';
      var hd = doc.createElement('h2'); hd.setAttribute('data-rk-h', String(secLvl)); hd.style.cssText = 'font-size:2rem;font-weight:700;line-height:1.2;margin:0 0 12px';
      var p = doc.createElement('p'); p.style.cssText = 'opacity:.75;max-width:44rem;line-height:1.6';
      s.appendChild(hd); s.appendChild(p);
      if (after && after.parentNode) after.after(s); else B.appendChild(s);
      return s;
    }
    var used = {}, ti = 0, lastBox = heroBox;
    if (C.hero.liveHtml) lastBox = placeOwn(ownParts({ cards: [], liveHtml: C.hero.liveHtml }, h1 && h1.el), heroBox || B.firstElementChild, null);
    var hasCards = function (s) { return cardsOf(s.box).length > 0; };
    (C.sections || []).forEach(function (us) {
      var want = us.cards.length > 0 || us.lists.length > 1, pick = null, box;
      for (var k = ti; k < Math.min(tsecs.length, ti + 3); k++) if (!used[k] && hasCards(tsecs[k]) === want) { pick = k; break; }
      if (pick == null && ti < tsecs.length) pick = ti;
      if (pick != null) {
        for (var z = ti; z < pick; z++) if (!used[z]) { hide(tsecs[z].box); used[z] = 1; }
        used[pick] = 1; ti = pick + 1; box = tsecs[pick].box;
      } else if (tsecs.length) {
        var tpl = tsecs.filter(function (s) { return hasCards(s) === want; })[0] || tsecs[tsecs.length - 1];
        box = tpl.box.cloneNode(true); unfreeze(box);
        (lastBox && lastBox.parentNode ? lastBox : tpl.box).after(box);
      } else box = freshSection(lastBox);
      lastBox = fillSection(box, us);
    });
    for (var k2 = ti; k2 < tsecs.length; k2++) if (!used[k2]) hide(tsecs[k2].box);

    // ---- footer
    if (foot) {
      var fl = Array.prototype.slice.call(foot.querySelectorAll('a')).filter(function (a) { var t = norm(a.textContent); return vis(a) && t && t.length <= 30; });
      var fdata = (C.footerLinks && C.footerLinks.length ? C.footerLinks : C.nav) || [];
      fl.forEach(function (a, i) { if (i < fdata.length) { setText(a, fdata[i].text); a.setAttribute('href', fdata[i].href || '#'); } else { var l = a.closest('li'); hide(l && foot.contains(l) ? l : a); } });
      for (var fi = fl.length, fprev = fl[fl.length - 1]; fi < fdata.length && fprev; fi++) {
        var fc = fprev.cloneNode(true); fprev.after(doc.createTextNode(' '), fc); setText(fc, fdata[fi].text); fc.setAttribute('href', fdata[fi].href || '#'); fprev = fc;
      }
      var fp = blocks(foot, null, true);
      if (fp.length) { setText(fp[0], C.footer || ('© ' + new Date().getFullYear() + ' ' + C.brand)); fp.slice(1).forEach(hide); }
    }

    // ---- leftovers: any sample headline or paragraph we didn't replace gets hidden
    Array.prototype.slice.call(B.querySelectorAll('h1,h2,h3,h4,h5,h6,p,blockquote,[data-rk-h]')).forEach(function (el) {
      if (!doneUp(el) && !inside(el, zones) && vis(el) && !el.closest('[data-rk-hidden]')) hide(el);
    });
    // ---- the target's brand name anywhere else -> the user's brand
    var tw2 = doc.createTreeWalker(B, NodeFilter.SHOW_TEXT), tn;
    while ((tn = tw2.nextNode())) { var key = norm(tn.nodeValue); if (key && dict.has(key) && !doneUp(tn.parentNode)) tn.nodeValue = dict.get(key); }
    // ---- keep the swap when React re-renders text
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        var fix = function (t) { var k = norm(t.nodeValue); if (k && dict.has(k)) t.nodeValue = dict.get(k); };
        if (m.type === 'characterData') fix(m.target);
        else m.addedNodes.forEach(function (n) { if (n.nodeType === 3) fix(n); else if (n.nodeType === 1) { var w = doc.createTreeWalker(n, NodeFilter.SHOW_TEXT), x; while ((x = w.nextNode())) fix(x); } });
      });
    }).observe(B, { subtree: true, childList: true, characterData: true });

    if (O.recolor) recolor(O.recolor);
    if (O.font) {
      var fs = doc.createElement('style');
      fs.textContent = (O.font.faces || '') + '\nbody,body *:not(code):not(pre):not(kbd):not(samp):not(svg):not(svg *):not([class*="icon" i]){font-family:' + O.font.stack + ' !important}';
      doc.head.appendChild(fs);
      (O.font.links || []).forEach(function (l) { var k = doc.createElement('link'); k.rel = 'stylesheet'; k.href = l; doc.head.appendChild(k); });
    }
  }

  // ---- shift the target's palette to the user's brand colour (stylesheets, CSS variables, inline styles, SVG, media)
  function recolor(R) {
    var cv = doc.createElement('canvas'); cv.width = cv.height = 1; var cx = cv.getContext('2d', { willReadFrequently: true }), memo = {};
    function rgb(c) { if (memo[c] !== undefined) return memo[c]; cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); var d = cx.getImageData(0, 0, 1, 1).data; return (memo[c] = d[3] < 3 ? null : [d[0], d[1], d[2], +(d[3] / 255).toFixed(3)]); }
    function toHsl(c) { var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, h = 0, s = 0; if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return { h: h, s: s, l: l }; }
    function toRgb(h, s, l) { var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2, r = 0, g = 0, b = 0; h = ((h % 360) + 360) % 360; if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; } return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]; }
    var A = toHsl(R.from), Bc = toHsl(R.to), delta = Bc.h - A.h;
    var clamp = function (v) { return Math.max(0, Math.min(1, v)); };
    function map(c, prop) {
      if (R.mono) {   // target has no colour of its own: only its main button colour becomes the brand colour
        if (!/background|border|fill|outline|--/.test(prop || '')) return null;
        return Math.abs(c[0] - R.from[0]) + Math.abs(c[1] - R.from[1]) + Math.abs(c[2] - R.from[2]) < 30 ? R.to.slice(0, 3) : null;
      }
      var x = toHsl(c); if (x.s < 0.12 || x.l < 0.05 || x.l > 0.97) return null;
      var dh = Math.abs(((x.h - A.h + 540) % 360) - 180), w = Math.max(0, 1 - dh / 70);
      var s = clamp(x.s + (clamp(x.s * (A.s > 0.05 ? Bc.s / A.s : 1)) - x.s) * w), l = clamp(x.l + (Bc.l - A.l) * w);
      return toRgb(x.h + delta, s, l);
    }
    var RX = /#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\((?:[^()]|\([^()]*\))*\)/g;
    function fixValue(v, prop) {
      v = v.replace(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(\s*[\/,]\s*var\((?:[^()]|\([^()]*\))*\))\s*\)/g, function (all, r, g, b, rest) {
        var n = map([+r, +g, +b, 1], prop); return n ? 'rgb(' + n[0] + ' ' + n[1] + ' ' + n[2] + rest + ')' : all;
      });
      var out = v.replace(RX, function (tok) { if (/var\(/.test(tok)) return tok; var c = rgb(tok); if (!c) return tok; var n = map(c, prop); return n ? 'rgb(' + n[0] + ' ' + n[1] + ' ' + n[2] + (c[3] < 1 ? ' / ' + c[3] : '') + ')' : tok; });
      if (prop && prop.indexOf('--') === 0) {   // shadcn style "262 83% 58%"
        var m = /^\s*(-?[\d.]+)(?:deg)?\s+([\d.]+)%\s+([\d.]+)%\s*$/.exec(out);
        if (m) { var c2 = rgb('hsl(' + m[1] + ' ' + m[2] + '% ' + m[3] + '%)'), n2 = c2 && map(c2, prop); if (n2) { var hh = toHsl(n2); out = Math.round(hh.h) + ' ' + Math.round(hh.s * 100) + '% ' + Math.round(hh.l * 100) + '%'; } }
      }
      return out;
    }
    function fixStyle(st) { for (var j = 0; j < st.length; j++) { var p = st[j], v = st.getPropertyValue(p); if (!v || !/[#(%]/.test(v)) continue; var nv = fixValue(v, p); if (nv !== v) st.setProperty(p, nv, st.getPropertyPriority(p)); } }
    function walk(rules) { for (var i = 0; i < rules.length; i++) { var r = rules[i]; if (r.style) fixStyle(r.style); if (r.cssRules) walk(r.cssRules); } }
    var seen = new WeakSet();
    function sheets() { for (var i = 0; i < doc.styleSheets.length; i++) { var sh = doc.styleSheets[i]; if (seen.has(sh)) continue; seen.add(sh); try { walk(sh.cssRules); } catch (e) {} } }
    sheets();
    Array.prototype.forEach.call(doc.querySelectorAll('[style]'), function (el) { fixStyle(el.style); });
    Array.prototype.forEach.call(doc.querySelectorAll('[fill],[stroke],[stop-color]'), function (el) { ['fill', 'stroke', 'stop-color'].forEach(function (a) { var v = el.getAttribute(a); if (v && v !== 'none' && !/url\(|currentColor/i.test(v)) { var nv = fixValue(v, 'fill'); if (nv !== v) el.setAttribute(a, nv); } }); });
    if (!R.mono && Math.abs(delta) > 8) Array.prototype.forEach.call(doc.querySelectorAll('video,canvas'), function (el) { el.style.filter = (el.style.filter || '') + ' hue-rotate(' + Math.round(delta) + 'deg)'; });
    // stylesheets that appear later (e.g. Tailwind generating classes on the fly)
    var tm; new MutationObserver(function () { clearTimeout(tm); tm = setTimeout(sheets, 150); }).observe(doc.head, { childList: true, subtree: true, characterData: true });
  }
}

const SHADCN_CSS = `:root{--background:0 0% 100%;--foreground:222.2 84% 4.9%;--card:0 0% 100%;--card-foreground:222.2 84% 4.9%;--popover:0 0% 100%;--popover-foreground:222.2 84% 4.9%;--primary:222.2 47.4% 11.2%;--primary-foreground:210 40% 98%;--secondary:210 40% 96.1%;--secondary-foreground:222.2 47.4% 11.2%;--muted:210 40% 96.1%;--muted-foreground:215.4 16.3% 46.9%;--accent:210 40% 96.1%;--accent-foreground:222.2 47.4% 11.2%;--destructive:0 84.2% 60.2%;--destructive-foreground:210 40% 98%;--border:214.3 31.8% 91.4%;--input:214.3 31.8% 91.4%;--ring:222.2 84% 4.9%;--radius:.5rem}
.dark{--background:222.2 84% 4.9%;--foreground:210 40% 98%;--card:222.2 84% 4.9%;--card-foreground:210 40% 98%;--popover:222.2 84% 4.9%;--popover-foreground:210 40% 98%;--primary:210 40% 98%;--primary-foreground:222.2 47.4% 11.2%;--secondary:217.2 32.6% 17.5%;--secondary-foreground:210 40% 98%;--muted:217.2 32.6% 17.5%;--muted-foreground:215 20.2% 65.1%;--accent:217.2 32.6% 17.5%;--accent-foreground:210 40% 98%;--destructive:0 62.8% 30.6%;--destructive-foreground:210 40% 98%;--border:217.2 32.6% 17.5%;--input:217.2 32.6% 17.5%;--ring:212.7 26.8% 83.9%}
*{border-color:hsl(var(--border))}body{margin:0;background:hsl(var(--background));color:hsl(var(--foreground));font-family:ui-sans-serif,system-ui,sans-serif}`;
const TW_CONFIG = `tailwind.config={darkMode:'class',theme:{extend:{colors:{border:'hsl(var(--border))',input:'hsl(var(--input))',ring:'hsl(var(--ring))',background:'hsl(var(--background))',foreground:'hsl(var(--foreground))',primary:{DEFAULT:'hsl(var(--primary))',foreground:'hsl(var(--primary-foreground))'},secondary:{DEFAULT:'hsl(var(--secondary))',foreground:'hsl(var(--secondary-foreground))'},destructive:{DEFAULT:'hsl(var(--destructive))',foreground:'hsl(var(--destructive-foreground))'},muted:{DEFAULT:'hsl(var(--muted))',foreground:'hsl(var(--muted-foreground))'},accent:{DEFAULT:'hsl(var(--accent))',foreground:'hsl(var(--accent-foreground))'},popover:{DEFAULT:'hsl(var(--popover))',foreground:'hsl(var(--popover-foreground))'},card:{DEFAULT:'hsl(var(--card))',foreground:'hsl(var(--card-foreground))'}},borderRadius:{lg:'var(--radius)',md:'calc(var(--radius) - 2px)',sm:'calc(var(--radius) - 4px)'}}}}`;
const jsonForScript = v => JSON.stringify(v).replace(/</g, '\\u003c');

function prepareTsx(code) {
  // bare JSX snippet -> wrap it in a component; components without an export -> export the last one
  if (!/\bexport\b/.test(code)) {
    const names = [...code.matchAll(/(?:function|const|let|class)\s+([A-Z]\w*)/g)].map(x => x[1]);
    if (names.length) code += `\nexport default ${names[names.length - 1]};`;
    else code = `export default function Snippet(){ return (<>\n${code}\n</>); }`;
  }
  return code;
}
// bundled exports often append files like "/* ---- Card.css ---- */ ...css..." after the component
function splitBundle(code) {
  const parts = code.split(/^\/\*\s*-{2,}\s*([^*\n]+?)\s*-{2,}\s*\*\/\s*$/m);
  let js = parts[0], css = '';
  for (let i = 1; i < parts.length; i += 2) {
    if (/\.(css|scss|sass|less)$/i.test(parts[i])) css += parts[i + 1] + '\n'; else js += '\n' + parts[i + 1];
  }
  return { js, css };
}
/* ---- the libraries a component needs ("Checking our libraries…") ----
   Components are written against a styling setup: Tailwind 3 or 4, and colour/motion variables defined by the
   site they come from. Reskin works out which, once, and every frame that shows the component (Library card,
   your page, popups, the download) loads the same thing: c.libs = { tw: 3|4, vars: ':root{…}', from }. */
const TW4_SRC = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.1.11/dist/index.global.js';
// Only strong signs: guessing Tailwind 4 wrongly breaks a component silently, so anything unclear stays on 3
function wantsTw4(code) { return /@theme\b|@import\s+["']tailwindcss["']|\b(bg|from|via|to)-linear-to-|\b[a-z][\w-]*-\(--[\w-]+\)|@custom-variant|\binset-shadow-|\btext-shadow-(2xs|xs|sm|md|lg)\b/.test(code); }
// custom properties the component reads: var(--x), Tailwind 4's (--x), and [--x:…]
function usedVars(code) { const s = new Set(); for (const m of code.matchAll(/(?:var\(|\(|\[)(--[\w-]+)/g)) s.add(m[1]); return [...s]; }
// a site's light-theme custom properties (:root, html, :host — also inside @layer), first value wins
function themeVarsFromCss(css) {
  const out = {};
  for (const m of css.matchAll(/(?:^|[{};])\s*((?::root|html|:host)(?:\s*,\s*(?::root|html|:host))*)\s*\{([^{}]*)\}/g))
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) if (!(d[1] in out)) out[d[1]] = d[2].trim();
  return out;
}
// the variables a component needs from a theme, plus whatever those refer to (--color-accent: var(--accent))
function varsFor(code, theme) {
  const need = new Set(usedVars(code)), out = {};
  for (let i = 0; i < 4; i++) [...need].forEach(n => { const v = theme[n]; if (v != null && !(n in out)) { out[n] = v; for (const r of v.matchAll(/var\((--[\w-]+)/g)) need.add(r[1]); } });
  return out;
}
// anything still undefined gets a sensible value by its name, so nothing renders invisible
function fallbackVar(n) {
  const k = n.toLowerCase();
  if (/dur|duration|speed/.test(k)) return /slow|long/.test(k) ? '.4s' : /fast|short|quick/.test(k) ? '.15s' : '.25s';
  if (/ease|easing|curve/.test(k)) return 'cubic-bezier(.2,.7,.2,1)';
  if (/radius|rounded/.test(k)) return '12px';
  if (/font|family/.test(k)) return 'inherit';
  if (/destructive|danger|error|red/.test(k)) return '#e5484d';
  if (/success|green/.test(k)) return '#30a46c';
  if (/warn|amber|yellow/.test(k)) return '#f5a524';
  if (/(^--|-)(fg|foreground|text|ink)\b|-fg-|foreground/.test(k)) return '#171717';
  if (/muted|subtle|secondary-fg|placeholder/.test(k)) return '#737373';
  if (/border|line|ring|stroke|divider/.test(k)) return '#e5e5e5';
  if (/accent|primary|brand/.test(k)) return '#171717';
  if (/surface|card|panel|popover|elevated|-2\b|muted/.test(k)) return '#f5f5f5';
  if (/bg|background|canvas|base/.test(k)) return '#fafafa';
  return null;
}
function varsCss(vars) { const e = Object.entries(vars || {}); return e.length ? ':root{' + e.map(([k, v]) => `${k}:${v}`).join(';') + '}' : ''; }
// shadcn's colour names for Tailwind 4 (it has no tailwind.config: names come from @theme)
const TW4_THEME_HSL = `@custom-variant dark (&:where(.dark, .dark *));
@theme inline{--color-background:hsl(var(--background));--color-foreground:hsl(var(--foreground));--color-card:hsl(var(--card));--color-card-foreground:hsl(var(--card-foreground));--color-popover:hsl(var(--popover));--color-popover-foreground:hsl(var(--popover-foreground));--color-primary:hsl(var(--primary));--color-primary-foreground:hsl(var(--primary-foreground));--color-secondary:hsl(var(--secondary));--color-secondary-foreground:hsl(var(--secondary-foreground));--color-muted:hsl(var(--muted));--color-muted-foreground:hsl(var(--muted-foreground));--color-accent:hsl(var(--accent));--color-accent-foreground:hsl(var(--accent-foreground));--color-destructive:hsl(var(--destructive));--color-border:hsl(var(--border));--color-input:hsl(var(--input));--color-ring:hsl(var(--ring));--radius-lg:var(--radius);--radius-md:calc(var(--radius) - 2px);--radius-sm:calc(var(--radius) - 4px)}`;
// themes that define plain colours (--background: #fafafa) are used as they are
const tw4Theme = vars => {
  const v = vars && (vars['--background'] || vars['--primary']);
  return v && !/^\s*[\d.]+\s+[\d.]+%/.test(v) ? TW4_THEME_HSL.replace(/hsl\((var\(--[\w-]+\))\)/g, '$1') : TW4_THEME_HSL;
};
/* ---- several files pasted at once → one component ----
   21st.dev's "Copy all files" ("// --- Component ---", "// --- Demo ---"), Reskin's own "/* ---- x.css ---- *\/" sections,
   "// components/ui/x.tsx" path lines, or Markdown code fences (an agent prompt). The files are joined into one module:
   imports between them are dropped (everything shares one scope now), the rest are merged so nothing is imported twice,
   and the demo — the part that uses the others — becomes what's shown. One file in, the same file out. */
function mergePastedFiles(text) { return joinFiles(splitPasted(text)) || String(text || ''); }
function splitPasted(text) {
  text = String(text || '');
  // Markdown: keep only the code blocks (named by their info string or the line above), not the instructions around them
  if (/^```/m.test(text)) {
    const blocks = [], re = /(?:^|\n)([^\n]*)\n```([^\n]*)\n([\s\S]*?)\n```/g; let m;
    while ((m = re.exec(text))) {
      const info = m[2].trim(), lang = info.split(/\s+/)[0].toLowerCase();
      if (/^(bash|sh|shell|zsh|console|powershell|ps1|json|md|markdown|text|txt)$/.test(lang)) continue;
      const named = (/title=["']([^"']+)["']/.exec(info) || /([\w@./-]+\.(?:tsx|jsx|ts|js|css))\b/.exec(info) || /([\w@./-]+\.(?:tsx|jsx|ts|js|css))\b/.exec(m[1]) || [])[1];
      blocks.push((named ? `// --- ${named} ---\n` : '') + m[3]);
    }
    if (blocks.length) text = blocks.join('\n\n');
  }
  const MARK = /^[ \t]*(?:\/\/[ \t]*-{2,}[ \t]*(.+?)[ \t]*-{2,}[ \t]*|\/\*[ \t]*-{2,}[ \t]*(.+?)[ \t]*-{2,}[ \t]*\*\/[ \t]*|\/\/[ \t]*(?:file:[ \t]*)?([\w@./-]+\.(?:tsx|jsx|ts|js|css))[ \t]*|([\w@./-]+\.(?:tsx|jsx|ts|js|css)))$/gim;
  const parts = []; let last = 0, name = '', m;
  while ((m = MARK.exec(text))) {
    const body = text.slice(last, m.index);
    if (body.trim()) parts.push({ name, code: body });
    name = (m[1] || m[2] || m[3] || m[4] || '').trim(); last = m.index + m[0].length;
  }
  if (text.slice(last).trim()) parts.push({ name, code: text.slice(last) });
  return parts;
}
// [{ name, code }] → one module, or null when there's nothing to join. Pasted, uploaded and linked files all come here.
function joinFiles(parts) {
  const isCss = p => /\.(css|scss|sass|less)$/i.test(p.name) || (!/\b(import|export|function|const|return)\b/.test(p.code) && /[.#@a-z][^{}]*\{[^{}]*:[^{}]*\}/i.test(p.code));
  const js = parts.filter(p => !isCss(p)), css = parts.filter(isCss);
  if (parts.length < 2 || !js.length) return null;

  const IMPORT = /^[ \t]*import\s+(type\s+)?([\s\S]*?)\s+from\s+(['"])([^'"]+)\3[ \t]*;?[ \t]*$/gm, SIDE = /^[ \t]*import\s+(['"])([^'"]+)\1[ \t]*;?[ \t]*$/gm;
  const isLocal = s => /^(\.|\/|~\/|@\/|src\/)/.test(s), base = s => s.split('/').pop().replace(/\.(tsx|jsx|ts|js)$/, '').toLowerCase();
  // what each part defines and exports by default
  js.forEach(p => {
    p.defs = new Set([...p.code.matchAll(/^[ \t]*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)].map(x => x[1]));
    const d = /^[ \t]*export\s+default\s+(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/m.exec(p.code) || /^[ \t]*export\s+default\s+([A-Za-z_$][\w$]*)\s*;?[ \t]*$/m.exec(p.code) || /^[ \t]*export\s+default\s+\{\s*([A-Za-z_$][\w$]*)/m.exec(p.code);
    p.def = d ? d[1] : null;
  });
  // who uses whom: by file name, or by the names a file defines
  const fileOf = spec => js.find(p => p.name && base(p.name) === base(spec)) || null;
  const TAKES = /^[ \t]*(?:import|export)\s+(?:type\s+)?([\s\S]*?)\s+from\s+(['"])([^'"]+)\2/gm;
  const oldName = n => n.replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
  const homeOf = (p, spec, clause) => {
    if (!isLocal(spec)) return null;
    const f = fileOf(spec); if (f) return f === p ? null : f;
    const dm = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause), br = /\{([\s\S]*)\}/.exec(clause), named = br ? br[1].split(',').map(x => oldName(x)).filter(Boolean) : [];
    return js.find(o => o !== p && named.length && named.every(n => o.defs.has(n))) || (dm && js.find(o => o !== p && o.def === dm[1])) || null;
  };
  js.forEach(p => { p.uses = [...p.code.matchAll(TAKES)].map(x => homeOf(p, x[3], x[1])).filter(Boolean); });
  const used = new Set(js.flatMap(p => p.uses)), tops = js.filter(p => !used.has(p) && p.uses.length && [...p.defs].some(n => /^[A-Z]/.test(n)));
  // the one that's shown: a part called demo / usage / example / preview, else the only one nothing else uses, else the one that shows the others, else the last
  const show = js.find(p => /demo|usage|example|preview/i.test(p.name)) || (tops.length === 1 && tops[0]) || js.slice().reverse().find(p => js.some(o => o !== p && [...o.defs].some(n => new RegExp('<' + n + '\\b').test(p.code)))) || js[js.length - 1];
  // what a file needs goes before it
  const ordered = [], visit = (p, path) => { if (ordered.includes(p) || path.includes(p)) return; p.uses.forEach(u => visit(u, [...path, p])); ordered.push(p); };
  js.filter(p => p !== show).forEach(p => visit(p, [])); visit(show, []);
  // two files may use the same name for different things: the later one's is renamed, there and where it's imported
  const TOP = /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm;
  const taken = new Set(), everything = js.map(p => p.code).join('\n');
  [show, ...ordered.filter(p => p !== show)].forEach(p => {
    p.renamed = new Map();
    new Set([...p.code.matchAll(TOP)].map(x => x[1])).forEach(n => {
      if (!taken.has(n)) return taken.add(n);
      let k = 2; while (taken.has(`${n}_${k}`) || everything.includes(`${n}_${k}`)) k++;
      p.renamed.set(n, `${n}_${k}`); taken.add(`${n}_${k}`);
    });
  });
  const rename = (code, map) => {
    map.forEach((to, n) => {
      const id = n.replace(/\$/g, '\\$&');
      // not a property, an object key, a JSX attribute, or part of a string or a longer word
      code = code.replace(new RegExp(`(?<![\\w$'"\`-])(?<!(?<!\\.\\.)\\.)${id}(?![\\w$'"\`-])`, 'g'), (all, at, src) => {
        const before = src.slice(Math.max(0, at - 60), at), after = src.slice(at + n.length, at + n.length + 40);
        if (/^\s*\??:(?!:)/.test(after) && /[{,;]\s*$/.test(before)) return all;
        if (/^=(?:["'{])/.test(after)) return all;
        return to;
      });
    });
    return code;
  };
  const mods = new Map(), side = new Set(), shown = ordered;
  const mod = s => { if (!mods.has(s)) mods.set(s, { def: new Set(), ns: new Set(), named: new Set(), types: new Set() }); return mods.get(s); };
  js.forEach(p => {
    const also = new Map();   // names it imports from a file where they were renamed
    let code = p.code.replace(/^[ \t]*['"]use (client|server)['"];?[ \t]*$/gm, '');
    code = code.replace(/^[ \t]*export\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s+(['"])([^'"]+)\1[ \t]*;?[ \t]*$/gm, (all, q, s) => (isLocal(s) && fileOf(s) ? '' : all));   // passing another file's names on: they're here now
    code = code.replace(SIDE, (all, q, s) => { if (!(isLocal(s) && fileOf(s))) side.add(s); return ''; });
    code = code.replace(IMPORT, (all, type, clause, q, spec) => {
      const target = homeOf(p, spec, clause);
      const names = [], dm = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause), ns = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(clause), br = /\{([\s\S]*)\}/.exec(clause);
      const named = br ? br[1].split(',').map(s => s.trim()).filter(Boolean) : [];
      // another pasted file (by its path, or because another part defines every name): shared scope now
      const local = isLocal(spec) && (target || (named.length && named.every(n => js.some(o => o !== p && o.defs.has(n.replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim())))));
      if (local) {
        const now = n => { const o = target || js.find(x => x !== p && x.defs.has(n)); return (o && o.renamed.get(n)) || n; };
        if (dm && target && target.def && dm[1] !== now(target.def)) also.set(dm[1], now(target.def));
        named.forEach(n => { const [a, b] = n.replace(/^type\s+/, '').split(/\s+as\s+/).map(x => x.trim()); if ((b || a) !== now(a)) also.set(b || a, now(a)); });
        return '';
      }
      const e = mod(spec);
      if (type) { e.types.add(all.trim().replace(/;?$/, ';')); return ''; }
      if (dm) e.def.add(dm[1]);
      if (ns) e.ns.add(ns[1]);
      named.forEach(n => e.named.add(n));
      return '';
    });
    // only the shown part keeps a default export; the others' default becomes a plain one
    if (p !== show) code = code.replace(/^([ \t]*)export\s+default\s+(?=(?:async\s+)?(?:function|class)\b)/gm, '$1export ').replace(/^[ \t]*export\s+default\s+(?:[A-Za-z_$][\w$]*|\{[^}]*\})\s*;?[ \t]*$/gm, '');
    else code = code.replace(/^([ \t]*)export\s+default\s+\{\s*([A-Za-z_$][\w$]*)[^}]*\}\s*;?/m, '$1export default $2;');
    p.out = rename(code, new Map([...p.renamed, ...also])).replace(/^\s*\n/, '').replace(/\s+$/, '');
  });
  const head = [];
  side.forEach(s => head.push(`import '${s}';`));
  const bound = new Set(), first = n => (bound.has(n) ? false : !!bound.add(n));   // two packages with the same name in them (cn): the first one is used
  mods.forEach((e, s) => {
    // the same name from the same place, for its types in one file and for real in another: the real one does both
    const real = new Set([...e.def, ...e.ns, ...[...e.named].map(n => n.replace(/^type\s+/, '').split(/\s+as\s+/).pop())]), typed = new Set();
    e.types.forEach(t => {
      const one = /^import\s+type\s+(?:\*\s+as\s+)?([\w$]+)\s+from/.exec(t), set = /^import\s+type\s+\{([\s\S]*?)\}\s+from/.exec(t);
      if (one) { if (!real.has(one[1]) && !typed.has(one[1])) { typed.add(one[1]); head.push(t); } return; }
      if (!set) return head.push(t);
      const left = set[1].split(',').map(n => n.trim()).filter(n => { const k = n.split(/\s+as\s+/).pop(); if (!n || real.has(k) || typed.has(k)) return false; typed.add(k); return true; });
      if (left.length) head.push(`import type { ${left.join(', ')} } from '${s}';`);
    });
    e.ns.forEach(n => e.def.delete(n));   // `import React` and `import * as React`: one of them
    const spaces = [...e.ns].filter(first), defs = [...e.def].filter(first), named = [...e.named].filter(n => first(n.replace(/^type\s+/, '').split(/\s+as\s+/).pop()));
    spaces.forEach(n => head.push(`import * as ${n} from '${s}';`));
    if (defs.length || named.length) head.push(`import ${[defs[0], named.length ? `{ ${named.join(', ')} }` : ''].filter(Boolean).join(', ')} from '${s}';`);
    defs.slice(1).forEach(d => head.push(`import ${d} from '${s}';`));
  });
  return [head.join('\n'), ...shown.map(p => `// --- ${p.name || 'part'} ---\n${p.out}`),
    ...css.map(p => `/* ---- ${/\.\w+$/.test(p.name) ? p.name : (p.name || 'styles') + '.css'} ---- */\n${p.code.trim()}`)].filter(s => s && s.trim()).join('\n\n') + '\n';
}
// mount (optional): { name, props } — show that component with those props (Studio's component settings)
// opt.inspect: click-to-edit mode — compile with source tags and run the part inspector
// opt.libs: the component's libraries (c.libs) — Tailwind 4 and its theme variables when it needs them
function tsxDoc(code, id, mount, opt = {}) {
  const bundle = splitBundle(code);
  code = bundle.js;
  const dark = /\bclassName=["'`][^"'`]*\bdark\b/.test(code) ? 'dark' : '';
  const L = opt.libs || {}, vars = varsCss(L.vars).replace(/<\/style/gi, '');
  // a theme's own colour names (--accent, --background) win over shadcn's defaults, so they come last
  const styling = L.tw === 4
    ? `<script src="${TW4_SRC}"><\/script><style type="text/tailwindcss">${tw4Theme(L.vars)}</style><style>${SHADCN_CSS}</style>`
    : `<script src="https://cdn.tailwindcss.com/3.4.16"><\/script><script>${TW_CONFIG}<\/script><style>${SHADCN_CSS}</style>`;
  return `<!doctype html><html class="${dark}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script type="importmap">${JSON.stringify(IMPORT_MAP)}<\/script>
${styling}${vars ? `<style>${vars}</style>` : ''}<style>${bundle.css.replace(/<\/style/gi, '')}</style>
<script src="https://unpkg.com/@babel/standalone@7.26.4/babel.min.js"><\/script>
</head><body><div id="root"></div>
<script>${__rkClosedLayer}
(${__probe})(${jsonForScript(id)}, false, 6000);<\/script>
<script>window.__CODE__=${jsonForScript(prepareTsx(code))};${mount ? `window.__RK_MOUNT=${jsonForScript(mount)};` : ''}${EXPORT_PINS ? `window.__RK_PINS=${jsonForScript(EXPORT_PINS)};` : ''}<\/script>
${opt.inspect ? `<script>window.__RK_INSPECT=true;\n${__rkTagPlugin}\n${__rkInspect}\n__rkInspect();<\/script>` : ''}
<script>${__shims}\n${__rkMount}\n${__runner}\n${__rkTransform}\n${__runner2}\n__runner2();<\/script></body></html>`;
}
// set while building a download: package versions fixed at that moment, so the downloaded site keeps working the same way
let EXPORT_PINS = null;
// every package a component imports without a version → "name@version" (today's latest, from the npm registry)
async function pinPackages(codes) {
  const names = new Set();
  codes.forEach(code => { for (const m of code.matchAll(/(?:^|\n)\s*import\s[^'"]*?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] || m[2]; if (!spec || /^(\.|\/|~\/|@\/|#|src\/|https?:|next(\/|$)|react(-dom)?(\/|$))/.test(spec) || /\.(css|scss|sass|less)$/.test(spec)) continue;
    const n = /^((?:@[^/]+\/)?[^/@]+)(@[^/]+)?/.exec(spec); if (n && !n[2]) names.add(n[1]);
  } });
  const pins = {}, missed = [];
  await Promise.all([...names].map(async n => {
    try { const r = await fetch('https://registry.npmjs.org/' + n.replace('/', '%2F') + '/latest'); const j = await r.json(); if (j.version) pins[n] = n + '@' + j.version; else missed.push(n); }
    catch { missed.push(n); }
  }));
  return { pins, missed };
}
const IMPORT_MAP = { imports: {
  'react': 'https://esm.sh/react@18.3.1', 'react/': 'https://esm.sh/react@18.3.1/',
  'react-dom': 'https://esm.sh/react-dom@18.3.1', 'react-dom/': 'https://esm.sh/react-dom@18.3.1/',
} };

/* ---- live remix: the target page itself, with the user's content swapped in ---- */
function liveContent(m) {
  const v = structuredClone(m), fix = im => im ? { ...im, src: resolveSrc(im.src) } : im;
  v.logo = fix(v.logo); v.hero.img = fix(v.hero.img);
  if (v.logo && v.logo.dark) v.logo.dark = resolveSrc(v.logo.dark);
  v.sections.forEach((s, i) => { s.imgs = s.imgs.map(fix); s.cards.forEach(c => { c.img = fix(c.img); }); s.liveHtml = liveParts(s.live, 'live-s' + i); delete s.live; });
  v.hero.liveHtml = liveParts([...(v.hero.video ? [v.hero.video] : []), ...(v.hero.live || [])], 'live-hero'); delete v.hero.live; delete v.hero.video;
  delete v.images;
  return v;
}
function placeholderDoc(msg) {
  return `<!doctype html><html><body style="margin:0;display:grid;place-items:center;height:100vh;font:20px system-ui;color:#6f6a63;background:#f5f3ef;text-align:center;padding:40px">${esc(msg)}</body></html>`;
}
// Changes made to a style in the inspector: { selector: { property: value } }. They go last, over everything else.
const tweakCss = s => Object.entries(s.tweaks || {}).map(([sel, css]) => `${sel}{${Object.entries(css).map(([k, v]) => `${k}:${v}!important`).join(';')}}`).join('\n').replace(/</g, '\\3c ');
function liveDoc(m, s, opt) {
  const t = designFor(s);
  if (!t) return placeholderDoc(`Load “${s.target}” as the design again to see this animated remix.`);
  const T = t.tokens;
  const brand = s.recolor ? brandColor() : null;
  const from = T.accent || (T.btn && T.btn.bg) || null;
  const recolor = brand && from ? { from, to: brand, mono: !T.accent } : null;
  const ST = state.srcTokens;
  const font = s.myFont && ST ? { stack: ST.bodyFont, faces: ST.faces, links: ST.fontLinks } : null;
  const motion = T.motion || null;
  const data = { content: liveContent(m), opts: { thumb: !!opt.thumb, recolor, font, motion } };
  const tag = `<script>(${__transplant})(${jsonForScript(data)});<\/script><script>${__rkClosedLayer}
(${__rkUnstick})();<\/script>` + (s.tweaks ? `<style>${tweakCss(s)}</style>` : '');
  const html = injectHeadStart(t.liveBase, SRCDOC_SHIM), i = html.toLowerCase().lastIndexOf('</body>');
  return i >= 0 ? html.slice(0, i) + tag + html.slice(i) : html + tag;
}
// A design runs here as "about:srcdoc", and plenty of site code builds addresses from its own location
// (new URL(path, location.href)) — that throws, and the loader, split text, 3D… never start. Resolve against the
// page's real address (its <base>) instead. Goes first in <head>, before any of the design's scripts.
function __rkSrcdocShim() {
  var U = window.URL; if (!U || U.__rk) return;
  function P(u, b) {
    if (arguments.length > 1) { try { return new U(u, b); } catch (e) { try { return new U(u, document.baseURI); } catch (e2) { throw e; } } }
    try { return new U(u); } catch (e) { try { return new U(u, document.baseURI); } catch (e3) { throw e; } }
  }
  P.prototype = U.prototype; P.__rk = true;
  ['createObjectURL', 'revokeObjectURL', 'canParse', 'parse'].forEach(function (k) { if (U[k]) P[k] = U[k].bind(U); });
  window.URL = P;
  // Single-page apps (Next.js, Nuxt, SvelteKit…) write their real address into history on start. A sandboxed srcdoc page
  // can't hold another site's address, so that throws and the app falls over to its error screen. Keep the page where it is.
  ['pushState', 'replaceState'].forEach(function (k) {
    var orig = history[k]; if (!orig) return;
    history[k] = function (st, t, url) { try { return orig.call(history, st, t, url); } catch (e) { try { return orig.call(history, st, t); } catch (e2) {} } };
  });
  // Storage and cookies throw in a sandboxed page; sites that touch them on start would stop there. Give them a scratch copy.
  function mem() { var d = {}; return { getItem: function (k) { return k in d ? d[k] : null; }, setItem: function (k, v) { d[k] = String(v); }, removeItem: function (k) { delete d[k]; }, clear: function () { d = {}; }, key: function (i) { return Object.keys(d)[i] || null; }, get length() { return Object.keys(d).length; } }; }
  ['localStorage', 'sessionStorage'].forEach(function (k) {
    var ok = false; try { ok = !!window[k] && (window[k].length, true); } catch (e) {}
    if (!ok) try { Object.defineProperty(window, k, { value: mem(), configurable: true }); } catch (e) {}
  });
  try { document.cookie; } catch (e) {
    var jar = '';
    try { Object.defineProperty(document, 'cookie', { get: function () { return jar; }, set: function (v) { var kv = String(v).split(';')[0]; jar = jar ? jar + '; ' + kv : kv; }, configurable: true }); } catch (e2) {}
  }
}
const injectHeadStart = (html, tag) => { const m = /<head[^>]*>/i.exec(html); return m ? html.slice(0, m.index + m[0].length) + tag + html.slice(m.index + m[0].length) : tag + html; };
const SRCDOC_SHIM = `<script>(${__rkSrcdocShim})();<\/script>`;
// A design's own scripts run its loader, its reveals and its transitions. When one of them can't finish here (it waits
// on a service, a module or a font that never arrives), the page would sit behind its loading screen or stay
// invisible. This steps in only for what's stuck: animations that do run are left alone.
function __rkUnstick() {
  var W = window, D = document, done = [];
  function cs(el) { return W.getComputedStyle(el); }
  function opaque(c) { var m = /rgba?\(([^)]+)\)/.exec(c.backgroundColor); if (c.backgroundImage && c.backgroundImage !== 'none') return true; if (!m) return false; var a = m[1].split(','); return a.length < 4 || +a[3] > 0.5; }
  function fade(el, how) {
    if (done.indexOf(el) >= 0) return; done.push(el);
    el.style.setProperty('transition', 'opacity .6s ease, visibility 0s linear .6s', 'important');
    el.style.setProperty('opacity', '0', 'important'); el.style.setProperty('pointer-events', 'none', 'important');
    setTimeout(function () { el.style.setProperty('visibility', 'hidden', 'important'); }, 650);
    if (how) try { console.info('[reskin] ' + how); } catch (e) {}
  }
  function show(el) {
    if (done.indexOf(el) >= 0) return; done.push(el);
    el.style.setProperty('transition', 'opacity .7s cubic-bezier(.2,.7,.2,1), transform .7s cubic-bezier(.2,.7,.2,1)', 'important');
    el.style.setProperty('visibility', 'visible', 'important'); el.style.setProperty('opacity', '1', 'important');
    if (/matrix/.test(cs(el).transform)) el.style.setProperty('transform', 'none', 'important');
  }
  // 1. a loading screen: fixed, on top of everything, covering the window, still there
  function covers() {
    // what's on top at the middle of the window and its fixed ancestors — a page whose text is split into thousands
    // of letters would push a loader past any fixed-size scan. A loader that lets clicks through is still on top.
    var out = [], top = D.elementFromPoint(innerWidth / 2, innerHeight / 2), cand = [];
    for (var x = top; x && x !== D.body && x !== D.documentElement; x = x.parentElement) cand.push(x);
    var fx = D.body ? D.body.querySelectorAll('body > *, body > * > *') : [];
    for (var j = 0; j < fx.length; j++) if (cand.indexOf(fx[j]) < 0) cand.push(fx[j]);
    cand.forEach(function (el) {
      var c = cs(el); if (c.position !== 'fixed' || c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return;
      var r = el.getBoundingClientRect(); if (r.width < innerWidth * 0.85 || r.height < innerHeight * 0.85 || !opaque(c)) return;
      if (top && (el === top || el.contains(top))) { out.push(el); return; }
      if (c.pointerEvents === 'none') {   // click-through: check whether it would be the one on top
        var was = el.style.getPropertyValue('pointer-events'), pri = el.style.getPropertyPriority('pointer-events'), t2 = null;
        try { el.style.setProperty('pointer-events', 'auto', 'important'); t2 = D.elementFromPoint(innerWidth / 2, innerHeight / 2); }
        finally { if (was) el.style.setProperty('pointer-events', was, pri); else el.style.removeProperty('pointer-events'); }
        if (t2 && (el === t2 || el.contains(t2))) out.push(el);
      }
    });
    return out;
  }
  // 2. words and pictures on screen that are still invisible, waiting for a script that won't come
  function stuck() {
    var all = D.body ? D.body.querySelectorAll('h1,h2,h3,h4,p,li,a,button,img,picture,video,figure,[class*="title"],[class*="text"],[class*="reveal"],[class*="char"],[class*="word"],[class*="line"],[data-aos],[data-scroll],[data-animate]') : [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i], r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
      var c = cs(el); if (c.display === 'none') continue;
      if (!(c.visibility === 'hidden' || +c.opacity < 0.05)) continue;
      // only the outermost stuck piece: if its parent is hidden too, the parent is the one to show
      var top = el; for (var p = el.parentElement; p && p !== D.body; p = p.parentElement) { var pc = cs(p); if (pc.visibility === 'hidden' || +pc.opacity < 0.05) top = p; else break; }
      // hidden on purpose: closed popups, forms, menus, dropdowns, dialogs, and anything Reskin itself set aside
      if (__rkClosedLayer(el, c) || (top !== el && __rkClosedLayer(top, cs(top)))) continue;
      var fixedLayer = false; for (var x = top; x && x !== D.body; x = x.parentElement) if (cs(x).position === 'fixed') { fixedLayer = true; break; }
      if (fixedLayer) continue;
      show(top);
    }
  }
  // 3. a dialog that opens over the page on arrival (a country picker, a newsletter sign-up). Closed through its own
  // close() for a <dialog>, otherwise hidden with its dimmed backdrop — never by clicking anything in it.
  var dlgDone = false;
  function dialogs() {
    if (dlgDone) return; dlgDone = true;
    var list = D.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i], c = cs(el), r = el.getBoundingClientRect();
      if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05 || r.width * r.height < innerWidth * innerHeight * 0.25) continue;
      if (!/fixed|absolute/.test(c.position) && el.tagName !== 'DIALOG') continue;
      if (el.tagName === 'DIALOG' && typeof el.close === 'function') { try { el.close(); } catch (e) {} }
      if (el.tagName !== 'DIALOG' || el.open) fade(el, 'a dialog that opened over the page — set aside so your page shows');
      var bd = el.previousElementSibling;   // its backdrop: a fixed, see-through layer over the whole window
      if (bd) { var bc = cs(bd), br = bd.getBoundingClientRect(); if (bc.position === 'fixed' && br.width >= innerWidth * 0.9 && br.height >= innerHeight * 0.9 && !bd.querySelector('a,button,h1,h2')) fade(bd); }
      [D.documentElement, D.body].forEach(function (x) { if (cs(x).overflow === 'hidden') x.style.setProperty('overflow', 'auto', 'important'); });
    }
  }
  var seenAt = new WeakMap();
  function check() {
    dialogs();
    covers().forEach(function (el) { var t = seenAt.get(el); if (!t) seenAt.set(el, Date.now()); else if (Date.now() - t > 1500) fade(el, 'a loading screen never finished — hidden so your page shows'); });
    stuck();
  }
  // give the design's own loader time to do its thing first
  setTimeout(function () { check(); setInterval(check, 1200); }, 3500);
  // things that only appear once scrolled to: if they're still invisible a moment after arriving, show them
  var st = 0; addEventListener('scroll', function () { clearTimeout(st); st = setTimeout(stuck, 1400); }, { passive: true });
}
function withProbe(html, id) {
  html = injectHeadStart(html, SRCDOC_SHIM);
  const tag = `<script>${__rkClosedLayer}
(${__probe})(${jsonForScript(id)}, true, 7000);<\/script>`;
  const i = html.toLowerCase().lastIndexOf('</body>');
  return i >= 0 ? html.slice(0, i) + tag + html.slice(i) : html + tag;
}
function runSandbox(build, timeout = 25000) {
  return new Promise((resolve, reject) => {
    const id = 'r' + Math.random().toString(36).slice(2);
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.className = 'sandbox-runner';
    const done = () => { removeEventListener('message', onMsg); clearTimeout(timer); f.remove(); };
    const onMsg = e => {
      if (e.source !== f.contentWindow || !e.data || e.data.__reskin !== id) return;
      done(); e.data.error ? reject(new Error(e.data.error)) : resolve(e.data);
    };
    addEventListener('message', onMsg);
    const timer = setTimeout(() => { done(); reject(new Error('Rendering took too long')); }, timeout);
    f.srcdoc = build(id);
    document.body.appendChild(f);
  });
}

/* ---- files, folders and saved-page assets ---- */
const CODE_EXT = /\.(html?|xhtml|tsx|jsx|ts|js|txt)$/i;
// The other files a component's code asks for and didn't come with. What Reskin has its own version of doesn't count.
function missingFiles(code) {
  const out = new Set();
  for (const m of splitBundle(code).js.matchAll(/^[ \t]*(?:import|export)\s+(?!type\b)[\s\S]*?\sfrom\s+['"]((?:\.|~\/|@\/|src\/)[^'"]+)['"]/gm))
    if (!/\/utils?$|\/cn$|\.(svg|png|jpe?g|webp|avif|gif|json|css|scss)$|\/ui\/(button|card|input|badge|label|tabs|accordion|dialog|switch|avatar|separator|textarea|checkbox|select|tooltip)$/i.test(m[1])) out.add(m[1].split('/').pop());
  return [...out];
}
// Files picked or dropped together: the ones that use each other become one component. → [{ name, kind, code }], plus
// helpers nothing here uses (they can't be shown on their own).
function groupCodeFiles(list) {
  const base = s => s.split('/').pop().replace(/\.(tsx|jsx|ts|js|css|scss)$/, '').toLowerCase();
  const html = list.filter(f => /\.html?$/i.test(f.name)), js = list.filter(f => /\.(tsx|jsx|ts|js)$/i.test(f.name)), css = list.filter(f => /\.(css|scss)$/i.test(f.name));
  const group = new Map(js.map(f => [f, f])), top = f => { while (group.get(f) !== f) f = group.get(f); return f; };
  js.forEach(f => { for (const m of f.code.matchAll(/\bfrom\s+['"]((?:\.|~\/|@\/|src\/)[^'"]+)['"]/g)) { const o = js.find(x => x !== f && base(x.name) === base(m[1])); if (o) group.set(top(f), top(o)); } });
  const sets = [...new Set(js.map(top))].map(t => js.filter(f => top(f) === t)), helpers = [];
  const items = html.map(f => ({ name: f.name.replace(/\.\w+$/, ''), kind: 'html', code: f.code }));
  const show = sets.filter(s => { const ok = s.some(f => /\.(tsx|jsx)$/i.test(f.name) || /<[A-Za-z][\w.]*[\s/>]/.test(f.code)); if (!ok) helpers.push(...s); return ok; });
  show.forEach(s => {
    const styles = css.filter(x => show.length === 1 || s.some(f => f.code.includes(x.name) || base(f.name) === base(x.name).replace(/\.module$/, '')));
    const main = s.find(f => /\.(tsx|jsx)$/i.test(f.name) && !s.some(o => o !== f && [...o.code.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].some(m => base(m[1]) === base(f.name)))) || s[0];
    items.push({ name: main.name.replace(/\.\w+$/, ''), kind: 'tsx', code: joinFiles([...s, ...styles]) || main.code });
  });
  return { items, helpers };
}
function detectKind(text, name = '') {
  if (/\.(tsx|jsx|ts|js)$/i.test(name)) return 'tsx';
  if (/\.(html?|xhtml)$/i.test(name)) return 'html';
  const t = text.trim();
  if (/^(<!doctype|<html|<head|<body|<meta|<!--)/i.test(t)) return 'html';
  if (/\bimport\s[\s\S]+?\sfrom\s|export\s+(default\s+)?(function|const|class)|className=|=>\s*\(?\s*</.test(t) || /<[A-Z][A-Za-z]*(\.[A-Z]\w*)?[\s>/]/.test(t)) return 'tsx';
  return 'html';
}
async function filesFromDrop(dt) {
  const entries = [...dt.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length) return [...dt.files];
  const out = [];
  async function walk(entry) {
    if (entry.isFile) { const f = await new Promise((r, j) => entry.file(r, j)); f._path = entry.fullPath; out.push(f); }
    else if (entry.isDirectory) {
      const rd = entry.createReader(); let batch;
      do { batch = await new Promise((r, j) => rd.readEntries(r, j)); for (const e of batch) await walk(e); } while (batch.length);
    }
  }
  for (const e of entries) await walk(e);
  return out;
}
// A saved page comes as the page plus its "<name>_files" folder (Chrome/Edge), "<name>_data" or "<name>-Dateien" (other
// browsers): dropped together, picked as a folder, or zipped. The page is the shallowest .htm/.html that isn't inside
// one of those folders (they can hold .htm files of their own: embedded frames), best of all one whose folder came too.
const ASSET_DIR = /(_files|_data|-dateien|-fichiers|_archivos|-bestanden)$/i;
function splitFiles(files) {
  const pathOf = f => f._path || f.webkitRelativePath || f.name;
  const dirs = f => pathOf(f).replace(/^\/+/, '').split('/').slice(0, -1);
  const depth = f => dirs(f).length;
  const stem = f => f.name.replace(/\.[^.]+$/, '').toLowerCase();
  const folders = new Set(files.flatMap(f => dirs(f).map(d => d.toLowerCase())));
  const inAssets = f => dirs(f).some(d => ASSET_DIR.test(d));
  const hasFolder = f => [...folders].some(d => ASSET_DIR.test(d) && d.replace(ASSET_DIR, '') === stem(f));
  const rank = f => (inAssets(f) ? 100 : 0) + (hasFolder(f) ? 0 : 10) + depth(f);
  const mains = files.filter(f => CODE_EXT.test(f.name) && !/\.js$/i.test(f.name) || /\.(tsx|jsx)$/i.test(f.name)).sort((a, b) => rank(a) - rank(b));
  const top = Math.min(...files.map(depth));
  // only pages inside a _files folder: that's the folder on its own, not a page
  const main = mains[0] && !inAssets(mains[0]) ? mains[0] : mains.length ? undefined : files.find(f => /\.js$/i.test(f.name) && depth(f) <= top);
  const assets = new Map();
  files.forEach(f => { if (f !== main) assets.set(f.name.toLowerCase(), f); });
  return { main, assets };
}
// Files from a picker or a drop, ready for splitFiles: a folder's files keep their path, and a .zip is opened.
async function pageFiles(list) {
  const out = [];
  for (const f of list) {
    if (/\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed') {
      try { out.push(...await unzip(f)); } catch (e) { console.warn('Reskin: could not open', f.name, e); out.push(f); }
    } else { if (!f._path && f.webkitRelativePath) f._path = '/' + f.webkitRelativePath; out.push(f); }
  }
  return out;
}
// A .zip's files, with the browser's own inflate (DecompressionStream). Stored and deflated entries; no encryption, no zip64.
async function unzip(zip) {
  const buf = new Uint8Array(await zip.arrayBuffer()), v = new DataView(buf.buffer);
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('not a zip');
  const count = v.getUint16(end + 10, true), out = [];
  let at = v.getUint32(end + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count && v.getUint32(at, true) === 0x02014b50; n++) {
    const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true), extra = v.getUint16(at + 30, true), note = v.getUint16(at + 32, true), local = v.getUint32(at + 42, true);
    const name = dec.decode(buf.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extra + note;
    if (name.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store)/.test(name) || flags & 1) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), raw = buf.subarray(start, start + size);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else continue;
    const f = new File([data], name.split('/').pop()); f._path = '/' + name; out.push(f);
  }
  return out;
}
// A folder picker (Chrome, Edge, Firefox and Safari all support webkitdirectory): calls back with the folder's files.
function pickFolder(cb) {
  const i = document.createElement('input'); i.type = 'file'; i.webkitdirectory = true; i.multiple = true;
  i.onchange = () => { const fs = [...i.files]; if (fs.length) cb(fs); };
  i.click();
}
const readDataUrl = f => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(null); fr.readAsDataURL(f); });

// Trackers and cookie banners, matched only by where they load from (a script's src) or by their own loader snippet
// (a short inline script). Never by a word that could appear inside a site's own code ("heap.", "ga(", "intercom").
const TRACKER_SRC = /googletagmanager\.com|google-analytics\.com|doubleclick\.net|connect\.facebook\.net|static\.hotjar\.com|clarity\.ms\/|cdn\.segment\.(com|io)|plausible\.io\/js|static\.ads-twitter\.com|analytics\.tiktok\.com|snap\.licdn\.com|klaviyo\.com|\/_vercel\/(speed-)?insights|cdn\.mxpnl\.com|heapanalytics\.com|fullstory\.com|(us|eu)-assets\.i\.posthog\.com|widget\.intercom\.io|js\.intercomcdn\.com|js\.hs-(scripts|analytics|banner)\.(com|net)|consent\.cookiebot\.com|cdn\.cookielaw\.org|cookieyes\.com|cdn\.iubenda\.com|usercentrics\.eu|app\.termly\.io|cookie-script\.com|quantcast\.(com|mgr)|sdk\.privacy-center\.org|consentmanager\.net|\/complianz-gdpr|\/borlabs-cookie/i;
const TRACKER_INLINE = /googletagmanager\.com|google-analytics\.com|function gtag\(|gtag\(\s*['"](js|config|consent)|connect\.facebook\.net|fbq\(\s*['"]init|analytics\.tiktok\.com|static\.hotjar\.com|www\.clarity\.ms|cdn\.segment\.com|static\.klaviyo\.com|var complianz\s*=|\bcmplz_|Cookiebot\b|OptanonWrapper|heap\.load\(|posthog\.init\(|mixpanel\.init\(|window\.Intercom\(|_linkedin_partner_id|\b_hsq\s*=/;
const isTracker = s => { const src = s.getAttribute('src'); return src ? TRACKER_SRC.test(src) : s.textContent.length < 8000 && TRACKER_INLINE.test(s.textContent); };
// Pictures that only load when you scroll to them keep their address somewhere else (data-src, or a copy in <noscript>)
function wakePictures(doc) {
  const EMPTY = /^(data:image\/(gif|svg|png)[^,]{0,40},.{0,400}$|about:blank$|#?$)|(^|\/)(blank|spacer|pixel|placeholder|loading|lazy)[\w-]*\.(gif|png|svg|jpe?g)/i;
  const biggest = set => { const all = String(set || '').split(/,\s+/).map(x => x.trim().split(/\s+/)).filter(x => x[0]); return all.length ? all.sort((a, b) => (parseFloat(b[1]) || 1) - (parseFloat(a[1]) || 1))[0][0] : ''; };
  doc.querySelectorAll('noscript').forEach(n => {
    const at = n.previousElementSibling, img = at && (at.matches('img') ? at : at.querySelector('img'));
    const real = /<img\b/i.test(n.textContent + n.innerHTML) && new DOMParser().parseFromString(n.textContent.includes('<img') ? n.textContent : n.innerHTML, 'text/html').querySelector('img[src]');
    if (img && real && EMPTY.test(img.getAttribute('src') || '')) ['src', 'srcset', 'alt'].forEach(a => { if (real.getAttribute(a)) img.setAttribute(a, real.getAttribute(a)); });
  });
  doc.querySelectorAll('img').forEach(img => {
    const now = img.getAttribute('src') || ''; if (!EMPTY.test(now)) return;
    const get = list => list.map(a => img.getAttribute(a)).find(v => v && v.trim());
    const pic = img.closest('picture'), source = pic && pic.querySelector('source[srcset],source[data-srcset]');
    const real = get(['data-src', 'data-lazy-src', 'data-original', 'data-lazy', 'data-url', 'data-image', 'data-img-src', 'data-hi-res-src'])
      || biggest(img.getAttribute('srcset') || get(['data-srcset', 'data-lazy-srcset']) || (source && (source.getAttribute('srcset') || source.getAttribute('data-srcset'))));
    if (real && !/^(data:|about:)/i.test(real.trim())) img.setAttribute('src', real.trim());   // whatever it's called: a photo can be lazy.jpg
  });
}
// A page kept hidden until its scripts start it (<div class="root hide">, <main hidden>, style="display:none"): a page
// read without running them would show nothing. Show the layer that holds most of the page's words; the popups and
// loaders inside it keep their own hiding.
const GATE_CLASS = /^(hide|hidden|is-hidden|d-none|invisible|js-hide|not-loaded|is-loading)$/;
function showGated(doc) {
  if (!doc.body) return;
  const words = el => { let n = 0; const w = doc.createTreeWalker(el, 4); for (let t; (t = w.nextNode());) if (!t.parentElement.closest('script,style,noscript,template')) n += t.nodeValue.replace(/\s+/g, ' ').trim().length; return n; };
  const total = words(doc.body); if (total < 200) return;
  for (const el of doc.body.querySelectorAll('[class],[hidden],[style*="display"]')) {
    const gated = el.hasAttribute('hidden') || /display\s*:\s*none/i.test(el.getAttribute('style') || '') || [...el.classList].some(c => GATE_CLASS.test(c));
    if (!gated || el.closest('dialog,[role="dialog"],[aria-modal="true"],nav')) continue;
    if (/popup|modal|overlay|dialog|drawer|menu|preload|loader|cookie|consent|transition|form/i.test(el.className + ' ' + el.id)) continue;
    if (words(el) < total * 0.5) continue;
    el.removeAttribute('hidden'); [...el.classList].forEach(c => GATE_CLASS.test(c) && el.classList.remove(c));
    if (/display\s*:\s*none/i.test(el.getAttribute('style') || '')) el.setAttribute('style', el.getAttribute('style').replace(/display\s*:\s*none\s*(!important)?;?/gi, ''));
  }
}
// Cookie and consent notices are part of no page: a dialog, or a bar named for cookies, that asks to accept or refuse
function dropConsent(doc) {
  if (!doc.body) return;
  const NAME = /cookie|consent|gdpr|cmplz|onetrust|cookiebot|cybot|termly|iubenda|usercentrics|cc-(window|banner)/i, ASK = /\b(accept|allow|agree|deny|decline|reject|refuse|preferences|got it)\b/i, WHAT = /cookie|consent|privacy|tracking/i;
  for (const el of [...doc.body.querySelectorAll('dialog,[role="dialog"],[role="alertdialog"],[aria-modal="true"],[id],[class]')]) {
    if (!el.isConnected || el.closest('main article')) continue;
    const named = NAME.test((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : ''));
    const box = /^(DIALOG)$/.test(el.tagName) || /dialog/.test(el.getAttribute('role') || '') || el.getAttribute('aria-modal') === 'true';
    if (!named && !box) continue;
    const t = el.textContent || '';
    if (t.length < 4000 && el.querySelector('button,a,[role="button"],input[type="button"],input[type="submit"]') && (/cookie/i.test(t) || box && WHAT.test(t)) && (ASK.test(t) || named && box)) el.remove();
  }
}
async function prepareHtml(text, assets) {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  wakePictures(doc);
  dropConsent(doc);
  showGated(doc);
  doc.querySelectorAll('meta[http-equiv]').forEach(m => /security-policy|refresh/i.test(m.getAttribute('http-equiv')) && m.remove());
  const visibleText = clean([...doc.body.querySelectorAll('*')].filter(e => !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName) && !e.children.length).map(e => e.textContent).join(' '));
  const runScripts = visibleText.length < 40 && !!doc.querySelector('script');
  // A saved page's own address (<base href>, http/https only) lets its root-relative CSS, images and scripts load
  // (Next.js: /_next/...). Anything else — a relative or data: base, a target — is dropped.
  let base = '';
  const baseEl = doc.querySelector('base[href]');
  if (baseEl) { try { const u = new URL(baseEl.getAttribute('href')); if (/^https?:$/.test(u.protocol)) base = u.href; } catch {} }
  doc.querySelectorAll('base').forEach(b => b.remove());
  // trackers never help a design render, and would report every preview back to the site's analytics
  doc.querySelectorAll('script').forEach(s => { if (isTracker(s)) s.remove(); });
  const code = siteFiles(doc);

  const isRel = u => u && !/^(data:|https?:|blob:|#|mailto:|tel:|javascript:|\/\/)/i.test(u.trim());
  const find = u => {
    if (!isRel(u)) return null;
    let n = u.split(/[?#]/)[0]; try { n = decodeURIComponent(n); } catch {}
    return assets.get(n.split('/').pop().toLowerCase()) || null;
  };
  const missing = new Set();
  // No <base>, and files it links to by relative path that weren't dropped with it: a saved page usually still says
  // where it lives (<link rel="canonical">, og:url). Load them from there — public http(s) addresses only — and say so.
  let guessed = '';
  if (!base) {
    const refs = [...doc.querySelectorAll('link[rel~="stylesheet"][href], script[src], img[src], source[src], video[poster]')].map(e => e.getAttribute('href') || e.getAttribute('src') || e.getAttribute('poster'));
    if (refs.some(u => isRel(u) && !find(u))) {
      const canon = doc.querySelector('link[rel~="canonical"][href]'), og = doc.querySelector('meta[property="og:url"][content]');
      const said = canon ? canon.getAttribute('href') : og ? og.getAttribute('content') : '';
      try {
        const u = new URL(said);
        const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[|.*\.(local|localhost|test|internal)$)/i.test(u.hostname);
        if (/^https?:$/.test(u.protocol) && !u.username && !local && u.hostname.includes('.')) { base = u.href; guessed = u.hostname; }
      } catch {}
    }
  }
  const fixCss = async css => {
    if (!css || !assets.size || !/url\(/.test(css)) return css;
    for (const m of [...css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)]) {
      const f = find(m[2]); if (!f || f.size > 6e6) continue;
      const d = await readDataUrl(f); if (d) css = css.split(m[0]).join(`url("${d}")`);
    }
    return css;
  };
  for (const l of doc.querySelectorAll('link[rel~="stylesheet"][href]')) {
    const href = l.getAttribute('href'), f = find(href);
    if (f) { const st = doc.createElement('style'); st.textContent = await fixCss(await f.text()); l.replaceWith(st); }
    else if (isRel(href) && !base) missing.add(href);
  }
  for (const st of doc.querySelectorAll('style')) st.textContent = await fixCss(st.textContent);
  for (const s of doc.querySelectorAll('script[src]')) {
    const src = s.getAttribute('src'), f = find(src);
    if (f) { const ns = doc.createElement('script'); for (const a of s.attributes) if (!/^(src|crossorigin|integrity)$/.test(a.name)) ns.setAttribute(a.name, a.value); ns.textContent = await f.text(); s.replaceWith(ns); }
    else if (isRel(src) && !base && runScripts) missing.add(src);
  }
  for (const el of doc.querySelectorAll('[src],[poster]')) {
    let local = false;
    for (const at of ['src', 'poster']) {
      const v = el.getAttribute(at); if (!isRel(v)) continue;
      const f = find(v);
      if (f && f.size < 6e6) { const d = await readDataUrl(f); if (d) { el.setAttribute(at, d); local = true; } }
      else if (!f && !base && el.tagName !== 'SCRIPT') missing.add(v);
    }
    if (el.hasAttribute('srcset') && (local || !base)) el.removeAttribute('srcset');   // with a base, srcset still resolves
  }
  for (const el of doc.querySelectorAll('[style*="url("]')) el.setAttribute('style', await fixCss(el.getAttribute('style')));
  if (base) { const b = doc.createElement('base'); b.setAttribute('href', base); doc.head.prepend(b); }
  // liveHtml keeps the design's own scripts: the animated remix runs them (sandboxed: allow-scripts only, so no
  // same-origin access, top navigation or popups). html is the script-free copy used for reading and previews.
  const liveHtml = '<!doctype html>\n' + doc.documentElement.outerHTML;
  if (!runScripts) doc.querySelectorAll('script').forEach(s => s.remove());
  const html = '<!doctype html>\n' + doc.documentElement.outerHTML;
  return { html, liveHtml, code, runScripts, base, guessed, missing: [...missing] };
}
function missingNote(missing) {
  if (!missing.length) return '';
  const dirs = [...new Set(missing.map(u => { try { u = decodeURIComponent(u); } catch {} return u.includes('/') ? u.split('/').slice(0, -1).join('/') : ''; }).filter(Boolean))];
  return `${missing.length} linked file${missing.length > 1 ? 's' : ''} missing${dirs.length ? ` from <b>${esc(dirs[0])}</b>` : ''}. Drop the page together with that folder so its CSS and images load.`;
}

/* =========================================================
   4. STYLE GENERATOR
   ========================================================= */
const R = (a, b) => a + Math.random() * (b - a);
const RI = (a, b) => Math.round(R(a, b));
const pick = a => a[Math.floor(Math.random() * a.length)];
const chance = p => Math.random() < p;
const wrapH = h => ((Math.round(h) % 360) + 360) % 360;
const hsl = (h, s, l, a) => `hsl(${wrapH(h)} ${s}% ${l}%${a != null ? ` / ${a}` : ''})`;
function lum(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const lin = c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  return .2126 * lin(f(0)) + .7152 * lin(f(8)) + .0722 * lin(f(4));
}
// a colour made darker (by -1) or lighter (1) until it can be read against another (its luminance)
function readable([h, s, l], other, by) {
  const c = () => { const a = lum(wrapH(h), s, l), b = other; return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
  while (c() < 4.6 && l > 12 && l < 92) l += by;
  return [h, s, l];
}
const ink = (h, s, l, dark = '#111') => lum(wrapH(h), s, l) > 0.2 ? dark : '#fff';

// rgb-array colour helpers (for sampled colours)
const Cx = {
  css: c => c ? (c[3] != null && c[3] < 0.99 ? `rgb(${c[0]} ${c[1]} ${c[2]} / ${c[3]})` : `rgb(${c[0]} ${c[1]} ${c[2]})`) : null,
  mix: (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] * (1 - t) + b[i] * t)).concat(1),
  lum: c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); },
  dist: (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]),
  hue: c => { const [r, g, b] = c.map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return wrapH(h * 60); },
  chroma: c => (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255,
};
Cx.on = c => Cx.lum(c) > 0.2 ? [17, 17, 17, 1] : [255, 255, 255, 1];

const HUES = [[0,'Crimson'],[16,'Ember'],[28,'Tangerine'],[42,'Amber'],[54,'Citrus'],[85,'Lime'],[140,'Emerald'],[165,'Jade'],[180,'Teal'],[195,'Lagoon'],[210,'Azure'],[225,'Cobalt'],[245,'Indigo'],[265,'Violet'],[285,'Orchid'],[305,'Magenta'],[325,'Fuchsia'],[345,'Rose']];
const hueName = h => { h = wrapH(h); let best = HUES[0], d = 999; for (const x of HUES) { const dd = Math.min(Math.abs(x[0] - h), 360 - Math.abs(x[0] - h)); if (dd < d) { d = dd; best = x; } } return best[1]; };

const FONTS = {
  'Inter':'400;600;700;800','DM Sans':'400;500;700','Manrope':'400;600;800','Outfit':'400;600;700','Sora':'400;600;700',
  'Space Grotesk':'400;500;700','JetBrains Mono':'400;700','Unbounded':'400;600;700','Playfair Display':'400;700;900',
  'Source Sans 3':'400;600','DM Serif Display':'400','Archivo Black':'400','Archivo':'400;600;800','Fraunces':'400;600;800',
  'Syne':'400;700;800','Fredoka':'400;500;600;700','Nunito':'400;700;800','Cormorant Garamond':'400;500;600','Montserrat':'400;500;600',
  'IBM Plex Sans':'400;600;700','IBM Plex Mono':'400;600','Instrument Serif':'400','Bricolage Grotesque':'400;600;800',
  'Work Sans':'400;600','Libre Franklin':'400;600;800','Space Mono':'400;700','Abril Fatface':'400','Poppins':'400;600;700;800',
  'Lora':'400;600','Bebas Neue':'400','Righteous':'400','Plus Jakarta Sans':'400;600;800','Newsreader':'400;600','Rubik':'400;600;800',
  'Jost':'300;400;500','Cinzel':'400;600;700','Karla':'300;400;500','Marcellus':'400','Bodoni Moda':'400;500','Italiana':'400','EB Garamond':'400;500','Inter Tight':'400;500;600;700','Hanken Grotesk':'400;500;600',
  'Schibsted Grotesk':'400;500;600;800','Geist':'400;500;600','Familjen Grotesk':'400;500;700',
  'Anton':'400','Oswald':'400;500;600;700','Funnel Display':'300;400;500;600;700','Funnel Sans':'300;400;500;600','Host Grotesk':'300;400;500;600;700',
};
const F = (d, b, dw = 700) => ({ d, b, dw });

// Six hand-made looks. Each has a few chosen palettes (the hue picks one) and font pairs set for it; no gradients, glows or badges.
const pal5 = (list, h) => list[Math.floor(wrapH(h) / 360 * list.length) % list.length];
const ARCH = {
  maison: {
    label: 'Maison', words: ['Maison', 'Atelier', 'Salon', 'Reserve', 'Cuvée', 'Ivory'],
    fonts: [F('Cormorant Garamond', 'Jost', 500), F('Instrument Serif', 'Inter Tight', 400), F('Bodoni Moda', 'Hanken Grotesk', 400), F('EB Garamond', 'Hanken Grotesk', 400), F('Newsreader', 'Inter Tight', 400)],
    make(h) {
      const [pn, bg, text, mark] = pal5([['Bone', [40, 30, 95], [30, 12, 10], [28, 30, 36]], ['Oxblood', [36, 33, 94], [350, 30, 12], [352, 45, 32]], ['Olive', [48, 25, 93], [80, 15, 11], [72, 28, 30]],
        ['Navy', [210, 20, 96], [220, 35, 13], [220, 40, 30]], ['Clay', [30, 35, 93], [20, 25, 12], [15, 45, 38]]], h);
      return { pn, pal: { bg: hsl(...bg), surface: hsl(bg[0], bg[1], bg[2] - 4), card: hsl(...bg), text: hsl(...text), muted: hsl(text[0], 8, 36), accent: hsl(...text), accentText: hsl(...bg), mark: hsl(...mark),
          border: hsl(text[0], 12, 82), heroBg: hsl(...bg), heroText: hsl(...text), navBg: hsl(...bg), ctaBg: hsl(...text), ctaText: hsl(...bg) },
        r: 0, btnR: 0, bw: 1, shadow: 'none', nav: 'center', hero: pick(['stack', 'stack', 'split']), heroAlt: 'center', compose: 'column', cards: pick(['plain', 'rows']),
        heads: 'stack', centerHeads: false, rules: true, navCaps: true, btnCaps: true, dls: '-0.01em', lh1: 1.02, h1: 104, heroPad: 150, secPad: 136, tall: true, bullet: '"—"' };
    }
  },
  noir: {
    label: 'Noir', words: ['Notte', 'Velvet', 'Onyx', 'Smoke', 'Midnight', 'Nocturne'],
    fonts: [F('Bodoni Moda', 'Jost', 400), F('Cormorant Garamond', 'Jost', 500), F('Italiana', 'Jost', 400), F('Playfair Display', 'Inter Tight', 400)],
    make(h) {
      const [pn, bg, text, mark] = pal5([['Champagne', [30, 8, 6], [40, 25, 90], [40, 40, 68]], ['Brass', [25, 10, 7], [38, 20, 88], [36, 50, 58]], ['Rosé', [345, 10, 7], [20, 25, 90], [10, 35, 72]],
        ['Smoke', [220, 8, 7], [210, 10, 90], [210, 14, 68]], ['Absinthe', [150, 10, 6], [60, 20, 88], [70, 30, 62]]], h);
      return { pn, pal: { bg: hsl(...bg), surface: hsl(bg[0], bg[1], bg[2] + 3), card: hsl(bg[0], bg[1], bg[2] + 3), text: hsl(...text), muted: hsl(text[0], 8, 66), accent: hsl(...mark), accentText: hsl(...bg), mark: hsl(...mark),
          border: hsl(text[0], 10, 20), heroBg: hsl(...bg), heroText: hsl(...text), navBg: hsl(...bg), ctaBg: hsl(bg[0], bg[1], bg[2] + 4), ctaText: hsl(...text) },
        r: 0, btnR: 0, bw: 1, shadow: 'none', nav: pick(['center', 'bar']), hero: 'cover', heroAlt: 'center', compose: 'stage', cards: pick(['plain', 'bordered']),
        heads: 'stack', centerHeads: true, rules: true, navCaps: true, btnCaps: true, heroCaps: true, brandCaps: true, dls: '0.02em', lh1: 1.02, h1: 92, heroPad: 170, secPad: 140, tall: true, bullet: '"—"' };
    }
  },
  swiss: {
    label: 'Swiss', words: ['Grid', 'Index', 'Raster', 'Modul', 'Kern', 'Plan'],
    fonts: [F('Inter Tight', 'Inter Tight', 600), F('Hanken Grotesk', 'Hanken Grotesk', 600), F('Schibsted Grotesk', 'Schibsted Grotesk', 600), F('Geist', 'Geist', 600), F('Familjen Grotesk', 'Familjen Grotesk', 500)],
    make(h) {
      const [pn, mark] = pal5([['Signal', [4, 85, 46]], ['Klein', [228, 85, 45]], ['Verde', [150, 65, 28]], ['Orange', [20, 95, 46]], ['Graphite', [0, 0, 38]]], h);
      const paper = chance(.5) ? '#fff' : hsl(40, 12, 97);
      return { pn, pal: { bg: paper, surface: hsl(40, 8, 94), card: paper, text: hsl(0, 0, 6), muted: hsl(0, 0, 36), accent: hsl(0, 0, 6), accentText: '#fff', mark: hsl(...mark),
          border: hsl(0, 0, 86), heroBg: paper, heroText: hsl(0, 0, 6), navBg: paper, ctaBg: hsl(0, 0, 6), ctaText: '#fff' },
        r: 0, btnR: 0, bw: 1, shadow: 'none', nav: 'bar', hero: pick(['big', 'split']), compose: 'rail', cards: pick(['rows', 'plain', 'lead']),
        heads: 'aside', centerHeads: false, rules: true, dls: '-0.045em', lh1: .94, h1: 120, heroPad: 130, secPad: 120, bullet: '"→"' };
    }
  },
  editorial: {
    label: 'Editorial', words: ['Gazette', 'Journal', 'Column', 'Press', 'Folio', 'Ledger'],
    fonts: [F('Instrument Serif', 'Inter Tight', 400), F('Playfair Display', 'Libre Franklin', 600), F('Fraunces', 'Libre Franklin', 400), F('Newsreader', 'Inter Tight', 500), F('DM Serif Display', 'Work Sans', 400)],
    make(h) {
      const [pn, mark] = pal5([['Vermilion', [8, 70, 42]], ['Ink', [215, 55, 32]], ['Racing', [152, 40, 25]], ['Ochre', [36, 70, 34]]], h);
      return { pn, pal: { bg: '#f5f2ea', surface: '#ece7db', card: '#f5f2ea', text: '#151412', muted: '#57524a', accent: '#151412', accentText: '#f5f2ea', mark: hsl(...mark),
          border: '#151412', heroBg: '#f5f2ea', heroText: '#151412', navBg: '#f5f2ea', ctaBg: hsl(...mark), ctaText: '#fff' },
        r: 0, btnR: 0, bw: 1, shadow: 'none', nav: 'center', hero: pick(['big', 'stack']), heroAlt: 'big', compose: 'column', cards: pick(['plain', 'lead', 'rows']),
        heads: 'stack', centerHeads: false, rules: false, navCaps: true, dls: '-0.02em', lh1: .98, h1: 116, heroPad: 120, secPad: 120, editorial: true, bullet: '"—"' };
    }
  },
  studio: {
    label: 'Studio', words: ['Studio', 'Form', 'Field', 'Basis', 'Frame', 'Plain'],
    fonts: [F('Geist', 'Geist', 600), F('Bricolage Grotesque', 'Inter', 600), F('DM Sans', 'DM Sans', 500), F('Manrope', 'Manrope', 700), F('Plus Jakarta Sans', 'Plus Jakarta Sans', 600)],
    make(h) {
      const [pn, bg, text] = pal5([['Stone', [40, 12, 94], [30, 8, 9]], ['Fog', [210, 14, 94], [215, 20, 10]], ['Sage', [100, 12, 92], [120, 12, 10]], ['Sand', [35, 30, 92], [25, 20, 10]], ['Blush', [15, 30, 94], [10, 15, 10]]], h);
      return { pn, pal: { bg: hsl(...bg), surface: hsl(bg[0], bg[1], bg[2] - 4), card: hsl(bg[0], 30, 99), text: hsl(...text), muted: hsl(text[0], 6, 38), accent: hsl(...text), accentText: hsl(bg[0], 30, 98), mark: hsl(text[0], 6, 38),
          border: hsl(bg[0], 8, 84), heroBg: hsl(...bg), heroText: hsl(...text), navBg: hsl(bg[0], 30, 99), ctaBg: hsl(...text), ctaText: hsl(bg[0], 30, 98) },
        r: 20, btnR: 999, bw: 1, shadow: 'none', nav: pick(['pill', 'bar']), hero: pick(['split', 'cover']), heroAlt: 'center', compose: 'boxed', cards: 'filled',
        heads: 'stack', centerHeads: chance(.5), dls: '-0.035em', lh1: 1, h1: 88, heroPad: 130, secPad: 112, bullet: '"•"' };
    }
  },
  block: {
    label: 'Colour block', words: ['Block', 'Poster', 'Signal', 'Banner', 'Plate', 'Field'],
    fonts: [F('Archivo', 'Archivo', 800), F('Bricolage Grotesque', 'Inter', 800), F('Schibsted Grotesk', 'Schibsted Grotesk', 800), F('Familjen Grotesk', 'Familjen Grotesk', 700), F('Fraunces', 'Inter', 600)],
    make(h) {
      const [pn, b] = pal5([['Oxblood', [352, 55, 27]], ['Forest', [155, 38, 20]], ['Ink blue', [222, 50, 22]], ['Rust', [16, 68, 38]], ['Teal', [186, 45, 22]]], h);
      const cream = [40, 40, 94], brand = hsl(...b);
      return { pn, pal: { bg: hsl(...cream), surface: hsl(40, 30, 89), card: hsl(...cream), text: hsl(b[0], 30, 10), muted: hsl(b[0], 10, 34), accent: brand, accentText: hsl(...cream), mark: brand,
          border: hsl(b[0], 15, 80), heroBg: brand, heroText: hsl(...cream), navBg: brand, navText: hsl(...cream), heroBtnBg: hsl(...cream), heroBtnText: brand, ctaBg: brand, ctaText: hsl(...cream) },
        r: 4, btnR: 999, bw: 1, shadow: 'none', nav: 'bar', hero: pick(['big', 'split']), compose: 'panels', cards: pick(['plain', 'filled']),
        heads: chance(.4) ? 'aside' : 'stack', centerHeads: false, rules: true, dls: '-0.04em', lh1: .95, h1: 112, heroPad: 130, secPad: 120, bullet: '"→"' };
    }
  },
};
// Expert looks (Pro): one full-screen scene per section, opened by the scroll. Original work, made to the craft level of
// scroll-told brand sites; it copies no one's design. The scene colours and the scroll story live in nightfallCss / motionCss.
ARCH.nightfall = {
  label: 'Nightfall', pro: true, words: ['Vespers', 'Nightfall', 'Portal', 'Afterhours', 'Reverie', 'Last call'],
  fonts: [F('Cinzel', 'Jost', 600), F('Bodoni Moda', 'Jost', 500), F('Italiana', 'Jost', 400)],
  make(h) {
    const [pn, mark] = pal5([['Crimson', [2, 68, 46]], ['Absinthe', [88, 42, 40]], ['Cobalt', [224, 68, 50]], ['Brass', [38, 62, 46]]], h);
    const ink = [30, 6, 7], paper = [40, 30, 93];
    return { pn, pal: { bg: hsl(...ink), surface: hsl(30, 6, 10), card: hsl(...ink), text: hsl(...paper), muted: hsl(40, 12, 70), accent: hsl(...paper), accentText: hsl(...ink), mark: hsl(...mark),
        border: hsl(40, 10, 30), heroBg: hsl(...ink), heroText: hsl(...paper), navBg: 'transparent', ctaBg: hsl(...mark), ctaText: hsl(...paper) },
      r: 0, btnR: 0, bw: 1, shadow: 'none', nav: 'pill', hero: 'center', cards: 'rows', heads: 'stack', centerHeads: false, rules: true,
      navCaps: true, btnCaps: true, heroCaps: true, brandCaps: true, dls: '0.01em', lh1: .9, h1: 150, heroPad: 120, secPad: 120, tall: true, bullet: '"—"',
      extraCss: nightfallCss(hsl(...ink), hsl(...paper), hsl(...mark)) };
  }
};
function nightfallCss(ink, paper, mark) {
  const grain = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
  return `body::before{content:"";position:fixed;inset:0;z-index:60;pointer-events:none;opacity:.08;mix-blend-mode:overlay;background:${grain}}
.hero{min-height:100svh;display:flex;align-items:center;text-align:center}
.hero .wrap{display:block;width:100%}
.hero h1{text-transform:uppercase;font-size:calc(clamp(52px,10.5vw,168px) * var(--fit,1));line-height:.88;letter-spacing:.01em;max-width:none;margin-inline:auto;text-wrap:balance}
.hero .hero-text>p{text-transform:uppercase;letter-spacing:.2em;font-size:13px;font-weight:300;max-width:36em;margin-inline:auto}
.hero .btns{justify-content:center}
.sec{min-height:100svh;display:flex;align-items:center;background:var(--bg);color:var(--text)}
.sec>.wrap{width:100%}
.sec:not(:has(h2)){min-height:0;padding:72px 0}
.sec h2{text-transform:uppercase;font-size:clamp(40px,6.6vw,108px);line-height:.92;letter-spacing:.01em;text-wrap:balance}
.sec-head p{text-transform:uppercase;letter-spacing:.14em;font-size:13px;font-weight:300}
.prose{max-width:34em;padding:18px 22px;border:1px solid currentColor;background:var(--bg);text-transform:uppercase;letter-spacing:.1em;font-size:13px;line-height:1.8}
.sec:nth-of-type(3n+2){--bg:${paper};--surface:${paper};--card:${paper};--text:${ink};--muted:${ink};--border:${ink};--accent:${ink};--accent-text:${paper}}
.sec:nth-of-type(3n){--bg:${mark};--surface:${mark};--card:${mark};--text:${paper};--muted:${paper};--border:${paper};--accent:${paper};--accent-text:${mark}}
.sec:nth-of-type(even) .prose{margin-left:auto}
footer{background:${ink};color:${paper}}`;
}
// Riviera (Pro): a slow, sunlit scroll. Warm ink on cream, serif capitals with their small words in lowercase italic,
// headlines whose words come up one by one as you scroll, pictures drifting inside their frames, and a deep scene
// every third section that opens like a window. Made for any site: no pictures, long titles and plain lists all hold up.
ARCH.riviera = {
  label: 'Riviera', pro: true, words: ['Riviera', 'Costiera', 'Terrazza', 'Limonaia', 'Belvedere', 'Marina'],
  fonts: [F('Italiana', 'Karla', 400), F('Cormorant Garamond', 'Karla', 500), F('Marcellus', 'Karla', 400)],
  make(h) {
    const [pn, bg, ink, sea] = pal5([['Sorrento', [40, 45, 96], [16, 43, 31], [208, 82, 24]], ['Amalfi', [45, 40, 95], [200, 35, 20], [44, 78, 46]],
      ['Terracotta', [30, 40, 95], [10, 45, 28], [80, 25, 33]], ['Noce', [35, 30, 93], [25, 30, 18], [355, 50, 38]]], h);
    return { pn, pal: { bg: hsl(...bg), surface: hsl(bg[0], bg[1], bg[2] - 4), card: hsl(...bg), text: hsl(...ink), muted: hsl(ink[0], 18, 40), accent: hsl(...ink), accentText: hsl(...bg), mark: hsl(...sea),
        border: hsl(ink[0], 20, 78), heroBg: hsl(...bg), heroText: hsl(...ink), navBg: hsl(...bg), ctaBg: hsl(...ink), ctaText: hsl(...bg) },
      r: 0, btnR: 0, bw: 1, shadow: 'none', nav: 'center', hero: 'center', cards: 'plain', heads: 'stack', centerHeads: true, rules: false,
      navCaps: true, btnCaps: true, brandCaps: true, dls: '0.04em', lh1: 1, h1: 120, heroPad: 150, secPad: 150, tall: true, bullet: '"—"', titleFx: true,
      extraCss: rivieraCss(hsl(...bg), hsl(...ink), hsl(...sea), hsl(bg[0], bg[1], bg[2] - 4)) };
  }
};
function rivieraCss(cream, ink, sea, sand) {
  return `.hero{min-height:92svh;display:flex;align-items:center;text-align:center}
.hero .wrap{display:block;width:100%}
.hero h1{text-transform:uppercase;font-weight:400;font-size:calc(clamp(46px,8.4vw,128px) * var(--fit,1));line-height:1;letter-spacing:.05em;max-width:none;margin-inline:auto;text-wrap:balance}
h1 em,h2 em{font-style:italic;text-transform:lowercase;letter-spacing:0;color:${sea}}
.hero .hero-text>p{font-size:15px;font-weight:300;letter-spacing:.06em;max-width:34em;margin-inline:auto}
.hero .btns{justify-content:center}
.hero-media{margin-top:64px;overflow:hidden}
.hero-media .img{height:min(58vh,620px);aspect-ratio:auto}
.hero-media .img,.gallery .img,.card-img{background-size:cover;background-position:50% 0%}
.sec{background:var(--bg);color:var(--text)}
.sec:has(h2){min-height:86svh;display:flex;align-items:center}
.sec>.wrap{width:100%}
.sec h2{text-transform:uppercase;font-weight:400;font-size:clamp(34px,5vw,76px);line-height:1.04;letter-spacing:.05em;text-wrap:balance}
.sec-head{text-align:center;margin-inline:auto}
.sec-head p{font-weight:300;letter-spacing:.04em}
.prose{max-width:32em;margin-inline:auto;padding:20px 24px;border:1px solid currentColor;text-transform:uppercase;letter-spacing:.12em;font-size:12.5px;line-height:1.9}
.sec:nth-of-type(3n+2){--bg:${sand};--surface:${sand};--card:${sand}}
.sec:nth-of-type(3n+1):not(:first-child){--bg:${ink};--surface:${ink};--card:${ink};--text:${cream};--muted:${cream};--border:${cream};--accent:${cream};--accent-text:${ink}}
.sec:nth-of-type(3n+1):not(:first-child) h2 em{color:inherit;opacity:.75}
.gallery{gap:28px}
.gallery .img:nth-child(even){margin-top:12vh}`;
}
/* ---- Five more expert looks (Pro). Each one changes the page's composition, type and motion, not only its colours,
   so no two read alike. All original work: they take a level of craft from the reference set (an illustrated
   explainer, a scroll-told investigation, a cinematic portfolio, a studio index, a publisher's shelf), never a layout.
   Every one works with any site: no pictures, long titles, plain lists, a sidebar menu and reduced motion all hold up. ---- */

// Field manual: an illustrated how-it-works page. Isometric paper, ink outlines with hard offset shadows, pastel
// tiles that press like keys, numbered steps, a checklist, a window-framed opening and a striped progress bar.
ARCH.manual = {
  label: 'Field manual', pro: true, words: ['Manual', 'Handbook', 'Playbook', 'Workshop', 'Primer', 'Blueprint'],
  fonts: [F('JetBrains Mono', 'Hanken Grotesk', 700), F('IBM Plex Mono', 'IBM Plex Sans', 600), F('Space Mono', 'Work Sans', 700)],
  make(h) {
    const [pn, a, b, c, d] = pal5([['Peach', '#fcd4ad', '#a9c5e8', '#cbbae6', '#bfe3c8'], ['Mint', '#bfe3c8', '#f6e3a1', '#a9c5e8', '#f7c6c0'],
      ['Sky', '#a9c5e8', '#fcd4ad', '#bfe3c8', '#e6d3f5'], ['Lemon', '#f6e3a1', '#cbbae6', '#fcd4ad', '#b9e0e6']], h);
    const paper = hsl(40, 38, 94), ink = hsl(30, 12, 11);
    return { pn, pal: { bg: paper, surface: hsl(40, 30, 90), card: a, text: ink, muted: hsl(30, 8, 32), accent: a, accentText: ink, mark: ink,
        border: ink, heroBg: 'transparent', heroText: ink, navBg: paper, ctaBg: d, ctaText: ink },
      r: 16, btnR: 12, bw: 2, shadow: 'none', nav: 'bar', hero: 'split', cards: 'bordered', heads: 'stack', centerHeads: false, rules: false,
      dls: '-0.03em', lh1: 1.02, h1: 76, heroPad: 56, secPad: 104, bullet: '"✓"', extraCss: manualCss(paper, ink, a, b, c, d) };
  }
};
function manualCss(paper, ink, a, b, c, d) {
  const hard = n => `${n}px ${n}px 0 ${ink}`;
  return `:root{--ink:${ink};--t1:${a};--t2:${b};--t3:${c};--t4:${d}}
body{background:repeating-linear-gradient(30deg,color-mix(in srgb,${ink} 7%,transparent) 0 1px,transparent 1px 26px),repeating-linear-gradient(150deg,color-mix(in srgb,${ink} 7%,transparent) 0 1px,transparent 1px 26px),${paper}}
h1,h2{letter-spacing:-.035em}
.nav{background:transparent;border:0;padding-top:18px}
.nav .wrap{background:${paper};border:2px solid var(--ink);border-radius:16px;height:64px;box-shadow:${hard(4)}}
.nav ul a{opacity:1;padding:7px 12px;border-radius:9px;border:2px solid transparent;transition:background-color .2s,border-color .2s}
.nav ul a:hover,.nav ul a[aria-current]{background:var(--t2);border-color:var(--ink);text-decoration:none}
.btn{border:2px solid var(--ink);box-shadow:${hard(3)};font-weight:700;transition:transform .15s,box-shadow .15s}
.btn:hover,.hero .btn:hover,.cta .btn:hover{transform:translate(-2px,-2px);box-shadow:${hard(5)};background:var(--t1);color:var(--ink)}
.btn:active{transform:translate(2px,2px);box-shadow:0 0 0 var(--ink)}
.btn.alt,.hero .btn.alt{background:${paper};color:var(--ink);border-color:var(--ink)}
.btn.alt:hover{opacity:1;background:var(--t2)}
.hero{padding-top:40px}
.hero>.wrap{background:${paper};border:2px solid var(--ink);border-radius:24px;box-shadow:${hard(8)};padding:84px 56px 56px;position:relative;max-width:1240px;margin-inline:auto;width:calc(100% - 96px)}
.hero>.wrap::before{content:"";position:absolute;left:0;right:0;top:0;height:40px;border-bottom:2px solid var(--ink);border-radius:22px 22px 0 0;background:radial-gradient(circle at 26px 50%,var(--t1) 6px,var(--ink) 6.5px 8px,transparent 8.5px),radial-gradient(circle at 50px 50%,var(--t2) 6px,var(--ink) 6.5px 8px,transparent 8.5px),radial-gradient(circle at 74px 50%,var(--t3) 6px,var(--ink) 6.5px 8px,transparent 8.5px),color-mix(in srgb,var(--t4) 45%,${paper})}
.hero h1{font-size:clamp(36px,5.6vw,calc(var(--h1) * var(--fit,1)))}
.hero p{opacity:.86}
.eyebrow{display:inline-block;font:700 12px/1 var(--fd);letter-spacing:.04em;text-transform:none;padding:8px 12px;border:2px solid var(--ink);border-radius:999px;background:var(--t3);opacity:1}
.eyebrow::before,.hero-center .eyebrow::after{content:none}
.hero-visual,.hero-media{border:2px solid var(--ink);border-radius:18px;box-shadow:${hard(10)};transform:perspective(1400px) rotateX(10deg) rotateY(-12deg) rotateZ(1deg);transition:transform .7s var(--ease);background:var(--t2)}
.hero-visual:hover,.hero-media:hover{transform:none}
.hero-media{margin-top:56px}
.hero-stats{border-top:2px dashed var(--ink)}
.hero-stats div{padding:12px 16px;border:2px solid var(--ink);border-radius:12px;background:var(--t4);box-shadow:${hard(3)}}
.hero-stats dt{font-size:28px}.hero-stats dd{letter-spacing:.02em;text-transform:none;font-size:13px;color:var(--ink)}
main{counter-reset:step}
.sec:has(h2){counter-increment:step}
.sec h2::before{content:none;display:block;width:max-content;font:700 13px/1 var(--fd);letter-spacing:0;padding:8px 13px;border:2px solid var(--ink);border-radius:999px;background:var(--t1);box-shadow:${hard(2)};margin-bottom:20px}
.sec:has(h2):nth-of-type(4n+2) h2::before{background:var(--t2)}.sec:has(h2):nth-of-type(4n+3) h2::before{background:var(--t3)}.sec:has(h2):nth-of-type(4n) h2::before{background:var(--t4)}
.cta h2::before{margin-inline:auto}
.sec.alt{background:transparent}
.sec-head .eyebrow{background:${paper}}
.cards{gap:26px}
.cards .card,.cards-rows .card,.cards-plain .card,.cards-lead .card{display:block;background:var(--t1);border:2px solid var(--ink);border-radius:18px;padding:28px;box-shadow:${hard(5)};transition:transform .2s var(--ease),box-shadow .2s var(--ease)}
.cards .card:nth-child(4n+2){background:var(--t2)}.cards .card:nth-child(4n+3){background:var(--t3)}.cards .card:nth-child(4n){background:var(--t4)}
.cards .card:hover{transform:translate(-3px,-3px);box-shadow:${hard(8)}}
.cards .card-img,.cards-rows .card-img{display:block;margin:-28px -28px 22px;border-radius:16px 16px 0 0;border-bottom:2px solid var(--ink);aspect-ratio:16/10}
.card .num,.cards-rows .num{display:inline-grid;place-items:center;width:38px;height:38px;border:2px solid var(--ink);border-radius:10px;background:${paper};color:var(--ink);font:700 14px/1 var(--fd);letter-spacing:0;margin-bottom:18px;padding:0}
.card p{color:var(--ink);opacity:.82}
.card .link{color:var(--ink);font-weight:700;border-bottom-width:2px}
.list{gap:0 40px}
.list li{border-bottom:2px dashed color-mix(in srgb,var(--ink) 40%,transparent);align-items:flex-start}
.list li::before{display:grid;place-items:center;width:26px;height:26px;border:2px solid var(--ink);border-radius:8px;background:var(--t4);color:var(--ink);font-size:14px;font-weight:700;line-height:1}
.faq details{border:2px solid var(--ink);border-radius:14px;background:${paper};margin-bottom:12px;padding:0 22px;box-shadow:${hard(3)}}
.faq details[open]{background:var(--t3)}
.faq summary::after{color:var(--ink);font-weight:700}
.quote{text-align:left}
.quote blockquote{position:relative;background:${paper};border:2px solid var(--ink);border-radius:22px;padding:36px 40px;box-shadow:${hard(6)};font-size:clamp(22px,2.6vw,34px)}
.quote blockquote::after{content:"";position:absolute;left:56px;bottom:-16px;width:26px;height:26px;background:${paper};border-right:2px solid var(--ink);border-bottom:2px solid var(--ink);transform:rotate(45deg) skew(10deg,10deg)}
.quote figcaption{display:inline-block;margin:30px 0 0 34px;padding:7px 12px;border:2px solid var(--ink);border-radius:999px;background:var(--t2);color:var(--ink);letter-spacing:.04em;text-transform:none;font-size:13px}
.gallery{gap:22px}
.gallery .img{border:2px solid var(--ink);border-radius:14px;box-shadow:${hard(5)};rotate:-1.2deg}
.gallery .img:nth-child(even){rotate:1.4deg}
.cta{border:2px solid var(--ink);border-radius:26px;box-shadow:${hard(8)}}
.cta .btn{background:${paper};color:var(--ink);border-color:var(--ink)}
.cta .form input,.form input{border:2px solid var(--ink);background:${paper};color:var(--ink);border-radius:12px}
footer{border-top:2px dashed var(--ink)}
:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
.side{border-right:2px solid var(--ink)}
@media (max-width:820px){.hero>.wrap{width:calc(100% - 32px);padding:72px 22px 32px}.hero-visual,.hero-media{transform:none}.nav .wrap{margin:0 12px}}`;
}
function manualMotion() {
  return `@media (prefers-reduced-motion:no-preference){
@keyframes mn-pop{from{opacity:0;translate:0 26px;scale:.96}}
@keyframes mn-tilt{from{opacity:0;transform:perspective(1400px) rotateX(38deg) rotateY(-22deg) rotateZ(4deg) translateY(40px)}}
.hero>.wrap{animation:mn-pop .7s cubic-bezier(.34,1.56,.64,1) both}
.hero-visual,.hero-media{animation:mn-tilt 1.2s var(--ease) .25s both}
@supports (animation-timeline:view()){
  @keyframes mn-bar{from{scale:0 1}}
  .cards .card,.list li,.faq details,.quote,.cta,.gallery .img,.sec h2::before{animation:mn-pop linear both;animation-timeline:view();animation-range:entry 0% entry 55%}
  .cards .card:nth-child(3n+2){animation-range:entry 8% entry 63%}.cards .card:nth-child(3n){animation-range:entry 16% entry 71%}
  html::after{content:"";position:fixed;left:0;right:0;top:0;height:8px;z-index:60;transform-origin:left;border-bottom:2px solid var(--ink);background:repeating-linear-gradient(-45deg,var(--t1) 0 10px,var(--t2) 10px 20px);animation:mn-bar linear both;animation-timeline:scroll(root)}
}
}`;
}

// Dossier: a scroll-told investigation. Near-black, one signal colour, condensed capitals, a full-height opening over a
// darkened picture, ghosted chapter numbers, headlines uncovered from under a redaction bar, lists as a timeline,
// cards as case files, giant figures, and a wall of voices.
ARCH.dossier = {
  label: 'Dossier', pro: true, words: ['Dossier', 'Exhibit', 'Casefile', 'Record', 'Evidence', 'Brief'],
  fonts: [F('Anton', 'Archivo', 400), F('Oswald', 'Archivo', 600), F('Bebas Neue', 'Archivo', 400)],
  make(h) {
    const [pn, mark] = pal5([['Signal', [14, 92, 56]], ['Cyan', [186, 62, 58]], ['Acid', [68, 78, 54]], ['Alarm', [354, 80, 58]]], h);
    const ink = hsl(40, 6, 6), bone = hsl(40, 22, 90), sig = hsl(...mark);
    return { pn, pal: { bg: ink, surface: hsl(40, 5, 9), card: ink, text: bone, muted: hsl(40, 8, 64), accent: sig, accentText: ink, mark: sig,
        border: hsl(40, 6, 22), heroBg: ink, heroText: bone, navBg: 'transparent', ctaBg: sig, ctaText: ink },
      r: 0, btnR: 0, bw: 1, shadow: 'none', nav: 'bar', hero: 'left', cards: 'plain', heads: 'stack', centerHeads: false, rules: false,
      navCaps: true, btnCaps: true, heroCaps: true, brandCaps: true, dls: '0.005em', lh1: .88, h1: 176, heroPad: 120, secPad: 136, bullet: '""',
      extraCss: dossierCss(ink, bone, sig) };
  }
};
function dossierCss(ink, bone, sig) {
  const grain = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
  return `body::before{content:"";position:fixed;inset:0;z-index:60;pointer-events:none;opacity:.07;mix-blend-mode:overlay;background:${grain}}
h1,h2,h3{text-transform:uppercase;font-weight:400}
.nav{position:absolute;left:0;right:0;top:0;z-index:4;border-bottom:1px solid color-mix(in srgb,${bone} 16%,transparent)}
.nav .btn{background:transparent;color:${bone};border-color:color-mix(in srgb,${bone} 40%,transparent)}
.hero{min-height:100svh;display:flex;align-items:flex-end;padding:150px 0 72px;isolation:isolate}
.hero>.wrap{width:100%;position:static}
.hero .hero-text{position:relative;z-index:2}
.hero h1{font-size:calc(clamp(56px,11.5vw,var(--h1)) * var(--fit,1));line-height:.86;letter-spacing:.005em;max-width:14ch}
.hero.long h1{max-width:22ch}
.hero h1::first-line{color:${sig}}
.hero p{font-size:18px;opacity:.82;max-width:46ch}
.hero-media,.hero-visual{position:absolute;inset:0;margin:0;aspect-ratio:auto;border-radius:0;z-index:0}
.hero-media .img,.hero-media video{filter:grayscale(1) contrast(1.15) brightness(.42)}
.hero::after{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;background:linear-gradient(to top,${ink} 4%,transparent 62%),repeating-linear-gradient(0deg,transparent 0 3px,color-mix(in srgb,${ink} 35%,transparent) 3px 4px)}
.hero.no-media::after{background:repeating-linear-gradient(0deg,transparent 0 3px,color-mix(in srgb,${bone} 3%,transparent) 3px 4px)}
.eyebrow{font:500 12px/1 var(--fb);letter-spacing:.26em;color:${sig};opacity:1;gap:12px}
.eyebrow::before,.hero-center .eyebrow::after{content:"";width:9px;height:9px;border-radius:50%;background:${sig};opacity:1}
.hero-stats{border-top:1px solid color-mix(in srgb,${bone} 25%,transparent);gap:20px 64px}
.hero-stats dt{font-size:clamp(48px,6vw,96px);line-height:.9;color:${sig}}
.btn{border-radius:0}
.btn:hover{background:${bone};color:${ink};border-color:${bone}}
.hero .btn.alt{border-color:color-mix(in srgb,${bone} 45%,transparent)}
main{counter-reset:ch}
.sec:has(h2){counter-increment:ch}
.sec{position:relative;overflow:clip;border-top:1px solid var(--border)}
.sec.alt{background:var(--bg)}
.sec-head{position:relative;max-width:none;padding-right:clamp(0px,22vw,320px)}
.sec-head::before{content:none;position:absolute;right:0;top:-.06em;font:400 clamp(110px,17vw,270px)/.8 var(--fd);color:transparent;-webkit-text-stroke:1px color-mix(in srgb,${bone} 30%,transparent);pointer-events:none}
.sec:not(:has(h2)) .sec-head{padding-right:0}.sec:not(:has(h2)) .sec-head::before{content:none}
.sec h2{position:relative;width:fit-content;max-width:100%;font-size:clamp(44px,7.4vw,124px);line-height:.9}
.sec h2::after{content:"";position:absolute;inset:-.04em -.08em;background:${sig};transform-origin:right;scale:0 1;pointer-events:none}
.sec-head p{font-size:19px;color:color-mix(in srgb,${bone} 78%,transparent)}
.prose{font-size:20px;max-width:42em}
.prose p:first-child{color:${bone};font-size:24px;line-height:1.45}
.cards{counter-reset:file;gap:56px 36px}
.cards .card,.cards-rows .card,.cards-lead .card{display:block;counter-increment:file;border:0;border-top:1px solid ${bone};border-radius:0;background:none;padding:20px 0 0}
.cards-lead .card:first-child{grid-column:auto}
.card::before{content:none;display:block;font:500 11px/1 var(--fb);letter-spacing:.26em;text-transform:uppercase;color:${sig};margin-bottom:20px}
.card .num{display:none}
.card .num.ico{display:block;color:${sig}}
.cards .card-img,.cards-rows .card-img{display:block;margin:0 0 22px;border-radius:0;aspect-ratio:4/3;filter:grayscale(1) contrast(1.1);transition:filter .7s var(--ease)}
.card:hover .card-img{filter:none}
.card h3{font-family:var(--fd);font-size:clamp(26px,2.4vw,34px);line-height:1;letter-spacing:.01em}
.list{grid-template-columns:1fr;gap:0;border-left:1px solid color-mix(in srgb,${bone} 30%,transparent);margin-left:6px;max-width:980px}
.list li{position:relative;border:0;padding:0 0 44px 44px;font-size:18px}
.list li::before{content:"";position:absolute;left:-6px;top:.45em;width:11px;height:11px;border-radius:50%;background:${sig};box-shadow:0 0 0 6px ${ink}}
.list li>span{display:grid;grid-template-columns:minmax(120px,1fr) minmax(0,3fr);gap:8px 32px;width:100%}
.list li>span>:only-child{grid-column:1/-1}
.list b{font-family:var(--fd);font-weight:400;font-size:clamp(26px,2.6vw,38px);line-height:1;text-transform:uppercase;color:${sig}}
.faq summary{font-family:var(--fb);font-weight:600;text-transform:none}
.faq summary::after{color:${sig}}
.quote{text-align:left;max-width:1100px;margin:0}
.quote blockquote{font-family:var(--fd);text-transform:uppercase;font-size:clamp(34px,5vw,76px);line-height:.98}
.quote blockquote::before{content:"“";display:block;color:${sig};font-size:1.6em;line-height:.7}
.sec>.wrap:has(>.quote.small~.quote.small){display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:20px;align-items:start}
.sec>.wrap:has(>.quote.small~.quote.small)>:not(.quote){grid-column:1/-1}
.quote.small{margin:0;padding:26px;border:1px solid var(--border);background:color-mix(in srgb,${bone} 3%,transparent)}
.quote.small blockquote{font-family:var(--fb);text-transform:none;font-size:18px;line-height:1.5;color:${bone}}
.quote.small blockquote::before{font-family:var(--fd);font-size:56px;margin-bottom:6px}
.quote figcaption{color:${sig}}
.gallery{gap:4px}
.gallery .img{filter:grayscale(1) contrast(1.1);transition:filter .7s var(--ease)}
.gallery .img:hover{filter:none}
.cta{text-align:left;padding:clamp(64px,9vw,128px) clamp(28px,6vw,88px)}
.cta h2{font-size:clamp(44px,7vw,116px);line-height:.9;color:${ink}}
.cta h2::after{background:${ink}}
.cta p{margin:0;color:${ink};opacity:.85}
.cta .btns.center,.cta .form{justify-content:flex-start}
.cta .btn{background:${ink};color:${bone};border-color:${ink}}
.cta .btn:hover{background:transparent;color:${ink}}
footer{border-top:1px solid var(--border)}
footer .brand{font-family:var(--fd);font-size:44px;letter-spacing:.02em!important}
:focus-visible{outline:2px solid ${sig};outline-offset:4px}
@media (max-width:820px){.sec-head{padding-right:0}.sec-head::before{font-size:96px;opacity:.6}.list li>span{grid-template-columns:1fr}.hero{padding-top:120px}}`;
}
function dossierMotion() {
  return `@media (prefers-reduced-motion:no-preference){
@keyframes ds-up{from{opacity:0;translate:0 40px}}
@keyframes ds-zoom{from{scale:1.18}}
@keyframes ds-blink{50%{opacity:.15}}
.hero-text>*{animation:ds-up 1.1s var(--ease) both}
.hero-text>:nth-child(2){animation-delay:.12s}.hero-text>:nth-child(3){animation-delay:.24s}.hero-text>:nth-child(4){animation-delay:.36s}
.hero-media .img,.hero-media video{animation:ds-zoom 3.2s var(--ease) both}
.eyebrow::before{animation:ds-blink 1.6s steps(2) infinite}
@supports (animation-timeline:view()){
  @keyframes ds-redact{from{scale:1 1}to{scale:0 1}}
  @keyframes ds-ghost{from{translate:0 30%}to{translate:0 -30%}}
  @keyframes ds-in{from{opacity:0;translate:0 32px}}
  .sec h2::after{animation:ds-redact linear both;animation-timeline:view();animation-range:entry 70% cover 32%}
  .sec-head::before{animation:ds-ghost linear both;animation-timeline:view()}
  .sec-head p,.prose,.card,.list li,.quote,.faq details,.gallery .img{animation:ds-in linear both;animation-timeline:view();animation-range:entry 5% entry 60%}
  .list li:nth-child(even){animation-range:entry 12% entry 67%}
  html::after{content:"";position:fixed;left:0;top:0;bottom:0;width:3px;z-index:61;background:var(--mark);transform-origin:top;animation:ds-bar linear both;animation-timeline:scroll(root)}
  @keyframes ds-bar{from{scale:1 0}}
}
}`;
}

// Aperture: a cinematic dark scroll. Blue-black, warm light that follows the cursor, a vignette and grain, a headline that
// comes into focus, the opening picture as a letterboxed frame with corner marks, and pictures run past as a film strip.
ARCH.aperture = {
  label: 'Aperture', pro: true, keep: { gallery: 1 }, words: ['Aperture', 'Exposure', 'Afterglow', 'Lumen', 'Focus', 'Long take'],
  fonts: [F('Funnel Display', 'Funnel Sans', 500), F('Familjen Grotesk', 'Funnel Sans', 500), F('Funnel Display', 'Hanken Grotesk', 400)],
  make(h) {
    const [pn, mark] = pal5([['Tungsten', [34, 92, 64]], ['Sodium', [18, 94, 60]], ['Cyan', [190, 72, 62]], ['Moon', [220, 40, 82]]], h);
    const bg = hsl(225, 28, 4), text = hsl(40, 30, 92), m = hsl(...mark);
    return { pn, pal: { bg, surface: hsl(225, 22, 7), card: hsl(225, 22, 7), text, muted: hsl(225, 10, 66), accent: text, accentText: bg, mark: m,
        border: hsl(225, 14, 18), heroBg: 'transparent', heroText: text, navBg: 'transparent', ctaBg: hsl(225, 22, 7), ctaText: text },
      r: 6, btnR: 999, bw: 1, shadow: 'none', nav: 'bar', hero: 'center', cards: 'bordered', heads: 'stack', centerHeads: true, rules: false,
      dls: '-0.045em', lh1: .92, h1: 168, heroPad: 150, secPad: 150, tall: true, bullet: '"·"',
      extraCss: apertureCss(bg, text, m), fxJs: APERTURE_JS };
  }
};
// the light follows the pointer (a mouse only; touch and keyboards get the still glow)
const APERTURE_JS = `(function(){if(!matchMedia('(pointer:fine)').matches)return;var r=document.documentElement,x=0,y=0,q=0;addEventListener('pointermove',function(e){x=e.clientX;y=e.clientY;if(!q)q=requestAnimationFrame(function(){q=0;r.style.setProperty('--mx',x+'px');r.style.setProperty('--my',y+'px')})},{passive:true})})()`;
function apertureCss(bg, text, m) {
  const grain = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
  const corner = (x, y) => `linear-gradient(${text},${text}) ${x} ${y}/26px 1px no-repeat,linear-gradient(${text},${text}) ${x} ${y}/1px 26px no-repeat`;
  return `body{background:radial-gradient(120% 70% at 50% 0%,color-mix(in srgb,${m} 9%,${bg}),${bg} 60%)}
body::before{content:"";position:fixed;inset:0;z-index:60;pointer-events:none;opacity:.09;mix-blend-mode:overlay;background:${grain}}
body::after{content:"";position:fixed;inset:0;z-index:59;pointer-events:none;background:radial-gradient(520px circle at var(--mx,50%) var(--my,22%),color-mix(in srgb,${m} 13%,transparent),transparent 70%),radial-gradient(130% 100% at 50% 50%,transparent 55%,rgb(0 0 0 / .55))}
h1,h2,h3{font-weight:500}
.nav{position:absolute;left:0;right:0;top:0;z-index:4;border:0}
.nav ul a{opacity:.6}
.nav .btn{background:transparent;color:${text};border-color:color-mix(in srgb,${text} 30%,transparent)}
.hero{min-height:100svh;display:flex;align-items:center;padding:150px 0 90px}
.hero>.wrap{width:100%}
.hero h1{font-size:calc(clamp(52px,10.4vw,var(--h1)) * var(--fit,1));line-height:.92;letter-spacing:-.05em;max-width:12ch;margin-inline:auto}
.hero.long h1{max-width:20ch}
.hero p{margin-inline:auto;opacity:.7}
.eyebrow{font:500 12px/1 var(--fb);letter-spacing:.3em;color:${m};opacity:1}
.eyebrow::before,.hero-center .eyebrow::after{background:${m};width:44px}
.hero-media{position:relative;aspect-ratio:2.39/1;margin-top:96px;border-radius:2px;background:#000}
.hero-media::after{content:"";position:absolute;inset:16px;pointer-events:none;opacity:.75;background:${corner('0 0', '')},${corner('100% 0', '')},${corner('0 100%', '')},${corner('100% 100%', '')}}
.hero-media .img,.hero-media video{filter:saturate(.85) contrast(1.06)}
.hero-visual{border-radius:4px}
.btn{font-weight:500;letter-spacing:.01em;transition:background-color .4s var(--ease),color .4s var(--ease),box-shadow .4s var(--ease)}
.btn:hover,.hero .btn:hover{background:${m};color:${bg};border-color:${m};box-shadow:0 0 40px color-mix(in srgb,${m} 45%,transparent)}
.hero .btn.alt{border-color:color-mix(in srgb,${text} 30%,transparent)}
.hero-stats{justify-content:center;border-top-color:color-mix(in srgb,${text} 14%,transparent)}
.sec.alt{background:transparent}
.sec h2{font-size:clamp(40px,6.6vw,112px);line-height:.96;letter-spacing:-.05em}
.sec-head{max-width:980px}
.sec-head p{max-width:52ch;margin-inline:auto}
.prose{max-width:40em;margin-inline:auto;text-align:center;font-size:22px;line-height:1.55;color:${text}}
.prose p{color:inherit;opacity:.78;margin-inline:auto}
.cards{gap:18px}
.cards .card,.cards-rows .card,.cards-plain .card,.cards-lead .card{display:block;position:relative;overflow:hidden;background:linear-gradient(180deg,color-mix(in srgb,${text} 5%,transparent),transparent 70%);border:1px solid color-mix(in srgb,${text} 11%,transparent);border-radius:6px;padding:34px}
.cards-lead .card:first-child{grid-column:auto}
.card::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(115deg,transparent 35%,color-mix(in srgb,${m} 16%,transparent) 50%,transparent 65%) 200% 0/250% 100% no-repeat;transition:background-position 1.1s var(--ease)}
.card:hover::after{background-position:-50% 0}
.card .num{color:${m};letter-spacing:.26em}
.cards .card-img,.cards-rows .card-img{display:block;margin:-34px -34px 26px;border-radius:0;aspect-ratio:16/10;filter:saturate(.85) contrast(1.05)}
.list{grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
.list li{border-bottom-color:color-mix(in srgb,${text} 11%,transparent)}
.list li::before{color:${m};font-size:28px;line-height:.8}
.faq{margin-inline:auto}
.faq details{border-bottom-color:color-mix(in srgb,${text} 11%,transparent)}
.faq summary::after{color:${m}}
.quote blockquote{font-weight:300;font-size:clamp(30px,4.4vw,64px);line-height:1.12;letter-spacing:-.03em;text-shadow:0 0 60px color-mix(in srgb,${m} 30%,transparent)}
.quote figcaption{color:${m}}
.sec:has(.gallery){overflow:clip}
.gallery{display:flex;gap:12px;width:auto;overflow-x:auto;max-width:none;padding:30px 12px;background:repeating-linear-gradient(90deg,transparent 0 12px,color-mix(in srgb,${text} 55%,transparent) 12px 24px) 0 9px/100% 10px no-repeat,repeating-linear-gradient(90deg,transparent 0 12px,color-mix(in srgb,${text} 55%,transparent) 12px 24px) 0 calc(100% - 9px)/100% 10px no-repeat,#000;border-radius:4px}
.gallery .img{flex:0 0 auto;width:min(44vw,520px);aspect-ratio:3/2;border-radius:2px;filter:saturate(.85)}
.cta{position:relative;overflow:hidden;background:radial-gradient(60% 90% at 50% 110%,color-mix(in srgb,${m} 32%,transparent),transparent 70%),color-mix(in srgb,${text} 3%,${bg});border:1px solid color-mix(in srgb,${text} 11%,transparent);border-radius:8px}
.cta h2{font-size:clamp(40px,6vw,96px);letter-spacing:-.05em}
.cta .btn{background:${text};color:${bg};border-color:${text}}
.cta .btn:hover{background:${m};border-color:${m};color:${bg}}
footer{border-top-color:color-mix(in srgb,${text} 11%,transparent)}
:focus-visible{outline:2px solid ${m};outline-offset:4px}
@media (max-width:820px){.hero-media{aspect-ratio:16/10;margin-top:64px}.gallery .img{width:72vw}}`;
}
function apertureMotion() {
  return `@media (prefers-reduced-motion:no-preference){
@keyframes ap-focus{from{opacity:0;letter-spacing:.12em;filter:blur(14px)}}
@keyframes ap-up{from{opacity:0;translate:0 22px}}
@keyframes ap-iris{from{clip-path:inset(50% 0 50% 0)}}
.hero h1{animation:ap-focus 2s var(--ease) both}
.hero-text>:not(h1){animation:ap-up 1.2s var(--ease) both;animation-delay:.7s}
.hero-media{animation:ap-iris 1.6s var(--ease) .9s both}
@supports (animation-timeline:view()){
  @keyframes ap-reel{from{translate:12vw 0}to{translate:calc(-100% + 88vw) 0}}
  @keyframes ap-drift{to{scale:.94;opacity:.2;filter:blur(6px)}}
  .sec h2{animation:ap-focus linear both;animation-timeline:view();animation-range:entry 10% cover 40%}
  .sec-head p,.prose,.card,.list li,.faq details,.quote,.cta{animation:ap-up linear both;animation-timeline:view();animation-range:entry 10% entry 70%}
  .gallery{width:max-content;overflow:visible;animation:ap-reel linear both;animation-timeline:view()}
  .hero>.wrap>.hero-text{animation:ap-drift linear both;animation-timeline:view();animation-range:exit 0% exit 100%}
}
}`;
}

// Index: a studio's index page. Bright paper, one grotesk set very large, a headline that spans the page over a
// full-bleed picture, magazine spreads on a 12-column grid, rows that show their picture on hover, an asymmetric
// picture mosaic, a giant wordmark at the foot, and the menu as a numbered index pinned to the bottom of the screen.
ARCH.index = {
  label: 'Index', pro: true, keep: { cards: 1, gallery: 1 }, words: ['Index', 'Catalogue', 'Archive', 'Register', 'Selected', 'Contents'],
  fonts: [F('Host Grotesk', 'Host Grotesk', 500), F('Familjen Grotesk', 'Familjen Grotesk', 500), F('Schibsted Grotesk', 'Schibsted Grotesk', 500)],
  make(h) {
    const [pn, bg, text, mark] = pal5([['Paper', [0, 0, 98], [0, 0, 6], [8, 88, 50]], ['Bone', [45, 22, 93], [30, 10, 8], [222, 72, 46]],
      ['Graphite', [0, 0, 8], [40, 10, 92], [48, 92, 56]], ['Sage', [95, 12, 91], [120, 12, 8], [14, 82, 50]]], h);
    return { pn, pal: { bg: hsl(...bg), surface: hsl(bg[0], bg[1], bg[2] > 50 ? bg[2] - 4 : bg[2] + 4), card: hsl(...bg), text: hsl(...text), muted: hsl(text[0], 6, bg[2] > 50 ? 38 : 66),
        accent: hsl(...text), accentText: hsl(...bg), mark: hsl(...mark), border: hsl(text[0], 6, bg[2] > 50 ? 84 : 22), heroBg: hsl(...bg), heroText: hsl(...text),
        navBg: hsl(...bg), ctaBg: hsl(...text), ctaText: hsl(...bg) },
      r: 0, btnR: 999, bw: 1, shadow: 'none', nav: 'bar', hero: 'left', cards: 'rows', heads: 'stack', centerHeads: false, rules: false,
      dls: '-0.055em', lh1: .86, h1: 210, heroPad: 72, secPad: 128, bullet: '""', extraCss: indexCss(hsl(...bg), hsl(...text), hsl(...mark)) };
  }
};
function indexCss(bg, text, m) {
  return `body{padding-bottom:56px}
h1,h2,h3{font-weight:500}
.nav{position:fixed;left:0;right:0;bottom:0;z-index:40;border:0;border-top:1px solid ${text};background:color-mix(in srgb,${bg} 90%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
.nav .wrap{height:56px;max-width:none;gap:28px}
.nav .brand{font-size:17px!important}
.nav ul{counter-reset:ix;gap:26px;font-size:14px}
.nav ul li{counter-increment:ix}
.nav ul a{opacity:1}
.nav ul a::before{content:none;font-size:10px;vertical-align:super;margin-right:5px;opacity:.55}
.nav ul a:hover,.nav ul a[aria-current]{color:${m};text-decoration:none}
.nav nav{bottom:100%;top:auto}
.nav .btn{padding:10px 18px}
.hero{padding-top:56px}
.hero .hero-text{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:24px;align-items:start}
.hero .hero-text>*{grid-column:1/-1}
.hero .eyebrow{grid-column:1/span 4;margin-bottom:28px}
.hero h1{font-size:calc(clamp(56px,13vw,var(--h1)) * var(--fit,1));line-height:.86;letter-spacing:-.06em;max-width:none}
.hero .hero-text>p{grid-column:7/span 5;font-size:19px;margin-top:40px;opacity:.8}
.hero .hero-text>p+p{margin-top:12px}
.hero .hero-text>.btns{grid-column:7/span 5}
.hero .hero-stats{grid-column:1/-1}
.hero-media{margin:64px calc(50% - 50vw) 0;width:100vw;height:min(88vh,980px);aspect-ratio:auto;border-radius:0}
.eyebrow{font:500 13px/1.3 var(--fb);letter-spacing:0;text-transform:none;opacity:.6}
.eyebrow::before,.hero-center .eyebrow::after{content:none}
.btn{font-weight:500}
.btn:hover,.hero .btn:hover{background:${m};color:#fff;border-color:${m}}
main{counter-reset:sx}
.sec:has(h2){counter-increment:sx}
.sec.alt{background:transparent}
.sec>.wrap{border-top:1px solid ${text};padding-top:18px}
.sec:has(h2)>.wrap::before{content:none;display:block;font-size:13px;margin-bottom:64px;opacity:.6}
.sec-head{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:24px;max-width:none;margin-bottom:72px}
.sec-head>*{grid-column:1/-1}
.sec-head h2{grid-column:1/span 11;font-size:clamp(44px,7.6vw,132px);line-height:.88;letter-spacing:-.055em}
.sec-head p{grid-column:7/span 6;font-size:19px;max-width:none}
.prose{margin-left:calc(50% + 12px);max-width:none;font-size:20px}
.cards,.cards-rows{display:block;counter-reset:row}
.cards .card,.cards-rows .card,.cards-lead .card,.cards-plain .card{position:relative;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:24px;align-items:baseline;padding:26px 0;border:0;border-top:1px solid var(--border);border-radius:0;background:none;transition:padding-left .5s var(--ease),color .3s}
.cards .card:last-child{border-bottom:1px solid var(--border)}
.cards .card:hover{padding-left:16px}
.card .num,.cards-rows .num{grid-column:1/span 1;font:500 13px/1 var(--fb);letter-spacing:0;color:var(--muted);padding:0;margin:0}
.card>div{grid-column:2/-1;display:grid;grid-template-columns:repeat(11,minmax(0,1fr));column-gap:24px}
.card>div>*{grid-column:6/-1}
.card>div>h3{grid-column:1/span 5;grid-row:1/span 20;font-size:clamp(24px,2.8vw,40px);line-height:1;letter-spacing:-.03em;margin:0}
.card:hover h3{color:${m}}
.card p{font-size:16px}
.cards .card-img,.cards-rows .card-img{display:block;position:absolute;z-index:3;left:36%;top:50%;width:min(22vw,280px);aspect-ratio:4/5;margin:0;border-radius:0;pointer-events:none;opacity:0;translate:-50% -46%;scale:.86;transition:opacity .35s var(--ease),scale .5s var(--ease),translate .5s var(--ease)}
.card:hover .card-img{opacity:1;scale:1;translate:-50% -50%}
@media (hover:none),(max-width:999px){.cards .card-img,.cards-rows .card-img{position:static;grid-column:1/-1;width:100%;aspect-ratio:16/10;opacity:1;translate:none;scale:1;margin-bottom:16px}.card:hover .card-img{translate:none}}
.list{gap:0 24px;counter-reset:li}
.list li{counter-increment:li;border-bottom-color:var(--border);font-size:18px}
.list li::before{content:none;font-size:13px;color:var(--muted);font-weight:400;min-width:2.4em;padding-top:4px}
.faq{max-width:none;margin-left:calc(50% + 12px)}
.quote{text-align:left;max-width:none}
.quote blockquote{font-size:clamp(34px,5vw,80px);line-height:1;letter-spacing:-.045em;font-weight:500}
.quote figcaption{letter-spacing:0;text-transform:none;font-size:15px}
.gallery{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:24px;align-items:start}
.gallery .img{grid-column:1/span 7;aspect-ratio:4/3;border-radius:0}
.gallery .img:nth-child(4n+2){grid-column:9/span 4;aspect-ratio:3/4;margin-top:28%}
.gallery .img:nth-child(4n+3){grid-column:2/span 4;aspect-ratio:3/4}
.gallery .img:nth-child(4n){grid-column:7/span 6;aspect-ratio:16/10;margin-top:14%}
.cta{text-align:left;border-radius:0;padding:clamp(64px,10vw,140px) clamp(24px,5vw,72px)}
.cta h2{font-size:clamp(44px,8vw,140px);line-height:.88;letter-spacing:-.055em}
.cta p{margin:0}
.cta .btns.center,.cta .form{justify-content:flex-start}
.cta .btn:hover{background:${m};color:#fff;border-color:${m}}
footer{border-top:1px solid ${text};padding:40px 0 24px;overflow:hidden}
footer .wrap{flex-direction:column;gap:40px}
footer .wrap>div:first-child{order:2}
footer .brand{font-size:clamp(56px,14vw,260px)!important;line-height:.84;letter-spacing:-.07em;white-space:normal;text-wrap:balance;overflow-wrap:anywhere}
footer .brand .logo{height:.7em;max-width:none}
:focus-visible{outline:2px solid ${m};outline-offset:4px}
.shell+*,.side{padding-bottom:0}
@media (max-width:820px){.hero .hero-text>p,.hero .hero-text>.btns,.sec-head h2,.sec-head p{grid-column:1/-1}.prose,.faq{margin-left:0}.card>div>*,.card>div>h3{grid-column:1/-1;grid-row:auto}.card>div>h3{margin-bottom:8px}.card .num{grid-column:1/-1;margin-bottom:10px}.card>div{grid-column:1/-1}.gallery .img:nth-child(n){grid-column:1/-1;margin-top:0}.nav .wrap{padding:0 16px}}`;
}
function indexMotion() {
  return `@media (prefers-reduced-motion:no-preference){
@keyframes ix-rise{from{opacity:0;translate:0 .35em}}
@keyframes ix-reveal{from{clip-path:inset(100% 0 0 0)}}
@keyframes ix-up{from{translate:0 100%}}
@keyframes ix-scale{from{scale:1.12}}
.hero h1{animation:ix-rise 1.1s var(--ease) both}
.hero .hero-text>:not(h1){animation:ix-rise 1s var(--ease) .3s both}
.hero-media{animation:ix-reveal 1.4s var(--ease) .35s both}
.hero-media .img{animation:ix-scale 2.4s var(--ease) .35s both}
.nav{animation:ix-up .9s var(--ease) .6s both}
@supports (animation-timeline:view()){
  @keyframes ix-prog{from{scale:0 1}}
  .gallery .img,.sec-head h2{animation:ix-reveal linear both;animation-timeline:view();animation-range:entry 0% entry 60%}
  .card,.list li,.faq details,.quote,.sec-head p,.prose{animation:ix-rise linear both;animation-timeline:view();animation-range:entry 0% entry 50%}
  .nav::before{content:"";position:absolute;left:0;right:0;top:-1px;height:2px;background:var(--mark);transform-origin:left;animation:ix-prog linear both;animation-timeline:scroll(root)}
}
}`;
}

// Press: a publisher's shelf. Warm paper and a book serif; the title set like a title page between rules, chapters
// opened with roman numerals, prose with a drop cap, cards as cloth-bound covers that swing open on hover, lists as
// a contents page with dotted leaders, quotes as pull quotes and the call to act as a bookplate.
ARCH.press = {
  label: 'Press', pro: true, keep: { cards: 1 }, words: ['Press', 'Imprint', 'Folio', 'Edition', 'Colophon', 'Shelf'],
  fonts: [F('Newsreader', 'Hanken Grotesk', 400), F('EB Garamond', 'Hanken Grotesk', 500), F('Fraunces', 'Hanken Grotesk', 400)],
  make(h) {
    const [pn, covers] = pal5([['Library', [[355, 52, 30], [155, 34, 24], [222, 44, 25], [40, 72, 46], [186, 38, 28]]],
      ['Atlas', [[212, 50, 34], [14, 58, 44], [42, 40, 70], [80, 26, 34], [230, 20, 16]]],
      ['Riso', [[340, 80, 58], [226, 76, 50], [50, 92, 56], [160, 56, 38], [18, 88, 56]]]], h);
    const paper = hsl(40, 36, 94), ink = hsl(24, 20, 12), cv = covers.map(c => hsl(...c)), cvt = covers.map(c => (lum(wrapH(c[0]), c[1], c[2]) > .3 ? ink : hsl(40, 40, 95)));
    return { pn, pal: { bg: paper, surface: hsl(40, 30, 89), card: paper, text: ink, muted: hsl(24, 10, 34), accent: ink, accentText: paper, mark: cv[0],
        border: hsl(30, 18, 78), heroBg: paper, heroText: ink, navBg: paper, ctaBg: paper, ctaText: ink },
      r: 0, btnR: 0, bw: 1, shadow: 'none', nav: 'center', hero: 'center', cards: 'bordered', heads: 'stack', centerHeads: true, rules: false,
      navCaps: true, btnCaps: true, brandCaps: true, dls: '-0.015em', lh1: 1.02, h1: 112, heroPad: 110, secPad: 128, bullet: '""',
      extraCss: pressCss(paper, ink, cv, cvt) };
  }
};
function pressCss(paper, ink, cv, cvt) {
  return `:root{${cv.map((c, i) => `--c${i}:${c};--ct${i}:${cvt[i]}`).join(';')}}
h1,h2,h3{font-weight:400}
.nav-center{border-bottom:0}
.nav-center .wrap{border-bottom:1px solid ${ink};box-shadow:0 3px 0 -2px ${paper},0 4px 0 -2px ${ink}}
.hero .hero-text{border-top:1px solid ${ink};border-bottom:1px solid ${ink};padding:64px 0 56px;position:relative;max-width:980px;margin-inline:auto}
.hero .hero-text::before,.hero .hero-text::after{content:"";position:absolute;left:0;right:0;height:1px;background:${ink}}
.hero .hero-text::before{top:4px}.hero .hero-text::after{bottom:4px}
.hero h1{font-size:calc(clamp(44px,8vw,var(--h1)) * var(--fit,1));letter-spacing:-.02em}
.hero p{font-size:20px}
.eyebrow{font:500 12px/1 var(--fb);letter-spacing:.3em;opacity:.75}
.eyebrow::before,.hero-center .eyebrow::after{width:20px}
.hero-media,.hero-visual{max-width:860px;margin:72px auto 0;aspect-ratio:3/2;padding:14px;background:${paper};border:1px solid ${ink};border-radius:0;box-shadow:12px 14px 0 -1px color-mix(in srgb,${ink} 10%,transparent)}
.hero-media .img{border-radius:0}
.sec.alt{background:transparent}
main{counter-reset:chap}
.sec:has(h2){counter-increment:chap}
.sec h2{font-size:clamp(36px,5.4vw,84px);line-height:1.02;letter-spacing:-.02em}
.sec h2::before{content:none;display:block;font:500 12px/1 var(--fb);letter-spacing:.3em;text-transform:uppercase;color:var(--mark);margin-bottom:24px}
.cta h2::before{content:none;font-size:28px;letter-spacing:0;color:inherit}
.sec-head{max-width:860px}
.prose{max-width:34em;margin-inline:auto;font-size:20px;line-height:1.7}
.prose.long{text-align:justify;hyphens:auto}
.prose p{color:${ink};max-width:none}
.prose.long p+p{margin-top:0;text-indent:1.6em}
.prose.long p:first-child::first-letter{font-family:var(--fd);float:left;font-size:4.4em;line-height:.8;padding:6px 10px 0 0;color:var(--mark)}
.cards{grid-template-columns:repeat(auto-fit,minmax(200px,250px));justify-content:center;gap:48px 34px;perspective:1800px}
.cards .card,.cards-rows .card,.cards-plain .card,.cards-lead .card{--cv:var(--c0);--ct:var(--ct0);position:relative;display:flex;flex-direction:column;min-height:330px;background:var(--cv);color:var(--ct);border:0;border-radius:2px 7px 7px 2px;padding:30px 24px 24px 36px;transform-origin:left center;transition:transform .7s var(--ease),box-shadow .7s var(--ease);box-shadow:inset 9px 0 0 rgb(0 0 0 / .16),inset 11px 0 0 rgb(255 255 255 / .1),0 22px 30px -18px rgb(0 0 0 / .45)}
.cards-lead .card:first-child{grid-column:auto}
.cards .card:nth-child(5n+2){--cv:var(--c1);--ct:var(--ct1)}.cards .card:nth-child(5n+3){--cv:var(--c2);--ct:var(--ct2)}.cards .card:nth-child(5n+4){--cv:var(--c3);--ct:var(--ct3)}.cards .card:nth-child(5n){--cv:var(--c4);--ct:var(--ct4)}
.cards .card::after{content:"";position:absolute;right:-7px;top:5px;bottom:5px;width:7px;border-radius:0 3px 3px 0;background:repeating-linear-gradient(90deg,#fbf8f1 0 1px,#e4ddcf 1px 2px);transform-origin:left;scale:0 1;transition:scale .7s var(--ease)}
.cards .card:hover{transform:perspective(1800px) rotateY(-24deg);box-shadow:inset 9px 0 0 rgb(0 0 0 / .16),inset 11px 0 0 rgb(255 255 255 / .1),18px 28px 34px -16px rgb(0 0 0 / .5)}
.cards .card:hover::after{scale:1 1}
.card>div{display:flex;flex-direction:column;flex:1}
.card .num,.cards-rows .num{display:block;width:auto;height:auto;background:none;padding:0;margin:0 0 26px;color:inherit;opacity:.75;font:500 11px/1 var(--fb);letter-spacing:.26em}
.card .num:not(.ico)::before{content:none}
.card h3{font-family:var(--fd);font-size:clamp(22px,1.9vw,27px);line-height:1.08;overflow-wrap:anywhere;hyphens:auto;color:inherit;padding-bottom:16px;border-bottom:1px solid currentColor;margin-bottom:16px}
.card p{color:inherit;opacity:.85;font-size:15px}
.card .link{margin-top:auto;padding-top:18px;color:inherit;border:0;font:500 11px/1 var(--fb);letter-spacing:.22em;text-transform:uppercase}
.cards .card-img,.cards-rows .card-img{display:block;margin:0 0 20px;aspect-ratio:1/1;border-radius:0;box-shadow:0 0 0 1px rgb(0 0 0 / .15)}
.card .fact{color:inherit}
.list{grid-template-columns:1fr;max-width:820px;margin-inline:auto;gap:0}
.list li{border:0;padding:12px 0;font-size:18px}
.list li::before{content:none}
.list li>span{display:flex;align-items:baseline;gap:0 14px;width:100%;flex-wrap:wrap}
.list b{flex:1;display:flex;align-items:baseline;gap:12px;font-size:22px}
.list b::after{content:"";flex:1;min-width:24px;border-bottom:1px dotted color-mix(in srgb,${ink} 55%,transparent)}
.list li>span>span{max-width:55%;text-align:right;font-size:16px}
.faq{margin-inline:auto;max-width:760px}
.faq details{border-bottom:1px solid var(--border)}
.faq summary{font-family:var(--fd);font-size:22px}
.quote{max-width:920px;padding:56px 0;border-top:1px solid ${ink};border-bottom:1px solid ${ink}}
.quote blockquote{font-size:clamp(28px,3.8vw,52px);line-height:1.18}
.quote blockquote::before{content:"“";display:block;font-size:2.6em;line-height:.55;color:var(--mark);margin-bottom:6px}
.quote.small{padding:40px 0}
.gallery{grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:34px}
.gallery .img{padding:0;border:12px solid #fbf8f1;outline:1px solid var(--border);box-shadow:0 18px 26px -18px rgb(0 0 0 / .35)}
.cta{background:${paper};color:${ink};max-width:760px;margin-inline:auto;border:4px double ${ink};outline:1px solid ${ink};outline-offset:-14px;padding:clamp(64px,8vw,104px) clamp(28px,6vw,72px)}
.cta h2{font-size:clamp(34px,4.6vw,64px)}
.cta .btn{background:${ink};color:${paper};border-color:${ink}}
.cta .btn:hover{background:transparent;color:${ink}}
.cta .form input{border:1px solid ${ink};color:${ink}}
.btn:hover,.hero .btn:hover{background:var(--mark);color:#fff;border-color:var(--mark)}
footer{border-top:1px solid ${ink};text-align:center}
footer .wrap{justify-content:center;flex-direction:column;align-items:center;gap:22px}
footer ul{justify-content:center}
:focus-visible{outline:2px solid var(--mark);outline-offset:4px}
@media (max-width:820px){.cards{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:28px 20px}.cards .card{min-height:260px;padding:22px 16px 18px 26px}.list li>span>span{max-width:none;text-align:left}.hero-media,.hero-visual{padding:8px}}`;
}
function pressMotion() {
  return `@media (prefers-reduced-motion:no-preference){
@keyframes pr-rule{from{scale:0 1}}
@keyframes pr-in{from{opacity:0;translate:0 20px}}
.hero .hero-text::before,.hero .hero-text::after{animation:pr-rule 1.4s var(--ease) both}
.hero .hero-text>*{animation:pr-in 1.2s var(--ease) .3s both}
.hero-media,.hero-visual{animation:pr-in 1.4s var(--ease) .6s both}
@supports (animation-timeline:view()){
  @keyframes pr-shelf{from{opacity:0;rotate:y 70deg;translate:0 30px}}
  .cards .card{animation:pr-shelf linear both;animation-timeline:view();animation-range:entry 0% entry 70%}
  .cards .card:nth-child(4n+2){animation-range:entry 6% entry 76%}.cards .card:nth-child(4n+3){animation-range:entry 12% entry 82%}.cards .card:nth-child(4n){animation-range:entry 18% entry 88%}
  .sec-head,.prose,.list li,.quote,.faq details,.cta,.gallery .img{animation:pr-in linear both;animation-timeline:view();animation-range:entry 5% entry 55%}
}
}`;
}
const LOOK_MOTION = { manual: manualMotion, dossier: dossierMotion, aperture: apertureMotion, index: indexMotion, press: pressMotion };
// styles saved from the older set: what their variations are made from now
const OLD_ARCH = { minimal: 'swiss', corporate: 'studio', dark: 'noir', bold: 'block', playful: 'studio', elegant: 'maison', brutalist: 'swiss', retro: 'block', glass: 'studio' };
const ARCH_IDS = Object.keys(ARCH);

let uid = 0;
const newId = () => 's' + Date.now().toString(36) + (uid++);
function accentHue(s) { const m = /hsl\((\d+)/.exec(s.pal.accent); return m ? +m[1] : s.hue; }
function makeStyle(arch, o = {}) {
  const A = ARCH[arch];
  const hue = o.hue != null ? o.hue : R(0, 360);
  const font = o.font || pick(A.fonts);
  const spec = A.make(hue, font);
  const st = {
    id: newId(), arch, label: A.label, pro: !!A.pro, hue, font, fontLabel: font.d + (font.b !== font.d ? ' + ' + font.b : ''),
    btnR: spec.btnR ?? spec.r, heroPad: 120, secPad: 104, bullet: '"✓"', caps: false, navCaps: false, btnShadow: 'none', v2: true,
    ...spec, ...(o.layout || {}),
  };
  if (st.nav === 'side') { st.heroPad = 80; st.h1 = Math.min(st.h1, 64); }
  st.pal.deco = `linear-gradient(${st.pal.surface} 0 0)`;   // behind a picture that hasn't loaded: a quiet colour, never a made-up graphic
  st.name = `${pick(A.words)} ${spec.pn || hueName(accentHue(st))}`;
  return st;
}

/* ---- styles that copy a target design ---- */
const LAYOUT_NAMES = { side: 'Sidebar app', bar: 'Top bar', center: 'Centered nav', pill: 'Floating nav' };
const firstFamily = stack => { const f = (stack || '').split(',')[0].trim().replace(/^["']|["']$/g, ''); return /^(ui-sans-serif|system-ui|-apple-system|sans-serif|BlinkMacSystemFont)$/i.test(f) ? 'System sans' : /^(ui-monospace|monospace)$/i.test(f) ? 'System mono' : f; };
function targetStyle(T, o = {}) {
  const exact = !!o.exact;
  const nav = o.nav || (exact ? (T.side ? 'side' : 'bar') : pick(T.side ? ['side', 'side', 'bar', 'pill'] : ['bar', 'bar', 'center', 'pill', 'side']));
  // the exact match keeps the design's hero: headline beside its picture when the design does that
  const hero = o.hero || (exact ? (nav === 'side' ? 'left' : T.heroSplit ? 'split' : 'center') : pick(['left', 'center', 'split', 'big']));
  const cards = o.cards || (exact ? (T.card ? (T.card.bg && !T.card.bw ? 'filled' : 'bordered') : 'plain') : pick(['bordered', 'bordered', 'filled', 'plain', 'rows']));
  const bg = T.bg, text = T.text, dark = Cx.lum(bg) < 0.3;
  let accent = o.accent || T.accent || (T.btn && T.btn.bg) || text;
  if (!exact && !o.accent && T.palette.length > 1 && chance(.35)) accent = pick(T.palette.slice(1));
  const btnMatches = T.btn && T.btn.bg && Cx.dist(T.btn.bg, accent) < 40;
  const accentText = btnMatches && T.btn.text ? T.btn.text : Cx.on(accent);
  const surface = T.surface || Cx.mix(bg, text, dark ? 0.05 : 0.035);
  const card = T.card && T.card.bg ? T.card.bg : (dark ? Cx.mix(bg, text, 0.05) : (T.surface && Cx.lum(T.surface) > Cx.lum(bg) ? T.surface : bg));
  const border = (T.card && T.card.border) || T.border || Cx.mix(text, bg, 0.86);
  const navArea = nav === 'side' ? (T.side || T.topbar) : (T.topbar || T.side);
  const pal = {
    // the design's page texture (a honeycomb, dots, a grid) under its gradient, over its colour
    bg: Cx.css(bg), bodyBg: T.bodyBg || T.texture ? [T.texture && T.texture.opacity < 1 ? `linear-gradient(rgb(${bg.slice(0, 3).join(' ')} / ${(1 - T.texture.opacity).toFixed(2)}), rgb(${bg.slice(0, 3).join(' ')} / ${(1 - T.texture.opacity).toFixed(2)}))` : null, T.texture ? `${T.texture.img} 0 0${T.texture.size && T.texture.size !== 'auto' ? ' / ' + T.texture.size : ''} repeat` : null, T.bodyBg, Cx.css(bg)].filter(Boolean).join(', ') : null,   // a faint texture: the page colour washed over it surface: Cx.css(surface), card: Cx.css(card),
    text: Cx.css(text), muted: Cx.css(T.muted || Cx.mix(text, bg, 0.42)), accent: Cx.css(accent), accentText: Cx.css(accentText),
    border: Cx.css(border), heroBg: T.texture ? 'transparent' : Cx.css(bg), heroText: Cx.css(text),   // the page's texture shows through the hero
    navBg: Cx.css(navArea ? navArea.bg : bg), navText: Cx.css(navArea ? navArea.text : text),
    deco: `linear-gradient(135deg, ${Cx.css(accent)}, ${Cx.css(Cx.mix(accent, bg, 0.55))})`,
  };
  const r = Math.max(0, Math.min(32, Math.round(T.card ? T.card.radius : (T.btn ? Math.min(T.btn.radius, 16) : 8))));
  const b = T.btn || {};
  const headPx = T.headSize || 32;
  const h1 = nav === 'side' ? Math.max(36, Math.min(60, headPx * 1.3)) : Math.max(44, Math.min(88, headPx * 1.6));
  const headExtra = (T.fontLinks || []).map(l => `<link href="${esc(l)}" rel="stylesheet">`).join('') + (T.faces ? `<style>${T.faces}</style>` : '');
  const extraCss = `.btn{font-weight:${b.weight || 600};${b.transform && b.transform !== 'none' ? `text-transform:${b.transform};` : ''}${b.ls && b.ls !== 'normal' ? `letter-spacing:${b.ls};` : ''}${b.padY ? `padding:${Math.round(Math.max(b.padY, 8) * 1.25)}px ${Math.round(Math.max(b.padX, 14) * 1.2)}px;` : ''}${b.bw ? `border-width:${b.bw}px;` : ''}}`;
  // the shape the design cuts its pictures to (a hexagon, a circle): the hero picture takes it, square so it isn't squashed
  const shapeCss = T.imgShape ? `.hero-visual img,.hero-media img,.hero-visual .img,.hero-media .img{clip-path:${T.imgShape};aspect-ratio:1/1;object-fit:cover;border-radius:0}.hero-visual,.hero-media{background:none;box-shadow:none;border:0;border-radius:0}` : '';
  const word = exact ? '' : pick(['Echo', 'Remix', 'Riff', 'Twin', 'Mirror', 'Variant', 'Spin']);
  return {
    id: newId(), arch: 'target', label: `Like ${T.name}`, target: T.name, exact,
    name: exact ? 'Exact match' : `${word} · ${LAYOUT_NAMES[nav]}`,
    fontLabel: firstFamily(T.headFont) + (firstFamily(T.bodyFont) !== firstFamily(T.headFont) ? ' + ' + firstFamily(T.bodyFont) : ''),
    pal, r, btnR: b.radius != null ? Math.min(b.radius, 999) : r, bw: Math.max(1, Math.min(3, Math.round((T.card && T.card.bw) || 1))),
    shadow: (T.card && T.card.shadow) || 'none', btnShadow: b.shadow || 'none',
    fd: T.headFont, fb: T.bodyFont, dw: T.headWeight || 700, dls: `${T.headLs || 0}em`, caps: !!T.headCaps,
    h1: Math.round(h1), heroPad: nav === 'side' ? 72 : 112, secPad: nav === 'side' ? 72 : 96, bullet: '"•"', navCaps: false,
    nav, hero, cards, alt: o.alt ?? (exact ? !!T.surface : chance(.5)), centerHeads: o.centerHeads ?? (exact ? hero === 'center' : chance(.4)),
    headExtra, extraCss: extraCss + shapeCss, accentRgb: accent,
  };
}

/* =========================================================
   5. RENDER  (content model + style -> full HTML page)
   ========================================================= */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const safeHref = h => /^\s*javascript:/i.test(h || '') ? '#' : (h || '#');
const img = (im, cls = 'img') => `<div class="${cls}" role="img" aria-label="${esc(im.alt)}" style="background-image:url('${String(im.src).replace(/['"()\\\s]/g, c => encodeURIComponent(c))}'), var(--deco)"></div>`;
// What a picture is, from its words and where it sits: a logo (shown whole, on a tile of its own), a person (a face,
// framed from the top) or a photo (free to crop). General rules only; no site is named here.
const LOGO_WORDS = /\blogos?\b|chamber|association|partner|sponsor|\bclients?\b|certifi|accredit|badge|award|council|alliance|federation|bureau|\bseal\b|\binc\b|\bllc\b|\bltd\b/i;
const LOGO_CTX = /partner|sponsor|\bclients?\b|trusted by|featured (in|on)|as seen|members? of|accredit|certifi|awards?|brands we|worked with|supported by|backed by|in the press/i;
const PEOPLE_CTX = /\bteam\b|staff|\bpeople\b|founder|leadership|meet |who we are|our crew|agents|doctors|attorneys|lawyers|instructors|coaches|trainers|therapists|stylists|\bchefs?\b|members/i;
const NAME_ALT = /^(dr\.?\s|mr\.?\s|mrs\.?\s|ms\.?\s)?[A-Z][a-z'’-]+(\s(van|de|da|von|del)?\s?[A-Z][a-z'’.-]+){1,2}$/;
function imgKind(im, ctx = '') {
  if (!im) return 'photo';
  const alt = String(im.alt || '').trim(), src = /^data:/.test(im.src || '') ? '' : String(im.src || '').toLowerCase(), file = src.split('?')[0].split('/').pop();
  if (LOGO_WORDS.test(alt) || /logo|partner|sponsor|client|badge|\bseal/.test(file) || /\.svg$/.test(file)) return 'logo';
  if (/team|staff|headshot|portrait|avatar|profile|founder/.test(src) || (NAME_ALT.test(alt) && PEOPLE_CTX.test(ctx + ' ' + alt))) return 'person';
  if (LOGO_CTX.test(ctx) && !/photo|picture|image of|people|customer/i.test(alt)) return 'logo';
  return 'photo';
}
const srcAttr = im => esc(String(im.src || ''));
const most = (list, k) => list.length && list.filter(x => x === k).length >= Math.ceil(list.length * 0.6);
// a set of pictures, shaped by what they are and how many there are
function picSet(imgs, ctx) {
  const kinds = imgs.map(im => imgKind(im, ctx)), n = imgs.length;
  if (most(kinds, 'logo')) return `<ul class="logos" data-n="${n}">${imgs.map(im => `<li><img src="${srcAttr(im)}" alt="${esc(im.alt)}" decoding="async"></li>`).join('')}</ul>`;
  if (most(kinds, 'person')) return `<div class="people" data-n="${n}">${imgs.map(im => `<figure>${img(im, 'img face')}${im.alt ? `<figcaption>${esc(im.alt)}</figcaption>` : ''}</figure>`).join('')}</div>`;
  return `<div class="gallery" data-n="${Math.min(n, 6)}">${imgs.map(im => img(im, 'img')).join('')}</div>`;
}
// a page's control words read as text once its scripts are gone ("Close", "Scroll down"); they're not content
const UI_WORDS = /^\s*(close|menu|open menu|scroll( down)?|skip to (main )?content|back to top|next|prev(ious)?|play|pause|loading\.*)\s*$/i;
// link words often end in their own arrow; one is enough, and none is added
const noArrow = t => String(t || '').replace(/\s*(→|->|»|›|⟶|➜|➔)+\s*$/u, '').replace(/^\s*(←|<-|«|‹)\s*/u, '');
const btns = (list, extra = '') => list.length ? `<div class="btns ${extra}">${list.slice(0, 3).map((b, i) => `<a class="btn${i ? ' alt' : ''}" ${L(b.href)}>${esc(noArrow(b.text) || b.text)}</a>`).join('')}</div>` : '';
// a part that does something. id: its frame's name, so the page can give it the height it asks for
function livePart(w, id, thumb) {
  if (thumb) return img({ src: w.poster || '', alt: w.title || '' });   // small previews don't play anything
  if (w.t === 'video') return `<video${w.auto ? ' autoplay muted loop' : ' controls'} playsinline preload="metadata" src="${esc(w.src)}"${w.poster ? ` poster="${esc(w.poster)}"` : ''} title="${esc(w.title)}"${w.auto ? CALM : ''}></video>`;
  if (w.t === 'embed') return `<iframe class="${w.wide ? 'wide' : ''}" data-rk="${esc(id)}" src="${esc(w.src)}" title="${esc(w.title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen; encrypted-media; picture-in-picture" style="${w.wide ? '' : `height:${w.h || 480}px`}"></iframe>`;
  return `<iframe class="run" data-rk="${esc(id)}" name="${esc(id)}" title="${esc(w.title)}" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" srcdoc="${esc(w.doc)}" style="height:320px"></iframe>`;
}
const CALM = ` onloadeddata="if(matchMedia('(prefers-reduced-motion:reduce)').matches)this.pause()"`;   // for people who ask for less motion
const liveParts = (list, id, thumb) => (list || []).length ? `<div class="live">${list.map((w, i) => livePart(w, `${id}-${i}`, thumb)).join('')}</div>` : '';
const faqPart = f => `<details><summary>${esc(f.title)}</summary><div>${f.text.map(t => `<p>${esc(t)}</p>`).join('')}${f.links.length ? `<p class="faq-links">${f.links.map(l => `<a ${L(l.href)}>${esc(l.text)}</a>`).join(' · ')}</p>` : ''}</div></details>`;
const faqParts = list => (list || []).length ? `<div class="faq">${list.map(faqPart).join('')}</div>` : '';
// gives each part the height it asks for (Studio's page does this already)
const LIVE_SIZE = `<script>addEventListener('message',function(e){var d=e.data||{};if(!d.rkH||!d.id)return;document.querySelectorAll('iframe.run').forEach(function(f){if(f.contentWindow===e.source)f.style.height=Math.min(Math.max(d.rkH,40),1600)+'px'})});<\/script>`;
const icoStyle = url => ` style="--ico:url('${esc(url)}')"`;
// its words, as a link if it goes somewhere
const linked = (x, text, say = esc) => x.href ? `<a class="title-link" ${L(x.href)}>${say(text)}</a>` : say(text);
// a short fact after a card's description ("3 units / 37 items")
const isFact = (t, k) => k > 0 && t.length <= 40 && /\d/.test(t) && !/[.!?]$/.test(t);
// the menu on phones: one list of links, opened by a button (Esc, or choosing a link, closes it)
const MENU_BTN = `<button class="menu-btn" type="button" aria-label="Menu" aria-expanded="false" onclick="this.setAttribute('aria-expanded',this.getAttribute('aria-expanded')!=='true')"></button>`;
const MENU_ON = ` onkeydown="var b=this.querySelector('.menu-btn');if(b&amp;&amp;event.key==='Escape'&amp;&amp;b.getAttribute('aria-expanded')==='true'){b.setAttribute('aria-expanded','false');b.focus()}" onclick="var b=this.querySelector('.menu-btn');if(b&amp;&amp;event.target.closest('nav a'))b.setAttribute('aria-expanded','false')"`;
const fontLink = names => 'https://fonts.googleapis.com/css2?' + [...new Set(names)].map(n => `family=${n.replace(/ /g, '+')}:wght@${FONTS[n] || '400;700'}`).join('&') + '&display=swap';

/* links: in previews, #anchors scroll, real URLs open in a new tab, unresolvable relative links do nothing */
let LINKOPT = {}, TITLEFX = false;
// a title's words, each in its own span (so they can come up one by one), the small ones in <em>: never the first or last
const SMALLW = /^(and|&|of|the|in|to|for|with|at|by|on|or|from|your|our|into|is|a|an)$/i;
function ttl(t) {
  if (!TITLEFX) return esc(t);
  const ws = String(t).trim().split(/\s+/);
  return ws.map((w, i) => `<span class="w" style="--i:${i}">${i && i < ws.length - 1 && SMALLW.test(w) ? `<em>${esc(w)}</em>` : esc(w)}</span>`).join(' ');
}
function L(h) {
  h = safeHref(h);
  if (!LINKOPT.preview) return `href="${esc(h)}"`;
  // previews are srcdoc frames: a bare "#shop" resolves against the app's own address and loads the app
  // inside the preview. "about:srcdoc#shop" is the preview itself, so it just scrolls (no scripts needed).
  if (/^#/.test(h)) return `href="about:srcdoc${esc(h)}"`;
  let abs = h;
  if (!/^(https?:|mailto:|tel:)/i.test(h)) {
    if (!LINKOPT.base) return `href="about:srcdoc#" title="${esc(h)}"`;
    try { abs = new URL(h, LINKOPT.base).href; } catch { return 'href="about:srcdoc#"'; }
  }
  return `href="${esc(abs)}" target="_blank" rel="noopener"`;
}

/* Advanced-tab overrides: a chosen palette and hero type apply to every style */
const PALETTES = [
  { name: 'Ocean', accent: [14, 116, 214] }, { name: 'Sunset', accent: [244, 99, 52] }, { name: 'Forest', accent: [22, 128, 80] },
  { name: 'Grape', accent: [124, 58, 237] }, { name: 'Rose', accent: [225, 29, 96] }, { name: 'Gold', accent: [202, 138, 4] },
  { name: 'Midnight', accent: [129, 140, 248], bg: [11, 13, 23], text: [236, 238, 245] },
  { name: 'Paper', accent: [17, 17, 17], bg: [250, 248, 243], text: [20, 20, 20] },
  { name: 'Mint night', accent: [45, 212, 191], bg: [8, 20, 20], text: [224, 242, 240] },
  { name: 'Cream & clay', accent: [194, 84, 45], bg: [250, 243, 232], text: [52, 33, 22] },
];
function withOverrides(s) {
  const P = state.palette, H = state.heroType;
  if (!P && (!H || H === 'auto')) return s;
  const o = { ...s, pal: { ...s.pal } }, p = o.pal;
  if (H && H !== 'auto') o.hero = H;
  if (P && P.bg) {
    const bg = P.bg, text = P.text || Cx.on(bg), dark = Cx.lum(bg) < 0.3;
    Object.assign(p, { bg: Cx.css(bg), bodyBg: null, surface: Cx.css(Cx.mix(bg, text, dark ? 0.06 : 0.04)), card: Cx.css(dark ? Cx.mix(bg, text, 0.07) : Cx.mix(bg, [255, 255, 255], 0.6)),
      text: Cx.css(text), muted: Cx.css(Cx.mix(text, bg, 0.42)), border: Cx.css(Cx.mix(text, bg, 0.84)), heroBg: Cx.css(bg), heroText: Cx.css(text), navBg: Cx.css(bg), navText: Cx.css(text), heroGlow: null,
      deco: `linear-gradient(${Cx.css(Cx.mix(bg, text, dark ? 0.06 : 0.04))} 0 0)`, ctaBg: Cx.css(text), ctaText: Cx.css(bg) });
    if (o.glass) { o.glass = false; }
  }
  if (P && P.accent) {
    const a = P.accent, at = Cx.on(a);
    if (s.v2) p.mark = Cx.css(a);
    Object.assign(p, { accent: Cx.css(a), accentText: Cx.css(at), deco: s.v2 ? `linear-gradient(${p.surface} 0 0)` : `linear-gradient(135deg, ${Cx.css(a)}, ${Cx.css(Cx.mix(a, [255, 255, 255], 0.45))})` });
    if ((s.arch === 'bold' || s.arch === 'block') && !P.bg) Object.assign(p, { heroBg: Cx.css(a), navBg: Cx.css(a), heroText: Cx.css(at), navText: Cx.css(at), heroBtnBg: Cx.css(at), heroBtnText: Cx.css(a) });
    else Object.assign(p, { heroBtnBg: null, heroBtnText: null });
  }
  return o;
}
// the brand colour used for animated remixes: picked palette > the user's site > none
function brandColor() {
  if (state.palette && state.palette.accent) return state.palette.accent;
  return state.autoBrand || null;
}

// thumbnails are scaled-down snapshots: no page or inner scrollbars (also inlined in __transplant, which runs inside the frame)
const THUMB_CSS = 'html,body{overflow:hidden!important}*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}';
function renderSite(m, s, opt = {}) {
  if (s.live) return liveDoc(m, s, opt);
  s = withOverrides(s);
  LINKOPT = opt; TITLEFX = !!s.titleFx;
  const lvl = motionLevel(opt.motion ?? s.motion ?? 2), moves = s.v2 && !opt.thumb;
  // level 4 with a live effect (webfx.js: picked, or matched from an imported design) wears that layer in the opening instead of the glass
  const fxOn = moves && lvl >= 4 && !opt.still && !!(s.fx && typeof fxTag === 'function' && fxTag(s.fx));
  const navLinks = m.nav.map(l => `<li><a ${L(l.href)}${l.current ? ' aria-current="page"' : ''}>${esc(l.text)}</a></li>`).join('');
  // on a phone the nav's button moves into the menu, so the name beside it isn't cut short
  const ctaLi = m.navCta ? `<li class="nav-cta-li"><a ${L(m.navCta.href)}>${esc(m.navCta.text)}</a></li>` : '';
  const menu = navLinks ? `${MENU_BTN}<nav aria-label="Main"><ul>${navLinks}${ctaLi}</ul></nav>` : '';
  // on: the colour of the words beside it. Light words mean a dark background, so the logo made for one
  const onDark = on => { try { const c = cssToRgb(on); return Cx.lum(c) > 0.4; } catch { return false; } };
  const brandOn = on => `<a class="brand" ${L(m.brandHref || '#')}>${m.logo ? `<img class="logo${onDark(on) && !m.logo.dark && !m.logo.light ? ' chip' : ''}" src="${esc(m.logo.dark && onDark(on) ? m.logo.dark : m.logo.src)}" alt="${esc(m.logo.alt || m.brand)}">` : ''}${m.logo && m.hideName ? '' : esc(m.brand)}</a>`;
  const brand = brandOn(s.pal.navText || s.pal.text);
  const cta = m.navCta ? `<a class="btn btn-sm" ${L(m.navCta.href)}>${esc(m.navCta.text)}</a>` : '';
  const nav = `<header class="nav nav-${s.nav}${m.nav.length > 6 ? ' nav-many' : ''}"${MENU_ON}><div class="wrap">${brand}${menu}${cta}</div></header>`;

  const h = m.hero;
  // no eyebrow label over the title, no numbered badges: the site's own words carry the page
  const heroText = `<h1>${ttl(h.title)}</h1>${h.paras.filter(t => !UI_WORDS.test(t)).slice(0, 2).map(t => `<p>${esc(t)}</p>`).join('')}${btns(h.buttons)}${(h.stats || []).length ? `<dl class="hero-stats">${h.stats.slice(0, 4).map(x => `<div><dt>${esc(x.value)}</dt>${x.label ? `<dd>${esc(x.label)}</dd>` : ''}</div>`).join('')}</dl>` : ''}`;
  let hero;
  const heroLive = liveParts(h.live, 'hero', opt.thumb), pic = h.video && !opt.thumb ? livePart(h.video, 'hero-bg') : h.img ? img(h.img, 'img fill') : h.video && h.video.poster ? img({ src: h.video.poster, alt: '' }, 'img fill') : '';
  // a side-by-side hero with nothing to put beside the words is just words (no made-up picture); a hero that sits on its
  // picture needs a picture (a logo or a face is never stretched behind the title)
  const heroPhoto = pic && !(h.img && imgKind(h.img, h.title) !== 'photo');
  let heroKind = s.hero === 'split' && !heroLive && !pic ? 'left' : s.hero;
  if ((heroKind === 'cover' || heroKind === 'stack') && (!heroPhoto || heroLive)) heroKind = s.heroAlt || 'left';
  const tl = (h.title || '').length;
  const heroAttr = s.v2 ? `${pic || heroLive ? '' : ' no-media'}${tl > 40 ? ' long' : ''}" style="--fit:${tl > 70 ? .56 : tl > 48 ? .7 : tl > 30 ? .86 : 1}` : '';
  if (heroKind === 'split') hero = `<section class="hero hero-split${heroAttr}"><div class="wrap"><div class="hero-text">${heroText}</div>${heroLive || `<div class="hero-visual">${pic || '<span class="deco-dot"></span>'}</div>`}</div>${heroLive && pic ? `<div class="wrap" style="display:block"><div class="hero-media">${pic}</div></div>` : ''}</section>`;
  else if (heroKind === 'cover') hero = `<section class="hero hero-cover${heroAttr}"><div class="hero-bg">${pic}</div><div class="wrap"><div class="hero-text">${heroText}</div></div></section>`;
  else if (heroKind === 'stack') hero = `<section class="hero hero-stack${heroAttr}"><div class="wrap"><div class="hero-text">${heroText}</div></div><div class="hero-media hero-bleed">${pic}</div></section>`;
  else hero = `<section class="hero hero-${heroKind}${heroAttr}"><div class="wrap"><div class="hero-text">${heroText}</div>${heroLive}${pic ? `<div class="hero-media">${pic}</div>` : ''}</div></section>`;

  const mainId = m.mainId || 'main';
  const cardHtml = (c, ctx, faceCard) => {
    const kind = c.img ? imgKind(c.img, ctx + ' ' + c.title + ' ' + c.text.join(' ')) : '';
    const pics = c.faces && c.faces.length > 1
      ? `<figure class="faces">${c.faces.slice(0, 5).map(im => img(im, 'img face')).join('')}${c.more ? `<span class="more">${esc(c.more)}</span>` : ''}</figure>`
      : c.img ? (kind === 'logo' ? `<div class="card-logo"><img src="${srcAttr(c.img)}" alt="${esc(c.img.alt)}" decoding="async"></div>` : img(c.img, `img card-img${kind === 'person' || faceCard ? ' face' : ''}`)) : '';
    const words = c.text.map((t, n) => `<p${isFact(t, n) ? ' class="fact"' : c.clamp && c.href && t.length > 60 ? ` class="clamp" style="--clamp:${+c.clamp}"` : ''}>${esc(t)}</p>`).join('');
    return `<article class="card${c.faces && c.faces.length > 1 ? ' has-faces' : ''}">${pics}${c.icon ? `<span class="num ico" aria-hidden="true"${icoStyle(c.icon)}></span>` : ''}<div><h3>${linked(c, c.title)}</h3>${words}${c.buttons.length ? `<a class="link" ${L(c.buttons[0].href)}>${esc(noArrow(c.buttons[0].text) || c.buttons[0].text)}</a>` : ''}</div></article>`;
  };
  // the section's shape comes from what it holds: pictures beside words, faces, numbers, a handful of short points…
  const cardShape = (cards, ctx) => {
    const n = cards.length, withImg = cards.filter(c => c.img && !c.faces), kinds = withImg.map(c => imgKind(c.img, ctx + ' ' + c.title));
    const words = cards.reduce((t, c) => t + c.text.join(' ').length, 0) / Math.max(1, n);
    if (withImg.length >= 2 && most(kinds, 'person')) return 'team';
    if (withImg.length >= 2 && withImg.length >= n * 0.6 && n <= 6 && most(kinds, 'photo')) return 'feature';
    if (n >= 2 && n <= 6 && cards.every(c => /^[\s$€£+~<>≈]*\d[\d.,]*\s*(%|\+|x|k|m|h|hrs?|days?|yrs?|years?|min|\/\w+)?$/i.test(noArrow(c.title)))) return 'stats';
    if (!withImg.length && n >= 4 && words < 90) return 'tiles';
    if (!withImg.length && n >= 3 && n <= 7 && words >= 90) return s.bento === false || lvl < 3 ? 'grid' : 'bento';   // bento is part of the paid motion levels (3-4)
    return 'grid';
  };
  const sectionList = m.sections.map((sec, i) => {
    const alt = s.alt && i % 2 === 0 ? ' alt' : '';
    const intro = sec.intro.filter(t => !UI_WORDS.test(t)).map(t => `<p>${esc(t)}</p>`).join('');
    const forms = sec.forms.map(fm => `<form class="form" onsubmit="return false">${fm.fields.map(x => `<input placeholder="${esc(x)}">`).join('')}<button class="btn" type="button">${esc(fm.submit)}</button></form>`).join('');
    const idA = sec.id && sec.id !== mainId ? ` id="${esc(sec.id)}"` : '';
    const h2 = sec.title ? `<h2>${sec.icon ? `<span class="ico" aria-hidden="true"${icoStyle(sec.icon)}></span>` : ''}${linked(sec, sec.title, ttl)}</h2>` : '';
    const ctx = [sec.title, sec.eyebrow, ...sec.intro, (m.sections[i - 1] || {}).title, ...((m.sections[i - 1] || {}).intro || []).slice(-1)].filter(Boolean).join(' ');
    if (sec.kind === 'cta') return `<section class="sec sec-cta"${idA}><div class="wrap"><div class="cta">${h2}${intro}${forms}${btns(sec.buttons, 'center')}</div></div></section>`;
    if (sec.kind === 'quote') {
      const q = sec.quotes.map(qq => `<figure class="quote"><blockquote>${esc(qq.text)}</blockquote>${qq.cite ? `<figcaption>${esc(qq.cite)}</figcaption>` : ''}</figure>`).join('');
      return `<section class="sec sec-quote${alt}"${idA}><div class="wrap">${h2 ? `<div class="sec-head">${h2}</div>` : ''}${q}${intro ? `<div class="prose center">${intro}</div>` : ''}${btns(sec.buttons)}</div></section>`;
    }
    const shape = sec.cards.length ? cardShape(sec.cards, ctx) : '';
    // a text section with one picture: words and picture side by side, not a lone picture stretched under them
    const duo = sec.kind === 'text' && sec.imgs.length === 1 && !sec.cards.length && intro && imgKind(sec.imgs[0], ctx) === 'photo';
    const head = sec.title || (sec.kind !== 'text' && intro) ? `<div class="sec-head">${h2}${sec.kind === 'text' ? '' : intro}</div>` : '';
    const prose = sec.kind === 'text' && intro ? `<div class="prose${(sec.intro[0] || '').length > 180 ? ' long' : ''}">${intro}</div>` : '';
    const cards = sec.cards.length ? `<div class="cards cards-${shape === 'grid' ? s.cards : shape} shape-${shape}" data-n="${Math.min(sec.cards.length, 9)}">${sec.cards.map(c => cardHtml(c, ctx, shape === 'team')).join('')}</div>` : '';
    const list = sec.lists.length ? `<ul class="list${sec.lists.every(it => !it.text && (it.title || '').length < 40) ? ' list-short' : ''}">${sec.lists.map(it => `<li><span>${it.title ? `<b>${linked(it, it.title)}</b>` : ''}${it.text ? `<span>${it.title ? esc(it.text) : linked(it, it.text)}</span>` : ''}</span></li>`).join('')}</ul>` : '';
    const gallery = duo ? '' : sec.imgs.length ? picSet(sec.imgs, ctx) : '';
    const quotes = sec.quotes.map(qq => `<figure class="quote small"><blockquote>${esc(qq.text)}</blockquote>${qq.cite ? `<figcaption>${esc(qq.cite)}</figcaption>` : ''}</figure>`).join('');
    const body = duo ? `<div class="duo${i % 2 ? ' flip' : ''}"><div class="duo-text">${head}${prose}${btns(sec.buttons)}</div>${img(sec.imgs[0], 'img duo-img')}</div>` : `${head}${prose}`;
    return `<section class="sec${shape ? ' sec-' + shape : ''}${duo ? ' sec-duo' : ''}${alt}"${idA}><div class="wrap">${body}${cards}${list}${faqParts(sec.faqs)}${liveParts(sec.live, 's' + i, opt.thumb)}${gallery}${quotes}${forms}${duo ? '' : btns(sec.buttons)}</div></section>`;
  });
  // page body: the normal order, or the site builder's block list
  // (opt.blocks = [{ id, ref: 'hero' | 'section:N', attrs? } | { id, html, attrs? }], each wrapped so it can be found and shown/hidden)
  const sections = opt.blocks
    ? opt.blocks.map(b => `<div class="rk-block" data-block="${esc(b.id)}"${b.attrs || ''}>${b.html != null ? b.html : b.ref === 'hero' ? hero : /^section:\d+$/.test(b.ref || '') ? (sectionList[+b.ref.split(':')[1]] || '') : ''}</div>`).join('\n')
    : hero + sectionList.join('');

  const fl = (m.footerLinks.length ? m.footerLinks : m.nav).map(l => `<li><a ${L(l.href)}>${esc(l.text)}</a></li>`).join('');
  const footer = `<footer><div class="wrap"><div>${brandOn(s.pal.text)}${m.footer ? `<p>${esc(m.footer)}</p>` : ''}</div>${fl ? `<ul>${fl}</ul>` : ''}</div></footer>`;

  const body = s.nav === 'side'
    ? `<div class="shell"><aside class="side"${MENU_ON}>${brand}${menu}${cta}</aside><main class="main" id="${esc(mainId)}">${sections}${opt.hideFooter ? '' : footer}</main></div>`
    : `${opt.hideNav ? '' : nav}\n<main id="${esc(mainId)}">${sections}</main>\n${opt.hideFooter ? '' : footer}`;
  const fonts = s.headExtra != null ? s.headExtra
    : `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="${fontLink([s.font.d, s.font.b])}" rel="stylesheet">`;

  return `<!doctype html>
<html lang="en"${moves ? ` data-motion="${lvl}"` : ''}${fxOn ? ` data-fx="${esc(s.fx.kind)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(m.title || m.brand)}</title>
${opt.base ? `<base href="${esc(opt.base)}">` : ''}${fonts}
<style>
${siteCss(s)}${s.extraCss ? '\n' + s.extraCss : ''}\n${shapesCss(s)}${s.tweaks ? '\n' + tweakCss(s) : ''}${opt.preview ? '' : '\n' + CARD_CLICK}${opt.thumb ? '\n' + THUMB_CSS : s.v2 ? '\n' + motionCss(s, lvl) + (lvl >= 4 ? '\n' + FX_CSS : '') : ''}
</style>${opt.extraHead || ''}
</head>
<body${s.compose ? ` class="c-${esc(s.compose)}"` : ''}>
${body}${!opt.blocks && !opt.thumb && /<iframe class="run"/.test(body) ? LIVE_SIZE : ''}${s.fxJs && !opt.thumb && !opt.preview ? `<script>${s.fxJs}<\/script>` : ''}${fxOn ? fxTag(s.fx) : ''}${moves && lvl >= 3 && !opt.still ? `<script>(${MOTION_JS})(${lvl}, ${!!((ARCH[s.arch] || {}).keep || {}).gallery})<\/script>` : ''}${opt.extraBody || ''}
</body>
</html>`;
}

// on the finished page the whole card follows its title's link; while editing, its parts stay separate
const CARD_CLICK = '.card:has(h3 .title-link){position:relative}.card h3 .title-link::after{content:"";position:absolute;inset:0}.card :is(.link,.btn,.rk-e){position:relative;z-index:1}';
const SERIF = /Garamond|Bodoni|Serif|Playfair|Fraunces|Newsreader|Italiana|Cormorant|Lora|Abril/;
function siteCss(s) {
  const p = s.pal, f = s.font || {};
  const caps = s.caps ? 'uppercase' : 'none';
  return `:root{
  --bg:${p.bg};--body-bg:${p.bodyBg || p.bg};--surface:${p.surface};--card:${p.card};--text:${p.text};--muted:${p.muted};
  --accent:${p.accent};--accent-text:${p.accentText};--border:${p.border};
  --hero-bg:${p.heroBg};--hero-text:${p.heroText};--hero-btn:${p.heroBtnBg || p.accent};--hero-btn-text:${p.heroBtnText || p.accentText};
  --nav-bg:${p.navBg};--nav-text:${p.navText || p.text};--deco:${p.deco};
  --r:${s.r}px;--btn-r:${s.btnR}px;--bw:${s.bw}px;--shadow:${s.shadow};--btn-shadow:${s.btnShadow};
  --fd:${s.fd || `'${f.d}',${SERIF.test(f.d) ? 'Georgia,serif' : 'system-ui,"Helvetica Neue",Arial,sans-serif'}`};--fb:${s.fb || `'${f.b}',${SERIF.test(f.b) ? 'Georgia,serif' : 'system-ui,sans-serif'}`};--dw:${s.dw ?? f.dw};--dls:${s.dls};--h1:${s.h1}px;
}
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{background:var(--body-bg);color:var(--text);font-family:var(--fb);font-size:17px;line-height:1.65;-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{max-width:1160px;margin:0 auto;padding:0 40px}
.brand{display:inline-flex;align-items:center;gap:10px}
.nav-cta-li{display:none}
.brand .logo{height:1.5em;width:auto;max-width:180px;object-fit:contain;border-radius:4px}
.brand .logo.chip{background:#fff;padding:.25em .45em;height:1.9em;border-radius:6px}   /* a logo made for light pages, on a dark bar: on its own light tile so it can be read */
h1,h2,h3,.brand{font-family:var(--fd);font-weight:var(--dw);letter-spacing:var(--dls);text-transform:${caps};line-height:1.08}
h1{font-size:clamp(36px,6.5vw,var(--h1))}
h2{font-size:clamp(28px,4vw,${Math.round(Math.max(30, s.h1 * .62))}px);margin-bottom:14px}
h3{font-size:21px;line-height:1.25;margin-bottom:8px}
p{color:var(--muted)}
.img{background-size:cover;background-position:center;border-radius:var(--r);aspect-ratio:4/3}
.img.fill{width:100%;height:100%;aspect-ratio:auto;border-radius:0}

/* nav */
.nav{background:var(--nav-bg);color:var(--nav-text);border-bottom:var(--bw) solid ${s.glass ? 'transparent' : 'var(--border)'};position:relative;z-index:2}
.nav .wrap{display:flex;align-items:center;gap:36px;height:76px}
.nav .brand{font-size:22px;text-decoration:none;margin-right:auto}
.nav ul{display:flex;gap:30px;list-style:none;font-size:15px;font-weight:500}
.nav ul a{text-decoration:none;opacity:.82;white-space:nowrap}
.nav .brand{white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis}
@media (min-width:821px){.nav-many .wrap{position:relative}.nav-many .menu-btn{display:grid}.nav-many nav{display:none;position:absolute;top:100%;right:40px;min-width:240px;padding:10px;background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:14px;box-shadow:0 18px 40px rgba(0,0,0,.18);z-index:5}.nav-many .menu-btn[aria-expanded="true"]+nav{display:block}.nav-many nav ul{flex-direction:column;gap:2px}.nav-many nav ul a{display:block;padding:10px 14px;opacity:1}.nav-center.nav-many .wrap{flex-direction:row;height:76px;padding-top:0;padding-bottom:0}}
.nav ul a[aria-current]{opacity:1;text-decoration:underline;text-decoration-color:var(--accent);text-decoration-thickness:2px;text-underline-offset:8px}
.menu-btn{display:none;width:44px;height:44px;flex:none;border:0;border-radius:10px;background:none;color:inherit;cursor:pointer;place-items:center;padding:0}
.menu-btn::before{content:"";width:22px;height:14px;background:linear-gradient(currentColor,currentColor) 0 0/100% 2px,linear-gradient(currentColor,currentColor) 0 50%/100% 2px,linear-gradient(currentColor,currentColor) 0 100%/100% 2px;background-repeat:no-repeat}
.title-link{color:inherit;text-decoration:none}
.title-link:hover{text-decoration:underline}
.ico::before{content:"";display:inline-block;width:1.4em;height:1.4em;background:currentColor;-webkit-mask:var(--ico) center/contain no-repeat;mask:var(--ico) center/contain no-repeat}
h2 .ico{color:var(--accent);margin-right:.35em}
h2 .ico::before{width:.85em;height:.85em;vertical-align:-.06em}
.cta h2 .ico{color:inherit}
${s.navCaps ? '.nav ul{text-transform:uppercase;letter-spacing:.14em;font-size:12px}' : ''}
.nav-center .wrap{flex-direction:column;height:auto;padding-top:26px;padding-bottom:20px;gap:14px}
.nav-center .brand{margin:0;font-size:30px}
.nav-center .btn{display:none}
${s.editorial ? '.nav-center{border-bottom:3px double var(--border)}' : ''}
.nav-pill{background:transparent;border:0;padding-top:20px;position:relative;z-index:3}
.nav-pill .wrap{background:var(--nav-bg);border:var(--bw) solid var(--border);border-radius:999px;height:62px;padding:0 10px 0 28px;max-width:1080px;box-shadow:var(--shadow);${s.glass ? 'backdrop-filter:blur(14px);' : ''}}
.nav-pill + main > .hero:first-child{margin-top:-82px;padding-top:calc(var(--hp) + 82px)}

/* sidebar app layout */
.shell{display:grid;grid-template-columns:248px minmax(0,1fr);min-height:100vh}
.side{position:sticky;top:0;height:100vh;background:var(--nav-bg);color:var(--nav-text);border-right:var(--bw) solid var(--border);padding:26px 16px;display:flex;flex-direction:column;gap:26px;overflow:auto}
.side .brand{font-size:20px;padding:0 12px;text-decoration:none}
.side ul{list-style:none;display:flex;flex-direction:column;gap:2px}
.side ul a{display:block;padding:10px 12px;border-radius:min(var(--r),10px);text-decoration:none;opacity:.78;font-size:15px;font-weight:500}
.side ul:not(:has([aria-current])) li:first-child a,.side ul a[aria-current]{background:color-mix(in srgb, var(--accent) 16%, transparent);color:var(--accent);opacity:1}
.side .btn{margin-top:auto;justify-content:center}
.main{min-width:0}
.main .wrap{max-width:1080px}
.main .hero-big h1{font-size:clamp(40px,5.5vw,calc(var(--h1) * 1.2))}

/* buttons */
.btn{display:inline-flex;align-items:center;gap:8px;padding:15px 28px;font-weight:600;font-size:16px;line-height:1;text-decoration:none;border-radius:var(--btn-r);background:var(--accent);color:var(--accent-text);border:var(--bw) solid var(--accent);box-shadow:var(--btn-shadow);font-family:var(--fb);${s.caps ? 'text-transform:uppercase;letter-spacing:.04em;font-size:14px;' : ''}transition:transform .15s}
.btn:hover{transform:translateY(-2px)}
.btn.alt{background:transparent;color:inherit;border-color:currentColor;box-shadow:none}
.btn-sm{padding:11px 20px;font-size:14px;white-space:nowrap;flex:none}
.hero-stats{display:flex;flex-wrap:wrap;gap:12px 36px;margin:32px 0 0;padding:20px 0 0;border-top:var(--bw) solid var(--border)}.hero-center .hero-stats{justify-content:center}
.hero-stats div{min-width:72px}.hero-stats dt{font-family:var(--fd);font-weight:var(--dw);font-size:28px;line-height:1.1;color:inherit}.hero-stats dd{margin:4px 0 0;font-size:13px;color:inherit;opacity:.72}
.btns{display:flex;gap:14px;flex-wrap:wrap;margin-top:34px}
.btns.center{justify-content:center}
.link{display:inline-block;margin-top:14px;font-weight:600;color:var(--accent);text-decoration:none}

/* hero */
.hero{--hp:${s.heroPad}px;background:${p.heroGlow ? `${p.heroGlow}, ${p.heroBg}` : 'var(--hero-bg)'};color:var(--hero-text);padding:var(--hp) 0;position:relative;overflow:hidden}
.hero p{color:inherit;opacity:.78;font-size:20px;max-width:600px;margin-top:24px}
.hero .btn{background:var(--hero-btn);color:var(--hero-btn-text);border-color:var(--hero-btn)}
.hero .btn.alt{background:transparent;color:var(--hero-text);border-color:currentColor}
.eyebrow{display:inline-block;font-size:13px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;margin-bottom:22px;padding:7px 14px;border:var(--bw) solid currentColor;border-radius:999px;opacity:.85}
.hero-center{text-align:center}
.hero-center p{margin-left:auto;margin-right:auto}
.hero-center .btns{justify-content:center}
.hero-center h1{max-width:960px;margin:0 auto}
.hero-left h1{max-width:900px}
.hero-big h1{font-size:clamp(52px,10vw,${Math.round(s.h1 * 1.3)}px);line-height:.95;max-width:1100px}
.hero-big p{font-size:22px}
.hero-split .wrap{display:grid;grid-template-columns:1.05fr .95fr;gap:64px;align-items:center}
.hero-visual{aspect-ratio:1/1;border-radius:var(--r);overflow:hidden;background:var(--deco);border:var(--bw) solid var(--border);box-shadow:var(--shadow);position:relative}
.deco-dot{position:absolute;inset:22%;border-radius:${s.r > 10 ? '50%' : s.r + 'px'};background:var(--accent);opacity:.9;${s.arch === 'brutalist' ? 'border:3px solid #000;' : ''}${/^(retro|editorial|elegant|target)$/.test(s.arch) ? 'display:none;' : ''}}
.hero-media{margin-top:64px;aspect-ratio:21/9;border-radius:var(--r);overflow:hidden;border:var(--bw) solid var(--border);box-shadow:var(--shadow)}

/* sections */
.sec{padding:${s.secPad}px 0}
.sec.alt{background:var(--surface)}
.sec-head{max-width:720px;margin-bottom:44px}
${s.centerHeads ? '.sec-head{margin-left:auto;margin-right:auto;text-align:center}' : ''}
${s.editorial ? '.sec-head h2{border-top:2px solid var(--text);padding-top:20px}.sec-head{max-width:none}' : ''}
.sec-head p{font-size:19px}
.sec-head p+p,.prose p+p{margin-top:14px}
.prose{max-width:720px;font-size:19px}
${s.centerHeads ? '.prose{margin:0 auto;text-align:center}' : ''}
${s.editorial ? '.prose{columns:2;column-gap:56px;max-width:none;font-size:18px}' : ''}
.prose.center{text-align:center;margin:28px auto 0}

/* cards */
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:24px}
.card{background:var(--card);border:var(--bw) solid var(--border);border-radius:var(--r);padding:30px;box-shadow:var(--shadow)${s.glass ? ';backdrop-filter:blur(14px)' : ''}}
.card .num{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:${Math.min(s.r, 14)}px;background:var(--accent);color:var(--accent-text);font-family:var(--fd);font-size:16px;margin-bottom:22px}
.card-img{margin:-30px -30px 24px;border-radius:var(--r) var(--r) 0 0;aspect-ratio:16/10}
.cards-plain .card{background:none;border:0;box-shadow:none;border-top:${Math.max(2, s.bw)}px solid var(--text);border-radius:0;padding:26px 0 0}
.cards-plain .num{background:none;color:var(--accent);width:auto;height:auto;display:block;margin-bottom:12px;font-size:15px}
.cards-plain .card-img{margin:0 0 20px;border-radius:var(--r)}
.cards-filled .card{background:var(--surface);border-color:transparent;box-shadow:none}
.sec.alt .cards-filled .card{background:var(--bg)}
.cards-rows{grid-template-columns:1fr;gap:0}
.cards-rows .card{display:grid;grid-template-columns:120px 1fr;gap:24px;align-items:start;background:none;box-shadow:none;border:0;border-top:var(--bw) solid var(--border);border-radius:0;padding:34px 0}
.cards-rows .num{background:none;color:var(--accent);font-size:44px;width:auto;height:auto;margin:0;line-height:1}
.cards-rows .card-img{display:none}
.card p{font-size:16px}
.clamp{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--clamp);line-clamp:var(--clamp);overflow:hidden}
.card .fact{margin-top:14px;font-size:14px;font-weight:600}

/* list */
.list{list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:0 48px}
.list li{display:flex;gap:16px;padding:20px 0;border-bottom:var(--bw) solid var(--border);font-size:17px}
.list li::before{content:none}
.list-short{grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:0 32px}
.list b{display:block;font-family:var(--fd);font-weight:var(--dw);font-size:20px;color:var(--text);${s.caps ? 'text-transform:uppercase;' : ''}}
.list li > span > span{color:var(--muted)}

/* questions that open, videos, embeds */
.faq{max-width:860px}
${s.centerHeads ? '.faq{margin:0 auto}' : ''}
.faq details{border-bottom:var(--bw) solid var(--border)}
.faq summary{display:flex;justify-content:space-between;gap:20px;padding:20px 0;cursor:pointer;list-style:none;font-family:var(--fd);font-weight:var(--dw);font-size:19px;line-height:1.35}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"+";flex:none;color:var(--accent);font-family:system-ui;font-weight:400;font-size:26px;line-height:1}
.faq details[open] summary::after{content:"–"}
.faq details>div{padding:0 44px 22px 0}
.faq p+p{margin-top:12px}
.faq a{color:var(--accent)}
.live{display:grid;gap:22px;margin:32px auto 0;min-width:0;width:100%}
.live iframe,.live video{display:block;width:100%;max-width:100%;border:0;border-radius:var(--r)}
.live iframe.run{border-radius:0}
.live iframe.wide{aspect-ratio:16/9;height:auto;background:#000}.live video{width:auto;max-height:min(75vh,640px);justify-self:center;background:#000}
.hero-split .live{margin:0}
.hero-visual video,.hero-media video{display:block;width:100%;height:100%;object-fit:cover}

/* quote */
.quote{max-width:900px;margin:0 auto;text-align:center}
.quote blockquote{font-family:var(--fd);font-weight:var(--dw);font-size:clamp(26px,3.4vw,42px);line-height:1.25;letter-spacing:var(--dls);color:var(--text)}
.quote blockquote::before{content:"“";display:block;font-size:2.4em;line-height:.6;color:var(--accent);margin-bottom:10px}
.quote figcaption{margin-top:24px;color:var(--muted);font-size:15px;letter-spacing:.04em}
.quote.small{margin-top:48px}
.quote.small blockquote{font-size:26px}

/* gallery */
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}
.gallery .img{border:var(--bw) solid var(--border)}

/* cta */
.cta{background:${s.glass ? 'rgba(255,255,255,.14)' : 'var(--accent)'};color:${s.glass ? '#fff' : 'var(--accent-text)'};border-radius:var(--r);padding:80px 48px;text-align:center;border:var(--bw) solid ${s.bw > 1 ? 'var(--border)' : 'transparent'};box-shadow:var(--shadow)${s.glass ? ';backdrop-filter:blur(16px)' : ''}}
.cta p{color:inherit;opacity:.85;font-size:19px;max-width:620px;margin:0 auto}
.cta .btn{background:${s.glass ? '#fff' : 'var(--accent-text)'};color:${s.glass ? p.accentText : 'var(--accent)'};border-color:${s.glass ? '#fff' : 'var(--accent-text)'}}
.cta .btn.alt{background:transparent;color:inherit;border-color:currentColor}

/* form */
.form{display:flex;gap:12px;flex-wrap:wrap;margin-top:32px;justify-content:center}
.form input{flex:1;min-width:220px;max-width:360px;padding:15px 18px;font:inherit;font-size:16px;border:var(--bw) solid var(--border);border-radius:var(--btn-r);background:var(--bg);color:var(--text)}
.cta .form input{border-color:transparent}

/* footer */
footer{border-top:var(--bw) solid var(--border);padding:56px 0;font-size:15px}
footer .wrap{display:flex;justify-content:space-between;gap:32px;flex-wrap:wrap;align-items:flex-start}
footer .brand{font-size:22px;text-decoration:none}
footer p{margin-top:8px;font-size:14px}
footer ul{display:flex;gap:26px;list-style:none;flex-wrap:wrap}
footer ul a{text-decoration:none;color:var(--muted)}

@media (max-width:820px){
  .wrap{padding:0 22px}
  .menu-btn{display:grid}
  .nav,.side{z-index:45}
  .nav .wrap{height:64px;gap:12px;position:relative}
  .nav .wrap>.btn-sm{max-width:44%;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
  .nav .wrap:has(nav .nav-cta-li)>.btn-sm{display:none}.nav .nav-cta-li{display:list-item}
  .nav .menu-btn{flex:none}
  .brand{min-width:0;overflow-wrap:anywhere}
  .nav .brand,.side .brand{font-size:clamp(15px,4.6vw,20px)}
  .nav nav,.side nav{display:none;position:absolute;top:100%;left:0;right:0;padding:10px;background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:0 0 14px 14px;box-shadow:0 18px 40px rgba(0,0,0,.25)}
  .nav-pill nav{top:calc(100% + 8px);border-radius:14px}
  .menu-btn[aria-expanded="true"] + nav{display:block}
  .nav ul,.side ul{flex-direction:column;gap:2px}
  .nav ul a,.side ul a{display:block;padding:12px 14px;font-size:16px;opacity:1}
  .nav-center .wrap{height:auto}
  .hero{--hp:72px}
  .hero-split .wrap{grid-template-columns:1fr;gap:40px}
  .hero p{font-size:18px}
  .sec{padding:72px 0}
  .cta{padding:52px 24px}
  .cards-rows .card{grid-template-columns:1fr;gap:8px}
  .prose{columns:1 !important}
  .hero-media{aspect-ratio:4/3}
  .shell{grid-template-columns:1fr}
  .side{position:relative;overflow:visible;height:auto;gap:12px;flex-direction:row;align-items:center;padding:14px 20px;border-right:0;border-bottom:var(--bw) solid var(--border)}
  .side .menu-btn{margin-left:auto}
  .side .btn{margin:0}
}${s.v2 ? v2Css(s) : ''}`;
}
// Shapes: how a section is laid out comes from what it holds (logos, faces, pictures beside words, numbers, short points),
// and how many of them there are. Comes after a look's own rules, so a phone never gets a cropped logo or a picture over words.
function shapesCss(s) {
  const pro = !!(ARCH[s.arch] || {}).pro;
  return `
/* logos: whole, on a tile of their own, so a dark logo never vanishes into a dark page */
.logos{list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-top:40px;padding:0}
.logos[data-n="1"],.logos[data-n="2"]{grid-template-columns:repeat(auto-fit,minmax(170px,280px))}
.logos li{display:grid;place-items:center;background:#fff;border-radius:min(var(--r),12px);padding:18px 24px;aspect-ratio:16/9;border:1px solid rgb(0 0 0 / .08);min-width:0}
.logos li::before{content:none}
.logos img{display:block;max-width:100%;max-height:76px;width:auto;height:auto;object-fit:contain}
.card-logo{display:grid;place-items:center;background:#fff;border-radius:min(var(--r),12px);height:120px;padding:16px;margin-bottom:22px;border:1px solid rgb(0 0 0 / .08)}
.card-logo img{max-width:80%;max-height:84px;object-fit:contain}
/* faces: framed from the top, with the name under each */
.people{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:32px 20px;margin-top:40px}
.people[data-n="2"]{grid-template-columns:repeat(2,minmax(0,300px))}
.people figure{margin:0;min-width:0}
.people .img{aspect-ratio:4/5;border-radius:var(--r)}
.img.face{background-position:50% 22%!important}
.people figcaption{margin-top:14px;font-family:var(--fd);font-size:18px;line-height:1.3;color:var(--text)}
.faces{display:flex;align-items:center;margin:0 0 20px;grid-column:1/-1}
.faces .img,.cards .faces .img{display:block;position:static;width:56px;height:56px;aspect-ratio:1;flex:none;border-radius:50%;margin:0 0 0 -14px;border:3px solid var(--bg);opacity:1;translate:none;scale:1;filter:none;animation:none}
.faces .img:first-child{margin-left:0}
.faces .more{margin-left:12px;font-size:14px;font-weight:600;color:var(--text)}
.shape-team{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
.shape-team .card-img{aspect-ratio:4/5}
/* pictures beside words, turning sides as they go */
.cards.shape-feature{display:flex;flex-direction:column;gap:clamp(56px,8vw,120px)}
.cards.shape-feature .card{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:clamp(28px,5vw,80px);align-items:center;padding:0;border:0;background:none;box-shadow:none;border-radius:0}
.cards.shape-feature .card:not(:has(.card-img)){grid-template-columns:minmax(0,1fr)}
.cards.shape-feature .card:nth-child(even) .card-img{order:2}
.cards.shape-feature .card-img{display:block;position:static;margin:0;width:100%;aspect-ratio:4/3;opacity:1;translate:none;scale:1;border-radius:var(--r)}
.cards.shape-feature h3{font-size:clamp(24px,2.8vw,38px);line-height:1.1}
.cards.shape-feature .card>div{display:block}
/* numbers: big, in a row */
.cards.shape-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:32px}
.cards.shape-stats .card{display:block;background:none;border:0;border-top:1px solid var(--border);border-radius:0;padding:22px 0 0;box-shadow:none}
.cards.shape-stats .card>div{display:block}
.cards.shape-stats h3{font-size:clamp(44px,5.4vw,80px);line-height:.95;letter-spacing:-.03em;margin-bottom:12px;color:var(--text)}
/* short points: a tight grid */
.cards.shape-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.cards.shape-tiles[data-n="4"]{grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr))}
.cards.shape-tiles .card{display:block;padding:24px;border-radius:min(var(--r),14px)}
.cards.shape-tiles .card>div{display:block}
.cards.shape-tiles h3{font-size:18px}
.cards.shape-tiles p{font-size:15px}
/* longer points: a bento, sized by how many there are */
@media (min-width:821px){
.cards.shape-bento{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:16px}
.cards.shape-bento .card{grid-column:span 2;display:block;padding:clamp(24px,3vw,40px)${pro ? '' : ';border-radius:min(var(--r),20px);background:var(--surface);border:0'}}
.cards.shape-bento .card>div{display:block}
.cards.shape-bento[data-n="3"] .card:first-child{grid-column:span 4;grid-row:span 2}
.cards.shape-bento[data-n="4"] .card:nth-child(1),.cards.shape-bento[data-n="4"] .card:nth-child(4){grid-column:span 4}
.cards.shape-bento[data-n="5"] .card:nth-child(-n+2){grid-column:span 3}
.cards.shape-bento[data-n="6"] .card:nth-child(1){grid-column:span 4}.cards.shape-bento[data-n="6"] .card:nth-child(6){grid-column:span 6}
.cards.shape-bento[data-n="7"] .card:nth-child(1){grid-column:span 4}.cards.shape-bento[data-n="7"] .card:nth-child(n+6){grid-column:span 3}
.cards.shape-bento .card:first-child h3{font-size:clamp(26px,2.6vw,36px)}
${s.heads === 'aside' ? '.sec>.wrap:has(>.sec-head) .cards.shape-bento{grid-template-columns:repeat(2,minmax(0,1fr))}.sec>.wrap:has(>.sec-head) .cards.shape-bento .card{grid-column:auto;grid-row:auto}.sec>.wrap:has(>.sec-head) .cards.shape-bento .card:first-child{grid-column:1/-1}' : ''}
}
${pro ? '' : '.sec.alt .cards.shape-bento .card{background:var(--bg)}'}
/* how many cards there are sets the grid: 2 side by side, 4 as two pairs, never 3 + 1 */
.shape-grid[data-n="2"]:not(.cards-rows){grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))}
@media (min-width:821px){.shape-grid[data-n="4"]:not(.cards-rows):not(.cards-lead){grid-template-columns:repeat(2,minmax(0,1fr))}}
.cards-rows .card:not(:has(>.num)):not(:has(>.img)){grid-template-columns:minmax(0,1fr)}
${pro ? '' : `@media (min-width:821px){.cards-rows .card>div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);column-gap:clamp(24px,4vw,64px)}.cards-rows .card>div>h3{grid-row:1/span 9;margin:0}.cards-rows .card>div>:not(h3){grid-column:2}}`}
/* one picture with words: side by side */
.duo{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(32px,6vw,96px);align-items:center}
.duo.flip .duo-img{order:-1}
.duo-img{width:100%;aspect-ratio:4/5;border-radius:var(--r)}
.duo .sec-head{margin-bottom:24px}
.duo .prose{margin:0;max-width:none;columns:1}
/* picture sets, laid out by count */
.gallery:not(.rk-car)[data-n="1"]{grid-template-columns:1fr}.gallery:not(.rk-car)[data-n="1"] .img{grid-column:auto;aspect-ratio:16/9;margin:0}
.gallery:not(.rk-car)[data-n="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
@media (min-width:821px){
.gallery:not(.rk-car)[data-n="3"]{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}.gallery:not(.rk-car)[data-n="3"] .img{grid-column:auto;margin:0;aspect-ratio:4/3}.gallery:not(.rk-car)[data-n="3"] .img:first-child{grid-row:span 2;aspect-ratio:auto;height:100%}
.gallery:not(.rk-car)[data-n="4"]{grid-template-columns:repeat(2,minmax(0,1fr))}.gallery:not(.rk-car)[data-n="4"] .img{grid-column:auto;margin:0;aspect-ratio:4/3}
}
.hero-cover{min-height:min(92vh,920px);display:flex;align-items:flex-end;padding:0;color:#fff;background:#111}
.hero-cover .hero-bg{position:absolute;inset:0}
.hero-cover .hero-bg>*{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero-cover .hero-bg::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgb(0 0 0 / .2) 0%,rgb(0 0 0 / .1) 35%,rgb(0 0 0 / .66) 100%)}
.hero-cover>.wrap{position:relative;z-index:2;width:100%;padding-top:160px;padding-bottom:clamp(48px,8vw,110px)}
.hero-cover .hero-text{max-width:920px}
.hero-cover h1,.hero-cover p{color:#fff;opacity:1}
.hero-cover .btn{background:#fff;color:#111;border-color:#fff}
.hero-cover .btn.alt{background:transparent;color:#fff;border-color:#fff}
.hero-cover .hero-stats{border-color:rgb(255 255 255 / .3)}.hero-cover .hero-stats dt,.hero-cover .hero-stats dd{color:#fff}
.hero-stack{padding-bottom:0}
.hero-stack .hero-bleed{margin:clamp(48px,7vw,96px) 0 0;border-radius:0;border:0;aspect-ratio:21/9;max-height:78vh;width:100%}
@media (max-width:820px){
.sec{--sp:clamp(56px,15vw,84px)}   /* a phone gets phone-sized gaps between sections, not the desktop's */
.logos{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.logos li{padding:12px 14px}.logos img{max-height:54px}
.people{grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 12px}.people figcaption{font-size:15px}
.cards.shape-feature{gap:56px}.cards.shape-feature .card{grid-template-columns:minmax(0,1fr);gap:22px}.cards.shape-feature .card:nth-child(even) .card-img{order:0}
.cards.shape-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 16px}
.cards.shape-tiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.cards.shape-tiles .card{padding:18px}
.cards.shape-bento{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}.cards.shape-bento .card{padding:24px${pro ? '' : ';border-radius:min(var(--r),16px);background:var(--surface);border:0'}}
.shape-team{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 12px}
.duo{grid-template-columns:minmax(0,1fr);gap:28px}.duo.flip .duo-img{order:0}.duo-img{aspect-ratio:4/3}
.gallery:not(.rk-car){grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.gallery:not(.rk-car) .img{grid-column:auto;margin:0;aspect-ratio:1/1}
.gallery:not(.rk-car)[data-n="1"] .img,.gallery:not(.rk-car)[data-n="3"] .img:first-child,.gallery:not(.rk-car)[data-n="5"] .img:first-child{grid-column:1/-1;aspect-ratio:4/3}
.hero-cover{min-height:min(88vh,760px)}.hero-cover>.wrap{padding-top:120px}
.hero-stack .hero-bleed{aspect-ratio:4/3}
}
${composeCss(s)}`;
}
// Composition: each free look builds the page its own way (a reading column, a stage, a rail, panels, boxes),
// not only its own colours and type.
function composeCss(s) {
  const c = s.compose;
  if (c === 'column') return `
.c-column .sec>.wrap{max-width:860px}
.c-column .sec-head{max-width:none;margin-bottom:40px}
.c-column .prose{max-width:none}
.c-column :is(.gallery,.cards.shape-feature,.duo,.logos,.people,.cards.shape-bento,.shape-team){width:min(1240px,calc(100vw - 44px));margin-left:calc((100% - min(1240px,calc(100vw - 44px))) / 2)}
.c-column .hero-stack .hero-text,.c-column .hero-left .hero-text{max-width:900px;margin:0 auto;text-align:center}
.c-column .hero-stack p,.c-column .hero-left p{margin-left:auto;margin-right:auto}
.c-column .hero-stack .btns,.c-column .hero-left .btns{justify-content:center}
.c-column .cards.shape-grid,.c-column .cards.shape-tiles{display:block}
.c-column .cards.shape-grid .card:nth-child(n) .card-img{grid-column:1/-1;margin:0 0 8px;aspect-ratio:16/9}
.c-column .cards.shape-grid .card:nth-child(n),.c-column .cards.shape-tiles .card:nth-child(n){background:none;border:0;border-top:1px solid var(--border);border-radius:0;padding:28px 0;box-shadow:none}
.c-column .sec-cta .cta{border-radius:0}
@media (min-width:821px){
.c-column .cards.shape-grid .card:nth-child(n),.c-column .cards.shape-tiles .card:nth-child(n){display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);gap:12px 32px;background:none;border:0;border-top:1px solid var(--border);border-radius:0;padding:28px 0;box-shadow:none}
.c-column .cards.shape-grid .card:nth-child(n)>div,.c-column .cards.shape-tiles .card:nth-child(n)>div{display:contents}
.c-column .cards.shape-grid .card:nth-child(n) h3,.c-column .cards.shape-tiles .card:nth-child(n) h3{grid-column:1;grid-row:1/span 9;margin:0}
.c-column .cards.shape-grid .card:nth-child(n)>div>:not(h3),.c-column .cards.shape-tiles .card:nth-child(n)>div>:not(h3){grid-column:2}
}`;
  if (c === 'stage') return `
main{overflow-x:clip}
.c-stage .sec-head{margin-left:auto;margin-right:auto;text-align:center}
.c-stage .sec-head p,.c-stage .prose,.c-stage .prose p{margin-left:auto;margin-right:auto;text-align:center}
.c-stage .sec>.wrap>.btns{justify-content:center}
.c-stage .gallery:not(.rk-car){width:100vw;margin-left:calc(50% - 50vw);gap:4px}
.c-stage .gallery:not(.rk-car) .img{border-radius:0}
.c-stage .cards.shape-feature .card{grid-template-columns:minmax(0,1fr);text-align:center;max-width:980px;margin:0 auto}
.c-stage .cards.shape-feature .card-img{order:0!important;aspect-ratio:21/9;border-radius:0}
.c-stage .cards.shape-feature p{margin-left:auto;margin-right:auto}
.c-stage .duo{grid-template-columns:minmax(0,1fr);text-align:center}.c-stage .duo-img{order:-1!important;aspect-ratio:21/9;border-radius:0;width:100vw;margin-left:calc(50% - 50vw)}
.c-stage .duo .btns{justify-content:center}
.c-stage .cards.shape-grid:not(.cards-rows) .card{text-align:center}.c-stage .cards.shape-grid:not(.cards-rows) .card p{margin-left:auto;margin-right:auto}
.c-stage .logos{max-width:980px;margin-left:auto;margin-right:auto}
@media (max-width:820px){.c-stage .cards.shape-feature .card-img{aspect-ratio:4/3}.c-stage .duo-img{aspect-ratio:4/3}}`;
  if (c === 'panels') return `
.c-panels main>.sec{border-top:0}
.c-panels main>.sec:nth-child(3n+3){--text:var(--hero-text);--muted:color-mix(in srgb,var(--hero-text) 78%,transparent);--border:color-mix(in srgb,var(--hero-text) 28%,transparent);--card:color-mix(in srgb,var(--hero-text) 9%,transparent);--surface:color-mix(in srgb,var(--hero-text) 9%,transparent);--accent:var(--hero-btn);--accent-text:var(--hero-btn-text);--mark:var(--hero-text);--bg:var(--hero-bg);background:var(--hero-bg);color:var(--hero-text)}
.c-panels main>.sec:nth-child(3n+3) h2,.c-panels main>.sec:nth-child(3n+3) h3{color:var(--hero-text)}
.c-panels main>.sec:nth-child(3n+2){background:var(--surface)}
.c-panels .sec+.sec:not(.alt){padding-top:var(--sp)}.c-panels .sec+.sec:not(.alt)>.wrap{background:none;padding-top:0}
.c-panels .sec-head h2{font-size:clamp(36px,6vw,${Math.round(s.h1 * .78)}px);line-height:.95}
.c-panels .duo{gap:0;align-items:stretch;background:var(--card);border-radius:var(--r);overflow:hidden}
.c-panels .duo-text{padding:clamp(28px,5vw,72px)}
.c-panels .duo-img{aspect-ratio:auto;min-height:440px;height:100%;border-radius:0}
.c-panels .cards.shape-feature .card{background:var(--card);border-radius:var(--r);overflow:hidden;gap:0}
.c-panels .cards.shape-feature .card>div{padding:clamp(24px,4vw,56px)}
.c-panels .cards.shape-feature .card-img{border-radius:0;height:100%;aspect-ratio:auto;min-height:360px}
.c-panels .cards.shape-grid:not(.cards-rows) .card,.c-panels .cards.shape-tiles .card{border:0;border-top:4px solid var(--text);border-radius:0;background:none;padding:22px 0 0}
@media (max-width:820px){.c-panels .duo-img,.c-panels .cards.shape-feature .card-img{min-height:240px}}`;
  if (c === 'boxed') return `
.c-boxed main{padding:0 12px}
.c-boxed main>.sec{max-width:1320px;margin:12px auto;border-radius:calc(min(var(--r),20px) + 10px);background:var(--card);padding:clamp(56px,8vw,104px) 0}
.c-boxed main>.sec:nth-child(odd){background:var(--surface)}
.c-boxed main>.sec.sec-cta{background:none;padding:0}
.c-boxed .sec-cta .cta{border-radius:calc(min(var(--r),20px) + 10px)}
.c-boxed .hero{margin:0 auto;max-width:1344px}
.c-boxed .hero-cover{margin:12px;border-radius:calc(min(var(--r),20px) + 10px);overflow:hidden}
.c-boxed .cards.shape-feature .card{background:var(--bg);border-radius:min(var(--r),20px);padding:14px;gap:clamp(20px,4vw,56px)}
.c-boxed .cards.shape-feature .card-img{border-radius:calc(min(var(--r),20px) - 6px)}
.c-boxed .cards.shape-bento .card,.c-boxed .cards.shape-tiles .card{background:var(--bg)}
.c-boxed .gallery .img,.c-boxed .duo-img{border-radius:min(var(--r),20px)}
@media (max-width:820px){.c-boxed main{padding:0 6px}.c-boxed main>.sec{margin:6px auto}}`;
  if (c === 'rail') return `
.c-rail .gallery:not(.rk-car){gap:2px}.c-rail .gallery .img{border-radius:0}
.c-rail .cards.shape-feature{gap:0}
.c-rail .cards.shape-feature .card{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);border-top:1px solid var(--text);padding:28px 0;align-items:start}
.c-rail .cards.shape-feature .card:nth-child(even) .card-img{order:0}
.c-rail .cards.shape-feature .card>div{order:-1}
.c-rail .cards.shape-feature .card-img{border-radius:0;aspect-ratio:3/2}
.c-rail .cards.shape-tiles,.c-rail .cards.shape-bento{gap:1px;background:var(--border);border:1px solid var(--border)}
.c-rail .cards.shape-tiles .card,.c-rail .cards.shape-bento .card{border-radius:0;background:var(--bg);border:0}
.c-rail .logos li{border-radius:0}
@media (max-width:820px){.c-rail .cards.shape-feature .card{grid-template-columns:minmax(0,1fr)}.c-rail .cards.shape-feature .card>div{order:0}}`;
  return '';
}
// The hand-made looks (ARCH): type scale, spacing, rules and compositions on top of the shared base
function v2Css(s) {
  const p = s.pal, h2 = Math.round(Math.max(36, s.h1 * .56));
  return `
:root{--mark:${p.mark || p.accent};--cta-bg:${p.ctaBg || p.accent};--cta-text:${p.ctaText || p.accentText};--ease:cubic-bezier(.22,1,.36,1);--sp:${s.secPad}px}
body{font-size:17px;line-height:1.62}
.wrap{max-width:1240px;padding:0 48px}
h1,h2,h3{text-transform:none}
h1{font-size:clamp(40px,7.4vw,calc(var(--h1) * var(--fit,1)));line-height:${s.lh1 || 1.04};text-wrap:balance}
h2{font-size:clamp(30px,4.4vw,${h2}px);line-height:1.06;margin-bottom:22px;text-wrap:balance}
h3{font-size:${s.btnCaps || s.editorial ? 24 : 21}px;line-height:1.2;letter-spacing:${/em/.test(s.dls) && parseFloat(s.dls) < -0.02 ? '-0.02em' : 'normal'};margin-bottom:10px}
p{max-width:64ch}
${s.heroCaps ? `.hero h1{text-transform:uppercase;letter-spacing:.05em;line-height:1.08}.hero.long h1{text-transform:none;letter-spacing:0}` : ''}
${s.brandCaps ? `.brand{text-transform:uppercase;letter-spacing:.22em;font-size:17px!important}` : ''}
/* nav */
.nav{border-bottom:1px solid var(--border)}
.nav .wrap{height:84px}
.nav ul{gap:34px}
.nav ul a{opacity:.68;transition:opacity .3s}
.nav ul a:hover,.nav ul a[aria-current]{opacity:1}
${s.navCaps ? '.nav ul{text-transform:uppercase;letter-spacing:.18em;font-size:11.5px;font-weight:500}' : ''}
.nav-center .wrap{height:auto;padding-top:30px;padding-bottom:24px;gap:16px}
.nav-center .brand{font-size:28px}
.nav-pill{padding-top:18px}
.nav-pill .wrap{box-shadow:none;height:64px;border-color:var(--border)}
/* buttons and links */
.btn{padding:17px 30px;font-weight:500;letter-spacing:.01em;transition:background-color .45s var(--ease),color .45s var(--ease),border-color .45s var(--ease)}
${s.btnCaps ? '.btn{text-transform:uppercase;letter-spacing:.18em;font-size:11.5px;padding:19px 34px}.btn-sm{padding:13px 22px}' : ''}
.btn:hover{transform:none;background:transparent;color:var(--accent)}
.hero .btn:hover{background:transparent;color:var(--hero-btn)}
.btn.alt:hover{background:transparent;color:inherit;opacity:.65}
.nav .btn:hover{color:var(--nav-text)}
.link{color:var(--text);text-decoration:none;border-bottom:1px solid currentColor;padding-bottom:3px;transition:color .3s}
.link:hover{color:var(--mark)}
/* hero */
.hero p{font-size:19px;opacity:.74;max-width:50ch;margin-top:28px}
.hero .btns{margin-top:44px}
.eyebrow{border:0;padding:0;border-radius:0;font-family:var(--fb);font-size:12px;font-weight:500;letter-spacing:.2em;opacity:.8;display:inline-flex;align-items:center;gap:14px;margin-bottom:34px}
.eyebrow::before,.hero-center .eyebrow::after{content:"";width:32px;height:1px;background:currentColor;opacity:.6}
.hero-center h1{max-width:1040px}
.hero-big h1{font-size:clamp(48px,10vw,calc(var(--h1) * 1.28 * var(--fit,1)));line-height:${Math.min(s.lh1 || 1, .96)}}
.hero-media{margin-top:88px;border:0;border-radius:var(--r);box-shadow:none;aspect-ratio:16/9}
.hero-visual{border:0;box-shadow:none;aspect-ratio:4/5;background:var(--surface)}
.hero-split .wrap{grid-template-columns:1fr 1fr;gap:clamp(40px,6vw,96px)}
${s.tall ? '.hero.no-media{min-height:min(86vh,880px);display:flex;align-items:center}.hero.no-media>.wrap{width:100%}' : ''}
.hero-stats{border-top:1px solid var(--border);gap:16px 56px;margin-top:56px;padding-top:28px}
.hero-stats dt{font-size:36px;font-weight:var(--dw)}
.hero-stats dd{font-size:12px;letter-spacing:.14em;text-transform:uppercase}
/* sections */
.sec{padding:var(--sp) 0}
${s.rules ? '.sec+.sec:not(.alt){padding-top:0}.sec+.sec:not(.alt)>.wrap{background:linear-gradient(var(--border),var(--border)) 50% 0/calc(100% - 96px) 1px no-repeat;padding-top:var(--sp)}@media (max-width:820px){.sec+.sec:not(.alt)>.wrap{background-size:calc(100% - 44px) 1px}}' : ''}
.sec-head{margin-bottom:64px;max-width:760px}
.sec-head p{font-size:18px}
${s.centerHeads ? '.sec-head p{margin-inline:auto}' : ''}
${s.heads === 'aside' ? `@media (min-width:821px){.sec>.wrap:has(>.sec-head):not(:has(>.cta)){display:grid;grid-template-columns:minmax(0,4fr) minmax(0,7fr);column-gap:clamp(40px,6vw,104px);align-items:start}.sec>.wrap:has(>.sec-head)>*{grid-column:2;min-width:0}.sec>.wrap:not(:has(>.cta))>.sec-head{grid-column:1;grid-row:1/span 40;position:sticky;top:40px;margin:0;text-align:left}.sec>.wrap:has(>.sec-head) .cards{grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}.sec>.wrap:has(>.sec-head) .cards:has(>.card:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}.sec>.wrap:has(>.sec-head)>.btns{margin-top:40px}}` : ''}
.prose{font-size:19px}
/* cards: no boxes of icons; a small index and real type */
.cards{gap:48px 40px}
.card{box-shadow:none;padding:34px}
.card .num{display:block;width:auto;height:auto;background:none;color:var(--mark);font:500 12px/1 var(--fb);letter-spacing:.18em;margin-bottom:22px;border-radius:0}
.card .num.ico{font-size:22px}
.card-img{margin:-34px -34px 26px}
.cards-bordered .card{background:transparent;border:1px solid var(--border)}
.cards-filled{gap:20px}
.cards-filled .card{background:var(--card);border:0}
.sec.alt .cards-filled .card{background:var(--card)}
.cards-plain .card,.cards-lead .card{background:none;border:0;border-top:1px solid var(--text);border-radius:0;padding:28px 0 0;box-shadow:none}
.cards-plain .card-img,.cards-lead .card-img{margin:0 0 22px;border-radius:var(--r)}
.cards-lead .card:first-child{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 48px;padding-bottom:24px}
.cards-lead .card:first-child:not(:has(.card-img)){grid-template-columns:minmax(0,1fr)}
.cards-lead .card:first-child .card-img{grid-row:span 2;margin:0}
.cards-lead .card:first-child h3{font-size:clamp(26px,3vw,40px)}
.cards-rows{gap:0}
.cards-rows .card{grid-template-columns:minmax(80px,1fr) minmax(0,3fr);gap:32px;padding:40px 0;border-top:1px solid var(--border)}
.cards-rows .card:last-child{border-bottom:1px solid var(--border)}
.cards-rows .num{font-size:12px;padding-top:10px}
.cards-rows h3{font-size:clamp(22px,2.4vw,30px)}
.card .fact{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--text)}
.card p+p{margin-top:8px}
.sec .wrap>*+:is(.gallery,.list,.faq,.cards,.quote){margin-top:56px}
.sec .wrap>.sec-head+*{margin-top:0}
/* lists, questions, quotes */
.list{gap:0 56px}
.list li{padding:22px 0;border-bottom:1px solid var(--border)}
.list li::before{color:var(--mark);font-weight:400}
.list b{font-size:19px;text-transform:none}
.faq summary{font-size:20px;padding:26px 0}
.faq summary::after{color:var(--mark);font-weight:300}
.quote blockquote{font-weight:400;font-size:clamp(28px,3.6vw,46px);line-height:1.2}
.quote blockquote::before{content:none}
.quote figcaption{font-size:12px;letter-spacing:.18em;text-transform:uppercase;margin-top:32px}
.gallery{gap:14px}
.gallery .img{border:0}
/* the call to act: a quiet inverse block, never a flood of accent */
.cta{background:var(--cta-bg);color:var(--cta-text);border:${p.ctaBg && p.ctaBg === p.bg ? '1px solid var(--border)' : '0'};box-shadow:none;padding:clamp(72px,10vw,136px) 48px}
.cta h2{font-size:clamp(34px,5vw,${Math.round(s.h1 * .62)}px)}
.cta .btn{background:var(--cta-text);color:var(--cta-bg);border-color:var(--cta-text)}
.cta .btn:hover{background:transparent;color:var(--cta-text)}
.cta .form input{border:1px solid color-mix(in srgb,var(--cta-text) 30%,transparent);background:transparent;color:var(--cta-text)}
/* footer */
footer{border-top:1px solid var(--border);padding:88px 0 64px;font-size:14px}
footer .brand{font-size:26px}
footer ul{gap:28px}
${s.btnCaps ? 'footer ul{text-transform:uppercase;letter-spacing:.16em;font-size:11.5px}' : ''}
@media (max-width:820px){.wrap{padding:0 22px}.hero-split .wrap{grid-template-columns:1fr}.hero.no-media{min-height:0}.cards-lead .card:first-child{grid-template-columns:1fr}.cards-rows .card{grid-template-columns:1fr;gap:10px}.cta{padding:64px 24px}}`;
}
// Nightfall's scroll story: each scene opens through a widening circle as it arrives, its title comes in from wide
// letter spacing, captions slide in from their side, the opening title sinks away, and a line on the right shows how far you are.
function nightfallMotion() {
  return `@media (prefers-reduced-motion:no-preference){
@keyframes nf-in{from{opacity:0;translate:0 30px}}
.hero-text>*{animation:nf-in 1.3s var(--ease) both}
.hero-text>:nth-child(2){animation-delay:.15s}.hero-text>:nth-child(3){animation-delay:.3s}.hero-text>:nth-child(4){animation-delay:.45s}
@supports (animation-timeline:view()){
  @keyframes nf-portal{from{clip-path:circle(6% at 50% 62%)}to{clip-path:circle(75% at 50% 50%)}}
  @keyframes nf-title{from{opacity:0;letter-spacing:.28em;scale:1.06}}
  @keyframes nf-left{from{opacity:0;translate:-48px 0}}
  @keyframes nf-right{from{opacity:0;translate:48px 0}}
  @keyframes nf-sink{to{opacity:0;scale:.86;translate:0 -6vh;filter:blur(6px)}}
  @keyframes nf-line{from{scale:1 0}}
  .sec{animation:nf-portal linear both;animation-timeline:view();animation-range:entry 0% entry 75vh}
  .sec h2{animation:nf-title linear both;animation-timeline:view();animation-range:entry 20% cover 45%}
  .sec .prose,.sec-head p,.card,.list li,.quote,.cta{animation:nf-left linear both;animation-timeline:view();animation-range:entry 30% cover 50%}
  .sec:nth-of-type(even) :is(.prose,.sec-head p,.card,.list li,.quote,.cta){animation-name:nf-right}
  .hero .wrap{animation:nf-sink linear both;animation-timeline:view();animation-range:exit 0% exit 90%}
  html::after{content:"";position:fixed;right:16px;top:20vh;z-index:61;width:2px;height:60vh;background:currentColor;opacity:.9;transform-origin:top;mix-blend-mode:difference;color:#fff;animation:nf-line linear both;animation-timeline:scroll(root)}
}
}`;
}
// Riviera's scroll: a headline's words come up one after another, pictures drift inside their frames and pairs
// of pictures move at two speeds, text floats a little slower than the page, and every deep scene opens like a window.
function rivieraMotion() {
  return `@media (prefers-reduced-motion:no-preference){
@keyframes rv-in{from{opacity:0;translate:0 24px}}
.hero-text>:not(h1){animation:rv-in 1.4s var(--ease) .5s both}
.hero h1 .w{animation:rv-in 1.2s var(--ease) both;animation-delay:calc(var(--i) * 90ms)}
@supports (animation-timeline:view()){
  @keyframes rv-word{from{opacity:.1}}
  @keyframes rv-pan{from{background-position:50% 0%}to{background-position:50% 100%}}
  @keyframes rv-slow{from{translate:0 6vh}to{translate:0 -6vh}}
  @keyframes rv-fast{from{translate:0 14vh}to{translate:0 -14vh}}
  @keyframes rv-window{from{clip-path:inset(10% 7% round 28px)}to{clip-path:inset(0 round 0)}}
  @keyframes rv-line{from{scale:1 0}}
  .sec h2 .w{animation:rv-word linear both;animation-timeline:view();animation-range:entry calc(10% + var(--i) * 5%) cover calc(32% + var(--i) * 5%)}
  .hero-media .img,.gallery .img,.card-img{animation:rv-pan linear both;animation-timeline:view()}
  .gallery .img:nth-child(odd){animation:rv-pan linear both,rv-slow linear both;animation-timeline:view(),view()}
  .gallery .img:nth-child(even){animation:rv-pan linear both,rv-fast linear both;animation-timeline:view(),view()}
  .sec .prose,.sec-head p,.card,.list li,.quote,.cta,.faq details{animation:rv-in linear both;animation-timeline:view();animation-range:entry 10% cover 35%}
  .sec:nth-of-type(3n+1):not(:first-child){animation:rv-window linear both;animation-timeline:view();animation-range:entry 0% entry 70vh}
  html::after{content:"";position:fixed;right:18px;top:24vh;z-index:61;width:1px;height:52vh;background:currentColor;color:#fff;mix-blend-mode:difference;transform-origin:top;animation:rv-line linear both;animation-timeline:scroll(root)}
}
}`;
}
// Scroll motion with no library: the page's own scroll drives it (animation-timeline), and where that isn't
// supported nothing is hidden. One slow move per page: the hero picture settles and drifts as you scroll.
/* ---- How much the page moves: one setting, four notches (Studio's Styles panel).
   1 Calm: things fade in once, nothing moves as you scroll. 2 Smooth: gentle reveals as you scroll (every look).
   3 Cinematic (Pro): the look's own scroll story, picture sets as slideshows, cards as a bento grid.
   4 Immersive (Pro): all of that, and a glossy WebGL glass cluster in the opening that follows the pointer, word-by-word headlines, magnetic buttons and picture wipes.
   A look's layout, type, buttons and parts are free at every level; only levels 3 and 4 are Pro. ---- */
const MOTION_LEVELS = [null,
  { name: 'Calm', say: 'Things fade in once. Nothing moves as you scroll.' },
  { name: 'Smooth', say: 'Gentle reveals as you scroll.' },
  { name: 'Cinematic', pro: true, say: 'The look’s own scroll story, slideshows and bento grids.' },
  { name: 'Immersive', pro: true, say: 'All of that, plus a glossy glass-like cluster floating in the opening that follows the pointer and melts away as you scroll, headlines that rise word by word, buttons that lean toward the cursor, and pictures that wipe into view.' }];
const motionLevel = n => Math.max(1, Math.min(4, Math.round(+n || 2)));
function calmMotion() {
  return `@media (prefers-reduced-motion:no-preference){
@keyframes rk-calm{from{opacity:0}}
.hero-text,.hero-media,.hero-visual{animation:rk-calm .9s ease-out both}
.hero-media,.hero-visual{animation-delay:.2s}
}`;
}
// level 3 and up: what's added to every look (its own story, or for the six hand-made looks a fuller one)
function cinemaCss(s, own) {
  const keep = (ARCH[s.arch] || {}).keep || {};
  const story = own ? '' : `@supports (animation-timeline:view()){
  @keyframes rk-big{from{scale:.86;opacity:.15}}
  @keyframes rk-par{from{translate:0 9vh}to{translate:0 -9vh}}
  @keyframes rk-open{from{clip-path:inset(12% 10% round 18px)}to{clip-path:inset(0 round 0)}}
  .sec h2{transform-origin:0 100%;animation:rk-big linear both;animation-timeline:view();animation-range:entry 0% cover 40%}
  .sec-head.center h2,.cta h2{transform-origin:50% 100%}
  .gallery .img:nth-child(even),.card-img{animation:rk-par linear both;animation-timeline:view()}
  .hero-media{animation:rk-open linear both;animation-timeline:view();animation-range:exit -40% exit 30%}
}`;
  const bento = keep.cards ? '' : `@media (min-width:821px){
.cards:has(>.card:nth-child(3)){display:grid;grid-template-columns:repeat(6,minmax(0,1fr));grid-auto-flow:dense;gap:16px}
.cards:has(>.card:nth-child(3))>.card{grid-column:span 2;margin:0}
.cards:has(>.card:nth-child(3))>.card:nth-child(5n+1){grid-column:span 4;grid-row:span 2}
.cards:has(>.card:nth-child(3))>.card:nth-child(5n+4),.cards:has(>.card:nth-child(3))>.card:nth-child(5n){grid-column:span 3}
.cards:has(>.card:nth-child(3))>.card:nth-child(5n+1) h3{font-size:clamp(26px,2.6vw,38px)}
.cards:has(>.card:nth-child(3))>.card:nth-child(5n+1) .card-img{aspect-ratio:16/9}
}`;
  const car = keep.gallery ? '' : `.gallery.rk-car{display:flex;grid-template-columns:none;overflow-x:auto;scroll-snap-type:x mandatory;scroll-behavior:smooth;gap:16px;padding-bottom:6px;scrollbar-width:none}
.gallery.rk-car::-webkit-scrollbar{display:none}
.gallery.rk-car .img{flex:0 0 min(72%,760px);aspect-ratio:16/10;margin:0;scroll-snap-align:center;rotate:none}
.rk-car-ctl{display:flex;gap:8px;align-items:center;margin-top:16px}
.rk-car-ctl button{width:44px;height:44px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;font:600 16px/1 system-ui;cursor:pointer;opacity:.8}
.rk-car-ctl button:hover{opacity:1}
.rk-car-ctl button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.rk-car-ctl output{margin-left:8px;font-size:13px;opacity:.7}`;
  return `${story ? `@media (prefers-reduced-motion:no-preference){${story}}` : ''}\n${bento}\n${car}`;
}
function motionCss(s, lvl = 2) {
  if (lvl <= 1) return calmMotion();
  const own = s.arch === 'nightfall' ? nightfallMotion : s.arch === 'riviera' ? rivieraMotion : LOOK_MOTION[s.arch];
  return capReveals((lvl >= 3 && own ? own() : smoothMotion(s)) + (lvl >= 3 ? '\n' + cinemaCss(s, !!own) : ''));
}
// A reveal measured in parts of the element runs long on a tall card or a phone: its words stay faint in the lower half of
// the screen. Every scroll reveal ends by the time the element's top is a set distance into view, whatever its height.
const capReveals = css => css
  .replace(/animation-range:entry (\d+)% entry (\d+)%/g, (_, a, b) => `animation-range:entry min(${a}%, ${a * 3}px) entry min(${b}%, ${Math.round(b * 3.4)}px)`)
  .replace(/animation-range:entry (\d+)% cover (\d+)%/g, (_, a, b) => `animation-range:entry min(${a}%, ${a * 3}px) cover min(${b}%, ${Math.round(b * 7.2)}px)`);
// level 3 and up: picture sets become slideshows (the APG carousel: buttons, a pause, no autoplay while you're in it)
// level 4: a raymarched glass-metaball cluster in the opening (the look's own colours), word-masked headline, magnetic buttons, a cursor ring, picture wipes
const MOTION_JS = function (lvl, keepGallery) {
  var still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  document.querySelectorAll('.gallery').forEach(function (g, gi) {
    var slides = g.querySelectorAll(':scope>.img'); if (keepGallery || slides.length < 3) return;
    g.classList.add('rk-car'); g.setAttribute('role', 'group'); g.setAttribute('aria-roledescription', 'carousel'); g.setAttribute('aria-label', 'Pictures'); g.id = g.id || 'rk-car-' + gi;
    slides.forEach(function (s, i) { s.setAttribute('aria-roledescription', 'slide'); s.setAttribute('aria-label', (i + 1) + ' of ' + slides.length); });
    var ctl = document.createElement('div'); ctl.className = 'rk-car-ctl';
    ctl.innerHTML = '<button type="button" data-d="-1" aria-label="Previous picture" aria-controls="' + g.id + '">←</button><button type="button" data-p aria-label="Pause slideshow" aria-controls="' + g.id + '">❚❚</button><button type="button" data-d="1" aria-label="Next picture" aria-controls="' + g.id + '">→</button><output aria-live="polite"></output>';
    g.after(ctl);
    var at = 0, out = ctl.querySelector('output'), pb = ctl.querySelector('[data-p]'), paused = still, inside = false, t;
    function go(i) { at = (i + slides.length) % slides.length; g.scrollTo({ left: slides[at].offsetLeft - (g.clientWidth - slides[at].clientWidth) / 2, behavior: still ? 'auto' : 'smooth' }); out.textContent = (at + 1) + ' / ' + slides.length; }
    function tick() { clearTimeout(t); if (!paused && !inside) t = setTimeout(function () { go(at + 1); tick(); }, 4500); }
    function setPaused(p) { paused = p; pb.textContent = p ? '▶' : '❚❚'; pb.setAttribute('aria-label', p ? 'Play slideshow' : 'Pause slideshow'); tick(); }
    ctl.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { go(at + +b.dataset.d); }; });
    pb.onclick = function () { setPaused(!paused); };
    [g, ctl].forEach(function (el) { el.addEventListener('mouseenter', function () { inside = true; tick(); }); el.addEventListener('mouseleave', function () { inside = false; tick(); }); el.addEventListener('focusin', function () { inside = true; tick(); }); el.addEventListener('focusout', function () { inside = false; tick(); }); });
    setPaused(paused); out.textContent = '1 / ' + slides.length;
  });
  if (lvl < 4) return;
  var fine = matchMedia('(pointer:fine)').matches, hov = matchMedia('(hover:hover)').matches;
  var hero = document.querySelector('.hero');
  // headline: words rise out of a mask, one after another. The h1 keeps its name; the pieces are hidden from readers.
  var h1 = hero && hero.querySelector('h1');
  if (h1 && !still && !h1.querySelector('.rk-w')) {
    var cs1 = getComputedStyle(h1), an = cs1.animationName, ok = /^(none|rk-up|rk-clip)$/.test(an);
    try { if (getComputedStyle(h1, '::first-line').color !== cs1.color) ok = false; } catch (e) {}
    if (ok) {
      var n = 0, label = h1.textContent.replace(/\s+/g, ' ').trim();
      (function walk(el) {
        Array.prototype.slice.call(el.childNodes).forEach(function (nd) {
          if (nd.nodeType === 3) {
            var f = document.createDocumentFragment();
            nd.nodeValue.split(/(\s+)/).forEach(function (w) {
              if (!w) return;
              if (/^\s+$/.test(w)) { f.appendChild(document.createTextNode(' ')); return; }
              var o = document.createElement('span'), i = document.createElement('span');
              o.className = 'rk-w'; o.setAttribute('aria-hidden', 'true'); i.style.animationDelay = (.08 + n++ * .07) + 's'; i.textContent = w; o.appendChild(i); f.appendChild(o);
            });
            el.replaceChild(f, nd);
          } else if (nd.nodeType === 1 && nd.tagName !== 'BR') walk(nd);
        });
      })(h1);
      // a long headline still lands within about a second: the steps between words shrink
      if (n > 14) h1.querySelectorAll('.rk-w>span').forEach(function (sp, k) { sp.style.animationDelay = (.08 + k * (1 / n)).toFixed(3) + 's'; });
      h1.setAttribute('aria-label', label); h1.classList.add('rk-split');
    }
  }
  // image reveals: a wipe and a settle as each picture comes into view (scroll timeline, where the browser has one)
  if (!still && window.ViewTimeline && window.CSS && CSS.supports('animation-timeline:view()')) {
    document.querySelectorAll('.card-img,.gallery .img,.hero-media').forEach(function (el) {
      try {
        var busy = el.getAnimations().some(function (a) { return a.effect && a.effect.getKeyframes().some(function (k) { return 'clipPath' in k; }); });
        if (busy) return;
        el.animate([{ clipPath: 'inset(0 0 100% 0)', scale: '1.1' }, { clipPath: 'inset(0 0 0% 0)', scale: '1' }], { fill: 'both', easing: 'linear', timeline: new ViewTimeline({ subject: el }), rangeStart: 'entry 0%', rangeEnd: 'entry 60%' });
      } catch (e) {}
    });
  }
  // pointer: primary buttons lean toward it; a soft ring trails it (fine pointers only; the real cursor stays)
  if (fine && hov && !still) {
    var btns = Array.prototype.slice.call(document.querySelectorAll('.hero .btn,.cta .btn')).map(function (b) { return { el: b, x: 0, y: 0, tx: 0, ty: 0 }; });
    var ring = document.createElement('div'); ring.className = 'rk-ring'; ring.setAttribute('aria-hidden', 'true'); document.body.appendChild(ring);
    var px = -99, py = -99, rx = -99, ry = -99, rs = 1, trs = 1, busyL = false, seen = false;
    function loop() {
      var moving = false;
      rx += (px - rx) * .18; ry += (py - ry) * .18; rs += (trs - rs) * .15;
      ring.style.transform = 'translate3d(' + (rx - 17) + 'px,' + (ry - 17) + 'px,0) scale(' + rs.toFixed(3) + ')';
      if (Math.abs(px - rx) + Math.abs(py - ry) > .3 || Math.abs(trs - rs) > .003) moving = true;
      btns.forEach(function (o) {
        o.x += (o.tx - o.x) * .16; o.y += (o.ty - o.y) * .16;
        if (Math.abs(o.tx - o.x) + Math.abs(o.ty - o.y) > .02) moving = true;
        o.el.style.translate = o.x.toFixed(2) + 'px ' + o.y.toFixed(2) + 'px';
      });
      if (moving) requestAnimationFrame(loop); else busyL = false;
    }
    function wake() { if (!busyL) { busyL = true; requestAnimationFrame(loop); } }
    addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      px = e.clientX; py = e.clientY; if (!seen) { seen = true; rx = px; ry = py; ring.classList.add('on'); }
      trs = e.target.closest && e.target.closest('a,button,summary,input,textarea,select,[role=button]') ? 1.7 : 1;
      btns.forEach(function (o) {
        var b = o.el.getBoundingClientRect(), dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2), d = Math.sqrt(dx * dx + dy * dy), reach = Math.max(b.width, b.height) * .9 + 40;
        if (d < reach) { o.tx = Math.max(-9, Math.min(9, dx * .22)); o.ty = Math.max(-7, Math.min(7, dy * .28)); } else { o.tx = o.ty = 0; }
      });
      wake();
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', function () { ring.classList.remove('on'); btns.forEach(function (o) { o.tx = o.ty = 0; }); wake(); });
  }
  if (!hero || document.documentElement.dataset.fx) return;   // a live effect (webfx.js) is in the opening instead
  // the centrepiece: a raymarched cluster of glass-like metaballs, in the page's own colours
  var cv = document.createElement('canvas'); cv.className = 'rk-fx'; cv.setAttribute('aria-hidden', 'true');
  var gl = cv.getContext('webgl', { premultipliedAlpha: false, antialias: false, alpha: true }); if (!gl) return;
  hero.prepend(cv);
  var css = getComputedStyle(document.documentElement), probe = document.createElement('canvas').getContext('2d');
  function rgb(v, d) { probe.fillStyle = d; probe.fillStyle = (v || '').trim() || d; var h = probe.fillStyle, m; if (h[0] === '#') return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16) / 255; }); m = h.match(/[\d.]+/g); return m ? m.slice(0, 3).map(function (x) { return x / 255; }) : [0, 0, 0]; }
  var mk = rgb(css.getPropertyValue('--mark') || css.getPropertyValue('--accent'), '#f60'), tx = rgb(css.getPropertyValue('--text'), '#eee');
  // what the glass sits on: the hero's own surface (a card, a gradient, a dark band), else the page. Its first colour is enough.
  function under(x, y) {
    var els = document.elementsFromPoint(Math.max(0, Math.min(innerWidth - 1, x)), Math.max(0, Math.min(innerHeight - 1, y)));
    for (var i = 0; i < els.length; i++) {
      var e = els[i]; if (e === cv || e.closest('.hero-text,.btn,.rk-ring')) continue;
      var st = getComputedStyle(e), c = st.backgroundColor, gi = st.backgroundImage;
      if (gi && /gradient/.test(gi)) { var m1 = gi.match(/(rgba?\([^)]+\)|#[0-9a-f]{3,8})/i); if (m1) return m1[1]; }
      if (c && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c)) return c;
    }
    return css.getPropertyValue('--bg');
  }
  var bg = rgb(css.getPropertyValue('--bg'), '#111'), dark = true;
  function tone(x, y) { bg = rgb(under(x, y), '#111'); dark = .2126 * bg[0] + .7152 * bg[1] + .0722 * bg[2] < .45; gl.uniform3fv(U('a'), bg); gl.uniform1f(U('dk'), dark ? 1 : 0); }
  var vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
    'uniform vec2 r,m,o;uniform float t,s,dk,z,rf,ga;uniform vec3 a,b,c;' +
    'mat2 R(float q){float k=cos(q),l=sin(q);return mat2(k,-l,l,k);}' +
    'float sm(float x,float y,float k){float h=clamp(.5+.5*(y-x)/k,0.,1.);return mix(y,x,h)-k*h*(1.-h);}' +
    'float mp(vec3 p){' +
    'float e=1.-s*.85;p.y+=s*1.3;p.xz*=R(t*.12+s*2.4+m.x*.5);p.yz*=R(m.y*.35-s*.8);' +
    'float d=length(p)-.78*e;' +
    'for(int i=0;i<5;i++){float f=float(i);' +
    'vec3 q=vec3(sin(t*.31+f*1.9)*.85,cos(t*.27+f*2.4)*.7,sin(t*.23+f*3.3+1.)*.7);' +
    'if(i==1)q+=vec3(m.x,m.y,0.)*.7;' +
    'float rr=(.55-f*.04)*e;d=sm(d,length(p-q)-rr,.55);}' +
    'return d;}' +
    'vec3 nr(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*mp(p+e.xyy)+e.yyx*mp(p+e.yyx)+e.yxy*mp(p+e.yxy)+e.xxx*mp(p+e.xxx));}' +
    'vec3 ce;vec3 grad(vec3 v,float w){float g=v.y*.55+v.x*.35+w;vec3 k=mix(a,b,smoothstep(-.9,.45,g));k=mix(k,ce,smoothstep(.3,1.2,g)*.55);return k;}' +
    'void main(){vec2 u=(gl_FragCoord.xy-o)/rf;vec3 ro=vec3(0.,0.,5.),rd=normalize(vec3(u*z,-2.2));' +
    'float tt=0.,md=9.,hit=0.;vec3 p=ro,pn=ro;' +
    'float bq=dot(ro,rd),bc=dot(ro,ro)-6.2,hh=bq*bq-bc;' +
    'if(hh>0.){hh=sqrt(hh);tt=max(-bq-hh,0.);float te=-bq+hh;' +
    'for(int i=0;i<44;i++){p=ro+rd*tt;float d=mp(p);if(d<md){md=d;pn=p;}if(d<.002){hit=1.;break;}tt+=d*.92;if(tt>te)break;}}' +
    'float pf=5.*z/(2.2*rf)*1.3;' +
    'ce=dk>.5?c:mix(b,vec3(1.),.7);vec3 col=vec3(0.);float al=0.;vec3 hl=dk>.5?mix(c,vec3(1.),.35):vec3(1.);' +
    'float cov=hit>.5?1.:1.-smoothstep(0.,pf,md);' +
    'if(cov>0.){if(hit<.5)p=pn;vec3 n=nr(p);vec3 v=-rd;float nv=clamp(dot(n,v),0.,1.);float fr=pow(1.-nv,2.6);' +
    'vec3 L=normalize(vec3(-.5,.8,.6));' +
    'float th=clamp(mp(p-n*.5)/-.5,0.,1.);' +
    'vec3 r1=refract(rd,n,.84),r2=refract(rd,n,.76),r3=refract(rd,n,.68);' +
    'vec3 body=vec3(grad(r1*1.7,0.).r,grad(r2*1.7,.06).g,grad(r3*1.7,.12).b);' +
    'body=mix(body,dk>.5?mix(b,a,.5)*.6:b*.7,th*.5);' +
    'float df=dot(n,L)*.5+.5;body*=.62+.6*df;' +
    'vec3 rv=reflect(rd,n);' +
    'float bx=smoothstep(.22,.0,abs(rv.y-.5))*(.6+.4*rv.x)+smoothstep(.12,.0,abs(rv.x+.55))*.55+smoothstep(.5,1.,rv.y)*.3;' +
    'float sp=pow(max(dot(rv,L),0.),90.);' +
    'vec3 env=mix(b,hl,.5)*(.25+.75*smoothstep(-.5,.9,n.y));' +
    'col=body+fr*env*(dk>.5?.9:.7)+hl*(bx*.55*(.35+fr)+sp*1.1);' +
    'col+=pow(max(dot(n,-L),0.),2.)*mix(b,ce,.25)*(fr*.7+.1);' +
    'al=cov*(1.-smoothstep(.55,.98,s));}' +
    'else{col=b;al=exp(-md*5.5)*.42*(1.-smoothstep(.5,1.,s))*(dk>.5?.55:.4);}' +
    'col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/160.;' +
    'gl_FragColor=vec4(col,al*ga);}';
  function sh(type, src) { var x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; }
  var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { cv.remove(); return; }
  gl.useProgram(pr);
  var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var lp = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
  var U = function (k) { return gl.getUniformLocation(pr, k); };
  gl.uniform3fv(U('b'), mk); gl.uniform3fv(U('c'), tx);
  var mx = 0, my = 0, vx = 0, vy = 0, tmx = 0, tmy = 0, sc = 0, on = true, raf = 0, t0 = performance.now(), ga = 1;
  function size() {
    var d = Math.min(devicePixelRatio || 1, 1.5), w = hero.clientWidth, h = hero.clientHeight, wide = w / innerHeight > 1.1;
    var k = Math.min(1, Math.sqrt(1.1e6 / (w * h * d * d))) * d; cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k)); gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U('r'), cv.width, cv.height);
    // where the words are: the cluster goes in the free space beside them, never on top of them and never cut by the edge
    var hb = hero.getBoundingClientRect(), L = w, Rt = 0, T = h, Bt = 0;
    hero.querySelectorAll('h1,h1~p,.hero-text>p,.btn,.hero-stats').forEach(function (el) {
      var q; if (/^(H1|P)$/.test(el.tagName)) { var rg = document.createRange(); rg.selectNodeContents(el); q = rg.getBoundingClientRect(); } else q = el.getBoundingClientRect();
      if (!q.width) return; L = Math.min(L, q.left - hb.left); Rt = Math.max(Rt, q.right - hb.left); T = Math.min(T, q.top - hb.top); Bt = Math.max(Bt, q.bottom - hb.top);
    });
    if (Rt <= L) { L = w * .1; Rt = w * .5; T = h * .3; Bt = h * .6; }
    var rh = Math.min(h, innerHeight), rf = rh * k, ext = function (zz) { return .9 * rh / zz; }, cx, cy, z, pad = 24; ga = 1;
    var mid = Math.min((T + Bt) / 2, innerHeight * .55), free = w - Rt, M = null, Q;
    // the headline alone, and the lines under it (words, buttons, figures)
    var h1b = 0, rL = w, rR = 0, rT = h, rB = 0;
    hero.querySelectorAll('h1').forEach(function (el) { var rg = document.createRange(); rg.selectNodeContents(el); var q = rg.getBoundingClientRect(); if (q.width) h1b = Math.max(h1b, q.bottom - hb.top); });
    hero.querySelectorAll('h1~p,.hero-text>p,.btn,.hero-stats').forEach(function (el) { var q; if (el.tagName === 'P') { var rg = document.createRange(); rg.selectNodeContents(el); q = rg.getBoundingClientRect(); } else q = el.getBoundingClientRect(); if (!q.width) return; rL = Math.min(rL, q.left - hb.left); rR = Math.max(rR, q.right - hb.left); rT = Math.min(rT, q.top - hb.top); rB = Math.max(rB, q.bottom - hb.top); });
    function besideRest() {
      if (!h1b || rR <= rL) return null;
      // it may rest on the top edge of a picture below, in front of it
      var room = rh - h1b - pad, side = Math.max(w - rR, rL), right = w - rR >= rL;
      var d = Math.min(room, side - pad * 2), zz = 2 * .9 * rh / Math.max(1, d);
      if (zz > 6.2) return null;   // too little room for a glass worth seeing
      zz = Math.max(3.2, zz);
      var e = .9 * rh / zz, x = right ? rR + (w - rR) * .55 : rL * .45;
      return { z: zz, cx: x, cy: Math.max(h1b + e + 8, Math.min((rT + rB) / 2, rh - e - pad)) };
    }
    // the opening's picture (not a full-bleed one behind everything): the glass rests on its edge, in front of it
    hero.querySelectorAll('.hero-media,.hero-visual').forEach(function (el) { var q = el.getBoundingClientRect(); if (!M && q.width > 40 && q.height > 40 && !el.closest('.hero-bg')) M = { l: q.left - hb.left, r: q.right - hb.left, t: q.top - hb.top, b: q.bottom - hb.top }; });
    if (M && M.r - M.l > w * .9 && M.t < T) M = null;   // a picture under the words is a background
    if (wide && M && M.l >= Rt - 8) {   // picture on the right: on its left edge, between it and the words
      z = 3.5; cx = M.l + (M.r - M.l) * .08; cy = Math.max(ext(z) + pad, Math.min(Math.max(M.t, 0) + Math.min(M.b, rh) * .5, rh - ext(z) - pad));
    } else if (wide && M && M.r <= L + 8) {   // picture on the left: on its right edge
      z = 3.5; cx = M.r - (M.r - M.l) * .08; cy = Math.max(ext(z) + pad, Math.min(Math.max(M.t, 0) + Math.min(M.b, rh) * .5, rh - ext(z) - pad));
    } else if (!wide && M && M.t >= Bt - 8 && M.t < innerHeight - ext(5.6) * .5) {   // phones: perched on the top edge of the picture under the words, clear of the buttons
      z = 5.6; cx = w * .66; cy = Math.max(Bt + ext(z) + 8, Math.min(M.t + ext(z) * .3, innerHeight - ext(z) * .6));
    } else if (!wide && T > 2 * ext(5.2) + pad * 2) {   // phones, words low on a picture: the space above them
      z = 5.2; cx = w * .62; cy = T / 2;
    } else if (wide && free >= 2 * ext(4.4) + pad * 2) {   // room on the right: as big as the room allows
      z = Math.max(2.7, 2 * .9 * rh / (free - pad * 2)); cx = Rt + free / 2; cy = Math.max(ext(z) + pad, Math.min(mid, rh - ext(z) - pad));
    } else if (wide && L >= 2 * ext(4.4) + pad * 2) {   // words on the right: the left side
      z = Math.max(2.7, 2 * .9 * rh / (L - pad * 2)); cx = L / 2; cy = Math.max(ext(z) + pad, Math.min(mid, rh - ext(z) - pad));
    } else if (!wide) {   // phones: under the buttons, in the opening
      z = 4.6; cx = w * .5; cy = Bt + 16 + ext(z);
      if (cy + ext(z) * .5 > Math.min(h, innerHeight)) ga = 0;   // the words fill the screen: no room for glass that wouldn't sit on them
    } else if (wide && (Q = besideRest()) ) {   // a wide headline over narrower lines: the glass sits beside those lines, under the headline
      z = Q.z; cx = Q.cx; cy = Q.cy;
    } else {   // words across the middle: the glass floats behind them, softer, so they stay easy to read
      z = 3.6; cx = (L + Rt) / 2; cy = Math.max(ext(z) * .8, Math.min(T + ext(z) * .55, rh - ext(z) * .8)); ga = dark ? .55 : .42;
      // a wall of words fills the opening: no glass at all is better than a smudge across it
      if ((Rt - L) * (Math.min(Bt, rh) - T) > .4 * w * rh) ga = 0;
    }
    cx = Math.max(ext(z) + pad, Math.min(w - ext(z) - pad, cx));
    gl.uniform2f(U('o'), cx * k, cv.height - cy * k); gl.uniform1f(U('rf'), rf); gl.uniform1f(U('z'), z); gl.uniform1f(U('ga'), ga);
    tone(hb.left + cx, hb.top + cy);
  }
  function draw(now) {
    if (!still) {
      var hb = hero.getBoundingClientRect(), tg = Math.max(0, Math.min(1, -hb.top / Math.max(1, Math.min(hb.height, innerHeight) * .9)));
      sc += (tg - sc) * .1;
      vx += (tmx - mx) * .012; vy += (tmy - my) * .012; vx *= .86; vy *= .86; mx += vx; my += vy;
    }
    cv.hidden = !ga; if (!ga) return;   // no room for it: nothing drawn, nothing running
    gl.uniform2f(U('m'), mx, my); gl.uniform1f(U('s'), sc); gl.uniform1f(U('t'), still ? 14 : (now - t0) / 1000); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (on && !still) raf = requestAnimationFrame(draw);
  }
  size(); addEventListener('resize', function () { size(); cancelAnimationFrame(raf); if (still) draw(0); else if (on) raf = requestAnimationFrame(draw); });
  if (!still) hero.addEventListener('pointermove', function (e) { var b = hero.getBoundingClientRect(); tmx = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width * 2 - 1) * 1.1)); tmy = Math.max(-1, Math.min(1, -((e.clientY - b.top) / b.height * 2 - 1) * 1.1)); }, { passive: true });
  new IntersectionObserver(function (es) { on = es[0].isIntersecting; cancelAnimationFrame(raf); if (on || still) raf = requestAnimationFrame(draw); }).observe(hero);
  draw(t0);
};
const FX_CSS = `.hero{isolation:isolate}.rk-fx{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none}
.hero>.wrap{position:relative}.hero .hero-text{position:relative;z-index:2}
.rk-w{display:inline-block;overflow:hidden;vertical-align:top;padding:.12em .04em .16em;margin:-.12em -.04em -.16em}
.rk-w>span{display:inline-block}
.rk-ring{position:fixed;left:0;top:0;width:34px;height:34px;border-radius:50%;border:1.5px solid #fff;mix-blend-mode:difference;pointer-events:none;z-index:2147483000;opacity:0;transition:opacity .3s}
.rk-ring.on{opacity:.8}
@media (prefers-reduced-motion:no-preference){
@keyframes rk-wup{from{transform:translateY(112%) rotate(4deg)}to{transform:none}}
.hero h1.rk-split{animation:none}
.rk-w>span{animation:rk-wup 1.05s cubic-bezier(.16,.84,.24,1) both;transform-origin:0 100%}
}
@media (prefers-reduced-motion:reduce){.rk-ring{display:none}}`;

// level 2 for every look: gentle reveals as you scroll
function smoothMotion(s) {
  const rise = s.arch === 'swiss' || s.arch === 'block' ? 'rk-clip' : 'rk-up';
  return `@media (prefers-reduced-motion:no-preference){
@keyframes rk-up{from{opacity:0;translate:0 28px}}
@keyframes rk-fade{from{opacity:0}}
@keyframes rk-clip{from{opacity:0;clip-path:inset(0 0 100% 0);translate:0 18px}to{clip-path:inset(0 0 -20% 0)}}
@keyframes rk-settle{from{scale:1.14}}
@keyframes rk-drift{from{translate:0 -5%}to{translate:0 5%}}
.hero-text>*{animation:rk-up 1.1s var(--ease) both}
.hero-text>h1{animation-name:${rise}}
${[2, 3, 4, 5, 6].map((n, i) => `.hero-text>:nth-child(${n}){animation-delay:${(i + 1) * .09}s}`).join('')}
.hero-media,.hero-visual{animation:rk-fade 1.4s var(--ease) .25s both}
.hero-media .img,.hero-visual .img{animation:rk-settle 2.6s var(--ease) both}
@supports (animation-timeline:view()){
  .sec-head,.prose,.card,.list li,.faq details,.quote,.cta,.gallery .img,.sec>.wrap>.btns{animation:rk-up linear both;animation-timeline:view();animation-range:entry 0% entry 48%}
  .cards .card:nth-child(3n+2){animation-range:entry 6% entry 54%}
  .cards .card:nth-child(3n){animation-range:entry 12% entry 60%}
  .hero-media .img{scale:1.12;animation:rk-settle 2.6s var(--ease) both,rk-drift linear both;animation-timeline:auto,view()}
}
}`;
}

