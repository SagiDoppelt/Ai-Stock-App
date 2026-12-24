# StockScope AI

A personal investing companion: a portfolio, interests, a news feed that learns from your feedback, short AI explanations, and an assistant you can chat with. The app's interface is in Hebrew (right to left).

**The four main areas** (Hebrew names as they appear in the app)

- **For you (בשבילך):** portfolio summary, important updates and your personal feed.
- **My portfolio (התיק שלי):** add a stock with just two fields: which stock, and the price you paid.
- **Explore (גילוי):** search companies, topics and industries.
- **My interests (תחומי העניין שלי):** what you care about, and what the app has learned from your yes / no / skip feedback.

Every screen has an **"Ask the assistant"** button. The research tools (market overview, opportunities, screener, technical and fundamental analysis, reports, watchlist) are under "Advanced tools". The site works on phones and can be installed on the home screen.

> **The app does not give investment advice.** Every "opportunity" is the output of fixed rules applied to data, shown with its evidence and risks. The decision is yours.

## Run locally (two minutes, no keys needed)

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without keys the app runs in **demo mode**: fictional companies whose tickers start with `X-` (such as `X-CHIP`), with a demo banner. The local database (PGlite) is stored in your user folder at `~/.stockscope/pglite`, outside the project, because synced folders can lock its files. An existing database in `.data/pglite` is copied there on first run, and the original stays in place.

**Do not keep the project or the database in a synced folder** (OneDrive, Dropbox). Syncing interferes with the dev server and the database. Use `PGLITE_DIR` to store the database elsewhere. Only one process can open the local database at a time, so run a single server.

To use real data, copy `.env.example` to `.env.local` and fill in the keys (see [Services and costs](#services-and-costs)).

## Environment variables

All are optional for local use. Each one is explained in `.env.example`. Keep values only in `.env.local` or in your host's settings, never in git.

| Group | Variables |
|---|---|
| Market data | `FINNHUB_API_KEY`, `FMP_API_KEY`, `FMP_DAILY_LIMIT`, `FINNHUB_PER_MINUTE`, `SEC_USER_AGENT`, `DATA_MODE`, `TRACKED_SYMBOLS` |
| AI | `ANTHROPIC_API_KEY`, `AI_PROVIDER`, `AI_MODEL` |
| AI limits | `ASSISTANT_DAILY_LIMIT`, `ASSISTANT_GLOBAL_DAILY_LIMIT`, `AI_EXPLAIN_DAILY_LIMIT`, `AI_EXPLAIN_GLOBAL_DAILY_LIMIT` |
| Database | `DATABASE_URL` (required in production), `PGLITE_DIR` |
| Users | `BETTER_AUTH_SECRET` (required in production), `BETTER_AUTH_URL`, `OWNER_EMAILS`, `ADMIN_USER_IDS`, `ALLOWED_EMAILS`, `ALLOW_SIGNUP`, `REQUIRE_APPROVAL` |
| Scheduled jobs | `CRON_SECRET` |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | E2E tests (Playwright, demo mode with a temporary database) |
| `npm run db:generate` | Create a migration after changing `src/lib/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` (production) |

## Screens

| Path | Screen |
|---|---|
| `/` | **For you**: portfolio summary, important updates on holdings, the personal feed with "why am I seeing this" and feedback, suggested topics and companies to look at |
| `/portfolio` | **My portfolio**: add a stock with only its purchase price (quantity, date and fee are optional), edit and delete, value, profit/loss, sector allocation, updates on companies you hold |
| `/explore` | **Explore**: company search, topics, industries, latest news and reports |
| `/interests` | **My interests**: topics, free-form interests, a description in your own words, what was learned from feedback (with reset), suggestions |
| `/market` | Market overview (the previous dashboard), an advanced tool |
| `/opportunities` | Opportunity engine, filtered by source (earnings, technical, fundamental, geopolitical) |
| `/news` | Market news with category, sectors and source reliability |
| `/discover` | Stock screener (EPS and revenue growth, debt to equity, forward P/E) |
| `/stocks/[symbol]` | Full stock page: chart, metrics, growth, financial statements, segments, technical analysis, research score |
| `/fundamentals` | Fundamental analysis |
| `/technical` | Technical analysis: RSI, MACD, CCI, patterns, volume |
| `/reports` | Pre-market and post-market reports |
| `/watchlist` | Watchlists, sign-in required |
| `/assistant` | The assistant: questions and simple actions in a chat, sign-in required. Also available from the button on every screen |
| `/settings` | User preferences. Admins also manage accounts and see data connections and quotas here |
| `/access` | Waiting page for accounts that are not approved |

## Personalization

- **Topic model** (`src/lib/personalization/topics.ts`): 19 topics, keywords in Hebrew and English, explained links between topics, and a mapping of companies to topics.
- **Content pipeline** (`src/lib/content/model.ts`, `src/lib/services/content-service.ts`): market and company news, SEC filings, unusual price moves (5% or more) and new quarterly reports for companies you hold. Items are normalized, classified, deduplicated and stored in `content_items`. Refreshed on demand (at most every 10 minutes) and by a daily cron at `/api/cron/content`.
- **Ranking** (`src/lib/personalization/ranking.ts`): interests 35%, portfolio 25%, feedback 25%, importance and recency 15%. These are starting weights, adjustable in `DEFAULT_RANKING_CONFIG`. Every fifth item is reserved for discovery. Material updates on holdings are shown separately.
- **Learning** (`src/lib/personalization/learning.ts`): a positive and a negative counter for each topic and company. Weight = (positive − negative) / (positive + negative + 3), so a single negative mark gives −0.25 and does not remove a topic. Changing or undoing feedback subtracts exactly what was added.
- **Topic discovery** (`src/lib/personalization/discovery.ts`): topics close to your interests, your portfolio and what you marked as relevant, with an explanation. No topic is added without your approval.
- Ranking, learning and portfolio calculations are ordinary code and do not depend on AI.

## AI explanations

Available for news items, stocks, opportunities and reports (`src/lib/ai`). Every explanation has the same shape: a positive / negative / neutral label, one bottom line, up to 3 facts, and what to watch. The AI receives only the source and the data the app calculated. It is instructed not to invent numbers, not to recommend buying or selling, and to say so when there is no clear impact. Sign-in is required and there is a daily limit. Without an AI key the rest of the site works as usual.

## The assistant

It answers questions about your portfolio, stocks and updates, and performs simple actions: adding and removing a stock, following a topic, and managing the watchlist.

The code is in `src/lib/assistant`. The model runs in a loop on the server and uses the tools defined in `tools.ts`. The user ID always comes from the session, never from the model.

- **Changes need approval:** a tool that changes data only stores a proposal in `assistant_actions`. It runs only after you press approve (`/api/assistant/actions/[id]`), and at most once.
- **Limits:** `ASSISTANT_DAILY_LIMIT` (30 messages per user per day) and `ASSISTANT_GLOBAL_DAILY_LIMIT` (100 for everyone), reset at midnight Israel time. Each answer uses up to 8 steps and up to 8,000 tokens per step.
- **Privacy:** your questions, and the portfolio data and results the assistant needs for an answer, are sent to Anthropic. Conversations are stored in the database per user and can be deleted.
- **Cost:** every message is billed to the site owner's Anthropic account. A short question we measured cost about 2 US cents; complex questions cost more.
- **Tests:** the model is replaced by a mock, so there are no paid calls.

## Architecture

```
src/
  app/                 Screens (App Router) and API routes (app/api/*)
  components/          UI: primitives, charts, cards, forms
  lib/
    providers/         Provider layer: Finnhub, FMP, SEC EDGAR, Demo (one interface)
    services/          Data collection, in-memory cache, stock report assembly
    calc/              Pure calculations: indicators, patterns, fundamentals, scoring, screening, portfolio
    opportunities/     Opportunity engine and geopolitical impact map
    market/            NYSE trading calendar (holidays and short days 2025–2028) and New York time
    news/              News classification
    ai/                AI explanations (Anthropic)
    assistant/         The assistant: model loop, tools, proposals and limits
    personalization/   Topics, ranking and learning from feedback
    reports/           Building and storing market reports
    db/                Drizzle schema, connection, per-user data access
    auth.ts            Better Auth (email and password)
drizzle/               SQL migrations
tests/unit, tests/e2e  Tests
```

**Data flow:** screen → `services` → `providers` (real or demo) → `calc` and `opportunities` → display. Every value carries `DataMeta`: source, update time, freshness (real-time, delayed, end-of-day) and whether it is demo data. Missing data is shown as unavailable, never as an invented number.

### Opportunity engine

Each detector is a rule documented in the code (`src/lib/opportunities/engine.ts`, `src/lib/calc/patterns.ts`):

- **Earnings:** EPS surprise against consensus, accelerating revenue growth, expanding operating margin.
- **Fundamental:** growth at a reasonable price (GARP), using the screener's criteria.
- **Charts:** a breakout above the 50-day high on at least 1.5x volume, a confirmed double bottom above the neckline, a MACD crossover in an uptrend, a pullback with low RSI above the 200-day average, unusual volume, and a break of support (risk).
- **Geopolitical:** news classified into themes (Middle East escalation, Russia-Ukraine, defense spending, chip export controls, Taiwan, tariffs, interest rates, AI investment). The engine compares the expected effect on a sector with the price reaction measured since the news, and marks whether the market has already priced it in.

Every opportunity has a strength (30–100), a direction, evidence, risks and sources.

### Research score

Five categories with fixed weights: growth 30%, valuation 20%, financial strength 20%, technical momentum 15%, analyst consensus 15% (only with at least 3 analysts). The score is multiplied by data coverage, and below 50% coverage it is marked as insufficient data. The formula is in `src/lib/calc/scoring.ts`.

### Portfolio

Cost is calculated by FIFO, fees are included in cost and proceeds, and every change is checked to keep the ledger valid (you cannot sell more than you hold). Every read and write is filtered by the signed-in user, and unit tests verify that one user cannot see another's portfolio.

### Scheduled reports

`/api/cron/reports?kind=pre_market|post_market` is protected by `Authorization: Bearer $CRON_SECRET`. Cloud schedulers run in UTC, so two times are configured (summer and winter time), and the code decides whether to run based on New York time and the NYSE calendar. One report of each kind is created per trading day. `?force=1` bypasses the time window.

### Provider call limits

`src/lib/providers/request-budget.ts` counts every outgoing call and stores responses in the database.

- **FMP:** up to 230 calls per day (`FMP_DAILY_LIMIT`; the free plan allows 250). Automatic scanning and indices get at most half of the quota. The count resets at midnight UTC. FMP does not publish its reset time, so this is an assumption.
- **Finnhub:** up to 55 calls per minute per server process (`FINNHUB_PER_MINUTE`).
- Data your plan does not include is hidden from the tools (`src/lib/services/coverage.ts`). A temporary failure or a used-up quota is shown as a short message.
- A "not included in your plan" response is stored for a week, so it does not waste quota. After upgrading a plan, raise `FMP_DAILY_LIMIT`; this also clears the stored responses.
- When the quota runs out, a message shows the reset time instead of invented data. The remaining quota is shown in Settings, to admins only.
- Two installations that share one FMP key (for example local and production) count separately, so split `FMP_DAILY_LIMIT` between them.

### Account approval

In production anyone can register, but a new account is `pending` until an admin approves it in Settings. Until then, signed-out visitors and pending or rejected accounts reach only the welcome page, sign-in and the waiting page. They cannot use any data page, API or AI feature.

- **Enforcement:** `src/proxy.ts` checks every request, and API routes and page components check again (`src/lib/auth.ts`). The status is read on every request, so revoking access takes effect at once.
- **Admins:** `OWNER_EMAILS` makes an account an admin only if it already exists and is approved. Email addresses are not verified, so a new account with an owner's address stays pending, and an address that already has an account cannot be registered again. Set `OWNER_EMAILS` after you have registered.
- **New, empty database:** nobody can approve the first account. Register, copy the account ID from the waiting page (approved users find theirs in Settings) into `ADMIN_USER_IDS`, and redeploy.
- **`ALLOWED_EMAILS` (optional):** these addresses are approved automatically at sign-up. Anyone who registers first with a listed address gets in, so approving by hand is safer. Removing an address does not revoke an existing account.
- **`ALLOW_SIGNUP=false`:** no new accounts at all.
- **Owner-only details:** data connections, configured services and remaining quotas appear only to admins. The public `/api/health` returns just `{"status":"ok"}`. Causes such as a rejected key are written to the server log, not shown to users.
- **Development:** approval is off, so the demo works without an account. `REQUIRE_APPROVAL=true` turns it on.
- Accounts that existed before this feature stay approved.

### Security

- Secrets are kept only in environment variables. `.env*` (except `.env.example`) and `.data/` are excluded from git.
- Production requires `DATABASE_URL` and `BETTER_AUTH_SECRET`. The app refuses to start with a local database or a default secret.
- Accounts need approval, see [Account approval](#account-approval).
- Daily limits on AI explanations: `AI_EXPLAIN_DAILY_LIMIT` (40 per user) and `AI_EXPLAIN_GLOBAL_DAILY_LIMIT` (100 for everyone), in addition to the assistant's limits.
- Security headers (nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy), zod validation in every API, and AI rate limiting (10 requests per minute per user).
- External content (news) is passed to the AI as data only, with an explicit instruction not to follow instructions found in it.

## Services and costs

| Service | Used for | Free | Paid |
|---|---|---|---|
| [Finnhub](https://finnhub.io) | Quotes, profiles, news, recommendations, earnings calendar | 60 calls per minute | By plan |
| [Financial Modeling Prep](https://site.financialmodelingprep.com/pricing-plans) | Price history, financial statements, estimates, segments | 250 calls per day, **only about 87 fixed symbols**, 5 years | Starter, $29 per month (all US stocks) |
| SEC EDGAR | Filing lists (10-K, 10-Q, 8-K) | Free, requires a User-Agent | — |
| [Anthropic](https://console.anthropic.com) | AI explanations, reports and the assistant (optional) | — | By usage. Claude Opus 5.5: $4 per million input tokens, $20 per million output tokens |
| [Neon](https://neon.com/pricing) | PostgreSQL for production | 1 GB, 100 compute hours per month per project | By usage |
| [Vercel](https://vercel.com/pricing) | Hosting and cron | Hobby: each cron job once a day, within the hour | Pro for to-the-minute timing |

Prices were checked in December 2026 and may change. Check the pricing pages before you sign up.

## Deployment

The site is set up for Vercel with a Neon database, and the free plans are enough to start. Tables are created automatically on every production deployment. New accounts wait for the owner's approval.

The guides are in Hebrew:

- [Step by step: Neon and Vercel](docs/DEPLOY-STEPS-HE.md) (recommended)
- [Vercel, technical summary](docs/DEPLOYMENT-vercel.md)
- [Google Cloud Run](docs/DEPLOYMENT-cloud-run.md)

## Install on a phone

Open the site on your phone and choose "Add to Home Screen" (Safari: the share menu. Chrome: the three-dot menu). It opens full screen like an app. An internet connection is required, and there is no app store version.

## Project status

See [docs/STATUS.md](docs/STATUS.md) (in Hebrew): what works, what was tested and what is still missing.
