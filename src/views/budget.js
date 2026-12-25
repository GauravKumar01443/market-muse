import * as E from '../engine.js';
import { $ } from '../dom.js';
import { budgetChart } from '../charts.js';
import { empty, frame, heading, learn, table } from '../components.js';
import { esc, eur } from '../format.js';
import { render } from '../app.js';
import { saveWork, state, within } from '../state.js';

export function budget({ campaigns }) {
  const g = state.settings.gross;
  const P = state.plan;
  if (!campaigns.length) return { html: empty('campaigns') };
  const spendOf = (b) => campaigns.filter((x) => x.client === b).reduce((t, x) => t + x.spend, 0);
  const chOf = (b) => new Set(campaigns.filter((x) => x.client === b).map((x) => x.channel)).size;
  const brands = [...new Set(campaigns.map((x) => x.client))].sort(
    (a, b) => (chOf(b) > 1) - (chOf(a) > 1) || spendOf(b) - spendOf(a),
  );
  /* the saved choice is a client, so it survives a new spelling or hidden names */
  const saved = P.client_id && campaigns.find((x) => x.client_id === P.client_id);
  if (saved) P.brand = saved.client;
  if (!brands.includes(P.brand)) {
    P.brand = brands[0];
    P.total = null;
  }
  P.client_id = campaigns.find((x) => x.client === P.brand).client_id ?? null;
  campaigns = campaigns.filter((x) => x.client === P.brand);
  const now = spendOf(P.brand);
  const total = P.total == null ? now : P.total;
  const single = chOf(P.brand) < 2;
  const pick = `<label>Brand<select id="pBrand">${brands.map((b) => `<option${b === P.brand ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
  const wireBrand = () => {
    $('#pBrand').onchange = (e) => {
      P.brand = e.target.value;
      P.client_id = null;
      P.total = null;
      render();
      saveWork();
      $('#pBrand').focus();
    };
  };
  const r = E.plan(campaigns, { gross: g, total, b: P.b, cap: P.cap });
  const spent = E.campaign(campaigns, g);
  if (!r)
    return {
      html: /* HTML */ `<h1>${esc(P.brand)} has no sales to plan from</h1>
        <p class="lede">
          ${spent.invested ? `${eur(spent.invested)} went into ads and creative, with no sales recorded. ` : ''}The
          planner needs at least one campaign with both spend and sales.
        </p>
        <div class="panel bare one"><div class="fields">${pick}</div></div>`,
      wire: wireBrand,
    };
  const curve = E.budgetCurve(campaigns, { gross: g, b: P.b, cap: P.cap });
  const gain = r.after - r.before;
  const others = [0.5, 0.7, 0.85].map(r.gainIf);
  const lo = Math.min(...others);
  const hi = Math.max(...others);
  const rows = r.channels.slice().sort((a, b) => b.next - b.now - (a.next - a.now));
  const topS = Math.max(...r.channels.flatMap((x) => [x.now, x.next]), 1);
  const excluded = new Set(campaigns.map((x) => x.channel)).size - r.channels.length;
  const none = r.channels.filter((x) => !x.sales);
  return {
    html: /* HTML */ `<h1>
        ${gain > 1 ? `${esc(P.brand)} could gain about ${eur(gain)} in profit` : gain < -1 ? `This budget would lower ${esc(P.brand)}’s profit by ${eur(-gain)}` : `${esc(P.brand)}’s budget is already well placed`}
      </h1>
      <p class="lede">
        Based on ${eur(r.now)} of the brand’s past ad
        spend${single ? ' on one channel, so the plan can only change how much to spend, not where' : ''}.
        Brands are planned one at a time, because each pays for its own ads. It is an estimate for
        planning, so test a shift with a small budget before moving everything.
      </p>
      <div class="panel check-it">
        <div class="fields">
          ${pick}
          <label
            >Total ad budget, €<input
              id="pTotal"
              type="number"
              min="0"
              step="100"
              value="${Math.round(total)}"
          /></label>
          <label
            >Largest change per channel<select id="pCap">
              ${[
                [0.2, '20%'],
                [0.4, '40%'],
                [0.6, '60%'],
              ]
                .map(
                  ([v, t]) => `<option value="${v}"${v === P.cap ? ' selected' : ''}>${t}</option>`,
                )
                .join('')}
            </select></label
          >
          <label
            >How fast returns fall<select id="pB">
              ${[
                [0.85, 'Slowly'],
                [0.7, 'Moderately'],
                [0.5, 'Quickly'],
              ]
                .map(
                  ([v, t]) => `<option value="${v}"${v === P.b ? ' selected' : ''}>${t}</option>`,
                )
                .join('')}
            </select></label
          >
        </div>
        <div class="frame">
          <div class="head">
            <p><span>Estimated campaign profit</span><strong>${eur(r.after)}</strong></p>
          </div>
          <p class="trend">
            <span class="${Math.abs(gain) < 1 ? 'flat' : gain > 0 ? 'up' : 'down'}"
              ><i aria-hidden="true">${Math.abs(gain) < 1 ? '=' : gain > 0 ? '↑' : '↓'}</i
              >${gain > 1 ? '+' : ''}${eur(gain)}</span
            >
            <small>vs the past split and spend</small>
          </p>
          <p>
            If returns fall faster or slower than you chose, this plan changes profit by ${eur(lo)}
            to ${eur(hi)}.
          </p>
        </div>
      </div>
      ${r.capped ? `<p class="note gap">Your budget is higher than the change limit allows, so ${eur(r.unspent)} is not placed. Raise the limit to use it.</p>` : r.unspent > 1 ? `<p class="note gap">${eur(r.unspent)} is left unspent, because spending it is expected to lose money.</p>` : ''}
      <div class="card">
        ${frame('Past ad spend', eur(r.now), '<ul class="legend"><li><i class="k-tools"></i>Suggested split</li><li><i class="k-past"></i>Past split</li></ul>', '<div class="chart" id="c5"></div>')}
        ${heading('budget', 'How profit changes with budget')}
        <p>
          Expected profit at each total budget. The gap between the lines is what the new split
          adds.
        </p>
        ${learn(curve.text)}
      </div>
      <section>
        ${heading('campaigns', 'Suggested split')}
        ${table(
          [
            'Channel',
            '<Old and new',
            'Spent',
            'Suggested',
            'Change',
            'Expected sales',
            'Earned from the next €1',
          ],
          rows.map(
            (x) =>
              `<tr><td>${esc(x.name)}</td><td class="split-cell"><div class="split-bars" data-tip="${esc(`${x.name}\nSpent ${eur(x.now)}\nSuggested ${eur(x.next)}`)}"><i style="width:${(x.now / topS) * 100}%"></i><i class="next" style="width:${(x.next / topS) * 100}%"></i></div></td><td>${eur(x.now)}</td><td>${eur(x.next)}</td><td>${x.next - x.now > 0.5 ? '+' : ''}${eur(x.next - x.now)}</td><td>${eur(x.sales)}</td><td>€${x.nextEuro.toFixed(2)}</td></tr>`,
          ),
        )}
        <p class="note">
          The last column is sales after product costs. Below €1.00, extra spend on that channel
          loses
          money.${excluded ? ` ${excluded} channel${excluded > 1 ? 's' : ''} without ad spend left out.` : ''}${none.length ? ` ${none.map((x) => esc(x.name)).join(', ')}: ${eur(none.reduce((t, x) => t + x.now, 0))} spent with no sales recorded. The plan cuts it as far as your change limit allows; check the tracking, then consider stopping it.` : ''}
        </p>
      </section>`,
    draw: () => budgetChart($('#c5'), curve, total),
    wire() {
      wireBrand();
      const upd = (id) => {
        P.total = $('#pTotal').value === '' ? null : within(+$('#pTotal').value, 0, 1e9, now);
        P.cap = +$('#pCap').value;
        P.b = +$('#pB').value;
        render();
        saveWork();
        $(id).focus();
      };
      ['#pTotal', '#pCap', '#pB'].forEach((id) => ($(id).onchange = () => upd(id)));
    },
  };
}
