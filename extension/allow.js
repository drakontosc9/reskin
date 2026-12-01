/* Asks for one site, so the picker can start in a frame that shows it. Browsers only let an extension ask straight from
   a click on one of its own pages. background.js opens this page, and does the rest. */
const q = new URLSearchParams(location.search), site = new URL(q.get('site')), tabId = +q.get('tab');
const $ = id => document.getElementById(id), shut = () => chrome.tabs.getCurrent().then(t => chrome.tabs.remove(t.id));
$('host').textContent = site.hostname;
$('no').onclick = shut;
$('yes').onclick = async () => {
  $('said').textContent = '';
  const yes = await chrome.permissions.request({ origins: [`https://${site.hostname}/*`] });   // nothing may be awaited before this
  if (!yes) { $('said').textContent = 'Your browser didn’t allow it, so nothing has changed.'; return; }
  const r = await chrome.runtime.sendMessage({ allowed: site.origin, tabId });
  if (r && r.started) { await chrome.tabs.update(tabId, { active: true }); shut(); }
  else $('said').textContent = 'The picker couldn’t start there. That frame may have closed or moved to another site. Go back to the page and try again.';
};
$('yes').focus();
