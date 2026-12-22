/* Reskin — its own landing page (land.css has how it looks).
   - It's built as you scroll. Scrolling only starts a step; each step then plays to its end, so a fast scroll can't
     leave one half done. Only one part is carried in at a time; others you reach are simply there.
   - Once it's all there it stays, and each time you turn back up, one part in view gets a new look (LOOKS).
   - The headline keeps changing on its own, with a Pause button. It waits while a step plays: there's one cursor.
   - The tool is at #start, so the browser's Back button works. Needs app.js and shell.js (setView). */

/* ---- which one shows: the landing page, or the tool */
const atTool = () => location.hash === '#start';
function showStart() {
  const was = document.documentElement.classList.contains('at-tool');
  document.documentElement.classList.toggle('at-tool', atTool());
  // the tool's pages only run while the tool is in front (studio.js)
  if (!atTool() && typeof parkStudio === 'function') parkStudio();
  else if (atTool() && state.view === 'studio' && state.model && !$('wsSide') && typeof renderStudio === 'function') renderStudio();
  if (was !== atTool() && state.view === 'all') { scrollTo(0, 0); if (atTool()) $('src').focus({ preventScroll: true }); }
}
addEventListener('popstate', showStart);   // links to #start too
{
  // Every tab (Explore, Studio, Library, from the header, a menu of your own or anywhere else) is the tool; the logo is
  // the landing page. Studio stays empty while the landing page is in front, so a tab has to bring the tool forward.
  const base = setView;
  setView = async function (v) {
    if (!atTool()) { history.pushState(null, '', '#start'); showStart(); }
    return base.apply(this, arguments);
  };
  $('home').onclick = e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (atTool()) history.pushState(null, '', location.pathname + location.search);
    showStart();
    if (state.view !== 'all') base('all'); else scrollTo({ top: 0 });
  };
}

// the walkthrough: the sample site, straight into Studio, so the first thing anyone sees is Reskin working
$('landSample').onclick = () => { history.pushState(null, '', '#start'); showStart(); $('src').value = SAMPLE; state.srcName = ''; state.srcAssets = new Map(); state.srcKey = null; $('srcInfo').hidden = true; generate(); };

/* ---- the moving parts */
// is a step wanted? at: how far down the page it starts, in screens (for the first screen), else null: when it comes into view
function stepWanted(on, at, y, top, vh, atEnd) {
  if (atEnd) return true;
  if (at != null) return y > (on ? at - .03 : at) * vh;
  return top < (on ? .9 : .72) * vh;   // not the same place both ways, so it can't flicker
}
// what each part can change into (land.css has them), and what the cursor carries when it's dropped on a part
const LOOKS = {
  lead: { serif: 'Serif text', marker: 'Highlighter', rule: 'Accent line', bold: 'Bold text' },
  facts: { cards: 'Cards', line: 'Timeline', big: 'Big numbers', rows: 'Rows' },
  skip: { solid: 'Solid button', hard: 'Hard shadow', arrow: 'Arrow link', ring: 'Rainbow ring' },
  is: { panel: '', ticks: '', dark: '', numbers: '' },
  isnt: { panel: '', crosses: '', dark: '', dashed: '' },
  faq: { cards: '', pills: '', serif: '', dark: '' },
  cta: { ink: '', outline: '', hard: '', ring: '', round: '' },
};
// The next look for one of these parts: one that hasn't been seen, and not the part that changed last, if it can be.
// When they've all been seen, the one seen longest ago. seen: oldest first · worn: { part: its look now } → [part, look]
function nextLook(parts, seen, worn, last, random = Math.random) {
  const all = parts.flatMap(p => Object.keys(LOOKS[p]).filter(l => worn[p] !== l).map(l => [p, l])), when = ([p, l]) => seen.indexOf(p + ':' + l);
  const pick = list => list[Math.floor(random() * list.length)], fresh = all.filter(x => when(x) < 0), other = list => list.filter(x => x[0] !== last);
  if (fresh.length) return pick(other(fresh).length ? other(fresh) : fresh);
  return (other(all).length ? other(all) : all).sort((a, b) => when(a) - when(b))[0] || null;
}
// Has the page just been turned back up? Once for each time: it has to go down a little before it can be again.
function turnedUp(s, y, vh) {
  if (s.ready) { s.y = Math.max(s.y, y); if (s.y - y < .25 * vh) return false; s.ready = false; s.y = y; return true; }
  s.y = Math.min(s.y, y); if (y - s.y >= .2 * vh) { s.ready = true; s.y = y; }
  return false;
}
// the headline's loop, in seconds → what's on show at t
const TAG = { font: [1, 3.2], glass: [5.2, 8], fade: [10, 12.2], end: 17, all: 18.6 };
const part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const slow = p => (1 - Math.cos(Math.PI * p)) / 2;   // eases in and out: starting fast looked rushed
function tagAt(t) {
  const drag = ['font', 'fade'].find(k => t >= TAG[k][0] && t < TAG[k][1] + .5) || (t >= TAG.glass[0] && t < TAG.glass[1] + .5 ? 'glass' : '');
  return {
    sans: t >= TAG.font[1] && t < TAG.end + .6,
    glass: slow(part(t, ...TAG.glass)), glassShown: t < TAG.glass[0] ? 0 : 1 - part(t, TAG.end, TAG.end + .6),
    words: [0, 1, 2].map(i => (t < TAG.fade[1] || t > TAG.end ? 1 : part(t, TAG.fade[1] + i * .6, TAG.fade[1] + i * .6 + 1.2))),
    drag, at: drag ? slow(part(t, ...TAG[drag])) : 0, held: !!drag && t < TAG[drag][1],
  };
}

{
  const land = $('land'), root = document.documentElement, tag = land.querySelector('.tag'), glass = tag.querySelector('.tag-glass');
  const words = [...tag.querySelectorAll('h1 span')], pause = land.querySelector('.tag-pause'), steps = [...land.querySelectorAll('[data-step]')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), moving = () => root.classList.contains('land-anim');
  const hand = document.createElement('div'); hand.className = 'land-hand'; hand.setAttribute('aria-hidden', 'true');
  hand.innerHTML = '<span></span><svg viewBox="0 0 24 24"><path d="M4 2.5v17l4.6-4.3 2.9 6.6 3.1-1.4-2.9-6.4 6.3-.5z" fill="#151413" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  document.body.appendChild(hand);
  const put = (x, y, says) => { hand.style.visibility = 'visible'; hand.style.transform = `translate(${x}px,${y}px)`; if (hand.firstChild.textContent !== says) hand.firstChild.textContent = says; };
  const away = () => { hand.style.visibility = 'hidden'; };
  const onPage = () => moving() && land.offsetParent !== null;

  /* the steps */
  const STEP = 1500, REST = 450;   // ms
  let busy = false, rested = 0, carried = null;
  const tween = (ms, draw) => new Promise(done => { let from = 0; requestAnimationFrame(function next(now) { from = from || now; const p = Math.min(1, (now - from) / ms); draw(slow(p)); if (p < 1) requestAnimationFrame(next); else done(); }); });
  const wanted = el => {
    const y = scrollY, most = root.scrollHeight - innerHeight, box = el.closest('.land-slot') || el;
    return stepWanted(el.classList.contains('in'), el.dataset.at ? +el.dataset.at : null, y, box.getBoundingClientRect().top, innerHeight, y > 0 && y >= most - 4);
  };
  // The cursor brings something in from the left: what it says, to drop on box, or a piece that fits in box
  const carry = (box, ms, says, piece, stopped = () => false) => tween(ms, p => {
    if (!onPage() || stopped()) return;
    // where it is gets read every time: the page may be scrolling
    const r = box.getBoundingClientRect(), y = Math.max(20, Math.min(r.top + r.height * .5, innerHeight - 70));
    if (!piece) { const x = r.left + Math.min(r.width * .4, 220); return put(x - (x + 60) * (1 - p), y, says); }
    // held near its right side, so you see the cursor bring it in
    const dx = -(r.right + 40) * (1 - p);
    piece.style.transform = `translateX(${dx}px) rotate(${-2 * (1 - p)}deg)`; put(r.right - Math.min(r.width * .25, 150) + dx, y, '');
  });
  async function bring(el, ms) {
    const says = el.dataset.step, box = says ? el : el.parentElement, r0 = box.getBoundingClientRect();
    if (r0.bottom < 0 || r0.top > innerHeight) { el.classList.add('in'); return false; }   // out of sight: nothing to watch
    if (!says) el.classList.add('in', 'held');
    await carry(box, ms, says, says ? null : el, () => el._done);
    el.classList.add('in'); el.classList.remove('held'); el.style.transform = '';
    if (onPage() && !el._done) { hand.firstChild.textContent = ''; await tween(350, () => {}); }   // let go
    const watched = !el._done; el._done = false; away();
    return watched;
  }
  // once it's all there: one part in view gets a new look
  let built = false, due = false, last = '', seen = [];
  const worn = {}, turn = { ready: true, y: 0 }, SEEN = 'reskin-landing-looks';
  try { seen = JSON.parse(localStorage.getItem(SEEN)) || []; } catch {}
  if (!Array.isArray(seen)) seen = [];
  async function restyle() {
    const inUse = el => el.matches(':hover') || el.contains(document.activeElement);
    const free = steps.filter(el => { const r = el.getBoundingClientRect(), shows = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0); return shows > Math.min(r.height, innerHeight) * .6 && !inUse(el); });
    const next = nextLook(free.map(el => el.dataset.name), seen, worn, last); if (!next) return;
    const [name, look] = next, el = steps.find(x => x.dataset.name === name), says = LOOKS[name][look];
    let copy = null;
    if (!says) {   // a whole block: a copy that already looks new is dragged over it
      copy = el.cloneNode(true); copy.removeAttribute('data-step'); copy.setAttribute('aria-hidden', 'true'); copy.inert = true;
      copy.dataset.look = look; copy.classList.add('copy', 'held'); el.parentElement.append(copy);
    }
    await carry(says ? el : el.parentElement, STEP, says, copy);
    if (copy) copy.remove();
    if (!onPage() || inUse(el)) return away();   // you've started using it: it stays as it is
    el.dataset.look = worn[name] = look; last = name;
    seen = seen.filter(k => k !== name + ':' + look).concat(name + ':' + look);
    try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch {}
    hand.firstChild.textContent = ''; await tween(350, () => {}); away();
  }
  async function build() {
    if (built) { if (turnedUp(turn, scrollY, innerHeight)) due = true; if (!due) return; }
    // reached while another part is still being carried in: simply there
    if (busy && !built && onPage()) steps.forEach(el => { if (el !== carried && !el.classList.contains('in') && wanted(el)) el.classList.add('in'); });
    if (busy || !onPage()) return;
    busy = true;
    try {
      while (!built) {
        if (!onPage()) break;
        // Only one part is carried in at a time; any other part you've reached is just there, so you never scroll
        // past empty panels. Nothing is taken away again.
        const next = steps.filter(el => !el.classList.contains('in') && wanted(el)); if (!next.length) break;
        next.slice(1).forEach(el => el.classList.add('in'));
        // the same pace every time, even when several are waiting, and a moment to see each one before the next
        away(); if (await bring(carried = next[0], STEP) && onPage()) await new Promise(r => setTimeout(r, REST));
      }
      if (!built && steps.every(el => el.classList.contains('in'))) { built = true; turn.y = scrollY; }
      while (due && onPage()) { due = false; await restyle(); }
    } finally { busy = false; rested = performance.now(); }
  }
  addEventListener('scroll', build, { passive: true });
  addEventListener('resize', build, { passive: true });
  // reached with the keyboard: it's there at once, and so is everything before it
  land.addEventListener('focusin', e => {
    const at = steps.findIndex(el => el.contains(e.target)); if (at < 0) return;
    steps.slice(0, at + 1).forEach(el => { if (el.classList.contains('held')) el._done = true; el.classList.add('in'); el.classList.remove('held'); el.style.transform = ''; });
  });

  /* the headline */
  let t = 0, was = 0, paused = false;
  const SAYS = { font: 'Aa  New font', glass: '', fade: 'Fade in' };
  function draw() {
    const s = tagAt(t), r = tag.getBoundingClientRect();
    tag.classList.toggle('sans', s.sans);
    glass.style.opacity = s.glassShown; glass.style.transform = s.glass < 1 ? `translateX(${-(r.right + 40) * (1 - s.glass)}px)` : '';
    words.forEach((w, i) => { w.style.opacity = s.words[i]; });
    if (!s.drag) return away();
    const x = r.left + r.width * .42, y = r.top + r.height * .62;
    put(s.drag === 'glass' ? x - (r.right + 40) * (1 - s.at) : x - (x + 60) * (1 - s.at), y, s.held ? SAYS[s.drag] : '');
  }
  function settle() {   // no movement: the finished headline
    tag.classList.add('sans'); glass.style.cssText = ''; words.forEach(w => { w.style.opacity = ''; }); away();
  }
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - was) / 1000); was = now;
    if (busy || paused || !onPage() || performance.now() - rested < 1200) return;
    const r = tag.getBoundingClientRect();
    if (r.bottom < 60 || r.top > innerHeight) return away();
    t = (t + dt) % TAG.all; draw();
  }
  // the link box under the headline: a link pasted (or typed, then Enter, or its button) opens it in the tool at once
  const field = land.querySelector('.land-link input');
  let pausedBefore = false;
  field.addEventListener('focus', () => { pausedBefore = paused; paused = true; away(); });
  field.addEventListener('blur', () => { paused = pausedBefore; field.classList.remove('bad'); field.placeholder = 'Your site’s link, like mysite.com'; });
  const open = () => {
    const link = onlyLink(field.value);
    if (!link) { field.classList.add('bad'); field.value = ''; field.placeholder = 'That isn’t a link. Try mysite.com'; field.focus(); return; }
    $('src').value = link; state.srcName = ''; state.srcAssets = new Map(); state.srcKey = null; $('srcInfo').hidden = true;
    field.value = ''; field.blur();
    history.pushState(null, '', '#start'); showStart(); generate();
  };
  field.addEventListener('paste', () => setTimeout(open));
  field.addEventListener('input', () => field.classList.remove('bad'));
  field.addEventListener('keydown', e => { if (e.key === 'Enter') open(); else if (e.key === 'Escape') field.blur(); });
  land.querySelector('.land-link button').onclick = open;
  pause.onclick = () => { paused = !paused; pause.textContent = paused ? 'Play the headline' : 'Pause the headline'; if (paused) away(); };
  const start = () => { if (calm.matches) { root.classList.remove('land-anim'); settle(); } else { root.classList.add('land-anim'); build(); } };
  calm.addEventListener('change', start);
  glass.style.opacity = moving() ? 0 : '';
  addEventListener('popstate', () => { if (!onPage()) away(); else build(); });

  // Chromium can bend what's behind the glass (like a lens, most at its edges). Elsewhere it's frosted.
  function lens() {
    const w = Math.round(glass.offsetWidth), h = Math.round(glass.offsetHeight), e = Math.round(h * .26); if (!w) return;
    const map = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="x"><stop stop-color="#000"/><stop offset="1" stop-color="#f00"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop stop-color="#000"/><stop offset="1" stop-color="#00f"/></linearGradient><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${e / 1.5}"/></filter></defs><rect width="100%" height="100%"/><rect width="100%" height="100%" fill="url(#x)"/><rect width="100%" height="100%" fill="url(#y)" style="mix-blend-mode:screen"/><rect x="${e}" y="${e}" width="${w - 2 * e}" height="${h - 2 * e}" rx="${e}" fill="#800080" filter="url(#b)"/></svg>`;
    const img = land.querySelector('#landLens feImage');
    img.setAttribute('href', 'data:image/svg+xml,' + encodeURIComponent(map)); img.setAttribute('width', w); img.setAttribute('height', h);
    land.querySelector('#landLens feDisplacementMap').setAttribute('scale', -Math.round(Math.min(70, h * .24)));   // a small card bends less
    glass.classList.add('lens');
  }
  if (navigator.userAgentData && CSS.supports('backdrop-filter', 'url(#a)')) new ResizeObserver(lens).observe(tag);

  showStart(); start();
  // its two fonts first: without them, changing one for the other wouldn't show
  Promise.all([document.fonts.load('400 40px "Instrument Serif"', 'Paste'), document.fonts.load('600 40px Inter', 'Paste')]).catch(() => {}).then(() => requestAnimationFrame(tick));
}
