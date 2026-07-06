---
name: cost-basis-engine
description: Work on the cost-basis / options domain logic — how positions, average cost, realized/unrealized P&L, FIFO lots, and option positions are computed (src/lib/costBasis.ts, src/lib/options.ts). Use when changing accounting semantics, adding an output, fixing a P&L discrepancy, or supporting a new instrument. This is the trickiest, highest-stakes logic in the app; the invariants below are the whole point of the project.
---

# Cost-basis & options engine

These are the crown-jewel calculations. They are **pure functions**: input is one
security's `Trade[]`, output is a computed result — **no DB, no network, no IO**.
Persistence lives in `repo.ts`; orchestration/currency in `portfolio.ts` +
`money.ts`. Keep the engines pure.

## Stocks — `src/lib/costBasis.ts`

`computePosition(trades: Trade[]): PositionResult` maintains **two accountings in
one pass**:
- **Average-cost (default view):** buys raise the weighted-average cost; a sell
  realizes P/L against that average and **leaves the average unchanged**; a full
  close (qty → 0) **resets the pool** so the next buy starts fresh.
- **FIFO (tax view):** sells consume the oldest open lots first; realized P/L is
  **bucketed per calendar year**.

The signature invariant — **`originalAvgCost` is the average captured just before
the *first* sell, then preserved permanently** through later sell → rebuy cycles.
This "keep the original price" behavior is the reason the app exists; protect it.

- `valuePosition(pos, lastPrice)` → market value + unrealized (native currency).
- `adjustTradesForSplits(trades, splits)` — **run before `computePosition`** when a
  security has splits (scales qty ×factor, price ÷factor for pre-split trades).

## Options — `src/lib/options.ts`

`computeOptionPosition(trades, multiplier, …)` handles **long *and* short**:
- `currentQty` is **signed** (> 0 long, < 0 short, 0 flat); short = sold-to-open
  with a **credit** basis.
- Everything is **× multiplier** (usually 100). Outputs: `avgOpenPrice`,
  `realized`, `realizedByYear`, `openLots`, `totalBought/Sold`, `expired`.
- **Auto-expiry:** past-expiry contracts with no closing record are closed
  worthless (drives `expired`), using the expiry/as-of inputs.

## Where it plugs in

- `portfolio.ts` chooses the stock vs option engine per security, applies splits,
  values with the live price, and converts to EUR/USD via `money.ts`.
- `tax.ts` uses the FIFO-per-year numbers — Slovak **1-year exemption** for stocks;
  **options are always taxable**.
- **All engine money is in the security's native currency.** Do currency
  conversion later (portfolio/money), never inside the engine.

## Testing (mandatory — lock the invariants)

Extend `costBasis.test.ts` / `options.test.ts` when you touch semantics. Cover:
- original average **preserved** through sell → rebuy; a sell doesn't move the
  current average; a full close resets the pool;
- FIFO realized **bucketed by the right year**;
- options: short **credit** basis, correct **× multiplier**, **auto-expiry**.
- `options.integration.test.ts` covers import → portfolio → tax end-to-end.

Verify: `npx tsc --noEmit && npm run test`. If you change a documented number,
update the test's expected value deliberately — don't loosen assertions to make a
regression pass.
