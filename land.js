/* Reskin — its own landing page (land.css has how it looks).
   - It's built as you scroll. Scrolling only starts a step; each step then plays to its end, so a fast scroll can't
     leave one half done. Scrolling back up takes them away again.
   - The headline keeps changing on its own, with a Pause button. It waits while a step plays: there's one cursor.
   - The tool is at #start, so the browser's Back button works. Needs app.js and shell.js (setView). */

/* ---- which one shows: the landing page, or the tool */
const atTool = () => location.hash === '#start';
function showStart() {
  const was = document.documentElement.classList.contains('at-tool');
  document.documentElement.classList.toggle('at-tool', atTool());
  if (was !== atTool() && state.view === 'all') { scrollTo(0, 0); if (atTool()) $('src').focus({ preventScroll: true }); }
}
addEventListener('popstate', showStart);   // links to #start too
{
  // Explore (from its tab, a menu of your own, or anywhere else) is the tool; the logo is the landing page
  const base = setView;
  setView = async function (v) {
    if (v === 'all' && !atTool()) { history.pushState(null, '', '#start'); showStart(); }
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

/* ---- the moving parts */
// is a step wanted? at: how far down the page it starts, in screens (for the first screen), else null: when it comes into view
function stepWanted(on, at, y, top, vh, atEnd) {
  if (atEnd) return true;
  if (at != null) return y > (on ? at - .03 : at) * vh;
  return top < (on ? .94 : .8) * vh;   // not the same place both ways, so it can't flicker
}
// the headline's loop, in seconds → what's on show at t
const TAG = { font: [1, 2.5], glass: [3.8, 5.6], fade: [7, 8.4], end: 12, all: 13.4 };
const part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const slow = p => 1 - (1 - p) ** 3;
function tagAt(t) {
  const drag = ['font', 'fade'].find(k => t >= TAG[k][0] && t < TAG[k][1] + .5) || (t >= TAG.glass[0] && t < TAG.glass[1] + .5 ? 'glass' : '');
  return {
    sans: t >= TAG.font[1] && t < TAG.end + .6,
    glass: slow(part(t, ...TAG.glass)), glassShown: t < TAG.glass[0] ? 0 : 1 - part(t, TAG.end, TAG.end + .6),
    words: [0, 1, 2].map(i => (t < TAG.fade[1] || t > TAG.end ? 1 : part(t, TAG.fade[1] + i * .4, TAG.fade[1] + i * .4 + .8))),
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
  let busy = false, rested = 0;
  const tween = (ms, draw) => new Promise(done => { let from = 0; requestAnimationFrame(function next(now) { from = from || now; const p = Math.min(1, (now - from) / ms); draw(slow(p)); if (p < 1) requestAnimationFrame(next); else done(); }); });
  const wanted = el => {
    const y = scrollY, most = root.scrollHeight - innerHeight, box = el.closest('.land-slot') || el;
    return stepWanted(el.classList.contains('in'), el.dataset.at ? +el.dataset.at : null, y, box.getBoundingClientRect().top, innerHeight, y > 0 && y >= most - 4);
  };
  async function bring(el, ms) {
    const says = el.dataset.step, box = says ? el : el.parentElement, r0 = box.getBoundingClientRect();
    if (r0.bottom < 0 || r0.top > innerHeight) { el.classList.add('in'); return; }   // out of sight: nothing to watch
    if (!says) el.classList.add('in', 'held');
    // where it is gets read every time: the page may be scrolling
    await tween(ms, p => {
      if (!onPage() || el._done) return;
      const r = box.getBoundingClientRect(), y = Math.min(r.top + r.height * .5, innerHeight - 70);
      if (says) { const x = r.left + Math.min(r.width * .4, 220); return put(x - (x + 60) * (1 - p), y, says); }
      // held near its right side, so you see the cursor bring it in
      const dx = -(r.right + 40) * (1 - p);
      el.style.transform = `translateX(${dx}px) rotate(${-2 * (1 - p)}deg)`; put(r.right - Math.min(r.width * .25, 150) + dx, y, '');
    });
    el.classList.add('in'); el.classList.remove('held'); el.style.transform = '';
    if (onPage() && !el._done) { hand.firstChild.textContent = ''; await tween(Math.min(180, ms / 3), () => {}); }   // let go
    el._done = false; away();
  }
  async function build() {
    if (busy || !onPage()) return;
    busy = true;
    try {
      for (;;) {
        if (!onPage()) break;
        [...steps].reverse().forEach(el => { if (el.classList.contains('in') && !el.contains(document.activeElement) && !wanted(el)) el.classList.remove('in'); });
        const next = steps.filter(el => !el.classList.contains('in') && wanted(el)); if (!next.length) break;
        away(); await bring(next[0], next.length > 2 ? 260 : next.length > 1 ? 480 : 850);   // behind: quicker
      }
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
