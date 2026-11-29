import { describe, expect, it } from "vitest";
import { computeAnalytics } from "./analytics";
import type { PortfolioSummary, PositionView } from "./portfolio";

function pv(o: Partial<PositionView>): PositionView {
  return {
    symbol: "X",
    name: null,
    currency: "USD",
    isOption: false,
    expiry: null,
    underlying: null,
    strike: null,
    optRight: null,
    expired: false,
    currentQty: 10,
    originalAvgCost: 1,
    currentAvgCost: 1,
    avgSellPrice: null,
    lastPrice: 1,
    lastPriceAt: null,
    prevClose: null,
    priceSymbol: null,
    marketValue: 0,
    costBasisRemaining: 0,
    unrealized: 0,
    unrealizedPct: 0,
    dayChange: null,
    dayChangePct: null,
    realizedAvg: 0,
    realizedFifo: 0,
    marketValueEur: null,
    costBasisEur: null,
    unrealizedEur: null,
    dayChangeEur: null,
    realizedAvgEur: null,
    realizedFifoByYearEur: {},
    result: {} as PositionView["result"],
    ...o,
  };
}

const summary: PortfolioSummary = {
  groups: [
    {
      currency: "USD",
      invested: 0,
      marketValue: 0,
      unrealized: 0,
      realized: 0,
      positions: [
        pv({ symbol: "AAPL", currency: "USD", marketValueEur: 1000, unrealizedPct: 0.2, unrealizedEur: 200, realizedFifoByYearEur: { "2024": 100 } }),
        pv({ symbol: "MSFT", currency: "USD", marketValueEur: 3000, unrealizedPct: -0.1, unrealizedEur: -100, realizedFifoByYearEur: { "2024": 50, "2023": 20 } }),
      ],
    },
    {
      currency: "EUR",
      invested: 0,
      marketValue: 0,
      unrealized: 0,
      realized: 0,
      positions: [
        pv({ symbol: "ASML", currency: "EUR", marketValueEur: 1000, unrealizedPct: 0.05, unrealizedEur: 50 }),
      ],
    },
  ],
  totalsEur: { invested: 0, marketValue: 5000, unrealized: 150, realized: 170, complete: true },
  totalsUsd: { invested: 0, marketValue: 5500, unrealized: 165, realized: 187, complete: true },
  dayChangeEur: 50,
  dayChangePct: 0.01,
  ownCapital: [],
  ownCapitalEur: 0,
  lastPriceUpdate: null,
  missingPrices: [],
  hasData: true,
};

describe("computeAnalytics", () => {
  const a = computeAnalytics(summary);

  it("totals market value across currencies in EUR", () => {
    expect(a.totalMarketValueEur).toBeCloseTo(5000, 6);
    expect(a.hasValues).toBe(true);
    expect(a.incompleteFx).toBe(false);
  });

  it("ranks allocation by position and reports concentration", () => {
    expect(a.allocationByPosition[0].label).toBe("MSFT");
    expect(a.allocationByPosition[0].pct).toBeCloseTo(0.6, 6);
    expect(a.concentrationPct).toBeCloseTo(0.6, 6);
  });

  it("allocates by currency", () => {
    expect(a.allocationByCurrency[0].label).toBe("USD");
    expect(a.allocationByCurrency[0].pct).toBeCloseTo(0.8, 6);
    expect(a.allocationByCurrency[1].label).toBe("EUR");
  });

  it("orders top and bottom performers by unrealized %", () => {
    expect(a.topPerformers[0].symbol).toBe("AAPL");
    expect(a.bottomPerformers[0].symbol).toBe("MSFT");
  });

  it("aggregates realized P/L by year across positions", () => {
    expect(a.realizedByYearEur).toEqual([
      { year: "2023", value: 20 },
      { year: "2024", value: 150 },
    ]);
  });

  it("passes through realized vs unrealized EUR totals", () => {
    expect(a.realizedVsUnrealizedEur.realized).toBe(170);
    expect(a.realizedVsUnrealizedEur.unrealized).toBe(150);
  });
});
