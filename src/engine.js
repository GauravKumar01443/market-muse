/* All calculations. No DOM access, so everything here is unit tested. */
const PROJECT_COLS = [
  'project',
  'client',
  'month',
  'type',
  'units',
  'revenue',
  'freelancers',
  'tools',
  'platform_fee',
  'hours',
  'revisions',
];
const CAMPAIGN_COLS = [
  'campaign',
  'client',
  'channel',
  'month',
  'spend',
  'creative_cost',
  'revenue',
  'impressions',
  'clicks',
];
const TEXT = new Set(['project', 'client', 'month', 'type', 'campaign', 'channel']);
/* Fields a record may leave out, so files and saved data from before they existed still work.
   paid: how much of the billing has arrived. source_*: what an amount was converted from. */
const OPTIONAL = {
  projects: ['paid', 'source_currency', 'source_rate'],
  campaigns: ['source_currency', 'source_rate'],
};
const MONEY = {
  projects: ['revenue', 'freelancers', 'tools', 'platform_fee', 'paid'],
  campaigns: ['spend', 'creative_cost', 'revenue'],
};
const COSTS = {
  projects: ['freelancers', 'tools', 'platform_fee', 'hours'],
  campaigns: ['spend', 'creative_cost'],
};
const CURRENCIES = ['EUR', 'USD', 'GBP'];

/* ---------- CSV ---------- */
function splitCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

/* Accepts 1200, 1,200.50, 1.200,50 and "€ 1 200". A lone separator followed by
     exactly three digits is read as a thousands separator. Other currencies are refused here:
     they need an exchange rate, which parse() handles. */
function toNumber(raw) {
  let s = String(raw).replace(/[€\s\u00A0]/g, '');
  if (s === '') return 0;
  const c = s.lastIndexOf(',');
  const d = s.lastIndexOf('.');
  if (c > -1 && d > -1) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (/^-?[1-9]\d{0,2}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  return /^-?\d*\.?\d+$/.test(s) ? Number(s) : NaN;
}

const toMoney = (v) => (typeof v === 'number' ? v : toNumber(String(v)));
/* A rate is always a plain decimal: 0.925 must never become 925. */
const toRate = (v) => {
  const s = String(v).trim().replace(',', '.');
  return /^\d*\.?\d+$/.test(s) ? Number(s) : NaN;
};

/* Rules for what a person enters now. Saved data is not held to them, so nothing old is dropped. */
const check = (kind, row) =>
  kind === 'projects' && row.paid > row.revenue
    ? ['paid is higher than revenue. Enter what this project was billed and how much has arrived.']
    : [];

/* The currency of an amount, from its symbol or code. null means none was given. */
function currencyOf(v) {
  const s = String(v).trim();
  const found = [
    [/€|\bEUR\b/i, 'EUR'],
    [/(^|[\s-]|US)\$|\bUSD\b|\d\s*\$/i, 'USD'],
    [/£|\bGBP\b/i, 'GBP'],
  ].filter(([re]) => re.test(s));
  return found.length ? found[0][1] : null;
}
const bare = (v) => String(v).replace(/US\$|[€$£]|\b(EUR|USD|GBP)\b/gi, '');

/* Turns one CSV row into euros. Nothing is converted without a rate in the same row. */
function toEuros(kind, raw) {
  const cols = MONEY[kind].filter((c) => raw[c] != null);
  const said = String(raw.currency ?? '')
    .trim()
    .toUpperCase();
  if (said && !CURRENCIES.includes(said))
    return { errors: [`currency is "${raw.currency}", expected EUR, USD or GBP.`] };
  const seen = [...new Set([said || null, ...cols.map((c) => currencyOf(raw[c]))])].filter(Boolean);
  if (seen.length > 1)
    return { errors: [`the amounts mix ${list(seen)}. Use one currency in each row.`] };
  const from = seen[0] || 'EUR';
  const given = String(raw.exchange_rate ?? '').trim();
  const rate = given ? toRate(given) : null;
  if (given && !(rate > 0))
    return {
      errors: [
        `exchange_rate is "${given}", expected a number above 0, such as euros for 1 ${from === 'EUR' ? 'USD' : from}.`,
      ],
    };
  if (from === 'EUR') {
    if (rate != null && rate !== 1)
      return { errors: ['exchange_rate is given, but the amounts are in EUR. Add the currency.'] };
    return {
      raw: { ...raw, ...Object.fromEntries(cols.map((c) => [c, bare(raw[c])])) },
      errors: [],
    };
  }
  if (rate == null)
    return {
      errors: [
        `amounts are in ${from}. Add an exchange_rate column with the euros for 1 ${from}, so they can be converted.`,
      ],
    };
  const out = { ...raw, source_currency: from, source_rate: rate };
  const errors = [];
  for (const c of cols) {
    if (String(raw[c]).trim() === '') continue;
    const n = toNumber(bare(raw[c]));
    if (!Number.isFinite(n)) errors.push(`${c} is "${raw[c]}", expected a number of 0 or more.`);
    out[c] = Math.round(n * rate * 100) / 100;
  }
  return { raw: out, errors, from, rate };
}

/* One rule set for CSV rows, the edit form and data loaded from storage. */
function readRow(kind, raw) {
  const row = {};
  const errors = [];
  for (const c of kind === 'campaigns' ? CAMPAIGN_COLS : PROJECT_COLS) {
    const v = String(raw[c] ?? '').trim();
    if (TEXT.has(c)) {
      row[c] = v.replace(/^'(?=[=+\-@])/, '').slice(0, 200);
      if (!v) errors.push(`${c} is empty.`);
    } else {
      row[c] = typeof raw[c] === 'number' ? raw[c] : toNumber(v);
      if (!Number.isFinite(row[c]) || row[c] < 0)
        errors.push(`${c} is "${v}", expected a number of 0 or more.`);
    }
  }
  for (const c of OPTIONAL[kind]) {
    if (raw[c] == null || String(raw[c]).trim() === '') continue;
    if (c === 'source_currency') {
      if (CURRENCIES.includes(raw[c])) row[c] = raw[c];
      continue;
    }
    const n = c === 'source_rate' ? toRate(raw[c]) : toMoney(raw[c]);
    if (Number.isFinite(n) && n >= 0) row[c] = n;
    else if (c === 'paid') errors.push(`${c} is "${raw[c]}", expected a number of 0 or more.`);
  }
  if (row.month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month))
    errors.push(`month is "${row.month}", expected YYYY-MM.`);
  return { row, errors };
}
const clean = (kind, rows) =>
  (Array.isArray(rows) ? rows : [])
    .filter((r) => r && typeof r === 'object')
    .map((r) => readRow(kind, r))
    .filter((r) => !r.errors.length)
    .map((r) => r.row);

/* Text that a spreadsheet would run as a formula gets a leading apostrophe. */
function toCsv(kind, rows) {
  const cols = [
    ...(kind === 'campaigns' ? CAMPAIGN_COLS : PROJECT_COLS),
    ...OPTIONAL[kind].filter((c) => rows.some((r) => r[c] != null)),
  ];
  const cell = (v) => {
    let t = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@]/.test(t)) t = "'" + t;
    return /[",;\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
}

function parse(text) {
  const rows = splitCsv(text);
  if (rows.length < 2)
    return { errors: ['The file needs a header row and at least one row of data.'] };
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const kind = head.includes('campaign') ? 'campaigns' : 'projects';
  const cols = kind === 'campaigns' ? CAMPAIGN_COLS : PROJECT_COLS;
  const missing = cols.filter((c) => !head.includes(c));
  if (missing.length)
    return {
      kind,
      errors: [
        'Missing columns: ' + missing.join(', ') + '. Download the template to see the format.',
      ],
    };
  const errors = [];
  const out = [];
  const blank = [];
  const converted = new Map();
  const wanted = [...cols, ...OPTIONAL[kind], 'currency', 'exchange_rate'].filter((c) =>
    head.includes(c),
  );
  rows.slice(1).forEach((r, i) => {
    const raw = Object.fromEntries(wanted.map((c) => [c, r[head.indexOf(c)] ?? '']));
    const eur = toEuros(kind, raw);
    /* 1,250 hours could be 1250 or 1.25, so ask instead of guessing */
    if (/^\s*\d{1,3},\d{3}\s*$/.test(raw.hours ?? ''))
      eur.errors.push(`hours is "${raw.hours}". Write it without a comma, such as 1250 or 1.25.`);
    if (/^\s*\d{1,3}\.\d{3}\s*$/.test(raw.hours ?? '') && eur.raw)
      eur.raw.hours = Number(raw.hours);
    const res = eur.raw && !eur.errors.length ? readRow(kind, eur.raw) : { row: {}, errors: [] };
    [...eur.errors, ...res.errors, ...check(kind, res.row)].forEach((e) =>
      errors.push(`Row ${i + 2}: ${e}`),
    );
    if (eur.from) {
      const k = `${eur.from} at ${eur.rate}`;
      converted.set(k, (converted.get(k) || 0) + 1);
    }
    if (COSTS[kind].some((c) => String(raw[c]).trim() === '')) blank.push(i + 2);
    out.push(res.row);
  });
  if (errors.length) return { kind, errors };
  const notes = [...converted].map(
    ([k, n]) => `${n} row${n > 1 ? 's' : ''} converted to euros from ${k} euros each.`,
  );
  if (blank.length)
    notes.push(
      `Empty costs were counted as €0 in ${blank.length} row${blank.length > 1 ? 's' : ''} (${blank.slice(0, 5).join(', ')}${blank.length > 5 ? ', …' : ''}). Fill them in if there was a cost, or profit will look too high.`,
    );
  return { kind, rows: out, errors: [], notes };
}

/* ---------- Economics ---------- */
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const div = (a, b) => (b ? a / b : null);
function groupBy(rows, key) {
  const m = new Map();
  rows.forEach((r) => {
    if (!m.has(r[key])) m.set(r[key], []);
    m.get(r[key]).push(r);
  });
  return m;
}

/* Profit here is after paying the owner for their own hours. */
function economics(rows, rate) {
  const revenue = sum(rows, (r) => r.revenue);
  const freelancers = sum(rows, (r) => r.freelancers);
  const tools = sum(rows, (r) => r.tools);
  const fees = sum(rows, (r) => r.platform_fee);
  const hours = sum(rows, (r) => r.hours);
  const units = sum(rows, (r) => r.units);
  const time = hours * rate;
  const cost = freelancers + tools + fees + time;
  const profit = revenue - cost;
  return {
    n: rows.length,
    revenue,
    freelancers,
    tools,
    fees,
    hours,
    units,
    time,
    cost,
    profit,
    margin: div(profit, revenue),
    feeRate: div(fees, revenue) || 0,
    earnedPerHour: div(revenue - freelancers - tools - fees, hours),
    costPerUnit: div(cost - fees, units),
    pricePerUnit: div(revenue, units),
  };
}

/* What clients still owe. Only projects with a recorded payment count, so an empty field is
   reported as unknown and never as unpaid. Money owed is already in revenue: it is not a loss. */
function receivables(rows) {
  const billed = rows.filter((r) => r.revenue > 0);
  const known = billed.filter((r) => r.paid != null);
  const owed = known.filter((r) => r.revenue - r.paid > 0.005);
  const left = (a) => sum(a, (r) => r.revenue - r.paid);
  const unpaid = owed.filter((r) => !r.paid);
  const part = owed.filter((r) => r.paid);
  return {
    known: known.length,
    unknown: billed.length - known.length,
    received: sum(known, (r) => r.paid),
    outstanding: left(owed),
    unpaid: { n: unpaid.length, amount: left(unpaid) },
    part: { n: part.length, amount: left(part) },
  };
}

/* Work with costs but no billing yet: neither owed by a client nor a final loss. */
function unbilled(rows, rate) {
  const e = economics(
    rows.filter((r) => !r.revenue),
    rate,
  );
  return { n: e.n, cost: e.cost };
}

/* Platform fees grow with price, so they sit in the denominator. */
function priceFor(costBeforeFees, feeRate, target) {
  const keep = 1 - feeRate - target;
  return keep > 0.01 ? costBeforeFees / keep : null;
}

function group(rows, key, rate) {
  return [...groupBy(rows, key)].map(([name, rs]) => ({ name, rows: rs, ...economics(rs, rate) }));
}

function quote(rows, o) {
  const rs = rows.filter((r) => r.type === o.type);
  if (!rs.length) return null;
  const e = economics(rs, o.rate);
  const avgRevisions = sum(rs, (r) => r.revisions) / rs.length;
  if (!(o.units > 0)) return { problem: 'units' };
  if (!e.units) return { problem: 'history' };
  const base = e.costPerUnit * o.units;
  if (!(base > 0)) return { problem: 'costs' };
  const change = (o.revisions - avgRevisions) * o.hoursPerRevision * o.rate;
  /* Fewer revisions can only save time that was recorded. When the setting would remove all of
     it, the saving is not believable, so the price keeps the full time and says so. */
  const time = (e.time / e.units) * o.units;
  const kept = change < 0 && time + change <= 0;
  const extra = kept ? 0 : change;
  const cost = base + extra;
  return {
    kept,
    n: rs.length,
    avgRevisions,
    base,
    extra,
    cost,
    price: priceFor(cost, o.feeRate, o.target),
    pastPrice: e.pricePerUnit * o.units,
  };
}

/* What is left of a price after the platform fee and the cost. Below 0 the job loses money. */
const leftFrom = (price, fee, cost) => price - price * fee - cost;

/* What a set of projects would have earned on different terms, with the same work. */
function whatIf(rows, { price, maxRounds, hoursPerRound, direct, rate }) {
  return economics(
    rows.map((r) => ({
      ...r,
      revenue: r.revenue * (1 + price),
      platform_fee: direct ? 0 : r.platform_fee * (1 + price),
      hours: Math.max(0, r.hours - Math.max(0, r.revisions - maxRounds) * hoursPerRound),
    })),
    rate,
  );
}

function shiftMonth(m, by) {
  const n = +m.slice(0, 4) * 12 + +m.slice(5) - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

function campaign(rows, gross) {
  const spend = sum(rows, (r) => r.spend);
  const creative = sum(rows, (r) => r.creative_cost);
  const revenue = sum(rows, (r) => r.revenue);
  const impressions = sum(rows, (r) => r.impressions);
  const clicks = sum(rows, (r) => r.clicks);
  const invested = spend + creative;
  const profit = revenue * gross - invested;
  return {
    n: rows.length,
    spend,
    creative,
    revenue,
    impressions,
    clicks,
    invested,
    profit,
    roas: div(revenue, spend),
    fullRoas: div(revenue, invested),
    roi: div(profit, invested),
    ctr: div(clicks, impressions),
    breakEven: gross ? 1 / gross : null,
  };
}
function campaignsBy(rows, key, gross) {
  return [...groupBy(rows, key)].map(([name, rs]) => ({ name, rows: rs, ...campaign(rs, gross) }));
}

/* Budget planner.
     Each channel's sales follow k * spend^b, fitted through its actual spend and sales.
     b < 1 means each extra euro returns less than the last. b is an assumption, not measured.
     The best split equalises the marginal return across channels, within the allowed change,
     and stops spending where an extra euro would earn back less than a euro.
     Channels that spent money without a sale stay in: they cost money and are first to be cut.
     Creative costs and sales on channels without ad spend do not move with the budget. */
const fixedPart = (rows, spending, gross) => {
  const all = campaign(rows, gross);
  return (all.revenue - sum(spending, (c) => c.revenue)) * gross - all.creative;
};
function plan(rows, { gross, total, b, cap }) {
  const ch = campaignsBy(rows, 'channel', gross).filter((c) => c.spend > 0);
  if (!ch.some((c) => c.revenue > 0)) return null;
  const fixed = fixedPart(rows, ch, gross);
  const now = sum(ch, (c) => c.spend);
  const lim = ch.map((c) => [c.spend * (1 - cap), c.spend * (1 + cap)]);
  const min = sum(lim, (l) => l[0]);
  const max = sum(lim, (l) => l[1]);
  const at = (lam) =>
    ch.map((c, i) =>
      Math.min(
        lim[i][1],
        Math.max(lim[i][0], c.spend * ((b * gross * c.revenue) / c.spend / lam) ** (1 / (1 - b))),
      ),
    );
  let next;
  if (total <= min) next = ch.map((c) => (c.spend * total) / now);
  else {
    next = at(1);
    if (sum(next, (x) => x) > total) {
      let lo = 1;
      let hi = 1e9;
      for (let i = 0; i < 200; i++) {
        const m = Math.sqrt(lo * hi);
        if (sum(at(m), (x) => x) > total) lo = m;
        else hi = m;
      }
      next = at(hi);
    }
  }
  const sales = (c, s, e) => c.revenue * (s / c.spend) ** e;
  const profit = (spends, e) =>
    ch.reduce((t, c, i) => t + sales(c, spends[i], e) * gross - spends[i], 0) + fixed;
  const cur = ch.map((c) => c.spend);
  return {
    now,
    planned: sum(next, (x) => x),
    unspent: Math.max(0, total - sum(next, (x) => x)),
    capped: total > max,
    before: profit(cur, b),
    after: profit(next, b),
    gainIf: (e) => profit(next, e) - profit(cur, e),
    channels: ch.map((c, i) => ({
      name: c.name,
      now: c.spend,
      next: next[i],
      sales: sales(c, next[i], b),
      nextEuro: ((gross * b * c.revenue) / c.spend) * (next[i] / c.spend) ** (b - 1),
    })),
  };
}

function monthly(rows, rate) {
  return group(rows, 'month', rate).sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------- Findings: plain rules, each with its own arithmetic ---------- */
/* The gap between two margins as they are shown, so it matches the rounded figures. */
const points = (a, b) => {
  const n = Math.round(a * 100) - Math.round(b * 100);
  if (!n) return `${Math.max(0.1, Math.abs(a - b) * 100).toFixed(1)} points`;
  return `${n} point${n === 1 ? '' : 's'}`;
};

const returns = (c) => ({
  label: `Return, ${c.name}`,
  value: c.fullRoas.toFixed(1) + 'x',
  gap: c.roi < 0 ? 'Below break-even' : '',
  color: 'fees',
  bars: [
    ['Return', c.fullRoas.toFixed(1) + 'x', c.fullRoas],
    ['Break-even', c.breakEven.toFixed(1) + 'x', c.breakEven],
  ],
});

function findings(projects, campaigns, s) {
  const out = [];
  const eur = (n) => '€' + Math.round(n).toLocaleString('en-GB');
  const pct = (n) => Math.round(n * 100) + '%';
  if (projects.length) {
    const all = economics(projects, s.rate);
    const clients = group(projects, 'client', s.rate);
    /* unbilled work is reported on its own, so it cannot make a paying client look like a loss */
    group(
      projects.filter((p) => p.revenue > 0),
      'client',
      s.rate,
    )
      .filter((c) => c.revenue && c.margin < s.target)
      .sort((a, b) => a.margin - b.margin)
      .slice(0, 2)
      .forEach((c) => {
        const need = priceFor(c.cost - c.fees, c.feeRate, s.target);
        const up = need && need / c.revenue - 1;
        out.push({
          level: c.profit < 0 ? 'bad' : 'warn',
          view: 'clients',
          client: c.name,
          title:
            c.profit < 0
              ? `${c.name} loses money`
              : `${c.name} is below your ${pct(s.target)} target`,
          text:
            `${eur(c.revenue)} billed, ${eur(Math.abs(c.profit))} ${c.profit < 0 ? 'lost' : 'kept'} (${pct(Math.abs(c.margin))} of billing). ` +
            (need
              ? `Prices would need to rise ${Math.ceil(up * 100 - 1e-9)}% at the same workload to reach the target.`
              : 'No price reaches the target at this platform fee.'),
          figure: {
            label: `Margin, ${c.name}`,
            value: pc(c.margin),
            gap: `${points(s.target, c.margin)} below target`,
            color: 'kept',
            bars: [
              ['Now', pc(c.margin), c.margin],
              ['Target', pc(s.target), s.target],
            ],
          },
        });
      });
    const open = unbilled(projects, s.rate);
    if (open.cost > 0)
      out.push({
        level: 'warn',
        view: 'production',
        title: `${eur(open.cost)} of work is not billed yet`,
        text: `${open.n} project${open.n > 1 ? 's have' : ' has'} costs but no billing. The cost already lowers your profit, and becomes a loss only if the work is never billed.`,
        figure: {
          label: 'Work not billed',
          value: eur(open.cost),
          color: 'time',
          bars: [
            ['Cost of this work', eur(open.cost), open.cost],
            ['All costs', eur(all.cost), all.cost],
          ],
        },
      });
    const due = receivables(projects);
    if (due.outstanding > 0) {
      const say = [
        due.unpaid.n &&
          `${due.unpaid.n} project${due.unpaid.n > 1 ? 's are' : ' is'} unpaid (${eur(due.unpaid.amount)})`,
        due.part.n &&
          `${due.part.n} ${due.part.n > 1 ? 'are' : 'is'} part-paid (${eur(due.part.amount)} left)`,
      ].filter(Boolean);
      out.push({
        level: 'warn',
        view: 'production',
        title: `Clients still owe you ${eur(due.outstanding)}`,
        text:
          `${say.join(' and ')}. This is money owed to you, not a loss: it is already counted in billing and profit.` +
          (due.unknown
            ? ` ${due.unknown} billed project${due.unknown > 1 ? 's have' : ' has'} no payment recorded.`
            : ''),
        figure: {
          label: 'Still owed',
          value: eur(due.outstanding),
          color: 'free',
          bars: [
            ['Still owed', eur(due.outstanding), due.outstanding],
            ['Received', eur(due.received), due.received],
          ],
        },
      });
    }
    const few = projects.filter((p) => p.revisions <= 2);
    const many = projects.filter((p) => p.revisions >= 4);
    if (few.length >= 3 && many.length >= 3) {
      const a = economics(few, s.rate);
      const b = economics(many, s.rate);
      if (a.margin - b.margin > 0.05)
        out.push({
          level: 'warn',
          view: 'production',
          title: 'Heavy revisions go with thinner margins',
          text: `Projects with 4 or more rounds kept ${pct(b.margin)}; those with 2 or fewer kept ${pct(a.margin)}. Consider charging from round 3.`,
          figure: {
            label: 'Margin, 4 or more rounds',
            value: pc(b.margin),
            gap: `${points(a.margin, b.margin)} lower`,
            color: 'kept',
            bars: [
              ['4 or more rounds', pc(b.margin), b.margin],
              ['2 or fewer', pc(a.margin), a.margin],
            ],
          },
        });
    }
    const top = clients.slice().sort((a, b) => b.revenue - a.revenue)[0];
    if (clients.length > 1 && top.revenue / all.revenue > 0.3)
      out.push({
        level: 'warn',
        view: 'clients',
        title: `${top.name} is ${pct(top.revenue / all.revenue)} of revenue`,
        text: `Losing them would remove ${eur(top.revenue)} of billing and ${eur(top.profit)} of profit in this period.`,
        figure: {
          label: 'Share of billing',
          value: pc(top.revenue / all.revenue),
          color: 'free',
          bars: [
            [top.name, eur(top.revenue), top.revenue],
            ['All other clients', eur(all.revenue - top.revenue), all.revenue - top.revenue],
          ],
        },
      });
    if (all.revenue && all.fees / all.revenue > 0.05)
      out.push({
        level: 'info',
        view: 'production',
        title: `Platform fees took ${eur(all.fees)}`,
        text: `That is ${pct(all.fees / all.revenue)} of everything billed. Repeat clients moved to direct contracts, where platform terms allow it, avoid this cost.`,
        figure: {
          label: 'Platform fees',
          value: eur(all.fees),
          color: 'fees',
          bars: [
            ['Platform fees', pct(all.fees / all.revenue), all.fees],
            ['Everything billed', '100%', all.revenue],
          ],
        },
      });
  }
  if (campaigns.length) {
    const ch = campaignsBy(campaigns, 'channel', s.gross).sort((a, b) => b.roi - a.roi);
    const best = ch[0];
    const worst = ch[ch.length - 1];
    if (worst.roi < 0)
      out.push({
        level: 'bad',
        view: 'campaigns',
        title: `${worst.name} campaigns do not pay back`,
        text: `Return is ${worst.fullRoas.toFixed(1)}x after creative cost; break-even is ${worst.breakEven.toFixed(1)}x at a ${pct(s.gross)} product margin.`,
        figure: returns(worst),
      });
    if (best.roi > 0 && ch.length > 1)
      out.push({
        level: 'good',
        view: 'campaigns',
        title: `${best.name} returns the most`,
        text: `${best.fullRoas.toFixed(1)}x after creative cost. Raise budget in small steps, since returns usually fall as spend grows.`,
        figure: returns(best),
      });
  }
  const order = { bad: 0, warn: 1, good: 2, info: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/* ---------- Insights: one calculated sentence for each chart ---------- */
const eu = (n) => '€' + Math.round(Math.abs(n)).toLocaleString('en-GB');
const pc = (n) => (Math.round(n * 100) < 0 ? '−' : '') + Math.abs(Math.round(n * 100)) + '%';
const LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const longMonth = (m) => LONG[+m.slice(5) - 1];
const list = (a) =>
  a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

/* Straight-line fit with the correlation r. */
function fit(pts) {
  const n = pts.length;
  if (n < 2) return null;
  const mx = sum(pts, (p) => p.x) / n;
  const my = sum(pts, (p) => p.y) / n;
  const sxy = sum(pts, (p) => (p.x - mx) * (p.y - my));
  const sxx = sum(pts, (p) => (p.x - mx) ** 2);
  const syy = sum(pts, (p) => (p.y - my) ** 2);
  if (!sxx || !syy) return null;
  return { n, slope: sxy / sxx, at0: my - (sxy / sxx) * mx, r: sxy / Math.sqrt(sxx * syy) };
}

const insight = {
  split(projects, s) {
    const e = economics(projects, s.rate);
    if (!e.revenue || !e.cost) return '';
    const parts = [
      ['freelancers', e.freelancers],
      ['your own time', e.time],
      ['platform fees', e.fees],
      ['tools', e.tools],
    ].sort((a, b) => b[1] - a[1]);
    return `Of every €100 billed, €${Math.round((parts[0][1] / e.revenue) * 100)} goes to ${parts[0][0]} and €${Math.round((parts[1][1] / e.revenue) * 100)} to ${parts[1][0]}. Cutting ${parts[0][0]} by 10% would lift your margin from ${pc(e.margin)} to ${pc((e.profit + parts[0][1] * 0.1) / e.revenue)}.`;
  },
  months(projects, s) {
    const ms = monthly(projects, s.rate);
    if (ms.length < 2) return 'Add projects from at least two months to compare them.';
    const by = ms.slice().sort((a, b) => b.profit - a.profit);
    const hi = by[0];
    const lo = by[by.length - 1];
    const drag = lo.rows
      .map((r) => ({ r, e: economics([r], s.rate) }))
      .sort((a, b) => a.e.profit - b.e.profit)[0];
    return (
      `${longMonth(hi.name)} was your best month, with ${eu(hi.profit)} kept. ${longMonth(lo.name)} was the weakest: ${lo.profit < 0 ? `${eu(lo.profit)} lost` : `only ${eu(lo.profit)} kept`} from ${eu(lo.revenue)} billed` +
      (drag.e.profit < 0 ? `, because ${drag.r.project} lost ${eu(drag.e.profit)}.` : '.')
    );
  },
  clients(projects, s) {
    const cs = group(projects, 'client', s.rate).filter((c) => c.revenue);
    const all = economics(projects, s.rate);
    if (cs.length < 2) return 'Add a second client to compare them.';
    const low = cs.filter((c) => c.margin < s.target);
    const hours = sum(low, (c) => c.hours);
    const profit = sum(low, (c) => c.profit);
    if (!low.length) return `Every client meets your ${pc(s.target)} target.`;
    if (low.length === cs.length || all.profit <= 0 || !all.hours)
      return `${low.length} of ${cs.length} clients are below your ${pc(s.target)} target.`;
    return `${list(low.map((c) => c.name))} ${low.length > 1 ? 'are' : 'is'} below your ${pc(s.target)} target. Together they take ${pc(hours / all.hours)} of your hours and bring in ${profit < 0 ? `a loss of ${eu(profit)}` : `${pc(profit / all.profit)} of your profit`}.`;
  },
  share(projects, s) {
    const cs = group(projects, 'client', s.rate).sort((a, b) => b.profit - a.profit);
    const all = economics(projects, s.rate);
    if (cs.length < 3 || all.profit <= 0) return '';
    const two = cs.slice(0, 2);
    const p = sum(two, (c) => c.profit) / all.profit;
    return p >= 1
      ? `${two[0].name} and ${two[1].name} earn all of your profit. The other clients add nothing overall.`
      : `${two[0].name} and ${two[1].name} bring in ${pc(p)} of profit from ${pc(sum(two, (c) => c.revenue) / all.revenue)} of billing.`;
  },
  types(projects, s) {
    const ts = group(projects, 'type', s.rate)
      .filter((t) => t.revenue && t.hours)
      .sort((a, b) => b.earnedPerHour - a.earnedPerHour);
    if (ts.length < 2) return '';
    const a = ts[0];
    const b = ts[ts.length - 1];
    return `An hour on ${a.name} earns you ${eu(a.earnedPerHour)}. An hour on ${b.name} earns ${b.earnedPerHour < 0 ? 'a loss of ' : ''}${eu(b.earnedPerHour)}.`;
  },
  revisions(projects, s) {
    const pts = projects
      .filter((p) => p.revenue > 0)
      .map((p) => ({ x: p.revisions, y: economics([p], s.rate).margin }));
    const f = fit(pts);
    if (!f || f.n < 8) return 'There are too few projects to see a pattern. Add at least 8.';
    if (f.r > -0.3)
      return `There is no clear link between revisions and margin in these ${f.n} projects.`;
    const rounds = [...new Set(pts.map((p) => p.x))].sort((a, b) => a - b);
    const avg = (r) => {
      const q = pts.filter((p) => p.x === r);
      return sum(q, (p) => p.y) / q.length;
    };
    let last = null;
    for (const r of rounds) {
      if (avg(r) < s.target) break;
      last = r;
    }
    return (
      `Each extra round goes with about ${Math.round(-f.slope * 100)} points less margin (${f.n} projects, correlation ${f.r.toFixed(1).replace('-', '−')}). ` +
      (last == null
        ? `On average, no number of rounds reaches your ${pc(s.target)} target.`
        : `On average, projects reach your ${pc(s.target)} target only up to ${last} round${last === 1 ? '' : 's'}.`)
    );
  },
  campaigns(rows, key, s) {
    const g = campaignsBy(rows, key, s.gross)
      .filter((c) => c.invested > 0)
      .sort((a, b) => b.roi - a.roi);
    if (!g.length) return '';
    const best = g[0];
    const lose = g.filter((c) => c.profit < 0).sort((a, b) => a.profit - b.profit)[0];
    const per = (c) => ((c.revenue * s.gross) / c.invested).toFixed(2);
    return (
      `Each €1 put into ${best.name} came back as €${per(best)} after product costs. ` +
      (lose
        ? `${lose.name} returned €${per(lose)}, so it lost ${eu(lose.profit)}. It needed ${eu(lose.invested * lose.breakEven - lose.revenue)} more in sales to break even.`
        : g.length > 1
          ? `Even the weakest, ${g[g.length - 1].name}, returned €${per(g[g.length - 1])}.`
          : '')
    );
  },
};

/* Expected profit at different totals: the suggested split against the past split simply scaled. */
function budgetCurve(rows, o) {
  const ch = campaignsBy(rows, 'channel', o.gross).filter((c) => c.spend > 0);
  if (!ch.some((c) => c.revenue > 0)) return null;
  const now = sum(ch, (c) => c.spend);
  const fixed = fixedPart(rows, ch, o.gross);
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const total = now * (1 - o.cap + (i / 24) * 2 * o.cap);
    const k = total / now;
    pts.push({
      total,
      best: plan(rows, { ...o, total }).after,
      past: sum(ch, (c) => c.revenue) * k ** o.b * o.gross - total + fixed,
    });
  }
  const peak = pts.reduce((a, b) => (b.best > a.best + 0.5 ? b : a));
  const last = pts[pts.length - 1];
  const same = plan(rows, { ...o, total: now });
  const gain = same.after - same.before;
  const less = same.unspent > 1;
  const text =
    (gain > 1
      ? less
        ? `Spending ${eu(same.planned)} instead of ${eu(now)}${ch.length > 1 ? ', split as suggested,' : ''} adds about ${eu(gain)}.`
        : `At the same ${eu(now)}, the new split adds about ${eu(gain)}.`
      : ch.length > 1
        ? 'The past split is already close to the best one.'
        : 'This brand uses one channel, so there is no money to move between channels.') +
    ' ' +
    (peak === last
      ? `Profit is still rising at ${eu(last.total)}, so a larger budget may pay if the brand can fund it.`
      : less
        ? 'Spending more than that is expected to add no profit.'
        : `Beyond about ${eu(peak.total)}, extra spend adds no profit.`);
  return { pts, now, peak, text };
}

/* Quick answers: calculated, so they work without AI. */
function answer(kind, projects, campaigns, s) {
  const eur = (n) => '€' + Math.round(Math.abs(n)).toLocaleString('en-GB');
  const pct = (n) => Math.round(n * 100) + '%';
  if (kind === 'price') {
    const list = group(projects, 'client', s.rate)
      .filter((c) => c.revenue)
      .map((c) => ({ c, need: priceFor(c.cost - c.fees, c.feeRate, s.target) }))
      .filter((x) => x.need && x.need > x.c.revenue)
      .sort((a, b) => b.need - b.c.revenue - (a.need - a.c.revenue));
    if (!list.length)
      return {
        text: projects.length
          ? `No client needs a rise. All of them meet your ${pct(s.target)} target.`
          : 'There are no projects in this period.',
      };
    const { c, need } = list[0];
    const up = Math.ceil((need / c.revenue - 1) * 100 - 1e-9);
    return {
      client: c.name,
      text:
        `Start with ${c.name}. You billed ${eur(c.revenue)} and ${c.profit < 0 ? 'lost' : 'kept'} ${eur(c.profit)}. The same work would need ${eur(need)}, a rise of ${up}%, to reach ${pct(s.target)}. That is the largest gap in euros of any client.` +
        (up > 30
          ? ' A rise that large is hard to win in one step, so combine a smaller one with fewer revision rounds.'
          : ''),
    };
  }
  if (kind === 'budget') {
    const plans = [...new Set(campaigns.map((c) => c.client))]
      .map((name) => {
        const rows = campaigns.filter((c) => c.client === name);
        return {
          name,
          r: plan(rows, { gross: s.gross, total: sum(rows, (c) => c.spend), b: 0.7, cap: 0.4 }),
        };
      })
      .filter((x) => x.r && x.r.channels.length > 1)
      .sort((a, b) => b.r.after - b.r.before - (a.r.after - a.r.before));
    if (!plans.length || plans[0].r.after - plans[0].r.before < 1)
      return {
        text: 'No clear move. A brand needs campaigns on at least two channels with different results before a shift can be suggested.',
      };
    const { name, r } = plans[0];
    const ch = r.channels.slice().sort((a, b) => a.next - a.now - (b.next - b.now));
    const from = ch[0];
    const to = ch[ch.length - 1];
    const none = r.channels.filter((c) => !c.sales).map((c) => c.name);
    const more = to.next - to.now > 1;
    return {
      budget: name,
      text:
        `${name} has the most to gain. Cut ${from.name} from ${eur(from.now)} to ${eur(from.next)}` +
        (more
          ? ` and raise ${to.name} from ${eur(to.now)} to ${eur(to.next)}.`
          : ' and keep the rest unspent.') +
        ` Estimated gain: ${eur(r.after - r.before)} in profit for the brand. This assumes returns fall moderately as spend grows, so test a small shift first.` +
        (none.length
          ? ` ${list(none)} had no recorded sales, so check the tracking there first.`
          : ''),
    };
  }
  const e = economics(projects, s.rate);
  if (!e.revenue) return { text: 'There is no billing in this period.' };
  const parts = [
    ['Freelancers', e.freelancers],
    ['Your own time', e.time],
    ['Platform fees', e.fees],
    ['Tools', e.tools],
  ].sort((a, b) => b[1] - a[1]);
  const capped = whatIf(projects, {
    price: 0,
    maxRounds: 2,
    hoursPerRound: 3,
    direct: false,
    rate: s.rate,
  });
  const noFees = whatIf(projects, {
    price: 0,
    maxRounds: 1e9,
    hoursPerRound: 0,
    direct: true,
    rate: s.rate,
  });
  return {
    text: `Your largest cost is ${parts[0][0].toLowerCase()}, at ${pct(parts[0][1] / e.revenue)} of billing, followed by ${parts[1][0].toLowerCase()} at ${pct(parts[1][1] / e.revenue)}. Two costs may be avoidable: platform fees are worth ${eur(noFees.profit - e.profit)}, and work beyond 2 revision rounds about ${eur(capped.profit - e.profit)}, at 3 hours a round.`,
  };
}

/* Totals only: no project or campaign names leave the browser. */
function summary(projects, campaigns, s) {
  const r = (n, d = 0) => (n == null ? null : Number(n.toFixed(d)));
  const e = (x) => ({
    projects: x.n,
    revenue: r(x.revenue),
    freelancers: r(x.freelancers),
    tools: r(x.tools),
    platformFees: r(x.fees),
    ownerHours: r(x.hours),
    ownerTimeCost: r(x.time),
    profit: r(x.profit),
    marginPct: r(x.margin == null ? null : x.margin * 100, 1),
    earnedPerHour: r(x.earnedPerHour, 1),
  });
  const due = receivables(projects);
  const open = unbilled(projects, s.rate);
  const c = (x) => ({
    campaigns: x.n,
    spend: r(x.spend),
    creativeCost: r(x.creative),
    revenue: r(x.revenue),
    roasOnSpend: r(x.roas, 2),
    returnAfterCreative: r(x.fullRoas, 2),
    profit: r(x.profit),
    roiPct: r(x.roi == null ? null : x.roi * 100, 1),
  });
  return {
    currency: 'EUR',
    settings: {
      ownerHourlyRate: s.rate,
      targetMarginPct: s.target * 100,
      productGrossMarginPct: s.gross * 100,
    },
    studio: e(economics(projects, s.rate)),
    ...(due.known
      ? {
          payments: {
            received: r(due.received),
            stillOwed: r(due.outstanding),
            unpaidProjects: due.unpaid.n,
            partPaidProjects: due.part.n,
            projectsWithoutPaymentRecord: due.unknown,
          },
        }
      : {}),
    ...(open.cost > 0 ? { workNotBilledYet: { projects: open.n, cost: r(open.cost) } } : {}),
    clients: group(projects, 'client', s.rate).map((x) => ({ name: x.name, ...e(x) })),
    types: group(projects, 'type', s.rate).map((x) => ({
      name: x.name,
      units: x.units,
      costPerUnit: r(x.costPerUnit),
      pricePerUnit: r(x.pricePerUnit),
      ...e(x),
    })),
    months: monthly(projects, s.rate).map((x) => ({
      month: x.name,
      revenue: r(x.revenue),
      profit: r(x.profit),
    })),
    channels: campaignsBy(campaigns, 'channel', s.gross).map((x) => ({ name: x.name, ...c(x) })),
    brands: campaignsBy(campaigns, 'client', s.gross).map((x) => ({ name: x.name, ...c(x) })),
  };
}

export {
  receivables,
  unbilled,
  leftFrom,
  points,
  check,
  OPTIONAL,
  PROJECT_COLS,
  CAMPAIGN_COLS,
  TEXT,
  parse,
  readRow,
  clean,
  toCsv,
  plan,
  toNumber,
  economics,
  group,
  priceFor,
  quote,
  whatIf,
  shiftMonth,
  answer,
  insight,
  fit,
  budgetCurve,
  campaign,
  campaignsBy,
  monthly,
  findings,
  summary,
};
