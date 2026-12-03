import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../demo-worker/worker.mjs';

function env(allow = true) {
  const kv = new Map();
  return {
    kv,
    ASSETS: { fetch: () => new Response('file') },
    LIMIT: { limit: async () => ({ success: allow }) },
    CLICKS: {
      put: async (k, v) => { kv.set(k, v); },
      list: async ({ prefix }) => ({ keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }),
    },
  };
}
const at = 'https://reskin-demo.example.workers.dev';
const post = (body, origin = at) => new Request(at + '/api/pro-interest', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('counts a click per look and reads the total back', async () => {
  const e = env();
  assert.equal((await worker.fetch(post({ look: 'Nightfall' }), e)).status, 200);
  assert.equal((await worker.fetch(post({ look: 'Nightfall' }), e)).status, 200);
  const r = await (await worker.fetch(new Request(at + '/api/pro-interest'), e)).json();
  assert.deepEqual(r, { total: 2, looks: { Nightfall: 2 } });
});

test('refuses other sites, odd names and too many clicks', async () => {
  assert.equal((await worker.fetch(post({ look: 'Nightfall' }, 'https://elsewhere.test'), env())).status, 403);
  assert.equal((await worker.fetch(post({ look: 'x:y' }), env())).status, 400);
  assert.equal((await worker.fetch(post({ look: 'Nightfall' }), env(false))).status, 429);
});

test('everything else is the site’s files', async () => {
  assert.equal(await (await worker.fetch(new Request(at + '/index.html'), env())).text(), 'file');
});
