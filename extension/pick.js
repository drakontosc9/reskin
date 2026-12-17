/* Runs on the page you're on, after part.js, each time the Reskin button is pressed. Press it again to stop. */
(() => {
  const want = globalThis.__reskinWant; delete globalThis.__reskinWant;   // a frame is told to be on (background.js)
  if (globalThis.__reskinToggle) return globalThis.__reskinToggle(want);
  const HOME = chrome.runtime.getManifest().host_permissions[0].slice(0, -1);
  const framed = window !== top, up = m => chrome.runtime.sendMessage({ up: m }).catch(() => {});   // the page around a frame can always be seen
  const stopFrames = () => chrome.runtime.sendMessage({ down: { pick: false } }).catch(() => {});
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
    if (framed) return up({ say: text, ms, close: buttons.length > 0 });
    clearTimeout(timer);
    if (!host.isConnected) document.documentElement.append(host);
    box.replaceChildren(make('span', text), ...buttons);
    if (ms) timer = setTimeout(hush, ms);
  }
  function hush() { if (framed) return up({ hush: true }); clearTimeout(timer); box.replaceChildren(); }
  const close = () => make('button', 'Close', { onclick: hush }, true);
  const reskin = text => make('a', text, { href: HOME, target: '_blank', rel: 'noopener' });

  // inFrame: the frame it came from, if it did
  async function save(part, inFrame) {
    say(`Saving “${part.name}”…`);
    const again = (text, quiet) => make('button', text, { onclick: () => save(part, inFrame) }, quiet);
    let r;
    try { r = await chrome.runtime.sendMessage({ save: part }); }
    catch { return say('The Reskin extension was updated or turned off. Reload this page, then try again.', [close()]); }
    // from a frame: the toolbar button would start on this page instead
    const more = inFrame ? [make('button', 'Pick another', { onclick: () => chrome.runtime.sendMessage({ down: { pick: true }, frameId: inFrame }).catch(() => {}) }, true), close()] : [];
    if (r && r.ok) say(`Saved “${part.name}” to your Reskin Library`, [reskin('Open Reskin'), ...more], more.length ? 0 : 7000);
    else if (r && r.signedOut) say('Sign in to Reskin, then come back and press Save.', [reskin('Sign in'), again('Save', true), close()]);
    else say(`“${part.name}” wasn’t saved. ${(r && r.error) || 'Something went wrong.'}`, [again('Try again'), close()]);
  }

  // a page inside this one: the picker has to start in there
  async function inside(frame) {
    let u = null;
    try { u = new URL(frame.contentWindow.location.href); } catch {}   // another site doesn't say where it is now
    if (!u || u.origin === 'null') try { u = new URL(frame.src); } catch { u = null; }
    if (!u || (u.protocol !== 'https:' && u.origin !== location.origin)) return say('That part is in a frame without a secure web address of its own, so it can’t be read.', [close()]);
    say(`Starting the picker in ${u.hostname}…`);
    let r;
    try { r = await chrome.runtime.sendMessage({ frame: u.origin }); }
    catch { return say('The Reskin extension was updated or turned off. Reload this page, then try again.', [close()]); }
    if (r && (r.started || r.asked)) frame.focus();   // so Esc and the arrows work in there
    if (r && r.started) return;   // its picker says what to do
    if (r && r.asked) say(`Choose Allow in the new tab, then click a component in ${u.hostname}.`, [close()]);
    else say('That part is in a frame that can’t be read.', [close()]);
  }

  const pick = __rkPicker(m => {
    if (m.rkPickEnd) { on = false; hush(); }
    if (m.rkFrame) { toggle(false); return inside(m.rkFrame); }
    if (!('rkPartSaved' in m)) return;
    toggle();
    if (!m.rkPartSaved) return say(`That part couldn’t be copied. ${m.why || ''}`, [close()]);
    if (framed) return up({ part: m.rkPartSaved });
    keep(m.rkPartSaved);
  });
  const keep = (part, inFrame) => save({ ...part, id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), from: location.hostname || 'a file' }, inFrame);
  chrome.runtime.onMessage.addListener(m => {
    if (framed && m.down) { if (m.down.pick) toggle(true); else if (on) pick(on = false); }   // stopped quietly: the page has its own message up
    if (framed || !m.up) return;
    if (m.up.part) keep(m.up.part, m.frameId);
    else if (m.up.hush) { hush(); stopFrames(); }   // the same site can be in more than one
    else if (m.up.say) say(m.up.say, m.up.close ? [close()] : [], m.up.ms);
  });
  function toggle(to = !on) {
    if (to === on) return;
    if (to && !framed) stopFrames();   // one picker at a time
    pick(on = to);
    if (on) { focus(); say('Click a component to save it. Esc cancels.', framed ? [] : [make('button', 'Edit this page instead', { onclick: editPage }, true)]); } else hush();
  }
  // the editor: words, type, colours and animation, on this page (background.js loads it)
  async function editPage() {
    toggle(false);
    let r; try { r = await chrome.runtime.sendMessage({ edit: true }); } catch { r = null; }
    if (!r || !r.ok) say('The editor couldn’t start on this page. Reload it and try again.', [close()]);
  }
  globalThis.__reskinToggle = toggle;
  toggle(true);
})();
