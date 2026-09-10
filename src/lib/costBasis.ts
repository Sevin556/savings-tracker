import type { OpenLot, PositionResult, RealizedEvent, Trade } from "./types";

const EPS = 1e-9;

/** Chronological sort, stable on id then a tie-break, so same-timestamp trades
 *  keep a deterministic order (buys processed before sells at equal time). */
function sortTrades(trades: Trade[]): Trade[] {
  return [...trades].sort((a, b) => {
    if (a.tradeDatetime < b.tradeDatetime) return -1;
    if (a.tradeDatetime > b.tradeDatetime) return 1;
    // At equal timestamps, process BUY before SELL to avoid spurious oversell.
    if (a.side !== b.side) return a.side === "BUY" ? -1 : 1;
    return (a.id ?? 0) - (b.id ?? 0);
  });
}

function yearOf(iso: string): string {
  return iso.slice(0, 4);
}

/**
 * Apply stock-split factors to a trade list. A trade dated strictly before a
 * split's ex-date has its quantity multiplied and its price divided by the
 * factor (4 = 4:1 forward, 0.1 = 1:10 reverse). Total cost (qty×price) and
 * commissions are preserved, so averages and realized P/L stay correct while
 * share counts line up with the broker after the split.
 */
export function adjustTradesForSplits(
  trades: Trade[],
  splits: { exDate: string; factor: number }[]
): Trade[] {
  if (!splits || splits.length === 0) return trades;
  return trades.map((t) => {
    const tradeDate = t.tradeDatetime.slice(0, 10);
    let f = 1;
    for (const s of splits) {
      if (s.factor > 0 && tradeDate < s.exDate) f *= s.factor;
    }
    if (f === 1) return t;
    return { ...t, quantity: t.quantity * f, price: t.price / f };
  });
}

/**
 * Compute the full cost-basis picture for one security from its trades.
 *
 * Two parallel accountings are maintained in a single pass:
 *  - Average-cost (the default view): buys raise the weighted-average cost;
 *    sells realize P/L against that average and leave the average unchanged;
 *    a full close resets the pool so the next buy starts fresh.
 *  - FIFO (the tax view): sells consume the oldest open lots first; realized
 *    P/L is also bucketed per calendar year.
 *
 * `originalAvgCost` is the "keep the original price" number. It applies to a
 * protected share count (`origQty`): sells never move it, so selling and buying
 * the same amount back keeps the price you originally paid. Only a buy that
 * takes the position ABOVE that protected size counts as new money, and just
 * the excess shares blend in at what you actually paid for them.
 *
 * All monetary outputs are in the security's native currency.
 */
export function computePosition(input: Trade[]): PositionResult {
  const trades = sortTrades(input);
  const symbol = input[0]?.symbol ?? "";
  const currency = input[0]?.currency ?? "";

  // Average-cost pool.
  let avgQty = 0;
  let avgCostTotal = 0; // total cost (incl. commissions) of the pool

  // FIFO queue of open lots.
  const fifo: OpenLot[] = [];

  // Original average price, tracked against a "protected" share count.
  // Sells never disturb it, so trimming and buying the same amount back keeps
  // the old price. A buy only moves it to the extent it takes the position
  // ABOVE the protected size — i.e. genuinely new money, not a re-entry.
  let origQty = 0; // shares the original average applies to
  let origCostTotal = 0; // their total cost, incl. commissions

  let totalBuyQty = 0;
  let totalSellQty = 0;
  let sellGross = 0; // Σ sellQty × sellPrice, for the average sell price
  let realizedAvg = 0;
  let realizedFifo = 0;
  const realizedFifoByYear: Record<string, number> = {};
  const events: RealizedEvent[] = [];

  for (const t of trades) {
    const qty = Math.abs(t.quantity);
    const commission = Math.abs(t.commission ?? 0);

    if (t.side === "BUY") {
      totalBuyQty += qty;
      const lotCost = qty * t.price + commission;

      // Shares that merely rebuild a position you previously held (up to
      // `origQty`) inherit the old original price; anything beyond that is new
      // money and blends in at what you actually paid. `avgQty` is still the
      // pre-buy holding at this point.
      const rebuyRoom = Math.max(0, origQty - avgQty);
      const newShares = Math.max(0, qty - rebuyRoom);
      if (newShares > EPS) {
        origCostTotal += newShares * (lotCost / qty);
        origQty += newShares;
      }

      avgCostTotal += lotCost;
      avgQty += qty;
      fifo.push({
        date: t.tradeDatetime,
        quantity: qty,
        costPerShare: lotCost / qty,
      });
      continue;
    }

    // SELL
    totalSellQty += qty;
    sellGross += qty * t.price;

    // Sells deliberately leave origQty/origCostTotal untouched: that's what
    // lets you sell and buy the same amount back without losing the original
    // price you paid.

    const proceeds = qty * t.price - commission;

    // --- Average-cost realization ---
    const avgCostPerShare = avgQty > EPS ? avgCostTotal / avgQty : 0;
    const sellQtyAvg = Math.min(qty, avgQty); // guard against oversell
    const costBasisAvg = avgCostPerShare * sellQtyAvg;
    avgQty -= sellQtyAvg;
    avgCostTotal -= costBasisAvg;
    if (avgQty <= EPS) {
      avgQty = 0;
      avgCostTotal = 0; // full close resets the pool
    }
    const realizedAvgThis = proceeds - costBasisAvg;
    realizedAvg += realizedAvgThis;

    // --- FIFO realization ---
    let remaining = qty;
    let costBasisFifo = 0;
    while (remaining > EPS && fifo.length > 0) {
      const lot = fifo[0];
      const take = Math.min(lot.quantity, remaining);
      costBasisFifo += take * lot.costPerShare;
      lot.quantity -= take;
      remaining -= take;
      if (lot.quantity <= EPS) fifo.shift();
    }
    const realizedFifoThis = proceeds - costBasisFifo;
    realizedFifo += realizedFifoThis;
    const yr = yearOf(t.tradeDatetime);
    realizedFifoByYear[yr] = (realizedFifoByYear[yr] ?? 0) + realizedFifoThis;

    events.push({
      date: t.tradeDatetime,
      quantity: qty,
      proceeds,
      costBasisAvg,
      costBasisFifo,
      realizedAvg: realizedAvgThis,
      realizedFifo: realizedFifoThis,
    });
  }

  const currentQty = avgQty <= EPS ? 0 : avgQty;
  const currentAvgCost = currentQty > 0 ? avgCostTotal / currentQty : null;

  return {
    symbol,
    currency,
    currentQty,
    currentAvgCost,
    originalAvgCost: origQty > EPS ? origCostTotal / origQty : null,
    totalBuyQty,
    totalSellQty,
    avgSellPrice: totalSellQty > 0 ? sellGross / totalSellQty : null,
    costBasisRemaining: currentQty > 0 ? avgCostTotal : 0,
    realizedAvg,
    realizedFifo,
    realizedFifoByYear,
    openLots: fifo.filter((l) => l.quantity > EPS),
    events,
  };
}

/** Unrealized P/L and market value for a position given its latest price.
 *  Returns nulls when there's no price or no holding. */
export function valuePosition(
  pos: PositionResult,
  lastPrice: number | null | undefined
): { marketValue: number | null; unrealized: number | null; unrealizedPct: number | null } {
  if (pos.currentQty <= 0 || lastPrice == null) {
    return { marketValue: null, unrealized: null, unrealizedPct: null };
  }
  const marketValue = lastPrice * pos.currentQty;
  const unrealized = marketValue - pos.costBasisRemaining;
  const unrealizedPct =
    pos.costBasisRemaining > EPS ? unrealized / pos.costBasisRemaining : null;
  return { marketValue, unrealized, unrealizedPct };
}
