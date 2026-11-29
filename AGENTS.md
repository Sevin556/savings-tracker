<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Savings Tracker — agent guide

Read this first — it should save you from re-scanning the whole codebase.

## What this is

A personal **investment/savings tracker** (Next.js). Import Interactive Brokers
(IBKR) trades from a CSV, track average cost, and — the signature feature — on a
sell → rebuy, **bank the realized profit but keep the original average price**.
FIFO per-lot records drive a Slovak-tax view. Live prices/FX, options support,
multi-currency with a combined EUR total, per-user (multi-tenant) data behind
Keycloak login.

## Commands

```bash
npm install
npm run dev            # http://localhost:3100  (use PORT=3100; 3000 is taken on the dev box)
npm run test           # vitest (pure engines + integration + isolation)
npx tsc --noEmit       # type-check
npm run build          # next build (output: standalone)
```

Verification gate before committing/deploying:
`npx tsc --noEmit && npm run test && npm run build`.

> Dev-box note (WSL only): the system `npm`/`npx` resolve to a broken Windows
> install via PATH interop. A clean Node 24 lives at `~/.local/node24`; prefix
> `export PATH="$HOME/.local/node24/bin:$PATH"`. Environment-specific — on a
> normal machine plain `npm` works.

## Architecture (where things live)

- **`src/lib/`** — all logic. Pure, unit-tested engines + data access:
  - `costBasis.ts` — core engine (currentAvg, **originalAvg on a high-water-mark
    share count** — sells never move it; only a buy past your largest-ever
    position counts as new money — realized avg + FIFO-per-year, open lots).
    Pure. `costBasis.test.ts`.
  - `capital.ts` — `computeCapitalFlow`: own money deployed per currency (buys −
    sells, so reinvested proceeds aren't counted twice). Pure. `capital.test.ts`.
  - `options.ts` — bidirectional long/short option cost basis (×multiplier,
    auto-expiry). `options.test.ts`, `options.integration.test.ts`.
  - `ibkr.ts` — IBKR CSV parser (Flex + Activity, stocks + options). `ibkr.test.ts`.
  - `import.ts` — persists parsed trades (dedupe by exec id).
  - `prices.ts` — live quotes (Yahoo→Stooq), option chains via the
    `yahoo-finance2` package (NOT a raw fetch — Yahoo's option-chain endpoint
    needs a session cookie/crumb that a hand-rolled fetch handled unreliably;
    this library manages that internally), Frankfurter FX;
    `refreshPrices(userId)` + `refreshAllUsers()` (cron).
  - `portfolio.ts` — `getPortfolioSummary(userId)`: groups, EUR/USD totals,
    `ownCapital`/`ownCapitalEur` (from `capital.ts`).
  - `tax.ts` — `getTaxReport(userId)`: Slovak 1-year exemption per FIFO lot
    (`isFree` splits the two lists on `/tax`; `estTaxIfSoldEur` vs `taxSavedEur`
    are the same gain either side of the time test); options always taxable.
  - `analytics.ts` — allocation / performers / realized-by-year (pure).
  - `db.ts` — libSQL client, `SCHEMA`, idempotent `COLUMN_MIGRATIONS`, multi-user
    migration. `repo.ts` — every read/write (see conventions), incl.
    `calendar_events` (news/catalysts: `getCalendarEvents`, `addCalendarEvent`,
    `deleteCalendarEvent` — freeform `category`/optional `symbol`, no auto-fetch,
    curated by hand or by Claude in conversation). Two ways to reach it depending
    on where you're running: **`scripts/calendar.mjs`** is a zero-dep CLI
    (`add`/`list [--all]`/`delete`, self-creates the table) for direct DB access
    when working locally in this repo; **`/api/calendar`** (bearer-token capable,
    see convention 3) is for a *deployed* instance you don't have shell access to.
  - `session.ts` — `requireUser()` (pages), `getUserId()` (API), `getExportUserId(req)`.
  - `money.ts` — currency formatting + EUR/USD conversion. `types.ts` — shared types.
- **`src/app/`** — App Router pages (`/` dashboard, `analytics`, `tax`, `options`,
  `calendar`, `positions/[symbol]`, `import`, `trades`, `settings`) + API handlers
  under `src/app/api/**` (import, export, export-token, trades, positions, splits,
  securities, batches, calendar, prices/refresh, auth/[...nextauth]).
- **`src/components/`** — client + display components.
- **`src/auth.ts`** — Auth.js v5 config (Keycloak provider).
- **`.github/workflows/`** — CI (`ci.yml`: tsc+test+build).
- Deploy stack (lives here): `Dockerfile`, `docker-compose.yml`, `Caddyfile`,
  `keycloak/realm-export.json`. The **Terraform to provision AWS is a separate
  repo**, `savings-tracker-infra` (its cloud-init clones this repo and runs compose).

## Conventions (do this or you'll break things)

1. **Trades are the source of truth.** Positions/averages/lots/P&L are computed on
   read by the pure engines. Do NOT persist derived state.
2. **Multi-tenant: everything is scoped by `userId`.**
   - Every per-user function in `repo.ts` takes `userId` first and filters/writes
     `user_id`. `fx_rates` is the only global table.
   - API routes: `const userId = await getUserId(); if (!userId) return 401;`
   - Server pages: `const userId = await requireUser();`
   - Local dev with Keycloak unset → single fixed user `LEGACY_USER_ID`
     (default `local-dev`), which owns the migrated real data.
3. **`/api/export` and `/api/calendar`** also accept `Authorization: Bearer <token>`
   (per-user token from Settings) via `getExportUserId(req)` — for headless/Claude
   access to a *deployed* instance. Any new endpoint meant for the same kind of
   access should use `getExportUserId(req)` too; everything else stays session-only
   (`getUserId()`/`requireUser()`) — extend the token's reach deliberately, not by
   default.
4. **Money:** never hardcode currency math; use `money.ts`; keep native + EUR totals.
5. Match surrounding style; keep engines pure and add a test when you change them.

## Gotchas

- **libSQL native binding needs glibc** → Docker base is `node:24-slim` (Debian),
  NOT alpine/musl.
- **Standalone build** (`output: "standalone"`): run `node .next/standalone/server.js`,
  not `next start`.
- **SQLite migration cascade**: with `foreign_keys` ON, `DROP TABLE` fires
  `ON DELETE CASCADE`. `db.ts`'s `multiUserRebuild` rebuilds children before
  dropping parents, under `PRAGMA foreign_keys=OFF`. Don't reorder blindly.
- **Schema changes** go in `COLUMN_MIGRATIONS` (idempotent ALTERs), not by editing
  an existing `CREATE TABLE`. Back up `data/portfolio.db` before migrating real data.
- Tests use throwaway DBs in `/tmp`; `migration.test.ts` `skipIf`s when
  `data/portfolio.db.bak` is absent (keeps CI green). Schema auto-creates + migrates
  on first request.

## Skills

Project skills in `.claude/skills/`: **add-api-route** (multi-tenant route pattern),
**data-model-change** (schema/repo/migration safely), **cost-basis-engine** (the
cost-basis/options domain logic + its invariants), **deploy** (local Docker + AWS
Terraform). Invoke them for those workflows.
