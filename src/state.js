import * as E from './engine.js';
import * as Sample from './sample.js';

/* Replaced by cloud.js when accounts are available. */
export const account = { changed() {}, text: () => '' };

const KEY = 'market-muse-v1';

const DEFAULTS = { rate: 25, target: 0.35, gross: 0.6, hide: false };

export const state = {
  period: 'all',
  by: 'channel',
  plan: { brand: '', total: null, b: 0.7, cap: 0.4 },
  report: { kind: 'studio', client: '' },
  quote: null,
  whatIf: {},
  log: [],
  sync: { user: null, etag: null, dirty: false },
};

export const within = (v, lo, hi, d) => (Number.isFinite(v) && v >= lo && v <= hi ? v : d);

/* Everything read from storage or an account passes through here. */
export function apply(d) {
  const s = (d && d.settings) || {};
  const own = (d && d.own) || {};
  state.settings = {
    rate: within(s.rate, 0, 1000, DEFAULTS.rate),
    target: within(s.target, 0, 0.9, DEFAULTS.target),
    gross: within(s.gross, 0.01, 1, DEFAULTS.gross),
    hide: !!s.hide,
  };
  state.own = { projects: !!own.projects, campaigns: !!own.campaigns };
  const any = isOwn();
  /* never mix real and invented rows */
  state.log = [];
  state.whatIf = {};
  state.projects = any ? E.clean('projects', d.projects) : Sample.projects;
  state.campaigns = any ? E.clean('campaigns', d.campaigns) : Sample.campaigns;
  state.plan.total = null;
}

export const isOwn = () => state.own.projects || state.own.campaigns;

export const snapshot = () => ({
  settings: state.settings,
  own: state.own,
  projects: isOwn() ? state.projects : [],
  campaigns: isOwn() ? state.campaigns : [],
});

let stored = null;

try {
  stored = JSON.parse(localStorage.getItem(KEY));
} catch {
  /* storage unavailable: start from sample data */
}

apply(stored);

if (stored && stored.sync) Object.assign(state.sync, stored.sync);

export function store() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...snapshot(), sync: state.sync }));
    return true;
  } catch {
    return false;
  }
}

/* Call after every change the user makes. */
export function save() {
  state.sync.dirty = true;
  const ok = store();
  account.changed();
  return ok;
}

export function change(kind, rows) {
  if (!isOwn()) {
    state.projects = [];
    state.campaigns = [];
  }
  state[kind] = rows;
  state.own[kind] = true;
  state.log = [];
  state.plan.total = null;
  return save();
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
