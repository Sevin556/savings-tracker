import type { PortfolioSummary, PositionView } from "./portfolio";

export interface AllocationSlice {
  label: string;
  valueEur: number;
  pct: number; // 0..1 of total market value
}

export interface PerformerRow {
  symbol: string;
  currency: string;
  unrealized: number | null;
  unrealizedPct: number | null;
  unrealizedEur: number | null;
}

export interface AnalyticsResult {
  totalMarketValueEur: number;
  allocationByPosition: AllocationSlice[];
  allocationByCurrency: AllocationSlice[];
  topPerformers: PerformerRow[];
  bottomPerformers: PerformerRow[];
  realizedVsUnrealizedEur: { realized: number; unrealized: number };
  realizedByYearEur: { year: string; value: number }[];
  concentrationPct: number | null; // largest single position as fraction of total
  hasValues: boolean; // any held position has a EUR market value
  incompleteFx: boolean; // some EUR conversions were unavailable
}

const HELD = (p: PositionView) => p.currentQty > 0;

/** Derive analytics/insights from an already-computed portfolio summary. Pure. */
export function computeAnalytics(summary: PortfolioSummary): AnalyticsResult {
  const positions = summary.groups.flatMap((g) => g.positions);
  let incompleteFx = !summary.totalsEur.complete;

  // Held positions that have a EUR market value drive allocation.
  const valued = positions.filter(
    (p) => HELD(p) && p.marketValueEur != null && p.marketValueEur > 0
  );
  if (positions.some((p) => HELD(p) && p.marketValueEur == null)) incompleteFx = true;

  const totalMarketValueEur = valued.reduce((s, p) => s + (p.marketValueEur ?? 0), 0);

  const allocationByPosition: AllocationSlice[] = valued
    .map((p) => ({
      label: p.symbol,
      valueEur: p.marketValueEur ?? 0,
      pct: totalMarketValueEur > 0 ? (p.marketValueEur ?? 0) / totalMarketValueEur : 0,
    }))
    .sort((a, b) => b.valueEur - a.valueEur);

  // Allocation by currency.
  const byCcy = new Map<string, number>();
  for (const p of valued) {
    byCcy.set(p.currency, (byCcy.get(p.currency) ?? 0) + (p.marketValueEur ?? 0));
  }
  const allocationByCurrency: AllocationSlice[] = [...byCcy.entries()]
    .map(([label, valueEur]) => ({
      label,
      valueEur,
      pct: totalMarketValueEur > 0 ? valueEur / totalMarketValueEur : 0,
    }))
    .sort((a, b) => b.valueEur - a.valueEur);

  // Performers: held positions with a known unrealized %.
  const ranked = positions
    .filter((p) => HELD(p) && p.unrealizedPct != null)
    .map<PerformerRow>((p) => ({
      symbol: p.symbol,
      currency: p.currency,
      unrealized: p.unrealized,
      unrealizedPct: p.unrealizedPct,
      unrealizedEur: p.unrealizedEur,
    }))
    .sort((a, b) => (b.unrealizedPct ?? 0) - (a.unrealizedPct ?? 0));
  const topPerformers = ranked.slice(0, 5);
  const bottomPerformers = ranked.slice(-5).reverse();

  // Realized P/L by tax year, aggregated across positions (EUR).
  const yearMap = new Map<string, number>();
  for (const p of positions) {
    for (const [year, val] of Object.entries(p.realizedFifoByYearEur)) {
      if (val == null) {
        incompleteFx = true;
        continue;
      }
      yearMap.set(year, (yearMap.get(year) ?? 0) + val);
    }
  }
  const realizedByYearEur = [...yearMap.entries()]
    .map(([year, value]) => ({ year, value }))
    .sort((a, b) => a.year.localeCompare(b.year));

  return {
    totalMarketValueEur,
    allocationByPosition,
    allocationByCurrency,
    topPerformers,
    bottomPerformers,
    realizedVsUnrealizedEur: {
      realized: summary.totalsEur.realized ?? 0,
      unrealized: summary.totalsEur.unrealized ?? 0,
    },
    realizedByYearEur,
    concentrationPct: allocationByPosition[0]?.pct ?? null,
    hasValues: valued.length > 0,
    incompleteFx,
  };
}
