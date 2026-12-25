# Market Muse

A profit and campaign analytics app for small creative studios. It shows what is really kept from each client, video and campaign after freelancers, tools, platform fees and the owner's own time.

![Market Muse landing page](docs/landing.png)

**The demo uses invented data.** Add your own under Data; the sample then disappears.

## Features

- **Overview:** where each euro billed goes, with findings that show their arithmetic
- **Clients:** margin and earnings per hour, plus a page for each client to test a price rise, fewer revisions or a direct contract
- **Production:** cost per deliverable, revisions against margin, and a price calculator that creates a client quote
- **Campaigns:** ROI with creative cost, by channel or brand, compared with break-even
- **Budget:** a suggested split across channels for each brand, allowing for falling returns
- **Ask:** three calculated answers that always work, and free questions answered by Claude from totals, never project or campaign names
- **Charts:** every chart shows its values on hover, most lead to detail on click, and each comes with a calculated insight
- **Report:** a private studio report, a client report that leaves out studio costs, or a quote, all printable to PDF
- **Data:** add, edit, delete, import and export
- **Accounts:** optional sign-in that saves data across devices and warns before overwriting newer changes

## Deploy to Netlify

1. Push this folder to a GitHub repository.
2. In Netlify, add a new project from that repository. Settings come from `netlify.toml`.
3. **Accounts:** in the project's Identity settings, choose Enable Identity. Registration is open to anyone by default; switch to invite only if you prefer. The Sign in button appears once this is on.
4. **AI:** Ask uses Netlify AI Gateway, included in credit-based plans, with no API key. It activates after the first production deploy, so deploy once more if Ask says the AI is unavailable. It spends your Netlify credits; each visitor is limited to 6 questions a minute.

From a computer instead (Node.js 22.18 or later): `npm install`, `npx netlify-cli login`, then `npx netlify-cli deploy --prod`.

Do not drag the folder onto Netlify. The pages would work, but accounts and AI would not.

### Check after deploying

- [ ] Create an account, confirm the email, add a project, then sign in on a second device and find it there
- [ ] Ask a question and compare the figures in the answer with the tables
- [ ] Use "Forgot password?" and follow the link

If other people will create accounts, you are storing their business data. Add a privacy notice with your contact details first.

## Run it

Open `public/index.html`. Everything except accounts and AI works offline.

    npm install
    npm test         # calculations and storage rules
    npm run check    # types
    npm run build    # rebuilds public/auth.js

## How the numbers work

- Profit = billed − freelancers − tools − platform fees − (hours × hourly value)
- Target price = cost before platform fees ÷ (1 − platform fee % − target margin %)
- Campaign profit = sales × product margin − ad spend − creative cost
- Expected sales in the planner = past sales × (new spend ÷ past spend)^b, where b is an assumption you choose

## Code

| File | Purpose |
|---|---|
| `public/engine.js` | Calculations, budget planner and CSV handling |
| `public/app.js` | Screens, charts and editing |
| `public/cloud.js` | Accounts and saving |
| `netlify/functions/ask.mts` | AI answers |
| `netlify/functions/workspace.mts`, `netlify/lib/workspace.mts` | Saved data |
| `tests/` | Automated tests |
| `docs/PROJECT_BRIEF.md` | The product brief |
