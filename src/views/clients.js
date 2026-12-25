import * as E from '../engine.js';
import { $ } from '../dom.js';
import { clientChart } from '../charts.js';
import {
  clientLink,
  empty,
  frame,
  heading,
  learn,
  legend,
  strip,
  table,
  margin,
} from '../components.js';
import { clientPage } from './client.js';
import { esc, eur, money, pct } from '../format.js';
import { state } from '../state.js';

export function clients({ projects, campaigns }, name) {
  if (name) return clientPage(projects, campaigns, name);
  if (!projects.length) return { html: empty('projects') };
  const settings = state.settings;
  const cs = E.group(projects, 'client', settings.rate).sort((a, b) => b.profit - a.profit);
  const top = cs[0];
  const total = E.economics(projects, settings.rate);
  const rated = cs.filter((c) => c.revenue);
  const under = rated.filter((c) => c.margin < settings.target);
  const open = cs.length - rated.length;
  return {
    html: /* HTML */ `<h1>
        ${top.profit <= 0 ? 'No client is profitable yet' : total.profit <= 0 ? `${esc(top.name)} is your most profitable client` : top.profit > total.profit ? `${esc(top.name)} earns more than your whole profit` : `${esc(top.name)} brings in ${pct(top.profit / total.profit)} of your profit`}
      </h1>
      <p class="lede">
        ${!rated.length ? 'No client has been billed yet.' : under.length ? `${under.length} of ${rated.length} clients fall short of your ${pct(settings.target)} target margin.` : `Every client meets your ${pct(settings.target)} target margin.`}
        ${open && rated.length ? `${open} more ${open > 1 ? 'have' : 'has'} costs but no billing yet, so ${open > 1 ? 'they have' : 'it has'} no margin.` : ''}
        Open a client to test new terms.
      </p>
      <div class="card">
        ${frame('Clients on target', `${rated.length - under.length} of ${rated.length}`, `<ul class="legend"><li><i class="k-kept"></i>Meets ${pct(settings.target)}</li><li><i class="k-free"></i>Below ${pct(settings.target)}</li></ul>`, '<div class="chart" id="c4"></div>')}
        ${heading('clients', 'Big clients, good clients?')}
        <p>
          Each bubble is a client. Higher means a better margin, further right means more billing,
          and a larger bubble means more of your hours. Click one to open it.
        </p>
        ${learn(E.insight.clients(projects, settings))}
      </div>
      <section>
        ${heading('overview', 'Every client')}${legend()}${table(
          [
            'Client',
            '<Where the money went',
            'Billed',
            'Profit',
            'Margin',
            'Earned per hour',
            'Price change to hit target',
          ],
          cs.map((c) => {
            const need = E.priceFor(c.cost - c.fees, c.feeRate, settings.target);
            const up = need && c.revenue ? need / c.revenue - 1 : null;
            return `<tr><td>${clientLink(c.name)}</td><td class="strip-cell">${strip(c)}</td><td>${eur(c.revenue)}</td><td>${money(c.profit)}</td><td>${margin(c.margin)}</td><td>${c.earnedPerHour == null ? 'n/a' : eur(c.earnedPerHour)}</td><td>${up == null ? 'n/a' : up <= 0 ? 'On target' : '+' + Math.ceil(up * 100 - 1e-9) + '%'}</td></tr>`;
          }),
        )}
        <p class="note">
          Each bar splits what the client was billed; when costs exceed billing, there is no blue.
          “Earned per hour” is billing minus freelancers, tools and platform fees, divided by your
          hours.
        </p>
      </section>`,
    draw: () => clientChart($('#c4'), cs),
  };
}
