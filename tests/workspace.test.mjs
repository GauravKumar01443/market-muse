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
      if (o?.onlyIfNew ? cur : o && cur?.etag !== o.onlyIfMatch) return { modified: false };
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
  assert.equal((await call(s, 'a', 'GET'))[1].data.settings.rate, 25);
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

const film = (more) => ({
  project: 'Film',
  client: 'Volt',
  type: 'Film',
  month: '2026-01',
  revenue: 1000,
  units: 1,
  revisions: 0,
  hours: 5,
  freelancers: 100,
  software: 0,
  render: 0,
  other: 0,
  ...more,
});
const own = { projects: true, campaigns: false };
const withFilm = { ...data, own, projects: [film()] };

test('each person gets an agency, and it never comes from the request', async () => {
  const s = memory();
  const a = (await call(s, 'a', 'PUT', { data: withFilm }))[1].agency_id;
  const b = (await call(s, 'b', 'GET'))[1];
  assert.notEqual(a, b.agency_id);
  assert.equal(b.data, null);
  const [status] = await call(s, 'b', 'PUT', { data: withFilm, agency_id: a });
  assert.equal(status, 403);
  assert.equal((await call(s, 'b', 'GET'))[1].data, null);
  await call(s, 'b', 'DELETE', { agency_id: a });
  assert.equal((await call(s, 'a', 'GET'))[1].data.projects.length, 1);
});
test('two first requests at once make one agency', async () => {
  const s = memory();
  const [x, y] = await Promise.all([call(s, 'a', 'GET'), call(s, 'a', 'GET')]);
  assert.equal(x[1].agency_id, y[1].agency_id);
});
test('a viewer can read but not change or delete', async () => {
  const s = memory();
  const { agency_id } = (await call(s, 'a', 'PUT', { data: withFilm }))[1];
  s.m.set('member/v', { data: { agency_id, role: 'viewer' } });
  const seen = (await call(s, 'v', 'GET'))[1];
  assert.equal(seen.data.projects.length, 1);
  assert.equal((await call(s, 'v', 'PUT', { data: withFilm, etag: seen.etag }))[0], 403);
  assert.equal((await call(s, 'v', 'DELETE'))[0], 403);
});
test('data saved before agencies existed moves over once', async () => {
  const s = memory();
  s.m.set('user/a', { data: withFilm, etag: '"old"' });
  const got = (await call(s, 'a', 'GET'))[1];
  assert.equal(got.data.projects[0].project, 'Film');
  assert.ok(!s.m.has('user/a'));
  assert.equal((await call(s, 'a', 'PUT', { data: withFilm, etag: got.etag }))[0], 200);
});
test('invalid records are refused and nothing is saved', async () => {
  const s = memory();
  const bad = { ...withFilm, projects: [film(), film({ revenue: -5 })] };
  const [status, body] = await call(s, 'a', 'PUT', { data: bad });
  assert.equal(status, 422);
  assert.match(body.error, /1 record is not valid/);
  assert.equal((await call(s, 'a', 'GET'))[1].data, null);
});
test('the previous version is copied once a day, and deleting removes the copies', async () => {
  const s = memory();
  let etag = (await call(s, 'a', 'PUT', { data: withFilm }))[1].etag;
  const key = [...s.m.keys()].find((k) => k.endsWith('/data'));
  s.m.get(key).data.saved_at = '2020-01-01T00:00:00.000Z';
  const copies = () => [...s.m.keys()].filter((k) => k.includes('/copy/')).length;
  etag = (await call(s, 'a', 'PUT', { data: withFilm, etag }))[1].etag;
  assert.equal(copies(), 1);
  await call(s, 'a', 'PUT', { data: withFilm, etag });
  assert.equal(copies(), 1);
  await call(s, 'a', 'DELETE');
  assert.deepEqual([...s.m.keys()], ['member/a']);
});
