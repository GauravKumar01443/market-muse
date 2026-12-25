import * as E from '../engine.js';
import { $ } from '../dom.js';
import {
  area,
  clientLink,
  empty,
  findingCards,
  findingList,
  flow,
  frame,
  heading,
  learn,
  part,
  table,
  margin,
} from '../components.js';
import { esc, eur, mon, money, pct } from '../format.js';
import { monthChart } from '../charts.js';
import { state } from '../state.js';

export function overview({ projects, campaigns, prev }) {
  const settings = state.settings;
  const f = E.findings(projects, campaigns, settings);
  const attention = f.length
    ? part(
        'What needs attention',
        'The most urgent first.',
        findingCards(f.slice(0, 3), true) +
          (f.length > 3
            ? `<div class="panel more">${heading('overview', 'Also worth knowing')}${findingList(f.slice(3))}</div>`
            : ''),
      )
    : '';
  if (!projects.length)
    return {
      html: empty('projects') + attention,
    };
  const e = E.economics(projects, settings.rate);
  const ms = E.monthly(projects, settings.rate);
  const cs = E.group(projects, 'client', settings.rate).sort((a, b) => b.profit - a.profit);
  const mx = Math.max(...cs.map((x) => Math.abs(x.profit)), 1);
  const o = prev.length ? E.economics(prev, settings.rate) : null;
  const delta = (now, was, pts) => {
    if (!o || was == null || now == null) return '';
    const d = pts ? (now - was) * 100 : was > 0 ? (now / was - 1) * 100 : null;
    if (d == null) return '';
    const r = Math.round(d);
    return `<span class="tag ${r > 0 ? 'good' : r < 0 ? 'bad' : 'info'}">${r > 0 ? 'Up' : r < 0 ? 'Down' : 'No change'}${r ? ' ' + Math.abs(r) + (pts ? ' points' : '%') : ''}</span>`;
  };
  const peak = (f) => ms.reduce((a, b) => (f(b) > f(a) ? b : a));
  const best = peak((m) => m.profit);
  const kpiNote = [
    `Best: ${mon(peak((m) => m.revenue).name)}, ${eur(peak((m) => m.revenue).revenue)}`,
    `Best: ${mon(peak((m) => m.profit).name)}, ${eur(peak((m) => m.profit).profit)}`,
    `${ms.filter((m) => m.margin != null && m.margin >= settings.target).length} of ${ms.length} months met ${pct(settings.target)}`,
    e.earnedPerHour == null
      ? 'Add hours to see this'
      : `${eur(Math.abs(e.earnedPerHour - settings.rate))} ${e.earnedPerHour >= settings.rate ? 'above' : 'below'} your €${settings.rate} rate`,
  ];
  const kpis = `<dl class="kpis">${[
    ['Billed', eur(e.revenue), delta(e.revenue, o && o.revenue)],
    ['Profit', eur(e.profit), delta(e.profit, o && o.profit)],
    ['Margin', pct(e.margin), delta(e.margin, o && o.margin, true)],
    [
      'Earned per hour',
      e.earnedPerHour == null ? 'n/a' : eur(e.earnedPerHour),
      delta(e.earnedPerHour, o && o.earnedPerHour),
    ],
  ]
    .map(
      ([k, v, d], i) =>
        `<div><dt>${k}</dt><dd>${v}</dd>${d}<small>${kpiNote[i]}</small>${area(
          ms.map((m) => [m.revenue, m.profit, m.margin || 0, m.earnedPerHour || 0][i]),
          ['free', 'kept', 'fees', 'tools'][i],
          ms.map(
            (m) =>
              mon(m.name) +
              '\n' +
              [
                eur(m.revenue) + ' billed',
                eur(m.profit) + ' profit',
                pct(m.margin) + ' margin',
                m.earnedPerHour == null ? 'No hours logged' : eur(m.earnedPerHour) + ' per hour',
              ][i],
          ),
        )}</div>`,
    )
    .join(
      '',
    )}</dl><p class="note">${o ? `Compared with the ${state.period} months before.` : state.period === 'all' ? 'Choose 3 or 6 months above to compare with the period before.' : 'There are no projects in the period before to compare with.'}</p>`;
  return {
    html: /* HTML */ `<h1>
        ${e.profit >= 0 ? `You kept ${eur(e.profit)} of ${eur(e.revenue)} billed` : e.revenue ? `You lost ${eur(-e.profit)} on ${eur(e.revenue)} billed` : `${eur(e.cost)} of work is not billed yet`}
      </h1>
      <p class="lede">
        ${e.n} projects, after paying freelancers, tools, platforms and yourself at
        €${settings.rate} an hour.
      </p>
      ${kpis}
      ${part('Where each euro went', 'Everything you billed, split into what you kept and what it cost.', `<div class="panel">${flow(e)}${learn(E.insight.split(projects, settings))}</div>`)}
      ${attention}
      ${part(
        'Months and clients',
        'When the profit came in, and who it came from.',
        `<div class="cards">
          <div class="card">
            ${frame(`Best month, ${mon(best.name)}`, `${eur(best.profit)} kept`, '<ul class="legend"><li><i class="k-free"></i>Billed</li><li><i class="k-kept"></i>Profit</li></ul>', '<div class="chart" id="c1"></div>')}
            ${heading('overview', 'Billed and kept by month')}
            <div id="mDetail" aria-live="polite"><p>Click a month to see its projects.</p></div>
            ${learn(E.insight.months(projects, settings))}
            <details>
              <summary>Show as a table</summary>
              ${table(
                ['Month', 'Billed', 'Profit', 'Margin'],
                ms.map(
                  (m) =>
                    `<tr><td>${mon(m.name)}</td><td>${eur(m.revenue)}</td><td>${money(m.profit)}</td><td>${margin(m.margin)}</td></tr>`,
                ),
              )}
            </details>
          </div>
          <div class="card">
            ${frame(
              `Top client, ${esc(cs[0].name)}`,
              eur(cs[0].profit),
              '',
              `<div class="bars">${cs.map((x) => `<a href="#clients/${encodeURIComponent(x.name)}"><span>${esc(x.name)}</span><b>${eur(x.profit)}</b><span class="track"><i class="${x.profit < 0 ? 'loss' : ''}" style="width:${Math.max(1, (Math.abs(x.profit) / mx) * 100)}%"></i></span></a>`).join('')}</div>`,
            )}
            ${heading('clients', 'Profit by client')}
            <p>Open a client to see its projects and test new terms.</p>
            ${learn(E.insight.share(projects, settings))}
          </div>
        </div>`,
      )}`,
    draw: () =>
      monthChart($('#c1'), ms, (m) => {
        $('#mDetail').innerHTML = /* HTML */ `<h3>
            ${mon(m.name)}: ${eur(m.profit)} from ${eur(m.revenue)}
          </h3>
          <ul>
            ${m.rows
              .map((r) => ({ r, x: E.economics([r], settings.rate) }))
              .sort((a, b) => b.x.profit - a.x.profit)
              .map(
                ({ r, x }) =>
                  `<li><span>${esc(r.project)}, ${clientLink(r.client)}</span><b>${money(x.profit)}</b></li>`,
              )
              .join('')}
          </ul>`;
      }),
  };
}
