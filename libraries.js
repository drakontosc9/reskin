/* Reskin — whole component libraries from one link.
   Paste a library's link and every component Reskin can find in it is listed (Library → Libraries, and Studio's Add tab),
   ready to drag onto a page.
   - Both lists and code are in the browser's cache, not the store your work is in. There's one cache of code for each
     library. A library is { id, name, home, kind, at, items: [{ n, t, g, d }] }: each item's name there, title, group, demo.
   - A library's component becomes one of yours (and syncs to your account) when you place it or save it, not before.
   - Its code only ever runs in a component's sandboxed frame.
   Where they're found, in order: the site's registry (shadcn's format), shadcn's list of registries, LIB_HOMES, then the
   site's own repository on GitHub. Needs app.js, shell.js, studio.js. */

// Sites a browser can't read, or whose components are in one folder of a big repository
const LIB_HOMES = {
  'hyperui.dev': { name: 'HyperUI', repo: 'markmead/hyperui', ref: 'main', dir: 'public/examples' },
  'mui.com': { name: 'Material UI', repo: 'mui/material-ui', ref: 'master', dir: 'docs/data/material/components' },
  'ui.shadcn.com': { name: 'shadcn/ui', base: 'https://ui.shadcn.com/r/styles/new-york-v4/{name}.json' },
  'simplecomponents.vercel.app': { name: 'Simple Components', repo: 'AsimAliMurtaza/simple-components-ui', ref: 'main', dir: '' },
};
const LIB_CODE = 'https://reskin.invalid/code/';   // code found on a site, under a name in its library's cache: never fetched
const LIBS = { list: [], open: null, studio: '', q: '', g: '', show: 40, got: new Map(), done: new Map(), found: new Map(), busy: false };
const libById = id => LIBS.list.find(l => l.id === id);
const libCache = id => 'reskin-library-' + id;

/* ------------------------------------------------------------------ which files are components (no network: tests/libraries.test.js) */
const plainName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// does this repository belong to this site? (a page can link to any number of others)
function repoFits(repo, host) {
  const site = plainName(host.replace(/^www\./, '').split('.')[0]), [owner, name] = repo.split('/').map(plainName);
  return [name, owner].some(x => x.length > 3 && (site.includes(x) || x.includes(site)));
}
// file paths → [{ n: path, t: title, g: group }]. inDir: they're all from a folder that only holds components
function pickFiles(paths, inDir) {
  const title = s => s.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[-_.]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
  const ok = paths.filter(p => !/(^|\/)(node_modules|dist|build|out|tests?|__\w+__|\.[\w-]+)\//.test(p) && !/\.(test|spec|stories|d)\.\w+$/.test(p));
  const html = ok.filter(p => /\.html$/.test(p) && !/-dark\.html$/.test(p) && (inDir || /(^|\/)(examples?|components?|templates?|blocks?|snippets?)\//.test(p)));
  if (html.length >= 5) return html.map(n => {
    const seg = n.split('/'), stem = seg.pop().replace(/\.html$/, ''), dir = seg.pop() || '';
    return { n, t: /^(\d+|index)$/.test(stem) ? `${title(dir)}${stem === 'index' ? '' : ' ' + stem}` : title(stem), g: /^\d+$/.test(stem) || inDir ? title(dir) : title(seg.pop() || dir) };
  });
  const code = ok.filter(p => /\.(tsx|jsx)$/.test(p));
  if (inDir) return code.map(n => ({ n, t: title(n.split('/').pop().replace(/\.\w+$/, '')), g: title(n.slice(inDir.length + 1).split('/')[0]) }));
  // a site's own pages, layout and docs aren't components
  const part = code.filter(p => !/(^|\/)(app|pages|routes|docs?|layouts?|lib|hooks|utils|providers?|contexts?|icons|demos?|examples?|marketing)\//.test(p)
    && !/(^|\/)(types|utils|icons?|providers?|theme-(provider|toggle))\.\w+$/.test(p));
  const from = [/(^|\/)registry\//, /^packages\/[^/]+\//, /(^|\/)(components?|ui|blocks?)\//].map(r => part.filter(p => r.test(p))).find(l => l.length >= 3) || [];
  return from.map(n => {
    const seg = n.split('/'), file = seg.pop().replace(/\.\w+$/, ''), dir = seg[seg.length - 1] || '';
    return { n, t: title(file === 'index' ? dir : file), g: '' };
  });
}
// a file with no default export that has one component needing no settings (a whole block) → its name. With several, the last
// that's exported: it's built from the ones above it.
function showsMain(code) {
  if (/^\s*export\s+default\b|\bas\s+default\b/m.test(code)) return '';
  const all = [...code.matchAll(/^export\s+(?:function\s+([A-Z]\w*)\s*\(\s*\)|const\s+([A-Z]\w*)\s*(?::[^=\n]+)?=\s*\(\s*\)\s*=>)/gm)].map(m => m[1] || m[2]);
  return all.length ? all[all.length - 1] : '';
}
// an import in one of a repository's files → the file it means there, or null (a package, or nothing)
function repoImport(spec, from, paths) {
  const ENDS = ['', '.tsx', '.ts', '.jsx', '.js', '.css', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'], has = p => ENDS.map(e => p + e).find(x => paths.has(x));
  if (spec.startsWith('.')) {
    const at = from.split('/').slice(0, -1);
    for (const s of spec.split('/')) { if (s === '..') at.pop(); else if (s !== '.') at.push(s); }
    return has(at.join('/')) || null;
  }
  const alias = /^(?:@|~|src)\/(.+)$/.exec(spec); if (!alias) return null;
  // "@/" can mean any folder: the file with the most of that path wins, then the one nearest to where it's used
  const want = alias[1].replace(/\.(tsx?|jsx?)$/, '').split('/'), here = from.split('/');
  let best = null, top = [0, 0];
  paths.forEach(p => {
    if (!/\.(tsx?|jsx?|css)$/.test(p) || p === from) return;
    const seg = p.replace(/(\/index)?\.\w+$/, '').split('/'), end = [...seg].reverse(), w = [...want].reverse(), dir = p.split('/');
    let same = 0; while (same < w.length && w[same] === end[same]) same++;
    let near = 0; while (near < here.length && here[near] === dir[near]) near++;
    if (same && (same > top[0] || (same === top[0] && near > top[1]))) { best = p; top = [same, near]; }
  });
  return best;
}
// a registry's list → items. Examples aren't listed: they show the component they're for.
function pickItems(list) {
  const type = i => String(i.type || '').replace('registry:', ''), named = list.filter(i => i && typeof i.name === 'string' && /^[\w./-]+$/.test(i.name));
  const shown = named.filter(i => ['', 'ui', 'component', 'block', 'page', 'item'].includes(type(i)) && i.name !== 'index'), demos = named.filter(i => type(i) === 'example');
  const first = i => i.name.split('-')[0], counts = {}; shown.forEach(i => { counts[first(i)] = (counts[first(i)] || 0) + 1; });
  const prefix = Object.keys(counts).find(k => counts[k] > 5 && counts[k] > shown.length * 0.9);   // "acme-button", "acme-card"…
  const VERSION = /-(js|ts)-(css|tw)$/i, best = new Map(), rank = n => (/-ts-/i.test(n) ? 2 : 0) + (/-tw$/i.test(n) ? 1 : 0);
  shown.forEach(i => { const k = i.name.replace(VERSION, ''); if (VERSION.test(i.name) && (!best.has(k) || rank(i.name) > rank(best.get(k)))) best.set(k, i.name); });
  return shown.filter(i => !VERSION.test(i.name) || best.get(i.name.replace(VERSION, '')) === i.name).map(i => {
    const uses = d => (d.registryDependencies || []).some(x => String(x).split('/').pop().replace(/\.json$/, '') === i.name);
    const demo = demos.find(d => d.name === i.name + '-demo' || d.name === i.name + '-example') || demos.find(uses);
    const short = prefix && i.name.startsWith(prefix + '-') ? i.name.slice(prefix.length + 1) : i.name;
    return { n: i.name, t: typeof i.title === 'string' && /[A-Z ]/.test(i.title) ? i.title.slice(0, 60) : titleCase(short), g: Array.isArray(i.categories) && typeof i.categories[0] === 'string' ? titleCase(i.categories[0]) : '', ...(demo ? { d: demo.name } : {}) };
  });
}
// a link to one component's page (…/components/liquid-glass) → which of its library's items it means.
// exact: the one with that name (or title). near: its versions (accordion-01, accordion-02…), when there's no exact one.
function pageItems(items, path) {
  const slug = (decodeURIComponent(String(path || '')).split(/[?#]/)[0].split('/').filter(Boolean).pop() || '').replace(/\.(json|html?|tsx?|jsx?)$/i, '').toLowerCase();
  const p = plainName(slug); if (p.length < 2) return { slug: '', exact: [], near: [] };
  const stem = i => { const seg = String(i.n).toLowerCase().replace(/\.\w+$/, '').split('/'), last = seg.pop(); return last === 'index' ? seg.pop() || last : last; };
  const exact = items.filter(i => plainName(stem(i)) === p || plainName(i.t) === p);
  const near = exact.length ? [] : items.filter(i => { const s = stem(i); return s.startsWith(slug + '-') || s.startsWith(slug + '_') || new RegExp('^' + p + '\\d+$').test(plainName(s)); });
  return { slug, exact, near };
}
// the word a site goes by in shadcn's list of registries: emailcn.run → emailcn, ui.trophy.so → trophy, audio-ui.xyz → audioui
function siteWord(host) {
  const parts = String(host).toLowerCase().replace(/^www\./, '').split('.').slice(0, -1).filter(w => !/^(ui|app|docs|components?|www)$/.test(w));
  return plainName(parts[0] || '');
}
// a registry in that list that goes by the same name (when the site's own address isn't in it, or can't be read)
const sameName = (r, word) => { const n = plainName(String(r.name || '').replace(/^@/, '')); return word.length > 3 && (n === word || n === word + 'ui' || word === n + 'ui'); };

/* ------------------------------------------------------------------ finding a library */
async function libText(url, lib) {
  if (!/^https:\/\//.test(url)) throw new Error('Only https links can be used');
  let box = null; if (lib && window.caches) try { box = await caches.open(libCache(lib)); const hit = await box.match(url); if (hit) return await hit.text(); } catch { box = null; }
  if (url.startsWith(LIB_CODE)) { const lb = libById(lib), c = lb && lb._codes && lb._codes.get(url); if (c != null) return c; throw new Error('Its code isn’t saved here any more. Use Update on the library'); }
  const get = () => fetch(url, { signal: AbortSignal.timeout(15000), credentials: 'omit' }).catch(() => null);
  let r = await get();
  if (r && r.status === 429) { await new Promise(ok => setTimeout(ok, 2500)); r = await get(); }   // too many at once: once more, a moment later
  let t;
  if (r) { if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`); t = await r.text(); }
  else t = await siteText(url);   // the browser isn't allowed to: Reskin's reader is
  if (t.length > 6e6) throw new Error('That file is too big');
  // no room for it: it's read from the site again next time
  if (box && (!lib || libById(lib))) try { await box.put(url, new Response(t)); } catch {}
  return t;
}
const tryText = async url => { try { return await libText(url); } catch { return ''; } };
const tryJson = async url => { try { return JSON.parse(await libText(url)); } catch { return null; } };
const libId = s => s.toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// base: where each item is, with {name} in it
async function registryLib(base, home, name) {
  const at = n => base.replace('{name}', n).replace('{style}', 'new-york-v4'), list = [at('registry')];
  if (!/\.json$/.test(base)) list.push(at('registry') + '.json');
  for (const url of list) {
    const d = await tryJson(url), arr = Array.isArray(d) ? d : d && d.items; if (!Array.isArray(arr)) continue;
    const items = pickItems(arr); if (!items.length) continue;
    const label = home.hostname.replace(/^www\./, '').split('.')[0];
    return { id: libId(home.hostname), name: name || titleCase(d.name &&  plainName(d.name) !== 'registry' && d.name.length < 30 ? d.name.replace(/^@/, '') : label), home: home.origin, kind: 'registry', base: url.endsWith('.json') && !/\.json$/.test(base) ? base + '.json' : base, items };
  }
  return null;
}
async function repoPaths(repo, ref, dir) {
  const d = await tryJson(`https://api.github.com/repos/${repo}/git/trees/${ref}${dir ? ':' + dir : ''}?recursive=1`);
  if (d && Array.isArray(d.tree) && !d.truncated) return { ref, paths: d.tree.filter(x => x.type === 'blob').map(x => (dir ? dir + '/' : '') + x.path) };
  // GitHub only answers 60 of these an hour: jsDelivr has the same files
  for (const r of ref === 'HEAD' ? ['main', 'master'] : [ref]) {
    const j = await tryJson(`https://data.jsdelivr.com/v1/packages/gh/${repo}@${r}?structure=flat`);
    if (j && Array.isArray(j.files)) return { ref: r, paths: j.files.map(f => f.name.replace(/^\//, '')).filter(p => !dir || p.startsWith(dir + '/')) };
  }
  return null;
}
async function repoLib(repo, home, o = {}) {
  const got = await repoPaths(repo, o.ref || 'HEAD', o.dir || ''); if (!got) return null;
  const count = r => got.paths.filter(p => r.test(p)).length, items = pickFiles(got.paths, o.dir || '');
  // mostly something else: the React in it is only its website
  const other = [['Flutter', /\.dart$/], ['Svelte', /\.svelte$/], ['Vue', /\.vue$/], ['Swift', /\.swift$/]].find(([, r]) => count(r) > (items.length ? Math.max(5, items.length * 1.5) : 0));
  if (other || !items.length) {
    if (other) throw new Error(`That library is made with ${other[0]}. Reskin can use React and HTML components.`);
    return null;
  }
  // the files components can use: everything but the site's own pages
  const files = got.paths.filter(p => /\.(tsx?|jsx?|css|html)$/.test(p) && !/(^|\/)(node_modules|tests?|\.[\w-]+)\//.test(p) && !/\.d\.ts$/.test(p));
  const css = files.filter(p => /(^|\/)(globals?|index|theme|themes|tokens|styles?)\.css$/.test(p)).slice(0, 3);
  return { id: libId(o.name ? home.hostname : repo), name: o.name || titleCase(repo.split('/')[1]), home: home.href, kind: 'repo', repo, ref: got.ref, css, items, ...(items.some(i => /\.(tsx|jsx)$/.test(i.n)) ? { files } : {}) };
}
// The site's own repository, found by searching GitHub: only one that gives this site as its website counts
async function repoByHomepage(host) {
  const words = /\.(vercel|netlify|pages|github)\.(app|dev|io)$/.test(host) ? host.split('.')[0] : host.replace(/\.[a-z]+$/, '').replace(/\./g, ' ');
  const d = await tryJson('https://api.github.com/search/repositories?per_page=30&q=' + encodeURIComponent(words));
  const its = (d && d.items || []).filter(r => r.homepage && !r.fork && sameSite(/^https?:/.test(r.homepage) ? r.homepage : 'https://' + r.homepage, new URL('https://' + host)) && !/(icons?|native|cli|figma|starter|template|vue|svelte|angular|flask|mcp|plugin)$/i.test(r.name));
  return its.sort((a, b) => b.stargazers_count - a.stargazers_count).map(r => r.full_name);
}
// The code a site has on itself, on its pages, in their data or in its scripts. limit: how much it may read
async function siteCodes(home, page, say, limit) {
  const found = [], seen = new Set(), read = new Set(), key = c => c.code.replace(/\s+/g, '');
  let left = limit.reads;
  const keep = (list, where) => list.forEach(c => { const k = key(c); if (!seen.has(k) && found.length < 400) { seen.add(k); found.push({ ...c, where }); } });
  const each = async (list, fn) => { let i = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (i < list.length && left > 0) { left--; await fn(list[i++]); } })); };
  const readScripts = async (text, at, deep) => {
    const next = [];
    await each(scriptsIn(text, at, true).filter(u => !read.has(u) && read.add(u)).slice(0, 40), async u => { const t = await tryText(u); keep(codesIn(t, false), at); if (deep) next.push(...scriptsIn(t, u, false)); });
    if (deep) await each([...new Set(next)].filter(u => !read.has(u) && read.add(u)).slice(0, limit.later), async u => keep(codesIn(await tryText(u), false), at));
  };
  keep(codesIn(page, true), home.href); await readScripts(page, home.href, true);
  if (!limit.pages) return found;
  const links = [...page.matchAll(/<a\b[^>]*?\shref="([^"#]+)"/gi)].map(m => unEntity(m[1]));
  let pages = componentPages(links, home.href);
  if (pages.length < 8) pages = componentPages([...links, ...[...(await tryText(home.origin + '/sitemap.xml')).matchAll(/<loc>\s*([^<\s]+)/g)].map(m => unEntity(m[1]))], home.href);
  pages = pages.slice(0, limit.pages); let n = 0;
  await each(pages, async u => {
    say(`Reading its pages… ${++n} of ${pages.length}`);
    const t = await tryText(u), got = codesIn(t, true); keep(got, u);
    if (!got.length) await readScripts(t, u, false);
  });
  return found;
}
// what was found → a library's items. Several on one page share its name.
function codeItems2(codes, home) {
  const per = {}, n = {}; codes.forEach(c => { per[c.where] = (per[c.where] || 0) + 1; });
  const used = new Set();
  return codes.map((c, i) => {
    const slug = decodeURIComponent(new URL(c.where).pathname.replace(/\/+$/, '').split('/').pop() || '').replace(/\.html?$/, ''), onPage = c.where !== home.href && slug;
    n[c.where] = (n[c.where] || 0) + 1;
    let t = onPage && (per[c.where] === 1 || c.kind === 'html') ? titleCase(slug) + (per[c.where] > 1 ? ' ' + n[c.where] : '') : String(guessCompName(c.code, c.kind) || 'Component').slice(0, 50);
    const first = t; for (let k = 2; used.has(t); k++) t = `${first} ${k}`; used.add(t);
    return { n: `code-${i}.${c.kind}`, t, g: onPage ? titleCase(slug) : '', code: c.code };
  });
}
// a library with code found on its site: the code is kept apart from the list
function withCodes(lib, items) {
  lib._codes = new Map([...(lib._codes || []), ...items.map(i => [LIB_CODE + lib.id + '/' + i.n, i.code])]);
  lib.items = lib.items.concat(items.map(({ code, ...i }) => ({ ...i, s: 1 })));
  return lib;
}
// shadcn's public list of registries: 600+ libraries, each with its website
const sameSite = (a, b) => { try { return new URL(a).hostname.replace(/^www\./, '') === b.hostname.replace(/^www\./, ''); } catch { return false; } };

async function findLibrary(link, say = () => {}) {
  let home; try { home = new URL(String(link).trim().replace(/[|\s]+$/, '').replace(/^(?!https?:)/, 'https://').replace(/^http:/, 'https:')); } catch { throw new Error('That doesn’t look like a link'); }
  const host = home.hostname.replace(/^www\./, ''), known = LIB_HOMES[host];
  if (host === 'github.com') {
    const [owner, name] = home.pathname.split('/').filter(Boolean); if (!name) throw new Error('Use the link to one repository: github.com/owner/name');
    say('Reading its files on GitHub…');
    const lib = await repoLib(`${owner}/${name.replace(/\.git$/, '')}`, home); if (lib) return lib;
    throw new Error('No components found in that repository');
  }
  if (known) { say('Reading its list of components…'); const lib = known.base ? await registryLib(known.base, home, known.name) : await repoLib(known.repo, home, known); if (lib) return lib; throw new Error(`Couldn’t read ${known.name}’s files right now. Try again in a few minutes.`); }
  say('Looking for its list of components…');
  // the list and the components can be in different places: use the place its first component is really at
  let locked = '';   // it has a list, but its components need an account
  const works = async (lib, more = []) => {
    for (const base of [lib.base, ...more, home.origin + '/r/{name}.json', home.origin + '/registry/{name}.json']) {
      let d = null; try { d = JSON.parse(await libText(base.replace('{name}', lib.items[0].n).replace('{style}', 'new-york-v4'))); } catch (e) { if (/answered 40[123]\b/.test(e.message)) locked = lib.name; }
      if (d && Array.isArray(d.files) && d.files.some(f => f && f.content)) return { ...lib, base };
    }
    return null;
  };
  for (const p of ['/r/{name}.json', '/{name}.json']) { const lib = await registryLib(home.origin + p, home), ok = lib && await works(lib); if (ok) return ok; }
  let dir = []; try { dir = await registryDirectory(); } catch {}
  const reg = dir.find(r => /^https:\/\//.test(r.url) && (sameSite(r.homepage, home) || sameSite(r.url, home)));
  if (reg) { const lib = await registryLib(reg.url, home, titleCase(reg.name.slice(1))), ok = lib && await works(lib, [reg.url]); if (ok) return ok; }
  // listed under its name at another address (it moved, or this one is down): that one, if it really has code
  const word = siteWord(host), alias = !reg && dir.find(r => /^https:\/\//.test(r.url) && sameName(r, word));
  if (alias) {
    let at; try { at = new URL(alias.homepage || alias.url); } catch { at = new URL(alias.url); }
    const lib = await registryLib(alias.url, at, titleCase(alias.name.slice(1))), ok = lib && await works(lib, [alias.url]); if (ok) return ok;
  }
  // its own repository, if it says where that is: on the page, in llms.txt, or in the page's own script
  say('Looking for its code on GitHub…');
  const page = await tryText(home.href), notes = await tryText(home.origin + '/llms.txt');
  const scripts = [...page.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => new URL(m[1], home.href)).filter(u => u.origin === home.origin).slice(0, 2);
  const reposIn = t => [...new Set([...t.matchAll(/github\.com\/([\w.-]+\/[\w.-]+)/g)].map(m => m[1].replace(/\.git$|[.]$/, '')))].filter(r => repoFits(r, host));
  let repos = reposIn(page + notes);
  if (!repos.length) repos = reposIn((await Promise.all(scripts.map(u => tryText(u.href)))).join('\n'));
  const named = (/<title[^>]*>\s*([^<|—–·:-]+)/.exec(page) || [])[1];
  if (!repos.length) repos = await repoByHomepage(host);
  // what the page calls itself, unless that's only what's on it ("Components")
  const own = named ? unEntity(named.trim()) : '', called = own.length > 1 && own.length < 28 && !/^(the |all |our |free |ui |react )*(components?|recipes?|blocks?|templates?|library|docs|documentation|home|introduction|overview|examples?|ui)$/i.test(own) ? own : '';
  let repoSays = null;
  for (const r of repos.slice(0, 3)) {
    let lib = null; try { lib = await repoLib(r, home); } catch (e) { repoSays = e; }
    if (!lib) continue;
    lib = { ...lib, id: libId(home.hostname), name: called || lib.name };
    if (!page) return lib;
    // what's only on its site (a library's blocks, often): added to what's in its repository
    say('Looking for more on its site…');
    const have = new Set(lib.items.map(i => plainName(i.t))), more = codeItems2(await siteCodes(home, page, say, { reads: 40, later: 12, pages: 0 }), home).filter(i => !have.has(plainName(i.t)));
    const kind = titleCase(home.pathname.replace(/\/+$/, '').split('/').pop() || '') || 'More';
    return more.length ? withCodes(lib, more.map(i => ({ ...i, g: i.g || kind }))) : lib;
  }
  if (page) {
    say('Looking for code on its pages…');
    const codes = await siteCodes(home, page, say, { reads: 170, later: 60, pages: 60 });
    if (codes.length) { const lib = { id: libId(home.hostname), name: called || titleCase(host.split('.')[0]), home: home.href, kind: 'site', items: [] }; return withCodes(lib, codeItems2(codes, home)); }
  }
  if (repoSays) throw repoSays;
  if (locked) throw new Error(`${locked} lists its components, but their code needs a paid account or a sign-in. Copy the code from its site and paste it here instead.`);
  if (!/^\s*<!doctype html/i.test(notes) && /\.svelte\b/.test(notes)) throw new Error('That library is made with Svelte. Reskin can use React and HTML components.');
  throw new Error(`Reskin couldn’t find ${host}’s components. ${page ? 'Their code isn’t on its pages or on GitHub, or you need to sign in to see it.' : 'It can’t be read right now.'} You can save the ones you like with the browser extension.`);
}

/* ------------------------------------------------------------------ a link to one component on a library's site */
const linkKey = s => { try { return new URL(String(s).trim().replace(/^(?!https?:)/, 'https://')).href; } catch { return String(s); } };
const linkLibs = new Map();   // host → the library found for it while Reskin is open (or why there isn't one)
// The component a link is to, found through its library: wherever that library keeps its code, and whatever it calls it.
// When the link isn't to one component (a list, a kind, several versions), what was found is kept for addLibrary, which
// then opens that library searched for it.
async function componentFromLibrary(url, say = () => {}) {
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'github.com' || !url.pathname.replace(/\/+$/, '')) return null;   // a whole library: addLibrary's
  let lib = LIBS.list.find(l => sameSite(l.home, url));
  if (!lib) {
    if (!linkLibs.has(host)) linkLibs.set(host, findLibrary(url.origin, say).catch(e => findLibrary(url.href, say).catch(() => { throw e; })));
    try { lib = await linkLibs.get(host); } catch (e) { linkLibs.delete(host); LIBS.found.set(linkKey(url.href), { err: e }); return null; }
  }
  const { slug, exact, near } = pageItems(lib.items, url.pathname);
  if (exact.length === 1) {
    let c; try { c = await libLoad(lib, exact[0]); } catch (e) { LIBS.found.set(linkKey(url.href), { lib, q: slug.replace(/[-_]+/g, ' ') }); throw e; }
    const { _pp, ...data } = c, mine = structuredClone(data);   // _pp holds a function
    if (!libById(lib.id)) delete mine.from;   // its library isn't one of yours
    return [{ ...mine, url: url.href }];
  }
  // what a search for it would find in the library's own list
  const finds = q => q && lib.items.some(i => (i.t + ' ' + itemGroup(i)).toLowerCase().includes(q));
  const q = [slug.replace(/[-_]+/g, ' '), slug.replace(/[-_]+/g, ' ').replace(/s$/, '')].find(finds) || '';   // "charts" finds "Bar Chart"
  LIBS.found.set(linkKey(url.href), { lib, q });
  return null;
}

/* ------------------------------------------------------------------ one component: its code and everything it needs */
async function registryParts(lib, name, out, main) {
  const url = /^https:/.test(name) ? name : lib.base.replace('{name}', name).replace('{style}', 'new-york-v4');
  if (out.seen.has(url) || out.seen.size > 14) return;
  out.seen.add(url);
  let d; try { d = JSON.parse(await libText(url, lib.id)); } catch (e) { if (main) throw new Error('Its code couldn’t be read'); return; }   // something it needs is missing: a stand-in is used
  const files = (d.files || []).filter(f => f && typeof f.content === 'string' && /\.(tsx?|jsx?|css)$/.test(f.path || ''));
  if (main && !files.length) throw new Error('It has no code of its own');
  const own = files.map(f => { const seg = f.path.split('/'), file = seg.pop(); return { name: /^index\./.test(file) ? (seg.pop() || 'index') + file.slice(5) : file, code: f.content, main: !!main }; });
  const V = d.cssVars || {}; Object.entries({ ...V.theme, ...V.light }).forEach(([k, v]) => { k = k.startsWith('--') ? k : '--' + k; if (!(k in out.vars)) out.vars[k] = String(v); });
  out.deps.push(...(Array.isArray(d.dependencies) ? d.dependencies : []));
  for (const dep of Array.isArray(d.registryDependencies) ? d.registryDependencies : []) {
    const last = String(dep).split('/').pop().replace(/\.json$/, '');
    if (/^(utils|cn|index)$/.test(last)) continue;
    const ours = !/^https?:/.test(dep) && lib.items.some(i => i.n === last);
    try { await registryParts(lib, ours ? last : await addToUrl(dep), out); } catch {}
  }
  out.parts.push(...own);
}
async function repoParts(lib, path, out) {
  if (out.seen.has(path) || out.seen.size > 24) return;
  out.seen.add(path);
  const enc = path.split('/').map(encodeURIComponent).join('/');
  let code; try { code = await libText(`https://raw.githubusercontent.com/${lib.repo}/${lib.ref}/${enc}`, lib.id); }
  catch (e) { try { code = await libText(`https://cdn.jsdelivr.net/gh/${lib.repo}${lib.ref === 'HEAD' ? '' : '@' + lib.ref}/${enc}`, lib.id); } catch { if (out.seen.size === 1) throw new Error('Its code couldn’t be read'); return; } }
  const seg = path.split('/'), file = seg.pop(), paths = out.paths || (out.paths = new Set(lib.files || []));
  out.parts.push({ name: /^index\./.test(file) ? (seg.pop() || 'index') + file.slice(5) : file, code, main: out.seen.size === 1 });
  for (const spec of importsIn(code)) { const p = repoImport(spec, path, paths); if (p) await repoParts(lib, p, out); }
}
const importsIn = code => [...code.matchAll(/^\s*(?:import|export)\s(?:[^'"`;]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)].map(m => m[1]);
// a page from a repository: the styles it had on its own site aren't there, so Tailwind makes them
const htmlItem = html => {
  const cut = html.replace(/<link\b[^>]*href="\/(?!\/)[^"]*"[^>]*>/gi, '').replace(/<script\b[^>]*src="\/(?!\/)[^"]*"[^>]*>\s*<\/script>/gi, '');
  if (/cdn\.tailwindcss|@tailwindcss\/browser/.test(cut)) return cut;
  if (!/<html|<body/i.test(cut)) return /<style/i.test(cut) ? cut : `<!doctype html><html><head><meta charset="utf-8"><script src="${TW4_SRC}"><\/script></head><body>${cut}</body></html>`;
  return cut === html ? cut : cut.replace(/<\/head>/i, `<script src="${TW4_SRC}"><\/script></head>`);
};
async function libFiles(lib, item) {
  const out = { parts: [], vars: {}, deps: [], seen: new Set() };
  if (item.s) {   // found on its site; in a library with a repository, what it needs is there
    const code = await libText(LIB_CODE + lib.id + '/' + item.n, lib.id), paths = out.paths = new Set(lib.files || []);
    out.parts.push({ name: plainName(item.t) + '-example.' + (item.n.endsWith('.html') ? 'html' : 'tsx'), code, main: true });
    if (lib.repo && paths.size) { out.seen.add(item.n); for (const spec of importsIn(code)) { const p = repoImport(spec, 'src/x.tsx', paths); if (p) await repoParts(lib, p, out); } }
    return out;
  }
  if (lib.kind === 'repo') {
    await repoParts(lib, item.n, out);
    if (/\.(tsx|jsx)$/.test(item.n)) for (const p of lib.css || []) try { const v = themeVarsFromCss(await libText(`https://raw.githubusercontent.com/${lib.repo}/${lib.ref}/${p}`, lib.id)); out.vars = { ...v, ...out.vars }; } catch {}
    return out;
  }
  await registryParts(lib, item.n, out, !item.d);
  if (item.d) { const had = new Set(out.parts); try { await registryParts(lib, item.d, out, true); } catch {} out.parts.forEach(p => { p.main = !had.has(p); }); }
  return out;
}
// the component, ready to show. Kept while Reskin is open, so placing one that's been shown is instant.
function libLoad(lib, item) {
  const key = libKey(lib, item);
  if (!LIBS.got.has(key)) LIBS.got.set(key, (async () => {
    const f = await libFiles(lib, item), script = p => !/\.css$/.test(p.name), first = f.parts.find(p => p.main && script(p)) || f.parts.find(script) || f.parts[0];
    if (!first) throw new Error('Its code couldn’t be read');
    const base = { name: item.t, source: lib.name, url: lib.home, collection: lib.name, from: key };
    if (/\.html$/.test(item.n)) return Object.assign(base, { kind: 'html', code: htmlItem(first.code) });
    // the one that's shown can be called the same as one it needs ("alert" shows "alert"): then it gets a name of its own
    const stem = s => s.replace(/\.\w+$/, '').toLowerCase();
    if (f.parts.some(p => p !== first && script(p) && stem(p.name) === stem(first.name))) first.name = stem(first.name) + '-demo.tsx';
    // its file says which component it's for, but not always as the default: then what it's made of isn't shown instead
    const whole = showsMain(first.code); if (whole && f.parts.length > 1) first.code += `\n\nexport default ${whole};\n`;
    const c = Object.assign(base, { kind: 'tsx', code: joinFiles(f.parts.map(p => ({ name: p.name, code: p.code }))) || first.code, deps: [...new Set(f.deps)].filter(d => typeof d === 'string'),
      registry: { origin: new URL(lib.home).origin, cssVars: lib.kind === 'repo' ? varsFor(f.parts.map(p => p.code).join('\n'), f.vars) : f.vars, description: '' } });
    await checkLibraries(c);
    LIBS.done.set(key, c);
    return c;
  })().then(c => { LIBS.done.set(key, c); return c; }, e => { LIBS.got.delete(key); throw e; }));   // asked for again: tried again
  return LIBS.got.get(key);
}
const libKey = (lib, item) => `lib:${lib.id}:${encodeURIComponent(item.n)}`;
function libAt(key) {
  const m = /^lib:([^:]+):(.+)$/.exec(key || ''), lib = m && libById(m[1]), n = m && decodeURIComponent(m[2]), item = lib && lib.items.find(i => i.n === n);
  return item ? { lib, item } : null;
}
// one of a library's components → one of yours (the same one if you've used it before). Anything else is left as it is.
async function libReal(id) {
  if (!/^lib:/.test(id || '')) return id;
  const have = comps.list.find(c => c.from === id); if (have) return have.id;
  const at = libAt(id); if (!at) return null;
  let wait = LIBS.done.has(id) ? 0 : setTimeout(() => { wait = 0; toast(`Getting “${at.item.t}” ready…`, 4000); }, 400);
  try {
    const c = await libLoad(at.lib, at.item), again = comps.list.find(x => x.from === id);
    if (again) return again.id;
    const { _pp, ...data } = c, mine = { id: newId(), created: Date.now(), ...structuredClone(data) };   // _pp is worked out from the code, and holds a function
    comps.list.unshift(mine); comps.save(); return mine.id;
  } catch (e) { toast(`Couldn’t get “${at.item.t}”: ${e.message}`, 5000); return null; }
  finally { clearTimeout(wait); }
}
const libPeek = id => LIBS.done.get(id) || null;

/* ------------------------------------------------------------------ keeping libraries */
const LIB_LISTS = ['reskin-libraries', 'https://reskin.invalid/libraries.json'];   // a cache and its one entry: nothing is fetched from there
async function libSave() {
  try {
    const box = await caches.open(LIB_LISTS[0]);
    await box.put(LIB_LISTS[1], new Response(JSON.stringify(LIBS.list.map(({ _run, _n, _codes, _fresh, ...l }) => ({ ...l, items: l.items.map(({ _c, ...i }) => i) })))));
  } catch { toast('This browser couldn’t keep your libraries. They’re here until you close Reskin.', 6000); }
}
async function libRead() {
  let saved = [];
  try { const hit = await (await caches.open(LIB_LISTS[0])).match(LIB_LISTS[1]); if (hit) saved = await hit.json(); } catch {}
  if (!Array.isArray(saved)) return;
  LIBS.list = saved.filter(l => l && l.id && Array.isArray(l.items) && !libById(l.id)).concat(LIBS.list);   // one added meanwhile stays
  if (state.view === 'library') renderCats(); else if (state.view === 'studio') paintStudioLibs();
}
function libStatus(text) {
  let t = $('libCheck'); if (!t) { t = document.createElement('div'); t.id = 'libCheck'; t.className = 'lib-check'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  if (text) t.innerHTML = `<i class="lc-spin" aria-hidden="true"></i><span><b>${esc(text)}</b></span>`;
  t.classList.toggle('show', !!text);
}
function keepLibrary(lib) {
  const old = libById(lib.id); lib.at = Date.now();
  if (old) { [...LIBS.got.keys()].filter(k => k.startsWith(`lib:${lib.id}:`)).forEach(k => { LIBS.got.delete(k); LIBS.done.delete(k); }); lib._fresh = window.caches ? caches.delete(libCache(lib.id)).catch(() => {}) : null; }
  LIBS.list = old ? LIBS.list.map(l => (l === old ? lib : l)) : LIBS.list.concat(lib);
  Object.assign(LIBS, { open: lib.id, studio: lib.id, q: '', g: '', show: 40 });
  libSave(); libKeepCode(lib);
  toast(`${old ? 'Updated' : 'Added'} ${lib.name}: ${lib.items.length} component${lib.items.length === 1 ? '' : 's'}`, 4000);
  return lib;
}
async function addLibrary(link, find = findLibrary) {
  if (LIBS.busy) { toast('Still looking through the last library'); return null; }
  LIBS.busy = true;
  // a component's link that turned out to be a list, a kind or several versions: its library, searched for it
  const pre = find === findLibrary && LIBS.found.get(linkKey(link)); LIBS.found.delete(linkKey(link));
  try {
    if (pre && pre.err) throw pre.err;
    if (pre && libById(pre.lib.id)) { Object.assign(LIBS, { open: pre.lib.id, studio: pre.lib.id, q: pre.q, g: '', show: 40 }); return pre.lib; }
    const lib = keepLibrary(pre ? pre.lib : await find(link, libStatus));
    if (pre && pre.q) LIBS.q = pre.q;
    return lib;
  } finally { LIBS.busy = false; libStatus(''); }
}
function removeLibrary(id) {
  const lib = libById(id), at = LIBS.list.indexOf(lib); if (!lib) return;
  LIBS.list = LIBS.list.filter(l => l !== lib); if (LIBS.open === id) LIBS.open = null; if (LIBS.studio === id) LIBS.studio = '';
  libSave(); if (window.caches) caches.delete(libCache(id)).catch(() => {});
  if (state.view === 'library') renderLibrary(); else paintStudioLibs();
  toastUndo(`Removed ${lib.name}. The components you’ve used stay in your Library`, () => { lib.kept = false; LIBS.list.splice(at, 0, lib); libSave(); if (state.view === 'library') renderLibrary(); else paintStudioLibs(); });
}
// its components' code, saved in the background so it's here next time: a few at a time, and it stops if the library goes
async function libKeepCode(lib) {
  if (lib.kept || lib._run || !window.caches) return;
  lib._run = true; let next = 0, n = 0, bad = 0;
  await lib._fresh;   // its old copies are gone first
  if (lib._codes) try { const box = await caches.open(libCache(lib.id)); for (const [url, code] of lib._codes) await box.put(url, new Response(code)); } catch {}
  const here = () => libById(lib.id) === lib;
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (next < lib.items.length && here() && bad < 12) {
      const item = lib.items[next++];
      try { await libFiles(lib, item); n++; } catch { bad++; }
      lib._n = n; document.querySelectorAll(`[data-lib-kept="${lib.id}"]`).forEach(x => { x.textContent = keptText(lib); });
    }
  }));
  lib._run = false;
  if (here() && bad < 12) { lib.kept = true; libSave(); }
  document.querySelectorAll(`[data-lib-kept="${lib.id}"]`).forEach(x => { x.textContent = keptText(lib); });
}
const keptText = lib => (lib.kept ? 'Saved in this browser' : lib._run ? `Saving in this browser… ${lib._n || 0} of ${lib.items.length}` : '');
/* ------------------------------------------------------------------ showing them */
const PREV = { run: 0, wait: [] };
function prevNext() {
  while (PREV.run < 3 && PREV.wait.length) {
    const el = PREV.wait.pop(); if (!el.isConnected || !el._see || el._on) continue;
    PREV.run++; el._on = true;
    libLoad(el._lib, el._item).then(c => {
      const th = el.querySelector('.th'); th.classList.remove('wait');
      if (c.libs && c.libs.ok === false && !/too long/.test(c.libs.why || '')) { el._bad = true;   // a slow one may still show: let it try
        th.innerHTML = '<span class="lb-no">No preview</span>'; el.title = `It may need settings or data to show. ${c.libs.why || ''}`; return; }
      if (!el._see || !el.isConnected) { el._on = false; return; }
      const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('tabindex', '-1'); f.title = c.name;
      f.srcdoc = compThumbDoc(c); th.replaceChildren(f); f.style.transform = `scale(${th.clientWidth / 600})`;
    }, e => { el._bad = true; const th = el.querySelector('.th'); th.classList.remove('wait'); th.innerHTML = '<span class="lb-no">Couldn’t load</span>'; el.title = e.message; })
      .finally(() => { PREV.run--; prevNext(); });
  }
}
// only the ones you can see are running
const prevEye = new IntersectionObserver(list => {
  list.forEach(({ target: el, isIntersecting: on }) => {
    el._see = on;
    if (on && !el._on && !el._bad) PREV.wait.push(el);
    if (!on && el._on && !el._bad) { const f = el.querySelector('.th iframe'); if (f) { f.remove(); el._on = false; el.querySelector('.th').classList.add('wait'); } }
  });
  prevNext();
}, { rootMargin: '120px' });

const itemGroup = item => item.g || catName(item._c || (item._c = sortComp({ name: item.t })));
// a library's components, in the Library or in Studio
function paintLib(box, lib, inStudio) {
  const groups = [...new Set(lib.items.map(itemGroup))].sort((a, b) => a.localeCompare(b)); if (!groups.includes(LIBS.g)) LIBS.g = '';
  const repo = lib.repo ? `<a href="https://github.com/${esc(lib.repo)}" target="_blank" rel="noopener">Its code and licence</a>` : '';
  box.innerHTML = `<div class="lb-h">${inStudio ? '' : `<h3>${esc(lib.name)}</h3>`}
      <p class="found"><a href="${esc(lib.home)}" target="_blank" rel="noopener">${esc(new URL(lib.home).hostname)}</a>${repo ? ' · ' + repo : ''} <span data-lib-kept="${esc(lib.id)}">${keptText(lib)}</span></p>
      <div class="lb-find"><input type="search" class="lb-q" placeholder="Search ${lib.items.length} components" aria-label="Search ${esc(lib.name)}" value="${esc(LIBS.q)}">
        ${groups.length > 1 ? `<select class="lb-g" aria-label="Kind of component"><option value="">All kinds</option>${groups.map(g => `<option ${g === LIBS.g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>` : ''}
        ${inStudio ? '' : `<button class="ghost lb-up" type="button">${ic('refresh-cw')} Update</button><button class="ghost lb-rm" type="button">Remove</button>`}</div>
      ${inStudio ? '' : '<p class="found">Drag one onto your page, or save the ones you like: saved ones are kept with your account when you’re signed in. Check the library’s licence before you publish.</p>'}</div>
    <div class="${inStudio ? 'st-chips' : 'lb-grid'}"></div><button class="ghost lb-more" type="button" hidden>Show more</button>`;
  const grid = box.children[1], more = box.querySelector('.lb-more');
  const fill = from => {
    const q = LIBS.q.trim().toLowerCase(), hits = lib.items.filter(i => (!LIBS.g || itemGroup(i) === LIBS.g) && (!q || (i.t + ' ' + itemGroup(i)).toLowerCase().includes(q)));
    if (!from) { grid.querySelectorAll('.lb').forEach(x => prevEye.unobserve(x)); grid.innerHTML = hits.length ? '' : '<div class="bx-empty">Nothing matches. Try another word.</div>'; }
    hits.slice(from, LIBS.show).forEach(item => grid.appendChild(libCard(lib, item, inStudio)));
    more.hidden = hits.length <= LIBS.show; more.textContent = `Show more (${hits.length - LIBS.show})`;
  };
  fill(0);
  box.querySelector('.lb-q').oninput = e => { LIBS.q = e.target.value; LIBS.show = 40; fill(0); };
  if (box.querySelector('.lb-g')) box.querySelector('.lb-g').onchange = e => { LIBS.g = e.target.value; LIBS.show = 40; fill(0); };
  more.onclick = () => { const was = LIBS.show; LIBS.show += 40; fill(was); };
  if (!inStudio) {
    box.querySelector('.lb-rm').onclick = () => removeLibrary(lib.id);
    box.querySelector('.lb-up').onclick = () => addLibrary(lib.home).then(l => l && renderLibrary(), e => toast(e.message, 6000));
  }
  libKeepCode(lib);
}
function libCard(lib, item, inStudio) {
  const el = document.createElement('div'), key = libKey(lib, item), mine = () => comps.list.some(c => c.from === key);
  el.className = 'st-chip lb'; el.dataset.c = key; el.title = 'Drag it onto your page, or click it and then click where it goes';
  el._lib = lib; el._item = item;
  el.innerHTML = `<div class="th wait"></div><span>${esc(item.t)}</span><small>${esc(itemGroup(item))}</small><button type="button" class="lb-save" aria-label="Save ${esc(item.t)} to your components">${mine() ? `${ic('check')} Saved` : 'Save'}</button>`;
  const b = el.querySelector('.lb-save'); b.disabled = mine();
  b.onclick = async () => {
    b.disabled = true; b.textContent = 'Saving…';
    const id = await libReal(key); b.disabled = !!id; b.innerHTML = id ? `${ic('check')} Saved` : 'Save';
    if (id) { toast(`Saved “${item.t}” to your components`); updateSavedCount(); if (!inStudio) renderCats(); }
  };
  makeCarryable(el, { id: key, name: item.t }, async e => {
    const swap = S.swapFor, at = S.addAt;
    if (state.view === 'studio' && (swap || at)) {
      const id = await libReal(key); if (!id || S.swapFor !== swap || S.addAt !== at) return;
      S.swapFor = null;
      return placeComp(id, swap ? (swap.editId ? { kind: 'swap', editId: swap.editId } : { kind: 'swapblock', scope: swap.blockId }) : { kind: 'gap', ...at });
    }
    if (CARRY.id === key) return carryCancel();
    libLoad(lib, item).catch(() => {});   // it's on its way while you choose where it goes
    startCarry({ id: key, name: item.t }, e.clientX, e.clientY, { sticky: true });
  });
  el.addEventListener('pointerdown', () => { if (!el._bad) libLoad(lib, item).catch(() => {}); });
  prevEye.observe(el);
  return el;
}

/* ---- Library: Components → Libraries → each one ---- */
function paintLibNav(nav) {
  nav.insertAdjacentHTML('beforeend', `<h4 class="lb-nav">Libraries</h4>${LIBS.list.map(l => `<button data-lib="${esc(l.id)}" class="${LIBS.open === l.id ? 'on' : ''}"${LIBS.open === l.id ? ' aria-current="true"' : ''}><i>${ic('folder')}</i><span>${esc(l.name)}</span><small>${l.items.length}</small></button>`).join('')}
    <button data-lib-add><i>${ic('plus')}</i><span>Add a library</span></button>`);
  if (LIBS.open) nav.querySelectorAll('[data-cat]').forEach(b => b.classList.remove('on'));
  nav.querySelectorAll('[data-lib]').forEach(b => b.onclick = () => { Object.assign(LIBS, { open: b.dataset.lib, q: '', g: '', show: 40 }); renderCats(); $('libCats').querySelector('[data-lib].on').focus({ preventScroll: true }); });
  nav.querySelector('[data-lib-add]').onclick = libraryDialog;
  const mine = $('libComps'), lib = libById(LIBS.open); if (!mine) return;
  let box = $('libBrowse'); if (!box) { box = document.createElement('div'); box.id = 'libBrowse'; mine.after(box); }
  mine.hidden = !!lib; box.hidden = !lib;
  const key = lib ? lib.id + lib.at : '';
  if (box._key !== key) { box._key = key; if (lib) paintLib(box, lib, false); else box.replaceChildren(); }
}

/* ---- Studio's Add tab: yours, or one of your libraries ---- */
function paintStudioLibs() {
  const box = $('stLibs'), rail = $('stRail'); if (!box || !rail) return;
  if (!libById(LIBS.studio)) LIBS.studio = '';
  const lib = libById(LIBS.studio), key = JSON.stringify([LIBS.studio, lib && lib.at, LIBS.list.map(l => l.id)]);
  rail.hidden = !!lib;
  if (box._key === key) return;
  box._key = key;
  box.innerHTML = `<div class="lb-pick"><select id="stLib" aria-label="Components to show"><option value="">Your components</option>${LIBS.list.map(l => `<option value="${esc(l.id)}" ${l === lib ? 'selected' : ''}>${esc(l.name)} (${l.items.length})</option>`).join('')}</select><button class="ghost" id="stLibAdd" type="button">${ic('plus')} Library</button></div><div></div>`;
  $('stLib').onchange = e => { Object.assign(LIBS, { studio: e.target.value, q: '', g: '', show: 40 }); paintStudioLibs(); $('stLib').focus(); };
  $('stLibAdd').onclick = libraryDialog;
  if (lib) paintLib(box.lastElementChild, lib, true);
}

/* ---- adding one: its link, or pick from shadcn's list ---- */
function libraryDialog() {
  const d = document.createElement('dialog'), q = s => d.querySelector(s); d.className = 'signin lb-dlg'; d.setAttribute('aria-labelledby', 'lbTitle');
  d.innerHTML = `<form method="dialog"><h2 id="lbTitle">Add a library</h2><p class="si-sub">Paste a component library’s link. Reskin lists the components it can find, ready to drag onto your page.</p>
    <label class="ss-field">Link, or a name to search for<input id="lbIn" placeholder="kazeui.vercel.app" autocomplete="off" spellcheck="false"></label>
    <p class="si-err" id="lbErr" role="alert" hidden></p><div class="lb-dir" id="lbDir"></div>
    <div class="si-row"><button type="button" class="ghost" id="lbNo">Cancel</button><button type="submit" class="primary" id="lbGo">Add</button></div></form>`;
  let dir = [], busy = false;
  const add = async (link, find) => {
    if (busy) return; busy = true; q('#lbErr').hidden = true; q('#lbGo').disabled = true; q('#lbGo').textContent = 'Looking…';
    try { const lib = await addLibrary(link, find); if (lib) { d.close(); if (state.view === 'library') { LIB.filter = LIB.filter === 'all' ? 'all' : 'components'; renderLibrary(); const b = $('libBrowse'); if (b) b.scrollIntoView({ block: 'nearest' }); } else paintStudioLibs(); } }
    catch (e) { q('#lbErr').textContent = e.message; q('#lbErr').hidden = false; }
    finally { busy = false; q('#lbGo').disabled = false; q('#lbGo').textContent = 'Add'; }
  };
  const paint = () => {
    const v = q('#lbIn').value.trim().toLowerCase(), link = /[./]/.test(v);
    const hits = link ? [] : dir.filter(r => !v || (r.name + ' ' + (r.description || '')).toLowerCase().includes(v)).slice(0, 30);
    q('#lbDir').innerHTML = link || !dir.length ? '' : `<p class="found">${v ? `${hits.length === 30 ? '30+' : hits.length} found` : `Or pick one of ${dir.length} libraries`} in shadcn’s public list</p>${hits.map(r => `<button type="button" data-r="${esc(r.name)}"><b>${esc(titleCase(r.name.slice(1)))}</b><small>${esc((r.description || '').slice(0, 90))}</small></button>`).join('')}`;
    d.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      const r = dir.find(x => x.name === b.dataset.r);
      add(r.homepage || r.url, async (_, say) => {
        say(`Reading ${titleCase(r.name.slice(1))}…`);
        const lib = await registryLib(r.url, new URL(r.homepage || r.url), titleCase(r.name.slice(1)));
        if (!lib) throw new Error(`${titleCase(r.name.slice(1))} doesn’t share a list of its components. Try another one.`);
        return lib;
      });
    });
  };
  q('#lbIn').oninput = paint; q('#lbNo').onclick = () => d.close();
  q('form').onsubmit = e => {
    e.preventDefault(); const v = q('#lbIn').value.trim();
    if (/[./]/.test(v)) return add(v);
    q('#lbErr').textContent = v ? 'Pick one from the list, or paste a link.' : 'Paste a link, or search for a library.'; q('#lbErr').hidden = false;
  };
  d.addEventListener('close', () => d.remove(), { once: true });
  document.body.appendChild(d); d.showModal(); q('#lbIn').focus();
  registryDirectory().then(l => { dir = l.filter(r => /^https:\/\//.test(r.url) && r.url.includes('{name}')); if (d.isConnected) paint(); }, () => {});
}

libRead();
