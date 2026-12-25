import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../netlify/lib/workspace.mts';
const memory = () => {
  const m = new Map();
  let n = 0;
  return {
    m,
    async getWithMetadata(k) {
      return m.get(k) ?? null;
    },
    async setJSON(k, data, o) {
      const cur = m.get(k);
      if (o.onlyIfNew ? cur : cur?.etag !== o.onlyIfMatch) return { modified: false };
      const etag = `"${++n}"`;
      m.set(k, { data, etag });
      return { modified: true, etag };
    },
    async delete(k) {
      m.delete(k);
    },
  };
};
const data = { projects: [], campaigns: [], settings: { rate: 25 }, own: { projects: true } };
const call = async (s, user, method, body, type = 'application/json') => {
  const r = await handle(
    new Request('https://x/api/workspace', {
      method,
      headers: { 'content-type': type },
      body: body && (typeof body === 'string' ? body : JSON.stringify(body)),
    }),
    user,
    s,
  );
  return [r.status, await r.json()];
};

test('signed-out visitors are refused', async () => {
  for (const m of ['GET', 'DELETE']) assert.equal((await call(memory(), undefined, m))[0], 401);
});
test('people only see their own data', async () => {
  const s = memory();
  await call(s, 'a', 'PUT', { data });
  assert.equal((await call(s, 'a', 'GET'))[1].data.settings.rate, 25);
  assert.equal((await call(s, 'b', 'GET'))[1].data, null);
  await call(s, 'b', 'DELETE');
  assert.ok(s.m.has('user/a'));
});
test('an outdated device cannot overwrite newer data', async () => {
  const s = memory();
  const [, first] = await call(s, 'a', 'PUT', { data });
  assert.equal((await call(s, 'a', 'PUT', { data, etag: first.etag }))[0], 200);
  assert.equal((await call(s, 'a', 'PUT', { data, etag: first.etag }))[0], 409);
  assert.equal((await call(s, 'a', 'PUT', { data }))[0], 409);
});
test('bad input is refused', async () => {
  const s = memory();
  assert.equal((await call(s, 'a', 'PUT', '{'))[0], 400);
  assert.equal((await call(s, 'a', 'PUT', { data: {} }))[0], 400);
  assert.equal((await call(s, 'a', 'PUT', { data }, 'text/plain'))[0], 415);
  assert.equal((await call(s, 'a', 'PUT', 'x'.repeat(4_000_001)))[0], 413);
});
