import * as E from './engine.js';
import { esc, eur, mon, pct, x1 } from './format.js';
import { state } from './state.js';

const PARTS = [
  ['kept', 'Kept as profit', 'profit'],
  ['free', 'Freelancers', 'freelancers'],
  ['fees', 'Platform fees', 'fees'],
  ['tools', 'Tools', 'tools'],
  ['time', 'Your own time', 'time'],
];

/* One thin bar per table row: a billed amount cut into its parts. */
export function strip(e) {
  const whole = Math.max(e.revenue, e.cost) || 1;
  return `<div class="strip" role="img" aria-label="${esc(PARTS.map(([, n, k]) => `${n} ${eur(e[k])}`).join(', '))}">${PARTS.filter(
    ([, , k]) => e[k] > 0,
  )
    .map(
      ([c, n, k]) =>
        `<div class="clip k-${c}" style="flex:${e[k] / whole} 1 0" data-tip="${esc(partTip(e, n, k))}"></div>`,
    )
    .join('')}</div>`;
}

const partTip = (e, n, k) =>
  `${n}\n${eur(e[k])}, ${e.revenue ? pct(e[k] / e.revenue) + ' of billing' : 'nothing billed'}`;

/* The same parts as a row of windows. The height of the colour shows the share. */
export function flow(e) {
  const top = Math.max(...PARTS.map(([, , k]) => e[k])) || 1;
  return `<div class="flow">${PARTS.map(
    ([c, n, k]) =>
      `<div style="--c:var(--${c});--s:${Math.max(0, e[k]) / top}" data-tip="${esc(partTip(e, n, k))}"><span>${k === 'profit' && e[k] < 0 ? 'Lost' : n}</span><strong>${eur(e[k])}</strong><small>${e.revenue ? pct(e[k] / e.revenue) : ''}</small><i></i></div>`,
  ).join('')}</div>`;
}

/* An outlined window: what it shows, the figure that matters, then the chart. */
export const frame = (label, value, side, art) =>
  `<div class="frame"><div class="head"><p><span>${label}</span><strong>${value}</strong></p>${side}</div>${art}</div>`;

export const heading = (k, t) => `<h2 class="named">${icon(k)}<span>${t}</span></h2>`;

export const part = (t, sub, body) =>
  `<div class="part"><h2>${t}</h2><p class="lede">${sub}</p>${body}</div>`;

const goes = (i) => `<a href="#${i.client ? 'clients/' + encodeURIComponent(i.client) : i.view}"`;
const does = (i) => (i.client ? 'Test a fix' : 'See ' + i.view);

/* Findings: the first three as cards, the rest as a list. */
export const findingCards = (f, tagged) =>
  `<div class="cards trio n${f.length}">${f.map((i) => `${goes(i)} class="feature">${gauge(i.figure)}<h3>${tagged ? tag(i) : ''}${esc(i.title)}</h3><p>${esc(i.text)}</p><span class="go">${does(i)}</span></a>`).join('')}</div>`;
export const findingList = (f, link = true) =>
  `<ul class="finds">${f.map((i) => `<li><h3>${link ? tag(i) : ''}${esc(i.title)}</h3><p>${esc(i.text)}</p>${link ? `${goes(i)} class="go">${does(i)}</a>` : ''}</li>`).join('')}</ul>`;
const tag = (i) => `<span class="tag ${i.level}">${LEVEL[i.level]}</span>`;

export const clientLink = (n) =>
  `<a class="plain" href="#clients/${encodeURIComponent(n)}">${esc(n)}</a>`;

export const legend = () =>
  `<ul class="legend">${PARTS.map(([c, n]) => `<li><i class="k-${c}"></i>${n}</li>`).join('')}</ul>`;

/* Long tables open at eight rows, with a button for the rest. */
export const table = (head, body, short) => {
  const long = short && body.length > 10;
  return `<div class="scroll${long ? ' short' : ''}" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${head.map((h) => `<th scope="col"${h[0] === '<' ? ' class="l"' : ''}>${h === 'Edit' ? h : `<button type="button" class="sort">${h.replace('<', '')}</button>`}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>${long ? `<button type="button" class="rest noprint">Show all ${body.length}</button>` : ''}`;
};

const level = (text, share, mark, color) =>
  `<span class="level"><b>${text}</b><i style="--c:var(--${color});--s:${Math.max(0, Math.min(1, share))};--m:${mark}"></i></span>`;

/* A margin beside a small bar; the tick on the bar is the target. */
export const margin = (m) =>
  m == null
    ? 'n/a'
    : level(pct(m), m, state.settings.target, m < state.settings.target ? 'free' : 'kept');

/* The same for a campaign return; the tick is break-even. */
export const payback = (x) =>
  x.fullRoas == null
    ? 'n/a'
    : level(
        x1(x.fullRoas),
        x.fullRoas / x.breakEven / 2.5,
        0.4,
        x.fullRoas < x.breakEven ? 'free' : 'fees',
      );

export const empty = (what) =>
  `<h1>No ${what} in this period</h1><p class="lede">Choose a longer period, or <a href="#data">add ${what}</a>.</p>`;

const ICON = {
  overview: '<path d="M4 19V9M10 19V5M16 19v-7M21 19H2"/>',
  clients:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.500 20c.6-4 3-6 6.500-6s5.900 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18.500 14.500c1.800.9 2.800 2.700 3 5.500"/>',
  production:
    '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.500v5l4.500-2.500z"/>',
  campaigns: '<path d="M4 10v4l11 5V5zM15 9.500a3 3 0 0 1 0 5M7 15.500V20h3v-3"/>',
  budget:
    '<path d="M4 7h10M18 7h2M4 17h3M11 17h9"/><circle cx="16" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  ask: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  report: '<path d="M6 3h8l4 4v14H6zM9 12h6M9 16h6"/>',
  data: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.700 3.100 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3.100 3 7 3s7-1.300 7-3"/>',
  find: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/>',
  method: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8v.1"/>',
  home: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.500v5l4.500-2.500z"/>',
};

export const icon = (k) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

export const pill = (k, t) => `<p class="pill">${icon(k)}${t}</p>`;

/* A small filled line with a readout on hover. labels: one line of text per point. */
let areaId = 0;

export function area(vals, color, labels = []) {
  if (!vals.length) vals = [0];
  if (vals.length < 2) {
    vals = [vals[0], vals[0]];
    labels = [labels[0], labels[0]];
  }
  const lo = Math.min(0, ...vals);
  const hi = Math.max(...vals, lo + 1e-9);
  const id = 'a' + ++areaId;
  const ys = vals.map((v) => +(6 + ((hi - v) / (hi - lo)) * 90).toFixed(2));
  const pt = ys.map((y, i) => `${((i / (vals.length - 1)) * 100).toFixed(2)} ${y}`);
  return `<span class="spark" style="--c:var(--${color})" data-spark="${esc(JSON.stringify({ ys, labels }))}"><svg class="area" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--${color})" stop-opacity=".55"/><stop offset="1" stop-color="var(--${color})" stop-opacity="0"/></linearGradient></defs><path d="M${pt.join('L')}L100 100L0 100Z" fill="url(#${id})"/><path d="M${pt.join('L')}" fill="none" stroke="var(--${color})" stroke-width="2.500" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><i hidden></i></span>`;
}

export const learn = (t) =>
  t ? `<p class="learn">${icon('overview')}<span>${esc(t)}</span></p>` : '';

/* Calendar months from first to last, with empty months as zero. */
export function byMonth(rows, f) {
  const ms = rows.map((r) => r.month).sort();
  if (!ms.length) return [];
  const out = [];
  let m = E.shiftMonth(ms[ms.length - 1], -23);
  if (ms[0] > m) m = ms[0];
  for (; m <= ms[ms.length - 1]; m = E.shiftMonth(m, 1))
    out.push({ m, v: rows.filter((r) => r.month === m).reduce((t, r) => t + f(r), 0) });
  return out;
}

/* Latest half against the half before, up to 6 months each. */
export function trend(ser, upGood = true) {
  const n = Math.min(6, Math.floor(ser.length / 2));
  const add = (a) => a.reduce((t, x) => t + x.v, 0);
  if (!n) return '';
  const b = ser.slice(-n);
  const a = ser.slice(-2 * n, -n);
  const was = add(a);
  const d = was > 0 ? Math.round((add(b) / was - 1) * 100) : null;
  if (d == null) return '';
  const span = (q) => (q.length > 1 ? mon(q[0].m).slice(0, 3) + '–' : '') + mon(q[q.length - 1].m);
  return `<p class="trend"><span class="${d === 0 ? 'flat' : upGood === null ? 'flat' : d > 0 === upGood ? 'up' : 'down'}"><i aria-hidden="true">${d > 0 ? '↑' : d < 0 ? '↓' : '='}</i>${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}%</span> <small>${span(b)} vs ${span(a)}</small></p>`;
}

export const mini = (cls, name, value, note, art) =>
  `<div class="mini ${cls}"><span>${name}</span><strong>${value}</strong>${note}${art}</div>`;

/* A result beside what it is measured against. */
export function gauge({ label, value, gap, color, bars }) {
  const top = Math.max(...bars.map((b) => b[2])) || 1;
  return `<div class="gauge" style="--c:var(--${color})"><span>${esc(label)}</span><strong>${value}</strong>${gap ? `<p class="trend"><span class="down"><i aria-hidden="true">↓</i>${gap}</span></p>` : ''}<dl>${bars.map(([n, t, v]) => `<div><dt>${esc(n)}</dt><dd>${t}</dd><i style="width:${(Math.max(0, v) / top) * 100}%"></i></div>`).join('')}</dl></div>`;
}

/* Colours the part of a slider to the left of its handle. */
export const fill = (el) =>
  el.style.setProperty('--p', (el.value - el.min) / (el.max - el.min || 1));

const LEVEL = { bad: 'Fix', warn: 'Watch', good: 'Working', info: 'Note' };
