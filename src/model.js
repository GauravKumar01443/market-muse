/* The shape of saved data. No DOM or storage access, so the browser and the server share these
   rules and both are tested. See docs/data-model.md. */
import { readRow } from './engine.js';

export const VERSION = 2;
export const CURRENCY = 'EUR';
const KINDS = ['projects', 'campaigns'];

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const isId = (v) => typeof v === 'string' && /^[\w-]{8,64}$/.test(v);
const isTime = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/* "Volt", " volt " and "VOLT" are one client. */
export const fold = (name) =>
  String(name).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

const objects = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object') : []);

/* Reads data of any version and returns the current one: every record has its own id, and every
   project and campaign points at a client that exists. Rows that cannot be read come back in
   `dropped`, so the caller can keep them. Times that were never recorded stay null. */
export function normalise(data, now = new Date().toISOString()) {
  const d = data && typeof data === 'object' ? data : {};
  const byId = new Map();
  const byName = new Map();
  const clients = [];
  const add = (c) => {
    clients.push(c);
    byId.set(c.id, c);
    byName.set(fold(c.name), c);
    return c;
  };
  const alias = new Map();
  for (const c of objects(d.clients)) {
    const name = String(c.name ?? '')
      .trim()
      .slice(0, 200);
    if (!name || !isId(c.id) || byId.has(c.id)) continue;
    const same = byName.get(fold(name));
    if (same) {
      alias.set(c.id, same);
      continue;
    }
    add({
      id: c.id,
      name,
      created_at: isTime(c.created_at) ? c.created_at : null,
      updated_at: isTime(c.updated_at) ? c.updated_at : null,
    });
  }
  const seen = new Set();
  const dropped = [];
  const read = (kind) =>
    objects(d[kind]).flatMap((raw) => {
      const { row, errors } = readRow(kind, raw);
      if (errors.length) {
        dropped.push({ kind, row: raw, errors });
        return [];
      }
      const client =
        byId.get(raw.client_id) ??
        alias.get(raw.client_id) ??
        byName.get(fold(row.client)) ??
        add({ id: newId(), name: row.client, created_at: now, updated_at: now });
      const id = isId(raw.id) && !seen.has(raw.id) ? raw.id : newId();
      seen.add(id);
      return [
        {
          ...row,
          client: client.name,
          id,
          client_id: client.id,
          created_at: isTime(raw.created_at) ? raw.created_at : null,
          updated_at: isTime(raw.updated_at) ? raw.updated_at : null,
        },
      ];
    });
  const out = { projects: read('projects'), campaigns: read('campaigns') };
  const used = new Set([...out.projects, ...out.campaigns].map((r) => r.client_id));
  return { ...out, clients: clients.filter((c) => used.has(c.id)), dropped };
}

/* What a person entered, without the ids and times around it. */
export const content = (kind, rows) => rows.map((r) => readRow(kind, r).row);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = (kind, r) => JSON.stringify(readRow(kind, r).row);

/* One new or edited record. The name typed for a client finds that client or makes a new one;
   typing it with another spelling corrects the spelling everywhere. */
export function put(data, kind, row, id, now = new Date().toISOString()) {
  let clients = data.clients;
  const typed = row.client.trim().replace(/\s+/g, ' ');
  let client = clients.find((c) => fold(c.name) === fold(typed));
  if (!client) {
    client = { id: newId(), name: typed, created_at: now, updated_at: now };
    clients = [...clients, client];
  } else if (client.name !== typed) {
    client = { ...client, name: typed, updated_at: now };
    clients = clients.map((c) => (c.id === client.id ? client : c));
  }
  const old = data[kind].find((r) => r.id === id);
  const next = {
    ...row,
    id: old ? old.id : newId(),
    client_id: client.id,
    created_at: old ? old.created_at : now,
    updated_at: now,
  };
  const rows = old ? data[kind].map((r) => (r.id === id ? next : r)) : [...data[kind], next];
  return normalise({ ...data, clients, [kind]: rows }, now);
}

export const remove = (data, kind, id) =>
  normalise({ ...data, [kind]: data[kind].filter((r) => r.id !== id) });

/* An import replaces all records of its kind. A row that was already there keeps its id. */
export function replaceAll(data, kind, rows, now = new Date().toISOString()) {
  const pool = new Map();
  for (const r of data[kind]) {
    const k = plain(kind, r);
    pool.set(k, [...(pool.get(k) || []), r]);
  }
  const next = rows.map((row) => {
    const old = pool.get(plain(kind, row))?.shift();
    return old ?? { ...row, id: newId(), created_at: now, updated_at: now };
  });
  return normalise({ ...data, [kind]: next }, now);
}

/* Joins this tab's data with what another tab saved, given the version both started from.
   Nothing added or edited on either side is lost; if both edited one record, this one stays. */
export function merge(base, mine, theirs) {
  const list = (kind) => {
    const [b, m, t] = [base, mine, theirs].map(
      (d) => new Map(objects(d?.[kind]).map((r) => [r.id, r])),
    );
    const out = [];
    for (const id of new Set([...m.keys(), ...t.keys()])) {
      const [was, my, other] = [b.get(id), m.get(id), t.get(id)];
      if (my && other) out.push(was && same(my, was) ? other : my);
      else if (my) {
        if (!was || !same(my, was)) out.push(my);
      } else if (!was || !same(other, was)) out.push(other);
    }
    return out;
  };
  const settings = { ...theirs?.settings };
  for (const k of Object.keys(mine.settings || {}))
    if (!base?.settings || !same(mine.settings[k], base.settings[k]) || !(k in settings))
      settings[k] = mine.settings[k];
  return {
    ...normalise({
      clients: list('clients'),
      projects: list('projects'),
      campaigns: list('campaigns'),
    }),
    settings,
    reports: list('reports'),
  };
}

const number = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const text = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');

/* Budget settings, tested terms, the open quote and the chosen report. */
export function readWork(raw, clients) {
  const w = raw && typeof raw === 'object' ? raw : {};
  const ids = new Set(clients.map((c) => c.id));
  const plan = w.budget && {
    client_id: ids.has(w.budget.client_id) ? w.budget.client_id : null,
    total: ids.has(w.budget.client_id) ? number(w.budget.total, 0, 1e9) : null,
    b: [0.5, 0.7, 0.85].includes(w.budget.b) ? w.budget.b : 0.7,
    cap: [0.2, 0.4, 0.6].includes(w.budget.cap) ? w.budget.cap : 0.4,
  };
  const terms = Object.fromEntries(
    Object.entries(w.terms && typeof w.terms === 'object' ? w.terms : {})
      .filter(([id, t]) => ids.has(id) && t)
      .map(([id, t]) => [
        id,
        {
          price: number(t.price, -0.2, 1) ?? 0,
          rounds: number(t.rounds, 0, 1e6) ?? 10,
          hours: number(t.hours, 0, 8) ?? 3,
          direct: !!t.direct,
        },
      ]),
  );
  const q = w.quote;
  const sound =
    q &&
    ['units', 'revisions', 'cost', 'fee', 'price', 'extra'].every(
      (k) => number(q[k], 0, 1e12) != null,
    );
  const quote = sound
    ? {
        id: isId(q.id) ? q.id : newId(),
        type: text(q.type),
        units: q.units,
        revisions: q.revisions,
        cost: q.cost,
        fee: q.fee,
        price: q.price,
        extra: q.extra,
        client: text(q.client, 80),
        title: text(q.title, 80),
        days: number(q.days, 1, 365) ?? 14,
        created_at: isTime(q.created_at) ? q.created_at : null,
      }
    : null;
  const report = {
    kind: ['studio', 'client', 'quote'].includes(w.report?.kind) ? w.report.kind : 'studio',
    client_id: ids.has(w.report?.client_id) ? w.report.client_id : null,
  };
  return { budget: plan || null, terms, quote, report };
}

/* A line for each report that was printed: what it was, for whom, and its figures at that time. */
export const readReports = (raw) =>
  objects(raw)
    .filter(
      (r) => isId(r.id) && ['studio', 'client', 'quote'].includes(r.kind) && isTime(r.created_at),
    )
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      client_id: isId(r.client_id) ? r.client_id : null,
      title: text(r.title),
      period: text(r.period, 20),
      settings: {
        rate: number(r.settings?.rate, 0, 1000),
        target: number(r.settings?.target, 0, 0.9),
        gross: number(r.settings?.gross, 0, 1),
      },
      created_at: r.created_at,
    }))
    .slice(-100);

const within = (v, lo, hi, d) => number(v, lo, hi) ?? d;
export const DEFAULTS = { rate: 25, target: 0.35, gross: 0.6, hide: false };
export const readSettings = (s) => ({
  rate: within(s?.rate, 0, 1000, DEFAULTS.rate),
  target: within(s?.target, 0, 0.9, DEFAULTS.target),
  gross: within(s?.gross, 0.01, 1, DEFAULTS.gross),
  hide: !!s?.hide,
});

/* Everything an agency has saved, checked and complete. Used on load and by the server. */
export function readAgency(d, now) {
  const own = { projects: !!d?.own?.projects, campaigns: !!d?.own?.campaigns };
  const n = normalise(d, now);
  return {
    data: {
      version: VERSION,
      currency: CURRENCY,
      settings: readSettings(d?.settings),
      own,
      clients: n.clients,
      projects: n.projects,
      campaigns: n.campaigns,
      work: readWork(d?.work, n.clients),
      reports: readReports(d?.reports),
    },
    dropped: n.dropped,
  };
}
export { KINDS };
