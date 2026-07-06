---
name: data-model-change
description: Safely change the database schema or add a repo read/write in this app (src/lib/db.ts, src/lib/repo.ts). Use when adding a table or column, a new query/mutation, or a migration. Encodes the multi-tenant rules and the SQLite migration cascade gotcha that already bit this project once.
---

# Change the data model (schema / repo)

The DB is **libSQL/SQLite**; **trades are the source of truth** and positions are
computed on read — so most "new data" is a new column or table, not derived state.

## Adding a column

- Add an **idempotent ALTER** to `COLUMN_MIGRATIONS` in `src/lib/db.ts`. Do NOT
  edit an existing `CREATE TABLE` in `SCHEMA` (existing DBs won't pick it up).
- Update the row-mapping helpers in `repo.ts` (e.g. `toSecurity`, `toTrade`).

## Adding a table

- Add its `CREATE TABLE IF NOT EXISTS` to `SCHEMA` in `db.ts`.
- **Multi-tenant rule:** per-user tables need a `user_id TEXT NOT NULL` column and
  **per-user uniqueness** — `UNIQUE(user_id, …)` or `PRIMARY KEY(user_id, …)`.
  Only `fx_rates` is global (no `user_id`).

## Repo functions (`src/lib/repo.ts`)

- Every per-user function takes **`userId` as its first argument** and filters/
  writes `user_id`. Mirror an existing one (`getSecurities`, `insertTrade`).
- Thread `userId` through any new caller: `portfolio.ts`, `tax.ts`, `import.ts`,
  `prices.ts`, the API route (`getUserId`), the page (`requireUser`).

## ⚠️ The migration cascade gotcha (already bit this project)

With `PRAGMA foreign_keys = ON`, **`DROP TABLE` fires `ON DELETE CASCADE`** on
child tables. If you must rebuild tables (e.g. change a constraint), you MUST:
- rebuild child tables **before** dropping the parent, and
- run the batch under `PRAGMA foreign_keys = OFF`.
See `multiUserRebuild()` in `db.ts` for the working ordering — don't reorder it
casually.

## Tests + safety

- Add/extend an **isolation test** in `src/lib/isolation.test.ts` proving user A's
  data is invisible to user B.
- Tests run against throwaway DBs in `/tmp`. `migration.test.ts` `skipIf`s when
  `data/portfolio.db.bak` is missing (keeps CI green).
- **Before running a destructive migration against real data**, back it up:
  `cp data/portfolio.db data/portfolio.db.bak`.

## Verify

```bash
npx tsc --noEmit && npm run test
```
