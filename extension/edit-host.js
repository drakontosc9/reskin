/* Puts Reskin's editor panel (edit.html) on the page, in its own frame along one side, and takes it away again.
   Run by background.js after it has loaded the editing helper into the page (sample-agent.js). Pressing
   "Edit this page" again while the panel is open closes it. */
(() => {
  const ticket = globalThis.__rkTicket; delete globalThis.__rkTicket;
  const mine = chrome.runtime.getURL('edit.html'), old = [...document.querySelectorAll('iframe[data-rk-panel]')].find(f => f.src.startsWith(mine));
  if (old) { old.contentWindow.postMessage({ rkSample: true, close: true }, '*'); setTimeout(() => old.remove(), 60); return; }
  const f = document.createElement('iframe');
  f.setAttribute('data-rk-panel', ''); f.setAttribute('data-rk', ''); f.title = 'Reskin editor';
  f.src = mine + '?t=' + encodeURIComponent(ticket || '');
  let left = false;
  const place = () => { f.style.cssText = `all:initial!important;position:fixed!important;top:0!important;${left ? 'left' : 'right'}:0!important;width:360px!important;height:100vh!important;border:0!important;z-index:2147483647!important;box-shadow:0 0 40px rgba(0,0,0,.35)!important;background:#1e1c1a!important;color-scheme:dark!important`; };
  place();
  document.documentElement.append(f);
  // the panel asks to close or to move to the other side; only the panel's own frame is listened to
  addEventListener('message', function on(e) {
    if (e.source !== f.contentWindow || !e.data || !e.data.rkPanel) return;
    if (e.data.rkPanel === 'close') { f.remove(); removeEventListener('message', on); }
    if (e.data.rkPanel === 'side') { left = !left; place(); }
  });
})();
