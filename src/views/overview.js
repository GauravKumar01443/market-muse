import * as E from '../engine.js';
import { $ } from '../dom.js';
import { LEVEL, area, clientLink, empty, learn, legend, strip, table } from '../components.js';
import { esc, eur, mon, money, pct } from '../format.js';
import { monthChart } from '../charts.js';
import { state } from '../state.js';

export function overview({ projects, campaigns, prev }) {
  const settings = state.settings;
  const f = E.findings(projects, campaigns, settings);
  const list = f.length
    ? `<ul class="finds">${f.map((i) => `<li><span class="tag ${i.level}">${LEVEL[i.level]}</span><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p><a href="#${i.client ? 'clients/' + encodeURIComponent(i.client) : i.view}">${i.client ? 'Test a fix' : 'See ' + i.view}</a></li>`).join('')}</ul>`
    : '<p class="note">Nothing stands out in this period.</p>';
  if (!projects.length)
    return {
      html:
        empty('projects') +
        (campaigns.length ? `<section><h2>What needs attention</h2>${list}</section>` : ''),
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
        ${e.profit >= 0 ? `You kept ${eur(e.profit)} of ${eur(e.revenue)} billed` : `You lost ${eur(-e.profit)} on ${eur(e.revenue)} billed`}
      </h1>
      <p class="lede">
        ${e.n} projects, after paying freelancers, tools, platforms and yourself at
        €${settings.rate} an hour.
      </p>
      ${kpis}
      <section>
        <h2>Where each euro went</h2>
        ${strip(e, true)}${legend()}${learn(E.insight.split(projects, settings))}
      </section>
      <div class="two">
        <section>
          <h2>What needs attention</h2>
          ${list}
        </section>
        <section>
          <h2>Billed and kept by month</h2>
          <ul class="legend">
            <li><i class="k-free"></i>Billed</li>
            <li><i class="k-kept"></i>Profit</li>
          </ul>
          <div class="chart" id="c1"></div>
          <div id="mDetail" aria-live="polite">
            <p class="note">Click a month to see its projects.</p>
          </div>
          ${learn(E.insight.months(projects, settings))}
          <details>
            <summary>Show as a table</summary>
            ${table(
              ['Month', 'Billed', 'Profit', 'Margin'],
              ms.map(
                (m) =>
                  `<tr><td>${mon(m.name)}</td><td>${eur(m.revenue)}</td><td>${money(m.profit)}</td><td>${pct(m.margin)}</td></tr>`,
              ),
            )}
          </details>
          <h2 class="gap2">Profit by client</h2>
          <div class="bars">
            ${cs.map((x) => `<a href="#clients/${encodeURIComponent(x.name)}"><span>${esc(x.name)}</span><span class="track"><i class="${x.profit < 0 ? 'loss' : ''}" style="width:${Math.max(1, (Math.abs(x.profit) / mx) * 100)}%"></i></span><b>${eur(x.profit)}</b></a>`).join('')}
          </div>
          ${learn(E.insight.share(projects, settings))}
        </section>
      </div>`,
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
