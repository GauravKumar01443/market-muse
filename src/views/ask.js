import * as E from '../engine.js';
import { $ } from '../dom.js';
import { heading, icon } from '../components.js';
import { AI } from '../flags.js';
import { reply } from '../reply.js';
import { state } from '../state.js';

export function ask({ projects, campaigns }) {
  const qs = [
    ['price', 'Which client should I raise prices for first?', 'clients'],
    ['budget', 'Which ad budget should move, and where?', 'budget'],
    ['margin', 'What is hurting my margin most?', 'overview'],
  ];
  return {
    html: /* HTML */ `<h1>Ask about your numbers</h1>
      <p class="lede">
        ${AI ? 'Quick answers are calculated from your records. For anything else, write your own question for the AI.' : 'Every answer is calculated from your records. Pick a question or write your own.'}
      </p>
      <div class="cards trio">
        ${qs.map(([k, q, i]) => `<button type="button" class="feature" data-q="${k}">${icon(i)}<h3>${q}</h3><span class="go">Show the answer</span></button>`).join('')}
      </div>
      <div class="panel check-it ask">
        <form id="askForm">
          ${heading('ask', `<label for="q">${AI ? 'Ask the AI' : 'Ask your own question'}</label>`)}
          <textarea
            id="q"
            maxlength="500"
            required
            placeholder="For example: how did product renders do compared with 3D films?"
          ></textarea>
          <button class="primary" id="askBtn">Ask</button>
          <p class="note">
            ${AI ? `The AI gets client, deliverable, month, brand and channel totals for the selected period, never project or campaign names${state.settings.hide ? '. Client names are hidden' : '. To hide client names too, turn that on under Assumptions'}.` : 'Ask in English about profit, margin, billing, hours, costs, ad spend or return, by client, deliverable, channel or month. Your question stays in this browser.'}
          </p>
        </form>
        <div id="log" class="frame" aria-live="polite"></div>
      </div>`,
    wire() {
      const draw = () => {
        if (!state.log.length) {
          $('#log').innerHTML = '<p class="note">Your answers appear here.</p>';
          return;
        }
        $('#log').replaceChildren(
          ...state.log.map((m) => {
            const d = document.createElement('article');
            const h = document.createElement('h3');
            const t = document.createElement('p');
            const f = document.createElement('small');
            h.textContent = m.q;
            t.textContent = m.a;
            f.textContent = m.by;
            d.append(h, t, f);
            if (m.link) {
              const a = document.createElement('a');
              a.href = m.link[0];
              a.textContent = m.link[1];
              if (m.brand)
                a.onclick = () => {
                  state.plan.brand = m.brand;
                  state.plan.client_id = null;
                  state.plan.total = null;
                };
              d.append(a);
            }
            return d;
          }),
        );
      };
      const linked = (r) => ({
        brand: r.budget,
        link: r.client
          ? ['#clients/' + encodeURIComponent(r.client), 'Test new terms for ' + r.client]
          : r.budget
            ? ['#budget', 'Open the plan for ' + r.budget]
            : null,
      });
      const add = (m) => {
        state.log.unshift(m);
        state.log.length = Math.min(state.log.length, 12);
        if ($('#log')) draw();
      };
      document.querySelectorAll('[data-q]').forEach(
        (b) =>
          (b.onclick = () => {
            const r = E.answer(b.dataset.q, projects, campaigns, state.settings);
            add({
              q: b.querySelector('h3').textContent,
              a: r.text,
              by: 'Calculated from your records',
              ...linked(r),
            });
          }),
      );
      $('#askForm').onsubmit = async (ev) => {
        ev.preventDefault();
        const btn = $('#askBtn');
        const question = $('#q').value.trim();
        if (!question) return;
        const own = () => {
          const r = reply(question, projects, campaigns, state.settings);
          add({
            q: question,
            a: r.text,
            by: r.found === false ? 'Not answered' : 'Calculated from your records',
            ...linked(r),
          });
          if (r.found !== false) $('#q').value = '';
        };
        if (!AI) return own();
        btn.disabled = true;
        btn.textContent = 'Asking…';
        let a;
        let by = 'Written by AI. Check figures against the tables before acting.';
        try {
          const r = await fetch('/api/ask', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              question,
              summary: E.summary(projects, campaigns, state.settings),
            }),
          });
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.answer) a = j.answer;
          else {
            by = 'Not answered';
            a =
              j.error ||
              (r.status === 429 &&
                'Too many questions in a short time. Wait a minute, then ask again.');
          }
        } catch {
          by = 'Not answered';
        }
        add({
          q: question,
          a:
            a ||
            'The AI is not available on this copy of the site. The quick answers above still work.',
          by,
        });
        if (btn.isConnected) {
          btn.disabled = false;
          btn.textContent = 'Ask';
          if (by !== 'Not answered') $('#q').value = '';
        }
      };
      draw();
    },
  };
}
