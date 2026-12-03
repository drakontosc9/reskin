// The demo site: its files, plus one small counter for "I'd pay for this" (interest in Pro looks).
// It keeps only which look and when: no address, no account. GET /api/pro-interest reads the count.
const LOOK = /^[A-Za-z][\w ·-]{0,40}$/;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== '/api/pro-interest') return env.ASSETS.fetch(req);
    if (req.method === 'GET') {
      const looks = {}; let total = 0, cursor;
      do {
        const page = await env.CLICKS.list({ prefix: 'click:', cursor });
        for (const k of page.keys) { const look = k.name.split(':')[1]; looks[look] = (looks[look] || 0) + 1; total++; }
        cursor = page.list_complete ? null : page.cursor;
      } while (cursor);
      return json({ total, looks });
    }
    if (req.method !== 'POST') return json({ error: 'GET or POST only' }, 405);
    if (req.headers.get('origin') !== url.origin) return json({ error: 'Only this site can count' }, 403);
    // the visitor's address is only the rate limit's key here: it isn't kept
    const { success } = await env.LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || 'anon' });
    if (!success) return json({ error: 'Too many at once' }, 429);
    let look = ''; try { look = String((await req.json()).look || ''); } catch {}
    if (!LOOK.test(look)) return json({ error: 'Which look?' }, 400);
    // one key per click, so two clicks at the same moment can't overwrite each other
    await env.CLICKS.put(`click:${look}:${Date.now()}:${crypto.randomUUID().slice(0, 8)}`, '1');
    return json({ ok: true });
  },
};
