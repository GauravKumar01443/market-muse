import * as E from '../engine.js';
import { $ } from '../dom.js';
import { esc, eur, mon, money, pct, x1 } from '../format.js';
import { isOwn, recordReport, saveWork, state } from '../state.js';
import { findingList, flow, learn, table, margin, payback } from '../components.js';
import { render } from '../app.js';

export function report({ projects, campaigns }) {
  const settings = state.settings;
  const R = state.report;
  const brands = [...new Set(campaigns.map((x) => x.client))].sort();
  const saved = R.client_id && campaigns.find((x) => x.client_id === R.client_id);
  if (saved) R.client = saved.client;
  if (!brands.includes(R.client)) R.client = brands[0] || '';
  R.client_id = campaigns.find((x) => x.client === R.client)?.client_id ?? null;
  const used = [...new Set([...projects, ...campaigns].map((r) => r.month))].sort();
  const span = used.length
    ? used.length > 1
      ? `${mon(used[0])} to ${mon(used[used.length - 1])}`
      : mon(used[0])
    : '';
  const demo = isOwn()
    ? ''
    : '<p class="note"><b>Sample report. The clients and results are invented.</b></p>';
  let body;
  if (R.kind === 'studio') {
    if (!projects.length) body = '<p>No projects in this period.</p>';
    else {
      const e = E.economics(projects, settings.rate);
      const cs = E.group(projects, 'client', settings.rate).sort((a, b) => b.profit - a.profit);
      const f = E.findings(projects, campaigns, settings);
      const due = E.receivables(projects);
      body = /* HTML */ `<h1>
          ${e.profit >= 0 ? `${eur(e.profit)} kept of ${eur(e.revenue)} billed` : !e.revenue ? `${eur(e.cost)} of work not billed yet` : `${eur(-e.profit)} lost on ${eur(e.revenue)} billed`}
        </h1>
        <p class="lede">
          Studio results, ${span}. ${e.n} projects, ${pct(e.margin)} margin against a
          ${pct(settings.target)} target.
        </p>
        ${demo}${flow(e)}${learn(E.insight.split(projects, settings))}
        <section>
          <h2>Clients</h2>
          ${table(
            ['Client', 'Projects', 'Billed', 'Profit', 'Margin', 'Earned per hour'],
            cs.map(
              (x) =>
                `<tr><td>${esc(x.name)}</td><td>${x.n}</td><td>${eur(x.revenue)}</td><td>${money(x.profit)}</td><td>${margin(x.margin)}</td><td>${x.earnedPerHour == null ? 'n/a' : eur(x.earnedPerHour)}</td></tr>`,
            ),
          )}
        </section>
        ${learn(E.insight.clients(projects, settings))}
        <section>
          <h2>Findings</h2>
          ${f.length ? findingList(f, false) : '<p>Nothing stands out in this period.</p>'}
        </section>
        <p class="note">
          ${due.outstanding > 0 ? `${eur(due.outstanding)} of this billing has not been received yet. It is owed, not lost. ` : ''}Profit
          is after freelancers, tools, platform fees and the owner’s time at €${settings.rate} an
          hour.
        </p>`;
    }
  } else if (R.kind === 'quote') {
    body = state.quote
      ? '<div id="qDoc"></div>'
      : '<h1>No quote yet</h1><p class="lede">Price a job under <a href="#production">Production</a>, then choose “Create a client quote”.</p>';
  } else {
    const rs = campaigns.filter((x) => x.client === R.client);
    if (!rs.length) body = '<p>No campaigns in this period.</p>';
    else {
      const x = E.campaign(rs, settings.gross);
      const ms = [...new Set(rs.map((r) => r.month))].sort();
      body = /* HTML */ `<h1>
          ${esc(R.client)}: ${eur(x.revenue)} in sales from ${eur(x.invested)} invested
        </h1>
        <p class="lede">
          Campaign results,
          ${ms.length > 1 ? `${mon(ms[0])} to ${mon(ms[ms.length - 1])}` : mon(ms[0])}.
        </p>
        ${demo}
        ${table(
          [
            'Campaign',
            '<Channel',
            'Month',
            'Ad spend',
            'Creative',
            'Sales',
            'Return with creative',
            'Click rate',
          ],
          rs
            .map((r) => ({ r, y: E.campaign([r], settings.gross) }))
            .map(
              ({ r, y }) =>
                `<tr><td>${esc(r.campaign)}</td><td class="l">${esc(r.channel)}</td><td>${mon(r.month)}</td><td>${eur(y.spend)}</td><td>${eur(y.creative)}</td><td>${eur(y.revenue)}</td><td>${payback(y)}</td><td>${y.ctr == null ? 'n/a' : (y.ctr * 100).toFixed(1) + '%'}</td></tr>`,
            ),
        )}
        <section>
          <p>
            At a ${pct(settings.gross)} product margin, campaigns break even at ${x1(x.breakEven)}.
            Together these returned ${x1(x.fullRoas)},
            ${x.profit >= 0 ? `an estimated profit of ${eur(x.profit)}` : `an estimated loss of ${eur(-x.profit)}`}
            after ads and creative.
          </p>
          <p class="note">
            Sales are as reported for each campaign. Ad platforms can credit the same sale more than
            once.
          </p>
        </section>`;
    }
  }
  return {
    html: /* HTML */ `<div class="tools noprint">
        <label
          >Report
          <select id="rKind">
            <option value="studio" ${R.kind === 'studio' ? ' selected' : ''}>
              Studio results (private)
            </option>
            <option value="client" ${R.kind === 'client' ? ' selected' : ''}>
              Campaign results for a client
            </option>
            <option value="quote" ${R.kind === 'quote' ? ' selected' : ''}>
              Quote for a client
            </option>
          </select></label
        >
        ${R.kind === 'client' && brands.length ? `<label>Client <select id="rClient">${brands.map((b) => `<option${b === R.client ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>` : ''}
        ${R.kind === 'quote' && state.quote ? `<label>Client <input id="uClient" maxlength="80" value="${esc(state.quote.client)}"></label><label>Project <input id="uTitle" maxlength="80" value="${esc(state.quote.title)}"></label><label>Price, € <input id="uPrice" type="number" min="0" step="10" value="${state.quote.price}"></label><label>Valid for, days <input id="uDays" type="number" min="1" max="365" value="${state.quote.days}"></label>` : ''}
        <button
          type="button"
          class="primary"
          id="print"
          ${R.kind === 'quote' && !state.quote ? ' disabled' : ''}
        >
          Print or save as PDF
        </button>
        <p id="toolNote">
          ${R.kind === 'quote' ? '' : R.kind === 'client' ? 'Safe to share: it leaves out your costs, hours and other clients.' : 'Contains your margins. Keep it inside the studio.'}
        </p>
      </div>
      <article class="report">${body}</article>`,
    wire() {
      $('#rKind').onchange = (e) => {
        R.kind = e.target.value;
        saveWork();
        render();
        $('#rKind').focus();
      };
      if ($('#rClient'))
        $('#rClient').onchange = (e) => {
          R.client = e.target.value;
          R.client_id = null;
          render();
          saveWork();
          $('#rClient').focus();
        };
      const q = state.quote;
      const short = () => (R.kind === 'quote' && q ? -E.leftFrom(q.price, q.fee, q.cost) : 0);
      $('#print').onclick = () => {
        if (
          short() > 0.5 &&
          !confirm(
            `This price is ${eur(short())} below the cost of the job, after the platform fee. Print the quote anyway?`,
          )
        )
          return;
        recordReport(
          R.kind,
          R.kind === 'client' ? R.client_id : null,
          $('.report h1')?.textContent.trim() || '',
        );
        window.print();
      };
      if (R.kind === 'quote' && q) {
        const draw = () => {
          q.client = $('#uClient').value.trim();
          q.title = $('#uTitle').value.trim();
          q.price = Math.max(0, +$('#uPrice').value || 0);
          q.days = Math.min(365, Math.max(1, Math.round(+$('#uDays').value) || 14));
          const until = new Date(Date.now() + q.days * 864e5).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
          const m = q.price ? 1 - q.fee - q.cost / q.price : null;
          $('#toolNote').textContent =
            m == null
              ? 'Enter a price.'
              : short() > 0.5
                ? `Only you see this: this price loses ${eur(short())}. The job costs ${eur(q.cost)}${q.fee ? `, and the platform takes ${eur(q.price * q.fee)}` : ''}. Charge at least ${eur(E.priceFor(q.cost, q.fee, 0) ?? q.cost)} to cover it.`
                : `Only you see this: at ${eur(q.price)} you keep ${pct(m)}, ${m >= settings.target - 0.0005 ? 'which meets' : 'which is below'} your ${pct(settings.target)} target.`;
          $('#qDoc').innerHTML = /* HTML */ `<h1>Quote${q.title ? ': ' + esc(q.title) : ''}</h1>
            <p class="lede">
              ${q.client ? 'For ' + esc(q.client) + '. ' : ''}Valid until ${until}.
            </p>
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Deliverable</th>
                    <th scope="col">Quantity</th>
                    <th scope="col">Price</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>${esc(q.type)}</td>
                    <td>${q.units}</td>
                    <td>${eur(q.price)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <section>
              <h2>Included</h2>
              <p>
                ${q.revisions} revision round${q.revisions === 1 ? '' : 's'}.
                ${q.extra ? `Each extra round is ${eur(q.extra)}.` : ''}
              </p>
            </section>
            <p class="note">Price in euros, excluding VAT.</p>`;
        };
        ['uClient', 'uTitle', 'uPrice', 'uDays'].forEach(
          (id) =>
            ($('#' + id).oninput = () => {
              draw();
              saveWork();
            }),
        );
        draw();
      }
    },
  };
}
