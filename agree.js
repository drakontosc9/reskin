/* Reskin — agreeing to the terms, once per browser, before Reskin reads or restyles a page someone brings.
   The box starts empty and has to be ticked: that act, on a screen that links the terms, is what makes them binding.
   Agree.ask() → true (agreed, now or before) or false. Used by app.js, cloud.js and sample.js; needs nothing else.
   When terms.html changes in a way that matters, change TERMS_VERSION and its data-terms-version: everyone is asked again. */
const TERMS_VERSION = '2026-12-21';
const agreedTo = (text, version = TERMS_VERSION) => { try { return JSON.parse(text).version === version; } catch { return false; } };

const Agree = (() => {
  const KEY = 'reskin.terms', PAUSE = 1500;   // ms: one "Not now" answers everything the same click set off
  let here = false, asking = null, declined = 0;
  const done = () => { if (here) return true; try { return agreedTo(localStorage.getItem(KEY)); } catch { return false; } };
  const keep = () => { here = true; try { localStorage.setItem(KEY, JSON.stringify({ version: TERMS_VERSION, at: new Date().toISOString() })); } catch {} };   // storage blocked: asked again next visit
  const CSS = `
    .agree{width:min(460px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;margin:auto;padding:28px;border:1px solid var(--line,#e4e0d9);border-radius:18px;background:var(--panel,#fff);color:var(--ink,#151413);font:15px/1.5 Inter,system-ui,sans-serif;text-align:left}
    .agree::backdrop{background:rgba(20,18,16,.55)}
    .agree h2{margin:0 0 10px;font-size:22px;line-height:1.2;font-weight:650;letter-spacing:-.01em}
    .agree p{margin:0 0 16px}
    .agree a{color:inherit;text-underline-offset:3px}
    .agree label{display:flex;gap:12px;align-items:flex-start;padding:14px;border:1px solid var(--line,#e4e0d9);border-radius:12px;cursor:pointer}
    .agree input{flex:none;width:20px;height:20px;margin:1px 0 0;accent-color:#c2370f}
    .agree .ag-err{margin:10px 0 0;font-weight:600}
    .agree .ag-row{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
    .agree button{min-height:44px;padding:0 18px;border-radius:11px;border:1px solid var(--ink,#151413);background:none;color:inherit;font:600 15px/1 Inter,system-ui,sans-serif;cursor:pointer}
    .agree .ag-go{background:var(--ink,#151413);color:var(--panel,#fff)}
    .agree :focus-visible{outline:2px solid var(--ink,#151413);outline-offset:3px}`;
  function open() {
    if (!document.getElementById('agreeCss')) { const s = document.createElement('style'); s.id = 'agreeCss'; s.textContent = CSS; document.head.append(s); }
    const d = document.createElement('dialog'); d.className = 'agree'; d.setAttribute('aria-labelledby', 'agTitle');
    d.innerHTML = `<form novalidate>
      <h2 id="agTitle">Before you start</h2>
      <p>Reskin is for sites you own or have permission to change. It isn’t for copying someone else’s.</p>
      <label><input type="checkbox" aria-describedby="agErr"><span>I agree to the <a href="terms.html" target="_blank" rel="noopener">Terms</a>, and I’ll only use sites and components I have the right to use.</span></label>
      <p class="ag-err" id="agErr" role="alert" hidden>Tick the box to continue.</p>
      <div class="ag-row"><button type="submit" class="ag-go">Continue</button><button type="button" class="ag-no">Not now</button></div>
      <p style="margin:16px 0 0;font-size:13px">The <a href="privacy.html" target="_blank" rel="noopener">Privacy page</a> says what’s kept and where.</p>
    </form>`;
    document.body.append(d);
    const box = d.querySelector('input'), err = d.querySelector('.ag-err');
    return new Promise(answer => {
      let yes = false;
      box.onchange = () => { if (box.checked) { err.hidden = true; box.removeAttribute('aria-invalid'); } };
      d.querySelector('form').onsubmit = e => { e.preventDefault(); if (!box.checked) { err.hidden = false; box.setAttribute('aria-invalid', 'true'); box.focus(); return; } yes = true; keep(); d.close(); };
      d.querySelector('.ag-no').onclick = () => d.close();
      d.addEventListener('close', () => { d.remove(); if (!yes) declined = Date.now(); answer(yes); });
      d.showModal(); box.focus();
    });
  }
  function ask() {
    if (done()) return Promise.resolve(true);
    if (asking) return asking;
    if (Date.now() - declined < PAUSE) return Promise.resolve(false);
    return asking = open().finally(() => { asking = null; });
  }
  return { ask, done };
})();
window.Agree = Agree;
