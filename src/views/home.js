import * as E from '../engine.js';
import { $ } from '../dom.js';
import { area, byMonth, fill, gauge, icon, learn, mini, trend } from '../components.js';
import { esc, eur, mon, pct } from '../format.js';
import { isOwn, state } from '../state.js';

export function home({ projects, campaigns }) {
  const settings = state.settings;
  const f = E.findings(projects, campaigns, settings)
    .filter((i) => i.level !== 'info')
    .slice(0, 3);
  const e = E.economics(projects, settings.rate);
  const k = E.campaign(campaigns, settings.gross);
  const T = [
    ['billed', 'Billed to the client', 0, 10000, 100, 3000, '€', 'btn'],
    ['free', 'Freelancers', 0, 6000, 50, 1000, '€', 'free'],
    ['fee', 'Platform fee', 0, 30, 1, 20, '%', 'fees'],
    ['hours', 'Your hours', 0, 120, 1, 35, 'h', 'time'],
  ];
  const prof = (r) => E.economics([r], settings.rate).profit;
  const sp = byMonth(projects, prof);
  const sb = byMonth(projects, (r) => r.revenue);
  const sf = byMonth(projects, (r) => r.freelancers);
  const sh = byMonth(projects, (r) => r.hours);
  const ss = byMonth(campaigns, (r) => r.revenue);
  const sa = byMonth(campaigns, (r) => r.spend);
  const best = E.answer('budget', projects, campaigns, settings).budget;
  const bc = best ? campaigns.filter((x) => x.client === best) : [];
  const spent = bc.reduce((t, x) => t + x.spend, 0);
  const at = (t) => E.plan(bc, { gross: settings.gross, total: t, b: 0.7, cap: 0.4 });
  const pl = best && at(spent);
  const art = (q, col, f) =>
    area(
      q.map((x) => x.v),
      col,
      q.map((x) => mon(x.m) + '\n' + f(x.v)),
    );
  const top = pl ? Math.max(...pl.channels.flatMap((x) => [x.now, x.next])) : 1;
  const bcv = pl && E.budgetCurve(bc, { gross: settings.gross, b: 0.7, cap: 0.4 });
  const said = {
    clients: projects.length ? E.insight.share(projects, settings) : '',
    production: projects.length ? E.insight.types(projects, settings) : '',
    campaigns: campaigns.length
      ? E.insight.campaigns(campaigns, 'channel', settings).split('. ')[0] + '.'
      : '',
    budget: bcv ? bcv.text.split('. ')[0] + '.' : '',
  };
  const cards = [
    [
      'clients',
      'Know which clients pay',
      'See what is left from each one, then test a price rise, fewer revisions or a direct contract.',
      projects.length &&
        mini(
          'big',
          'Profit',
          eur(e.profit),
          trend(sp),
          art(sp, 'kept', (v) => eur(v) + ' profit'),
        ) +
          mini(
            'small',
            'Your hours',
            e.hours.toLocaleString('en-GB'),
            trend(sh, null),
            art(sh, 'time', (v) => v + ' hours'),
          ),
    ],
    [
      'production',
      'Price the next job',
      'Turn your past costs into a price that holds your margin, and send it as a quote.',
      projects.length &&
        mini(
          'big',
          'Billed',
          eur(e.revenue),
          trend(sb),
          art(sb, 'free', (v) => eur(v) + ' billed'),
        ) +
          mini(
            'small',
            'Freelancers',
            eur(e.freelancers),
            trend(sf, null),
            art(sf, 'tools', (v) => eur(v) + ' paid'),
          ),
    ],
    [
      'campaigns',
      'Judge campaigns fairly',
      'Sales after ad spend and creative cost, by channel and brand, against break-even.',
      campaigns.length &&
        mini(
          'big',
          'Campaign sales',
          eur(k.revenue),
          trend(ss),
          art(ss, 'fees', (v) => eur(v) + ' in sales'),
        ) +
          mini(
            'small',
            'Ad spend',
            eur(k.spend),
            trend(sa, null),
            art(sa, 'kept', (v) => eur(v) + ' spent'),
          ),
    ],
    [
      'budget',
      'Move budget to where it earns',
      'A suggested split for each brand, with a range that shows how sure the estimate is.',
      pl &&
        mini(
          'big',
          `Expected profit, ${esc(best)}`,
          eur(pl.after),
          `<p class="trend"><span class="up"><i aria-hidden="true">↑</i>+${eur(pl.after - pl.before)}</span> <small>vs the past split</small></p>`,
          area(
            bcv.pts.map((x) => x.best),
            'tools',
            bcv.pts.map((x) => `${eur(x.total)} budget\n${eur(x.best)} profit`),
          ),
        ) +
          mini(
            'small',
            'Old vs new split',
            '',
            '',
            `<div class="split-bars">${pl.channels.map((x) => `<div><small>${esc(x.name)}</small><i style="width:${(x.now / top) * 100}%"></i><i class="next" style="width:${(x.next / top) * 100}%"></i></div>`).join('')}</div>`,
          ),
    ],
  ];
  const sum = `<dl class="sum">${[
    ['Billed', e.revenue, 'btn'],
    ['Freelancers', -e.freelancers, 'free'],
    ['Platform fees', -e.fees, 'fees'],
    ['Tools', -e.tools, 'tools'],
    [`Your time, ${e.hours.toLocaleString('en-GB')} h at €${settings.rate}`, -e.time, 'time'],
    [e.profit < 0 ? 'Lost' : 'Kept', e.profit, 'kept'],
  ]
    .map(([n, v, c]) => `<div><dt><i class="k-${c}"></i>${n}</dt><dd>${eur(v)}</dd></div>`)
    .join('')}</dl>`;
  return {
    html: /* HTML */ `<h1>See what your studio really <em>keeps</em></h1>
      <p class="lede">
        Market Muse shows what is left from each client, video and campaign once everyone is paid,
        including you.
      </p>
      <div class="cta">
        <a class="btn" href="#overview">${isOwn() ? 'Open my studio' : 'Explore the demo studio'}</a
        ><a class="btn ghost" href="#data">Add my own data</a>
      </div>
      <div class="cards">
        ${cards.map(([v, t, d, fig]) => `<a class="feature" href="#${v}">${fig ? `<div class="viz">${fig}</div>` : ''}<h2>${icon(v)}${t}</h2><p>${d}</p>${learn(said[v])}</a>`).join('')}
      </div>
      ${isOwn() ? '' : '<p class="note mid">These figures come from the demo studio. Its clients and results are invented.</p>'}
      <div class="part job">
        <h2>That <span id="hJob">€3,000</span> job. How much did you keep?</h2>
        <p class="lede">Move the sliders to match a job of your own.</p>
        <div class="panel">
          <div id="hStrip">
            ${[
              ['kept', 'You keep'],
              ['free', 'Freelancers'],
              ['fees', 'Platform'],
              ['time', 'Your time'],
            ]
              .map(
                ([k2, n]) =>
                  `<div style="--c:var(--${k2})"><span>${n}</span><strong></strong><small></small></div>`,
              )
              .join('')}
          </div>
          <p class="learn">${icon('overview')}<span id="hOut" aria-live="polite"></span></p>
          <div class="sliders">
            ${T.map(([id, n, lo, hi, st, v, u, c]) => `<label style="--c:var(--${c})"><span>${n}<output id="o-${id}"></output></span><input type="range" id="h-${id}" min="${lo}" max="${hi}" step="${st}" value="${v}" data-u="${u}"></label>`).join('')}
          </div>
        </div>
      </div>
      ${
        projects.length && f.length
          ? `<div class="part"><h2>${isOwn() ? 'What your numbers show' : 'What it found in the demo studio'}</h2><p class="lede">${isOwn() ? 'The results most worth acting on.' : 'Three results worth acting on, from the sample data.'}</p><div class="cards trio">${f.map((i) => `<a class="feature" href="#${i.client ? 'clients/' + encodeURIComponent(i.client) : i.view}">${gauge(i.figure)}<h3>${esc(i.title)}</h3><p>${esc(i.text)}</p><span class="go">${i.client ? 'Test a fix' : 'See ' + i.view}</span></a>`).join('')}</div></div>`
          : ''
      }
      <div class="panel check-it">
        <div>
          <h2>${icon('method')}Figures you can check</h2>
          <p>
            Every number comes from a formula you can read. AI only answers the questions you write,
            and it receives totals, not project names.
          </p>
          <a class="btn ghost" href="#method">See every formula</a>
        </div>
        ${projects.length ? sum : ''}
      </div>`,
    wire() {
      const run = () => {
        const v = Object.fromEntries(
          T.map(([id, , , , , , u]) => {
            const n = +$('#h-' + id).value;
            fill($('#h-' + id));
            $('#o-' + id).textContent = u === '€' ? eur(n) : u === '%' ? n + '%' : n + ' h';
            return [id, n];
          }),
        );
        const r = E.economics(
          [
            {
              revenue: v.billed,
              freelancers: v.free,
              tools: 0,
              platform_fee: (v.billed * v.fee) / 100,
              hours: v.hours,
              units: 1,
            },
          ],
          settings.rate,
        );
        const whole = Math.max(r.revenue, r.cost) || 1;
        [r.profit, r.freelancers, r.fees, r.time].forEach((x, i) => {
          const el = $('#hStrip').children[i];
          const sh = Math.max(0, x) / whole;
          el.style.setProperty('--s', sh);
          el.classList.toggle('none', sh < 0.004);
          el.dataset.tip = `${el.children[0].textContent}\n${eur(x)}`;
          el.children[1].textContent = eur(x);
          el.children[2].textContent = r.revenue ? pct(x / r.revenue) : '';
        });
        $('#hJob').textContent = eur(v.billed);
        const need = E.priceFor(r.cost - r.fees, v.fee / 100, settings.target);
        $('#hOut').textContent =
          `${r.profit >= 0 ? `You keep ${eur(r.profit)}${r.revenue ? `, or ${pct(r.margin)}` : ''}` : `You lose ${eur(-r.profit)}`}, after paying yourself €${settings.rate} an hour. ` +
          (need == null
            ? ''
            : need > r.revenue
              ? `To keep ${pct(settings.target)}, charge ${eur(need)}.`
              : `That meets a ${pct(settings.target)} target.`);
      };
      T.forEach(([id]) => ($('#h-' + id).oninput = run));
      run();
    },
  };
}
