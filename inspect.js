/* Click-to-edit (prototype): inspect any part of a component and change it with controls; Reskin rewrites the
   component's own code. Needs engine.js (tsxDoc, __rkInspect, splitBundle, prepareTsx) and app.js (comps).

   React components: the compiler tags every element with a number in source order and sends a part map (where its
   classes, style, words and literal values sit in the source). An edit is a precise splice into that source, so the
   code keeps its formatting; after each edit it compiles again and the map is rebuilt, so it never goes stale.
   Look edits go into Tailwind classes when the part has them (rounded-md → rounded-xl), else into its style.
   HTML components: the same numbering over the document's elements; edits change the document and save it. */

const INS = { on: false, compId: null, sel: null, map: null, pick: null, undo: [], redo: [], frame: null, panel: null, draft: null, words: [], away: [] };
// what's being inspected: a component, or a saved style being edited (its code is its changes, as text)
const insItem = () => (INS.draft && INS.draft.id === INS.compId ? INS.draft : compById(INS.compId));

/* ---- the exact text the compiler saw, and how to put the saved code back together ---- */
function insSource(c) {
  if (c.kind !== 'tsx') return { text: c.code, wrap: s => s };
  const b = splitBundle(c.code), text = prepareTsx(b.js);
  return { text, wrap: s => s + (b.css.trim() ? `\n/* ---- styles.css ---- */\n${b.css}` : '') };
}
const splice = (s, a, b, v) => s.slice(0, a) + v + s.slice(b);

/* ---- Tailwind: swap one property's class for the new value; hover:/md: variants are left alone ---- */
const TW_SIZE = /^text-(xs|sm|base|lg|[2-9]?xl|\[[\d.]+(px|rem|em)\])$/;
const TW_TEXT_OTHER = /^text-(left|center|right|justify|start|end|ellipsis|clip|wrap|nowrap|balance|pretty)$/;
const TW_DROP = {
  color: t => /^text-/.test(t) && !TW_SIZE.test(t) && !TW_TEXT_OTHER.test(t),
  bg: t => /^bg-/.test(t) && !/^bg-(gradient|cover|contain|center|top|bottom|left|right|no-repeat|repeat|fixed|local|scroll|clip|origin|blend|none|\[url)/.test(t),
  fontSize: t => TW_SIZE.test(t),
  radius: t => /^rounded(-(none|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?$/.test(t),
  pad: t => /^p[xytrbl]?-/.test(t),
  blur: t => /^backdrop-blur(-|$)/.test(t),
};
function twToken(prop, v) {
  if (prop === 'color') return `text-[${v}]`;
  if (prop === 'bg') return `bg-[${v}]`;
  if (prop === 'fontSize') return { 12: 'text-xs', 14: 'text-sm', 16: 'text-base', 18: 'text-lg', 20: 'text-xl', 24: 'text-2xl', 30: 'text-3xl', 36: 'text-4xl', 48: 'text-5xl', 60: 'text-6xl' }[v] || `text-[${v}px]`;
  if (prop === 'radius') return v >= 999 ? 'rounded-full' : { 0: 'rounded-none', 2: 'rounded-sm', 4: 'rounded', 6: 'rounded-md', 8: 'rounded-lg', 12: 'rounded-xl', 16: 'rounded-2xl', 24: 'rounded-3xl' }[v] || `rounded-[${v}px]`;
  if (prop === 'pad') return v % 4 === 0 && v <= 64 ? `p-${v / 4}` : `p-[${v}px]`;
  if (prop === 'blur') return +v ? `backdrop-blur-[${v}px]` : 'backdrop-blur-none';
}
// the new class takes the old one's place, so the list still reads the way its author wrote it
function twSwap(cls, prop, v) {
  const toks = cls.split(/\s+/).filter(Boolean), at = toks.findIndex(TW_DROP[prop]), keep = toks.filter(t => !TW_DROP[prop](t));
  keep.splice(at < 0 ? keep.length : at, 0, twToken(prop, v));
  return keep.join(' ');
}
// the same edit as a style property (no classes to edit, or an SVG part)
const STYLE_KEY = { color: 'color', bg: 'backgroundColor', fontSize: 'fontSize', radius: 'borderRadius', pad: 'padding', fill: 'fill', stroke: 'stroke', strokeWidth: 'strokeWidth', blur: 'backdropFilter', bgImage: 'backgroundImage' };
const CSS_KEY = { color: 'color', bg: 'background-color', fontSize: 'font-size', radius: 'border-radius', pad: 'padding', fill: 'fill', stroke: 'stroke', strokeWidth: 'stroke-width', blur: 'backdrop-filter', bgImage: 'background-image' };
const PX = { fontSize: 1, radius: 1, pad: 1, strokeWidth: 1 };
const cssVal = (prop, v) => prop === 'blur' ? (+v ? `blur(${v}px)` : 'none')
  : prop === 'bgImage' ? (v ? `url('${String(v).replace(/["'\\]/g, encodeURIComponent)}')` : 'none')
  : PX[prop] ? v + 'px' : v;
// a picture as a background covers the part and stays centred (the way a hero photo behaves)
const BG_FIT = [['backgroundSize', 'cover'], ['backgroundPosition', 'center']];

/* ---- write style properties into a part's style={{…}}: added when there's none, wrapped when it's worked out in code ---- */
function styleWrite(text, part, kv) {
  // write strings the way this file does ('…' or "…")
  const q = (text.match(/'/g) || []).length > (text.match(/"/g) || []).length ? "'" : '"';
  const lit = v => q + String(v).split('\\').join('\\\\').split(q).join('\\' + q) + q;
  const pairs = kv.map(([k, v]) => `${k}: ${lit(v)}`).join(', ');
  if (!part.style) return splice(text, part.at, part.at, ` style={{ ${pairs} }}`);
  if (part.style.dynamic) {   // style={someStyle}: keep what it works out, and put the change after it
    if (part.style.s == null) throw new Error('its style is worked out in code');
    return splice(text, part.style.s, part.style.e, `{ ...(${text.slice(part.style.s, part.style.e)}), ${pairs} }`);
  }
  const have = kv.map(([k, v]) => ({ k, v, at: part.style.props.find(p => p.k === k) }));
  // new ones go at the end of the object first (it's later in the text), then the ones already there, last first
  const add = have.filter(x => !x.at);
  if (add.length) {
    const inner = text.slice(part.style.s + 1, part.style.e - 1), body = inner.replace(/\s+$/, ''), at = part.style.s + 1 + body.length;
    const ins = add.map(x => `${x.k}: ${lit(x.v)}`).join(', ');
    text = !body.trim() ? splice(text, part.style.s + 1, part.style.e - 1, ` ${ins} `) : splice(text, at, at, (/,$/.test(body) ? ' ' : ', ') + ins);
  }
  have.filter(x => x.at).sort((a, b) => b.at.s - a.at.s).forEach(x => { text = splice(text, x.at.s, x.at.e, lit(x.v)); });
  return text;
}

/* ---- edits on React source: returns the new source text, or throws a plain-words reason ---- */
function tsxEdit(text, part, ed) {
  if (ed.t === 'text') { const x = part.texts[ed.i]; return splice(text, x.s, x.e, wordText(text.slice(x.s, x.e), x.q ? 'js' : 'jsx', ed.v)); }
  if (ed.t === 'lit') { const x = part.lits[ed.i]; return splice(text, x.s, x.e, x.kind === 'num' ? String(+ed.v) : ed.v); }
  if (ed.t === 'src') { if (!part.src) throw new Error('its picture is worked out in code'); return splice(text, part.src.s, part.src.e, String(ed.v).replace(/["'`\\]/g, encodeURIComponent)); }
  // a background picture always goes in its style (a picture address doesn't belong in a class name)
  if (ed.t === 'look' && ed.prop === 'bgImage') {
    const had = part.style && part.style.props && part.style.props.some(p => p.k === 'backgroundImage');
    return styleWrite(text, part, [['backgroundImage', cssVal('bgImage', ed.v)], ...(ed.v && !had ? BG_FIT : [])]);
  }
  if (ed.t === 'look') {
    const svgish = /^(path|circle|line|rect|ellipse|polygon|polyline|g|svg|text)$/.test(part.tag) || /^(fill|stroke|strokeWidth)$/.test(ed.prop);
    if (!svgish && part.cls && !part.cls.dynamic) return splice(text, part.cls.s, part.cls.e, twSwap(part.cls.v, ed.prop, ed.v));
    if (!svgish && !part.cls) return splice(text, part.at, part.at, ` className="${twToken(ed.prop, ed.v)}"`);
    return styleWrite(text, part, [[STYLE_KEY[ed.prop], cssVal(ed.prop, ed.v)]]);
  }
  throw new Error('unknown change');
}

/* ---- words, wherever they're written ----
   What's shown may be written in a different place from the element that shows it: between a component's tags, in one of
   its settings, in a list, or in a script that builds the page. A place is { s, e, k }: where it is, and how words are
   written there. */
function wordText(old, k, v) {
  const lead = old.match(/^\s*/)[0], trail = old.trim() ? old.match(/\s*$/)[0] : '';
  const html = x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // safe inside "…", '…' and `…` alike, and inside a <script>
  const js = x => x.replace(/\\/g, '\\\\').replace(/["'`]/g, '\\$&').replace(/\$\{/g, '\\${').replace(/\n/g, '\\n').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  // between tags, words with signs in them are kept as one piece, so they're one field next time too
  return lead + (k === 'jsx' ? (/[{}<>&]/.test(v) ? `{${JSON.stringify(v)}}` : v) : k === 'attr' ? html(v).replace(/"/g, '&quot;').replace(/'/g, '&#39;') : k === 'jshtml' ? js(html(v)) : js(v)) + trail;
}
// changes one place. Words kept as data may also be compared or looked up by name elsewhere: those change with them, unless
// the same words are written as data somewhere else too (then the name may belong to that one).
function wordWrite(text, w, all, v) {
  const same = all.filter(x => x.v === w.v), linked = w.data && same.filter(x => x.data && x.role === 'text').length < 2 ? same.filter(x => x.role === 'ref') : [];
  [...new Map([w, ...linked].map(x => [x.s, x])).values()].sort((a, b) => b.s - a.s).forEach(x => { text = splice(text, x.s, x.e, wordText(text.slice(x.s, x.e), x.k, v)); });
  return text;
}
// the strings in a script: { s, e, v }. Skips comments and regular expressions; leaves out `…${…}…`.
function jsStrings(js) {
  const out = []; let i = 0, prev = '', last = '';
  while (i < js.length && out.length < 20000) {
    const c = js[i], d = js[i + 1];
    if (c === '/' && d === '/') { i = js.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && d === '*') { i = js.indexOf('*/', i + 2); if (i < 0) break; i += 2; continue; }
    if (c === '/' && (!prev || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /^(return|typeof|case|in|of|delete|void)$/.test(last))) {
      let set = false; i++;
      while (i < js.length && js[i] !== '\n' && (set || js[i] !== '/')) { if (js[i] === '\\') i++; else if (js[i] === '[') set = true; else if (js[i] === ']') set = false; i++; }
      i++; prev = '/'; last = ''; continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const s = ++i; let hole = false;
      while (i < js.length && js[i] !== c) {
        if (js[i] === '\\') { i += 2; continue; }
        if (c === '`' && js[i] === '$' && js[i + 1] === '{') { hole = true; let n = 1; i += 2; while (i < js.length && n) { if (js[i] === '{') n++; else if (js[i] === '}') n--; i++; } continue; }
        if (c !== '`' && js[i] === '\n') break;
        i++;
      }
      if (!hole && i < js.length) out.push({ s, e: i, v: js.slice(s, i).replace(/\\(["'`\\/])/g, '$1').replace(/\\n/g, '\n') });
      i++; prev = '"'; last = ''; continue;
    }
    if (/[\w$]/.test(c)) { const m = /^[\w$]+/.exec(js.slice(i, i + 200))[0]; last = m; prev = 'a'; i += m.length; continue; }
    if (!/\s/.test(c)) { prev = c; last = ''; }
    i++;
  }
  return out;
}
// the places these words are written in an HTML component's scripts (script: which one)
function scriptWords(code, v) {
  const out = [], clean = x => x.trim().replace(/\s+/g, ' ');
  if (!code.includes('<script') && !code.includes('<SCRIPT')) return out;
  [...htmlParse(code).querySelectorAll('script:not([src])')].forEach((el, script) => {
    const js = el.textContent;
    jsStrings(js).forEach(x => {
      const before = js.slice(Math.max(0, x.s - 60), x.s - 1), after = js.slice(x.e + 1, x.e + 20);
      if (clean(x.v) === v) {
        if (/^\s*:(?!:)/.test(after) && /[{,]\s*$/.test(before)) return;   // a name in an object
        if (/(createElement|getElementById|querySelector(All)?|addEventListener|setAttribute|getAttribute|classList\.\w+|import|from|require)\s*\(?\s*$/.test(before)) return;
        if (/(^|[{,\s])["']?(id|key|class|className|href|src|type|icon)["']?\s*:\s*$/.test(before)) return;
        const ref = /([=!]==?|\bcase)\s*$/.test(before) || /^\s*[=!]==?/.test(after);
        return out.push({ script, s: x.s, e: x.e, v, k: 'js', role: ref ? 'ref' : 'text', data: !/(textContent|innerText|innerHTML|createTextNode\s*\()\s*=?\s*$/.test(before) });
      }
      // …or between tags in a piece of HTML the script writes
      const raw = js.slice(x.s, x.e), re = />([^<>]+)</g; let m;
      while (raw.includes('<') && (m = re.exec(raw))) if (clean(m[1]) === v) out.push({ script, s: x.s + m.index + 1, e: x.s + m.index + 1 + m[1].length, v, k: 'jshtml', role: 'text' });
    });
  });
  return out;
}
// for each thing the picked element says that isn't its own text: where that's written. → [{ v, at: [places] }]
function wordPlaces(c, pick, part, map, all) {
  const own = ((part && part.texts) || []).map(t => t.v);
  return (pick.words || []).filter(v => !own.includes(v)).map(v => {
    if (c.kind !== 'tsx') return { v, at: scriptWords(c.code, v).filter(w => w.role === 'text') };
    // exactly where it came from, when React can say: the nearest use of a component that was given these words
    for (const n of pick.uses || []) {
      const use = map.find(p => p.n === n), t = use && (use.texts.find(x => x.v === v) || (use.strs || []).find(x => x.v === v));
      if (t) return { v, at: [{ v, s: t.s, e: t.e, k: t.k || (t.q ? 'js' : 'jsx'), role: 'text' }] };
    }
    return { v, at: all.filter(w => w.v === v && w.role === 'text') };
  });
}
// which place it is, with the words marked: the same line can hold them twice
function placeLine(text, w) {
  const a = text.lastIndexOf('\n', w.s - 1) + 1, b = text.indexOf('\n', w.e), end = b < 0 ? text.length : b, from = Math.max(a, w.s - 24), to = Math.min(end, w.e + 18);
  return `line ${text.slice(0, w.s).split('\n').length}: ${from > a ? '…' : ''}${text.slice(from, w.s).trimStart()}▸${text.slice(w.s, w.e).slice(0, 30)}◂${text.slice(w.e, to).trimEnd()}${to < end ? '…' : ''}`;
}
/* ---- changes to a part the code has no number for: a rule of their own in the component's CSS ---- */
const EDITS_CSS = /\/\* changed in Reskin \*\/\n([\s\S]*?)\n\/\* end \*\/\n?/;
function cssWith(css, sel, kv) {
  const all = {}, m = EDITS_CSS.exec(css);
  if (m) m[1].split('\n').forEach(l => { const r = /^(.+?)\{(.*)\}$/.exec(l); if (r) { all[r[1]] = {}; for (const x of r[2].matchAll(/([\w-]+):(.*?)!important(?:;|$)/g)) all[r[1]][x[1]] = x[2]; } });
  all[sel] = { ...all[sel], ...kv };
  return css.replace(EDITS_CSS, '').replace(/\s*$/, '') + `\n/* changed in Reskin */\n${tweakCss({ tweaks: all })}\n/* end */\n`;
}
// text: what insSource gives (for React, the CSS is kept apart) → the component's whole new code
function codeWithRules(c, text, rules) {
  if (c.kind === 'tsx') {
    let css = splitBundle(c.code).css; rules.forEach(([sel, kv]) => { css = cssWith(css, sel, kv); });
    return `${text.replace(/\s*$/, '')}\n/* ---- styles.css ---- */\n${css.replace(/^\s+/, '')}`;
  }
  const doc = htmlParse(text); let st = doc.querySelector('style[data-reskin]');
  if (!st) { st = doc.createElement('style'); st.setAttribute('data-reskin', ''); doc.body.appendChild(st); }   // last, after the component's own
  rules.forEach(([sel, kv]) => { st.textContent = cssWith(st.textContent, sel, kv); });
  return htmlSerialize(doc, text);
}

/* ---- HTML components: number the elements the same way every time ---- */
const htmlEls = doc => [...doc.querySelectorAll('body *')].filter(e => !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|BR)$/.test(e.tagName));
function htmlParse(code) { return new DOMParser().parseFromString(code, 'text/html'); }
function htmlSerialize(doc, orig) { return /<html[\s>]/i.test(orig) ? '<!doctype html>\n' + doc.documentElement.outerHTML : doc.head.innerHTML + doc.body.innerHTML; }
// the component's own CSS rule for this element: the last plain rule in its <style> whose selector matches it
// (".btn", ".card h3"…). Hover/focus rules, at-rules and page-wide ones (html, body, *) are left alone.
function htmlRule(doc, el) {
  let best = null;
  for (const st of doc.querySelectorAll('style')) {
    const re = /([^{}]+)\{([^{}]*)\}/g; let m;
    while ((m = re.exec(st.textContent))) {
      const sel = m[1].trim(), list = sel.split(',').map(s => s.trim());
      if (!sel || /^@/.test(sel) || /:/.test(sel) || list.some(s => /^(html|body|\*)$/i.test(s))) continue;
      let ok = false; try { ok = list.some(s => el.matches(s)); } catch {}
      if (ok) best = { st, sel, s: m.index + m[0].indexOf('{') + 1, e: m.index + m[0].length - 1 };
    }
  }
  return best;
}
const RULE_NAMES = { color: ['color'], bg: ['background-color', 'background'], fontSize: ['font-size'], radius: ['border-radius'], pad: ['padding'], fill: ['fill'], stroke: ['stroke'], strokeWidth: ['stroke-width'], blur: ['backdrop-filter'], bgImage: ['background-image'] };
function ruleEdit(r, prop, v) {
  const txt = r.st.textContent, block = txt.slice(r.s, r.e), val = cssVal(prop, v);
  for (const name of RULE_NAMES[prop]) {
    const m = new RegExp('(^|;)\\s*' + name + '\\s*:\\s*([^;]*)').exec(block);
    // a background shorthand holding more than a colour (an image, a gradient) is left alone: add the colour instead
    if (m && !(name === 'background' && /url\(|gradient/.test(m[2]))) { const vs = r.s + m.index + m[0].length - m[2].length; r.st.textContent = splice(txt, vs, vs + m[2].trimEnd().length, val); return; }
  }
  const body = block.replace(/[\s;]+$/, ''), at = r.s + body.length;
  r.st.textContent = splice(txt, at, at, (body.trim() ? ';' : '') + `${CSS_KEY[prop]}:${val}`);
}
function htmlMap(code) {
  const doc = htmlParse(code);
  return htmlEls(doc).map((el, n) => {
    const texts = [...el.childNodes].filter(x => x.nodeType === 3 && x.nodeValue.trim()).map(x => ({ v: x.nodeValue.trim().replace(/\s+/g, ' ') }));
    const lits = [...el.attributes].filter(a => /^-?[\d.]+$/.test(a.value.trim()) || /^(#[0-9a-f]{3,8}|rgba?\(.*\)|hsla?\(.*\))$/i.test(a.value.trim()))
      .filter(a => !/^(data-|tabindex|id$|class$)/.test(a.name)).map(a => ({ path: a.name, raw: a.value.trim(), kind: /^-?[\d.]+$/.test(a.value.trim()) ? 'num' : 'color' }));
    return { n, tag: el.tagName.toLowerCase(), use: false, texts, lits, cls: null, comp: '' };
  });
}
function htmlEdit(code, part, ed) {
  const doc = htmlParse(code), el = htmlEls(doc)[part.n];
  if (!el) throw new Error('that part moved');
  if (ed.t === 'text') { const tn = [...el.childNodes].filter(x => x.nodeType === 3 && x.nodeValue.trim())[ed.i]; const lead = tn.nodeValue.match(/^\s*/)[0], trail = tn.nodeValue.match(/\s*$/)[0]; tn.nodeValue = lead + ed.v + trail; }
  else if (ed.t === 'lit') el.setAttribute(part.lits[ed.i].path, ed.v);
  else if (ed.t === 'src') el.setAttribute('src', ed.v);
  else if (ed.t === 'look') { const r = htmlRule(doc, el); if (r) ruleEdit(r, ed.prop, ed.v); else el.style.setProperty(CSS_KEY[ed.prop], cssVal(ed.prop, ed.v)); }
  return htmlSerialize(doc, code);
}
function htmlInspectDoc(code) {
  const doc = htmlParse(code);
  htmlEls(doc).forEach((el, n) => el.setAttribute('data-rk-part', n));
  doc.querySelectorAll('meta[http-equiv="content-security-policy" i]').forEach(m => m.remove());   // a saved page's own policy would block the inspector
  const tag = `<script>window.__RK_HTML=1;window.__RK_MAP=${jsonForScript(htmlMap(code))};(${__rkInspect})();<\/script>`;
  const out = htmlSerialize(doc, code), i = out.toLowerCase().lastIndexOf('</body>');
  return reviveSaved(i >= 0 ? out.slice(0, i) + tag + out.slice(i) : out + tag);
}

/* ---- mount: frame + panel ---- */
function insDoc(c) { return c.kind === 'style' ? styleInspectDoc(c) : c.kind === 'tsx' ? tsxDoc(c.code, 'comp', typeof mountFor === 'function' ? mountFor(c) : null, { inspect: true, libs: c.libs }) : htmlInspectDoc(c.code); }
function insStop() { clearTimeout(INS.slow); Object.assign(INS, { on: false, stuck: false, compId: null, sel: null, map: null, pick: null, undo: [], redo: [], frame: null, panel: null, view: null, iso: null, draft: null }); }
// a page that never answers (its own code stopped it) says so, instead of reading forever
function insWait() {
  clearTimeout(INS.slow); INS.stuck = false;
  const f = INS.frame; INS.slow = setTimeout(() => { if (INS.frame === f && !INS.map) { INS.stuck = true; insRender(); } }, 25000);
}
// every step keeps the whole code: drop the oldest ones past ~30 million characters
function insKeep(step) {
  INS.undo.push(step);
  let n = INS.undo.reduce((sum, x) => sum + x.code.length, 0);
  while (INS.undo.length > 1 && n > 3e7) n -= INS.undo.shift().code.length;
}
function insMount(c, box) {
  INS.draft = c.kind === 'style' ? c : null;
  if (INS.compId !== c.id) Object.assign(INS, { compId: c.id, sel: null, map: null, pick: null, undo: [], redo: [] });
  box.classList.add('ins-on');
  const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.title = 'Inspect ' + c.name;
  const stage = document.createElement('div'); stage.className = 'ins-stage';
  stage.innerHTML = '<canvas class="ins-rx" aria-hidden="true"></canvas><canvas class="ins-ry" aria-hidden="true"></canvas><div class="ins-view"></div>';
  stage.lastElementChild.appendChild(f);
  new ResizeObserver(() => { if (INS.frame === f) INS.iso ? insPost({ rkInspectShow: true }) : insRulers(); }).observe(stage);
  const panel = document.createElement('aside'); panel.className = 'ins-panel'; panel.setAttribute('aria-live', 'polite');
  INS.view = INS.iso = null;
  box.replaceChildren(stage, panel);
  INS.frame = f; INS.panel = panel;
  f.srcdoc = insDoc(c); insWait();
  insRender();
}
function insReload() { const c = insItem(); if (!c || !INS.frame) return; INS.map = null; INS.frame.srcdoc = insDoc(c); insWait(); insRender(); }
function insPost(m) { INS.frame && INS.frame.contentWindow && INS.frame.contentWindow.postMessage(m, '*'); }

addEventListener('message', e => {
  if (!INS.frame || e.source !== INS.frame.contentWindow) return;
  const d = e.data || {};
  if (d.rkInspectView) { INS.view = d.rkInspectView; insRulers(); return; }
  if (d.rkInspectShown && INS.iso) return insZoom();
  if (d.rkInspectWhole) return insIsolate(false);
  if (d.rkInspectBox) return insBox(d.rkInspectBox);
  if (INS.draft && d.rkPartMap) { INS.map = []; INS.sel = null; insShowStyle(); return insRender(); }
  if (d.rkPartMap) {
    INS.map = d.rkPartMap; INS.words = Array.isArray(d.rkWords) ? d.rkWords : [];
    const was = INS.pick;   // the same one again: one of three tabs, not always the first
    if (INS.sel != null) insPost({ rkInspectSelect: INS.sel, at: was && was.n === INS.sel ? was.at : 0 });
    else if (was && STYLE_SEL.test(was.sel || '')) insPost({ rkInspectFind: was.sel, at: was.at });
    insRender();
  }
  if ('rkInspectPick' in d) { INS.pick = d.rkInspectPick; INS.sel = d.rkInspectPick ? d.rkInspectPick.n : null; if (INS.draft && INS.pick && INS.map) insStylePart(INS.pick); if (INS.iso) INS.pick ? insPost({ rkInspectShow: true }) : insIsolate(false); insRender(); }
});

/* ---- Isolate: zooms the frame in to the selected part. The component itself isn't touched. ---- */
function insIsolate(on) {
  INS.iso = on ? { k: 1, x: 0, y: 0 } : null;
  if (on) insPost({ rkInspectShow: true });
  else { if (INS.frame) INS.frame.style.transform = ''; insPost({ rkInspectZoom: 1 }); insRulers(); insRender(); }
}
function insZoom() {
  const f = INS.frame, v = f.parentElement, r = INS.view && INS.view.pin; if (!r) return;
  const W = v.clientWidth, H = v.clientHeight, k = Math.max(.2, Math.min(8, (W - 130) / Math.max(1, r[2]), (H - 110) / Math.max(1, r[3])));
  const x = W / 2 - f.offsetLeft - (r[0] + r[2] / 2) * k, y = H / 2 - f.offsetTop - (r[1] + r[3] / 2) * k;
  INS.iso = { k, x, y }; f.style.transform = `translate(${x}px,${y}px) scale(${k})`;
  // the part of the frame you can see, in its own pixels: labels and handles stay inside it
  const l = (-f.offsetLeft - x) / k, t = (-f.offsetTop - y) / k;
  insPost({ rkInspectZoom: k, view: { l: Math.max(0, l), t: Math.max(0, t), r: Math.min(f.clientWidth, l + W / k), b: Math.min(f.clientHeight, t + H / k) } });
  insRulers(); insRender();
}
/* ---- rulers beside the frame, in the component's own pixels: a mark every 8, a number every 32, its span lit up ---- */
function insRulers() {
  const f = INS.frame, view = f && f.parentElement, v = INS.view || { sx: 0, sy: 0, r: null }; if (!view || !f.isConnected) return;
  const z = INS.iso || { k: 1, x: 0, y: 0 }, dpr = window.devicePixelRatio || 1;
  let step = 32; while (step * z.k < 28) step *= 2; while (step > 1 && step * z.k > 72) step /= 2;
  const ruler = (sel, across, size, off, scroll, span) => {
    const cv = view.parentElement.querySelector(sel), thick = across ? cv.clientHeight : cv.clientWidth, g = cv.getContext('2d');
    cv.width = (across ? size : thick) * dpr; cv.height = (across ? thick : size) * dpr; g.scale(dpr, dpr);
    const bar = (p, n, from, to) => across ? g.fillRect(p, from, n, to - from) : g.fillRect(from, p, to - from, n);
    if (span) { g.fillStyle = 'rgba(99,102,241,.45)'; bar(off + span[0] * z.k, Math.max(1, span[1] * z.k), 0, thick); }
    g.fillStyle = '#9fb0ff'; g.font = '9px ui-monospace,Menlo,monospace'; g.textAlign = across ? 'center' : 'right'; g.textBaseline = 'middle';
    const tick = step / 4, at = d => off + (d - scroll) * z.k, first = Math.ceil((scroll - off / z.k) / tick);
    for (let i = first; at(i * tick) < size; i++) {
      const p = at(i * tick), big = i % 4 === 0; bar(p, 1, across ? 0 : 0, big ? 7 : 4);
      if (big && p > 10 && p < size - 10) across ? g.fillText(i * tick, p, 15) : g.fillText(i * tick, thick - 2, p);
    }
  };
  ruler('.ins-rx', true, view.clientWidth, f.offsetLeft + z.x, v.sx, v.r && [v.r[0], v.r[2]]);
  ruler('.ins-ry', false, view.clientHeight, f.offsetTop + z.y, v.sy, v.r && [v.r[1], v.r[3]]);
}

/* ---- change the code ---- */
// a new size (and, if its contents rearranged, their new layout): one change, one Undo
function insBox({ edits, w, h }) {
  const c = insItem(); if (!c || !INS.map || !Array.isArray(edits)) return;
  if (c.kind === 'style') return insTweak(edits.map(e => [e.sel, Object.fromEntries(Object.entries(e.css).filter(([k, v]) => BOX_CSS.test(k) && /^[\w\s.%-]{1,40}$/.test(v)))]), `size → ${w} × ${h}`);
  const src = insSource(c), camel = k => k.replace(/-(\w)/g, (_m, x) => x.toUpperCase());
  let next = src.text, rules = [];
  try {
    const todo = edits.map(e => ({ sel: e.sel, css: Object.entries(e.css).filter(([k, v]) => BOX_CSS.test(k) && /^[\w\s.%-]{1,40}$/.test(v)), part: e.n == null ? null : INS.map.find(p => p.n === e.n) }));
    if (todo.some(x => !x.part && !STYLE_SEL.test(x.sel || ''))) throw new Error('it can’t be found in the code');
    rules = todo.filter(x => !x.part).map(x => [x.sel, Object.fromEntries(x.css)]);
    const known = todo.filter(x => x.part);
    if (c.kind === 'tsx') known.sort((a, b) => b.part.at - a.part.at).forEach(x => { next = styleWrite(next, x.part, x.css.map(([k, v]) => [camel(k), v])); });   // last in the file first, so the places before it stay right
    else {
      const doc = htmlParse(next), els = htmlEls(doc);
      known.forEach(x => x.css.forEach(([k, v]) => els[x.part.n].style.setProperty(k, v, 'important')));
      next = htmlSerialize(doc, next);
    }
  } catch (err) { toast(`Can’t resize that here: ${err.message}`, 3500); return insReload(); }
  insKeep({ code: c.code, what: `size → ${w} × ${h}` }); INS.redo = [];
  c.code = rules.length ? codeWithRules(c, next, rules) : src.wrap(next); comps.save(); insReload();
}
const BOX_CSS = /^(box-sizing|display|flex|flex-direction|flex-wrap|width|height|(min|max)-(width|height))$/;
/* ---- a saved style: changes are rules over its look, kept apart from your page's words ---- */
const STYLE_SEL = /^[a-z][\w-]*(\.[\w-]+)*( > [a-z][\w-]*(\.[\w-]+)*)*$/i;   // the frame runs a page's own code: take nothing else from it
function insStylePart(k) {
  if (k.n == null || INS.map.some(p => p.n === k.n && p.rule === k.sel)) return;
  INS.map = INS.map.filter(p => p.n !== k.n);
  if (STYLE_SEL.test(k.sel || '')) INS.map.push({ n: k.n, tag: k.tag, texts: [], lits: [], rule: k.sel, cls: null, comp: '' });
}
function insTweak(list, what) {
  const c = INS.draft, all = JSON.parse(c.code);
  if (!list.every(([sel]) => STYLE_SEL.test(sel || ''))) return toast('Can’t change that part in a style', 3500);
  list.forEach(([sel, css]) => { all[sel] = { ...all[sel], ...css }; });
  insKeep({ code: c.code, what }); INS.redo = []; c.code = JSON.stringify(all);
  insShowStyle();
}
function insShowStyle() { insPost({ rkInspectCss: tweakCss({ tweaks: JSON.parse(INS.draft.code) }) }); insRender(); if (typeof paintStyleEditor === 'function') paintStyleEditor(); }
function styleInspectDoc(c) {
  let html = renderSite(viewModel(), { ...c.style, tweaks: null }, { preview: true, base: state.base });
  if (!c.style.live) html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');   // only animated styles run code of their own
  return injectEnd(injectPreviewCss(html), `<script>window.__RK_STYLE=window.__RK_HTML=1;window.__RK_MAP=[];(${__rkInspect})();<\/script>`);
}
// the picked part: from the code's own list, or (when the code has no number for it) by its selector
function insPart() {
  const k = INS.pick; if (!INS.map || !k) return null;
  if (INS.sel != null) return INS.map.find(p => p.n === INS.sel) || null;
  return k.n == null && !INS.draft && STYLE_SEL.test(k.sel || '') ? { n: null, tag: k.tag, texts: [], lits: [], rule: k.sel, cls: null, comp: '', bySel: true } : null;
}
function insApply(ed, what) {
  const c = insItem(), part = insPart();
  if (!c || (!part && ed.t !== 'word')) return;
  if (c.kind === 'style') return ed.t === 'look' ? insTweak([[part.rule, { [CSS_KEY[ed.prop]]: cssVal(ed.prop, ed.v) }]], what) : undefined;
  const src = insSource(c);
  let next, whole = false;
  try {
    if (ed.t === 'word' && c.kind === 'tsx') next = wordWrite(src.text, ed.w, INS.words || [], ed.v);
    else if (ed.t === 'word') {
      const doc = htmlParse(src.text), el = doc.querySelectorAll('script:not([src])')[ed.w.script];
      el.textContent = wordWrite(el.textContent, ed.w, scriptWords(src.text, ed.w.v).filter(x => x.script === ed.w.script), ed.v);
      next = htmlSerialize(doc, src.text);
    } else if (part.bySel) { if (ed.t !== 'look') return; next = codeWithRules(c, src.text, [[part.rule, { [CSS_KEY[ed.prop]]: cssVal(ed.prop, ed.v) }]]); whole = true; }
    else next = c.kind === 'tsx' ? tsxEdit(src.text, part, ed) : htmlEdit(src.text, part, ed);
  }
  catch (err) { toast(`Can’t change that here: ${err.message}`, 3500); return; }
  insKeep({ code: c.code, what }); INS.redo = [];
  c.code = whole ? next : src.wrap(next); comps.save();
  insReload();
}
function insUndo(redo) {
  const c = insItem(), from = redo ? INS.redo : INS.undo, to = redo ? INS.undo : INS.redo, step = from.pop();
  if (!c || !step) return;
  to.push({ code: c.code, what: step.what }); c.code = step.code;
  if (c.kind === 'style') insShowStyle(); else { comps.save(); insReload(); }
  toast(`${redo ? 'Redone' : 'Undone'}: ${step.what}`);
}

/* ---- the panel ---- */
// any CSS colour the browser can paint (rgb, oklch and oklab from Tailwind 4, color(srgb …), names) → its red, green,
// blue and alpha: paint one pixel and read it back
function toRgba(c) {
  if (!c || c === 'none') return null;
  const x = toRgba.cx || (toRgba.cx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }));
  x.clearRect(0, 0, 1, 1); x.fillStyle = 'rgba(0,0,0,0)'; x.fillStyle = c; x.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = x.getImageData(0, 0, 1, 1).data; return { r, g, b, a: a / 255 };
}
const rgbHex = c => { const v = toRgba(c); return v ? '#' + [v.r, v.g, v.b].map(n => n.toString(16).padStart(2, '0')).join('') : '#000000'; };
const transparent = c => { const v = toRgba(c); return !v || v.a === 0; };
const alphaOf = c => { const v = toRgba(c); return v ? Math.round(v.a * 100) : 0; };
const withAlpha = (hex, pct) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${Math.round(pct) / 100})`; };
const blurOf = f => { const m = /blur\(([\d.]+)px\)/.exec(f || ''); return m ? +m[1] : 0; };
const urlOf = b => { const m = /url\(["']?(.*?)["']?\)/.exec(b || ''); return m ? m[1] : ''; };
// a picture from your computer, made small enough to live in the component's code (longest side 1600 px, JPEG)
function pictureFile(cb) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
  i.onchange = () => {
    const f = i.files[0]; if (!f) return;
    const img = new Image(), u = URL.createObjectURL(f);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
      cb(cv.toDataURL(/png|svg|gif|webp/.test(f.type) ? 'image/png' : 'image/jpeg', .85));   // PNG keeps see-through parts
    };
    img.onerror = () => toast('That picture couldn’t be read');
    img.src = u;
  };
  i.click();
}
function insRender() {
  const p = INS.panel; if (!p) return;
  const part = insPart(), k = INS.pick;
  // words written somewhere else in the code
  const c0 = insItem(), away = k && INS.map && c0 && c0.kind !== 'style' ? wordPlaces(c0, k, part, INS.map, INS.words || []) : [], text0 = away.some(x => x.at.length > 1) && c0.kind === 'tsx' ? insSource(c0).text : '';
  INS.away = away;
  const lineOf = w => placeLine(w.script == null ? text0 : htmlParse(c0.code).querySelectorAll('script:not([src])')[w.script].textContent, w);
  const wordBox = away.map((x, i) => x.at.length
    ? `<input class="ins-text" data-word="${i}" value="${esc(x.v)}" aria-label="Words">${x.at.length > 1 ? `<label class="ins-which">These words are in its code ${x.at.length} times. Change this one:<select data-which="${i}">${x.at.slice(0, 12).map((w, j) => `<option value="${j}">${esc(lineOf(w))}</option>`).join('')}</select></label>` : ''}`
    : `<input class="ins-text" value="${esc(x.v)}" aria-label="Words" disabled><small class="ins-why">Its code works this out while it runs, so it can’t be changed here.</small>`).join('');
  const hist = `<div class="ins-hist"><button class="ghost" id="insUndo" ${INS.undo.length ? '' : 'disabled'} title="Undo (Ctrl+Z)">${ic('rotate-ccw')} Undo</button><button class="ghost" id="insRedo" ${INS.redo.length ? '' : 'disabled'}>${ic('rotate-cw')} Redo</button>${INS.undo.length ? `<small>${INS.undo.length} change${INS.undo.length > 1 ? 's' : ''}${INS.draft ? '' : ' in its code'}</small>` : ''}</div>`;
  // the component's own settings (a lens's blur, bevel, logo…): what can't be clicked — drawn on a canvas, worked out
  // in code — is usually one of these
  const P = c_kindTsx() && typeof parseProps === 'function' ? parseProps(insItem()) : null, hasSet = !!(P && P.fields.length);
  const sets = hasSet ? `<details class="ins-sec ins-sets" ${!part || !k || INS.setsOpen ? 'open' : ''}><summary><h4>Its settings <small>→ everywhere it’s used</small></h4></summary><div class="ins-pp"></div></details>` : '';
  if (!INS.map && INS.stuck) { p.innerHTML = `<div class="ins-empty"><b>Couldn’t read its parts.</b><br><small>Its own code may have stopped the inspector. Nothing was changed.</small></div>${sets}${hist}`; insSets(); return insWire(null); }
  if (!INS.map) { p.innerHTML = `<div class="ins-empty"><span class="spin"></span> Reading its parts…</div>${sets}${hist}`; insSets(); return insWire(null); }
  const sizeBox = () => `<div class="ins-sec ins-size"><h4>Size</h4><div class="ins-wh">${['w', 'h'].map(a => `<label>${a === 'w' ? 'Width' : 'Height'}<input type="number" min="1" step="1" data-box="${a}" value="${k.cs[a]}" ${k.cs.resizable ? '' : 'disabled'}></label>`).join('')}</div>
      <p>Padding ${k.cs.pad.map(x => Math.round(parseFloat(x) * 10) / 10 || 0).join(' · ')}${k.cs.gap && k.cs.gap !== 'normal' ? ` &nbsp; Gap ${esc(k.cs.gap)}` : ''}</p>
      <button type="button" class="ghost ins-up" data-iso aria-pressed="${!!INS.iso}" title="${INS.iso ? 'Back to the whole view (Esc)' : 'Zoom in to this part. Nothing about it changes.'}">${INS.iso ? `Show the whole ${INS.draft ? 'page' : 'component'}` : 'Isolate this layer'}</button></div>`;
  if (k && k.n == null && !part) {   // nothing in the code to change, and no selector for it (inside a shadow root, say)
    p.innerHTML = `<div class="ins-h"><b>${esc(k.label)}</b><small>&lt;${esc(k.tag)}&gt;</small></div>${wordBox ? `<div class="ins-sec"><h4>Words</h4>${wordBox}</div>` : ''}<div class="ins-empty">Its look can be measured here, but not changed.</div>${k.cs.up ? '<button type="button" class="ghost ins-up" data-up title="Select the part around this one (↑)">↑ The part around it</button>' : ''}${sizeBox()}${sets}${hist}`;
    insSets(); return insWire({ texts: [], lits: [] });
  }
  if (!part || !k) { p.innerHTML = `<div class="ins-empty"><b>Click any part</b> to change it.<br><small>Hover or Tab to see a part · Enter pins it · Esc clears · ↑ bigger part · ↓ smaller · Alt+click uses it normally</small><br><small>Blue: its contents · green: padding · dashed green: gaps (px)</small><br><small>${INS.draft ? 'A change applies to every part like it. Words belong to your page, so they aren’t changed here.' : INS.map.length ? INS.map.length + ' parts found' : ''}</small></div>${sets}${hist}`; insSets(); return insWire(null); }
  if (!c_kindTsx() && part.rule === undefined) {   // looked up for the part you pick: doing it for every part froze big pages
    const doc = htmlParse(insItem().code), el = htmlEls(doc)[part.n], r = el && htmlRule(doc, el);
    part.rule = r ? r.sel : null;
  }
  const cs = k.cs, svg = /^(path|circle|line|rect|ellipse|polygon|polyline|g|svg|text)$/.test(k.tag);
  const where = part.bySel ? `a new CSS rule for ${part.rule}` : part.rule ? `its CSS rule ${part.rule}` : !c_kindTsx() ? 'its style' : part.cls && !part.cls.dynamic ? 'its classes' : part.cls ? 'its style (classes are worked out in code)' : svg ? 'its style' : 'new classes';
  const look = svg ? [
    ['fill', 'Fill', 'color', transparent(cs.fill) ? '#000000' : rgbHex(cs.fill)],
    ['stroke', 'Line colour', 'color', transparent(cs.stroke) ? '#000000' : rgbHex(cs.stroke)],
    ['strokeWidth', 'Line width', 'num', parseFloat(cs.strokeWidth) || 1, 0, 20, .5],
  ] : [
    ['color', 'Text colour', 'color', rgbHex(cs.color)],
    ['bg', 'Background', 'color', transparent(cs.bg) ? '#ffffff' : rgbHex(cs.bg), 0, 0, 0, transparent(cs.bg) ? 'none' : null],
    // how solid the background colour is: frosted glass is a light colour you can partly see through
    ['bgAlpha', 'Background strength', 'num', alphaOf(cs.bg), 0, 100, 1, alphaOf(cs.bg) + '%'],
    ['blur', 'Frost (glass blur)', 'num', Math.min(blurOf(cs.backdrop), 60), 0, 60, 1, blurOf(cs.backdrop) + 'px'],
    ['fontSize', 'Text size', 'num', parseFloat(cs.fontSize), 8, 96, 1],
    ['pad', 'Padding', 'num', parseFloat(cs.pad[0]), 0, 96, 1],
    ['radius', 'Corners', 'num', Math.min(parseFloat(cs.radius) || 0, 64), 0, 64, 1, parseFloat(cs.radius) >= 64 ? 'full' : null],
  ];
  const ctl = (id, label, type, v, min, max, step, shown) => type === 'color'
    ? `<label class="ins-row"><span>${label}</span><input type="color" data-look="${id}" value="${v}">${shown ? `<output>${shown}</output>` : ''}</label>`
    : `<label class="ins-row"><span>${label}</span><input type="range" data-look="${id}" min="${min}" max="${max}" step="${step}" value="${v}"><output>${shown || Math.round(v * 10) / 10}</output></label>`;
  // a picture: the part's background picture, or (for a picture itself) which picture it shows
  const bgUrl = urlOf(cs.bgImage), isImg = k.tag === 'img';
  const pic = svg || INS.draft || (isImg && part.bySel) ? '' : isImg
    ? `<div class="ins-sec"><h4>Picture</h4><div class="ins-pic"><span class="ins-thumb" style="background-image:url('${esc(k.cs.src || '')}')"></span><button type="button" class="ghost" data-pic="file">Choose a picture…</button></div>
       <input class="ins-text" data-pic="url" placeholder="…or paste a picture’s web address" value="${esc(part.src && !/^data:/.test(part.src.v) ? part.src.v : '')}"></div>`
    : `<div class="ins-sec"><h4>Background picture</h4><div class="ins-pic">${bgUrl ? `<span class="ins-thumb" style="background-image:url('${esc(bgUrl)}')"></span>` : '<span class="ins-thumb none">none</span>'}<button type="button" class="ghost" data-pic="file">Choose a picture…</button>${bgUrl ? '<button type="button" class="ghost" data-pic="none">Remove</button>' : ''}</div>
       <input class="ins-text" data-pic="url" placeholder="…or paste a picture’s web address" value="${esc(/^data:/.test(bgUrl) ? '' : bgUrl)}"></div>`;
  const litCtl = (x, i) => x.kind === 'color'
    ? `<label class="ins-row"><span title="${esc(x.path)}">${esc(x.path)}</span><input type="color" data-lit="${i}" value="${/^#[0-9a-f]{6}$/i.test(x.raw) ? x.raw : rgbHex(x.raw)}"></label>`
    : `<label class="ins-row"><span title="${esc(x.path)}">${esc(x.path)}</span><input type="number" data-lit="${i}" value="${esc(x.raw)}" step="any"></label>`;
  p.innerHTML = `
    <div class="ins-h"><b>${esc(k.label)}</b>${k.count > 1 ? `<span class="ins-x" title="Made in a loop: a change applies to all of them">×${k.count}</span>` : ''}
      <small>&lt;${esc(part.tag)}&gt;${part.comp ? ` in ${esc(part.comp)}` : ''}${k.count > 1 ? ' · changes all of them' : ''}${part.rule ? ` · look changes every ${esc(part.rule)}` : ''}</small></div>
    ${(k.places || []).length > 1 ? `<div class="ins-places" role="radiogroup" aria-label="What to change">${k.places.map(n => { const q = INS.map.find(x => x.n === n); if (!q) return ''; const lbl = q.use && n === k.places[0] ? `This ${q.tag}` : `Inside ${q.comp || q.tag} · everywhere`; return `<button role="radio" aria-checked="${n === part.n}" class="${n === part.n ? 'on' : ''}" data-place="${n}">${esc(lbl)}</button>`; }).join('')}</div>` : ''}
    ${part.texts.length || wordBox ? `<div class="ins-sec"><h4>Words</h4>${part.texts.map((x, i) => `<input class="ins-text" data-text="${i}" value="${esc(x.v)}" aria-label="Words">`).join('')}${wordBox}</div>` : ''}
    ${k.cs.up ? '<button type="button" class="ghost ins-up" data-up title="Select the part around this one (↑)">↑ The part around it</button>' : ''}
    ${sizeBox()}
    <div class="ins-sec"><h4>Look <small>→ ${where}</small></h4>${look.map(l => ctl(...l)).join('')}</div>
    ${pic}
    ${part.lits.length ? `<div class="ins-sec"><h4>From its code</h4>${part.lits.map(litCtl).join('')}</div>` : ''}
    ${sets}
    <details class="ins-sec ins-code"><summary>Show its code</summary><pre></pre></details>
    ${hist}`;
  insSets();
  if (c_kindTsx()) { const src = insSource(insItem()).text; p.querySelector('pre').textContent = src.slice(part.s, Math.min(part.e, part.s + 600)) + (part.e - part.s > 600 ? '\n…' : ''); if (part.bySel) p.querySelector('.ins-code').remove(); }
  else p.querySelector('.ins-code').remove();
  insWire(part);
}
const c_kindTsx = () => (insItem() || {}).kind === 'tsx';
function insSets() {
  const box = INS.panel && INS.panel.querySelector('.ins-pp'), c = insItem(); if (!box || !c) return;
  const d = box.closest('details'); d.ontoggle = () => { INS.setsOpen = d.open; };
  renderPropsPanel(box, c, null, () => {
    INS.setsOpen = true; insReload();
    const lib = $('ppBox'); if (lib) renderPropsPanel(lib, c, null, () => renderCompView());   // the Library's copy shows the same values
  });
}
function insWire(part) {
  const p = INS.panel;
  const u = p.querySelector('#insUndo'), r = p.querySelector('#insRedo');
  if (u) u.onclick = () => insUndo(false); if (r) r.onclick = () => insUndo(true);
  if (!part) return;
  p.querySelectorAll('[data-box]').forEach(b => b.onchange = () => { const v = Math.round(+b.value); if (v > 0) insPost({ rkInspectResize: { axis: b.dataset.box, v } }); else insRender(); });
  const iso = p.querySelector('[data-iso]'); if (iso) iso.onclick = () => { insIsolate(!INS.iso); };
  p.querySelectorAll('[data-place]').forEach(b => b.onclick = () => insPost({ rkInspectSelect: +b.dataset.place }));
  p.querySelectorAll('[data-word]').forEach(inp => inp.onchange = () => {
    const x = INS.away[+inp.dataset.word], which = p.querySelector(`[data-which="${inp.dataset.word}"]`), v = inp.value.trim();
    if (!v || v === x.v) { inp.value = x.v; return; }
    insApply({ t: 'word', w: x.at[which ? +which.value : 0], v }, `words → “${v.slice(0, 30)}”`);
  });
  p.querySelectorAll('[data-text]').forEach(inp => inp.onchange = () => { const v = inp.value.trim(); if (v) insApply({ t: 'text', i: +inp.dataset.text, v }, `words → “${v.slice(0, 30)}”`); });
  // the background is one colour with a strength: the colour picker keeps the strength, the strength keeps the colour
  const bgIn = p.querySelector('[data-look="bg"]'), aIn = p.querySelector('[data-look="bgAlpha"]');
  const bgNow = () => !aIn || +aIn.value >= 100 ? bgIn.value : withAlpha(bgIn.value, +aIn.value);
  const UNIT = { bgAlpha: '%', blur: 'px' }, SAY = { bg: 'background', bgAlpha: 'background strength', blur: 'frost', radius: 'corners', pad: 'padding', fontSize: 'text size', color: 'text colour' };
  p.querySelectorAll('[data-look]').forEach(inp => {
    const prop = inp.dataset.look, out = inp.nextElementSibling;
    const edit = () => {
      // a colour picked for a part with no background starts fully solid (strength 0 would hide it)
      if (prop === 'bg' && aIn && +aIn.value === 0) { aIn.value = 100; if (aIn.nextElementSibling) aIn.nextElementSibling.textContent = '100%'; }
      return prop === 'bg' || prop === 'bgAlpha' ? { prop: 'bg', v: bgNow() } : { prop, v: inp.type === 'range' ? +inp.value : inp.value };
    };
    inp.oninput = () => {
      if (out && out.tagName === 'OUTPUT') out.textContent = inp.value + (UNIT[prop] || '');
      if (prop === 'bgAlpha' && bgIn && +inp.value > 0 && bgIn.nextElementSibling && bgIn.nextElementSibling.tagName === 'OUTPUT') bgIn.nextElementSibling.remove();
      const e = edit(); insPost({ rkInspectPreview: { n: INS.sel, sel: part.rule, css: { [CSS_KEY[e.prop]]: cssVal(e.prop, e.v), ...(e.prop === 'blur' ? { '-webkit-backdrop-filter': cssVal('blur', e.v) } : {}) } } });
    };
    inp.onchange = () => { const e = edit(); insApply({ t: 'look', prop: e.prop, v: e.v }, `${SAY[prop] || prop} → ${inp.value}${UNIT[prop] || ''}`); };
  });
  const up = p.querySelector('[data-up]'); if (up) up.onclick = () => insPost({ rkInspectUp: true });
  // pictures: from a file, a web address, or none
  const setPic = (v, what) => part.tag === 'img' || (INS.pick && INS.pick.tag === 'img') ? insApply({ t: 'src', v }, what) : insApply({ t: 'look', prop: 'bgImage', v }, what);
  const pf = p.querySelector('[data-pic="file"]'); if (pf) pf.onclick = () => pictureFile(u => setPic(u, 'picture → your file'));
  const pn = p.querySelector('[data-pic="none"]'); if (pn) pn.onclick = () => setPic('', 'background picture → none');
  const pu = p.querySelector('[data-pic="url"]'); if (pu) pu.onchange = () => { const v = pu.value.trim(); if (v) setPic(v, `picture → ${v.slice(0, 40)}`); };
  p.querySelectorAll('[data-lit]').forEach(inp => inp.onchange = () => { const x = part.lits[+inp.dataset.lit]; insApply({ t: 'lit', i: +inp.dataset.lit, v: inp.value }, `${x.path} → ${inp.value}`); });
}
addEventListener('keydown', e => {
  if (!INS.on || !INS.panel || !INS.panel.isConnected || !(e.ctrlKey || e.metaKey) || e.target.closest('input,textarea')) return;
  if (e.key.toLowerCase() === 'z') { e.preventDefault(); insUndo(e.shiftKey); }
  if (e.key.toLowerCase() === 'y') { e.preventDefault(); insUndo(true); }
});
