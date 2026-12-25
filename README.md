# Market Muse

[![Test](https://github.com/GauravKumar01443/market-muse/actions/workflows/test.yml/badge.svg)](https://github.com/GauravKumar01443/market-muse/actions/workflows/test.yml)

Profit and campaign analytics for small creative studios.

A studio can see what it bills. It is much harder to see what it keeps once freelancers, marketplace fees, extra revision rounds and the owner's own hours are paid. Market Muse works that out per client, per type of work and per campaign, then helps decide what to change.

![Landing page](docs/landing.png)

The demo studio, its clients and its results are invented. Add your own records under Data and the sample disappears.

## Questions it answers

- **Which clients are worth keeping?** Margin against billing, with hours as bubble size. Open a client to replay its projects with a higher price, fewer revisions or no platform fee.
- **What should the next job cost?** A price built from past costs of the same kind of work, which becomes a printable quote.
- **Did a campaign pay back?** Return after creative cost, not only ad spend, against the brand's break-even point.
- **Where should the ad budget go?** A suggested split per brand and the profit expected at different budgets.

There is also a monthly overview, a private studio report, a client report without studio costs, CSV import and export, optional accounts, and written questions answered from the records.

## Decisions worth explaining

**The owner's time is a cost.** Leaving it out makes a 40-hour job look as good as a 10-hour one.

**Prices are solved, not marked up.** Marketplace fees grow with the price, so the target price is `cost / (1 - fee - margin)`.

**Budgets are planned per brand.** Each client pays for its own ads, so moving money between brands is not a real option.

**The planner shows its assumption.** Expected sales follow `past sales x (new spend / past spend)^b`. The value of `b` is chosen by the user, not measured, so the result is shown as a range. A controlled test would be needed to measure it.

**The language model does no arithmetic for the dashboard.** Every figure and chart comes from tested functions in `src/engine.js`. Written questions are answered by `src/reply.js`, which finds the figure and names in a question and calculates the answer; it says so when it cannot. Claude can answer them instead when it is switched on, and then receives totals, never project or campaign names.

**Two devices cannot silently overwrite each other.** A save only succeeds on top of the version that device last read.

## Limits

- Correlation only. The revisions chart shows a pattern, not a cause.
- Campaign sales are whatever the ad platform reported, which can count one sale twice.
- One product margin applies to all brands. Real brands differ.
- Everything is shown in euros. A CSV may hold USD or GBP if each row has `currency` and `exchange_rate` (euros for one unit); without a rate the file is refused. No direct links to ad platforms.
- Payments are optional. A project without a recorded payment is reported as unknown, not as unpaid.

## Run it

Needs Node.js 22.18 or later.

```
npm install
npm run dev      # http://localhost:8000
npm test
npm run lint
```

Accounts and Claude need Netlify and stay off locally. Everything else works.

## Structure

| Path                           | What it holds                                             |
| ------------------------------ | --------------------------------------------------------- |
| `src/engine.js`                | Calculations, budget planner, CSV parsing. No DOM         |
| `src/views/`                   | One file per page                                         |
| `src/charts.js`                | SVG charts                                                |
| `src/state.js`, `src/cloud.js` | Local data, accounts and saving                           |
| `src/model.js`                 | Records, ids and links ([data model](docs/data-model.md)) |
| `netlify/`                     | Functions for saved data and questions                    |
| `tests/`                       | Calculations and storage rules                            |

Plain JavaScript with no framework: the app is a set of pages over one small state object, and esbuild bundles it.

## Deploy

Import the repository in Netlify; `netlify.toml` has the settings. Turn on Identity for accounts. Answers by Claude are off by default because they use Netlify credits. To turn them on, set `ASK_AI=on` before building; they then use Netlify AI Gateway.

`npm run build:pages` makes a version for any static host, such as GitHub Pages, in `dist`. It has no accounts and no server.

Questions are counted on the server. The defaults are 10 a day for the site and 5 for each visitor, chosen to stay inside Netlify's free monthly credits, plus 6 a minute; set `ASK_DAILY_LIMIT` and `ASK_DAILY_LIMIT_PER_VISITOR` to change the daily numbers. If the count cannot be saved, the question is not sent.
