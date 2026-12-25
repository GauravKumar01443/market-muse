import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.js';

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
const ad = (more) => ({
  campaign: 'Ad',
  client: 'Volt',
  channel: 'Meta',
  month: '2026-01',
  spend: 100,
  impressions: 1000,
  clicks: 50,
  conversions: 5,
  revenue: 400,
  creative: 0,
  ...more,
});
const old = { projects: [film(), film({ client: ' volt ' })], campaigns: [ad({ client: 'VOLT' })] };
const T1 = '2026-01-01T00:00:00.000Z';
const T2 = '2026-02-01T00:00:00.000Z';

test('old data gains ids and one client, and its figures stay the same', () => {
  const n = M.normalise(old);
  assert.equal(n.clients.length, 1);
  assert.equal(new Set([...n.projects, ...n.campaigns].map((r) => r.id)).size, 3);
  for (const r of [...n.projects, ...n.campaigns]) assert.equal(r.client_id, n.clients[0].id);
  assert.equal(n.projects[0].revenue, 1000);
  assert.equal(n.projects[0].created_at, null, 'a time that was never recorded is not made up');
  assert.equal(n.dropped.length, 0);
});
test('reading twice changes nothing', () => {
  const once = M.normalise(old, T1);
  assert.deepEqual(M.normalise(structuredClone(once), T2), once);
});
test('a row that cannot be read is returned, not lost', () => {
  const n = M.normalise({ projects: [film(), film({ revenue: -1 })], campaigns: [] });
  assert.equal(n.projects.length, 1);
  assert.equal(n.dropped[0].row.revenue, -1);
});
test('a link to a client that does not exist is repaired by name', () => {
  const n = M.normalise({ projects: [film({ client_id: 'missing-client' })], campaigns: [] });
  assert.equal(n.projects[0].client_id, n.clients[0].id);
});
test('repeated ids are separated and repeated clients joined', () => {
  const n = M.normalise({
    clients: [
      { id: 'client-01', name: 'Volt' },
      { id: 'client-02', name: 'volt' },
    ],
    projects: [
      film({ id: 'record-01', client_id: 'client-01' }),
      film({ id: 'record-01', client_id: 'client-02' }),
    ],
    campaigns: [],
  });
  assert.equal(n.clients.length, 1);
  assert.notEqual(n.projects[0].id, n.projects[1].id);
});
test('add, edit and delete keep ids, times and clients right', () => {
  let d = M.put({ clients: [], projects: [], campaigns: [] }, 'projects', film(), undefined, T1);
  const { id } = d.projects[0];
  d = M.put(d, 'campaigns', ad({ client: 'volt' }), undefined, T1);
  assert.equal(d.clients.length, 1);
  assert.equal(d.projects[0].client, 'volt', 'a new spelling applies everywhere');
  d = M.put(d, 'projects', film({ client: 'volt', revenue: 2000 }), id, T2);
  assert.equal(d.projects.length, 1);
  assert.deepEqual(
    [d.projects[0].id, d.projects[0].revenue, d.projects[0].created_at, d.projects[0].updated_at],
    [id, 2000, T1, T2],
  );
  d = M.remove(d, 'projects', id);
  assert.equal(d.clients.length, 1, 'the campaign still uses this client');
  d = M.remove(d, 'campaigns', d.campaigns[0].id);
  assert.equal(d.clients.length, 0);
});
test('importing the same file again keeps ids', () => {
  const a = M.normalise(old, T1);
  const b = M.replaceAll(a, 'projects', M.content('projects', a.projects), T2);
  assert.deepEqual(
    b.projects.map((r) => r.id),
    a.projects.map((r) => r.id),
  );
});
test('merge keeps additions, edits and deletions from both tabs', () => {
  const base = M.normalise({ projects: ['A', 'B', 'C'].map((project) => film({ project })) }, T1);
  const [a, b, c] = base.projects;
  let mine = M.put(base, 'projects', film({ project: 'Mine' }), undefined, T2);
  mine = M.remove(mine, 'projects', a.id);
  let theirs = M.put(base, 'projects', film({ project: 'Theirs' }), undefined, T2);
  theirs = M.put(theirs, 'projects', film({ project: 'B', revenue: 5 }), b.id, T2);
  theirs = M.remove(theirs, 'projects', c.id);
  const out = M.merge(base, { ...mine, settings: {} }, { ...theirs, settings: {} });
  assert.deepEqual(out.projects.map((r) => r.project).sort(), ['B', 'Mine', 'Theirs']);
  assert.equal(out.projects.find((r) => r.project === 'B').revenue, 5);
});
test('a record edited in one tab and deleted in the other is kept', () => {
  const base = M.normalise({ projects: [film()] }, T1);
  const { id } = base.projects[0];
  const mine = M.remove(base, 'projects', id);
  const theirs = M.put(base, 'projects', film({ revenue: 7 }), id, T2);
  assert.equal(M.merge(base, mine, theirs).projects[0].revenue, 7);
});
test('assumptions, budgets and terms outside their range are not accepted', () => {
  const s = M.readSettings({ rate: -1, target: 5, gross: 'x' });
  assert.deepEqual(s, M.DEFAULTS);
  const c = [{ id: 'client-01', name: 'Volt' }];
  const w = M.readWork(
    {
      budget: { client_id: 'client-99', total: 500, b: 9, cap: 0.2 },
      terms: { 'client-01': { price: 9, rounds: 2, hours: 3 }, 'client-99': { price: 0 } },
      quote: { units: 1, price: NaN },
    },
    c,
  );
  assert.deepEqual(w.budget, { client_id: null, total: null, b: 0.7, cap: 0.2 });
  assert.deepEqual(Object.keys(w.terms), ['client-01']);
  assert.equal(w.terms['client-01'].price, 0);
  assert.equal(w.quote, null);
});
