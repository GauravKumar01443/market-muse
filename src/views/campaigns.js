import * as E from '../engine.js';
import { $ } from '../dom.js';
import { channelChart } from '../charts.js';
import { empty, frame, heading, learn, table, payback } from '../components.js';
import { esc, eur, money, pct, x1 } from '../format.js';
import { render } from '../app.js';
import { state } from '../state.js';

export function campaigns({ campaigns }) {
  if (!campaigns.length) return { html: empty('campaigns') };
  const g = state.settings.gross;
  const all = E.campaign(campaigns, g);
  const by = state.by;
  const what = by === 'client' ? 'Brand' : 'Channel';
  const ch = E.campaignsBy(campaigns, by, g).sort((a, b) => (b.fullRoas || 0) - (a.fullRoas || 0));
  const row = (x, name, extra = '') =>
    `<tr><td>${esc(name)}</td>${extra}<td>${eur(x.spend)}</td><td>${eur(x.creative)}</td><td>${eur(x.revenue)}</td><td>${x1(x.roas)}</td><td>${payback(x)}</td><td>${money(x.profit)}</td><td>${pct(x.roi)}</td><td>${x.ctr == null ? 'n/a' : (x.ctr * 100).toFixed(1) + '%'}</td></tr>`;
  const heads = [
    'Ad spend',
    'Creative',
    'Sales',
    'Return on ads',
    'Return with creative',
    'Profit',
    'ROI',
    'Click rate',
  ];
  return {
    html: /* HTML */ `<h1>
        ${all.profit >= 0 ? `Campaigns made ${eur(all.profit)} after all costs` : `Campaigns lost ${eur(-all.profit)} after all costs`}
      </h1>
      <p class="lede">
        ${campaigns.length} campaigns, ${eur(all.invested)} invested in ads and creative,
        ${eur(all.revenue)} in sales. Profit assumes brands keep ${pct(g)} of each sale.
      </p>
      <div class="card">
        ${frame(
          `Best return, ${esc(ch[0].name)}`,
          x1(ch[0].fullRoas),
          `<div class="seg" role="group" aria-label="Compare by"><button type="button" data-by="channel" aria-pressed="${by === 'channel'}">Channels</button><button type="button" data-by="client" aria-pressed="${by === 'client'}">Brands</button></div>`,
          '<div class="chart" id="c3"></div>',
        )}
        ${heading('campaigns', `Sales per €1 invested, by ${what.toLowerCase()}`)}
        <p>
          Counts ad spend and creative cost. Bars that stop short of the line lose money. Click a
          bar to see only its campaigns.
        </p>
        ${learn(E.insight.campaigns(campaigns, by, state.settings))}
      </div>
      <section>
        ${heading('overview', `${what}s compared`)}
        ${table(
          [what, ...heads],
          ch.map((x) =>
            row(x, x.name).replace(
              '<tr><td>' + esc(x.name) + '</td>',
              () =>
                `<tr><td><button type="button" class="text" data-focus="${esc(x.name)}">${esc(x.name)}</button></td>`,
            ),
          ),
        )}
      </section>
      <section id="campList">
        <div class="split">
          ${heading('data', 'Campaigns')}
          <button type="button" id="showAll" hidden>Show all campaigns</button>
        </div>
        ${table(
          ['Campaign', '<Brand', '<Channel', ...heads],
          campaigns
            .map((r) => ({ r, x: E.campaign([r], g) }))
            .sort((a, b) => b.x.profit - a.x.profit)
            .map(({ r, x }) =>
              row(
                x,
                r.campaign,
                `<td class="l">${esc(r.client)}</td><td class="l">${esc(r.channel)}</td>`,
              ),
            ),
          true,
        )}
        <p class="note">
          Sales are the figures reported for each campaign. Ad platforms can credit the same sale
          more than once.
        </p>
      </section>`,
    draw: () => channelChart($('#c3'), ch),
    wire() {
      document.querySelectorAll('[data-by]').forEach(
        (b) =>
          (b.onclick = () => {
            state.by = b.dataset.by;
            render();
            $(`[data-by="${state.by}"]`).focus();
          }),
      );
      const only = (name) => {
        const rest = $('#campList .rest');
        if (rest) rest.remove();
        $('#campList .scroll').classList.remove('short');
        document.querySelectorAll('#campList tbody tr').forEach((r) => {
          r.hidden = name != null && r.cells[by === 'client' ? 1 : 2].textContent !== name;
        });
        $('#campList h2 span').textContent = name == null ? 'Campaigns' : `${name} campaigns`;
        $('#showAll').hidden = name == null;
      };
      $('#c3').addEventListener('click', (ev) => {
        const g = ev.target.closest('[data-focus]');
        if (g) {
          only(g.dataset.focus);
          $('#campList').scrollIntoView({
            block: 'nearest',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          });
        }
      });
      document
        .querySelectorAll('button[data-focus]')
        .forEach((b) => (b.onclick = () => only(b.dataset.focus)));
      $('#showAll').onclick = () => only(null);
    },
  };
}
