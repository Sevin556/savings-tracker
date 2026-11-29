# Savings Tracker

A personal investment-savings tracker. Import your trades from Interactive
Brokers (IBKR), track average cost per holding, and — when you sell and buy back
— bank the realized profit while **keeping the original average price**. Per-lot
FIFO records are kept alongside for taxes. Shows daily-updated prices, values
grouped by native currency, and a combined EUR total.

## Features

- **IBKR CSV import** — upload a downloaded Flex Query or Activity Statement CSV.
  No broker credentials; the app only reads the file. Re-imports are de-duplicated.
- **Cost basis, two ways**
  - *Original average price* — the weighted-average cost you paid, preserved
    through sell → rebuy cycles and moved only by genuinely new money (the
    default view).
  - *FIFO lots* — per-lot tracking with realized P/L bucketed by tax year.
- **Realized & unrealized P/L** per position and overall.
- **Your own money** — capital you actually put in (all buys minus all sells),
  so proceeds you recycled into the next position aren't counted twice, plus the
  total return measured against it.
- **Slovak tax view** — per-lot 1-year time test: what's still taxable and when
  each lot frees up, what's already exempt and how much tax that saves you, plus
  estimated tax by year. An estimate, not advice.
- **Daily/on-demand prices** from keyless sources (Stooq → Yahoo fallback) and
  **EUR FX** from the ECB (Frankfurter). One "Refresh prices" button.
- **Multi-currency** — positions grouped & subtotaled per native currency, plus a
  combined EUR figure.
- **Multi-user** — sign in with **Keycloak** (OIDC); each user gets their own
  fully isolated portfolio. Runs with no login locally for development.
- **Calendar** — a lightweight log of news and catalysts (earnings dates, macro
  events, custom notes), optionally tied to a symbol. Manage it in the app at
  `/calendar`, or from the command line with `node scripts/calendar.mjs`
  (`add`/`list`/`delete` — see the script's header for usage).
- **Mobile-first** responsive UI.

## Tech stack

- Next.js 16 (App Router) + TypeScript + Tailwind v4
- SQLite via **libSQL** (`@libsql/client`) — a local file in dev, hosted Turso in
  production, with the same code.
- **Auth.js v5** with a **Keycloak** OIDC provider (login + per-user data).

## Repository layout

```
.                     the Next.js app + its deploy stack (Dockerfile, docker-compose,
                      Caddyfile, keycloak/ realm — the container stack runs from here)
.github/workflows/    CI — ci.yml: tsc + tests + build
```

CI runs on every push and pull request: `ci.yml` type-checks, tests, and builds
the app.

The **AWS provisioning (Terraform) lives in a separate repo**,
[`savings-tracker-infra`](https://github.com/you/savings-tracker-infra), grouped
with this one. Its cloud-init clones this app repo and runs `docker compose`.

## Getting started (local)

> This repo lives in WSL. A clean, self-contained Node 24 is installed at
> `~/.local/node24` (the system `npm`/`npx` point at a Windows install via PATH
> interop, which breaks tooling). Prefix commands with it:

```bash
export PATH="$HOME/.local/node24/bin:$PATH"

npm install
npm run dev          # http://localhost:3000 (use PORT=3100 if 3000 is taken)
```

Open the app, go to **Import**, and upload `fixtures/sample-ibkr-flex.csv` to see
it populated, then click **Refresh prices**.

Locally there is **no login**: with `AUTH_KEYCLOAK_ISSUER` unset the app runs as a
single fixed user (`LEGACY_USER_ID`, default `local-dev`), so you can develop
offline. Login is enforced only when Keycloak is configured (see Deployment).

Other scripts: `npm run test` (cost-basis + parser unit tests), `npm run build`.

The local database is a SQLite file at `data/portfolio.db` (gitignored).

## Importing from IBKR

Create a **Flex Query** in IBKR (Performance & Reports → Flex Queries → Trades),
format **CSV**, including at least:

```
Symbol, Buy/Sell, Quantity, TradePrice, IBCommission, CurrencyPrimary,
DateTime, AssetClass, Description, ListingExchange, TradeID
```

Run it, download the CSV, and upload it on the **Import** page. The standard
**Activity Statement** CSV (Reports → Statements) is also auto-detected.

## Prices & FX

- Stock prices come from **Yahoo Finance** (keyless), with **Stooq** as fallback.
- US listings resolve with the bare ticker (`AAPL`). Other exchanges need an
  exchange suffix set per security on the **Settings** page — e.g. `VWCE.DE` /
  `VWCE.MI` (Xetra / Milan, EUR), `VUAA.DE`, `BRK.AX` (ASX). A quote whose
  currency doesn't match the holding is rejected, so an EUR position never picks
  up a USD-listed price.
- EUR FX rates come from the ECB via **Frankfurter**.
- Click **Refresh prices** anytime; when deployed, a daily cron does it for you.

## Data export / API access (for Claude & ad-hoc analysis)

`GET /api/export` returns your full portfolio as JSON — EUR/USD totals, computed
positions (averages, realized/unrealized, FIFO lots), and raw trades. In the
browser it uses your login session.

For a **headless client** (Claude, a script, an MCP connector) generate a
**per-user API token** on the **Settings** page → *Data export / API access*, then:

```bash
curl -H "Authorization: Bearer <token>" https://<APP_HOST>/api/export
curl -H "Authorization: Bearer <token>" https://<APP_HOST>/api/calendar
curl -H "Authorization: Bearer <token>" -X POST -H "Content-Type: application/json" \
  -d '{"eventDate":"2026-09-17","title":"FOMC rate decision","category":"fed"}' \
  https://<APP_HOST>/api/calendar
```

- The token is scoped to **only your own** data, across exactly two endpoints —
  `/api/export` (read) and `/api/calendar` (read + add/delete your calendar
  events) — nothing else in the app. It's a 256-bit random value stored per user.
- **Regenerate** to rotate (the old token dies immediately) or **Revoke** to
  disable it; the in-app export and calendar keep working via your session either way.
- Locally (no Keycloak) the app runs single-user, so both endpoints are reachable
  without a token — the token matters once deployed behind Keycloak, since that's
  what lets a headless Claude session keep logging/reading your calendar remotely,
  the same way it works when you're talking to Claude locally.

For direct SQL without the server: `node scripts/query.mjs "SELECT * FROM trades"`.
For the calendar specifically, `node scripts/calendar.mjs` works the same way
against a local DB file (see *Calendar* above) — the API token is only needed for
a *deployed* instance.

## Deployment (Keycloak login, reachable from your phone)

Because Keycloak needs a persistent process (Vercel-style serverless can't host
it), the app ships a **Docker Compose** stack — the app, **Keycloak**, its
**Postgres**, and **Caddy** for automatic HTTPS. Each Keycloak user gets an
isolated portfolio.

### What you need

- A host that runs Docker and stays on. Free options:
  - **Oracle Cloud Free Tier** (Ampere ARM VM, free forever, plenty of RAM) —
    the best "real server for free."
  - **Your own always-on machine + a Cloudflare Tunnel** (free HTTPS + hostname,
    no public IP or port-forwarding needed).
  - A cheap VPS (e.g. Hetzner CX22 ~€4/mo, or a **Websupport VPS**). NOTE:
    Websupport **shared/web** hosting will NOT work — no Node/Docker/Keycloak.
- One hostname that resolves to the server, for example `<sub>.duckdns.org`.
- Ports **80** and **443** reachable (for Caddy's Let's Encrypt certs). With a
  Cloudflare Tunnel you don't expose ports at all.

### Steps

1. **DNS:** point `APP_HOST` at the server. Caddy serves Keycloak under
   `/auth/` and sends the application's `/api/auth/` callbacks to Next.js.
2. **Configure:** `cp .env.deploy.example .env` and fill it in. Generate secrets:
   ```bash
   openssl rand -base64 32   # AUTH_SECRET
   openssl rand -hex 16      # CRON_SECRET, and passwords
   ```
   Set `AUTH_KEYCLOAK_SECRET` to any random string, and put the **same** value in
   `keycloak/realm-export.json` (the client `"secret"`).
3. **Point the Keycloak client at your host** — replace the redirect placeholder
   before the first boot:
   ```bash
   sed -i "s/REPLACE_WITH_APP_HOST/$APP_HOST/g" keycloak/realm-export.json
   ```
   (Or edit the client's redirect URIs later in the Keycloak console.)
4. **Launch:** `docker compose up -d --build`. Caddy fetches HTTPS certs, Keycloak
   imports the `savings` realm + `savings-app` client, and the app creates its DB
   schema on first request.
5. **Create users:** open `https://$APP_HOST/auth/admin/`, sign in to the admin console with
   `KEYCLOAK_ADMIN` / `KEYCLOAK_ADMIN_PASSWORD`, switch to the **savings** realm,
   and add a user (set a password under Credentials). Repeat per person — each
   gets their own portfolio.
6. **Sign in:** open `https://$APP_HOST/`; you're redirected to Keycloak to log
   in. Existing local data is owned by `LEGACY_USER_ID`; to claim it, set that env
   to your Keycloak user id (Users → your user → the ID field).

### Daily price refresh (cron)

`GET /api/prices/refresh` with `Authorization: Bearer $CRON_SECRET` refreshes
**every** user's holdings. Add it to the host's crontab:

```cron
0 22 * * *  curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<APP_HOST>/api/prices/refresh
```

Manual refresh from the app (the **Refresh prices** button, a `POST`) only
touches the signed-in user's holdings.

### Managed alternative (no Keycloak)

If you don't need multiple users, you can still run just the app anywhere that
runs a Node server (`npm run build && npm run start`) with libSQL in `file:` mode
on a persistent disk (or a Turso `DATABASE_URL`). Leave the Keycloak env vars
unset and it runs single-user under `LEGACY_USER_ID`.

## How "keep the original price" works

For each security, trades are the source of truth and everything is computed on
read:

- **Average cost** rises on buys; a sell realizes P/L against the average without
  changing it; a full close resets the pool.
- **Original average** applies to a protected share count — the largest position
  you've ever built. Sells never move it, so trimming and buying the same amount
  back keeps the price you originally paid. Only a buy that takes you *above*
  that size counts as new money, and just the excess shares blend in at what you
  actually paid for them.
- **FIFO** consumes oldest lots first for the tax view (realized P/L per year).

See `src/lib/costBasis.ts` and its tests in `src/lib/costBasis.test.ts`.

## Project structure

```
src/lib/        costBasis, options, ibkr parser, prices/FX, libSQL db + repo
                (all reads/writes scoped by user_id), portfolio, tax, analytics
src/lib/session.ts  requireUser()/getUserId() — resolves the Keycloak user, or a
                    fixed dev user when Keycloak isn't configured
src/auth.ts     Auth.js v5 config (Keycloak provider); handlers under
                src/app/api/auth/[...nextauth]
src/app/        pages (dashboard, analytics, tax, options, import, trades,
                positions/[symbol], settings) + API route handlers under src/app/api
src/components/  client + display components
Dockerfile, docker-compose.yml, Caddyfile, keycloak/  self-host stack
fixtures/       sample IBKR CSV
```
