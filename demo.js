/* Reskin — the extension's demo (demo.html). It runs the extension's own picker (part.js) on a made-up shop, in the same
   way as extension/pick.js does. What's picked only goes on a shelf on this page: nothing is sent or kept.
   If the real extension is used here, it takes over. */
(() => {
  const q = s => document.querySelector(s), bar = q('.demo-bar'), say = t => { q('.demo-say').textContent = t; };
  const shelf = q('.demo-shelf'), view = q('.demo-view'), inner = q('.room iframe'), root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), parts = [];
  let on = false, inside = false, real = false, mine = null, at = null;   // at: where the part being picked is

  const pick = __rkPicker(m => {
    if (m.rkPickEnd) { on = false; paint(); say('Stopped. Try it again whenever you like.'); }
    else if (m.rkFrame) { stop(); if (m.rkFrame === inner) goInside(); }
    else if ('rkPartSaved' in m) { at = mine.getBoundingClientRect(); stop(); keep(m.rkPartSaved); }
  });
  function paint() {
    const b = q('[data-do=pick]'); b.textContent = on || inside ? 'Stop picking' : parts.length ? 'Pick another' : 'Try the picker';
    b.setAttribute('aria-pressed', on || inside);
  }
  function tellInner(to) { inside = to; inner.contentWindow.postMessage({ demoPick: to }, location.origin); }
  function stop() {
    if (on) pick(on = false);
    if (inside) tellInner(false);
    if (real) root.classList.add('rk-picking');   // it was the extension's too
    paint();
  }
  function start() {
    if (real || root.classList.contains('rk-picking')) { real = true; return say('You have the extension, so use its button in your browser’s toolbar instead.'); }
    pick(on = true); mine = mine || q('.rk-pick-box'); paint();
    say('Point at any part of the shop and click it. ↑ and ↓ choose bigger or smaller, and Esc stops. On a phone, tap a part.');
  }
  function goInside() {
    tellInner(true); inner.focus(); paint();
    say('You’re inside the booking page. Click a part of it. This page is on the same site. If it were another one, the extension would ask you to allow it first.');
  }

  // the part on its own page, at the size it was
  function frameOf(part, room) {
    const f = document.createElement('iframe'); f.setAttribute('sandbox', ''); f.title = `A copy of ${part.name}`;
    f.width = part.w + 2 * room; f.height = part.h + 2 * room;
    f.srcdoc = part.html.replace('</head>', () => `<style>html{overflow:hidden}body{padding:${room}px!important;box-sizing:border-box}</style></head>`);
    return f;
  }
  function keep(part) {
    if (!part) return say('That part couldn’t be copied. Try another one.');
    parts.push(part); shelf.hidden = false;
    const b = document.createElement('button'), f = frameOf(part, 0), n = parts.length - 1;
    b.type = 'button'; b.className = 'demo-thumb'; b.dataset.do = 'view'; b.dataset.n = n; b.setAttribute('aria-label', `See your copy of ${part.name}`);
    f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
    shelf.querySelector('p').after(b); b.append(f);
    const s = Math.min(1, (b.clientWidth - 12) / part.w, (b.clientHeight - 12) / part.h);
    f.style.cssText = `left:${(b.clientWidth - part.w * s) / 2}px;top:${(b.clientHeight - part.h * s) / 2}px;transform:scale(${s})`;
    if (at && !calm.matches) {
      const to = b.getBoundingClientRect(), fly = document.createElement('div');
      fly.className = 'demo-fly'; fly.setAttribute('data-rk-ui', ''); fly.style.width = at.width + 'px'; fly.style.height = at.height + 'px';
      document.body.append(fly);
      fly.animate([{ transform: `translate(${at.left}px,${at.top}px)` }, { transform: `translate(${to.left}px,${to.top}px) scale(${to.width / at.width},${to.height / at.height})`, opacity: .5 }],
        { duration: 800, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => fly.remove();
    }
    at = null; paint();
    say(`Picked “${part.name}”. Choose it on the shelf to see your copy. The real extension would save it to your Reskin Library.`);
    b.focus({ preventScroll: true });
  }
  function open(part) {
    const room = 48, f = frameOf(part, room), box = q('.demo-frame'); q('#viewName').textContent = part.name;
    box.replaceChildren(f); view.showModal();
    const s = Math.min(1, (innerWidth * .94 - 48) / f.width, (innerHeight - 240) / f.height);
    f.style.transform = `scale(${s})`; box.style.cssText = `width:${f.width * s}px;height:${f.height * s}px`;
  }

  const does = {
    pick: () => (on || inside ? (stop(), say('Stopped. Try it again whenever you like.')) : start()),
    // for keyboards and touch: the picker needs something pointed at first. Then its own keys work.
    record: () => {
      if (!on) { stop(); start(); } if (!on) return;
      const card = q('#record'); card.scrollIntoView({ block: 'center' }); document.activeElement.blur();
      card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
      say('The record is chosen. Press Enter or click it to pick it. ↑ and ↓ choose bigger or smaller, and Esc stops.');
    },
    view: b => { stop(); open(parts[b.dataset.n]); },
    close: () => view.close(),
  };
  // Reskin's own buttons work while picking: the picker listens on the document, so this comes first
  const ours = e => e.target.closest && e.target.closest('.demo-bar,.demo-view');
  addEventListener('click', e => {
    if (!ours(e)) { if (!on && e.target.closest('a[href="#"]')) e.preventDefault(); return; }
    e.stopImmediatePropagation();
    const b = e.target.closest('[data-do]'); if (b) does[b.dataset.do](b);
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Enter' && ours(e)) e.stopImmediatePropagation(); }, true);
  addEventListener('submit', e => e.preventDefault(), true);   // the shop's forms don't send anything

  addEventListener('message', e => {
    const d = e.data && e.data.demoPicked;
    if (e.source !== inner.contentWindow || e.origin !== location.origin || !inside || !d) return;
    if (d.part) { at = inner.getBoundingClientRect(); stop(); keep(d.part); }
    else if (d.end) { inside = false; paint(); say('Stopped. Try it again whenever you like.'); }
  });

  // the real extension's outline was added: one click would be picked twice, so this picker makes way for good
  new MutationObserver(ms => {
    if (real || !ms.some(m => [...m.addedNodes].some(n => n.className === 'rk-pick-box' && n !== mine))) return;
    real = true; stop(); say('The real extension is on. Click a part to save it to your Reskin Library.');
  }).observe(document.body, { childList: true });

  new ResizeObserver(() => root.style.setProperty('--bar', bar.offsetHeight + 24 + 'px')).observe(bar);
})();
