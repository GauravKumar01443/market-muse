import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAsk } from '../netlify/lib/ask.mts';
import { aiOn, limits, take, visitorId } from '../netlify/lib/limit.mts';

const memory = () => {
  let hit = null;
  let n = 0;
  const wait = () => new Promise((r) => setTimeout(r, Math.random() * 3));
  return {
    saved: () => hit,
    async getWithMetadata() {
      await wait();
      return hit && { data: structuredClone(hit.data), etag: hit.etag };
    },
    async setJSON(_, data, o) {
      await wait();
      if (o.onlyIfNew ? hit : hit?.etag !== o.onlyIfMatch) return { modified: false };
      hit = { data, etag: `"${++n}"` };
      return { modified: true, etag: hit.etag };
    },
    async delete() {},
  };
};
const day = new Date('2026-12-25T10:00:00Z');
const max = { total: 5, visitor: 3 };
const setup = (o = {}) => {
  const s = memory();
  const sent = [];
  const t = {
    ip: '1.1.1.1',
    ready: true,
    limits: max,
    store: () => s,
    now: day,
    async send(summary, question) {
      sent.push(question);
      return 'answer';
    },
    ...o,
  };
  return { s, t, sent };
};
const ask = (headers = {}, body = { question: 'Why?', summary: {} }) =>
  new Request('https://muse.test/api/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://muse.test', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('a visitor and the whole site each have a daily limit', async () => {
  const { t, sent } = setup();
  for (let i = 0; i < 3; i++) assert.equal((await handleAsk(ask(), t)).status, 200);
  const mine = await handleAsk(ask(), t);
  assert.equal(mine.status, 429);
  assert.match((await mine.json()).error, /You have used today/);
  for (const ip of ['2', '3']) assert.equal((await handleAsk(ask(), { ...t, ip })).status, 200);
  const all = await handleAsk(ask(), { ...t, ip: '4' });
  assert.equal(all.status, 429);
  assert.match((await all.json()).error, /for today are used up/);
  assert.equal(sent.length, 5);
});
test('questions sent at the same moment cannot pass the limit', async () => {
  const { t, sent } = setup();
  const res = await Promise.all(
    Array.from({ length: 30 }, (_, i) => handleAsk(ask(), { ...t, ip: `v${i}` })),
  );
  const ok = res.filter((r) => r.status === 200).length;
  assert.ok(ok <= 5 && ok > 0, `${ok} allowed`);
  assert.equal(sent.length, ok);
});
test('the count starts again on the next day', async () => {
  const s = memory();
  const one = { total: 1, visitor: 1 };
  assert.equal(await take(s, 'a', one, day), 'ok');
  assert.equal(await take(s, 'a', one, day), 'total');
  assert.equal(await take(s, 'a', one, new Date('2026-12-26T00:00:01Z')), 'ok');
  assert.deepEqual(Object.values(s.saved().data.by), [1]);
});
test('no question is sent when it cannot be counted', async () => {
  const { t, sent } = setup({
    store: () => {
      throw new Error('down');
    },
  });
  assert.equal((await handleAsk(ask(), t)).status, 503);
  assert.equal(sent.length, 0);
});
test('other sites and wrong formats are refused before counting', async () => {
  const { s, t, sent } = setup();
  assert.equal((await handleAsk(ask({ origin: 'https://evil.test' }), t)).status, 403);
  assert.equal((await handleAsk(ask({ origin: 'null' }), t)).status, 403);
  assert.equal((await handleAsk(ask({ 'content-type': 'text/plain' }), t)).status, 415);
  assert.equal((await handleAsk(ask({}, '{'), t)).status, 400);
  assert.equal((await handleAsk(ask({}, { question: '' }), t)).status, 400);
  assert.equal(
    (await handleAsk(ask({}, { question: 'x'.repeat(501), summary: {} }), t)).status,
    400,
  );
  assert.equal((await handleAsk(ask({}, 'x'.repeat(60_001)), t)).status, 413);
  assert.equal((await handleAsk(ask(), { ...t, ready: false })).status, 503);
  assert.equal(s.saved(), null);
  assert.equal(sent.length, 0);
});
test('a failed or empty AI reply gives no answer', async () => {
  const fail = setup({ send: () => Promise.reject(new Error('timeout')) });
  assert.equal((await handleAsk(ask(), fail.t)).status, 502);
  const empty = setup({ send: async () => '' });
  assert.equal((await handleAsk(ask(), empty.t)).status, 502);
});
test('limits come from the settings, and a bad value never means unlimited', () => {
  const from = (o) => limits((k) => o[k]);
  assert.deepEqual(from({}), { total: 10, visitor: 5 });
  assert.deepEqual(from({ ASK_DAILY_LIMIT: '40', ASK_DAILY_LIMIT_PER_VISITOR: '0' }), {
    total: 40,
    visitor: 0,
  });
  for (const v of ['', ' ', 'lots', '-5', '1.5', 'Infinity', 'NaN'])
    assert.equal(from({ ASK_DAILY_LIMIT: v }).total, 10, v);
});
test('addresses are not stored', async () => {
  const s = memory();
  await take(s, '203.0.113.7', max, day);
  assert.ok(!JSON.stringify(s.saved()).includes('203.0.113.7'));
  assert.notEqual(await visitorId('a', '2026-12-25'), await visitorId('a', '2026-12-26'));
});

test('the AI stays off until it is switched on', () => {
  const on = (o) => aiOn((k) => o[k]);
  assert.equal(on({ ANTHROPIC_API_KEY: 'k' }), false);
  assert.equal(on({ ANTHROPIC_API_KEY: 'k', ASK_AI: 'off' }), false);
  assert.equal(on({ ASK_AI: 'on' }), false);
  assert.equal(on({ ANTHROPIC_API_KEY: 'k', ASK_AI: 'on' }), true);
});
