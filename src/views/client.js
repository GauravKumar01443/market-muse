import * as E from '../engine.js';
import { $ } from '../dom.js';
import { esc, eur, mon, money, pct, x1 } from '../format.js';
import { fill, flow, heading, icon, table, margin, payback } from '../components.js';
import { saveWork, state } from '../state.js';

export function clientPage(projects, campaigns, name) {
  const settings = state.settings;
  const ps = projects.filter((r) => r.client === name);
  const cs = campaigns.filter((r) => r.client === name);
  const back = '<p class="back"><a href="#clients">All clients</a></p>';
  if (!ps.length && !cs.length)
    return {
      html: `${back}<h1>No records for this client</h1><p class="lede">Choose a longer period, or go back to all clients.</p>`,
    };
  const e = E.economics(ps, settings.rate);
  const due = E.receivables(ps);
  const k = cs.length ? E.campaign(cs, settings.gross) : null;
  /* kept by client id, so hidden or respelled names still find their own terms */
  const id = [...ps, ...cs][0].client_id ?? name;
  const w =
    state.whatIf[id] || (state.whatIf[id] = { price: 0, rounds: 10, hours: 3, direct: false });
  const most = Math.max(0, ...ps.map((r) => r.revisions));
  if (w.rounds > most) w.rounds = most;
  return {
    html: `${back}<h1>${esc(name)}${ps.length ? (e.profit >= 0 ? `: ${eur(e.profit)} kept` : e.revenue ? `: ${eur(-e.profit)} lost` : `: ${eur(e.cost)} not billed yet`) : ''}</h1>
      ${
        ps.length
          ? `<p class="lede">${e.revenue ? `${eur(e.revenue)} billed across ${e.n} project${e.n > 1 ? 's' : ''}, a ${pct(e.margin)} margin against your ${pct(settings.target)} target. You earned ${e.earnedPerHour == null ? 'n/a' : eur(e.earnedPerHour)} per hour.` : `${e.n} project${e.n > 1 ? 's have' : ' has'} costs but no billing. It becomes a loss only if the work is never billed.`}${due.outstanding > 0 ? ` ${eur(due.outstanding)} is still owed. That is not a loss.` : ''}</p><div class="panel bare">${flow(e)}</div>
      <div class="part job"><h2>Test new terms</h2><p class="lede">Replays these projects with different terms. It assumes the client still buys the same work.</p><div class="panel">
        <div class="terms"><div class="frame"><div class="head"><p><span>Margin on new terms</span><strong id="wOut"></strong></p></div><p class="trend" id="wGap"></p><button type="button" id="wFit">Find the price that hits ${pct(settings.target)}</button></div><div id="wStrip"></div></div>
        <p class="learn">${icon('overview')}<span id="wText" aria-live="polite"></span></p>
        <div class="sliders">
        <label for="wP"><span>Price change<output id="oP"></output></span><input type="range" id="wP" min="-20" max="100" value="${Math.round(w.price * 100)}"></label>
        <label for="wR" style="--c:var(--free)"><span>Revision rounds allowed<output id="oR"></output></span><input type="range" id="wR" min="0" max="${most}" value="${w.rounds}"${most ? '' : ' disabled'}></label>
        <label for="wH" style="--c:var(--time)"><span>Hours per revision round<output id="oH"></output></span><input type="range" id="wH" min="0" max="8" step="0.5" value="${w.hours}"></label>
        ${e.fees > 0 ? `<label class="check"><input type="checkbox" id="wD"${w.direct ? ' checked' : ''}> Work directly, without the platform fee<small>Check the platform’s rules first. Many do not allow moving a client off the platform.</small></label>` : ''}</div>
        </div></div>
      <section>${heading('production', 'Projects')}${table(
        ['Project', '<Type', 'Month', 'Billed', 'Hours', 'Revisions', 'Profit', 'Margin'],
        ps
          .map((r) => ({ r, e: E.economics([r], settings.rate) }))
          .sort((a, b) => b.r.month.localeCompare(a.r.month))
          .map(
            ({ r, e }) =>
              `<tr><td>${esc(r.project)}</td><td class="l">${esc(r.type)}</td><td>${mon(r.month)}</td><td>${eur(r.revenue)}</td><td>${r.hours}</td><td>${r.revisions}</td><td>${money(e.profit)}</td><td>${margin(e.margin)}</td></tr>`,
          ),
      )}</section>`
          : '<p class="lede">No projects in this period.</p>'
      }
      ${
        k
          ? `<section>${heading('campaigns', 'Campaigns')}<p class="note">${eur(k.revenue)} in sales from ${eur(k.invested)} invested, a ${x1(k.fullRoas)} return. Break-even is ${x1(k.breakEven)}.</p>${table(
              [
                'Campaign',
                '<Channel',
                'Month',
                'Ad spend',
                'Sales',
                'Return with creative',
                'Profit',
              ],
              cs
                .map((r) => ({ r, y: E.campaign([r], settings.gross) }))
                .map(
                  ({ r, y }) =>
                    `<tr><td>${esc(r.campaign)}</td><td class="l">${esc(r.channel)}</td><td>${mon(r.month)}</td><td>${eur(y.spend)}</td><td>${eur(y.revenue)}</td><td>${payback(y)}</td><td>${money(y.profit)}</td></tr>`,
                ),
            )}
      <p class="controls gap"><button type="button" id="toBudget">Plan this budget</button><button type="button" id="toReport">Create client report</button></p></section>`
          : ''
      }`,
    wire() {
      if (k) {
        $('#toBudget').onclick = () => {
          state.plan.brand = name;
          state.plan.client_id = null;
          state.plan.total = null;
          location.hash = '#budget';
        };
        $('#toReport').onclick = () => {
          state.report = { kind: 'client', client: name, client_id: null };
          saveWork();
          location.hash = '#report';
        };
      }
      if (!ps.length) return;
      const calc = () =>
        E.whatIf(ps, {
          price: w.price,
          maxRounds: w.rounds,
          hoursPerRound: w.hours,
          direct: w.direct,
          rate: settings.rate,
        });
      const run = () => {
        ['#wP', '#wR', '#wH'].forEach((id) => fill($(id)));
        w.price = +$('#wP').value / 100;
        w.rounds = +$('#wR').value;
        w.hours = +$('#wH').value;
        w.direct = !!($('#wD') && $('#wD').checked);
        $('#oP').textContent = (w.price > 0 ? '+' : '') + pct(w.price);
        $('#oR').textContent = w.rounds >= most ? 'As now' : 'Up to ' + w.rounds;
        $('#oH').textContent = w.hours;
        const n = calc();
        const d = n.profit - e.profit;
        $('#wOut').textContent = pct(n.margin);
        $('#wText').textContent =
          `Profit would be ${eur(n.profit)}, ${Math.abs(d) < 0.5 ? 'the same as now' : `${eur(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than now`}. ${n.margin != null && n.margin >= settings.target - 0.0005 ? 'That meets your target.' : 'That is still below your target.'}`;
        const met = n.margin >= settings.target - 0.0005;
        const even = Math.abs(n.margin - settings.target) < 0.0005;
        $('#wGap').innerHTML =
          n.margin == null
            ? ''
            : `<span class="${met ? 'up' : 'down'}"><i aria-hidden="true">${met ? '↑' : '↓'}</i>${even ? 'On target' : met ? `${E.points(n.margin, settings.target)} above target` : `${E.points(settings.target, n.margin)} below target`}</span>`;
        $('#wStrip').innerHTML = flow(n);
      };
      ['#wP', '#wR', '#wH', '#wD'].forEach((id) => {
        if ($(id))
          $(id).oninput = () => {
            run();
            saveWork();
          };
      });
      $('#wFit').onclick = () => {
        const b = E.whatIf(ps, {
          price: 0,
          maxRounds: w.rounds,
          hoursPerRound: w.hours,
          direct: w.direct,
          rate: settings.rate,
        });
        const need = E.priceFor(b.cost - b.fees, b.feeRate, settings.target);
        const up = need && b.revenue ? Math.ceil((need / b.revenue - 1) * 100 - 1e-9) : null;
        if (up == null || up > 100) {
          $('#wText').textContent =
            'Even doubling the price does not reach the target. Reduce the work or the fee as well.';
          return;
        }
        $('#wP').value = up;
        run();
        saveWork();
      };
      run();
    },
  };
}
