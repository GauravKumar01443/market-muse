# Market Muse

[![Test](https://github.com/GauravKumar01443/market-muse/actions/workflows/test.yml/badge.svg)](https://github.com/GauravKumar01443/market-muse/actions/workflows/test.yml)

Profit and campaign analytics for small creative studios.

**[Open the live app](https://gauravkumar01443.github.io/market-muse/)** with sample data. No sign-up; anything you add stays in your browser.

A studio can see what it bills. It is much harder to see what it keeps once freelancers, marketplace fees, extra revision rounds and the owner's own hours are paid. Market Muse works that out per client, per type of work and per campaign, then helps decide what to change.

![Landing page](docs/landing.png)

The demo studio, its clients and its results are invented. Add your own records under Data and the sample disappears.

## Questions it answers

- **Which clients are worth keeping?** Margin against billing, with hours as bubble size. Open a client to replay its projects with a higher price, fewer revisions or no platform fee.
- **What should the next job cost?** A price built from past costs of the same kind of work, which becomes a printable quote.
- **Did a campaign pay back?** Return after creative cost, not only ad spend, against the brand's break-even point.
- **Where should the ad budget go?** A suggested split per brand and the profit expected at different budgets.

There is also a monthly overview, a private studio report, a client report without studio costs, CSV import and export, and written questions answered from the records.

![Ask page](docs/ask.png)

## Decisions worth explaining

**The owner's time is a cost.** Leaving it out makes a 40-hour job look as good as a 10-hour one.

**Prices are solved, not marked up.** Marketplace fees grow with the price, so the target price is `cost / (1 - fee - margin)`.

**Budgets are planned per brand.** Each client pays for its own ads, so moving money between brands is not a real option.

**The planner shows its assumption.** Expected sales follow `past sales x (new spend / past spend)^b`. The value of `b` is chosen by the user, not measured, so the result is shown as a range. A controlled test would be needed to measure it.

**Answers are calculated, not generated.** Every figure and chart comes from tested functions in `src/engine.js`. `src/reply.js` finds the figure and the names in a written question and calculates the answer. If it does not recognise a word, it says so instead of guessing. The live app uses no language model.

**Unpaid is not lost.** An unpaid invoice is shown as money owed, unbilled work as unbilled, and only a real shortfall as a loss. A missing payment record is reported as unknown.

**Two tabs cannot silently overwrite each other.** Each tab knows the version it started from, so changes are joined. See the [data model](docs/data-model.md).

## Limits

- Records live in one browser. Moving to another device means a CSV export and import.
- Written questions work in English and cover the figures in the records. Anything else is refused rather than guessed.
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

## Structure

| Path                           | What it holds                                             |
| ------------------------------ | --------------------------------------------------------- |
| `src/engine.js`                | Calculations, budget planner, CSV parsing. No DOM         |
| `src/views/`                   | One file per page                                         |
| `src/charts.js`                | SVG charts                                                |
| `src/reply.js`                 | Answers to written questions                              |
| `src/state.js`, `src/cloud.js` | Local data, accounts and saving                           |
| `src/model.js`                 | Records, ids and links ([data model](docs/data-model.md)) |
| `netlify/`                     | Functions for saved data and questions                    |
| `tests/`                       | Calculations and storage rules                            |

Plain JavaScript with no framework: the app is a set of pages over one small state object, and esbuild bundles it.

## Deploy

Every push to `main` that passes the checks publishes the static version to GitHub Pages (`.github/workflows/pages.yml`). `npm run build:pages` makes the same files in `dist`.

### Optional server version

The repository also holds Netlify functions for saved accounts and for answers by a language model. Neither is part of the live app. The storage rules are covered by tests, but accounts have not been used in production.

To run it, import the repository in Netlify and turn on Identity for accounts. For the language model, set `ASK_AI=on` before building; each answer uses Netlify credits. Questions are limited to 6 a minute, 10 a day for the site and 5 a day for each visitor. `ASK_DAILY_LIMIT` and `ASK_DAILY_LIMIT_PER_VISITOR` change the daily numbers.
