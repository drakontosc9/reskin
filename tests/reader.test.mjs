// The hosted reader only reads public sites, for Reskin. Run: node --test
import test from 'node:test';
import assert from 'node:assert';
import worker, { publicAddress } from '../cloudflare-proxy/worker.js';

const env = { ALLOWED_ORIGINS: 'https://me.github.io' };
const ask = (url, origin = 'https://me.github.io', e = env) => worker.fetch(new Request('https://proxy.test/?url=' + encodeURIComponent(url), { headers: origin ? { Origin: origin } : {} }), e);
const withFetch = async (fake, run) => { const real = globalThis.fetch; globalThis.fetch = fake; try { return await run(); } finally { globalThis.fetch = real; } };

test('private, local and odd addresses are refused', () => {
  for (const u of ['http://example.org/', 'https://127.0.0.1/', 'https://2130706433/', 'https://0x7f.1/', 'https://[::1]/', 'https://localhost/', 'https://a.localhost/', 'https://router.local/', 'https://x.internal/', 'https://169.254.169.254/latest', 'https://me:pw@site.com/', 'https://site.com:8443/', 'https://127.0.0.1.nip.io/', 'https://intranet/'])
    assert.equal(publicAddress(new URL(u)), false, u);
  for (const u of ['https://kazeui.vercel.app/blocks', 'https://www.site.co.uk/', 'https://xn--caf-dma.com/']) assert.equal(publicAddress(new URL(u)), true, u);
});

test('only Reskin’s own pages are answered, and not too often', async () => {
  await withFetch(() => assert.fail('nothing should be fetched'), async () => {
    assert.equal((await ask('https://site.com/', 'https://evil.com')).status, 403);
    assert.equal((await ask('https://site.com/', '')).status, 403);
    assert.equal((await ask('https://site.com/', undefined, { ...env, LIMIT: { limit: async () => ({ success: false }) } })).status, 429);
  });
});

test('a redirect to a private address is refused', async () => {
  const seen = [];
  const r = await withFetch(async u => { seen.push(String(u)); return new Response(null, { status: 302, headers: { Location: 'https://169.254.169.254/' } }); }, () => ask('https://site.com/'));
  assert.equal(r.status, 403);
  assert.deepEqual(seen, ['https://site.com/']);
});

test('pages come back as plain text; other files don’t', async () => {
  const page = await withFetch(async (u, o) => { assert.ok(!('Cookie' in o.headers)); return new Response('<h1>Hi</h1>', { headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'a=b' } }); }, () => ask('https://site.com/'));
  assert.equal(page.status, 200);
  assert.match(page.headers.get('Content-Type'), /^text\/plain/);
  assert.equal(page.headers.get('Set-Cookie'), null);
  assert.match(page.headers.get('Content-Security-Policy'), /sandbox/);
  assert.equal((await withFetch(async () => new Response('x', { headers: { 'Content-Type': 'application/zip' } }), () => ask('https://site.com/a.zip'))).status, 415);
});
