/* Reskin — the Pricing tab, and the backend kit.
   - Free, Pro and the backend kit side by side. There's no payment system yet: "I'd pay for this" counts interest
     (the demo site's counter, demo-worker/worker.mjs), the same as for the expert looks.
   - The backend kit ($10, once): Reskin doesn't wire anyone's backend. It adds files to your download (AGENTS.md,
     SETUP.md and starter files) that walk you, or your AI agent, through forms, sign-in, a database, payments and
     putting the site live. Free to try while it's in preview: tick it, and Download gives a .zip with the kit.
   - The services it names are not sponsored: nobody pays to be in it, and Reskin gets nothing for naming them.
   Needs app.js (setView, toast, store), shell.js, studio.js and pages.js (downloadSite, zipFiles). */

/* ---- what the kit covers (the tab lists these; kitFiles writes them) */
const KIT_PRICE = '$10';
const KIT = [
  { id: 'live', always: true, name: 'Put it live', what: 'Your site online on your own domain, with HTTPS and sensible security headers.',
    uses: 'Netlify or Cloudflare Pages (both have free plans). GitHub Pages works too if you don’t need forms or payments.' },
  { id: 'forms', name: 'Forms that send', what: 'Your contact and sign-up forms deliver to your inbox, with spam filtering. No server to run.',
    uses: 'Netlify Forms, or Formspree if you host elsewhere.' },
  { id: 'auth', name: 'Sign-in', what: 'Visitors can make an account and sign in with an email link or Google. Pages can show different things to signed-in people.',
    uses: 'Supabase Auth.' },
  { id: 'data', name: 'Database', what: 'Keep things people send or save, like orders, bookings or posts, in a real database where each person only sees their own.',
    uses: 'Supabase (Postgres with row-level security).' },
  { id: 'pay', name: 'Payments', what: 'Buy and Book buttons that take card payments. Start with a payment link (no code), move to checkout when you need it.',
    uses: 'Stripe Payment Links, or Stripe Checkout through one small serverless function.' },
];
const KIT_DEFAULT = ['live', 'forms'];
const NOT_SPONSORED = 'Not sponsored: nobody paid to be named here, and Reskin gets nothing if you use them. They’re named because they have free plans and are easy to set up. Use any other service you like.';

/* ---- what's on the page that the kit can wire (plain text in, so it runs anywhere) */
function scanPage(html) {
  const s = String(html || ''), text = t => t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const forms = [...s.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)].map(m => {
    const attr = (a, from = m[1]) => ((new RegExp(`\\b${a}\\s*=\\s*["']([^"']*)["']`, 'i')).exec(from) || [])[1] || '';
    const fields = [...m[2].matchAll(/<(input|textarea|select)\b([^>]*)>/gi)]
      .filter(f => !/type\s*=\s*["']?(submit|button|hidden|reset|image)/i.test(f[2]))
      .map(f => attr('name', f[2]) || attr('id', f[2]) || attr('type', f[2]) || f[1].toLowerCase());
    const email = fields.some(f => /mail/i.test(f)), many = fields.length > 2;
    return { name: attr('name') || attr('id'), action: attr('action'), fields, kind: email && !many ? 'signup' : 'contact' };
  });
  const clickables = [...s.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi)].map(m => ({ label: text(m[3]).slice(0, 60), href: ((/\bhref\s*=\s*["']([^"']*)["']/i.exec(m[2]) || [])[1] || '') }));
  const like = re => [...new Set(clickables.filter(c => c.label && re.test(c.label)).map(c => c.label))].slice(0, 8);
  return {
    forms,
    buy: like(/\b(buy|shop( now)?|order|checkout|purchase|add to (cart|bag|basket)|book( now)?|reserve|subscribe|donate|get (it|started)|pay)\b/i),
    signin: like(/\b(sign ?in|log ?in|sign ?up|register|my account|account|join)\b/i),
    mail: [...new Set(clickables.filter(c => /^mailto:/i.test(c.href)).map(c => c.href.slice(7).split('?')[0]))].slice(0, 4),
  };
}

// the kit's files for these features and pages ([{ file, html }]) → [[name, text], ...] for zipFiles
function kitFiles(features, pages, site = 'your site') {
  const on = new Set(['live', ...(features || [])].filter(id => KIT.some(k => k.id === id)));
  const has = id => on.has(id), picked = KIT.filter(k => has(k.id));
  const found = (pages || []).map(p => ({ file: p.file, ...scanPage(p.html) }));
  const allForms = found.flatMap(p => p.forms.map(f => ({ ...f, file: p.file })));
  const buys = [...new Set(found.flatMap(p => p.buy))], signins = [...new Set(found.flatMap(p => p.signin))];
  const list = a => a.length ? a.map(x => `"${x}"`).join(', ') : 'none found';
  const files = (pages || []).map(p => p.file).join(', ') || 'index.html';

  const pageNotes = [
    `- Pages: ${files}`,
    `- Forms: ${allForms.length ? allForms.map(f => `${f.file}${f.name ? ` "${f.name}"` : ''} (${f.kind}: ${f.fields.join(', ') || 'no named fields'}${f.action ? `, posts to ${f.action}` : ''})`).join('; ') : 'none found'}`,
    `- Buy or book buttons: ${list(buys)}`,
    `- Sign-in links: ${list(signins)}`,
  ].join('\n');

  const tasks = [];
  if (has('forms')) tasks.push(`### Forms that send
1. Netlify: on every form above, add \`name="<a short name>"\`, \`method="POST"\` and \`data-netlify="true"\`, plus \`<input type="hidden" name="form-name" value="<the same name>">\` inside it. Add a hidden honeypot field (\`netlify-honeypot="bot-field"\`) against spam.
2. Every input must have a \`name\`. Give unnamed ones a clear name (email, message, phone).
3. Not on Netlify: make a free form at formspree.io and set each form's \`action\` to its endpoint, with \`method="POST"\`.
4. After deploying, send a test from each form and confirm it arrives (Netlify: Site > Forms; set email notifications there).
5. Add a short line near each form saying what happens to what people send (see "Before it goes live").`);
  if (has('auth') || has('data')) tasks.push(`### Supabase project (sign-in${has('data') ? ' and database' : ''})
1. Create a project at supabase.com. Copy its Project URL and anon (publishable) key into \`.env\` from \`.env.example\`. The anon key is safe in the page; the service-role key never goes in the page or the repo.
2. Run \`supabase/schema.sql\` in the SQL editor. It turns on row-level security, so each person only reaches their own rows.
3. In Authentication > URL Configuration, set the Site URL to the live address and add it to the redirect URLs.
4. Load the client in the page: \`<script type="module">import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'; window.sb = createClient(URL, ANON_KEY);</script>\` with the values from step 1 written in (a static site can't read \`.env\` at runtime).`);
  if (has('auth')) tasks.push(`### Sign-in
1. Point the sign-in links above (${list(signins)}) at a small sign-in form: one email field and a button that calls \`sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin } })\`, then says "Check your email".
2. Google, optional: turn it on in Supabase (Authentication > Providers) with a Google OAuth client, then call \`sb.auth.signInWithOAuth({ provider: 'google' })\`.
3. Show the signed-in state: \`sb.auth.onAuthStateChange((e, session) => ...)\` swaps "Sign in" for the person's email and a "Sign out" button (\`sb.auth.signOut()\`).
4. Don't hide anything private with CSS alone: private data is protected by row-level security, not by the page.`);
  if (has('data')) tasks.push(`### Database
1. \`supabase/schema.sql\` makes an \`items\` table (owner, kind, data as JSON). Rename it or add columns to fit the site, keeping the policies.
2. Save with \`sb.from('items').insert({ kind: 'booking', data: {...} })\`, read with \`sb.from('items').select('*')\`: row-level security returns only the signed-in person's rows.
3. Forms that strangers fill in (no account) should stay on Forms that send, or insert through the \`public_messages\` table, which accepts inserts but lets nobody read them from the page.`);
  if (has('pay')) tasks.push(`### Payments
1. Simplest: in the Stripe dashboard make a Payment Link for each product and set the buy buttons above (${list(buys)}) to link to it. Done, no code.
2. Need prices from the page or a cart? Use \`netlify/functions/checkout.mjs\`: set \`STRIPE_SECRET_KEY\` in the host's environment variables (never in the page or the repo), and have the button \`fetch('/.netlify/functions/checkout', { method: 'POST', body: JSON.stringify({ price: 'price_...' }) })\`, then go to the \`url\` it returns.
3. On Cloudflare Pages, move the function to \`functions/api/checkout.js\` as \`export async function onRequestPost({ request, env })\` with the same body.
4. Test with Stripe's test mode and card 4242 4242 4242 4242 before switching to live keys.
5. Add a refund and cancellation line and a link to your terms near the buy buttons.`);
  tasks.push(`### Put it live
1. Make a Git repository with these files and push it to GitHub (private is fine).
2. Netlify: Add new site > Import from Git, publish directory \`.\` (\`netlify.toml\` already says so). Cloudflare Pages: Create > Pages > Connect to Git, build command empty, output directory \`/\`.
3. Add environment variables in the host's settings, not in files.
4. Add your domain in the host's Domains settings and follow its DNS steps. HTTPS turns on by itself.
5. \`_headers\` adds security headers on Netlify and Cloudflare Pages. Check them with securityheaders.com after deploying.`);

  const agents = `# AGENTS.md — wiring ${site}

You are helping the owner of this site put it online and connect its backend. Reskin made the pages; it did not wire anything. Work through the tasks below in order, ask the owner before anything that costs money or can't be undone, and keep every secret out of the repository.

Chosen in the kit: ${picked.map(k => k.name).join(', ')}.

## What's on the page
${pageNotes}

## Rules
- Keep the pages' look and words as they are. Change markup only to wire things (form attributes, link targets, a script tag).
- Secrets (Stripe secret key, Supabase service-role key) live only in the host's environment variables. \`.env\` is for local use and is in \`.gitignore\`.
- Prefer each service's no-code option first. Add a function only when the no-code option can't do the job.
- After each task, deploy a preview and test it in the browser before moving on. Tell the owner what you changed, in plain words.

## Tasks
${tasks.join('\n\n')}

## Before it goes live
- If the site collects anything about people (forms, sign-in, payments, analytics), it needs a privacy policy that says what is collected, why, which services process it and how to ask for it to be deleted. Link it from the footer of every page and next to each form.
- Selling something: add terms of sale, with refunds and cancellations, and the seller's contact details.
- Cookies: sign-in and payments use strictly necessary cookies, which need no banner. Analytics or ads that set cookies need consent first (GDPR / ePrivacy in the EU and UK).
- Check every link, form and button on a phone and on a laptop.

## About the services named here
${NOT_SPONSORED}
`;

  const setup = `# Setting up ${site}

This download has your site and a backend kit: notes and starter files for ${picked.map(k => k.name.toLowerCase()).join(', ')}.

Reskin doesn't connect your backend for you. You can follow AGENTS.md yourself, or open this folder with an AI coding agent (Claude Code, Cursor, Copilot and others read AGENTS.md on their own) and ask it: "Follow AGENTS.md".

What's here:
- ${files}: your pages
- AGENTS.md: step-by-step tasks, written for you or your agent
- .env.example: the keys you'll need, without values. Copy it to .env and fill it in on your own computer only.
- netlify.toml and _headers: hosting settings
${has('auth') || has('data') ? '- supabase/schema.sql: your database tables and who can read them\n' : ''}${has('pay') ? '- netlify/functions/checkout.mjs: a small Stripe checkout function, only needed if a payment link isn’t enough\n' : ''}
What you'll sign up for (all have free plans to start): ${picked.map(k => k.uses).join(' ')}

${NOT_SPONSORED}
`;

  const env = [
    '# Copy to .env and fill in. Never commit .env. On the host, set these as environment variables.',
    ...(has('auth') || has('data') ? ['SUPABASE_URL=', 'SUPABASE_ANON_KEY=', '# SUPABASE_SERVICE_ROLE_KEY= only for server functions; never in the page'] : []),
    ...(has('pay') ? ['STRIPE_SECRET_KEY=', 'SITE_URL=https://your-domain.example'] : []),
    ...(has('forms') ? ['# FORMSPREE_ENDPOINT= only if you use Formspree instead of Netlify Forms'] : []),
  ].join('\n') + '\n';

  const out = [
    ['AGENTS.md', agents],
    ['SETUP.md', setup],
    ['.env.example', env],
    ['.gitignore', '.env\n.env.*\n!.env.example\nnode_modules/\n.netlify/\n'],
    ['netlify.toml', '[build]\n  publish = "."\n' + (has('pay') ? '  functions = "netlify/functions"\n' : '')],
    ['_headers', '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n'],
  ];
  if (has('auth') || has('data')) out.push(['supabase/schema.sql', `-- ${site}: tables for Supabase. Run in the SQL editor. Row-level security is on for every table.
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null default 'item',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.items enable row level security;
create policy "own rows: read" on public.items for select using (auth.uid() = owner);
create policy "own rows: add" on public.items for insert with check (auth.uid() = owner);
create policy "own rows: change" on public.items for update using (auth.uid() = owner) with check (auth.uid() = owner);
create policy "own rows: remove" on public.items for delete using (auth.uid() = owner);

-- messages from visitors without an account: anyone can send, nobody can read them from the page (read them in the dashboard)
create table if not exists public.public_messages (
  id bigint generated always as identity primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.public_messages enable row level security;
create policy "anyone can send" on public.public_messages for insert to anon, authenticated with check (octet_length(data::text) < 10000);
`]);
  if (has('pay')) out.push(['netlify/functions/checkout.mjs', `// Stripe Checkout for one price. Needs STRIPE_SECRET_KEY (and SITE_URL) in the host's environment variables.
// The page sends { price: 'price_...' }; only prices listed in ALLOWED can be bought, so nobody can make up their own.
const ALLOWED = [/* 'price_...', */];

export default async (req) => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  let price = '';
  try { price = String((await req.json()).price || ''); } catch {}
  if (!ALLOWED.includes(price)) return Response.json({ error: 'Unknown price' }, { status: 400 });
  const site = process.env.SITE_URL || new URL(req.url).origin;
  const body = new URLSearchParams({
    mode: 'payment',
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    success_url: site + '/?paid=1',
    cancel_url: site + '/',
  });
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY, 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  const s = await r.json();
  if (!r.ok) return Response.json({ error: s.error?.message || 'Stripe said no' }, { status: 502 });
  return Response.json({ url: s.url });
};
`]);
  return out;
}

/* ---- the tab */
if (typeof document !== 'undefined') {
  const kitChoice = () => { const c = store.get('reskin.backendKit', null) || {}; return { on: !!c.on, features: Array.isArray(c.features) ? c.features : KIT_DEFAULT.slice() }; };
  const setKit = c => store.set('reskin.backendKit', c);
  const askedFor = what => {
    const said = store.get('reskin.proInterest', []);
    if (!said.some(x => x.look === what)) {
      said.push({ look: what, at: new Date().toISOString() }); store.set('reskin.proInterest', said);
      fetch('api/pro-interest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ look: what }) }).catch(() => {});
    }
  };

  // the tab button, and a place for the page
  const tabBtn = document.createElement('button'); tabBtn.dataset.view = 'pricing'; tabBtn.textContent = 'Pricing';
  $('tabs').appendChild(tabBtn);
  const view = document.createElement('section'); view.className = 'pricing'; view.id = 'pricingView'; view.hidden = true; view.setAttribute('aria-labelledby', 'prH');
  $('results').after(view);

  function renderPricing() {
    const c = kitChoice(), tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const li = a => a.map(x => `<li>${tick}<span>${x}</span></li>`).join('');
    view.innerHTML = `<div class="pr-head"><h1 id="prH">Pricing</h1><p>Restyling your site is free. Pay only for the extras you want, once they’re ready. While they’re in preview you can try them all free.</p></div>
    <div class="pr-plans">
      <article class="pr-plan"><h2>Free</h2><p class="pr-price"><b>$0</b></p><p class="pr-sub">Everything you need to give your site a new look.</p>
        <ul>${li(['Every style, and matching a site you like', 'Studio: drag in components, change the words', 'Buttons and elements from Pro templates', 'Animation levels 1 and 2', 'Download your pages'])}</ul>
        <a class="pr-btn ghost" href="#start" data-go="all">Start restyling</a></article>
      <article class="pr-plan"><h2>${PRO_TAG}Pro</h2><p class="pr-price"><b>Coming soon</b></p><p class="pr-sub">Full-site motion and the expert looks.</p>
        <ul>${li(['Expert looks: Field manual, Dossier, Aperture, Index, Press', 'Animation levels 3 and 4: carousels, bento grids, three.js and shaders across the whole site', 'Free to try while in preview'])}</ul>
        <button class="pr-btn ghost" type="button" data-want="Pro">I’d pay for this</button></article>
      <article class="pr-plan pr-kit"><h2>Backend kit</h2><p class="pr-price"><b>${KIT_PRICE}</b> <span>once</span></p>
        <p class="pr-sub">Make your site work, not just look right: forms, sign-in, a database and payments. We don’t wire it for you. Your download gets an <code>AGENTS.md</code> and starter files that walk you, or your AI agent, through setting it up and putting it live.</p>
        <fieldset class="pr-opts"><legend>What’s in it</legend>${KIT.map(k => `<label class="pr-opt"><input type="checkbox" value="${k.id}" ${k.always || c.features.includes(k.id) ? 'checked' : ''} ${k.always ? 'disabled' : ''}><span><b>${esc(k.name)}${k.always ? ' <small>always included</small>' : ''}</b><span>${esc(k.what)}</span><small>Uses: ${esc(k.uses)}</small></span></label>`).join('')}</fieldset>
        <p class="pr-note">${esc(NOT_SPONSORED)}</p>
        <label class="pr-on"><input type="checkbox" id="prKitOn" ${c.on ? 'checked' : ''}> <span>Add the kit to my downloads <small>free while in preview</small></span></label>
        <div class="pr-acts"><button class="pr-btn" type="button" data-want="Backend kit">I’d pay ${KIT_PRICE} for this</button><button class="pr-btn ghost" type="button" id="prPeek">See the AGENTS.md</button></div>
        <pre class="pr-peek" id="prPeekBox" hidden tabindex="0" aria-label="AGENTS.md for your site"></pre></article>
    </div>
    <p class="pr-fine">No payments are taken yet. “I’d pay for this” only tells us what to build next: it keeps which option and when, nothing about you.</p>`;
    const features = () => [...view.querySelectorAll('.pr-opts input:checked')].map(i => i.value).filter(v => v !== 'live');
    view.querySelectorAll('.pr-opts input').forEach(i => i.onchange = () => { setKit({ ...kitChoice(), features: features() }); peek(false); });
    $('prKitOn').onchange = e => { setKit({ ...kitChoice(), on: e.target.checked, features: features() });
      toast(e.target.checked ? 'Your next download comes with the backend kit, in a .zip with AGENTS.md' : 'Downloads are just your pages again', 3500); };
    view.querySelectorAll('[data-want]').forEach(b => b.onclick = () => { askedFor(b.dataset.want); toast('Thanks. That tells us to build it.', 3000); });
    view.querySelector('[data-go]').onclick = e => { e.preventDefault(); setView('all'); };
    function peek(toggle = true) {
      const box = $('prPeekBox'); if (toggle) box.hidden = !box.hidden; if (box.hidden) return;
      let pages = []; try { if (typeof B !== 'undefined' && B.project) pages = sitePages(B.project); } catch {}
      const name = (typeof B !== 'undefined' && B.project && B.project.name) || 'your site';
      box.textContent = kitFiles(features(), pages, name)[0][1];
      $('prPeek').textContent = 'Hide the AGENTS.md';
    }
    $('prPeek').onclick = () => { peek(); if ($('prPeekBox').hidden) $('prPeek').textContent = 'See the AGENTS.md'; };
  }

  // the tab: it needs no site, so it doesn't go through the tool's own views
  const base = setView;
  setView = async function (v) {
    view.hidden = v !== 'pricing';
    if (v !== 'pricing') return base.apply(this, arguments);
    if (!atTool()) { history.pushState(null, '', '#start'); showStart(); }
    state.view = 'pricing';
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === 'pricing'));
    document.querySelector('.intro').hidden = true; $('results').hidden = true;
    document.body.classList.remove('in-studio');
    try { wsPanel(false); if (typeof parkStudio === 'function') parkStudio(); wearStyle(null); } catch {}
    renderPricing(); scrollTo({ top: 0, behavior: 'smooth' });
  };
  // the logo (landing page) leaves Pricing too
  addEventListener('popstate', () => { if (!atTool() && state.view === 'pricing') { view.hidden = true; state.view = 'all'; document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === 'all')); } });
  $('home').addEventListener('click', () => { if (state.view === 'pricing') { view.hidden = true; document.querySelector('.intro').hidden = false; } }, true);

  // Download: with the kit on, your pages and the kit in one .zip
  const dl = downloadSite;
  downloadSite = function (p = B.project, note = '') {
    const c = kitChoice(); if (!c.on) return dl.apply(this, arguments);
    const pages = sitePages(p);
    downloadBlob(zipFiles([...pages.map(f => [f.file, f.html]), ...kitFiles(c.features, pages, p.name || 'your site')]), `${slug(p.name || 'site')}.zip`);
    return `${pages.length > 1 ? pages.length + ' pages' : 'your page'} and the backend kit in one .zip — start with SETUP.md`;
  };
}
