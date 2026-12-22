/* Reskin — how Explore starts: three choices first, the rest when you ask for it (start.css has how it looks).
   - Redesign my site: the site box, as before. Edit an HTML file: the Easy editor. Start from a template: Templates.
   - "Match a design you like" and the site-address line stay folded away until you open them, or until you've used them.
   - Also says, on the Editor and Studio tabs, how the two differ. Needs app.js, stories.js and easyedit.js. */
{
  const intro = document.querySelector('.intro'), inputs = intro.querySelector('.inputs');
  const box = document.createElement('div'); box.className = 'st-choices'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'How do you want to start?');
  const CHOICES = [
    ['site', 'Redesign my site', 'Paste its link or drop in its page. Reskin makes it new styles to try.'],
    ['file', 'Edit an HTML file', 'Change its words, pictures and sections. Its design and code stay as they are.'],
    ['tpl', 'Start from a template', 'A finished page to make your own.'],
  ];
  box.innerHTML = CHOICES.map(([k, t, d]) => `<button type="button" data-start="${k}"${k === 'site' ? ' class="on"' : ''}><b>${t}</b><span>${d}</span></button>`).join('');
  inputs.before(box);
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-start]'); if (!b) return;
    const k = b.dataset.start;
    if (k === 'site') { $('src').focus(); return; }
    if (k === 'file') { setView('edit'); if (window.easyEditor) easyEditor.pickFile(); return; }
    setView('templates');
  });

  // the optional parts, folded away
  const more = document.createElement('button'); more.type = 'button'; more.className = 'st-more'; more.setAttribute('aria-expanded', 'false'); more.setAttribute('aria-controls', 'tgtCard base');
  more.textContent = 'More options: match a design you like, or add your site’s address so its pictures load';
  inputs.after(more);
  const used = () => !!state.tgt || !!$('base').value.trim();
  function fold(open) {
    intro.classList.toggle('st-open', open); more.setAttribute('aria-expanded', open);
    more.textContent = open ? 'Fewer options' : 'More options: match a design you like, or add your site’s address so its pictures load';
  }
  more.onclick = () => fold(!intro.classList.contains('st-open'));
  fold(used());
  // a design added any other way (a link, the extension, a saved session) opens them
  if (typeof renderTargetCard === 'function') {
    const base = renderTargetCard;
    renderTargetCard = function () { const r = base.apply(this, arguments); if (used()) fold(true); return r; };
  }

  // Editor vs Studio, in a line each
  VIEW_BANNERS.edit = ['Easy editor', 'Change the words, pictures and sections of any page. Its own design and code stay exactly as they are. Then download it.'];
  VIEW_BANNERS.studio = ['Studio', 'Rebuilds your page in a new style so you can drag in sections and components. It makes a new version of your HTML, so buttons and markup can change. To keep a file as it is, use the Easy editor.'];
  const tab = v => document.querySelector(`#tabs [data-view="${v}"]`);
  if (tab('edit')) tab('edit').title = 'Change words, pictures and sections. Keeps your page’s own design and code.';
  if (tab('studio')) tab('studio').title = 'Rebuild your page in a new style, with sections and components to drag in.';
}
