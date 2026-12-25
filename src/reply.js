/* Answers written questions from the records, without AI. It looks for a figure, the names in the
   question and a way to compare them, then calculates. What it cannot place it says, so a question
   is never answered as if a word had not been there. */
import * as E from './engine.js';
import { eur, mon, pct, x1 } from './format.js';

const MONTH_WORDS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const plain = (n) => n.toLocaleString('en-GB', { maximumFractionDigits: 1 });
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const words = (t) =>
  t
    .toLowerCase()
    .normalize('NFC')
    .match(/[\p{L}\p{N}]+/gu) || [];
const stem = (w) => (w.length > 3 && !w.endsWith('ss') ? w.replace(/s$/, '') : w);
const stems = (t) => words(t).map(stem);

/* Checked in order: the first match names the figure. `on` is the kind of record it comes from. */
const METRICS = [
  ['perHour', 'Earned per hour', 'projects', /\b(per|an|each) hour\b|\bhourly\b/, eur],
  ['owed', 'Still owed', 'projects', /\b(owe[sd]?|unpaid|outstanding|paid|payments?)\b/, eur],
  ['return', 'Return', 'campaigns', /\b(returns?|returned|roas|roi|pays? back|payback)\b/, x1],
  ['spend', 'Ad spend', 'campaigns', /\b(ad|ads) (spend|spent|budget|cost)|\bspen[dt]\b/, eur],
  ['sales', 'Sales', 'campaigns', /\b(sales|sold|sell|sells)\b/, eur],
  ['margin', 'Margin', 'projects', /\bmargins?\b/, pct],
  ['freelancers', 'Freelancer cost', 'projects', /\bfreelancers?\b/, eur],
  ['fees', 'Platform fees', 'projects', /\b(fees?|platforms?)\b/, eur],
  ['tools', 'Tool cost', 'projects', /\b(tools?|software)\b/, eur],
  [
    'revisions',
    'Revision rounds per project',
    'projects',
    /\b(revisions?|rounds?)\b/,
    (n) => n.toFixed(1),
  ],
  ['cost', 'Cost', 'projects', /\b(costs?|expenses?|expensive)\b/, eur],
  ['price', 'Average price per unit', 'projects', /\bprices?\b/, eur],
  [
    'profit',
    'Profit',
    '',
    /\b(profits?|profitable|kept|keep|los[ste]\w*|loss\w*|earn\w*|money)\b/,
    eur,
  ],
  ['clicks', 'Clicks', 'campaigns', /\bclick(s|ed)?\b/, plain],
  ['views', 'Impressions', 'campaigns', /\b(impressions?|views?)\b/, plain],
  ['units', 'Units delivered', 'projects', /\bunits?\b/, plain],
  ['hours', 'Hours', 'projects', /\b(hours?|time)\b/, (n) => plain(n) + ' h'],
  ['revenue', 'Billed', 'projects', /\b(revenue|bill\w*|income|turnover)\b/, eur],
];
const DIMS = [
  ['client', /\b(clients?|brands?|customers?)\b/],
  ['type', /\b(types?|deliverables?|kinds?|services?|formats?)\b/],
  ['channel', /\bchannels?\b/],
  ['month', /\b(months?|monthly)\b/],
  ['project', /\b(projects?|jobs?)\b/],
  ['campaign', /\bcampaigns?\b/],
];
/* Words that only introduce another figure: "spent on tools" is about tools, not ad spend. */
const GIVES_WAY = {
  spend: ['hours', 'freelancers', 'fees', 'tools'],
  owed: ['hours', 'freelancers', 'fees', 'tools'],
  cost: ['spend', 'freelancers', 'fees', 'tools'],
  hours: ['perHour'],
};
const LOW =
  /\b(lowest|least|worst|weakest|smallest|fewest|cheapest|slowest|bottom|los[et]|loses|losing|loss|losses|unprofitable)\b/;
const RANK =
  /\b(best|most|highest|top|bottom|biggest|largest|greatest|which|who|rank|compare|by|each|every|strongest)\b/;
const AVERAGE = /\b(average|mean|typical)\b/;
const COUNT = /\b(how many|number of)\b/;
const REFUSE = [
  [
    /\b(predict|forecast|expect(ed)?|will|future|next)\b/,
    'Your records only cover work already done, so they cannot answer questions about the future.',
  ],
  [
    /\b(if|suppose)\b/,
    'To test a change, open a client and try a new price or fewer rounds, or use the Budget page.',
  ],
  [
    /\b(except|excluding|without|not|other than|apart from)\b|n['’]t\b/,
    'Questions that leave something out cannot be answered here. Ask for the ranking instead.',
  ],
  [
    /\b(above|below|over|under|more than|less than|fewer than|at least|between|since|before|after|until)\b/,
    'Limits and date ranges cannot be used in a question. Ask for the ranking, or change the period above.',
  ],
  [
    /\b(today|yesterday|week|quarter|year|(this|last|previous|current) month|recent(ly)?)\b/,
    'Name the month, such as June, or change the period above.',
  ],
  [/\b(tax|taxes|vat)\b/, 'Tax and VAT are not in your records.'],
];
const SMALL = new Set(
  `a about across ad ads all an and any are as at be best biggest by can compare compared comparison did
  do does doing each earn euro euros every figure for from gave get give go going greatest had has have
  highest how i in is it its largest least list lot lowest made make many me money month most much my
  number of on one or our per please rank ranking recorded result show smallest strongest studio tell than
  that the their them there these they this to top total us versus vs was we weakest went were what when
  which who whose why with worst you your am so far overall altogether average mean fewest cheapest
  good well bad badly better worse perform performing performance performed work worked working high low
  should could would can see win won winning pay pays paying
  take takes took need needs needed valuable worth worthwhile generate generated produce produced drop
  continue important summary overview business comes creative average typical share percent percentage
  deliver delivered deliver too focus rate rates break even
  come came bring brought brings put into out up down more less really actually hi hello hey`
    .split(/\s+/)
    .map(stem),
);

const TRY =
  'Try “Which client has the highest margin?”, “How much did we bill in June?” or “Compare the return on TikTok and Instagram”.';

const ONE = `Ask about one figure at a time. ${TRY}`;

/* Names in the question: a full name always counts, a single word only if no other name has it. */
function find(question, names, text = (n) => n) {
  const asked = stems(question);
  const line = ` ${asked.join(' ')} `;
  const own = names.map((n) => stems(text(n)));
  const count = new Map();
  own.forEach((ws) => new Set(ws).forEach((w) => count.set(w, (count.get(w) || 0) + 1)));
  const isTopic = (w) =>
    SMALL.has(w) || [...METRICS.map((m) => m[3]), ...DIMS.map((d) => d[1])].some((r) => r.test(w));
  const used = new Set();
  const hits = names.filter((_, i) => {
    const ws = own[i];
    if (!ws.length) return false;
    const whole = line.includes(` ${ws.join(' ')} `);
    const single = ws.filter((w) => count.get(w) === 1 && !isTopic(w) && asked.includes(w));
    if (!whole && !single.length) return false;
    ws.forEach((w) => used.add(w));
    return true;
  });
  return { hits, used };
}

function findMonths(question, months) {
  const used = new Set();
  const asked = words(question);
  const wanted = asked.flatMap((w, i) => {
    const m = MONTH_WORDS.indexOf(w.slice(0, 3));
    const full = new Date(Date.UTC(2020, Math.max(m, 0))).toLocaleString('en-GB', {
      month: 'long',
      timeZone: 'UTC',
    });
    const isMonth = m >= 0 && (w.length === 3 || w === 'sept' || w === full.toLowerCase());
    /* "may" is also a verb: it counts after "in" or "for", or before a year */
    if (!isMonth) return [];
    const year = /^(20)?\d\d$/.test(asked[i + 1] || '') ? asked[i + 1].slice(-2) : '';
    if (w === 'may' && !year && !/^(in|for|of|and|vs|with|from)$/.test(asked[i - 1] || ''))
      return [];
    used.add(stem(w));
    if (year) used.add(asked[i + 1]);
    return [{ month: String(m + 1).padStart(2, '0'), year, said: w[0].toUpperCase() + w.slice(1) }];
  });
  const iso = question.match(/\b20\d\d-\d\d\b/g) || [];
  iso.forEach((m) => m.split('-').forEach((w) => used.add(w)));
  const hits = months.filter(
    (m) =>
      iso.includes(m) ||
      wanted.some((w) => m.slice(5) === w.month && (!w.year || m.slice(2, 4) === w.year)),
  );
  const missing = wanted
    .filter(
      (w) => !hits.some((m) => m.slice(5) === w.month && (!w.year || m.slice(2, 4) === w.year)),
    )
    .map((w) => w.said + (w.year ? ' ' + w.year : ''));
  return { hits, used, missing: [...missing, ...iso.filter((m) => !months.includes(m))] };
}

function measure(key, on, rows, s) {
  if (on === 'campaigns') {
    const c = E.campaign(rows, s.gross);
    return {
      spend: c.spend,
      sales: c.revenue,
      return: c.fullRoas,
      profit: c.profit,
      clicks: c.clicks,
      views: c.impressions,
    }[key];
  }
  const e = E.economics(rows, s.rate);
  const due = key === 'owed' ? E.receivables(rows) : null;
  return {
    profit: e.profit,
    margin: e.margin,
    perHour: e.earnedPerHour,
    revenue: e.revenue,
    hours: e.hours,
    units: e.units,
    freelancers: e.freelancers,
    fees: e.fees,
    tools: e.tools,
    cost: e.cost,
    price: e.pricePerUnit,
    revisions: rows.length ? rows.reduce((t, r) => t + r.revisions, 0) / rows.length : null,
    owed: due && (due.known ? due.outstanding : null),
  }[key];
}

const none = (text) => ({ text, found: false });

export function reply(question, projects, campaigns, s) {
  let q = question
    .toLowerCase()
    .normalize('NFC')
    .replace(/['’]s\b/g, '');
  if (/\b(which|what) platforms?\b/.test(q) && /\bfees?\b/.test(q))
    return none(`The platform’s name is not recorded, only its fee. ${TRY}`);
  /* "Which platform works best?" is about ad channels; a platform fee is not. */
  if (!/\bfees?\b/.test(q)) q = q.replace(/\bplatform(s?)\b/g, 'channel$1');
  /* Everyday phrases for a figure or a grouping. */
  q = q
    .replace(/\bhow long\b/, 'average hours')
    .replace(/\bcosting (me |us )?money\b/, 'losing money')
    .replace(/\bpays? (me |us )?(the )?(most|least)\b/, 'billed $3')
    .replace(/^who\b(?!.*\b(client|customer|brand)s?\b)/, 'which client')
    .replace(/^where (am i|are we|do i|do we)\b/, 'which clients are');
  const limit = q.match(/\b(?:top|best|worst|bottom) (\d+|two|three|four|five|ten)\b/)?.[1];
  if (limit) q = q.replace(new RegExp(`\\b${limit}\\b`), '');
  const most =
    { two: 2, three: 3, four: 4, five: 5, ten: 10 }[limit] || Math.max(1, Number(limit) || 6);
  const all = [...projects, ...campaigns];
  if (!all.length) return none('There are no records in this period.');

  const uniq = (rows, k) => [...new Set(rows.map((r) => r[k]))];
  const picks = {
    client: find(q, uniq(all, 'client')),
    type: find(q, uniq(projects, 'type')),
    channel: find(q, uniq(campaigns, 'channel')),
    project: { hits: [], used: new Set() },
    campaign: { hits: [], used: new Set() },
    month: findMonths(q, uniq(all, 'month').sort()),
  };
  /* A project is often named like its type, so only its full name counts. */
  const line = ` ${stems(q).join(' ')} `;
  const saysCampaign = /\bcampaigns?\b/.test(q);
  for (const [k, rows] of [
    ['project', projects],
    ['campaign', campaigns],
  ]) {
    picks[k].hits = uniq(rows, k).filter((n) => {
      const ws = stems(n);
      return ws.length > 1 && line.includes(` ${ws.join(' ')} `);
    });
    picks[k].hits.forEach((n) => stems(n).forEach((w) => picks[k].used.add(w)));
  }
  /* One name can be a project, a campaign and nearly a type. The word beside it decides; without
     one, a type wins over a project and a project over a campaign. */
  if (saysCampaign && picks.campaign.hits.length) picks.project.hits = [];
  else if (picks.project.hits.length) picks.campaign.hits = [];
  const types = new Set(picks.type.hits.map((n) => stems(n).join(' ')));
  if (!/\bprojects?\b/.test(q))
    picks.project.hits = picks.project.hits.filter((n) => !types.has(stems(n).join(' ')));
  if (picks.project.hits.length || picks.campaign.hits.length) picks.type.hits = [];

  const named = new Set(Object.values(picks).flatMap((p) => [...p.used]));
  /* What is left once names are taken out decides the figure, so "Nordlys Audio" is no topic. */
  const rest = words(q)
    .filter((w) => !named.has(stem(w)))
    .join(' ');

  for (const [test, why] of REFUSE)
    if (test.test(rest) || test.test(q)) return none(`${why} ${TRY}`);
  if (picks.month.missing.length)
    return none(`There are no records for ${picks.month.missing.join(' or ')} in this period.`);

  let figures = METRICS.filter((m) => m[3].test(rest));
  const has = (k) => figures.some((m) => m[0] === k);
  figures = figures.filter(
    (m) =>
      !GIVES_WAY[m[0]]?.some(has) &&
      !(m[0] === 'profit' && figures.length > 1 && !/\bprofit/.test(rest)),
  );
  if (has('revisions') && has('hours'))
    return none(`Hours are recorded for a whole project, not for each round. ${TRY}`);
  let metric = figures[0];
  const asksDim = DIMS.find((d) => d[1].test(rest))?.[0];
  const several = Object.keys(picks).find((k) => picks[k].hits.length > 1);
  const filtered = Object.keys(picks).filter((k) => picks[k].hits.length);
  const unknown = words(rest).filter(
    (w) =>
      !SMALL.has(stem(w)) &&
      ![...METRICS.map((m) => m[3]), ...DIMS.map((d) => d[1]), LOW, RANK].some((r) => r.test(w)) &&
      !/^(budgets?|raise|increase|hurt\w*|move|shift|charge|reduce)$/.test(w),
  );
  if (unknown.length)
    return none(
      `“${unknown.slice(0, 3).join('”, “')}” ${unknown.length > 1 ? 'are' : 'is'} not a name or figure in your records for this period. ${TRY}`,
    );

  if (/\bbreak even\b/.test(rest) && !figures.length)
    return {
      text: `A campaign breaks even at a return of ${x1(1 / s.gross)}, because ${pct(s.gross)} of each sale is left after product costs. Change that share under Assumptions.`,
    };
  if (!filtered.length) {
    if (/\b(raise|increase|charge)\b/.test(rest)) return E.answer('price', projects, campaigns, s);
    if (/\b(move|shift)\b|\bbudgets?\b/.test(rest))
      return E.answer('budget', projects, campaigns, s);
    const link = figures.every((m) => ['revisions', 'margin', 'profit'].includes(m[0]));
    if (has('revisions') && link && !asksDim && !RANK.test(rest) && !COUNT.test(rest))
      return { text: E.insight.revisions(projects, s) };
    if (/\b(hurt\w*|reduce)\b/.test(rest) || (/\bwhy\b/.test(rest) && metric))
      return E.answer('margin', projects, campaigns, s);
  }
  if (/\b(raise|increase|charge|move|shift|hurt\w*|reduce)\b/.test(rest))
    return none(`Open the client’s page or the Budget page to test that change. ${TRY}`);

  if (figures.length > 1) return none(ONE);

  /* “average per project” is one figure, not a list of projects */
  const perRecord = AVERAGE.test(rest) && ['project', 'campaign'].includes(asksDim);
  const dim = several || (filtered.includes(asksDim) || perRecord ? null : asksDim);
  const ads =
    metric?.[2] === 'campaigns' ||
    picks.channel.hits.length ||
    picks.campaign.hits.length ||
    ['channel', 'campaign'].includes(dim);
  if (
    !metric &&
    !filtered.length &&
    !COUNT.test(rest) &&
    !(dim && RANK.test(rest)) &&
    !/\b(summary|overview|business|studio)\b/.test(rest)
  )
    return none(`Name a figure, such as profit, margin or ad spend. ${TRY}`);
  if (!metric) metric = METRICS.find((m) => m[0] === (ads ? 'return' : 'profit'));
  const on = ads ? 'campaigns' : 'projects';
  if (ads && metric[0] === 'revenue') metric = METRICS.find((m) => m[0] === 'sales');
  if (metric[2] && metric[2] !== on)
    return none(
      `${metric[1]} is recorded for ${metric[2]}, not for ${ads ? 'channels or campaigns' : 'projects'}. ${TRY}`,
    );
  if (ads ? picks.type.hits.length || picks.project.hits.length || dim === 'type' : false)
    return none(`Campaigns are not linked to project types, so these cannot be combined. ${TRY}`);

  let rows = ads ? campaigns : projects;
  for (const k of filtered) rows = rows.filter((r) => picks[k].hits.includes(r[k]));
  const label = (k, n) => (k === 'month' ? mon(n) : n);
  const scope = filtered
    .filter((k) => k !== dim)
    .map((k) => picks[k].hits.map((n) => label(k, n)).join(', '))
    .join(', ');
  const one = ads ? 'campaign' : 'project';
  if (!rows.length) return none(`There are no ${one}s for ${scope || 'that'} in this period.`);

  const [key, title, , , show] = metric;
  const adds = !['margin', 'perHour', 'price', 'revisions', 'return'].includes(key);
  const average = adds && AVERAGE.test(rest);
  const share = /\b(share|percent|percentage)\b/.test(rest) && key !== 'margin';
  if (share && (!adds || average || key === 'owed' || !filtered.length || dim))
    return none(
      'Ask for a share with one name, such as “What percentage of billing comes from” and a client.',
    );
  const base = ads && key === 'profit' ? 'Campaign profit' : title;
  const name = average ? `Average ${base.toLowerCase()} per ${one}` : base;
  const value = (rs) => {
    const x = measure(key, on, rs, s);
    return average && x != null ? x / rs.length : x;
  };
  const client = picks.client.hits.length === 1 ? { client: picks.client.hits[0] } : {};

  if (COUNT.test(rest) && !['hours', 'clicks', 'views', 'units'].includes(key)) {
    const what = asksDim && !['project', 'campaign'].includes(asksDim) ? asksDim : one;
    if (asksDim === 'campaign' && !ads)
      return { text: `${plural(campaigns.length, 'campaign')} in this period.` };
    if (/\b(revisions?|rounds?)\b/.test(rest))
      return {
        ...client,
        text: `${scope || 'All projects'}: ${plural(
          rows.reduce((t, r) => t + r.revisions, 0),
          'revision round',
        )} across ${plural(rows.length, 'project')}.`,
      };
    const n =
      what === one
        ? rows.length
        : uniq(what === 'client' && !filtered.length ? all : rows, what).length;
    return { ...client, text: `${scope ? scope + ': ' : ''}${plural(n, what)} in this period.` };
  }

  if (dim) {
    const list = uniq(rows, dim).map((n) => {
      const rs = rows.filter((r) => r[dim] === n);
      return { n, v: value(rs) };
    });
    const low =
      LOW.test(rest) && !(key === 'profit' && /\bmost\b/.test(rest) && !/\blos/.test(rest));
    const good = list.filter((x) => x.v != null).sort((a, b) => (low ? a.v - b.v : b.v - a.v));
    if (!good.length)
      return none(
        key === 'owed'
          ? 'No payments are recorded, so what is owed is not known. Add them under Data, in “Received so far”.'
          : `${name} cannot be calculated for these records.`,
      );
    const missing = picks[dim].hits.filter((n) => !rows.some((r) => r[dim] === n));
    const top = several ? good : good.slice(0, most);
    if (key === 'profit' && /\b(los|unprofitable)/.test(rest) && !several) {
      const lost = good.filter((x) => x.v < 0);
      return {
        ...(dim === 'client' && !ads && lost[0] ? { client: lost[0].n } : {}),
        text: lost.length
          ? `${lost.length} of ${plural(good.length, dim)} lost money: ${lost.map((x) => `${label(dim, x.n)} ${show(x.v)}`).join('; ')}.`
          : `No ${dim} lost money${scope ? ' for ' + scope : ''}.`,
      };
    }
    return {
      ...(dim === 'client' && !ads && good[0] ? { client: good[0].n } : client),
      text:
        `${name} by ${dim}${scope ? ' for ' + scope : ''}, ${low ? 'lowest' : 'highest'} first: ` +
        top.map((x) => `${label(dim, x.n)} ${show(x.v)}`).join('; ') +
        '.' +
        (good.length > top.length ? ` ${good.length - top.length} more not shown.` : '') +
        (missing.length
          ? ` No ${one}s for ${missing.map((n) => label(dim, n)).join(', ')} in this selection.`
          : '') +
        (key === 'return' ? ` Break-even is ${x1(1 / s.gross)}.` : ''),
    };
  }

  const v = value(rows);
  if (share) {
    const total = measure(key, on, ads ? campaigns : projects, s);
    if (!(total > 0) || v < 0) return none(`That share cannot be calculated. ${TRY}`);
    const what = key === 'revenue' ? 'all billing' : 'all ' + base.toLowerCase();
    return {
      ...client,
      text: `${scope}: ${pct(v / total)} of ${what}, ${show(v)} of ${show(total)}.`,
    };
  }
  const head = scope || (ads ? 'All campaigns' : 'All projects');
  if (key === 'owed') {
    const d = E.receivables(rows);
    if (!d.known)
      return none(
        `${head}: no payments are recorded, so what is owed is not known. Add them under Data, in “Received so far”.`,
      );
    return {
      ...client,
      text:
        `${head}: ${eur(d.outstanding)} is still owed and ${eur(d.received)} has been received.` +
        (d.unknown ? ` ${plural(d.unknown, 'project')} without a payment record not counted.` : ''),
    };
  }
  if (v == null)
    return none(`${head}: ${name.toLowerCase()} cannot be calculated from these records.`);
  if (ads) {
    const c = E.campaign(rows, s.gross);
    return {
      text: `${head}: ${name.toLowerCase()} ${show(v)}. Across ${plural(c.n, 'campaign')}, ${eur(c.invested)} went into ads and creative and brought ${eur(c.revenue)} in sales, a return of ${x1(c.fullRoas)} against a break-even of ${x1(c.breakEven)}.`,
    };
  }
  const e = E.economics(rows, s.rate);
  const costs = [
    ['freelancers', e.freelancers],
    ['your own time', e.time],
    ['platform fees', e.fees],
    ['tools', e.tools],
  ]
    .filter((c) => c[1] > 0)
    .sort((a, b) => b[1] - a[1]);
  return {
    ...client,
    text:
      `${head}: ${name.toLowerCase()} ${show(v)}. ${plural(e.n, 'project')} billed ${eur(e.revenue)} and cost ${eur(e.cost)}, leaving ${eur(e.profit)}${e.margin == null ? '' : `, or ${pct(e.margin)} of billing`}.` +
      (costs.length ? ` The largest cost was ${costs[0][0]}, ${eur(costs[0][1])}.` : ''),
  };
}
