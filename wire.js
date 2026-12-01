/* Reskin — what a button does.
   Right-click anything on your page in Studio → "Change what this does…": its wiring (the button → when → what happens),
   which you change and save. What can happen, as saved in `action`:
     section { block } · page { page } · link { href, newTab } · top · toggle { block, hidden }
     menu { items, hover } · drawer { side, items | compId } · popup { compId }        items: [{ text, to: an action that goes somewhere }]
   A part of your own page keeps it in an edit (mode: 'action'); a placed component in e.action, a button inside one in
   e.links. The page itself runs them (`run` in studio.js). Needs studio.js, pages.js. */

const WIRE_DOES = [['', 'What it already does'], ['section', 'Go to a section'], ['page', 'Go to a page'], ['link', 'Open a web address'], ['top', 'Go to the top'],
  ['menu', 'Open a dropdown'], ['drawer', 'Open a side menu'], ['popup', 'Open a pop-up'], ['toggle', 'Show or hide a section']];
// what was typed as a web address → a safe one (never javascript: or data:), or '' if there's nothing there
const cleanHref = v => { const s = String(v || '').trim(); return !s || /^https?:\/*$/i.test(s) ? '' : /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i.test(s) ? s : /^[^\s@/:]+@[^\s@/:]+$/.test(s) ? 'mailto:' + s : 'https://' + s; };
// page links become what this copy of the page understands: a file in the download, else a link the preview follows
const wireOut = (a, pageHref) => !a ? null : a.type === 'page' ? (pageHref(a.page) ? { ...a, href: pageHref(a.page) } : null) : a.items ? { ...a, items: a.items.map(i => ({ ...i, to: wireOut(i.to, pageHref) })).filter(i => i.to) } : a;
const wirePageHref = files => id => { const pg = pageRec(id); return pg ? (files ? pageFile(pg) : '#rk-page-' + id) : ''; };

// the wiring of what was right-clicked: its name, what it does now, and how to change it. null: nothing to wire
function wireFor(t) {
  if (t.editId) {
    const e = editById(t.editId), p = t.part; if (!e || !compById(e.compId)) return null;
    const l = p && (e.links || []).find(x => x.path === p.path);
    if (isClicky(e.target.kind) && !l) return { label: e.text || e.targetLabel, now: e.targetHref, action: e.action,
      set: a => { e.action = a || (e.targetHref && e.targetHref !== '#' ? { type: 'keep', href: e.targetHref } : null); } };
    return p ? { label: p.label, action: l && l.action, set: a => { e.links = (e.links || []).filter(x => x.path !== p.path).concat(a ? [{ path: p.path, label: p.label, action: a }] : []); } } : null;
  }
  if (!t.addr || t.addr.kind === 'section') return null;
  const ex = projectEdits().find(e => e.mode === 'action' && sameAddr(e.target, t.addr)), label = t.info && t.info.label || '';
  return { label, now: t.info && t.info.href, action: ex && ex.action, own: true, set: a => {
    B.project.edits = projectEdits().filter(e => e !== ex).concat(a ? [{ id: newEditId(), target: t.addr, targetLabel: label, mode: 'action', action: a }] : []);
  } };
}
function wireItem(t) {
  const w = wireFor(t); if (!w) return null;
  const does = w.action && w.action.type !== 'keep' && WIRE_DOES.find(d => d[0] === w.action.type);
  return { label: `Change what this ${t.addr && !isClicky(t.addr.kind) ? KIND_NAMES[t.addr.kind] || 'part' : 'button'} does…`, icon: ic('link'), hint: does ? does[1].toLowerCase() : '', run: () => wireOpen(t) };
}

// somewhere to go: a section, a page, the top, or a web address
function wirePlaces(to, name) {
  const opt = (v, text, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(text)}</option>`, is = (type, k, id) => !!to && to.type === type && to[k] === id;
  return `<select data-to aria-label="${esc(name)}"><optgroup label="On this page">${B.project.blocks.filter(b => !b.hidden).map(b => opt('section:' + b.id, b.label, is('section', 'block', b.id))).join('')}${opt('top:', 'The top', to && to.type === 'top')}</optgroup>
    ${pagesOf().length > 1 ? `<optgroup label="Pages">${pagesOf().map(p => opt('page:' + p.id, p.name, is('page', 'page', p.id))).join('')}</optgroup>` : ''}
    ${opt('link:', 'A web address…', to && to.type === 'link')}</select>
    <input data-url type="text" inputmode="url" placeholder="example.com" aria-label="Web address" value="${esc(to && to.type === 'link' ? to.href : '')}" ${to && to.type === 'link' ? '' : 'hidden'}>`;
}
const wireLink = v => { const href = cleanHref(v); return href ? { type: 'link', href, newTab: /^https?:/i.test(href) } : null; };
function wireReadTo(box) {
  const [type, id] = box.querySelector('[data-to]').value.split(':');
  return type === 'link' ? wireLink(box.querySelector('[data-url]').value) : type === 'section' ? { type, block: id } : type === 'page' ? { type, page: id } : { type };
}

function wireOpen(t) {
  const w = wireFor(t); if (!w) return;
  const a = w.action && w.action.type !== 'keep' ? w.action : {}, name = (w.label || 'This').trim().slice(0, 40);
  let items = (a.items && a.items.length ? a.items : [{ text: '', to: null }]).map(i => ({ ...i }));
  const d = document.createElement('dialog'), q = s => d.querySelector(s);
  d.className = 'signin style-save wire'; d.setAttribute('aria-labelledby', 'wiTitle');
  const blocks = on => B.project.blocks.filter(b => !b.hidden).map(b => `<option value="${esc(b.id)}" ${b.id === on ? 'selected' : ''}>${esc(b.label)}</option>`).join('');
  const compPick = () => comps.list.length ? `<label class="ss-field">Component<select id="wiComp">${comps.list.map(c => `<option value="${esc(c.id)}" ${c.id === a.compId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '<p class="si-sub">Your Library is empty. Add a component first.</p>';
  d.innerHTML = `<form method="dialog"><h2 id="wiTitle">What “${esc(name)}” does</h2>
    <div class="wi-flow"><div class="wi-node"><small>Button</small><b>${esc(name)}</b></div>
      <label class="wi-node"><small>When it’s</small><select id="wiWhen"><option value="click">Clicked</option><option value="hover" ${a.hover ? 'selected' : ''}>Pointed at</option></select></label>
      <label class="wi-node"><small>It will</small><select id="wiDoes">${WIRE_DOES.filter(x => x[0] !== 'page' || pagesOf().length > 1).map(x => `<option value="${x[0]}" ${x[0] === (a.type || '') ? 'selected' : ''}>${x[1]}</option>`).join('')}</select></label></div>
    <div id="wiMore"></div><p class="si-err" id="wiErr" role="alert" hidden></p>
    <div class="si-row"><button type="button" class="ghost" id="wiNo">Cancel</button><button type="submit" class="primary">Save</button></div></form>`;
  const keep = () => { d.querySelectorAll('.wi-item').forEach((row, i) => { items[i] = { text: row.querySelector('[data-text]').value, to: wireReadTo(row) || { type: 'link', href: '' } }; }); };
  const list = () => `<div class="wi-items">${items.map((it, i) => `<div class="wi-item"><input data-text maxlength="60" placeholder="Words" aria-label="Words of link ${i + 1}" value="${esc(it.text)}">${wirePlaces(it.to, `Where link ${i + 1} goes`)}<button type="button" class="icon" data-del="${i}" aria-label="Remove link ${i + 1}">${ic('x')}</button></div>`).join('')}</div><button type="button" class="ghost" id="wiAdd">${ic('plus')} Add a link</button>`;
  function paint() {
    const does = q('#wiDoes').value, shows = q('#wiShows') ? q('#wiShows').value : a.compId ? 'comp' : 'links', side = q('#wiSide') ? q('#wiSide').value : a.side;
    q('#wiMore').innerHTML = does === '' ? `<p class="si-sub">${w.now && w.now !== '#' ? `It goes to ${esc(w.now)}.` : 'Nothing is added to it.'}</p>`
      : does === 'section' || does === 'toggle' ? `<label class="ss-field">Section<select id="wiBlock">${blocks(a.block)}</select></label>${does === 'toggle' ? `<label class="wi-check"><input type="checkbox" id="wiHidden" ${a.hidden || a.type !== 'toggle' ? 'checked' : ''}> Hidden until it’s used</label>` : ''}`
      : does === 'page' ? `<label class="ss-field">Page<select id="wiPage">${pagesOf().map(p => `<option value="${esc(p.id)}" ${p.id === a.page ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>`
      : does === 'link' ? `<label class="ss-field">Web address<input id="wiUrl" type="text" inputmode="url" placeholder="example.com" value="${esc(a.href || '')}"></label>`
      : does === 'popup' ? compPick()
      : does === 'menu' ? list()
      : does === 'drawer' ? `<label class="ss-field">Opens from the<select id="wiSide"><option value="right">Right</option><option value="left" ${side === 'left' ? 'selected' : ''}>Left</option></select></label><label class="ss-field">Shows<select id="wiShows"><option value="links">A list of links</option><option value="comp" ${shows === 'comp' ? 'selected' : ''}>A component from your Library</option></select></label>${shows === 'comp' ? compPick() : list()}` : '';
    // only a dropdown on your own page's button can open when it's pointed at
    const hover = q('#wiWhen option[value=hover]'); hover.disabled = !(w.own && does === 'menu'); if (hover.disabled) q('#wiWhen').value = 'click';
    d.querySelectorAll('[data-to]').forEach(s => s.onchange = () => { const u = s.nextElementSibling; u.hidden = s.value !== 'link:'; if (!u.hidden) u.focus(); });
    d.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { keep(); items.splice(+b.dataset.del, 1); paint(); q('#wiAdd').focus(); });
    if (q('#wiAdd')) q('#wiAdd').onclick = () => { keep(); items.push({ text: '', to: null }); paint(); [...d.querySelectorAll('[data-text]')].pop().focus(); };
    if (q('#wiShows')) q('#wiShows').onchange = () => { keep(); paint(); q('#wiShows').focus(); };
    q('#wiErr').hidden = true;
  }
  // → the action, null for what it already does, or a string: what's missing
  function read() {
    const type = q('#wiDoes').value, val = id => q(id) && q(id).value;
    if (!type) return null;
    if (type === 'link') return wireLink(val('#wiUrl')) || 'Type the web address it should open.';
    if (type === 'section' || type === 'toggle') return !val('#wiBlock') ? 'There’s no section to choose on this page.' : type === 'section' ? { type, block: val('#wiBlock') } : { type, block: val('#wiBlock'), hidden: q('#wiHidden').checked };
    if (type === 'page') return { type, page: val('#wiPage') };
    if (type === 'top') return { type };
    if (type === 'popup' || val('#wiShows') === 'comp') return !val('#wiComp') ? 'Add a component to your Library first.' : type === 'popup' ? { type, compId: val('#wiComp') } : { type, side: val('#wiSide'), compId: val('#wiComp') };
    keep();
    const full = items.map(i => ({ text: i.text.trim(), to: i.to })).filter(i => i.text || i.to.href);
    if (!full.length) return 'Add at least one link.';
    if (full.some(i => !i.text)) return 'Every link needs words.';
    if (full.some(i => i.to.type === 'link' && !i.to.href)) return 'Type the web address of each link.';
    return type === 'menu' ? { type, items: full, hover: q('#wiWhen').value === 'hover' } : { type, side: val('#wiSide'), items: full };
  }
  q('#wiDoes').onchange = () => { keep(); paint(); };
  q('#wiNo').onclick = () => d.close();
  q('form').onsubmit = e => {
    e.preventDefault();
    const act = read(), now = wireFor(t);
    if (typeof act === 'string' || !now) { q('#wiErr').textContent = now ? act : 'That isn’t on your page any more.'; q('#wiErr').hidden = false; return; }
    const snap = snapshotPage(); now.set(act); saveProject(); d.close(); renderStudioPreview();
    toastUndo(`Changed what “${name}” does. Try it in Browse`, snap);
  };
  d.addEventListener('close', () => d.remove(), { once: true });
  document.body.appendChild(d); paint(); d.showModal(); q('#wiDoes').focus();
}
