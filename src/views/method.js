import { ACCOUNTS, AI } from '../flags.js';
import { pct, x1 } from '../format.js';
import { heading } from '../components.js';
import { state } from '../state.js';

export function method() {
  const settings = state.settings;
  return {
    html: /* HTML */ `<h1>How Market Muse works</h1>
      <p class="lede">
        Every figure comes from fixed formulas you can check by hand.
        ${AI ? 'AI is used only for questions you write on the Ask page; the quick answers there are calculated.' : 'That includes the answers on the Ask page, which are calculated from your records without AI.'}
      </p>
      <div class="cards">
        <div class="card">
          <div class="frame">
            <p class="formula">
              <span>Formula</span>Billed − freelancers − tools − platform fees − (your hours ×
              €${settings.rate})
            </p>
          </div>
          ${heading('overview', 'Project profit')}
          <p>
            Your own time counts as a cost. Without it, a job that takes 40 hours looks as good as
            one that takes 10.
          </p>
        </div>
        <div class="card">
          <div class="frame">
            <p class="formula">
              <span>Formula</span>Costs before platform fees ÷ (1 − platform fee % − target margin
              %)
            </p>
          </div>
          ${heading('production', 'Price to reach a target margin')}
          <p>
            Platform fees rise with the price, so adding a margin on top of costs is not enough.
          </p>
        </div>
        <div class="card">
          <div class="frame">
            <p class="formula">
              <span>Formula</span>Sales × product margin − ad spend − creative cost
            </p>
          </div>
          ${heading('campaigns', 'Campaign profit')}
          <p>
            Break-even return is 1 ÷ product margin. At ${pct(settings.gross)}, a campaign needs
            ${x1(1 / settings.gross)} to pay back.
          </p>
        </div>
        <div class="card">
          <div class="frame">
            <p class="formula">
              <span>Formula</span>Expected sales = past sales × (new spend ÷ past spend)<sup>b</sup>
            </p>
          </div>
          ${heading('budget', 'Budget planner')}
          <p>
            With b below 1, each extra euro brings in less than the last. The planner moves money
            until the next euro earns the same everywhere, within your change limit. The value of b
            is an assumption (0.85, 0.7 or 0.5), not something measured from your campaigns. Only a
            controlled test can measure it. Each brand is planned alone, because one client’s money
            cannot pay for another’s ads.
          </p>
        </div>
      </div>
      <div class="cards trio">
        <div class="card">
          ${heading('clients', 'Testing new terms')}
          <p>
            Open a client to replay its projects with a new price, fewer revision rounds or no
            platform fee. Hours saved are the rounds above your limit × hours per round. It assumes
            the client still buys the same work, which a real price rise can change.
          </p>
        </div>
        <div class="card">
          ${heading('data', 'Your data')}
          <p>
            ${ACCOUNTS ? 'Without an account, records stay in this browser. If you sign in, they are also saved to your account on servers in Frankfurt, and only you can load them.' : 'Records stay in this browser and are not sent anywhere. To use them on another device, export them as CSV and import them there.'}
            ${AI ? 'The AI receives totals when you press Ask, never project or campaign names.' : ''}
          </p>
        </div>
        <div class="card">
          ${heading('method', 'What it cannot tell you')}
          <p>
            It shows patterns, not causes. Campaign sales are only as reliable as the ad platform
            that reported them, and results from a handful of projects can change with the next one.
          </p>
        </div>
      </div>`,
  };
}
