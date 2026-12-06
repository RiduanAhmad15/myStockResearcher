# myStockResearcher — "Check News"

A research dashboard for US and Singapore (SGX) counters, running as a single Cloudflare Worker at
**https://stkres.listedin.org**.

## Features
- **Scrolling ticker**: NASDAQ, STI, DJI, S&P 500, USD/SGD, EUR/SGD, SGD/MYR, SGD/IDR, BTC (refreshes every minute).
- **Watchlist tab**: pick from a preset list or type any Yahoo ticker (SGX uses `.SI`, e.g. `C6L.SI`). Saved in your browser.
- **🔍 Check News button**: for each counter, loads and shows expandable sections for
  - 📊 company performance (1W/1M/3M/6M/YTD/1Y returns, 52-week range, 1-year chart)
  - 📰 recent news (Google News, last 14 days)
  - 💬 forum chatter (StockTwits bull/bear ratio for US listings, Reddit)
  - 🎯 analyst targets and consensus (Yahoo Finance)
  - 🧙 **Guru**: Claude (Opus 5.5) with live web search weighs news, analysts, forums, industry peers and the overall
    market, then gives a verdict, catalysts, risks, levels and advice. Results are cached for 6 hours per counter per day.
- **Top 3 global market-moving news**, ranked by Claude with an impact note.

Default list: SIA, Singtel, Olam (SG); Boeing, Roblox, UiPath, UNH, GlobalFoundries, SEALSQ (LAES), Nike, Uber,
Viking Therapeutics (US).

## Setup
```bash
npm install
npx wrangler secret put ANTHROPIC_API_KEY   # enables Guru + news ranking
npx wrangler secret put ACCESS_CODE         # optional: protects the Guru (it costs API credit)
npm run deploy
```
`npm run dev` runs it locally (put secrets in `.dev.vars`).

### Auto-deploy
`.github/workflows/deploy.yml` deploys on every push to `main`. Add repository secrets
`CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers", plus Zone › DNS edit for listedin.org) and
`CLOUDFLARE_ACCOUNT_ID`.

## Architecture
- `src/index.ts`: Worker API (static UI in `public/` is bundled into the Worker as text) (`/api/markets`, `/api/stock`, `/api/global-news`, `/api/guru`, `/api/config`) with
  edge caching. 
- Data sources are free public feeds; any one can fail without breaking the rest of the card.

_For research and education only. Not financial advice._
