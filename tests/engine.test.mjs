import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import * as S from '../src/sample.js';
const set = { rate: 25, target: 0.35, gross: 0.6 };
const p = {
  project: 'A',
  client: 'X',
  month: '2026-01',
  type: 'Film',
  units: 2,
  revenue: 1000,
  freelancers: 200,
  tools: 50,
  platform_fee: 200,
  hours: 10,
  revisions: 2,
};

test('project economics match hand arithmetic', () => {
  const e = E.economics([p], 25); // 1000 - 200 - 50 - 200 - 250 = 300
  assert.equal(e.profit, 300);
  assert.equal(e.margin, 0.3);
  assert.equal(e.earnedPerHour, 55); // (1000-450)/10
  assert.equal(e.costPerUnit, 250); // 500 before fees / 2
});
test('target price delivers the target margin after a percentage fee', () => {
  const price = E.priceFor(500, 0.2, 0.35);
  assert.ok(Math.abs((price - 500 - price * 0.2) / price - 0.35) < 1e-9);
  assert.equal(E.priceFor(500, 0.7, 0.35), null);
});
test('quote adjusts for revisions', () => {
  const q = E.quote([p], {
    type: 'Film',
    units: 1,
    revisions: 4,
    hoursPerRevision: 3,
    rate: 25,
    feeRate: 0,
    target: 0.5,
  });
  assert.equal(q.cost, 400);
  assert.equal(q.price, 800); // 250 + 2*3*25
});
test('campaign ROI includes creative cost and product margin', () => {
  const c = E.campaign(
    [{ spend: 1000, creative_cost: 500, revenue: 5000, impressions: 10000, clicks: 100 }],
    0.6,
  );
  assert.equal(c.profit, 1500);
  assert.equal(c.roi, 1);
  assert.equal(c.roas, 5);
  assert.equal(c.ctr, 0.01);
});
test('number formats', () => {
  for (const [a, b] of [
    ['1200', 1200],
    ['1,200.50', 1200.5],
    ['1.200,50', 1200.5],
    ['€ 1 200', 1200],
    ['12,5', 12.5],
    ['1,200', 1200],
    ['', 0],
  ])
    assert.equal(E.toNumber(a), b, a);
  assert.ok(Number.isNaN(E.toNumber('abc')));
});
test('CSV: quotes, semicolons, and clear errors', () => {
  const h = E.PROJECT_COLS;
  const ok = E.parse(h.join(';') + '\n"Film; ""v2""";X;2026-01;Film;1;1.000,00;100;10;0;5;1\n');
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.rows[0].project, 'Film; "v2"');
  assert.equal(ok.rows[0].revenue, 1000);
  assert.match(E.parse('project,client\nA,B').errors[0], /Missing columns: month/);
  assert.match(
    E.parse(h.join(',') + '\nA,X,Jan,Film,1,x,1,1,0,5,1').errors.join(' '),
    /revenue is "x".*month is "Jan"/,
  );
});
test('groups add up to the total and survive empty data', () => {
  const all = E.economics(S.projects, 25);
  const g = E.group(S.projects, 'client', 25);
  assert.ok(Math.abs(g.reduce((t, x) => t + x.profit, 0) - all.profit) < 1e-6);
  assert.deepEqual(E.findings([], [], set), []);
  E.summary([], [], set);
});
test('summary leaves out project and campaign names', () => {
  const s = JSON.stringify(E.summary(S.projects, S.campaigns, set));
  for (const n of [...S.projects.map((x) => x.project), ...S.campaigns.map((x) => x.campaign)])
    assert.ok(!s.includes(n), n);
});
const total = S.campaigns.reduce((t, c) => t + c.spend, 0);
test('budget plan beats the current split and respects its limits', () => {
  for (const b of [0.5, 0.7, 0.85]) {
    const r = E.plan(S.campaigns, { gross: 0.6, total, b, cap: 0.4 });
    assert.ok(r.after >= r.before - 1e-6);
    assert.ok(r.planned <= total + 0.01);
    r.channels.forEach((c) =>
      assert.ok(c.next >= c.now * 0.6 - 0.01 && c.next <= c.now * 1.4 + 0.01),
    );
  }
});
test('budget plan matches a brute-force search on two channels', () => {
  const rows = [
    ['A', 1000, 6000],
    ['B', 1000, 3000],
  ].map(([channel, spend, revenue]) => ({
    channel,
    spend,
    revenue,
    creative_cost: 0,
    impressions: 1,
    clicks: 1,
  }));
  const r = E.plan(rows, { gross: 0.6, total: 2000, b: 0.5, cap: 0.9 });
  let best = -Infinity;
  for (let a = 100; a <= 1900; a++)
    for (let c = 100; a + c <= 2000; c += 5)
      best = Math.max(
        best,
        0.6 * (6000 * Math.sqrt(a / 1000) + 3000 * Math.sqrt(c / 1000)) - a - c,
      );
  assert.ok(r.after >= best - 0.01 && r.after - best < 1, `${r.after} vs ${best}`);
});
test('budget plan leaves money unspent when more spend would lose money', () => {
  const r = E.plan(
    [{ channel: 'A', spend: 1000, revenue: 1000, creative_cost: 0, impressions: 1, clicks: 1 }],
    { gross: 0.6, total: 1000, b: 0.5, cap: 0.5 },
  );
  assert.equal(Math.round(r.planned), 500);
  assert.equal(Math.round(r.unspent), 500);
});
test('CSV export survives a round trip and disarms formulas', () => {
  const row = { ...p, project: '=SUM(A1)', client: 'A, "B"' };
  const csv = E.toCsv('projects', [row]);
  assert.ok(csv.includes("'=SUM(A1)"));
  assert.deepEqual(E.parse(csv).rows, [row]);
});
test('clean drops damaged rows', () =>
  assert.equal(E.clean('projects', [p, null, { project: 'x' }]).length, 1));
test('new terms change price, fees and revision hours', () => {
  const r = { ...p, revisions: 5 }; // hours 10 - 3 extra rounds * 2h = 4
  const w = E.whatIf([r], { price: 0.1, maxRounds: 2, hoursPerRound: 2, direct: false, rate: 25 });
  assert.equal(Math.round(w.profit), 1100 - 200 - 50 - 220 - 100);
  assert.equal(
    E.whatIf([p], { price: 0, maxRounds: 9, hoursPerRound: 3, direct: true, rate: 25 }).profit,
    500,
  );
});
test('months shift across years', () => {
  assert.equal(E.shiftMonth('2026-02', -3), '2025-11');
  assert.equal(E.shiftMonth('2025-12', 1), '2026-01');
});
test('quick answers work with and without data', () => {
  for (const k of ['price', 'budget', 'margin']) {
    assert.ok(E.answer(k, S.projects, S.campaigns, set).text.length > 60);
    assert.ok(E.answer(k, [], [], set).text);
  }
  assert.ok(E.answer('price', S.projects, S.campaigns, set).client);
});
test('line fit matches known values', () => {
  const f = E.fit([
    { x: 1, y: 10 },
    { x: 2, y: 8 },
    { x: 3, y: 6 },
  ]);
  assert.equal(f.slope, -2);
  assert.equal(f.at0, 12);
  assert.ok(Math.abs(f.r + 1) < 1e-9);
  assert.equal(
    E.fit([
      { x: 1, y: 1 },
      { x: 1, y: 2 },
    ]),
    null,
  );
});
test('insights state figures that match the data', () => {
  const I = E.insight;
  const cs = E.group(S.projects, 'client', 25);
  const all = E.economics(S.projects, 25);
  const low = cs.filter((c) => c.margin < 0.35);
  const h = Math.round((low.reduce((t, c) => t + c.hours, 0) / all.hours) * 100);
  assert.ok(I.clients(S.projects, set).includes(`${h}% of your hours`));
  const y = E.campaignsBy(S.campaigns, 'channel', 0.6).find((c) => c.name === 'YouTube');
  const need = y.invested / 0.6 - y.revenue;
  assert.ok(
    I.campaigns(S.campaigns, 'channel', set).includes(
      '€' + Math.round(need).toLocaleString('en-GB') + ' more in sales',
    ),
  );
  assert.match(I.months(S.projects, set), /June was your best month/);
});
test('insights stay honest with little or no data', () => {
  for (const k of ['split', 'months', 'clients', 'share', 'types', 'revisions'])
    for (const d of [[], [p], [{ ...p, revenue: 0, hours: 0 }]])
      assert.ok(!/NaN|undefined|Infinity|null/.test(E.insight[k](d, set)), k);
  assert.match(E.insight.revisions([p, p], set), /too few/);
  assert.equal(E.insight.campaigns([], 'channel', set), '');
  const flat = Array.from({ length: 10 }, (_, i) => ({ ...p, revisions: i % 3 }));
  assert.match(E.insight.revisions(flat, set), /too few|no clear link/);
});
test('budget curve: the suggested split is never worse than the past split', () => {
  const v = S.campaigns.filter((c) => c.client === 'Volt Hydration');
  const k = E.budgetCurve(v, { gross: 0.6, b: 0.7, cap: 0.4 });
  k.pts.forEach((q) => assert.ok(q.best >= q.past - 0.01));
  assert.equal(E.budgetCurve([], { gross: 0.6, b: 0.7, cap: 0.4 }), null);
});
