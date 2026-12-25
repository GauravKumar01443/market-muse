import * as E from './engine.js';
import { esc, eur, mon, pct } from './format.js';

const PARTS = [
  ['kept', 'Kept as profit', 'profit'],
  ['free', 'Freelancers', 'freelancers'],
  ['fees', 'Platform fees', 'fees'],
  ['tools', 'Tools', 'tools'],
  ['time', 'Your own time', 'time'],
];

export function strip(e, tall) {
  const whole = Math.max(e.revenue, e.cost) || 1;
  return (
    `<div class="strip ${tall ? 'tall' : 'row'}" role="img" aria-label="${esc(PARTS.map(([, n, k]) => `${n} ${eur(e[k])}`).join(', '))}">` +
    PARTS.filter(([, , k]) => e[k] > 0)
      .map(([c, n, k]) => {
        const share = e[k] / whole;
        return `<div class="clip k-${c}" style="flex:${share} 1 0" data-tip="${esc(`${n}\n${eur(e[k])}, ${e.revenue ? pct(e[k] / e.revenue) + ' of billing' : 'nothing billed'}`)}">${tall && share > 0.075 && e.revenue ? `<b>${pct(e[k] / e.revenue)}</b>` : ''}</div>`;
      })
      .join('') +
    '</div>'
  );
}

export const clientLink = (n) =>
  `<a class="plain" href="#clients/${encodeURIComponent(n)}">${esc(n)}</a>`;

export const legend = () =>
  `<ul class="legend">${PARTS.map(([c, n]) => `<li><i class="k-${c}"></i>${n}</li>`).join('')}</ul>`;

export const table = (head, body) =>
  `<div class="scroll" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${head.map((h) => `<th scope="col"${h[0] === '<' ? ' class="l"' : ''}>${h === 'Edit' ? h : `<button type="button" class="sort">${h.replace('<', '')}</button>`}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>`;

export const empty = (what) =>
  `<h1>No ${what} in this period</h1><p class="lede">Choose a longer period, or <a href="#data">add ${what}</a>.</p>`;

/* A small line with a readout on hover. labels: one line of text per point. */
export function area(vals, color, labels = []) {
  if (!vals.length) vals = [0];
  if (vals.length < 2) {
    vals = [vals[0], vals[0]];
    labels = [labels[0], labels[0]];
  }
  const lo = Math.min(0, ...vals);
  const hi = Math.max(...vals, lo + 1e-9);
  const ys = vals.map((v) => +(6 + ((hi - v) / (hi - lo)) * 90).toFixed(2));
  const pt = ys.map((y, i) => `${((i / (vals.length - 1)) * 100).toFixed(2)} ${y}`);
  return `<span class="spark" style="--c:var(--${color})" data-spark="${esc(JSON.stringify({ ys, labels }))}"><svg class="area" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${pt.join('L')}L100 100L0 100Z" fill="var(--${color})" fill-opacity=".07"/><path d="M${pt.join('L')}" fill="none" stroke="var(--${color})" stroke-width="1.750" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><i hidden></i></span>`;
}

export const learn = (t) => (t ? `<p class="learn">${esc(t)}</p>` : '');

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
  return `<p class="trend"><span class="${d === 0 ? 'flat' : upGood === null ? 'flat' : d > 0 === upGood ? 'up' : 'down'}">${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}%</span> <small>${span(b)} vs ${span(a)}</small></p>`;
}

export const mini = (cls, name, value, note, art) =>
  `<div class="mini ${cls}"><span>${name}</span><strong>${value}</strong>${note}${art}</div>`;

export const LEVEL = { bad: 'Fix', warn: 'Watch', good: 'Working', info: 'Note' };
