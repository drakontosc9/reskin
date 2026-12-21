# Reskin

Paste your site — see it reimagined. See a component you like — drag it onto your site. Easy as pie.

- **Explore** — paste your site (and, optionally, a design you love), press **Generate**.
- **Studio** — one stage: your page, your components beside it, styles underneath.
  - **Drag a component onto your page.** While you drag, the page shows what will happen: *Replace "Shop now"*
    over a button (it keeps that button's words and link), *Add it here* over a card or picture, or a line with
    *New section here* between sections. Drop, and it's placed — with **Undo**.
  - **Get components in** by pasting a link (uiverse, 21st.dev, MUI, GitHub) or code, uploading a file, or
    dropping a file, a picture or a component's link from another tab straight onto your page.
  - Components keep working on the stage. Point at one for **Swap · Size · Remove**. Double-click any words to
    edit them; right-click to hide or show.
  - The **filmstrip** restyles your page — and Reskin itself wears the style you pick (◐ turns that off).
    **⚙** holds colour palette, hero type and images.
- **Library** — styles and components you keep, sorted into categories. **✂ Grab from a page** saves a part of
  any saved page as a component; **Import icons (.zip)** adds an icon set.
- **Browser extension** (`extension.html`): click its button, then a component on any site, and it's saved to your
  account's Library. It uses Reskin's own sign-in. One zip works in Chrome, Edge, Brave and Firefox; Firefox removes it
  when it closes, until Mozilla has signed it.

Everything runs in your browser; pages are rendered in sandboxed frames.

## Files

| File | What it is |
|---|---|
| `index.html` | the page and its styles |
| `demo.html`, `demo.js`, `demo-inner.html` | a made-up shop to try the extension's picker on (`part.js`); nothing is saved |
| `sample.html`, `sample.js`, `sample-agent.js` | demo only: Sample a site. Drop in a Site Saver file (a whole site, its own scripts included); it plays with its real motion, and `sample-agent.js` (put inside it) reads what moves and remixes that same site: palette, type, speed, words |
| `extension.html`, `reskin-extension.zip` | the extension's download page, and the download |
| `ideas.html` | Great ideas (linked in the footer): sites to get UI from, and how to bring it in |
| `privacy.html`, `terms.html`, `licences.html` | the legal pages (linked in the footer). Placeholders the owner must fill in are marked `<mark class="todo">` |
| `LICENSE` | Reskin's own code: all rights reserved (fonts and imported components keep their own licences) |
| `fonts/` | self-hosted Inter, Instrument Serif and JetBrains Mono (woff2), `fonts.css`, and each font's OFL licence |
| `info.css` | the styles `extension.html`, `ideas.html` and the legal pages share |
| `extension/` | the extension's source. After changing it, `part.js` or `config.js`, run `python extension/pack.py` |
| `part.js` | copies a part of a page, and the picker to click one (used by `grab.js` and the extension) |
| `storage.js` | where your work is kept (IndexedDB); reads it, then starts the rest |
| `agree.js` | the “I agree” step: asked once per browser before a site is read or restyled, or before signing in. When the terms change, change `TERMS_VERSION` and `data-terms-version` in `terms.html` |
| `engine.js` | content extraction, sandbox, animated remix engine, style generator, renderer |
| `app.js` | Explore, styles, the component library, page settings |
| `builder.js`, `builder.css` | component page; `composeDoc` builds the finished page |
| `studio.js`, `studio.css` | Studio stage: drag-and-drop with live preview, placing + Undo, hover toolbar, filmstrip; the in-page runtime |
| `shell.js` | the three tabs, Library, ⚙ sheet, the app wearing your style, grab-from-a-page, icon zips |
| `publish-demo.py` | publishes the last commit to the demo site (its own address, no accounts), never to the live one |
| `serve.py` | local server + link-import proxy |
| `land.js`, `land.css` | Reskin's landing page (the tool itself is at `#start`) |
| `cloud.js`, `config.js` | optional Supabase accounts and sync |
| `supabase/schema.sql` | database tables + security rules for Supabase, and `delete_my_account()` (also in `supabase/migrations/`: run it on an existing project, or the **Delete my account** button shows an error) |

## Accounts and cloud saving (Supabase, optional)

Without it (empty `config.js`), projects and components are saved in the visitor's browser. To add sign-in and saving across devices:

1. Create a free project at [supabase.com](https://supabase.com).
2. In the project: **SQL Editor → New query**, paste `supabase/schema.sql`, **Run**.
3. **Authentication → URL Configuration**: add your site address (e.g. `https://drakontosc9.github.io/reskin/`) to *Redirect URLs*.
4. **Project Settings → API**: copy the *Project URL* and the *anon / publishable* key into `config.js`.

People then sign in with an emailed link (no password). The database rules only let each person read and change their own rows.

## Run locally

```bash
python serve.py
```

then open http://localhost:8766. (Opening `index.html` directly also works.)

Tests: `node --test`

## Link import proxy

Browsers don't let one website read another, so links are read through a small proxy that reads public
https sites only, as plain text (never private addresses, and no cookies): `serve.py` locally, or the Cloudflare Worker in [`cloudflare-proxy/`](cloudflare-proxy/)
when hosted (e.g. on GitHub Pages). To deploy your own:

```bash
cd cloudflare-proxy
npx wrangler deploy
```

Add the page address(es) that may use it to `ALLOWED_ORIGINS` in `wrangler.toml`, and set the
Worker address in `DEFAULT_PROXY` in `app.js` (or in the Components tab's *Link proxy* field).

## Credits

Interface icons: [Rune Icons](https://www.runeicons.com) (outline style), © 2026 Rune Icons Team, licensed under the
[Apache License 2.0](https://github.com/Runeicons/runeicons/blob/main/LICENSE). Inlined in `icons.js`, with their line
colour switched to `currentColor` so they follow the text colour and night mode.
