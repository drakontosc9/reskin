/* Reskin shell — the app's frame around the engine, builder and studio:
   - three tabs: Explore (paste your site) · Studio (the stage) · Library (styles + components you keep)
   - the old Saved / Components / Component / Advanced / Build destinations live inside those three
   - ⚙ page settings (palette, hero, image slots) as a sheet over whatever is showing
   - the app wears your style: when you preview or pick a style, Reskin itself takes its colours and fonts
   - grab a part of any page (a button, a card…) and keep it as a component
   - icon packs: drop a .zip of SVGs into the Library
   Needs engine.js, app.js, builder.js, studio.js. */

/* ------------------------------------------------------------------ 1. three tabs */
const LIB = { filter: 'all', detail: null, cat: 'all', draft: null };   // draft: a saved style being edited
VIEWS.library = () => renderLibrary();
{
  const base = setView;
  setView = async function (v) {
    // old destinations → where they live now
    if (v === 'saved') { LIB.filter = 'styles'; LIB.detail = null; v = 'library'; }
    if (v === 'components') { LIB.filter = 'components'; LIB.detail = null; v = 'library'; }
    if (v === 'component') { LIB.detail = B.compSel || (comps.list[0] || {}).id || null; v = 'library'; }
    if (v === 'build') v = 'studio';
    if (v === 'advanced') { v = state.view === 'all' ? 'studio' : state.view; setTimeout(openGear, 0); }
    document.querySelector('.intro').hidden = v !== 'all';
    if (v !== 'library') restoreLibraryParts();
    await base(v);
    document.body.classList.toggle('in-studio', state.view === 'studio' && !!state.model);   // Studio fills the window
    if (state.view !== 'studio') { wsPanel(false); if ($('fixer')) fixClose(); if (typeof parkStudio === 'function') parkStudio(); }
    $('results').hidden = v === 'all' || (!state.model && !NO_SITE_VIEWS.has(v) && v !== 'studio');   // Studio with no site shows ways to start (stories.js)
    if (v === 'all') { window.scrollTo({ top: 0, behavior: 'smooth' }); wearStyle(null); }
    if (v !== 'studio' && v !== 'all') wearStyle(null);
  };
}
// Build's own re-renders (remove a block, reset, open a project) now refresh the Studio stage
{
  const rb = renderBuild;
  renderBuild = function () { if (state.view === 'studio') return renderStudio(); return rb.apply(this, arguments); };
}
// the Library tab shows how much you keep
updateSavedCount = function () { const n = state.saved.length + comps.list.length; const el = $('savedCount'); if (el) el.textContent = n ? `(${n})` : ''; };

/* ------------------------------------------------------------------ 2. Library: styles + components */
function restoreLibraryParts() {
  const r = $('results');
  if ($('comps').parentElement !== r) { r.insertBefore($('comps'), $('compView')); $('comps').hidden = true; }
  $('compView').replaceChildren();   // moving a frame reloads it, and one left here would keep running
  if ($('compView').parentElement !== r) { r.insertBefore($('compView'), $('buildView')); $('compView').hidden = true; }
}
function renderLibrary() {
  const box = $('libraryView');
  $('banner').innerHTML = '';
  restoreLibraryParts();
  if (LIB.detail && compById(LIB.detail)) {
    if (INS.draft) insStop();   // a style being edited waits in LIB.draft
    box.innerHTML = `<div class="lib-head"><button class="ghost" id="libBack">← Library</button><h2>${esc(compById(LIB.detail).name)}</h2></div><div id="libDetail"></div>`;
    $('libBack').onclick = () => { LIB.detail = null; renderLibrary(); };
    if (B.compSel !== LIB.detail) { insStop(); B.compVar = null; }
    B.compSel = LIB.detail;
    const c = compById(LIB.detail), fz = frozenInfo(c); if (fz && fz.from && !/^https?:\/\//i.test(fz.from)) fz.from = null;
    if (fz) {
      $('libDetail').insertAdjacentHTML('beforebegin', `<div class="frozen-help"><b>${ic('cloud-snow')} This is a still snapshot.</b> ${esc(fz.why)} It looks right, but clicks, hovers and animations that need its code won’t run.
        <ol><li>Open its page${fz.from ? ` (<a href="${esc(fz.from)}" target="_blank" rel="noopener">${esc(fz.from.replace(/^https?:\/\//i, '').replace(/[?#].*/, ''))}</a>)` : ''} and use its <b>Code</b> / <b>Copy</b> button to copy the component’s code (React / TSX / JSX).</li>
        <li>Paste it here — Reskin runs it, with its packages (motion, gsap, three…), and it replaces this snapshot everywhere it’s used.</li></ol>
        <div class="bx-row">${fz.from ? `<button class="ghost" id="fzOpen">Open its page ${ic('square-arrow-out-up-right')}</button>` : ''}<button class="primary" id="fzPaste">Paste its code</button></div>
        <textarea id="fzCode" hidden spellcheck="false" placeholder="Paste the component’s code here — one file, or all its files at once (21st.dev’s “Copy all files”). TSX / JSX, or HTML with its CSS."></textarea>
        <div class="bx-row" id="fzRow" hidden><button class="primary" id="fzSave">Replace the snapshot with this code</button><span class="found" id="fzMsg"></span></div></div>`);
      if ($('fzOpen')) $('fzOpen').onclick = () => window.open(fz.from, '_blank', 'noopener');
      $('fzPaste').onclick = () => { $('fzCode').hidden = false; $('fzRow').hidden = false; $('fzCode').focus(); };
      $('fzSave').onclick = async () => {
        const code = mergePastedFiles($('fzCode').value.trim()); if (!code.trim()) return toast('Paste the code first');
        const kind = detectKind(code);
        $('fzMsg').textContent = 'Checking it runs…';
        try {
          const res = await runSandbox(id => kind === 'tsx' ? tsxDoc(code, id) : withProbe(code, id), 20000);
          if (!res || (!res.html || !res.html.replace(/<[^>]+>/g, '').trim()) && !/<(svg|canvas|img)/i.test(res.html || '')) throw new Error('It ran, but showed nothing');
        } catch (e) { $('fzMsg').textContent = `That code didn’t run here: ${e.message}. Check you copied the whole component.`; return; }
        Object.assign(c, { code, kind, tokens: null, libs: null, frozen: null, frozenV: 2, catV: 0, source: c.source === 'grabbed' ? 'pasted' : c.source });
        if (kind === 'tsx') { $('fzMsg').textContent = 'Checking our libraries…'; await checkLibraries(c); }
        comps.save(); toast(`“${c.name}” now runs its real code — everywhere it’s used`); renderLibrary();
      };
    }
    const lost = c.kind === 'tsx' ? missingFiles(c.code) : [];
    if (lost.length) joinPanel(c, lost);
    $('libDetail').appendChild($('compView')); $('compView').hidden = false;
    renderCompView();
    if (parseProps(c) && parseProps(c).fields.length) {
      const sec = document.createElement('div'); sec.className = 'bx-panel pp-panel';
      sec.innerHTML = `<div class="bx-h"><h3>${ic('settings')} Settings <small>· used everywhere this component appears</small></h3></div><div class="bx-pad" id="ppBox"></div>`;
      $('libDetail').prepend(sec);
      renderPropsPanel($('ppBox'), c, null, () => renderCompView());
    }
    return;
  }
  if (LIB.draft) return renderStyleEditor(box);
  const nS = state.saved.length, nC = comps.list.length, projects = listProjects();
  box.innerHTML = `
    <div class="lib-head"><h2>Library</h2>
      <div class="chips">${[['all', 'Everything'], ['projects', `Projects <small>${projects.length}</small>`], ['styles', `Styles <small>${nS}</small>`], ['components', `Components <small>${nC}</small>`]].map(([k, l]) => `<button data-lf="${k}" class="${LIB.filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span class="sp"></span>
      <a class="ghost" href="extension.html" style="text-decoration:none">${ic('puzzle')} Browser extension</a>
      <button class="ghost" id="libGrab" title="Open a saved page and click the part you want">${ic('scissors')} Grab from a page</button>
      <button class="ghost" id="libIcons" title="A .zip of SVG icons">Import icons (.zip)</button>
    </div>
    <section class="lib-sec" id="libProjectsSec" aria-labelledby="libProjectsH" ${['all', 'projects'].includes(LIB.filter) ? '' : 'hidden'}><h3 id="libProjectsH">Projects</h3><div id="libProjects"></div></section>
    <section class="lib-sec" id="libStylesSec" ${['all', 'styles'].includes(LIB.filter) ? '' : 'hidden'}><h3>Styles you saved</h3><div class="grid lib-grid" id="libStyles"></div></section>
    <section class="lib-sec" id="libCompsSec" ${['all', 'components'].includes(LIB.filter) ? '' : 'hidden'}><h3>Components</h3>
      <div class="lib-split"><nav class="lib-cats" id="libCats" aria-label="Component categories"></nav><div id="libComps"></div></div></section>`;
  box.querySelectorAll('[data-lf]').forEach(b => b.onclick = () => { LIB.filter = b.dataset.lf; renderLibrary(); });
  $('libGrab').onclick = () => pickTemplateFiles();
  $('libIcons').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.zip'; i.onchange = () => i.files[0] && importIconZip(i.files[0]); i.click(); };
  renderProjects(projects);
  // styles
  const g = $('libStyles');
  if (!nS) g.innerHTML = '<div class="empty">No saved styles yet. Save one from Studio’s filmstrip and it shows here.</div>';
  state.saved.forEach(s => {
    let t;
    try { t = tile(s); }
    catch (e) {   // one style that can't be drawn mustn't take the rest of the Library with it
      console.error('[reskin] saved style:', e);
      t = document.createElement('div'); t.className = 'empty'; t.textContent = `“${s.name || 'A saved style'}” couldn’t be shown.`;
      return g.appendChild(t);
    }
    const use = document.createElement('button'); use.className = 'primary lib-use'; use.textContent = s.live ? 'Preview' : 'Use in Studio';
    use.onclick = () => { if (s.live) return openModal(s); if (!state.model) return toast('Paste your site on the Explore tab first'); ensureProject(); B.project.style = s; saveProject(); setView('studio'); toast(`“${s.name}” is now your site’s style`); };
    const edit = document.createElement('button'); edit.className = 'ghost lib-use'; edit.innerHTML = ic('search') + ' Inspect &amp; edit';
    edit.onclick = () => editStyle(s);
    t.querySelector('.meta').append(edit, use);
    g.appendChild(t);
  });
  const fit = () => { const t = g.querySelector('.thumb'); if (t && t.clientWidth) g.style.setProperty('--s', t.clientWidth / 1280); };
  fit(); new ResizeObserver(fit).observe(g);
  // components: the existing library UI, moved in here
  $('libComps').appendChild($('comps')); $('comps').hidden = false;
  renderCats();
  renderComps();
}
/* ---- your projects: open, export or delete any of them ---- */
const sizeText = n => n >= 1e9 ? `${(n / 1e9).toFixed(n < 1e10 ? 1 : 0)} GB` : (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1e6).toFixed(1)} MB`);
function renderProjects(list) {
  const box = $('libProjects'), few = LIB.filter === 'projects' ? list : list.slice(0, 5), used = store.size();
  const row = p => {
    const n = pagesOf(p).length, open = !!B.project && B.project.id === p.id, lost = store.unsaved('reskin.projects', p.id);
    const when = p.updated ? new Date(p.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return `<li class="proj" data-p="${esc(p.id)}"><div class="proj-t"><b title="${esc(p.name)}">${esc(p.name)}</b>${open ? '<span class="bx-badge acc">Open</span>' : ''}${lost ? `<span class="bx-badge">${ic('triangle-alert')} Not saved</span>` : ''}
      <small>${[when && `Edited ${when}`, `${n} page${n > 1 ? 's' : ''}`, sizeText(JSON.stringify(p).length)].filter(Boolean).join(' · ')}</small></div>
      <button class="primary" data-do="open" aria-label="Open ${esc(p.name)} in Studio">${open ? 'Go to Studio' : 'Open'}</button>
      <button class="ghost" data-do="export" aria-label="Export ${esc(p.name)}" title="Download the finished site">Export</button>
      <button class="ghost proj-del" data-do="delete" aria-label="Delete ${esc(p.name)}">Delete</button></li>`;
  };
  box.innerHTML = (list.length ? `<ul class="projs">${few.map(row).join('')}</ul>` : '<div class="empty">No projects yet. Paste your site on the Explore tab, and it shows here.</div>') +
    (few.length < list.length ? `<button class="ghost" id="projAll">Show all ${list.length} projects</button>` : '') +
    `<p class="found proj-use">There’s no limit on how many projects you keep, only on space. Your projects, components and styles take up ${sizeText(used)} in this browser.<span id="projRoom"></span> To make room, export projects you want a copy of, then delete them. An export is a finished site, so it can’t be opened here as a project again.</p>`;
  store.room().then(r => { const el = $('projRoom'); if (el && r) el.textContent = ` It has about ${sizeText(Math.max(0, r.quota - r.usage))} free for this site.`; });
  if ($('projAll')) $('projAll').onclick = () => { LIB.filter = 'projects'; renderLibrary(); };
  box.querySelectorAll('[data-do]').forEach(b => b.onclick = async () => {
    const id = b.closest('[data-p]').dataset.p, p = listProjects().find(x => x.id === id); if (!p) return renderLibrary();
    if (b.dataset.do === 'open') { if (await openProject(p)) setView('studio'); }
    else if (b.dataset.do === 'export') { await exportProject(p); if (b.isConnected) b.focus(); }
    else {
      const y = scrollY, i = [...box.querySelectorAll('.proj')].indexOf(b.closest('.proj'));
      await deleteProject(id);
      scrollTo({ top: y, behavior: 'instant' });
      const left = [...document.querySelectorAll('#libProjects .proj-del')], next = left[Math.min(i, left.length - 1)] || document.querySelector('[data-lf="projects"]');
      if (next) next.focus({ preventScroll: true });
    }
  });
}
/* ---- edit a saved style: a draft until you save it, as a new style or over one you choose ---- */
async function editStyle(s) {
  if (!state.model) return toast('Paste your site on the Explore tab first');
  if (s.live && !designFor(s)) {
    toast('Opening its design…'); await restoreDesign(s);
    if (!designFor(s)) return toast(`Load “${s.target}” as the design first, then edit this style`, 5000);
    if (state.view !== 'library' || LIB.detail || LIB.draft) return;   // you've moved on
  }
  insStop();
  const code = JSON.stringify(s.tweaks || {});
  LIB.draft = { id: 'style:' + s.id, kind: 'style', name: s.name, style: s, from: s.id, code, was: code };
  renderLibrary(); window.scrollTo({ top: 0, behavior: 'instant' });
}
const styleChanged = () => !!LIB.draft && LIB.draft.code !== LIB.draft.was;
addEventListener('beforeunload', e => { if (styleChanged()) { e.preventDefault(); e.returnValue = ''; } });
function renderStyleEditor(box) {
  const d = LIB.draft;
  box.innerHTML = `<div class="lib-head"><button class="ghost" id="seBack">← Library</button><h2>${esc(d.name)}</h2><span class="sp"></span>
    <span class="found" id="seState" role="status"></span><button class="primary" id="seSave">Save changes…</button></div>
    <div class="cv-main"><div class="bx-panel"><div class="bx-frame desktop style-edit" id="seFrame"></div></div></div>`;
  $('seBack').onclick = async () => {
    if (styleChanged()) { const go = await askStyleSave(true); if (go === 'stay') return; if (go !== 'discard') return; }
    closeStyleEditor();
  };
  $('seSave').onclick = () => askStyleSave(false);
  insMount(d, $('seFrame')); INS.on = true;
  paintStyleEditor();
}
function paintStyleEditor() {
  if (!$('seSave')) return;
  $('seSave').disabled = !styleChanged();
  $('seState').textContent = styleChanged() ? 'Not saved yet' : 'No changes yet';
}
function closeStyleEditor() { LIB.draft = null; insStop(); if (state.view === 'library') renderLibrary(); }
// → the styles to keep. target: the id to overwrite (it keeps its name and place), or null for a new one called `name`.
function stylesWith(saved, style, tweaks, { target, name, id }) {
  const made = { ...style, tweaks: Object.keys(tweaks).length ? tweaks : undefined };
  if (target == null) return [{ ...made, id, name }, ...saved];
  return saved.map(x => (x.id === target ? { ...made, id: x.id, name: x.name } : x));
}
// Asks: a new style, or overwrite one (and which). → 'saved', 'discard' or 'stay'
function askStyleSave(leaving) {
  const draft = LIB.draft, names = new Set(state.saved.map(x => x.name));
  let name = `${draft.name} copy`; for (let n = 2; names.has(name); n++) name = `${draft.name} copy ${n}`;
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'signin style-save'; d.setAttribute('aria-labelledby', 'ssTitle');
    d.innerHTML = `<form method="dialog"><h2 id="ssTitle">Save your changes</h2>
      <p class="si-sub">Save them as a new style, or overwrite one you’ve already saved?</p>
      <label class="ss-opt"><input type="radio" name="how" value="new" checked><span><b>Save as a new style</b><small>“${esc(draft.name)}” stays as it is.</small></span></label>
      <label class="ss-field" data-for="new">Name<input id="ssName" maxlength="60" value="${esc(name)}"></label>
      <label class="ss-opt"><input type="radio" name="how" value="over" ${state.saved.length ? '' : 'disabled'}><span><b>Overwrite a saved style</b><small>It keeps its name, but its look is replaced. Pages that already use it don’t change.</small></span></label>
      <label class="ss-field" data-for="over" hidden>Style to overwrite<select id="ssWhich">${state.saved.map((x, i) => `<option value="${esc(x.id)}" ${x.id === draft.from ? 'selected' : ''}>${esc(x.name)} · ${esc(x.label || 'Style ' + (i + 1))}${x.id === draft.from ? ' (the one you’re editing)' : ''}</option>`).join('')}</select></label>
      <p class="si-err" id="ssErr" role="alert" hidden></p>
      <div class="si-row">${leaving ? '<button type="button" class="ghost" id="ssDrop">Discard changes</button>' : ''}<button type="button" class="ghost" id="ssStay">Keep editing</button><button type="submit" class="primary" id="ssGo">Save new style</button></div></form>`;
    let out = 'stay'; const q = sel => d.querySelector(sel), how = () => q('[name=how]:checked').value;
    const paint = () => {
      d.querySelectorAll('[data-for]').forEach(x => { x.hidden = x.dataset.for !== how(); });
      const w = state.saved.find(x => x.id === q('#ssWhich').value);
      q('#ssGo').textContent = how() === 'new' ? 'Save new style' : `Overwrite “${w ? w.name : ''}”`; q('#ssErr').hidden = true;
    };
    d.querySelectorAll('[name=how]').forEach(r => r.onchange = paint); q('#ssWhich').onchange = paint;
    q('#ssStay').onclick = () => d.close();
    if (leaving) q('#ssDrop').onclick = () => { out = 'discard'; d.close(); };
    let busySaving = false;
    q('form').onsubmit = async e => {
      e.preventDefault(); if (busySaving) return;
      const fail = m => { q('#ssErr').textContent = m; q('#ssErr').hidden = false; };
      const over = how() === 'over', target = over ? q('#ssWhich').value : null, called = q('#ssName').value.trim();
      if (!over && !called) { fail('Give the new style a name.'); return q('#ssName').focus(); }
      if (over && !state.saved.some(x => x.id === target)) return fail('That style isn’t saved any more. Choose another.');
      const before = state.saved, next = stylesWith(before, draft.style, JSON.parse(draft.code), { target, name: called, id: newId() });
      const made = over ? next.find(x => x.id === target) : next[0], old = over ? before.find(x => x.id === target) : null;
      busySaving = true; q('#ssGo').disabled = true;
      store.set('reskin.saved', next); await store.flush();
      busySaving = false; q('#ssGo').disabled = false;
      if (store.unsaved('reskin.saved', made.id)) {
        store.set('reskin.saved', before); store.flush();   // back to how it was
        return fail(`${noRoom() ? 'This browser’s storage is full' : 'Your browser couldn’t save it'}, so nothing was saved. Your changes are still open here. Keep this tab open, and delete something you don’t need from another tab.`);
      }
      state.saved = next; updateSavedCount();
      out = 'saved'; d.close(); closeStyleEditor();
      pushToast({ text: over ? `Overwrote “${made.name}”` : `Saved “${made.name}” as a new style`, ms: 12000, undo: () => {
        // only this change is undone: anything saved since stays
        const back = over ? state.saved.map(x => (x.id === made.id ? old : x)) : state.saved.filter(x => x.id !== made.id);
        store.set('reskin.saved', back);
        state.saved = back; updateSavedCount(); if (state.view === 'library' && !LIB.draft && !LIB.detail) renderLibrary();
        store.flush().then(() => { if (!SAVE.failed.has('styles')) toast('Undone'); });
      } });
    };
    d.addEventListener('close', () => { d.remove(); done(out); }, { once: true });
    document.body.appendChild(d); d.showModal(); q('[name=how]').focus();
  });
}
// Its code asks for files it didn't come with: add them here and they're joined to it, everywhere it's used. Undo takes them off.
function joinPanel(c, lost) {
  $('libDetail').insertAdjacentHTML('beforebegin', `<div class="frozen-help" id="joinHelp"><b>${ic('layers-2')} This component is missing ${lost.length > 1 ? lost.length + ' files' : 'a file'}:</b> ${lost.map(x => `<code>${esc(x)}</code>`).join(', ')}. Simple stand-ins are used for now, so some of it may not work.
    <div class="bx-row"><button class="primary" id="jnUp">Add files…</button><button class="ghost" id="jnPaste">Paste code</button></div>
    <textarea id="jnCode" hidden spellcheck="false" aria-label="The missing file’s code" placeholder="Paste a missing file. For more than one, press “Another file” between them."></textarea>
    <div class="bx-row" id="jnRow" hidden><button class="primary" id="jnSave">Join to this component</button><button class="ghost" id="jnMore">+ Another file</button></div></div>`);
  const join = async more => {
    more = more.filter(f => f.code.trim()); if (!more.length) return toast('Choose or paste the missing code first');
    const b = splitBundle(c.code), was = c.code, marked = /^\/\/ --- .+ ---$/m.test(b.js);
    // keep the files it's already made of apart, so each one's imports still point at the right file
    const own = marked ? splitPasted(b.js) : [{ name: (c.file || c.name.trim().toLowerCase().replace(/\s+/g, '-')) + '.tsx', code: b.js }];
    const next = joinFiles([...own, ...(b.css.trim() ? [{ name: 'styles.css', code: b.css }] : []), ...more]), left = next ? missingFiles(next) : lost;
    if (!next || left.length >= lost.length) return toast(`Those aren’t the missing files. It needs ${lost.join(', ')}.`, 5000);
    const put = code => { Object.assign(c, { code, tokens: null, libs: null, catV: 0 }); comps.save(); if (LIB.detail === c.id && state.view === 'library') renderLibrary(); };
    put(next); await checkLibraries(c); put(c.code);
    toastUndo(`Joined ${more.length} file${more.length > 1 ? 's' : ''} to “${c.name}”${left.length ? ` — still missing ${left.join(', ')}` : ''}`, () => put(was));
  };
  $('jnUp').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.tsx,.jsx,.ts,.js,.css'; i.onchange = async () => join(await readCode([...i.files])); i.click(); };
  $('jnPaste').onclick = () => { $('jnCode').hidden = $('jnRow').hidden = false; $('jnCode').focus(); };
  $('jnMore').onclick = () => nextFile($('jnCode'));
  $('jnSave').onclick = () => {
    // one pasted file has no name: it takes the one it's most likely to be
    const got = splitPasted($('jnCode').value), free = [...lost];
    join(got.map(f => /\.\w+$/.test(f.name) ? f : { name: got.length === 1 && free.length === 1 ? free[0] + '.ts' : '', code: f.code }));
  };
}
// each component tile: open its page, put it on your page, or apply its style
function libraryPatchComps() {
  const shown = comps.list.filter(c => comps.filter === 'All' || c.collection === comps.filter);
  let visible = 0;
  $('comps').querySelectorAll('.ctile').forEach((t, i) => {
    const c = shown[i]; if (!c) return;
    ensureLibs(c, () => { if (state.view === 'library') renderComps(); });
    const fz = frozenInfo(c);
    if (fz && !t.querySelector('.frozen-tag')) t.querySelector('.cthumb').insertAdjacentHTML('beforeend', `<span class="frozen-tag" title="${esc(fz.why)}">${ic('cloud-snow')} Snapshot — doesn’t react</span>`);
    const on = LIB.cat === 'all' || compCat(c) === LIB.cat;
    t.hidden = !on; if (on) visible++;
    if (!t.querySelector('.cat-tag')) t.querySelector('.cthumb').insertAdjacentHTML('beforeend', `<span class="cat-tag">${esc(catName(compCat(c)))}</span>`);
  });
  const grid = $('comps').querySelector('.cgrid'), none = grid && grid.querySelector('.cat-none');
  if (grid && !visible && shown.length && !none) grid.insertAdjacentHTML('beforeend', `<div class="empty cat-none">No ${esc(catName(LIB.cat).toLowerCase())} in this collection yet.</div>`);
  if (grid && visible && none) none.remove();
  if ($('libCats')) renderCats();
  $('comps').querySelectorAll('.ctile').forEach((t, i) => {
    const c = shown[i]; if (!c) return;
    const th = t.querySelector('.cthumb');
    if (c.icon) { th.querySelector('iframe') && th.querySelector('iframe').remove(); th.classList.add('icon'); th.insertAdjacentHTML('beforeend', `<img alt="" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.svg)}">`); }
    th.style.cursor = 'grab'; th.title = 'Click to open · press and hold to carry it onto your page';
    th.onclick = null;
    const open = () => { LIB.detail = c.id; renderLibrary(); };
    if (!t._carry) { t._carry = true; t.classList.add('carryable'); makeCarryable(t, c, open); }
    th.tabIndex = 0; th.setAttribute('role', 'button'); th.setAttribute('aria-label', `Open ${c.name}`);
    th.onkeydown = e => { if (e.target === th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); $('libBack').focus(); } };
    const use = t.querySelector('[data-use]');
    if (use) { use.textContent = 'Apply style'; use.title = 'Apply its style to your page…'; use.onclick = () => applyStyleDialog(c); }
    const put = document.createElement('button'); put.className = 'primary'; put.textContent = 'Put on my page';
    put.onclick = () => { S.flash = c.id; setView('studio'); toast(`Drag “${c.name}” from the rail onto your page`, 4000); };   // it glows in the rail
    if (use) use.before(put);
  });
}
{
  const rc = renderComps;
  renderComps = function () { rc.apply(this, arguments); if (state.view === 'library') libraryPatchComps(); updateSavedCount(); };
}

/* ---- components sort themselves into categories (like 21st.dev's sidebar) ---- */
// [key, name, glyph, words in its name / link, things in its code]
const CATS = [
  ['icons', 'Icons', ic('star'), null, null],
  ['nav', 'Navigation Menus', ic('menu'), /\b(nav|navbar|navigation|menu|header|dock|sidebar|breadcrumb)/, /<nav\b|role="navigation"/],
  ['footers', 'Footers', ic('panel-bottom'), /\bfooter/, /<footer\b/],
  ['heroes', 'Heroes', ic('panel-top'), /\b(hero|landing|banner|splash)/, null],
  ['pricing', 'Pricing Sections', ic('dollar-sign'), /(pric|plans?\b|billing|subscri|checkout|payment)/, /\/\s?mo\b|per month|\/month|billed (yearly|monthly)/],
  ['cta', 'Calls to Action', ic('send'), /\b(cta|call.to.action|get.started|sign.?up|newsletter|waitlist|join)/, null],
  ['features', 'Features', ic('grid-2x2'), /\b(feature|benefit|bento|how.it.works)/, null],
  ['testimonials', 'Testimonials', ic('message-square-text'), /(testimonial|review|quote)/, /<blockquote\b/],
  ['faq', 'FAQs', ic('circle-question-mark'), /\b(faq|accordion|question)/, /<details\b/],
  ['galleries', 'Galleries', ic('images'), /(gallery|carousel|slider|slideshow|lightbox)/, null],
  ['marquees', 'Marquees & Logos', ic('unfold-horizontal'), /(marquee|ticker|logo.?cloud|clients|logos)/, /@keyframes[^{]*(marquee|scroll|ticker)/],
  ['stats', 'Stats & KPIs', ic('chart-bar'), /\b(stats?|kpi|metric|counter|dashboard|chart|analytics)/, null],
  ['backgrounds', 'Backgrounds', ic('layers-2'), /(background|gradient|shader|aurora|particles|noise|beams|spotlight)/, /<canvas\b/],
  ['buttons', 'Buttons', ic('pointer'), /\b(button|btn)/, null],
  ['cards', 'Cards', ic('columns-3'), /\bcards?\b/, null],
  ['forms', 'Forms & Inputs', ic('clipboard-list'), /\b(form|input|search|login|sign.?in|contact|textarea|otp)/, /<form\b/],
  ['toggles', 'Toggles & Checkboxes', ic('square-check'), /(toggle|switch|checkbox|radio)/, /type="?(checkbox|radio)/],
  ['loaders', 'Loaders', ic('refresh-cw'), /(loader|loading|spinner|progress|skeleton)/, null],
  ['dialogs', 'Dialogs & Popups', ic('message-square'), /(modal|dialog|popup|popover|tooltip|toast|drawer|sheet)/, /<dialog\b|role="dialog"/],
  ['tabs', 'Tabs', ic('kanban'), /\b(tabs?|segmented)\b/, /role="tablist"/],
  ['badges', 'Badges & Tags', ic('tag'), /\b(badge|chip|tag|pill)s?\b/, null],
  ['files', 'Files & Folders', ic('folder'), /(folder|files?\b|upload|dropzone)/, null],
  ['text', 'Text Effects', 'Aa', /(text|typewriter|heading|letter|glitch|word)/, null],
  ['other', 'Other', ic('puzzle'), null, null],
];
const CAT_V = 5;   // bump when the rules change, so saved components get sorted again
const catName = k => (CATS.find(x => x[0] === k) || CATS[CATS.length - 1])[1];
function compCat(c) {
  if (c.catV === CAT_V && c.cat) return c.cat;
  c.cat = sortComp(c); c.catV = CAT_V;
  clearTimeout(compCat.t); compCat.t = setTimeout(() => comps.save(), 400);   // keep it, quietly
  return c.cat;
}
function sortComp(c) {
  if (c.icon) return 'icons';
  const named = [c.name, c.collection].join(' ').toLowerCase(), link = String(c.url || '').toLowerCase();
  for (const src of [named, link]) for (const k of CATS) if (k[3] && k[3].test(src)) return k[0];
  const code = String(c.code || '').slice(0, 60000), lower = code.toLowerCase();
  for (const k of CATS) if (k[4] && k[4].test(lower)) return k[0];
  // what does its page actually hold? the first real element tells a lot
  const body = (lower.split(/<body[^>]*>/)[1] || lower).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|\sstyle="[^"]*"/g, '');
  const first = (/<([a-z][a-z0-9-]*)/.exec(body.replace(/<(div|span|main|section)\b[^>]*>\s*/g, '')) || [])[1];
  if (first === 'button' || (first === 'a' && body.length < 1500)) return 'buttons';
  if (first === 'svg' && body.length < 4000) return 'icons';
  if (first === 'input') return /checkbox|radio/.test(body) ? 'toggles' : 'forms';
  // a heading with a button, link or picture under it is a card; a heading on its own is a text effect
  if (/^h[1-3]$/.test(first) && body.length < 6000) return /<(button|a|img)\b/.test(body) ? 'cards' : 'text';
  // otherwise: the category whose words show up most in its code (at least a few times)
  let best = 'other', top = 2;
  for (const k of CATS) { if (!k[3]) continue; const n = (body.match(new RegExp(k[3].source, 'g')) || []).length; if (n > top) { top = n; best = k[0]; } }   // in its markup, not its CSS
  return best;
}
function renderCats() {
  const nav = $('libCats'); if (!nav) return;
  const pool = comps.list.filter(c => comps.filter === 'All' || c.collection === comps.filter);
  const counts = {}; pool.forEach(c => { const k = compCat(c); counts[k] = (counts[k] || 0) + 1; });
  if (LIB.cat !== 'all' && !counts[LIB.cat]) LIB.cat = 'all';
  nav.innerHTML = `<button data-cat="all" class="${LIB.cat === 'all' ? 'on' : ''}"><i>${ic('layout-grid')}</i><span>All components</span><small>${pool.length}</small></button>` +
    CATS.filter(k => counts[k[0]]).map(([k, n, g]) => `<button data-cat="${k}" class="${LIB.cat === k ? 'on' : ''}"><i>${g}</i><span>${esc(n)}</span><small>${counts[k]}</small></button>`).join('');
  nav.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { LIB.cat = b.dataset.cat; LIBS.open = null; renderComps(); });
  paintLibNav(nav);
}

/* ------------------------------------------------------------------ 3. ⚙ page settings sheet */
function openGear() {
  if (!state.model) { toast('Paste your site first'); return; }
  let g = $('gearSheet');
  if (!g) {
    g = document.createElement('div'); g.id = 'gearSheet'; g.className = 'gear';
    g.innerHTML = `<div class="gear-box"><div class="gear-h"><h3>Page settings</h3><span class="found">Colours, hero and images for your page</span><button class="icon" id="gearX" title="Close (Esc)" aria-label="Close">${ic('x')}</button></div><div class="gear-body" id="gearBody"></div></div>`;
    document.body.appendChild(g);
    g.addEventListener('click', e => { if (e.target === g) closeGear(); });
    $('gearX').onclick = closeGear;
  }
  g.hidden = false;
  $('gearBody').appendChild($('adv')); $('adv').hidden = false;
  if (!state.styles.length) state.styles = batch(12, state.mood, true);
  renderAdvanced();
}
function closeGear() {
  const g = $('gearSheet'); if (!g || g.hidden) return;
  g.hidden = true;
  $('results').insertBefore($('adv'), $('comps')); $('adv').hidden = true;
  if (state.view === 'studio') renderStudio();
}
{
  // while the sheet is open, the page behind it follows every change
  const ra = renderAdvanced;
  renderAdvanced = function () {
    ra.apply(this, arguments);
    if ($('gearSheet') && !$('gearSheet').hidden && state.view === 'studio') { clearTimeout(openGear.t); openGear.t = setTimeout(() => { renderStudioPreview(); if (typeof renderFilm === 'function') renderFilm(); }, 250); }
  };
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  closeGear(); closeGrab(); closeCtx();
  const ms = $('motionSheet'); if (ms && !ms.hidden) ms.hidden = true;   // "How it moves"
  const dl = document.querySelector('.st-dlg'); if (dl) { dl.remove(); if (dl.__back && dl.__back.isConnected) dl.__back.focus(); }   // "Apply style to…"
});

/* ------------------------------------------------------------------ 4. the app wears your style */
// on: the "Page style" button. rest: the style night mode set aside — only that one: choosing another is worn as usual.
// (The old setting, reskin.wear, isn't read: night mode used to switch it off for good.)
const APP_LOOK = { on: store.get('reskin.pageStyle', true), rest: store.get('reskin.restStyle', null) };
const wearing = (look, s) => !!(s && s.pal && look.on && look.rest !== s.id);
function restStyle(id) { if (APP_LOOK.rest !== id) { APP_LOOK.rest = id; store.set('reskin.restStyle', id); } }
function familyOf(s, which) {
  if (s.font && s.font[which]) return s.font[which];
  const parts = String(s.fontLabel || '').split(' + ');
  return which === 'd' ? parts[0] : parts[1] || parts[0];
}
// how each family of generated styles moves (imported designs bring their own, read by the probe)
const ARCH_MOTION = {
  minimal: { ease: 'cubic-bezier(.2,.7,.2,1)', dur: 180, hover: 'color' }, corporate: { ease: 'ease-out', dur: 200, hover: 'lift' },
  dark: { ease: 'cubic-bezier(.16,1,.3,1)', dur: 280, hover: 'glow' }, bold: { ease: 'cubic-bezier(.3,1.6,.6,1)', dur: 140, hover: 'grow' },
  playful: { ease: 'cubic-bezier(.34,1.56,.64,1)', dur: 320, hover: 'grow' }, elegant: { ease: 'cubic-bezier(.22,1,.36,1)', dur: 450, hover: 'color' },
  brutalist: { ease: 'steps(2)', dur: 90, hover: 'lift' }, retro: { ease: 'cubic-bezier(.3,1.4,.6,1)', dur: 220, hover: 'grow' },
  glass: { ease: 'cubic-bezier(.16,1,.3,1)', dur: 320, hover: 'glow' }, editorial: { ease: 'ease', dur: 250, hover: 'color' },
  maison: { ease: 'cubic-bezier(.22,1,.36,1)', dur: 450, hover: 'color' }, noir: { ease: 'cubic-bezier(.22,1,.36,1)', dur: 450, hover: 'color' },
  swiss: { ease: 'cubic-bezier(.2,.7,.2,1)', dur: 200, hover: 'color' }, studio: { ease: 'cubic-bezier(.16,1,.3,1)', dur: 260, hover: 'lift' }, block: { ease: 'cubic-bezier(.2,.7,.2,1)', dur: 220, hover: 'color' },
};
const designTokens = s => s && s.arch === 'target' && state.tgt && state.tgt.tokens && (!s.target || s.target === state.tgt.tokens.name || s.target === state.tgt.name) ? state.tgt.tokens : null;
let worn = null;
function wearStyle(s) {
  const r = document.documentElement.style, body = document.body;
  const keys = ['--bg', '--panel', '--ink', '--muted', '--line', '--accent', '--accent-ink', '--chip', '--accent-soft', '--field', '--well', '--stage', 'color-scheme', '--font-b', '--font-d',
    '--btn-r', '--btn-shadow', '--btn-w', '--btn-tt', '--btn-ls', '--btn-bw', '--app-r', '--head-w', '--head-ls', '--head-tt', '--ease', '--dur'];
  const clear = () => { keys.forEach(k => r.removeProperty(k)); body.classList.remove('wearing', 'mo-lift', 'mo-grow', 'mo-glow', 'mo-color'); const f = $('appFaces'); if (f) f.innerHTML = ''; };
  if (!wearing(APP_LOOK, s)) { clear(); worn = null; updateLookBtn(s); return; }
  if (B.project && B.project.style.id === s.id) restStyle(null);   // another style is on the page now
  const T = designTokens(s);
  const p = (typeof withOverrides === 'function' ? withOverrides(s) : s).pal || s.pal;
  const col = x => (x && String(x).trim()) || null, css = x => Array.isArray(x) ? Cx.css(x) : col(x);
  const set = (k, v) => { if (v != null && v !== '') r.setProperty(k, String(v)); else r.removeProperty(k); };
  // colours
  const page = col(p.bodyBg) || col(p.bg);   // can be a gradient
  // the plain colour something shows as: see-through colours over what's behind them, gradients as the middle of their colours
  const shows = (c, under) => {
    const cx = (wearStyle.cx = wearStyle.cx || Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }));
    const one = x => { cx.globalCompositeOperation = 'copy'; cx.fillStyle = under || '#fff'; cx.fillRect(0, 0, 1, 1); cx.globalCompositeOperation = 'source-over'; cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = x; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const parts = /gradient/.test(c) ? (c.match(/#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\([^()]*\)|(?:oklch|oklab|lab|lch)\([^()]*\)/gi) || []).filter(x => !/[,/]\s*0(\.0+)?\s*\)$/.test(x)).map(one) : [one(c)];
    return parts.length ? `rgb(${[0, 1, 2].map(i => Math.round(parts.reduce((t, x) => t + x[i], 0) / parts.length)).join(', ')})` : under || '#fff';
  };
  const bg = page && shows(page), seeThrough = col(p.card) || col(p.surface) || bg;
  let panel = seeThrough && shows(seeThrough, bg);
  // Reskin's panels sit on the page colour and its text sits on both: a style's text colour can suit its page but not
  // its cards (light text on a dark site with light cards). Keep whichever ink reads on both.
  const lumOf = c => { try { const v = cssToRgb(c).slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; } catch { return null; } };
  const cr = (a, b) => { const x = lumOf(a), y = lumOf(b); return x == null || y == null ? 21 : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const readable = (want, on) => { const opts = [want, '#151413', '#ffffff'].filter(Boolean); return opts.find(o => on.every(b => !b || cr(o, b) >= 4.5)) || opts.sort((a, b) => Math.min(...on.map(x => cr(b, x))) - Math.min(...on.map(x => cr(a, x))))[0]; };
  // a see-through panel takes on the page's colour, which may suit neither light nor dark words: deepen it until its own do
  if (panel && col(p.text) && /gradient/.test(page || '') && lumOf(p.text) > 0.5) for (let i = 0; i < 12 && cr(p.text, panel) < 7.5; i++) panel = Cx.css(Cx.mix(cssToRgb(panel), [0, 0, 0], 0.1));
  const ink = col(p.text) ? readable(col(p.text), /gradient/.test(page || '') ? [panel] : [panel, bg]) : null;
  const accInk = col(p.accent) ? readable(col(p.accentText) || Cx.css(Cx.on(cssToRgb(p.accent))), [col(p.accent)]) : null;
  set('--bg', page); set('--panel', panel); set('--ink', ink); set('--muted', ink !== col(p.text) || /gradient/.test(page || '') ? `color-mix(in srgb, ${ink} 78%, ${panel})` : col(p.muted) || (p.text && `color-mix(in srgb, ${p.text} 62%, ${bg})`));
  set('--line', col(p.border) || (p.text && `color-mix(in srgb, ${p.text} 14%, ${bg})`));
  set('--accent', col(p.accent)); set('--accent-ink', accInk); set('--chip', col(p.surface) && (/gradient/.test(page || '') ? `color-mix(in srgb, ${panel} 88%, ${ink})` : shows(p.surface, panel)));
  set('--accent-soft', `color-mix(in srgb, ${col(p.accent)} 10%, ${panel})`);
  // the quieter surfaces (fields, empty frames, the stage behind a preview) follow the style too, light or dark
  const darkStyle = (lumOf(bg) ?? 1) < 0.2;
  set('--field', `color-mix(in srgb, ${panel} 94%, ${ink || col(p.text) || '#000'})`);
  set('--well', `color-mix(in srgb, ${bg} 88%, ${ink || col(p.text) || '#000'})`);
  set('--stage', `color-mix(in srgb, ${bg} ${darkStyle ? 70 : 82}%, ${darkStyle ? '#000' : '#8a8178'})`);
  set('color-scheme', darkStyle ? 'dark' : 'light');
  // buttons take the input's shape
  const tb = T && T.btn;
  const radius = tb && tb.radius != null ? Math.min(tb.radius, 999) : s.btnR != null ? s.btnR : null;
  set('--btn-r', radius != null ? (radius >= 999 ? '999px' : radius + 'px') : null);
  set('--btn-shadow', tb ? (tb.shadow || 'none') : s.btnShadow || null);
  set('--btn-w', tb ? tb.weight : s.arch === 'bold' || s.arch === 'brutalist' || s.arch === 'block' ? 800 : null);
  set('--btn-tt', tb && tb.transform && tb.transform !== 'none' ? tb.transform : s.caps ? 'uppercase' : null);
  set('--btn-ls', tb && tb.ls && tb.ls !== 'normal' ? tb.ls : null);
  set('--btn-bw', tb && tb.bw ? tb.bw + 'px' : s.bw > 1 ? s.bw + 'px' : null);
  set('--app-r', s.r != null ? Math.min(Math.max(s.r, 2), 24) + 'px' : null);
  // fonts: generated styles from Google Fonts; imported designs bring their own files
  let faces = $('appFaces'); if (!faces) { faces = document.createElement('div'); faces.id = 'appFaces'; faces.hidden = true; document.head.appendChild(faces); }
  if (T) {
    if (faces.dataset.k !== T.name) {   // built as elements, never as markup: font data holding </style> must stay text
      faces.replaceChildren(...(T.fontLinks || []).map(l => { const k = document.createElement('link'); k.rel = 'stylesheet'; k.href = l; return k; }));
      if (T.faces) { const st = document.createElement('style'); st.textContent = T.faces; faces.appendChild(st); }
      faces.dataset.k = T.name;
    }
    set('--font-d', T.headFont ? `${T.headFont}, Georgia, serif` : null); set('--font-b', T.bodyFont ? `${T.bodyFont}, Inter, system-ui, sans-serif` : null);
    set('--head-w', T.headWeight || null); set('--head-ls', T.headLs ? T.headLs + 'em' : null); set('--head-tt', T.headCaps ? 'uppercase' : null);
  } else {
    faces.innerHTML = ''; faces.dataset.k = '';
    if (s.font && s.font.d) {
      let l = $('appFonts'); if (!l) { l = document.createElement('link'); l.id = 'appFonts'; l.rel = 'stylesheet'; document.head.appendChild(l); }
      const href = fontLink([s.font.d, s.font.b]); if (l.href !== href) l.href = href;
    }
    const d = familyOf(s, 'd'), b = familyOf(s, 'b');
    set('--font-b', b ? `'${b}', Inter, system-ui, sans-serif` : null); set('--font-d', d ? `'${d}', Georgia, serif` : null);
    set('--head-w', s.dw || null); set('--head-ls', s.dls && s.dls !== '0em' ? s.dls : null); set('--head-tt', s.caps ? 'uppercase' : null);
  }
  // motion: the design's own timing and hover feel, or the style family's
  const M = (T && T.motion) || ARCH_MOTION[s.arch] || {};
  set('--ease', M.ease || null); set('--dur', M.dur ? Math.max(80, Math.min(700, M.dur)) + 'ms' : null);
  body.classList.remove('mo-lift', 'mo-grow', 'mo-glow', 'mo-color'); if (M.hover) body.classList.add('mo-' + M.hover);
  body.classList.add('wearing');
  // feel the change: the app settles into the new look
  if (worn !== s.id) { worn = s.id; body.classList.remove('restyle'); void body.offsetWidth; body.classList.add('restyle'); clearTimeout(wearStyle.t); wearStyle.t = setTimeout(() => body.classList.remove('restyle'), 900); }
  updateLookBtn(s);
}
function updateLookBtn(s) {
  const b = $('lookBtn'); if (!b) return;
  b.hidden = !(B.project && (state.view === 'studio'));
  const on = wearing(APP_LOOK, s);
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Reskin is wearing your page’s style — click for Reskin’s own look' : 'Let Reskin wear your page’s style';
}

/* ------------------------------------------------------------------ night mode */
// Reskin's own look, light or dark: your choice (saved), else your device's setting. index.html sets it before paint.
const prefersDark = matchMedia('(prefers-color-scheme: dark)');
const themeNow = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
function setTheme(t, save) {
  document.documentElement.dataset.theme = t;
  if (save) store.set('reskin.theme', t);
  const b = $('themeBtn'); if (!b) return;
  b.setAttribute('aria-pressed', String(t === 'dark'));
  const lbl = t === 'dark' ? 'Night mode is on — switch to day' : 'Night mode';
  b.title = lbl; b.setAttribute('aria-label', lbl);
  b.firstElementChild.innerHTML = ic(t === 'dark' ? 'sun' : 'moon');
}
prefersDark.addEventListener('change', e => { if (!store.get('reskin.theme', null)) setTheme(e.matches ? 'dark' : 'light'); });
function toggleTheme() {
  const t = themeNow() === 'dark' ? 'light' : 'dark';
  setTheme(t, true);
  // while Reskin wears your page's colours the theme can't show: hand it back to Reskin's own look, until another style is chosen
  if (worn) { restStyle(worn); wearStyle(state.view === 'studio' && B.project ? B.project.style : null); toast(`Night mode ${t === 'dark' ? 'on' : 'off'} — choose a style, or press “Page style”, to put your page’s look back on Reskin`, 5000); }
}
// previews (the full-page modal) dress the app too
{
  const om = openModal, cm = closeModal;
  openModal = function (s) { om.apply(this, arguments); wearStyle(s); };
  closeModal = function () { cm.apply(this, arguments); wearStyle(state.view === 'studio' && B.project ? B.project.style : null); };
}

/* ---- "How it moves": what the imported design animates, and how it's built ---- */
const MOTION_ICON = { 'split-letters': 'Aa', 'split-words': 'Ab', typewriter: ic('pencil'), scramble: '#', marquee: ic('unfold-horizontal'), 'fade-up': ic('arrow-up'), 'blur-in': ic('eye-closed'), wipe: ic('panel-left'), spin: ic('rotate-cw'), flow: ic('wind'), pulse: ic('activity'), zoom: ic('search'), fade: ic('eye'), reveal: ic('arrow-down'), canvas: ic('image'), pointer: ic('pointer'), hover: ic('hand'), smooth: ic('unfold-vertical'), blink: ic('eye-closed'), custom: ic('sparkles') };
const REPLAY = { 'split-letters': 'Your heading is re-split letter by letter with the same timing.', 'split-words': 'Your heading is re-split word by word with the same timing.',
  typewriter: 'Your title types itself out the same way.', scramble: 'Your title scrambles and settles the same way.', hover: 'Reskin’s own buttons now react like this too.' };
function showMotion() {
  const T = state.tgt && state.tgt.tokens, M = T && T.motion;
  let g = $('motionSheet');
  if (!g) { g = document.createElement('div'); g.id = 'motionSheet'; g.className = 'gear'; document.body.appendChild(g); g.addEventListener('click', e => { if (e.target === g || e.target.closest('[data-x]')) g.hidden = true; }); }
  g.hidden = false;
  const items = (M && M.items) || [];
  g.innerHTML = `<div class="gear-box"><div class="gear-h"><h3>How “${esc(T ? T.name : 'this design')}” moves</h3><button class="icon" data-x title="Close" aria-label="Close">${ic('x')}</button></div>
    <div class="gear-body mo-body">
      ${items.length ? `<p class="found">Reskin watched the design while it loaded and read its stylesheets and scripts. Here’s what moves, and how it’s made:</p>
      ${items.map(it => `<div class="mo-item"><i>${MOTION_ICON[it.kind] || ic('sparkles')}</i><div><b>${esc(it.title)}</b><span>${esc(it.how)}</span>${REPLAY[it.kind] ? `<em>${ic('check')} ${esc(REPLAY[it.kind])}</em>` : ''}</div><small class="mo-tech ${it.tech}">${it.tech === 'js' ? 'JavaScript' : 'CSS'}</small></div>`).join('')}`
      : `<p class="found">${M ? 'Nothing moves on its own in this design: it’s a still page.' : 'Load the design again to read its motion (designs sampled before this update don’t have it).'}</p>`}
      ${M && (M.libs || []).length ? `<h4>Built with</h4><div class="mo-libs">${M.libs.map(l => `<span>${esc(l)}</span>`).join('')}</div>` : ''}
      ${M && (M.ease || M.dur) ? `<h4>Its timing</h4><p class="found">${M.dur ? `Buttons and links change in about <b>${M.dur} ms</b>` : ''}${M.ease ? ` with <code>${esc(M.ease)}</code> easing` : ''}. Reskin’s own buttons, hovers and transitions now use the same rhythm.</p>` : ''}
    </div></div>`;
}
// Explore's design card gets the button too, once the design has been read
{
  const rt = renderTargetCard;
  renderTargetCard = function () {
    rt.apply(this, arguments);
    const T = state.tgt && state.tgt.tokens; if (!T || !T.motion) return;
    const body = $('tgtBody'); if (!body || body.querySelector('.mo-open')) return;
    const n = (T.motion.items || []).length, b = document.createElement('button');
    b.className = 'ghost mo-open'; b.textContent = n ? `✦ How it moves (${n})` : '✦ How it moves'; b.onclick = showMotion;
    body.appendChild(b);
  };
}

/* ---- component settings: read a React component's props from its code, and let people set them ---- */
const SKIP_PROPS = /^(className|style|children|ref|key|as|asChild|on[A-Z]\w*)$/;
const IMAGE_PROP = /(image|img|src|photo|picture|avatar|logo|cover|poster|thumbnail|background(image)?|bg(image)?)$/i;
function matchBrace(code, i) {   // index of the brace that closes the one at i (skips strings)
  let d = 0, q = null;
  for (let k = i; k < code.length; k++) {
    const ch = code[k];
    if (q) { if (ch === '\\') k++; else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') q = ch;
    else if (ch === '{' || ch === '(' || ch === '[') d++;
    else if (ch === '}' || ch === ')' || ch === ']') { d--; if (!d) return k; }
  }
  return -1;
}
function splitTop(str) {   // split on commas that aren't inside brackets or strings
  const out = []; let d = 0, q = null, cur = '';
  for (let k = 0; k < str.length; k++) {
    const ch = str[k];
    if (q) { cur += ch; if (ch === '\\') { cur += str[++k] || ''; } else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') q = ch;
    if ('{([' .includes(ch)) d++; if ('})]'.includes(ch)) d--;
    if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}
function literal(v) {
  v = v.trim();
  if (/^(['"`])[\s\S]*\1$/.test(v) && !/\$\{/.test(v)) return { t: 'string', v: v.slice(1, -1) };
  if (/^-?\d*\.?\d+(e-?\d+)?$/i.test(v)) return { t: 'number', v: +v };
  if (v === 'true' || v === 'false') return { t: 'boolean', v: v === 'true' };
  return null;
}
const PP_V = 4;
function parseProps(c) {
  if (c.kind !== 'tsx') return null;
  // cached with the parser's version: when the parser learns something new, saved components are read again
  // (a cache read back from storage has lost its sample filler, a function: read the code again)
  if (c._pp && c._pp.code === c.code && c._pp.v === PP_V && (!c._pp.res || typeof c._pp.res.samples === 'function')) return c._pp.res;
  const code = splitBundle(c.code).js;
  // every component that takes destructured props; the one with the most props is "the" component
  const found = [];
  const re = /(?:export\s+(?:default\s+)?)?(?:function\s+([A-Z]\w*)\s*(?:<[^>()]*>)?\s*\(|const\s+([A-Z]\w*)\s*(?::[^=]+)?=\s*(?:React\.)?(?:(?:forwardRef|memo)\s*(?:<[^()]*?>)?\s*\(\s*(?:(?:React\.)?(?:forwardRef|memo)\s*(?:<[^()]*?>)?\s*\(\s*)?(?:function\s*\w*\s*)?)?\(?)\s*\{/g;
  let m;
  while ((m = re.exec(code))) {
    const name = m[1] || m[2], open = re.lastIndex - 1, close = matchBrace(code, open);
    if (close < 0) continue;
    const props = [];
    splitTop(code.slice(open + 1, close)).forEach(part => {
      if (part.startsWith('...')) return;
      const mm = /^([A-Za-z_$][\w$]*)\s*(?::\s*[A-Za-z_$][\w$]*)?\s*(?:=\s*([\s\S]+))?$/.exec(part);
      if (!mm || SKIP_PROPS.test(mm[1])) return;
      props.push({ name: mm[1], def: mm[2] != null ? literal(mm[2]) : null, raw: mm[2] });
    });
    const typed = /^\s*:\s*([A-Z]\w*)/.exec(code.slice(close + 1, close + 120)) || /(?:forwardRef|memo)\s*<[^,>]+,\s*([A-Z]\w*)/.exec(m[0]);   // ({ … }: Props) or forwardRef<El, Props>
    const its = /^\s*:\s*\{/.exec(code.slice(close + 1, close + 40)), from = its ? close + its[0].length : -1, to = its ? matchBrace(code, from) : -1;   // ({ … }: { … }), typed in place
    const inner = code.slice(open + 1, close), kids = /(^|[,{\s])children\b/.test(inner) || /\.\.\.\w+/.test(inner);
    if (props.length || kids) found.push({ name, props, type: typed ? typed[1] : null, inline: to > 0 ? code.slice(from + 1, to) : null, kids });
  }
  // settings written other ways: `function Lens(props)` unpacked inside (`const { blur = 8 } = props`, `props.blur ?? 8`),
  // a defaults object merged in (`{ ...DEFAULTS, ...props }`), or `Lens.defaultProps = { … }`
  const objFields = txt => splitTop(txt).map(p => /^([A-Za-z_$][\w$]*)\s*[:=]\s*([\s\S]+)$/.exec(p) || /^([A-Za-z_$][\w$]*)$/.exec(p)).filter(Boolean)
    .filter(x => !SKIP_PROPS.test(x[1])).map(x => ({ name: x[1], def: x[2] != null ? literal(x[2]) : null, raw: x[2] }));
  const objAt = i => { const o = code.indexOf('{', i); const e = o >= 0 ? matchBrace(code, o) : -1; return e > 0 ? code.slice(o + 1, e) : ''; };
  const constObj = n => { const m2 = new RegExp('(?:const|let|var)\\s+' + n + '\\s*(?::[^=]+)?=\\s*\\{').exec(code); return m2 ? objAt(m2.index + m2[0].length - 1) : ''; };
  const pre = /(?:function\s+([A-Z]\w*)\s*(?:<[^>()]*>)?\s*\(\s*(\w+)|const\s+([A-Z]\w*)\s*(?::[^=]+)?=\s*(?:React\.)?(?:(?:forwardRef|memo)\s*(?:<[^()]*?>)?\s*\(\s*)?(?:function\s*\w*\s*)?\(\s*(\w+))\s*(?::\s*[\w$.<>\[\]]+)?\s*[,)]/g;
  let pm;
  while ((pm = pre.exec(code))) {
    const name = pm[1] || pm[3], arg = pm[2] || pm[4]; if (!arg || /^(ref|_)$/.test(arg)) continue;
    const bo = code.indexOf('{', pre.lastIndex), be = bo >= 0 ? matchBrace(code, bo) : -1, body = be > 0 ? code.slice(bo, be) : code.slice(pre.lastIndex, pre.lastIndex + 4000);
    const props = [], add = list => list.forEach(p => { if (!props.some(q => q.name === p.name)) props.push(p); });
    const un = new RegExp('(?:const|let|var)\\s*\\{([^}]*)\\}\\s*=\\s*' + arg + '\\b').exec(body);
    if (un) add(objFields(un[1]).map(p => ({ ...p, name: p.name })));
    for (const u of body.matchAll(new RegExp('\\b' + arg + '\\.(\\w+)(?:\\s*(?:\\?\\?|\\|\\|)\\s*(-?[\\d.]+|true|false|"[^"]*"|\'[^\']*\'))?', 'g'))) if (!SKIP_PROPS.test(u[1])) add([{ name: u[1], def: u[2] ? literal(u[2]) : null, raw: u[2] }]);
    const spread = new RegExp('\\{\\s*\\.\\.\\.(\\w+)\\s*,\\s*\\.\\.\\.' + arg + '\\b').exec(body) || new RegExp('Object\\.assign\\(\\s*\\{\\s*\\}\\s*,\\s*(\\w+)\\s*,\\s*' + arg + '\\b').exec(body);
    if (spread) add(objFields(constObj(spread[1])));
    const dp = new RegExp(name + '\\.defaultProps\\s*=\\s*\\{').exec(code); if (dp) add(objFields(objAt(dp.index + dp[0].length - 1)));
    // a default given in more than one place: keep the one with a value
    props.forEach(p => { if (!p.def) { const o = objFields(constObj(spread ? spread[1] : '__none__')).find(q => q.name === p.name); if (o) { p.def = o.def; p.raw = o.raw; } } });
    if (props.length && !found.some(f => f.name === name)) found.push({ name, props, type: null, kids: /\b(?:props|\w+)\.children\b/.test(body) });
  }
  // defaultProps for a component whose props were destructured without defaults
  found.forEach(f => { const dp = new RegExp(f.name + '\\.defaultProps\\s*=\\s*\\{').exec(code); if (!dp) return; objFields(objAt(dp.index + dp[0].length - 1)).forEach(d => { const p = f.props.find(q => q.name === d.name); if (p && !p.def) { p.def = d.def; p.raw = d.raw; } else if (!p) f.props.push(d); }); });
  if (!found.length) { c._pp = { code: c.code, v: PP_V, res: null }; return null; }
  // "the" component: what the file exports by default, else the export named like the component, else the exported one
  // with the most settings — never an internal piece (a compass's single tick) just because it takes more props
  const def = (/export\s+default\s+(?:function\s+|const\s+)?([A-Z]\w*)/.exec(code) || [])[1];
  const exported = new Set([...code.matchAll(/export\s+(?:const|function)\s+([A-Z]\w*)/g)].map(x => x[1]).concat(...[...code.matchAll(/export\s*\{([^}]*)\}/g)].map(x => x[1].split(',').map(y => y.trim().split(/\s+as\s+/).pop()))));
  const key = String(c.name || '').replace(/[^a-z0-9]/gi, '').toLowerCase(), most = (a, b) => b.props.length - a.props.length;
  const main = found.find(f => f.name === def) || found.find(f => f.name.toLowerCase() === key) || found.filter(f => exported.has(f.name)).sort(most)[0] || found.sort(most)[0];
  // what the component itself tells us about each prop
  const arrays = [...code.matchAll(/const\s+\w+\s*=\s*\[([^\]]*)\]/g)].map(x => [...x[1].matchAll(/['"]([^'"]+)['"]/g)].map(y => y[1])).filter(x => x.length > 1);
  const seed = {};
  const use = new RegExp('<' + main.name + '\\b([^>]*)>', 'g'); let u;
  while ((u = use.exec(code))) for (const a of u[1].matchAll(/(\w+)=(?:"([^"]*)"|'([^']*)'|\{(-?[\d.]+|true|false|"[^"]*"|'[^']*')\})/g)) {
    const val = a[2] ?? a[3] ?? a[4]; if (val == null) continue;
    seed[a[1]] = a[4] != null ? (literal(a[4]) || { v: val }).v : val;
  }
  const fields = main.props.map(pr => {
    const n = pr.name, d = pr.def, f = { name: n, label: n.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, x => x.toUpperCase()), def: d ? d.v : undefined };
    const union = new RegExp('\\b' + n + '\\??\\s*:\\s*((?:[\'"][^\'"]+[\'"]\\s*\\|\\s*)+[\'"][^\'"]+[\'"])').exec(code);
    const cl = new RegExp('clamp\\(\\s*' + n + '\\s*,\\s*(-?[\\d.]+)\\s*,\\s*(-?[\\d.]+)').exec(code);
    if (union) { f.type = 'select'; f.options = [...union[1].matchAll(/['"]([^'"]+)['"]/g)].map(x => x[1]); }
    else if (d && d.t === 'string' && arrays.some(a => a.includes(d.v))) { f.type = 'select'; f.options = arrays.find(a => a.includes(d.v)); }
    else if (d && d.t === 'boolean') f.type = 'toggle';
    else if (d && d.t === 'number') {
      f.type = 'range';
      if (cl) { f.min = +cl[1]; f.max = +cl[2]; }
      else if (d.v >= 0 && d.v <= 1 && !Number.isInteger(d.v)) { f.min = 0; f.max = 1; }
      else { f.min = 0; f.max = Math.max(10, Math.ceil(Math.abs(d.v) * 3)); }
      f.step = f.max - f.min <= 2 ? 0.01 : f.max - f.min <= 20 && !Number.isInteger(d.v) ? 0.1 : 1;
    }
    else if (IMAGE_PROP.test(n)) f.type = 'image';
    else if (/colou?r$/i.test(n) || (d && d.t === 'string' && /^(#[0-9a-f]{3,8}|rgb|hsl)/i.test(d.v))) f.type = 'color';
    else if (!d || d.t === 'string') f.type = 'text';
    else return null;
    return f;
  }).filter(Boolean);
  // shows what you put inside it (a button's words): give it words, or it renders empty
  // (passing its settings on to an <input> doesn't count: that can't have anything inside)
  const kids = main.kids && (/\{\s*children\s*\}/.test(code) || (/\{\.\.\.\w+\}/.test(code) && !/<(?:\w+\.)?(?:input|textarea|select|img|hr|br)\b/i.test(code)));
  const res = { main: main.name, fields, seed, samples: sampleProps(code, main), kids };
  c._pp = { code: c.code, v: PP_V, res };
  return res;
}
// the props a component shows with: what its own code passes in its demo, then its Library settings, then this placement's
function mountFor(c, extra) {
  const P = parseProps(c); if (!P || (!P.fields.length && !P.kids)) return null;
  // it came with its own demo (21st.dev's "Copy all files", a Usage file): show that, the way its author meant it,
  // until you change one of its settings
  if (!extra && !(c.props && Object.keys(c.props).length) && P.main) {
    const code = splitBundle(c.code).js, d = (/export\s+default\s+(?:function\s+)?([A-Z]\w*)/.exec(code) || [])[1];
    // (or it needs no settings at all: what has settings is only a piece of it)
    if (d && d !== P.main && (new RegExp('<' + P.main + '\\b').test(code) || new RegExp('(?:function\\s+' + d + '\\s*\\(\\s*\\)|const\\s+' + d + '\\s*(?::[^=]+)?=\\s*(?:async\\s*)?\\(\\s*\\)\\s*=>)').test(code))) return null;
  }
  const props = { ...P.seed, ...(c.props || {}), ...(extra || {}) };
  // required settings with no value would crash it or leave it blank: fill them from their types (a list of links
  // gets your site's own menu), else by kind — never by component
  const S = typeof P.samples === 'function' ? P.samples() : P.samples || {}, TY = (P.samples && P.samples.types) || {};
  Object.keys(S).forEach(k => { if (!(k in props)) props[k] = S[k]; });
  // a required setting nothing can fill: show the component the way its own file does (its demo), not crashed
  if ((S.__missing || []).some(k => !(k in props))) return null;
  if (P.kids && !('children' in props)) { const m = typeof state !== 'undefined' && state.model; props.children = (m && m.navCta && m.navCta.text) || (m && m.hero && m.hero.buttons && m.hero.buttons[0] && m.hero.buttons[0].text) || 'Get started'; }
  P.fields.forEach(f => {
    if (f.name in props || f.def !== undefined) return;
    if (f.type === 'image') props[f.name] = placeholderImage();
    else if (f.type === 'text' && (!TY[f.name] || /^string\s*(\||$)/.test(TY[f.name]))) props[f.name] = f.label;   // a number setting never gets words
  });
  return Object.keys(props).length ? { name: P.main, props } : null;
}
// Sample values for required settings, read from the component's TypeScript types: `links: CompassNavLink[]` with
// { label, href, angle } becomes a few real-looking links — your site's menu when it has one.
function sampleProps(code, main) {
  if (!main || !(main.type || main.inline)) return {};
  const body = name => {
    const m = new RegExp(`(?:interface\\s+${name}\\b[^{]*|type\\s+${name}\\s*=\\s*)\\{`).exec(code); if (!m) return null;
    const open = m.index + m[0].length - 1, close = matchBrace(code, open); return close > 0 ? code.slice(open + 1, close) : null;
  };
  const fieldsOf = txt => {
    const out = []; if (!txt) return out;
    txt = txt.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    // a comma inside Record<string, …> isn't between two settings
    splitTop(txt.replace(/<[^<>]*>/g, g => g.replace(/,/g, ' ')).replace(/;/g, ',').replace(/\n/g, ',')).forEach(part => { const m = /^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)(\?)?\s*:\s*([\s\S]+)$/.exec(part); if (m) out.push({ name: m[1], opt: !!m[2], type: m[3].trim() }); });
    return out;
  };
  const own = fieldsOf(main.type ? body(main.type) : main.inline), defaults = new Set(main.props.filter(p => p.def != null || p.raw != null).map(p => p.name));
  const LINKY = /^(label|title|name|text)$/i, HREF = /^(href|url|link|to|path)$/i;
  const value = (f, i, n, nav) => {
    const k = f.name, t = f.type;
    if (/\[\]$|^Array</.test(t)) return undefined;
    if (/^(React\.)?ReactNode\b/.test(t)) return /icon/i.test(k) ? undefined : LINKY.test(k) ? (nav ? nav.text : `Item ${i + 1}`) : 'A short line about this item.';
    if (/^(number|bigint)\b/.test(t)) return /angle|deg|bearing|rotation|heading/i.test(k) ? Math.round(i * 360 / Math.max(n, 1)) : /index|order|position/i.test(k) ? i : i + 1;
    if (/^boolean\b/.test(t)) return i === 0 && /active|selected|current|open/i.test(k);
    if (/^string\b|^['"]/.test(t) || !/[A-Z(<{]/.test(t[0])) {
      if (/^['"]/.test(t)) return (/^['"]([^'"]*)['"]/.exec(t) || [])[1];
      if (HREF.test(k)) return nav ? nav.href : '#';
      if (LINKY.test(k)) return nav ? nav.text : `Item ${i + 1}`;
      if (/^(id|key|value|slug)$/i.test(k)) return nav ? nav.text.toLowerCase().replace(/\W+/g, '-') : `item-${i + 1}`;
      if (/desc|subtitle|caption|body|content/i.test(k)) return 'A short line about this item.';
      if (/src|image|img|photo|avatar|cover|thumb/i.test(k)) return placeholderImage();
      if (/colou?r/i.test(k)) return '#6d5efc';
      return /icon/i.test(k) ? undefined : `${k.replace(/([a-z])([A-Z])/g, '$1 $2')}`;
    }
    return undefined;
  };
  // computed when mounted, so a list of links follows the site loaded at that moment
  const fn = () => {
    const out = {}, missing = [], nav = typeof state !== 'undefined' && state.model && state.model.nav && state.model.nav.length >= 2 ? state.model.nav.slice(0, 8) : null;
    Object.defineProperty(out, '__missing', { value: missing });   // not a prop: required settings no sample could fill
    const LIST = /^(?:readonly\s+)?(?:([A-Z]\w*)|(\{[\s\S]*\})|(string|number))\[\]$|^Array<(?:([A-Z]\w*)|(\{[\s\S]*\})|(string|number))>$/;
    // nothing it must have, but it can show a list: without one it shows nothing
    const must = own.some(f => !f.opt && !defaults.has(f.name)), only = must ? null : own.find(f => f.opt && !defaults.has(f.name) && LIST.test(f.type));
    own.forEach(f => {
      if ((f.opt && f !== only) || defaults.has(f.name) || SKIP_PROPS.test(f.name)) return;
      const arr = LIST.exec(f.type), named = arr && (arr[1] || arr[4]), inPlace = arr && (arr[2] || arr[5]), plain = arr && (arr[3] || arr[6]);
      if (plain) out[f.name] = plain === 'number' ? [12, 28, 19, 34, 26] : nav ? nav.slice(0, 5).map(x => x.text) : ['First', 'Second', 'Third'];
      else if (arr) {
        const item = fieldsOf(named ? body(named) : inPlace.slice(1, -1)); if (!item.length) return;
        // an item needs something Reskin can't make up (an icon component, a function): half-made items would crash it,
        // so leave the list to the component's own demo
        if (item.some(x => !x.opt && value(x, 0, 1, nav ? nav[0] : null) === undefined)) { missing.push(f.name); return; }
        const linky = item.some(x => LINKY.test(x.name)) && item.some(x => HREF.test(x.name));
        const src = linky && nav ? nav : Array.from({ length: 5 }, () => null), n = src.length;
        out[f.name] = src.map((nv, i) => { const o = {}; item.forEach(x => { const v = value(x, i, n, nv); if (v !== undefined && (!x.opt || HREF.test(x.name) || LINKY.test(x.name) || /angle|deg/i.test(x.name))) o[x.name] = v; }); return o; });
      } else {
        const v = value(f, 0, 1, null); if (v !== undefined) out[f.name] = v;
      }
    });
    // a table's rows: one value for each of its columns
    own.forEach(f => {
      if (f.opt || f.name in out || !/^(?:Record<string\s[\s\S]*>\[\]|Array<Record<string\s[\s\S]*>>)$/.test(f.type)) return;
      const cols = Object.values(out).find(v => Array.isArray(v) && v.length && v[0] && typeof v[0].key === 'string');
      if (cols) out[f.name] = [1, 2, 3].map(n => Object.fromEntries(cols.map(c => [c.key, `${c.label || c.key} ${n}`]))); else missing.push(f.name);
    });
    return out;
  };
  fn.types = Object.fromEntries(own.map(f => [f.name, f.type]));
  return fn;
}
// a picture from the user's own site if there is one, else a soft neutral placeholder
function placeholderImage() {
  const im = state.model && state.model.images && state.model.images.find(i => i && i.src);
  if (im) try { return resolveSrc(im.src); } catch {}
  return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9e4dc"/><stop offset="1" stop-color="#cfc7bb"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/><path d="M250 400l110-130 80 90 60-60 110 100z" fill="#b5ab9d"/><circle cx="520" cy="220" r="40" fill="#b5ab9d"/></svg>');
}
// owner: null → the component's own settings (Library); otherwise a placement (a tile edit or an added block)
function renderPropsPanel(box, c, owner, onChange) {
  const P = parseProps(c);
  if (!P || !P.fields.length) { box.innerHTML = '<p class="st-muted">This component has no settings Reskin can read.</p>'; return; }
  const base = { ...P.seed, ...(owner ? c.props || {} : {}) }, mine = owner ? (owner.props || (owner.props = {})) : (c.props || (c.props = {}));
  const val = f => f.name in mine ? mine[f.name] : f.name in base ? base[f.name] : f.def;
  const pool = state.model ? [...state.model.images, ...state.extraImgs].slice(0, 12) : [];
  box.innerHTML = `<div class="pp">${P.fields.map(f => {
    const v = val(f), id = 'pp_' + f.name, changed = f.name in mine;
    let ctl = '';
    if (f.type === 'select') ctl = `<select id="${id}">${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (f.type === 'toggle') ctl = `<label class="pp-tog"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><span></span></label>`;
    else if (f.type === 'range') ctl = `<input type="range" id="${id}" min="${f.min}" max="${f.max}" step="${f.step}" value="${v ?? f.min}"><output>${v ?? ''}</output>`;
    else if (f.type === 'color') ctl = `<input type="color" id="${id}" value="${toHex(v || '#000000')}"><code>${esc(v || '')}</code>`;
    else if (f.type === 'image') ctl = `<div class="pp-img">${v ? `<img src="${esc(v)}" alt="">` : '<i>No picture</i>'}
        <div class="pp-img-acts"><button class="ghost" data-up="${f.name}">Upload…</button><button class="ghost" data-url="${f.name}">Link…</button>${v ? `<button class="ghost" data-clr="${f.name}" title="Remove" aria-label="Remove">${ic('x')}</button>` : ''}</div>
        ${pool.length ? `<div class="pp-pool">${pool.map((im, i) => `<button title="${esc(im.alt || 'From your site')}" data-pool="${f.name}" data-i="${i}" style="background-image:url('${cssUrl(resolveSrc(im.src))}')"></button>`).join('')}</div>` : ''}</div>`;
    else ctl = `<input type="text" id="${id}" value="${esc(v ?? '')}">`;
    return `<div class="pp-row ${f.type}"><span class="pp-name">${esc(f.label)}${changed ? ' <em title="Changed here">•</em>' : ''}</span><div class="pp-ctl">${ctl}</div></div>`;
  }).join('')}
    <button class="ghost pp-reset" id="ppReset">Reset to the component’s own settings</button></div>`;
  let t = null;
  const commit = (name, value, now) => {
    mine[name] = value;
    clearTimeout(t); t = setTimeout(() => { saveIt(); onChange(); }, now ? 0 : 350);
  };
  const saveIt = () => { if (owner) saveProject(); else comps.save(); };
  P.fields.forEach(f => {
    const el = box.querySelector('#pp_' + CSS.escape(f.name)); if (!el) return;   // this box's own controls: the inspector shows a second copy
    if (f.type === 'range') el.oninput = () => { el.nextElementSibling.textContent = el.value; commit(f.name, +el.value); };
    else if (f.type === 'toggle') el.onchange = () => commit(f.name, el.checked, true);
    else if (f.type === 'color') el.oninput = () => { el.nextElementSibling.textContent = el.value; commit(f.name, el.value); };
    else el.onchange = () => commit(f.name, el.value, true);
  });
  const redraw = () => renderPropsPanel(box, c, owner, onChange);
  box.querySelectorAll('[data-up]').forEach(b => b.onclick = () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
    i.onchange = async () => { const f = i.files[0]; if (!f) return; if (f.size > 4e6) return toast('Pick a picture under 4 MB'); mine[b.dataset.up] = await readDataUrl(f); saveIt(); onChange(); redraw(); };
    i.click();
  });
  box.querySelectorAll('[data-url]').forEach(b => b.onclick = () => { const u = prompt('Picture address (https://…)'); if (u && /^https?:\/\//.test(u.trim())) { mine[b.dataset.url] = u.trim(); saveIt(); onChange(); redraw(); } });
  box.querySelectorAll('[data-clr]').forEach(b => b.onclick = () => { mine[b.dataset.clr] = ''; saveIt(); onChange(); redraw(); });
  box.querySelectorAll('[data-pool]').forEach(b => b.onclick = () => { mine[b.dataset.pool] = resolveSrc(pool[+b.dataset.i].src); saveIt(); onChange(); redraw(); });
  box.querySelector('#ppReset').onclick = () => { Object.keys(mine).forEach(k => delete mine[k]); saveIt(); onChange(); redraw(); };
}

/* ------------------------------------------------------------------ 5. grab a part of a page as a component */
// runs inside the page you opened: hover to see parts, click to choose, then it can copy that part with its look
function __rkGrab() {
  var sel = null, hov = null;
  var st = document.createElement('style');
  st.textContent = '[data-rkg-hov]{outline:2px dashed #ff5b37!important;outline-offset:2px;cursor:crosshair!important}[data-rkg-sel]{outline:3px solid #ff5b37!important;outline-offset:2px}';
  document.head.appendChild(st);
  function label(el) { var t = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('alt') || '').trim().split('\n')[0].replace(/\s+/g, ' ').slice(0, 40); return t || el.tagName.toLowerCase(); }
  function info() { var r = sel.getBoundingClientRect(); parent.postMessage({ rkGrabSel: { label: label(sel), tag: sel.tagName.toLowerCase(), w: Math.round(r.width), h: Math.round(r.height), kids: sel.children.length } }, '*'); }
  function choose(el) { if (sel) sel.removeAttribute('data-rkg-sel'); sel = el; if (sel) { sel.setAttribute('data-rkg-sel', ''); info(); } }
  document.addEventListener('mouseover', function (e) { if (hov) hov.removeAttribute('data-rkg-hov'); hov = e.target; if (hov !== document.body && hov !== document.documentElement) hov.setAttribute('data-rkg-hov', ''); }, true);
  document.addEventListener('click', function (e) { if (e.altKey) return; e.preventDefault(); e.stopPropagation(); var t = e.target; var c = t.closest('button,a,[role=button]'); choose(c && c.contains(t) && c.getBoundingClientRect().width < innerWidth * 0.6 ? c : t); }, true);
  document.addEventListener('submit', function (e) { e.preventDefault(); }, true);

  // copy the chosen part: its HTML with every element's computed look written onto it,
  // plus the fonts, keyframes and ::before/::after it needs, so it looks the same anywhere
  var PROPS = ['display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'box-sizing', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'outline', 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'background-clip',
    'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration', 'text-shadow', 'white-space', 'word-spacing',
    'box-shadow', 'opacity', 'transform', 'transform-origin', 'transition', 'animation', 'filter', 'backdrop-filter', 'mix-blend-mode', 'overflow', 'cursor', 'object-fit', 'object-position', 'aspect-ratio', 'vertical-align',
    'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-self', 'align-content', 'gap', 'row-gap', 'column-gap', 'flex-grow', 'flex-shrink', 'flex-basis', 'order',
    'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row', 'grid-auto-flow', 'fill', 'stroke', 'stroke-width', 'list-style', 'clip-path', 'mask-image', '-webkit-mask-image', 'content'];
  var SIZED = /^(IMG|SVG|VIDEO|CANVAS|PICTURE|IFRAME|INPUT|svg)$/;
  var defs = {};
  function defaults(tag) {
    if (defs[tag]) return defs[tag];
    var box = document.createElement('div'); box.style.cssText = 'all:initial;position:absolute;left:-9999px;top:0';
    var el = document.createElement(tag); box.appendChild(el); document.body.appendChild(box);
    var cs = getComputedStyle(el), d = {}; PROPS.forEach(function (p) { d[p] = cs.getPropertyValue(p); });
    box.remove(); return (defs[tag] = d);
  }
  function styleText(el, isRoot) {
    var cs = getComputedStyle(el), d = defaults(el.tagName.toLowerCase()), out = [];
    PROPS.forEach(function (p) {
      if (p === 'content') return;
      var v = cs.getPropertyValue(p); if (!v || v === d[p]) return;
      if (isRoot && /^(margin|top|right|bottom|left|position|z-index|grid-|order|align-self|flex-grow|flex-shrink|flex-basis)/.test(p)) return;
      if ((p === 'width' || p === 'height' || /^(min|max)-/.test(p)) && !SIZED.test(el.tagName) && !(isRoot && el.children.length === 0)) {
        if (!(p === 'width' && isRoot && /inline|flex|grid/.test(cs.display) === false)) return;
      }
      out.push(p + ':' + v);
    });
    return out.join(';');
  }
  var pseudo = [], n = 0, fams = {}, anims = {};
  function walk(src, dst, isRoot) {
    var cs = getComputedStyle(src);
    fams[cs.fontFamily] = 1; if (cs.animationName && cs.animationName !== 'none') cs.animationName.split(',').forEach(function (a) { anims[a.trim()] = 1; });
    if (dst.nodeType === 1) {
      dst.removeAttribute('data-rkg-sel'); dst.removeAttribute('data-rkg-hov');
      dst.setAttribute('style', styleText(src, isRoot));
      ['::before', '::after'].forEach(function (ps) {
        var p = getComputedStyle(src, ps); if (!p.content || p.content === 'none' || p.content === 'normal') return;
        var cls = 'rkg' + (++n); dst.classList.add(cls);
        var rules = []; PROPS.forEach(function (k) { var v = p.getPropertyValue(k); if (v && v !== 'auto' && v !== 'none' && v !== 'normal' && v !== '0px') rules.push(k + ':' + v); });
        rules.push('content:' + p.content); pseudo.push('.' + cls + ps + '{' + rules.join(';') + '}');
      });
    }
    for (var i = 0, a = src.children, b = dst.children; i < a.length; i++) if (b[i]) walk(a[i], b[i], false);
  }
  function sheetsText(test) {
    var out = [];
    for (var i = 0; i < document.styleSheets.length; i++) {
      var rs; try { rs = document.styleSheets[i].cssRules; } catch (e) { continue; }
      for (var j = 0; j < (rs ? rs.length : 0); j++) if (test(rs[j])) out.push(rs[j].cssText);
    }
    return out.join('\n');
  }
  function bgBehind(el) { for (var x = el; x; x = x.parentElement) { var c = getComputedStyle(x).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; } return '#fff'; }
  function take() {
    if (!sel) return;
    if (hov) hov.removeAttribute('data-rkg-hov');
    sel.removeAttribute('data-rkg-sel');   // our highlight must not be copied as part of its look
    var clone = sel.cloneNode(true); pseudo = []; fams = {}; anims = {};
    walk(sel, clone, true);
    sel.setAttribute('data-rkg-sel', '');
    clone.querySelectorAll('script').forEach(function (s) { s.remove(); });
    var faces = sheetsText(function (r) { return r.type === 5; });                                     // @font-face
    var keys = sheetsText(function (r) { return r.type === 7 && anims[r.name]; });                       // @keyframes it uses
    var links = Array.prototype.map.call(document.querySelectorAll('link[rel=stylesheet][href*="fonts.googleapis"]'), function (l) { return l.outerHTML; }).join('');
    var html = '<!doctype html><html><head><meta charset="utf-8">' + links + '<style>' + faces + '\n' + keys + '\n' + pseudo.join('\n') +
      '\nhtml,body{margin:0}body{min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:' + bgBehind(sel.parentElement) + '}</style></head><body>' + clone.outerHTML + '</body></html>';
    parent.postMessage({ rkGrabbed: { html: html, label: label(sel) } }, '*');
  }
  addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.rkGrabCmd === 'up' && sel && sel.parentElement && sel.parentElement !== document.body) choose(sel.parentElement);
    if (d.rkGrabCmd === 'down' && sel && sel.firstElementChild) choose(sel.firstElementChild);
    if (d.rkGrabCmd === 'take') take();
  });
}
const GRAB = { name: '', sel: null };
function pickTemplateFiles() {
  const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.html,.htm,.css,.js,image/*,font/*,.woff,.woff2,.ttf,.otf,.svg,.avif,.webp';
  i.onchange = () => i.files.length && openGrab([...i.files]);
  i.click();
  toast('Pick the saved page — and its _files folder contents too, so images load', 4000);
}
async function openGrab(files) {
  const { main, assets } = splitFiles(await pageFiles(files));
  if (!main || !/\.html?$/i.test(main.name)) { toast('Choose a saved page (.htm / .html)'); return; }
  busy('Opening the page…');
  let html;
  try { const prep = await prepareHtml(await main.text(), assets); html = prep.html; if (prep.missing && prep.missing.length) toast(`${prep.missing.length} file(s) from its _files folder weren’t included — some images may be missing`, 4500); }
  finally { busy(null); }
  GRAB.name = main.name.replace(/\.[^.]+$/, ''); GRAB.sel = null;
  let g = $('grabSheet');
  if (!g) { g = document.createElement('div'); g.id = 'grabSheet'; g.className = 'grab'; document.body.appendChild(g); }
  g.hidden = false;
  g.innerHTML = `<div class="grab-bar">
      <div><b>Grab from “${esc(GRAB.name)}”</b><span class="found" id="grabInfo">Click the part you want — a button, a card, a menu… (Alt-click uses the page normally)</span></div>
      <div class="bx-row"><button class="ghost" id="grabUp" disabled title="Choose the part around it">${ic('arrow-up-from-line')} Bigger</button><button class="ghost" id="grabDown" disabled title="Choose the part inside it">${ic('arrow-down-to-line')} Smaller</button>
        <input id="grabName" placeholder="Name" style="font:inherit;font-size:13px;border:1px solid var(--line);border-radius:8px;padding:6px 9px;width:170px;background:var(--panel);color:var(--ink)">
        <button class="primary" id="grabTake" disabled style="height:36px;padding:0 14px;font-size:13.5px">Save as component</button>
        <button class="icon" id="grabX" title="Close (Esc)">✕</button></div></div>
    <div class="grab-stage"><iframe id="grabFrame" sandbox="allow-scripts" title="Page to grab from"></iframe></div>`;
  $('grabFrame').srcdoc = injectEnd(html, `<script>(${__rkGrab})();<\/script>`);
  $('grabX').onclick = closeGrab;
  $('grabUp').onclick = () => $('grabFrame').contentWindow.postMessage({ rkGrabCmd: 'up' }, '*');
  $('grabDown').onclick = () => $('grabFrame').contentWindow.postMessage({ rkGrabCmd: 'down' }, '*');
  $('grabTake').onclick = () => { $('grabTake').disabled = true; $('grabTake').innerHTML = '<span class="spin"></span>Copying…'; $('grabFrame').contentWindow.postMessage({ rkGrabCmd: 'take' }, '*'); };
}
function closeGrab() { const g = $('grabSheet'); if (g && !g.hidden) { g.hidden = true; g.innerHTML = ''; } }
addEventListener('message', e => {
  const d = e.data || {}, f = $('grabFrame');
  if (!f || e.source !== f.contentWindow) return;
  if (d.rkGrabSel) {
    const s = GRAB.sel = d.rkGrabSel;
    $('grabInfo').textContent = `Chosen: ${s.label} — a ${s.tag}, ${s.w}×${s.h}px. Bigger / Smaller to adjust.`;
    ['grabUp', 'grabDown', 'grabTake'].forEach(id => { $(id).disabled = false; });
    if (!$('grabName').value || $('grabName').dataset.auto) { $('grabName').value = titleCase(s.label).slice(0, 40); $('grabName').dataset.auto = '1'; }
  }
  if (d.rkGrabbed) {
    const name = ($('grabName').value || d.rkGrabbed.label || 'Grabbed part').trim();
    comps.list.unshift({ id: newId(), collection: `From ${GRAB.name}`.slice(0, 40), created: Date.now(), name, source: 'grabbed', kind: 'html', code: d.rkGrabbed.html });
    comps.save();
    closeGrab();
    toast(`Saved “${name}” to your Library`);
    LIB.filter = 'components'; comps.filter = 'All';
    if (state.view === 'library') renderLibrary(); else setView('library');
  }
});

/* ------------------------------------------------------------------ 6. icon packs: a .zip of SVGs */
async function unzipText(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer), out = [];
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That isn’t a zip file');
  let p = dv.getUint32(e + 16, true); const count = dv.getUint16(e + 10, true);
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!/\.svg$/i.test(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = buf.subarray(start, start + csize);
    let data = raw;
    if (method === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else if (method !== 0) continue;
    out.push({ name: name.split('/').pop(), text: new TextDecoder().decode(data) });
  }
  return out;
}
async function importIconZip(file) {
  try {
    busy('Reading icons…');
    const files = await unzipText(file);
    if (!files.length) { toast('No SVG files in that zip'); return; }
    const coll = 'Icons · ' + file.name.replace(/\.zip$/i, '').slice(0, 30), seen = new Set(comps.list.filter(c => c.icon).map(c => c.svg));
    let n = 0;
    files.forEach(f => {
      const svg = f.text.replace(/<\?xml[^>]*>/, '').replace(/<script[\s\S]*?<\/script>/gi, '').trim();
      if (!/^<svg/i.test(svg) || seen.has(svg)) return; seen.add(svg);
      const label = (/aria-label="([^"]+)"/.exec(svg) || [])[1] || f.name.replace(/\.svg$/i, '');
      comps.list.push({ id: newId(), collection: coll, created: Date.now(), name: titleCase(label), source: 'icon', kind: 'html', icon: true, svg,
        code: `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}body{min-height:100vh;display:grid;place-items:center;color:#151413}svg{width:64px;height:auto;max-height:64px}</style></head><body>${svg}</body></html>` });
      n++;
    });
    comps.save();
    LIB.filter = 'components'; comps.filter = coll;
    toast(`Added ${n} icons to “${coll}”`);
    renderLibrary();
  } catch (e) { toast(e.message || 'Couldn’t read that zip', 4000); }
  finally { busy(null); }
}

/* ------------------------------------------------------------------ 7. right-click menu (Studio canvas) */
// a clear sheet behind the menu takes the click that closes it: the page is in its own frame, whose clicks the app never hears
function closeCtx() { ['ctxMenu', 'ctxOff'].forEach(id => { const x = $(id); if (x) x.remove(); }); }
function openCtx(x, y, items) {
  closeCtx();
  const off = document.createElement('div'); off.id = 'ctxOff'; off.onpointerdown = off.onwheel = closeCtx;
  document.body.appendChild(off);
  const m = document.createElement('div'); m.id = 'ctxMenu'; m.className = 'ctx'; m.tabIndex = -1;
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}" ${it.danger ? 'class="danger"' : ''}><i>${it.icon || ''}</i>${esc(it.label)}${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</button>`).join('');
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  m.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { closeCtx(); items[+b.dataset.i].run(); });
  m.focus({ preventScroll: true });   // so Esc reaches the app, not the page's frame
}

/* ------------------------------------------------------------------ 8. Reskin's own colour picker */
// Every <input type="color"> in the app opens this instead of the operating system's dialog. It sets the input's
// value and fires the usual input / change events, so the panels that use colour inputs don't need to know.
const CP = { el: null, input: null, start: null };
const hexOf = rgb => '#' + rgb.slice(0, 3).map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
function hsvToRgb(h, s, v) { const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5) * 255, f(3) * 255, f(1) * 255]; }
function rgbToHsv([r, g, b]) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
function pageSwatches() {
  const out = [], add = c => { try { const h = hexOf(Array.isArray(c) ? c : cssToRgb(c)); if (!out.includes(h)) out.push(h); } catch {} };
  const st = B.project && B.project.style;
  if (st && st.pal) { const p = (typeof withOverrides === 'function' ? withOverrides(st) : st).pal; ['accent', 'text', 'bg', 'surface', 'card', 'muted', 'border', 'accentText'].forEach(k => p[k] && !/gradient/.test(p[k]) && add(p[k])); }
  const T = state.tgt && state.tgt.tokens;
  if (T) { [T.accent, T.text, T.bg, T.surface, ...(T.palette || [])].filter(Boolean).forEach(add); }
  if (brandColor()) add(brandColor());
  return out.slice(0, 16);
}
function closeColorPop(commit = true) {
  if (!CP.el) return;
  const input = CP.input, changed = input && input.value !== CP.start;
  CP.el.remove(); CP.el = null; CP.input = null;
  if (commit && changed) {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const r = store.get('reskin.recentColors', []).filter(c => c !== input.value); r.unshift(input.value); store.set('reskin.recentColors', r.slice(0, 8));
  }
}
function openColorPop(input) {
  closeColorPop();
  CP.input = input; CP.start = input.value;
  let [h, sa, v] = rgbToHsv(cssToRgb(input.value || '#000000'));
  const pop = CP.el = document.createElement('div'); pop.className = 'cpop';
  const sw = (list, title) => list.length ? `<div class="cp-sec"><b>${title}</b><div class="cp-sw">${list.map(c => `<button type="button" data-c="${c}" title="${c}" style="--c:${c}"></button>`).join('')}</div></div>` : '';
  pop.innerHTML = `${sw(pageSwatches(), 'On your page')}${sw(store.get('reskin.recentColors', []), 'Recent')}
    <div class="cp-sv"><i class="cp-knob"></i></div>
    <input class="cp-hue" type="range" min="0" max="360" step="1" aria-label="Hue">
    <div class="cp-row"><span class="cp-now"></span><input class="cp-hex" spellcheck="false" maxlength="7" aria-label="Hex colour">
      ${window.EyeDropper ? '<button type="button" class="ghost cp-drop" title="Pick a colour from the screen" aria-label="Pick a colour from the screen">' + ic('pointer') + '</button>' : ''}
      <button type="button" class="primary cp-ok">Done</button></div>`;
  document.body.appendChild(pop);
  const q = sel => pop.querySelector(sel), sv = q('.cp-sv'), knob = q('.cp-knob'), hue = q('.cp-hue'), hex = q('.cp-hex'), now = q('.cp-now');
  const paint = (fire = true) => {
    const c = hexOf(hsvToRgb(h, sa, v));
    sv.style.setProperty('--hue', `hsl(${h} 100% 50%)`); knob.style.left = sa * 100 + '%'; knob.style.top = (1 - v) * 100 + '%';
    hue.value = h; now.style.background = c; if (document.activeElement !== hex) hex.value = c;
    if (fire && input.value !== c) { input.value = c; input.dispatchEvent(new Event('input', { bubbles: true })); }
  };
  const setHex = c => { try { [h, sa, v] = rgbToHsv(cssToRgb(c)); paint(); } catch {} };
  sv.addEventListener('pointerdown', e => {
    sv.setPointerCapture(e.pointerId);
    const move = ev => { const r = sv.getBoundingClientRect(); sa = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); v = 1 - Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)); paint(); };
    move(e); sv.onpointermove = move; sv.onpointerup = () => { sv.onpointermove = null; };
  });
  hue.oninput = () => { h = +hue.value; paint(); };
  hex.oninput = () => { if (/^#[0-9a-f]{6}$/i.test(hex.value.trim())) setHex(hex.value.trim()); };
  hex.onkeydown = e => { if (e.key === 'Enter') closeColorPop(); };
  pop.querySelectorAll('[data-c]').forEach(b => b.onclick = () => setHex(b.dataset.c));
  if (q('.cp-drop')) q('.cp-drop').onclick = async () => { try { const r = await new EyeDropper().open(); setHex(r.sRGBHex); } catch {} };
  q('.cp-ok').onclick = () => closeColorPop();
  paint(false);
  // place it by the colour box, inside the window
  const r = input.getBoundingClientRect(), pr = pop.getBoundingClientRect();
  let left = Math.min(r.left, innerWidth - pr.width - 10), top = r.bottom + 8;
  if (top + pr.height > innerHeight - 10) top = Math.max(10, r.top - pr.height - 8);
  pop.style.left = Math.max(10, left) + 'px'; pop.style.top = top + 'px';
  setTimeout(() => addEventListener('pointerdown', function off(e) { if (!CP.el) return removeEventListener('pointerdown', off, true); if (!CP.el.contains(e.target) && e.target !== input) { removeEventListener('pointerdown', off, true); closeColorPop(); } }, true), 0);
}
document.addEventListener('click', e => { const i = e.target.closest && e.target.closest('input[type=color]'); if (!i) return; e.preventDefault(); if (CP.input === i) closeColorPop(); else openColorPop(i); }, true);
document.addEventListener('keydown', e => {
  const i = e.target.closest && e.target.closest('input[type=color]');
  if (i && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openColorPop(i); }
  if (e.key === 'Escape' && CP.el) { const inp = CP.input, start = CP.start; closeColorPop(false); if (inp && inp.value !== start) { inp.value = start; inp.dispatchEvent(new Event('input', { bubbles: true })); } }
}, true);

/* ------------------------------------------------------------------ start */
(function boot() {
  document.querySelector('.intro').hidden = false;
  $('results').hidden = true;
  updateSavedCount();
  const lb = $('lookBtn');
  if (lb) lb.onclick = () => {
    const s = B.project && state.view === 'studio' ? B.project.style : null;
    APP_LOOK.on = !wearing(APP_LOOK, s); store.set('reskin.pageStyle', APP_LOOK.on); restStyle(null); wearStyle(s);
  };
  setTheme(themeNow());
  $('themeBtn').onclick = toggleTheme;
  // a project already exists: Studio is home
  const id = store.get('reskin.currentProject', null), p = store.get('reskin.projects', []).find(x => x.id === id);
  if (p && p.srcText) {
    $('src').value = p.srcText; $('base').value = p.base || ''; state.srcName = p.srcName || ''; state.srcKey = null;
    document.querySelector('.intro').hidden = true;
    // Studio's page is made once and then updated in place, so it waits for everything that goes into it (grab, fix, pages)
    addEventListener('reskin:ready', () => { if (state.view === 'all') B.opening = setView('studio').catch(e => console.error(e)); }, { once: true });   // syncing waits for it
  }
})();
