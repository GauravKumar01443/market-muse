import * as E from '../engine.js';
import { $ } from '../dom.js';
import { empty, learn, legend, strip, table } from '../components.js';
import { esc, eur, mon, money, pct } from '../format.js';
import { revisionChart } from '../charts.js';
import { state } from '../state.js';

export function production({ projects }) {
  if (!projects.length) return { html: empty('projects') };
  const settings = state.settings;
  const ts = E.group(projects, 'type', settings.rate).sort(
    (a, b) => (b.margin ?? -9) - (a.margin ?? -9),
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
        <h2>What each deliverable costs</h2>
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
              `<tr><td>${esc(t.name)}</td><td class="strip-cell">${strip(t)}</td><td>${t.n}</td><td>${t.units}</td><td>${t.costPerUnit == null ? 'n/a' : eur(t.costPerUnit)}</td><td>${t.pricePerUnit == null ? 'n/a' : eur(t.pricePerUnit)}</td><td>${t.earnedPerHour == null ? 'n/a' : eur(t.earnedPerHour)}</td><td>${pct(t.margin)}</td></tr>`,
          ),
        )}
        <p class="note" style="margin-top:12px">
          Cost includes your time but not platform fees, which depend on where the job was sold.
        </p>
        ${learn(E.insight.types(projects, settings))}
      </section>
      <section>
        <h2>Price the next job</h2>
        <p class="note">Uses the average cost of similar projects in the selected period.</p>
        <div class="quote">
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
          <div id="qOut" aria-live="polite"></div>
        </div>
      </section>
      <section>
        <h2>Revisions and margin</h2>
        <p class="note">
          Each dot is a project, and the line shows the overall direction. A pattern here is a
          reason to look closer, not proof that revisions alone cause it.
        </p>
        <div class="chart" id="c2"></div>
        ${learn(E.insight.revisions(projects, settings))}
      </section>
      <section>
        <h2>Projects</h2>
        ${table(
          ['Project', '<Client', 'Month', 'Billed', 'Hours', 'Revisions', 'Profit', 'Margin'],
          projects
            .map((r) => ({ r, e: E.economics([r], settings.rate) }))
            .sort((a, b) => a.e.profit - b.e.profit)
            .map(
              ({ r, e }) =>
                `<tr><td>${esc(r.project)}</td><td class="l">${esc(r.client)}</td><td>${mon(r.month)}</td><td>${eur(r.revenue)}</td><td>${r.hours}</td><td>${r.revisions}</td><td>${money(e.profit)}</td><td>${pct(e.margin)}</td></tr>`,
            ),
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
            ? `<h3>Charge at least</h3><p class="price">${eur(q.price)}</p><p>Expected cost ${eur(q.cost)}, plus fees and your ${pct(settings.target)} margin. At your past prices this would be ${eur(q.pastPrice)}. Based on ${q.n} project${q.n > 1 ? 's' : ''} averaging ${q.avgRevisions.toFixed(1)} revision rounds.</p><button type="button" class="primary" id="mkQuote">Create a client quote</button>`
            : '<h3>No price works</h3><p>The platform fee and target margin together take the whole price. Lower one of them.</p>';
        if ($('#mkQuote'))
          $('#mkQuote').onclick = () => {
            const fee = num('#qFee') / 100;
            const units = Math.max(1, num('#qUnits'));
            const rev = num('#qRev');
            state.quote = {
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
            location.hash = '#report';
          };
      };
      document
        .querySelectorAll('.quote input,.quote select')
        .forEach((i) => i.addEventListener('input', run));
      run();
    },
  };
}
