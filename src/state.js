import * as E from './engine.js';
import * as M from './model.js';
import * as Sample from './sample.js';

/* Replaced by cloud.js when accounts are available. */
export const account = { changed() {}, text: () => '' };

const KEY = 'market-muse-v1'; // the name is kept so earlier data is found; the content has a version
const BACKUP = 'market-muse-backup';
const ASIDE = 'market-muse-set-aside';

export const state = {
  period: 'all',
  by: 'channel',
  plan: { brand: '', client_id: null, total: null, b: 0.7, cap: 0.4 },
  report: { kind: 'studio', client: '', client_id: null },
  quote: null,
  whatIf: {},
  log: [],
  clients: [],
  reports: [],
  sync: { user: null, etag: null, dirty: false, agency: null },
  notice: '',
};

export const within = (v, lo, hi, d) => (Number.isFinite(v) && v >= lo && v <= hi ? v : d);

export const isOwn = () => state.own.projects || state.own.campaigns;

/* Everything read from storage or an account passes through here. */
export function apply(d) {
  const { data, dropped } = M.readAgency(d);
  state.settings = data.settings;
  state.own = data.own;
  const any = isOwn();
  /* never mix real and invented rows */
  state.log = [];
  state.clients = any ? data.clients : [];
  state.projects = any ? data.projects : Sample.projects;
  state.campaigns = any ? data.campaigns : Sample.campaigns;
  state.reports = any ? data.reports : [];
  const w = any ? data.work : M.readWork(null, []);
  const b = w.budget || { client_id: null, total: null, b: 0.7, cap: 0.4 };
  state.plan = { brand: '', ...b };
  state.whatIf = w.terms;
  state.quote = w.quote;
  state.report = { kind: w.report.kind, client: '', client_id: w.report.client_id };
  return dropped;
}

export const snapshot = () => {
  const any = isOwn();
  const { client_id, total, b, cap } = state.plan;
  return {
    version: M.VERSION,
    currency: M.CURRENCY,
    settings: state.settings,
    own: state.own,
    clients: any ? state.clients : [],
    projects: any ? state.projects : [],
    campaigns: any ? state.campaigns : [],
    work: any
      ? {
          budget: { client_id, total, b, cap },
          terms: state.whatIf,
          quote: state.quote,
          report: { kind: state.report.kind, client_id: state.report.client_id },
        }
      : null,
    reports: any ? state.reports : [],
  };
};

/* ---------- Browser storage ---------- */
let lastRaw = null; // what this tab last read or wrote
let base = null; // the same, as data: the starting point for a merge

function write(key, value) {
  try {
    localStorage.setItem(key, value);
    return localStorage.getItem(key) === value;
  } catch {
    return false;
  }
}
function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
const drop = (key) => {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage unavailable: nothing was kept there either */
  }
};
const parsed = (raw) => {
  try {
    const d = JSON.parse(raw);
    return d && typeof d === 'object' ? d : null;
  } catch {
    return null;
  }
};
/* A copy of the last good data, taken before a change that replaces many records. */
const backup = () => {
  if (lastRaw && !write(BACKUP, lastRaw)) drop(BACKUP);
};
/* Rows this version cannot read are kept as they were, never deleted. */
function setAside(rows) {
  if (!rows.length) return true;
  const kept = parsed(read(ASIDE));
  return write(ASIDE, JSON.stringify([...(Array.isArray(kept) ? kept : []), ...rows]));
}

function load() {
  let raw = read(KEY);
  let d = parsed(raw);
  if (raw && !d) {
    /* damaged: keep it, and fall back to the copy */
    write(ASIDE + '-raw', raw);
    raw = read(BACKUP);
    d = parsed(raw);
    state.notice = d
      ? 'Your saved data was damaged, so the last copy was opened.'
      : 'Your saved data was damaged and could not be opened. A copy was kept in this browser.';
  }
  const dropped = apply(d);
  if (d && d.sync) Object.assign(state.sync, d.sync);
  lastRaw = raw;
  base = d && structuredClone(snapshot());
  if (!isOwn()) return;
  const safe = setAside(dropped);
  if (dropped.length)
    state.notice = `${dropped.length} record${dropped.length > 1 ? 's' : ''} could not be read and ${dropped.length > 1 ? 'were' : 'was'} set aside.`;
  /* ids belong in storage at once, or the next load would make new ones */
  if (safe && (d.version !== M.VERSION || dropped.length || state.notice)) {
    backup();
    store();
  }
}

/* force: this data replaces what is saved, as after "delete all" or choosing a version. */
export function store(force) {
  const now = read(KEY);
  if (!force && now !== lastRaw && now) {
    const other = parsed(now);
    if (other) {
      const theirs = M.readAgency(other).data;
      const both = M.merge(base, snapshot(), theirs);
      const settings = M.readSettings(both.settings);
      const has = theirs.own.projects || theirs.own.campaigns;
      if (!isOwn()) apply({ ...theirs, settings });
      else if (!has && !both.projects.length && !both.campaigns.length) {
        /* the other tab deleted everything and nothing here is newer */
        apply({ settings });
      } else {
        state.clients = both.clients;
        state.projects = both.projects;
        state.campaigns = both.campaigns;
        state.settings = settings;
        state.reports = M.readReports(both.reports);
        for (const k of ['projects', 'campaigns']) state.own[k] = state.own[k] || theirs.own[k];
      }
      /* the other tab may have saved to the account since this one last did */
      if (other.sync && other.sync.user === state.sync.user) {
        state.sync.etag = other.sync.etag;
        state.sync.dirty = state.sync.dirty || other.sync.dirty;
      }
    }
  }
  const text = JSON.stringify({ ...snapshot(), sync: state.sync });
  if (!write(KEY, text)) {
    state.failed = true;
    return false;
  }
  state.failed = false;
  lastRaw = text;
  base = structuredClone(snapshot());
  return true;
}

/* Another tab saved. Returns true when this tab now shows the newer data. */
export function refresh() {
  const raw = read(KEY);
  if (raw === lastRaw || !raw || state.failed) return false;
  const d = parsed(raw);
  if (!d) return false;
  const log = state.log;
  const dropped = apply(d);
  if (dropped.length) setAside(dropped);
  state.log = log;
  if (d.sync) Object.assign(state.sync, d.sync);
  lastRaw = raw;
  base = structuredClone(snapshot());
  return true;
}

load();

/* Call after every change the user makes. */
export function save(force) {
  state.sync.dirty = true;
  state.notice = '';
  const ok = store(force);
  account.changed();
  return ok;
}

/* Budget settings, tested terms and quotes change on every keystroke, so they are saved once the
   typing pauses, or at once when the page is left. Sample data is never saved. */
let timer = null;
const flush = () => {
  if (!timer) return;
  clearTimeout(timer);
  timer = null;
  save();
};
export function saveWork() {
  if (!isOwn()) return;
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
}
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', flush);
  addEventListener('hashchange', flush);
}

function commit(kind, next) {
  if (!isOwn()) {
    state.projects = [];
    state.campaigns = [];
    state.clients = [];
  }
  const n = next({ clients: state.clients, projects: state.projects, campaigns: state.campaigns });
  Object.assign(state, { clients: n.clients, projects: n.projects, campaigns: n.campaigns });
  state.own[kind] = true;
  state.log = [];
  state.plan.total = null;
  return save();
}
export const putRow = (kind, row, id) => commit(kind, (d) => M.put(d, kind, row, id));
export const removeRow = (kind, id) => commit(kind, (d) => M.remove(d, kind, id));
export function importRows(kind, rows) {
  if (isOwn()) backup();
  return commit(kind, (d) => M.replaceAll(d, kind, rows));
}

/* Puts everything back to the sample. Copies go too: the user asked for the data to be deleted. */
export function clearAll(settings) {
  clearTimeout(timer);
  timer = null;
  apply(settings ? { settings } : null);
  drop(BACKUP);
  drop(ASIDE);
  drop(ASIDE + '-raw');
}

/* A printed report is recorded with the assumptions used, so its figures can be explained later. */
export function recordReport(kind, client_id, title) {
  if (!isOwn()) return;
  const { rate, target, gross } = state.settings;
  state.reports = M.readReports([
    ...state.reports,
    {
      id: M.newId(),
      kind,
      client_id,
      title,
      period: state.period,
      settings: { rate, target, gross },
      created_at: new Date().toISOString(),
    },
  ]);
  save();
}

function letter(i) {
  return i < 26 ? String.fromCharCode(65 + i) : letter(Math.floor(i / 26) - 1) + letter(i % 26);
}

export function rows() {
  const last = [...state.projects, ...state.campaigns].reduce(
    (m, r) => (r.month > m ? r.month : m),
    '',
  );
  const n = Number(state.period);
  const from = n && last ? E.shiftMonth(last, 1 - n) : '';
  const before = from && E.shiftMonth(from, -n);
  let p = state.projects;
  let c = state.campaigns;
  if (state.settings.hide) {
    const names = [...new Set([...p, ...c].map((r) => r.client))].sort();
    const alias = new Map(names.map((n, i) => [n, 'Client ' + letter(i)]));
    p = p.map((r, i) => ({ ...r, client: alias.get(r.client), project: 'Project ' + (i + 1) }));
    c = c.map((r, i) => ({ ...r, client: alias.get(r.client), campaign: 'Campaign ' + (i + 1) }));
  }
  return {
    projects: p.filter((r) => r.month >= from),
    campaigns: c.filter((r) => r.month >= from),
    prev: before ? p.filter((r) => r.month >= before && r.month < from) : [],
  };
}
