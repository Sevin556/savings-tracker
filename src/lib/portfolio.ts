import { adjustTradesForSplits, computePosition, valuePosition } from "./costBasis";
import { computeCapitalFlow, type CurrencyCapital } from "./capital";
import { computeOptionPosition } from "./options";
import { buildFxMap, convert, toEur, type FxMap } from "./money";
import { getAllTrades, getFxRates, getSecurities, getSplits, type Security } from "./repo";
import type { PositionResult, Trade } from "./types";

export interface PositionView {
  symbol: string;
  name: string | null;
  currency: string;
  isOption: boolean;
  expiry: string | null;
  underlying: string | null;
  strike: number | null;
  optRight: string | null;
  expired: boolean;
  currentQty: number;
  originalAvgCost: number | null;
  currentAvgCost: number | null;
  avgSellPrice: number | null;
  lastPrice: number | null;
  lastPriceAt: string | null;
  prevClose: number | null;
  priceSymbol: string | null;
  // native currency
  marketValue: number | null;
  costBasisRemaining: number;
  unrealized: number | null;
  unrealizedPct: number | null;
  dayChange: number | null;
  dayChangePct: number | null;
  realizedAvg: number;
  realizedFifo: number;
  // EUR-converted
  marketValueEur: number | null;
  costBasisEur: number | null;
  unrealizedEur: number | null;
  dayChangeEur: number | null;
  realizedAvgEur: number | null;
  // FIFO realized P/L per tax year, converted to EUR (null years if no FX rate)
  realizedFifoByYearEur: Record<string, number | null>;
  // full engine result (lots, events, per-year) for detail views
  result: PositionResult;
}

export interface CurrencyGroup {
  currency: string;
  positions: PositionView[];
  invested: number;
  marketValue: number;
  unrealized: number;
  realized: number;
}

export interface Totals {
  invested: number;
  marketValue: number;
  unrealized: number;
  realized: number;
  complete: boolean; // false if any currency lacked an FX rate
}

export interface PortfolioSummary {
  groups: CurrencyGroup[];
  totalsEur: Totals;
  totalsUsd: Totals;
  /** Your own money in the market (buys minus sells), per currency. */
  ownCapital: CurrencyCapital[];
  /** Same, converted to EUR; null if a currency lacked an FX rate. */
  ownCapitalEur: number | null;
  dayChangeEur: number | null;
  dayChangePct: number | null;
  lastPriceUpdate: string | null;
  missingPrices: string[];
  hasData: boolean;
}

function buildPositionView(
  result: PositionResult,
  sec: Security | undefined,
  fx: FxMap
): PositionView {
  const lastPrice = sec?.lastPrice ?? null;
  const prevClose = sec?.prevClose ?? null;
  const { marketValue, unrealized, unrealizedPct } = valuePosition(result, lastPrice);
  const currency = result.currency || sec?.currency || "USD";
  const dayChangePct =
    prevClose != null && prevClose !== 0 && lastPrice != null
      ? (lastPrice - prevClose) / prevClose
      : null;
  const dayChange =
    prevClose != null && lastPrice != null && result.currentQty > 0
      ? result.currentQty * (lastPrice - prevClose)
      : null;
  const realizedFifoByYearEur: Record<string, number | null> = {};
  for (const [year, val] of Object.entries(result.realizedFifoByYear)) {
    realizedFifoByYearEur[year] = toEur(val, currency, fx);
  }
  return {
    symbol: result.symbol,
    name: sec?.name ?? null,
    currency,
    isOption: false,
    expiry: null,
    underlying: null,
    strike: null,
    optRight: null,
    expired: false,
    currentQty: result.currentQty,
    originalAvgCost: result.originalAvgCost,
    currentAvgCost: result.currentAvgCost,
    avgSellPrice: result.avgSellPrice,
    lastPrice,
    lastPriceAt: sec?.lastPriceAt ?? null,
    prevClose,
    priceSymbol: sec?.priceSymbol ?? null,
    marketValue,
    costBasisRemaining: result.costBasisRemaining,
    unrealized,
    unrealizedPct,
    dayChange,
    dayChangePct,
    realizedAvg: result.realizedAvg,
    realizedFifo: result.realizedFifo,
    marketValueEur: toEur(marketValue, currency, fx),
    costBasisEur: toEur(result.costBasisRemaining, currency, fx),
    unrealizedEur: toEur(unrealized, currency, fx),
    dayChangeEur: toEur(dayChange, currency, fx),
    realizedAvgEur: toEur(result.realizedAvg, currency, fx),
    realizedFifoByYearEur,
    result,
  };
}

/** Build a position view for an option contract (bidirectional, ×multiplier). */
function buildOptionPositionView(
  symbol: string,
  trades: Trade[],
  sec: Security,
  fx: FxMap
): PositionView {
  const mult = sec.multiplier || 100;
  const op = computeOptionPosition(trades, mult, { expiry: sec.expiry });
  const currency = trades[0]?.currency || sec.currency || "USD";
  const qty = op.currentQty;
  const premiumLast = sec.lastPrice;
  const premiumPrev = sec.prevClose;

  const avgPerContract = op.avgOpenPrice != null ? op.avgOpenPrice * mult : null;
  const lastPerContract = premiumLast != null ? premiumLast * mult : null;
  const marketValue = premiumLast != null && qty !== 0 ? premiumLast * mult * qty : null;
  const costBasisRemaining = op.avgOpenPrice != null ? op.avgOpenPrice * mult * qty : 0;
  const unrealized = marketValue != null ? marketValue - costBasisRemaining : null;
  const unrealizedPct =
    Math.abs(costBasisRemaining) > 1e-9 && unrealized != null
      ? unrealized / Math.abs(costBasisRemaining)
      : null;
  const dayChangePct =
    premiumPrev != null && premiumPrev !== 0 && premiumLast != null
      ? Math.sign(qty) * (premiumLast - premiumPrev) / premiumPrev
      : null;
  const dayChange =
    premiumPrev != null && premiumLast != null && qty !== 0
      ? (premiumLast - premiumPrev) * mult * qty
      : null;

  const realizedFifoByYearEur: Record<string, number | null> = {};
  for (const [year, val] of Object.entries(op.realizedByYear)) {
    realizedFifoByYearEur[year] = toEur(val, currency, fx);
  }

  const result: PositionResult = {
    symbol,
    currency,
    currentQty: qty,
    currentAvgCost: avgPerContract,
    originalAvgCost: avgPerContract,
    avgSellPrice: null,
    totalBuyQty: op.totalBought,
    totalSellQty: op.totalSold,
    costBasisRemaining,
    realizedAvg: op.realized,
    realizedFifo: op.realized,
    realizedFifoByYear: op.realizedByYear,
    openLots: op.openLots.map((l) => ({
      date: l.date,
      quantity: l.qty,
      costPerShare: l.price * mult,
    })),
    events: [],
  };

  return {
    symbol,
    name: sec.name,
    currency,
    isOption: true,
    expiry: sec.expiry,
    underlying: sec.underlying,
    strike: sec.strike,
    optRight: sec.optRight,
    expired: op.expired,
    currentQty: qty,
    originalAvgCost: avgPerContract,
    currentAvgCost: avgPerContract,
    avgSellPrice: null,
    lastPrice: lastPerContract,
    lastPriceAt: sec.lastPriceAt,
    prevClose: premiumPrev != null ? premiumPrev * mult : null,
    priceSymbol: sec.priceSymbol,
    marketValue,
    costBasisRemaining,
    unrealized,
    unrealizedPct,
    dayChange,
    dayChangePct,
    realizedAvg: op.realized,
    realizedFifo: op.realized,
    marketValueEur: toEur(marketValue, currency, fx),
    costBasisEur: toEur(costBasisRemaining, currency, fx),
    unrealizedEur: toEur(unrealized, currency, fx),
    dayChangeEur: toEur(dayChange, currency, fx),
    realizedAvgEur: toEur(op.realized, currency, fx),
    realizedFifoByYearEur,
    result,
  };
}

/** Load everything and compute the full portfolio summary for the dashboard. */
export async function getPortfolioSummary(userId: string): Promise<PortfolioSummary> {
  const [trades, securities, fxRates, splits] = await Promise.all([
    getAllTrades(userId),
    getSecurities(userId),
    getFxRates(),
    getSplits(userId),
  ]);
  const fx = buildFxMap(fxRates);
  const secBySymbol = new Map(securities.map((s) => [s.symbol, s]));

  // Group trades by symbol.
  const bySymbol = new Map<string, typeof trades>();
  for (const t of trades) {
    const arr = bySymbol.get(t.symbol) ?? [];
    arr.push(t);
    bySymbol.set(t.symbol, arr);
  }

  // Group split factors by symbol.
  const splitsBySymbol = new Map<string, { exDate: string; factor: number }[]>();
  for (const sp of splits) {
    const arr = splitsBySymbol.get(sp.symbol) ?? [];
    arr.push({ exDate: sp.exDate, factor: sp.factor });
    splitsBySymbol.set(sp.symbol, arr);
  }

  const views: PositionView[] = [];
  for (const [symbol, symTrades] of bySymbol) {
    const sec = secBySymbol.get(symbol);
    if (sec?.isOption) {
      views.push(buildOptionPositionView(symbol, symTrades, sec, fx));
    } else {
      const adjusted = adjustTradesForSplits(symTrades, splitsBySymbol.get(symbol) ?? []);
      const result = computePosition(adjusted);
      views.push(buildPositionView(result, sec, fx));
    }
  }

  // Sort alphabetically by symbol.
  views.sort((a, b) => a.symbol.localeCompare(b.symbol));

  // Group by currency.
  const groupMap = new Map<string, CurrencyGroup>();
  for (const v of views) {
    let g = groupMap.get(v.currency);
    if (!g) {
      g = { currency: v.currency, positions: [], invested: 0, marketValue: 0, unrealized: 0, realized: 0 };
      groupMap.set(v.currency, g);
    }
    g.positions.push(v);
    g.invested += v.costBasisRemaining;
    g.marketValue += v.marketValue ?? 0;
    g.unrealized += v.unrealized ?? 0;
    g.realized += v.realizedAvg;
  }
  const groups = [...groupMap.values()].sort((a, b) => a.currency.localeCompare(b.currency));

  // Whole-account totals, in EUR and in USD.
  const totalsFor = (base: string): Totals => {
    let invested = 0,
      marketValue = 0,
      unrealized = 0,
      realized = 0,
      complete = true;
    for (const g of groups) {
      const inv = convert(g.invested, g.currency, base, fx);
      const mv = convert(g.marketValue, g.currency, base, fx);
      const un = convert(g.unrealized, g.currency, base, fx);
      const re = convert(g.realized, g.currency, base, fx);
      if (inv == null || mv == null || un == null || re == null) {
        complete = false;
        continue;
      }
      invested += inv;
      marketValue += mv;
      unrealized += un;
      realized += re;
    }
    return { invested, marketValue, unrealized, realized, complete };
  };
  const totalsEur = totalsFor("EUR");
  const totalsUsd = totalsFor("USD");

  // Your own money at work: cash out minus cash in, before any recycling.
  const ownCapital = computeCapitalFlow(trades, (sym) => {
    const s = secBySymbol.get(sym);
    return s?.isOption ? s.multiplier || 100 : 1;
  });
  let ownCapitalEur: number | null = 0;
  for (const c of ownCapital) {
    const v = convert(c.net, c.currency, "EUR", fx);
    if (v == null) {
      ownCapitalEur = null;
      break;
    }
    ownCapitalEur += v;
  }

  // Portfolio-wide day change (EUR), vs each holding's previous close.
  let dcSum = 0,
    ydaySum = 0,
    anyDay = false;
  for (const v of views) {
    if (Math.abs(v.currentQty) <= 1e-9) continue;
    if (v.dayChangeEur == null || v.marketValueEur == null) {
      anyDay = false;
      break;
    }
    dcSum += v.dayChangeEur;
    ydaySum += v.marketValueEur - v.dayChangeEur;
    anyDay = true;
  }
  const dayChangeEur = anyDay ? dcSum : null;
  const dayChangePct = anyDay && ydaySum > 0 ? dcSum / ydaySum : null;

  const lastPriceUpdate = securities.reduce<string | null>((max, s) => {
    if (!s.lastPriceAt) return max;
    return max == null || s.lastPriceAt > max ? s.lastPriceAt : max;
  }, null);

  const missingPrices = views
    .filter((v) => Math.abs(v.currentQty) > 1e-9 && v.lastPrice == null)
    .map((v) => v.symbol);

  return {
    groups,
    totalsEur,
    totalsUsd,
    ownCapital,
    ownCapitalEur,
    dayChangeEur,
    dayChangePct,
    lastPriceUpdate,
    missingPrices,
    hasData: trades.length > 0,
  };
}
