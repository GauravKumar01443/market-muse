import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import * as S from '../src/sample.js';
import { eur, pct, x1 } from '../src/format.js';
import { reply } from '../src/reply.js';

const s = { rate: 25, target: 0.35, gross: 0.6 };
const ask = (q, p = S.projects, c = S.campaigns) => reply(q, p, c, s);
const text = (q) => {
  const r = ask(q);
  assert.notEqual(r.found, false, `${q} -> ${r.text}`);
  return r.text;
};
const of = (rows, k, v) => rows.filter((r) => r[k] === v);

test('totals match the engine', () => {
  const e = E.economics(S.projects, s.rate);
  assert.ok(text('What is our total profit?').includes(eur(e.profit)));
  assert.ok(text("What's my margin?").includes(pct(e.margin)));
  assert.ok(text('How much did I spend on tools?').includes('tool cost ' + eur(e.tools)));
  assert.ok(text('total ad spend').includes(eur(E.campaign(S.campaigns, s.gross).spend)));
});
test('rankings match the engine, in both directions', () => {
  const by = E.group(S.projects, 'client', s.rate).sort((a, b) => b.margin - a.margin);
  const best = text('Which client has the highest margin?');
  assert.ok(best.includes(`highest first: ${by[0].name} ${pct(by[0].margin)}`), best);
  const worst = text('Which client has the lowest margin?');
  assert.ok(worst.includes(`lowest first: ${by.at(-1).name} ${pct(by.at(-1).margin)}`), worst);
});
test('names filter the records, also by one clear word', () => {
  const june = E.economics(of(S.projects, 'month', '2026-06'), s.rate);
  assert.ok(text('How much did we bill in June?').includes('billed ' + eur(june.revenue)));
  const both = of(of(S.campaigns, 'client', 'Volt Hydration'), 'channel', 'TikTok');
  const c = E.campaign(both, s.gross);
  assert.ok(text('How much did Volt spend on TikTok?').includes('ad spend ' + eur(c.spend)));
});
test('two names are compared', () => {
  const r = (n) => x1(E.campaign(of(S.campaigns, 'channel', n), s.gross).fullRoas);
  const t = text('Compare the return on TikTok and Instagram');
  assert.ok(t.includes(`TikTok ${r('TikTok')}; Instagram ${r('Instagram')}`), t);
});
test('losses list only what lost money', () => {
  assert.match(
    text('Which clients are losing money?'),
    /^1 of 6 clients lost money: Atlas Luggage/,
  );
  assert.match(text('Which months lost money?'), /^No month lost money/);
});
test('hours, revisions and budgets reach the right calculation', () => {
  assert.match(text('How many hours did we spend on Harbor Coffee?'), /hours 57 h/);
  assert.equal(text('Do revisions hurt my margin?'), E.insight.revisions(S.projects, s));
  assert.equal(
    ask('Which ad budget should move?').budget,
    E.answer('budget', S.projects, S.campaigns, s).budget,
  );
});
test('averages, shares and a chosen number of results', () => {
  const e = E.economics(S.projects, s.rate);
  assert.ok(text('average revenue per project').includes(eur(e.revenue / e.n)));
  const volt = E.economics(of(S.projects, 'client', 'Volt Hydration'), s.rate);
  const t = text('What percentage of revenue comes from Volt Hydration?');
  assert.ok(t.includes(`${pct(volt.revenue / e.revenue)} of all billing`), t);
  assert.match(text('Top 3 clients by profit'), /3 more not shown/);
  assert.match(text('What is our break even?'), /return of 1\.7x/);
});
test('everyday wording reaches the same figures', () => {
  assert.equal(text('Which client takes the most hours?'), text('hours by client'));
  assert.equal(text('Which creative format works best?'), text('profit by type'));
  assert.equal(text('Which platform performs best?'), text('return by channel'));
  const clicks = E.campaign(of(S.campaigns, 'channel', 'TikTok'), s.gross).clicks;
  assert.ok(text('How many clicks did TikTok get?').includes(clicks.toLocaleString('en-GB')));
  assert.equal(text('Who pays us the most?'), text('billed by client'));
  assert.equal(text('Where am I losing money?'), text('Which clients are losing money?'));
  assert.equal(ask('Which platform takes the most fees?').found, false);
});
test('a name shared by a type, a project and a campaign goes to the right one', () => {
  const type = E.economics(of(S.projects, 'type', 'Social cutdown'), s.rate);
  assert.ok(text('How profitable are social cutdowns?').includes(eur(type.profit)));
  const c = E.campaign(of(S.campaigns, 'campaign', 'Festival campaign'), s.gross);
  assert.ok(text('profit of the Festival campaign').includes('campaign profit ' + eur(c.profit)));
});
test('a question it cannot place is refused, never answered with a total', () => {
  for (const q of [
    'profit from Nike',
    'What is the weather?',
    'What will I earn next month?',
    'profit without freelancers',
    'clients with margin above 20%',
    'profit and margin by client',
    'margin on TikTok',
    'March 2025 profit',
    'profit this year',
    'What if I raise prices by 10%?',
    'How much time did I spend on revisions?',
    'asdf',
  ])
    assert.equal(ask(q).found, false, q);
});
test('missing payments are unknown, not zero', () => {
  const p = S.projects.map((r) => ({ ...r, paid: undefined }));
  assert.equal(ask('Who owes me money?', p).found, false);
  const some = p.map((r, i) => (i ? r : { ...r, paid: 0 }));
  assert.ok(ask('How much is unpaid?', some).text.includes(eur(p[0].revenue)));
});
test('hidden names and empty periods work', () => {
  const p = S.projects.map((r) => ({
    ...r,
    client: r.client === 'Volt Hydration' ? 'Client A' : 'Client B',
  }));
  assert.match(ask('profit of Client A', p, []).text, /^Client A: profit/);
  assert.equal(ask('profit', [], []).found, false);
});
