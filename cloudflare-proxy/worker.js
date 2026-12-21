/**
 * Reskin component proxy (Cloudflare Worker)
 *
 *   GET https://<worker>.workers.dev/?url=<https url>
 *
 * Reads a public page for Reskin (browsers can't read other sites themselves), so a link is all
 * anyone needs to paste. Same rules as serve.py:
 *   - GET only, https only, public sites only (no IP addresses, ports, sign-ins or private names),
 *     checked again at every redirect
 *   - answers only pages served from ALLOWED_ORIGINS, and each visitor only so often (wrangler.toml)
 *   - only pages, code and data, always sent as plain text, capped at 6 MB
 *   - no cookies or sign-ins are ever passed on
 */
const TEXT = /^(text\/|application\/(json|javascript|x-javascript|xml|xhtml\+xml|rss\+xml)|image\/svg\+xml)/i;
export function publicAddress(u) {
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  return u.protocol === 'https:' && !u.username && !u.password && !u.port && /^(?:[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(h)
    && !/(^|\.)(localhost|local|internal|intranet|lan|home|corp|private|test|invalid|example|onion|arpa)$/.test(h)
    && !/(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me)$/.test(h);   // names that stand for any IP address
}
const MAX_BYTES = 6 * 1024 * 1024;
// says who's asking, and where to read about it or ask it to stop: never dressed up as a person's browser
const UA = 'ReskinReader/1.0 (+https://drakontosc9.github.io/reskin/terms.html#reader)';

export default {
  async fetch(request, env) {
    const origins = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const allowOrigin = origins.includes('*') ? '*' : origins.includes(origin) ? origin : '';
    const cors = { 'Access-Control-Allow-Origin': allowOrigin || 'null', 'Vary': 'Origin', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" };
    const reply = (status, body, type = 'text/plain; charset=utf-8') => new Response(body, { status, headers: { ...cors, 'Content-Type': type } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    if (request.method !== 'GET') return reply(405, 'Only GET is supported.');
    if (!allowOrigin) return reply(403, `This proxy only answers Reskin pages (origin “${origin || 'none'}” is not allowed).`);

    const target = new URL(request.url).searchParams.get('url') || '';
    let t;
    try { t = new URL(target); } catch { return reply(400, 'Add ?url=<https address>.'); }
    if (!publicAddress(t)) return reply(403, 'This address can’t be read.');
    if (env.LIMIT) {
      const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
      if (!success) return reply(429, 'That’s a lot of pages at once. Try again in a minute.');
    }

    let res;
    try {
      for (let hop = 0; ; hop++) {
        res = await fetch(t.toString(), { headers: { 'User-Agent': UA, 'Accept': '*/*' }, redirect: 'manual', cf: { cacheTtl: 300, cacheEverything: true } });
        const to = [301, 302, 303, 307, 308].includes(res.status) && res.headers.get('Location');
        if (!to) break;
        t = new URL(to, t);
        if (hop > 4 || !publicAddress(t)) return reply(403, 'It sends visitors to an address that can’t be read.');
      }
    } catch (e) {
      return reply(502, `Could not reach the site: ${e.message}`);
    }
    if (!res.ok) return reply(res.status >= 400 ? res.status : 502, `The site answered ${res.status}.`);
    if (!TEXT.test(res.headers.get('Content-Type') || '')) return reply(415, 'Only pages, code and data can be read.');
    const len = Number(res.headers.get('Content-Length') || 0);
    if (len > MAX_BYTES) return reply(413, 'Page too large.');
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return reply(413, 'Page too large.');
    return reply(200, body);   // always as text: it's read, never shown as a page
  },
};
