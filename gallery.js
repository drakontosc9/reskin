/* Reskin — "Add a section": one place to pick what goes on your page next.
   Starter sections (features, steps, pricing, questions…) are drawn by your page's own style, like the sections it
   came with, so they match from the start: their words are placeholders you double-click to change. Your components
   are there too, and the libraries and links are one click away (the Add panel).
   A starter is a new section in the page's model: your home page keeps them in p.homeSecs (after the sections it was
   read with, so those keep their numbers), another page in its own model. Needs studio.js, pages.js. */

// a section, as the page reader makes them (engine.js)
const galSec = o => {
  const s = { title: '', intro: [], cards: [], lists: [], imgs: [], quotes: [], buttons: [], forms: [], faqs: [], live: [], ...o };
  s.kind = s.cards.length ? 'cards' : s.quotes.length && s.intro.length <= 1 ? 'quote' : (s.buttons.length || s.forms.length) && s.intro.length <= 2 && !s.faqs.length ? 'cta' : 'text';
  return s;
};
const galCard = (title, text, buttons) => ({ title, text: [].concat(text || []), img: null, buttons: buttons || [], href: '', icon: '' });
const galAsk = (title, answer) => ({ t: 'faq', title, text: [answer], links: [] });

// [key, name, what it's for, sketch, its words (where to send people)]
const STARTERS = [
  ['features', 'Features', 'Three things you offer, side by side', 'cards', () => galSec({ title: 'What you get', intro: ['One sentence on why these matter.'],
    cards: [galCard('First benefit', 'What it does for the person reading.'), galCard('Second benefit', 'Something they can’t easily get elsewhere.'), galCard('Third benefit', 'Why they can trust it.')] })],
  ['steps', 'How it works', 'The path from first visit to done, in steps', 'steps', () => galSec({ title: 'How it works',
    cards: [galCard('1. Get in touch', 'What happens first.'), galCard('2. We get to work', 'What you do, and how long it takes.'), galCard('3. It’s done', 'What they end up with.')] })],
  ['pricing', 'Pricing', 'Plans and prices, with a button on each', 'pricing', reach => galSec({ title: 'Plans and prices', intro: ['Every plan includes the basics. Pick the one that fits.'],
    cards: ['Starter', 'Standard', 'Pro'].map((t, i) => galCard(t, [['Price / month', 'Price / month', 'Price / month'][i], ['Who it’s for', 'What it adds', 'What it adds on top'][i]], [{ t: 'btn', text: `Choose ${t}`, href: reach.href }])) })],
  ['testimonial', 'Testimonial', 'What a customer said about you', 'quote', () => galSec({ title: '', quotes: [{ t: 'quote', text: 'What a happy customer said about working with you, in their own words.', cite: 'Their name, their role' }] })],
  ['faq', 'Questions', 'Questions people ask, with answers that open', 'faq', () => galSec({ title: 'Questions and answers',
    faqs: [galAsk('First question people ask', 'Your answer.'), galAsk('Second question', 'Your answer.'), galAsk('Third question', 'Your answer.')] })],
  ['cta', 'Call to action', 'One clear next step, with a button', 'cta', reach => galSec({ title: 'Ready when you are', intro: ['Say what happens when they click.'], buttons: [{ t: 'btn', text: reach.text, href: reach.href }] })],
  ['contact', 'Contact form', 'A short form people can send you', 'form', () => galSec({ title: 'Get in touch', intro: ['How quickly you reply.'], forms: [{ t: 'form', fields: ['Your name', 'Email', 'Your message'], submit: 'Send' }] })],
  ['text', 'Text', 'A heading and a few paragraphs', 'text', () => galSec({ title: 'A heading', intro: ['A first paragraph: the one thing you want people to know here.', 'A second paragraph with the details.'] })],
];
const starterByKey = k => STARTERS.find(s => s[0] === k);
// where a starter's buttons go: your email, else your main button, else nowhere yet
function galReach(m) {
  const c = typeof siteContacts === 'function' ? siteContacts(m) : {}, cta = m && (m.navCta || (m.hero && m.hero.buttons[0])) || null;
  return c.mail ? { text: 'Email us', href: c.mail.href } : cta && cta.href ? { text: cta.text, href: cta.href } : { text: 'Get in touch', href: '#' };
}
function starterSection(key, m) { const s = starterByKey(key); return s ? s[4](galReach(m)) : null; }

// put a starter on the page you're on, right after a section (at.scope) → the new block's id
function addStarter(key, at) {
  const p = B.project, st = starterByKey(key); if (!p || !st) return null;
  const m = pageModel(p), s = starterSection(key, m), id = curPageId(p), rec = pageRec(id, p);
  let n;
  if (id !== HOME && rec && rec.model) { rec.model.sections.push(s); n = rec.model.sections.length - 1; }
  else { (p.homeSecs = p.homeSecs || []).push(s); n = m.sections.length; }   // m.sections already counts the earlier ones
  const b = { id: 'b-n' + Date.now().toString(36), kind: 'site', ref: 'section:' + n, label: st[1], rules: DEFAULT_RULES() };
  const after = at && p.blocks.findIndex(x => x.id === at.scope), i = after >= 0 ? (at.pos === 'before' ? after : after + 1) : p.blocks.length;
  p.blocks.splice(i, 0, b);
  return b.id;
}

/* ---- the dialog ---- */
const GAL = { tab: 'all', q: '' };
function openGallery(at) {
  const p = B.project; if (!p) return;
  if ($('galDlg')) $('galDlg').close();
  GAL.q = '';   // a fresh search each time; which group you were looking at stays
  const shown = shownBlocks(), anchor = at && blockById(at.scope) && !blockById(at.scope).hidden ? at.scope : (shown[shown.length - 1] || {}).id;
  const d = document.createElement('dialog'), q = s => d.querySelector(s); d.id = 'galDlg'; d.className = 'signin add-gal'; d.setAttribute('aria-labelledby', 'galTitle');
  d.innerHTML = `<header class="gal-h"><div><h2 id="galTitle">Add a section</h2>
      <label class="gal-at">Goes after <select id="galAt">${shown.map(b => `<option value="${esc(b.id)}"${b.id === anchor ? ' selected' : ''}>${esc(b.label)}</option>`).join('')}</select></label></div>
      <button type="button" class="ws-mini" id="galX" title="Close (Esc)" aria-label="Close">${ic('x')}</button></header>
    <div class="gal-bar"><label class="gal-q">${ic('search')}<input id="galQ" type="search" placeholder="Search: pricing, questions, testimonial…" aria-label="Search sections and components" autocomplete="off" value="${esc(GAL.q)}"></label>
      <div class="seg gal-tabs" role="group" aria-label="Show">${[['all', 'All'], ['starters', 'In your style'], ['mine', 'Your components']].map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${GAL.tab === k}">${l}</button>`).join('')}</div></div>
    <div class="gal-body" id="galBody"></div>
    <footer class="gal-f"><span class="st-muted">Something else? Paste a link or code, or open a library.</span><button type="button" class="ghost" id="galMore">${ic('plus')} Libraries and links</button></footer>`;
  const where = () => ({ scope: q('#galAt').value, pos: 'after' });
  const draw = () => {
    const words = GAL.q.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = (...t) => { const all = t.join(' ').toLowerCase(); return words.every(w => all.includes(w)); };
    const starters = GAL.tab === 'mine' ? [] : STARTERS.filter(s => hit(s[0], s[1], s[2]));
    const mine = GAL.tab === 'starters' ? [] : comps.list.filter(c => !c.icon && hit(c.name, c.source || '', c.collection || '')).slice(0, 36);
    const body = q('#galBody');
    body.innerHTML = (starters.length ? `<h3 class="gal-sub">In your style <small>drawn by your page’s own fonts and colours</small></h3><div class="gal-grid">${starters.map(s => `<button type="button" class="gal-card" data-st="${s[0]}"><span class="gal-th">${secSketch(s[3])}</span><b>${esc(s[1])}</b><small>${esc(s[2])}</small></button>`).join('')}</div>` : '')
      + (mine.length ? `<h3 class="gal-sub">Your components <small>${comps.list.filter(c => !c.icon).length} in your Library</small></h3><div class="gal-grid">${mine.map(c => `<button type="button" class="gal-card" data-c="${esc(c.id)}"><span class="gal-th" data-th="${esc(c.id)}"></span><b>${esc(c.name)}</b><small>${esc(c.source || 'yours')}</small></button>`).join('')}</div>` : '')
      || `<p class="gal-none">Nothing matches “${esc(GAL.q.trim())}”. Try another word, or paste a link with <b>Libraries and links</b>.</p>`;
    body.querySelectorAll('[data-th]').forEach(th => {
      const c = compById(th.dataset.th); if (!c) return;
      const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('tabindex', '-1'); f.setAttribute('loading', 'lazy'); f.setAttribute('aria-hidden', 'true'); f.srcdoc = compThumbDoc(c); th.appendChild(f);
      const fit = () => { if (th.clientWidth) f.style.transform = `scale(${th.clientWidth / 600})`; }; fit(); new ResizeObserver(fit).observe(th);
    });
    body.querySelectorAll('[data-st]').forEach(b => b.onclick = () => {
      const st = starterByKey(b.dataset.st), snap = snapshotPage(), keep = JSON.stringify(p.homeSecs || []);
      d.close();
      const id = addStarter(st[0], where()); if (!id) return;
      S.sec = id; S.secScroll = true; saveProject(); renderEditorWs();
      toastUndo(`Added “${st[1]}” in your page’s style. Double-click its words to write your own.`, () => { p.homeSecs = JSON.parse(keep); restorePage(snap); });
    });
    body.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { const at = where(); d.close(); placeComp(b.dataset.c, { kind: 'gap', ...at }); });
  };
  d.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { GAL.tab = b.dataset.tab; d.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  q('#galQ').oninput = e => { GAL.q = e.target.value; draw(); };
  q('#galX').onclick = () => d.close();
  q('#galMore').onclick = () => { const at = where(); d.close(); S.swapFor = null; S.addAt = at; if (S.look !== 'edit') S.look = 'edit'; renderEditorWs(); wsPanel(true); if ($('stAddIn')) $('stAddIn').focus(); };
  d.addEventListener('click', e => { if (e.target === d) d.close(); });   // a click outside the box
  d.addEventListener('close', () => d.remove(), { once: true });
  document.body.appendChild(d); d.showModal(); draw(); q('#galQ').focus();
}
