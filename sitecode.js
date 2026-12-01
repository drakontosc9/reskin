/* Reskin — finding components' code on the site that shows them.
   A site with a "Copy code" button has that code as text somewhere: on the page, in the page's data, or in its scripts.
   Everything here only reads text; nothing from the site is run. No network and no page needed (tests/sitecode.test.js). */

// is this text one component's code? → 'tsx', 'html' or null. Built scripts, docs and settings aren't.
function codeKind(s) {
  if (typeof s !== 'string' || s.length < 120 || s.length > 80000 || (s.match(/\n/g) || []).length < 3) return null;
  if (/\(0,\s*[\w$]+\.jsxs?\)|\bjsxs?\(\s*["'`]|react\/jsx-runtime|__webpack|self\.__next/.test(s)) return null;
  const t = s.trim();
  if (/^(?:(["'])use (?:client|server)\1|import\s|export\s|\/\/|\/\*|const\s|function\s|type\s|interface\s)/.test(t)) {
    const part = /\b(?:function|const|class)\s+[A-Z]\w*|export\s+default\s/.test(t), shows = /(?:\breturn\s*\(?|=>\s*\(?|&&\s*\(?)\s*<[A-Za-z>]/.test(t);
    return part && shows ? 'tsx' : null;
  }
  // markup: whole (it ends where it should), styled, and more than one element
  if (/^<(?:!--|!doctype|html|div|section|header|footer|nav|main|aside|article|form|button|a|ul|ol|table|dialog|figure|label|span|details|fieldset)\b/i.test(t) && />$/.test(t)) {
    const open = (t.match(/<[a-z][\w-]*[\s>]/gi) || []).length, close = (t.match(/<\/[a-z]/gi) || []).length;
    if (/\sclassName=/.test(t) || /<%|\{%|\{\{|\sv-(?:if|for)=|\s@click=/.test(t)) return null;   // a piece of JSX or a template: not whole by itself
    const root = (/^<([a-z]+)/i.exec(t) || [])[1], of = r => (t.match(r) || []).length;   // cut short: its outside tag isn't closed
    if (root && of(new RegExp(`<${root}[\\s>]`, 'gi')) !== of(new RegExp(`</${root}\\s*>`, 'gi'))) return null;
    return close >= 2 && close >= open * .4 && /\sclass=|<style/.test(t) ? 'html' : null;
  }
  return null;
}
const unEntity = s => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(lt|gt|quot|apos|nbsp|amp));/gi, (all, d, x, n) => {
  if (n) return { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' }[n.toLowerCase()];
  const c = d ? +d : parseInt(x, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : '';
});
// "…" and `…` in a script or a page's data, as the text they stand for. Read once, left to right: a big file stays quick.
function textIn(src) {
  const out = [];
  for (let i = 0; i < src.length; i++) {
    const q = src[i]; if (q !== '"' && q !== '`' && q !== "'") continue;
    let j = i + 1; while (j < src.length && src[j] !== q) { if (src[j] === '\\') j++; else if (src[j] === '\n' && q !== '`') break; j++; }
    if (src[j] !== q) continue;   // an apostrophe in some words
    if (j - i > 120) out.push(unEscape(src.slice(i + 1, j)));
    i = j;
  }
  return out;
}
const unEscape = s => s.replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|(\r?\n)|([\s\S]))/gi, (all, a, b, c, line, e) =>
  a || b || c ? String.fromCharCode(parseInt(a || b || c, 16)) : line ? '' : { n: '\n', t: '\t', r: '', b: '', f: '', 0: '' }[e] ?? e);
// a Next.js page keeps its data in pieces; long texts in it are "<id>:T<length>,<text>"
function nextText(html) {
  let all = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) all += unEscape(m[1]);
  const rows = [], bytes = new TextEncoder().encode(all), dec = new TextDecoder();
  // the length counts bytes, not letters
  for (const m of all.matchAll(/(?:^|[^\da-f])[\da-f]+:T([\da-f]+),/g)) {
    const from = new TextEncoder().encode(all.slice(0, m.index + m[0].length)).length;
    rows.push(dec.decode(bytes.slice(from, from + parseInt(m[1], 16))));
    if (rows.length > 60) break;
  }
  return { all, rows };
}
// every component's code in a page or a script → [{ kind, code }], each once
function codesIn(text, isPage) {
  const found = [], seen = new Set();
  const add = s => {
    const kind = codeKind(s); if (!kind) return;
    const code = s.replace(/\r\n/g, '\n').trim(), key = code.replace(/\s+/g, ''); if (seen.has(key)) return;
    seen.add(key); found.push({ kind, code });
  };
  if (isPage) {
    for (const m of text.matchAll(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi)) add(unEntity(m[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')));
    for (const m of text.matchAll(/<textarea\b[^>]*>([\s\S]*?)<\/textarea>/gi)) add(unEntity(m[1]));
    for (const m of text.matchAll(/\s(?:data-(?:code|clipboard-text|snippet|source|copy)|value)="([^"]{120,})"/gi)) add(unEntity(m[1]));
    const n = nextText(text); n.rows.forEach(add); textIn(n.all).forEach(add);
    for (const m of text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) if (m[1].length > 200 && !/^\s*self\.__next_f/.test(m[1])) textIn(m[1]).forEach(add);
  } else textIn(text).forEach(add);
  return found;
}
// a page's own scripts, and the ones a script loads later → full addresses, on the same site only
function scriptsIn(text, from, isPage) {
  const out = new Set(), site = new URL(from).origin;
  const re = isPage ? /<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+\.m?js(?:\?[^"]*)?)"/gi : /["'`]((?:\.{0,2}\/)?(?:[\w@.-]+\/)*[\w@.-]+\.m?js)["'`]/g;
  for (const m of text.matchAll(re)) {
    let p = isPage ? unEntity(m[1]) : m[1];
    // a script's list of what it loads is written from the top of the site ("assets/x.js")
    if (!isPage && !/^[./]/.test(p)) p = (/^(?:assets|_next|static|chunks|build)\//.test(p) ? '/' : './') + p;
    try { const u = new URL(p, from); if (u.origin === site && /^https:$/.test(u.protocol)) out.add(u.href); } catch {}
  }
  return [...out];
}
// the pages of a site that show its components. links: addresses on the page and in its sitemap
function componentPages(links, home) {
  const at = new URL(home), here = at.pathname.replace(/\/+$/, ''), seen = new Set([at.origin + here]), out = [];
  const NOT = /\/(?:blog|posts?|pricing|login|sign-?(?:in|up)|about|privacy|terms|legal|changelog|contact|faq|docs\/(?:installation|introduction|getting-started|theming|changelog|cli))(?:\/|$)/i;
  const PART = /\/(?:components?|blocks?|templates?|elements?|recipes?|sections?|snippets?|ui|docs|examples?|buttons?|cards?|animations?|text-animations|backgrounds?|library|showcase)\/[^/]/i;
  links.forEach(l => {
    let u; try { u = new URL(l, home); } catch { return; }
    const p = u.pathname.replace(/\/+$/, ''), id = u.origin + p;
    if (u.origin !== at.origin || seen.has(id) || !p || NOT.test(p) || /\.(?!html?$)\w{2,5}$/.test(p)) return;
    if (!(here && p.startsWith(here + '/')) && !PART.test(p)) return;
    seen.add(id); out.push(id);
  });
  // the ones under the pasted link first
  return out.sort((a, b) => (here && b.startsWith(at.origin + here + '/') ? 1 : 0) - (here && a.startsWith(at.origin + here + '/') ? 1 : 0));
}
