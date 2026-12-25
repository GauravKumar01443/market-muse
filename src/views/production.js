import * as E from '../engine.js';
import { $ } from '../dom.js';
import { empty, frame, heading, learn, legend, strip, table, margin } from '../components.js';
import { esc, eur, mon, money, pct } from '../format.js';
import { revisionChart } from '../charts.js';
import { newId } from '../model.js';
import { saveWork, state } from '../state.js';

export function production({ projects }) {
  if (!projects.length) return { html: empty('projects') };
  const settings = state.settings;
  const ts = E.group(projects, 'type', settings.rate).sort(
    (a, b) => (b.margin ?? -9) - (a.margin ?? -9),
  );
  const billed = projects.filter((r) => r.revenue > 0);
  const trendline = E.fit(
    billed.map((r) => ({ x: r.revisions, y: E.economics([r], settings.rate).margin })),
  );
  return {
    html: /* HTML */ `<h1>
        ${ts.length > 1 ? `${esc(ts[0].name)} work leaves the best margin` : 'What your work costs to make'}
      </h1>
      <p class="lede">
        Compare what each deliverable costs with what you charge, then price the next job from your
        own history.
      </p>
      <section>
        ${heading('production', 'What each deliverable costs')}
        ${legend()}${table(
          [
            'Deliverable',
            '<Where the money went',
            'Projects',
            'Units',
            'Cost each',
            'Price each',
            'Earned per hour',
            'Margin',
          ],
          ts.map(
            (t) =>
              `<tr><td>${esc(t.name)}</td><td class="strip-cell">${strip(t)}</td><td>${t.n}</td><td>${t.units}</td><td>${t.costPerUnit == null ? 'n/a' : eur(t.costPerUnit)}</td><td>${t.pricePerUnit == null ? 'n/a' : eur(t.pricePerUnit)}</td><td>${t.earnedPerHour == null ? 'n/a' : eur(t.earnedPerHour)}</td><td>${margin(t.margin)}</td></tr>`,
          ),
        )}
        <p class="note" style="margin-top:12px">
          Cost includes your time but not platform fees, which depend on where the job was sold.
        </p>
        ${learn(E.insight.types(projects, settings))}
      </section>
      <div class="part">
        <h2>Price the next job</h2>
        <p class="lede">Uses the average cost of similar projects in the selected period.</p>
        <div class="panel check-it pricer">
          <div class="fields">
            <label
              >Deliverable<select id="qType">
                ${ts.map((t) => `<option>${esc(t.name)}</option>`).join('')}
              </select></label
            >
            <label>Units<input id="qUnits" type="number" min="1" value="1" /></label>
            <label>Revision rounds<input id="qRev" type="number" min="0" value="2" /></label>
            <label
              >Hours per revision round<input id="qHrs" type="number" min="0" step="0.5" value="3"
            /></label>
            <label
              >Platform fee, %<input id="qFee" type="number" min="0" max="90" value="0"
            /></label>
          </div>
          <div id="qOut" class="frame" aria-live="polite"></div>
        </div>
      </div>
      <div class="card">
        ${trendline && trendline.n >= 8 ? frame('Margin with each extra round', `${trendline.slope < 0 ? '−' : '+'}${Math.abs(Math.round(trendline.slope * 100))} points`, `<ul class="legend"><li><i class="k-kept"></i>Meets ${pct(settings.target)}</li><li><i class="k-free"></i>Below ${pct(settings.target)}</li></ul>`, '<div class="chart" id="c2"></div>') : frame('Projects compared', billed.length, `<ul class="legend"><li><i class="k-kept"></i>Meets ${pct(settings.target)}</li><li><i class="k-free"></i>Below ${pct(settings.target)}</li></ul>`, '<div class="chart" id="c2"></div>')}
        ${heading('overview', 'Revisions and margin')}
        <p>
          Each dot is a project, and the line shows the overall direction. A pattern here is a
          reason to look closer, not proof that revisions alone cause it.
        </p>
        ${learn(E.insight.revisions(projects, settings))}
      </div>
      <section>
        ${heading('data', 'Projects')}
        ${table(
          ['Project', '<Client', 'Month', 'Billed', 'Hours', 'Revisions', 'Profit', 'Margin'],
          projects
            .map((r) => ({ r, e: E.economics([r], settings.rate) }))
            .sort((a, b) => a.e.profit - b.e.profit)
            .map(
              ({ r, e }) =>
                `<tr><td>${esc(r.project)}</td><td class="l">${esc(r.client)}</td><td>${mon(r.month)}</td><td>${eur(r.revenue)}</td><td>${r.hours}</td><td>${r.revisions}</td><td>${money(e.profit)}</td><td>${margin(e.margin)}</td></tr>`,
            ),
          true,
        )}
      </section>`,
    draw: () => revisionChart($('#c2'), projects),
    wire() {
      const num = (id) => Math.max(0, Number($(id).value) || 0);
      const run = () => {
        const q = E.quote(projects, {
          type: $('#qType').value,
          units: num('#qUnits'),
          revisions: num('#qRev'),
          hoursPerRevision: num('#qHrs'),
          feeRate: num('#qFee') / 100,
          rate: settings.rate,
          target: settings.target,
        });
        $('#qOut').innerHTML =
          q && q.price != null && Number.isFinite(q.price)
            ? `<div class="head"><p><span>Charge at least</span><strong class="price">${eur(q.price)}</strong></p></div><p>Expected cost ${eur(q.cost)}, plus fees and your ${pct(settings.target)} margin. At your past prices this would be ${eur(q.pastPrice)}. Based on ${q.n} project${q.n > 1 ? 's' : ''} averaging ${q.avgRevisions.toFixed(1)} revision rounds.${q.kept ? ' Saving that many hours per round would leave no time for the job itself, so this price keeps the full time. Check the hours per round.' : ''}</p><button type="button" class="primary" id="mkQuote">Create a client quote</button>`
            : q && q.problem
              ? `<div class="head"><p><strong>No safe price yet</strong></p></div><p>${{ units: 'Enter how many units the job has.', history: 'Your past jobs of this type have no units recorded, so the cost of one cannot be worked out. Add the units under Data.', costs: 'Your past jobs of this type have no costs or hours recorded, so any price would be a guess. Add them under Data.' }[q.problem]}</p>`
              : '<div class="head"><p><strong>No price works</strong></p></div><p>The platform fee and target margin together take the whole price. Lower one of them.</p>';
        if ($('#mkQuote'))
          $('#mkQuote').onclick = () => {
            const fee = num('#qFee') / 100;
            const units = num('#qUnits');
            const rev = num('#qRev');
            state.quote = {
              id: newId(),
              created_at: new Date().toISOString(),
              type: $('#qType').value,
              units,
              revisions: rev,
              cost: q.cost,
              fee,
              price: Math.ceil(q.price / 50) * 50,
              extra:
                Math.ceil(
                  (E.priceFor(num('#qHrs') * settings.rate, fee, settings.target) || 0) / 5,
                ) * 5,
              client: '',
              title: '',
              days: 14,
            };
            state.report.kind = 'quote';
            saveWork();
            location.hash = '#report';
          };
      };
      document
        .querySelectorAll('.pricer input,.pricer select')
        .forEach((i) => i.addEventListener('input', run));
      run();
    },
  };
}
