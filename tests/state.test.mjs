import test from 'node:test';
import assert from 'node:assert/strict';

const KEY = 'market-muse-v1';
let disk = new Map();
let full = false;
globalThis.localStorage = {
  getItem: (k) => disk.get(k) ?? null,
  setItem(k, v) {
    if (full) throw new Error('full');
    disk.set(k, String(v));
  },
  removeItem: (k) => disk.delete(k),
};
let n = 0;
/* Every import with a new address is a separate tab with its own memory. */
const tab = () => import(`../src/state.js?tab=${++n}`);
const fresh = (saved) => {
  disk = new Map(saved ? [[KEY, typeof saved === 'string' ? saved : JSON.stringify(saved)]] : []);
  full = false;
};
const saved = () => JSON.parse(disk.get(KEY));
const film = (project, more) => ({
  project,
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
const names = (list) => list.map((r) => r.project).sort();
const v1 = {
  settings: { rate: 40, target: 0.3, gross: 0.5, hide: false },
  own: { projects: true, campaigns: false },
  projects: [film('A'), film('B')],
  campaigns: [],
};

test('data from the earlier version opens, gains ids and is backed up', async () => {
  fresh(v1);
  const a = await tab();
  assert.deepEqual(names(a.state.projects), ['A', 'B']);
  assert.equal(a.state.settings.rate, 40);
  assert.equal(saved().version, 2);
  assert.deepEqual(JSON.parse(disk.get('market-muse-backup')), v1);
  const ids = a.state.projects.map((r) => r.id);
  assert.deepEqual(
    (await tab()).state.projects.map((r) => r.id),
    ids,
  );
});
test('two open tabs do not overwrite each other', async () => {
  fresh(v1);
  const a = await tab();
  const b = await tab();
  assert.ok(a.putRow('projects', film('From A')));
  assert.ok(b.putRow('projects', film('From B')));
  assert.deepEqual(names(saved().projects), ['A', 'B', 'From A', 'From B']);
  assert.ok(a.refresh());
  assert.equal(a.state.projects.length, 4);
});
test('deleting everything in one tab is not undone by the merge', async () => {
  fresh(v1);
  const a = await tab();
  const b = await tab();
  a.putRow('projects', film('New'));
  b.clearAll(b.state.settings);
  b.save(true);
  assert.equal(saved().projects.length, 0);
  assert.equal(disk.has('market-muse-backup'), false);
});
test('a stale tab does not bring deleted data back', async () => {
  fresh(v1);
  const a = await tab();
  const b = await tab();
  a.clearAll(a.state.settings);
  a.save(true);
  b.putRow('projects', film('New'));
  assert.deepEqual(names(saved().projects), ['New']);
});
test('a failed save reports failure and keeps what was stored', async () => {
  fresh(v1);
  const a = await tab();
  const before = disk.get(KEY);
  full = true;
  assert.equal(a.putRow('projects', film('C')), false);
  assert.equal(a.removeRow('projects', a.state.projects[0].id), false);
  assert.equal(disk.get(KEY), before);
  assert.equal(a.state.failed, true);
  full = false;
  assert.equal(a.save(), true);
  assert.deepEqual(names(saved().projects), ['B', 'C']);
});
test('damaged data is kept and the last copy opens', async () => {
  fresh(v1);
  await tab();
  disk.set(KEY, '{"projects":[');
  const a = await tab();
  assert.deepEqual(names(a.state.projects), ['A', 'B']);
  assert.match(a.state.notice, /damaged/);
  assert.equal(disk.get('market-muse-set-aside-raw'), '{"projects":[');
});
test('a record that cannot be read is set aside', async () => {
  fresh({ ...v1, projects: [film('A'), film('Bad', { revenue: -4 })] });
  const a = await tab();
  assert.deepEqual(names(a.state.projects), ['A']);
  assert.equal(JSON.parse(disk.get('market-muse-set-aside'))[0].row.project, 'Bad');
  assert.match(a.state.notice, /1 record/);
});
test('budget, terms, quote and report choice survive a reload', async () => {
  fresh(v1);
  const a = await tab();
  const { client_id } = a.state.projects[0];
  Object.assign(a.state.plan, { client_id, total: 150, cap: 0.2 });
  a.state.whatIf[client_id] = { price: 0.2, rounds: 4, hours: 3, direct: false };
  a.state.report = { kind: 'client', client: 'Volt', client_id };
  a.recordReport('client', client_id, 'Volt');
  const b = await tab();
  assert.equal(b.state.plan.total, 150);
  assert.equal(b.state.whatIf[client_id].price, 0.2);
  assert.equal(b.state.report.client_id, client_id);
  assert.equal(b.state.reports[0].settings.rate, 40);
});
test('sample data is never written as the user’s own', async () => {
  fresh();
  const a = await tab();
  assert.equal(a.isOwn(), false);
  a.save();
  assert.deepEqual([saved().projects, saved().clients, saved().work], [[], [], null]);
  a.putRow('projects', film('Mine'));
  assert.deepEqual(names(a.state.projects), ['Mine']);
});
