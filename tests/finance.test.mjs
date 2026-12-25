import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import * as S from '../src/sample.js';

const set = { rate: 25, target: 0.35, gross: 0.6 };
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ''} ${a} vs ${b}`);
const job = (o) => ({
  project: 'A',
  client: 'X',
  month: '2026-01',
  type: 'Film',
  units: 1,
  revenue: 1000,
  freelancers: 0,
  tools: 0,
  platform_fee: 0,
  hours: 0,
  revisions: 0,
  ...o,
});
const ad = (o) => ({
  campaign: 'c',
  client: 'X',
  channel: 'A',
  month: '2026-01',
  spend: 1000,
  creative_cost: 0,
  revenue: 3000,
  impressions: 10,
  clicks: 1,
  ...o,
});
const opt = { gross: 0.6, b: 0.7, cap: 0.4 };
const spent = (rows) => rows.reduce((t, r) => t + r.spend, 0);

/* ---------- 1. Budget ---------- */
const dead = [
  ad({}),
  ad({ channel: 'B', revenue: 2500 }),
  ad({ channel: 'Dead', spend: 2000, revenue: 0 }),
];

test('a channel with spend and no sales counts in the current result', () => {
  const r = E.plan(dead, { ...opt, total: spent(dead) });
  assert.equal(r.now, 4000);
  assert.equal(r.channels.length, 3);
  near(r.before, 5500 * 0.6 - 4000); // a loss of 700, not a profit
});
test('a channel without sales is cut first, within the change limit', () => {
  const c = E.plan(dead, { ...opt, total: 4000 }).channels.find((x) => x.name === 'Dead');
  near(c.next, 2000 * 0.6);
  assert.equal(c.sales, 0);
  assert.equal(c.nextEuro, 0);
});
test('the planner starts from the same profit as the campaign page', () => {
  const sets = [
    dead,
    S.campaigns,
    [
      ad({ creative_cost: 300 }),
      ad({ channel: 'Creative only', spend: 0, creative_cost: 450, revenue: 0 }),
    ],
    [ad({}), ad({ channel: 'Unpaid reach', spend: 0, creative_cost: 100, revenue: 900 })],
  ];
  for (const rows of sets) {
    const total = spent(rows);
    near(E.plan(rows, { ...opt, total }).before, E.campaign(rows, 0.6).profit);
    const k = E.budgetCurve(rows, opt);
    near(k.pts.find((p) => Math.abs(p.total - total) < 1e-6).past, E.campaign(rows, 0.6).profit);
  }
});
test('the plan with a dead channel matches a brute-force search', () => {
  const o = { gross: 0.6, total: 2400, b: 0.5, cap: 0.5 };
  const rows = [ad({ revenue: 6000 }), ad({ channel: 'Dead', spend: 1400, revenue: 0 })];
  let best = -Infinity;
  for (let a = 500; a <= 1500; a++)
    for (let d = 700; d <= 2100 && a + d <= 2400; d += 10)
      best = Math.max(best, 0.6 * 6000 * Math.sqrt(a / 1000) - a - d);
  const r = E.plan(rows, o);
  assert.ok(r.after >= best - 0.01 && r.after - best < 1, `${r.after} vs ${best}`);
});
test('the budget answer names a channel without sales', () => {
  const t = E.answer('budget', [], dead, set).text;
  assert.match(t, /Cut Dead from €2,000 to €1,200/);
  assert.match(t, /Dead had no recorded sales/);
});
test('a brand with no sales at all has no plan', () => {
  assert.equal(E.plan([ad({ revenue: 0 })], { ...opt, total: 1000 }), null);
  assert.equal(E.budgetCurve([ad({ revenue: 0 })], opt), null);
});

/* ---------- 2. Quote ---------- */
const ask = (rows, o) =>
  E.quote(rows, {
    type: 'Film',
    units: 1,
    revisions: 0,
    hoursPerRevision: 3,
    rate: 25,
    feeRate: 0,
    target: 0.35,
    ...o,
  });

test('a quote never falls below what similar jobs cost to buy in', () => {
  for (const revisions of [0, 1, 3, 6, 12])
    for (const hoursPerRevision of [0, 1, 3, 10, 40])
      for (const feeRate of [0, 0.2])
        for (const target of [0, 0.35]) {
          const q = ask([job({ freelancers: 100, tools: 20, hours: 10, revisions: 6 })], {
            revisions,
            hoursPerRevision,
            feeRate,
            target,
          });
          assert.ok(q.cost > 120, `cost ${q.cost}`);
          assert.ok(E.leftFrom(q.price, feeRate, q.cost) >= -1e-9);
        }
});
test('a revision saving larger than the recorded time is not believed', () => {
  const q = ask([job({ freelancers: 100, hours: 10, revisions: 6 })]);
  assert.equal(q.kept, true);
  assert.equal(q.cost, 350);
  const normal = ask([job({ freelancers: 100, hours: 10, revisions: 3 })], { revisions: 1 });
  assert.equal(normal.kept, false);
  assert.equal(normal.cost, 200); // 350 - 2 rounds x 3 h x 25
});
test('a quote is refused when the cost cannot be known', () => {
  assert.equal(ask([job({ freelancers: 100 })], { units: 0 }).problem, 'units');
  assert.equal(ask([job({ units: 0, freelancers: 900 })]).problem, 'history');
  assert.equal(ask([job({})]).problem, 'costs');
});
test('what is left of a price after fee and cost', () => {
  assert.equal(E.leftFrom(1000, 0.2, 500), 300);
  assert.equal(E.leftFrom(500, 0.2, 500), -100);
  near(E.leftFrom(E.priceFor(500, 0.2, 0), 0.2, 500), 0);
});

/* ---------- 3. Import and currencies ---------- */
const head = E.PROJECT_COLS.join(',');
const read = (extra, line) => E.parse(`${head}${extra}\n${line}`);

test('euros need no rate, with or without the symbol', () => {
  for (const v of ['1000', '€1000', '1000 EUR']) {
    const r = read('', `A,X,2026-01,Film,1,${v},100,10,0,5,1`);
    assert.deepEqual(r.errors, []);
    assert.equal(r.rows[0].revenue, 1000);
    assert.equal(r.rows[0].source_currency, undefined);
  }
});
test('dollars and pounds are refused without a rate', () => {
  for (const [v, c] of [
    ['$1000', 'USD'],
    ['US$1000', 'USD'],
    ['1000 USD', 'USD'],
    ['£1000', 'GBP'],
    ['1000 gbp', 'GBP'],
  ])
    assert.match(
      read('', `A,X,2026-01,Film,1,${v},100,10,0,5,1`).errors.join(),
      new RegExp(`amounts are in ${c}. Add an exchange_rate`),
      v,
    );
  assert.match(
    read(',currency', 'A,X,2026-01,Film,1,1000,100,10,0,5,1,USD').errors.join(),
    /in USD/,
  );
});
test('a rate converts every amount in the row, but not hours or units', () => {
  const r = read(
    ',paid,currency,exchange_rate',
    'A,X,2026-01,Film,2,$1000,100,10,50,5,1,400,USD,0.925',
  );
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows[0], {
    ...job({
      units: 2,
      revenue: 925,
      freelancers: 92.5,
      tools: 9.25,
      platform_fee: 46.25,
      hours: 5,
      revisions: 1,
    }),
    paid: 370,
    source_currency: 'USD',
    source_rate: 0.925,
  });
  assert.match(r.notes[0], /1 row converted to euros from USD at 0.925/);
});
test('campaign amounts convert too', () => {
  const r = E.parse(
    `${E.CAMPAIGN_COLS.join(',')},currency,exchange_rate\nc,X,A,2026-01,£100,£50,£400,1000,10,GBP,1.2`,
  );
  assert.deepEqual([r.rows[0].spend, r.rows[0].creative_cost, r.rows[0].revenue], [120, 60, 480]);
  assert.equal(r.rows[0].impressions, 1000);
});
test('unclear currencies are refused, never guessed', () => {
  const bad = (extra, line, re) => assert.match(read(extra, line).errors.join(), re);
  bad('', 'A,X,2026-01,Film,1,$1000,£100,10,0,5,1', /mix USD and GBP/);
  bad(',currency', 'A,X,2026-01,Film,1,$1000,100,10,0,5,1,EUR', /mix EUR and USD/);
  bad(',currency', 'A,X,2026-01,Film,1,1000,100,10,0,5,1,INR', /expected EUR, USD or GBP/);
  bad(',currency,exchange_rate', 'A,X,2026-01,Film,1,1000,100,10,0,5,1,USD,0', /above 0/);
  bad(',exchange_rate', 'A,X,2026-01,Film,1,1000,100,10,0,5,1,0.9', /amounts are in EUR/);
  for (const v of ['C$1000', 'A$1000', '₹1000', 'kr 1000'])
    bad('', `A,X,2026-01,Film,1,${v},100,10,0,5,1`, /expected a number/);
  assert.ok(Number.isNaN(E.toNumber('$500')) && Number.isNaN(E.toNumber('£500')));
});
test('a converted file is not converted twice after export', () => {
  const first = read(',currency,exchange_rate', 'A,X,2026-01,Film,1,1000,100,10,0,5,1,USD,0.9');
  const again = E.parse(E.toCsv('projects', first.rows));
  assert.deepEqual(again.errors, []);
  assert.deepEqual(again.rows, first.rows);
});
test('empty costs are reported, and decimals are not read as thousands', () => {
  assert.match(
    read('', 'A,X,2026-01,Film,1,1000,,,,,').notes.join(),
    /counted as €0 in 1 row \(2\)/,
  );
  assert.deepEqual(read('', 'A,X,2026-01,Film,1,1000,0,0,0,0,0').notes, []);
  assert.equal(read('', 'A,X,2026-01,Film,1,1000,1,1,1,1.125,1').rows[0].hours, 1.125);
  assert.match(read('', 'A,X,2026-01,Film,1,1000,1,1,1,"1,250",1').errors[0], /1250 or 1.25/);
  assert.equal(E.toNumber('0.125'), 0.125);
  assert.equal(E.toNumber('1.250'), 1250);
});

/* ---------- 5. Reporting ---------- */
test('money owed, unbilled work and losses are three different things', () => {
  const rows = [
    job({ project: 'unpaid', paid: 0 }),
    job({ project: 'part', paid: 400 }),
    job({ project: 'done', paid: 1000 }),
    job({ project: 'unknown' }),
    job({ project: 'not billed', revenue: 0, freelancers: 300 }),
  ];
  assert.deepEqual(E.receivables(rows), {
    known: 3,
    unknown: 1,
    received: 1400,
    outstanding: 1600,
    unpaid: { n: 1, amount: 1000 },
    part: { n: 1, amount: 600 },
  });
  assert.deepEqual(E.unbilled(rows, 25), { n: 1, cost: 300 });
  const f = E.findings(rows, [], set);
  const owed = f.find((x) => /still owe you €1,600/.test(x.title));
  assert.match(owed.text, /not a loss/);
  assert.match(owed.text, /1 billed project has no payment recorded/);
  assert.ok(f.some((x) => /€300 of work is not billed yet/.test(x.title)));
  assert.ok(!f.some((x) => /loses money/.test(x.title)));
});
test('payment status never changes profit', () => {
  const a = E.economics([job({ freelancers: 200, hours: 4 })], 25);
  for (const paid of [0, 500, 1000])
    assert.deepEqual(E.economics([job({ freelancers: 200, hours: 4, paid })], 25), a);
});
test('a paid client that costs more than it pays is still a loss', () => {
  const f = E.findings([job({ freelancers: 1500, paid: 1000 })], [], set);
  assert.match(f[0].title, /X loses money/);
});
test('records without payment data raise no payment warning', () => {
  assert.equal(E.receivables(S.projects).known, 0);
  assert.ok(!E.findings(S.projects, S.campaigns, set).some((f) => /owe/.test(f.title)));
  assert.equal(E.summary(S.projects, [], set).payments, undefined);
});
test('fees without billing give no percentage', () => {
  const t = JSON.stringify(E.findings([job({ revenue: 0, platform_fee: 20 })], [], set));
  assert.ok(!/Infinity|NaN/.test(t), t);
});
test('a small gap to the target is not shown as 0 points', () => {
  assert.equal(E.points(0.35, 0.346), '0.4 points');
  assert.equal(E.points(0.35, 0.34), '1 point');
  assert.equal(E.points(0.35, 0.02), '33 points');
});
test('odd but valid data never prints a broken figure', () => {
  const values = [0, 0.01, 1000];
  const seen = [];
  for (const revenue of values)
    for (const freelancers of values)
      for (const hours of [0, 5])
        for (const units of [0, 1])
          for (const paid of [undefined, 0, revenue]) {
            const p = job({ revenue, freelancers, hours, units, platform_fee: 20, paid });
            seen.push([p], [p, job({ client: 'Y', month: '2026-03' })]);
          }
  const ads = [[], [ad({ revenue: 0 })], [ad({ spend: 0 })], [ad({ spend: 0, revenue: 0 })], dead];
  for (const ps of seen)
    for (const cs of ads) {
      const out = [
        E.findings(ps, cs, set),
        ...['price', 'budget', 'margin'].map((k) => E.answer(k, ps, cs, set)),
        ...['split', 'months', 'clients', 'share', 'types', 'revisions'].map((k) =>
          E.insight[k](ps, set),
        ),
        E.insight.campaigns(cs, 'channel', set),
        E.summary(ps, cs, set),
      ];
      assert.ok(!/Infinity|NaN|undefined/.test(JSON.stringify(out)), JSON.stringify(out));
    }
});

/* ---------- Every formula against plain arithmetic ---------- */
test('project totals and rates', () => {
  const rows = [
    job({ freelancers: 100, tools: 20, platform_fee: 50, hours: 8, units: 2 }),
    job({ revenue: 500, freelancers: 40, hours: 2, units: 1 }),
  ];
  const e = E.economics(rows, 30);
  assert.equal(e.revenue, 1500);
  assert.equal(e.time, 300);
  assert.equal(e.cost, 100 + 40 + 20 + 50 + 300);
  assert.equal(e.profit, 990);
  near(e.margin, 990 / 1500);
  near(e.feeRate, 50 / 1500);
  near(e.earnedPerHour, (1500 - 210) / 10);
  near(e.costPerUnit, (510 - 50) / 3);
  near(e.pricePerUnit, 500);
});
test('campaign returns', () => {
  const c = E.campaign([ad({ creative_cost: 500, impressions: 1000, clicks: 25 })], 0.5);
  assert.equal(c.roas, 3);
  assert.equal(c.fullRoas, 2);
  assert.equal(c.profit, 0);
  assert.equal(c.roi, 0);
  assert.equal(c.breakEven, 2);
  assert.equal(c.ctr, 0.025);
  const none = E.campaign([ad({ spend: 0, revenue: 0, impressions: 0, clicks: 0 })], 0.5);
  assert.deepEqual([none.roas, none.fullRoas, none.roi, none.ctr], [null, null, null, null]);
});
test('months and clients add up to the same totals', () => {
  const all = E.economics(S.projects, 25);
  for (const rows of [E.monthly(S.projects, 25), E.group(S.projects, 'type', 25)]) {
    near(
      rows.reduce((t, r) => t + r.profit, 0),
      all.profit,
    );
    near(
      rows.reduce((t, r) => t + r.revenue, 0),
      all.revenue,
    );
  }
});

/* ---------- Data saved before this version ---------- */
test('records saved by the earlier version load unchanged', () => {
  assert.deepEqual(E.clean('projects', S.projects), S.projects);
  assert.deepEqual(E.clean('campaigns', S.campaigns), S.campaigns);
  assert.deepEqual(E.parse(E.toCsv('projects', S.projects)).rows, S.projects);
  assert.equal(E.toCsv('projects', S.projects).split('\r\n')[0], E.PROJECT_COLS.join(','));
});
test('payment data survives saving, export and import', () => {
  const rows = [job({ paid: 0 }), job({ project: 'B', paid: 250.5 }), job({ project: 'C' })];
  assert.deepEqual(E.clean('projects', JSON.parse(JSON.stringify(rows))), rows);
  assert.deepEqual(E.parse(E.toCsv('projects', rows)).rows, rows);
  assert.match(read(',paid', 'A,X,2026-01,Film,1,100,0,0,0,0,0,200').errors[0], /paid is higher/);
});
