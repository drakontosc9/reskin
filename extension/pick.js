/* Runs on the page you're on, after part.js, each time the Reskin button is pressed. Press it again to stop. */
(() => {
  if (globalThis.__reskinToggle) return globalThis.__reskinToggle();
  const HOME = chrome.runtime.getManifest().host_permissions[0].slice(0, -1);
  let on = false, timer = 0;

  // messages: in a shadow root, so the site's styles can't reach them
  const host = document.createElement('div'); host.setAttribute('data-rk-ui', '');
  host.style.cssText = 'all:initial!important;position:fixed!important;left:0!important;right:0!important;bottom:24px!important;z-index:2147483647!important;pointer-events:none!important;display:flex!important;justify-content:center!important';
  const root = host.attachShadow({ mode: 'closed' });
  const css = document.createElement('style');   // not innerHTML: on a site with a strict CSP, Firefox would block the styles
  css.textContent = `
    .t{display:flex;align-items:center;gap:10px;max-width:min(620px,92vw);box-sizing:border-box;padding:10px 12px 10px 18px;border-radius:14px;background:#151413;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.3)}
    .t:empty{visibility:hidden}
    span{min-width:0;overflow-wrap:anywhere;padding-right:6px}
    a,button{pointer-events:auto;flex:none;border:0;border-radius:9px;padding:7px 12px;font:600 13px/1.4 system-ui,sans-serif;text-decoration:none;cursor:pointer;background:#c9401f;color:#fff}
    .q{background:transparent;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)}
    a:focus-visible,button:focus-visible{outline:2px solid #fff;outline-offset:2px}
  `;
  const box = document.createElement('div'); box.className = 't'; box.setAttribute('role', 'status');
  root.append(css, box);
  const make = (tag, text, props, quiet) => Object.assign(document.createElement(tag), { textContent: text, className: quiet ? 'q' : '' }, props);
  function say(text, buttons = [], ms = 0) {
    clearTimeout(timer);
    if (!host.isConnected) document.documentElement.append(host);
    box.replaceChildren(make('span', text), ...buttons);
    if (ms) timer = setTimeout(hush, ms);
  }
  function hush() { clearTimeout(timer); box.replaceChildren(); }
  const close = () => make('button', 'Close', { onclick: hush }, true);
  const reskin = text => make('a', text, { href: HOME, target: '_blank', rel: 'noopener' });

  async function save(part) {
    say(`Saving “${part.name}”…`);
    const again = (text, quiet) => make('button', text, { onclick: () => save(part) }, quiet);
    let r;
    try { r = await chrome.runtime.sendMessage({ save: part }); }
    catch { return say('The Reskin extension was updated or turned off. Reload this page, then try again.', [close()]); }
    if (r && r.ok) say(`Saved “${part.name}” to your Reskin Library`, [reskin('Open Reskin')], 7000);
    else if (r && r.signedOut) say('Sign in to Reskin, then come back and press Save.', [reskin('Sign in'), again('Save', true), close()]);
    else say(`“${part.name}” wasn’t saved. ${(r && r.error) || 'Something went wrong.'}`, [again('Try again'), close()]);
  }

  const pick = __rkPicker(m => {
    if (m.rkPickEnd) { on = false; hush(); }
    if (!('rkPartSaved' in m)) return;
    toggle();
    if (!m.rkPartSaved) return say(`That part couldn’t be copied. ${m.why || ''}`, [close()]);
    save({ ...m.rkPartSaved, id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), from: location.hostname || 'a file' });
  });
  function toggle() {
    pick(on = !on);
    if (on) { focus(); say('Click a component to save it. Esc cancels.'); } else hush();
  }
  globalThis.__reskinToggle = toggle;
  toggle();
})();
