import { describe, expect, it } from "vitest";
import { adjustTradesForSplits, computePosition, valuePosition } from "./costBasis";
import type { Trade } from "./types";

function t(
  side: "BUY" | "SELL",
  date: string,
  quantity: number,
  price: number,
  commission = 0
): Trade {
  return {
    side,
    quantity,
    price,
    commission,
    currency: "USD",
    symbol: "TEST",
    tradeDatetime: date,
  };
}

describe("computePosition — keep original price through sell + rebuy", () => {
  const pos = computePosition([
    t("BUY", "2024-01-01T10:00:00Z", 10, 100),
    t("SELL", "2024-06-01T10:00:00Z", 10, 120),
    t("BUY", "2024-09-01T10:00:00Z", 5, 150),
  ]);

  it("keeps the original average price after selling out and rebuying", () => {
    expect(pos.originalAvgCost).toBeCloseTo(100, 6); // frozen at first sell
    expect(pos.currentAvgCost).toBeCloseTo(150, 6); // reflects the rebuy
  });

  it("banks the realized profit from the sale", () => {
    expect(pos.realizedAvg).toBeCloseTo(200, 6); // (120-100)*10
    expect(pos.realizedFifo).toBeCloseTo(200, 6);
  });

  it("tracks current holding and totals", () => {
    expect(pos.currentQty).toBeCloseTo(5, 6);
    expect(pos.totalBuyQty).toBeCloseTo(15, 6);
    expect(pos.totalSellQty).toBeCloseTo(10, 6);
    expect(pos.costBasisRemaining).toBeCloseTo(750, 6); // 5*150
    expect(pos.openLots).toHaveLength(1);
    expect(pos.openLots[0].quantity).toBeCloseTo(5, 6);
    expect(pos.openLots[0].costPerShare).toBeCloseTo(150, 6);
  });
});

describe("computePosition — partial sell, commissions folded in", () => {
  const pos = computePosition([
    t("BUY", "2024-01-01T10:00:00Z", 10, 100, 5),
    t("BUY", "2024-02-01T10:00:00Z", 10, 110, 5),
    t("SELL", "2024-03-01T10:00:00Z", 5, 130, 5),
  ]);

  it("average cost includes commissions and is unchanged by the sell", () => {
    // pool: (1005 + 1105) / 20 = 105.5
    expect(pos.currentAvgCost).toBeCloseTo(105.5, 6);
    expect(pos.originalAvgCost).toBeCloseTo(105.5, 6);
  });

  it("realized P/L differs between average and FIFO methods", () => {
    // avg: proceeds 645 - 5*105.5 = 117.5
    expect(pos.realizedAvg).toBeCloseTo(117.5, 6);
    // fifo: proceeds 645 - 5*100.5 = 142.5 (oldest lot @100.5)
    expect(pos.realizedFifo).toBeCloseTo(142.5, 6);
  });

  it("reports the average sell price", () => {
    expect(pos.avgSellPrice).toBeCloseTo(130, 6); // single sell at 130
  });

  it("leaves two open FIFO lots", () => {
    expect(pos.currentQty).toBeCloseTo(15, 6);
    expect(pos.openLots).toHaveLength(2);
    expect(pos.openLots[0].quantity).toBeCloseTo(5, 6); // remainder of lot 1
    expect(pos.openLots[1].quantity).toBeCloseTo(10, 6);
  });
});

describe("computePosition — FIFO realized P/L bucketed by tax year", () => {
  const pos = computePosition([
    t("BUY", "2023-01-01T10:00:00Z", 10, 10),
    t("BUY", "2023-02-01T10:00:00Z", 10, 20),
    t("SELL", "2023-06-01T10:00:00Z", 5, 30),
    t("SELL", "2024-03-01T10:00:00Z", 10, 25),
  ]);

  it("splits FIFO realized gains across years", () => {
    expect(pos.realizedFifoByYear["2023"]).toBeCloseTo(100, 6); // 5*(30-10)
    expect(pos.realizedFifoByYear["2024"]).toBeCloseTo(100, 6); // 5*(25-10)+5*(25-20)
    expect(pos.realizedFifo).toBeCloseTo(200, 6);
  });

  it("average-method realized differs from FIFO", () => {
    // avg cost is flat 15: 5*(30-15) + 10*(25-15) = 75 + 100 = 175
    expect(pos.realizedAvg).toBeCloseTo(175, 6);
    expect(pos.currentQty).toBeCloseTo(5, 6);
    expect(pos.currentAvgCost).toBeCloseTo(15, 6);
  });
});

describe("computePosition — never sold: original equals current", () => {
  const pos = computePosition([
    t("BUY", "2024-01-01T10:00:00Z", 10, 100),
    t("BUY", "2024-02-01T10:00:00Z", 10, 200),
  ]);
  it("falls back original = current average when nothing sold", () => {
    expect(pos.originalAvgCost).toBeCloseTo(150, 6);
    expect(pos.currentAvgCost).toBeCloseTo(150, 6);
    expect(pos.realizedAvg).toBe(0);
  });
});

describe("adjustTradesForSplits", () => {
  it("adjusts pre-split trades and leaves post-split trades untouched", () => {
    const adj = adjustTradesForSplits(
      [
        t("BUY", "2024-01-01T10:00:00Z", 10, 400),
        t("SELL", "2024-07-01T10:00:00Z", 10, 110),
      ],
      [{ exDate: "2024-06-01", factor: 4 }]
    );
    expect(adj[0].quantity).toBeCloseTo(40, 6); // 10 -> 40 shares
    expect(adj[0].price).toBeCloseTo(100, 6); // 400 -> 100
    expect(adj[1].quantity).toBeCloseTo(10, 6); // post-split sell unchanged
    expect(adj[1].price).toBeCloseTo(110, 6);

    const pos = computePosition(adj);
    expect(pos.currentQty).toBeCloseTo(30, 6);
    expect(pos.currentAvgCost).toBeCloseTo(100, 6);
    expect(pos.realizedAvg).toBeCloseTo(100, 6); // (110 - 100) * 10
  });
});

describe("valuePosition", () => {
  const pos = computePosition([
    t("BUY", "2024-01-01T10:00:00Z", 10, 100),
    t("SELL", "2024-06-01T10:00:00Z", 10, 120),
    t("BUY", "2024-09-01T10:00:00Z", 5, 150),
  ]);
  it("computes market value and unrealized P/L from last price", () => {
    const v = valuePosition(pos, 160);
    expect(v.marketValue).toBeCloseTo(800, 6); // 5*160
    expect(v.unrealized).toBeCloseTo(50, 6); // 800 - 750
    expect(v.unrealizedPct).toBeCloseTo(50 / 750, 6);
  });
  it("returns nulls when there is no price", () => {
    const v = valuePosition(pos, null);
    expect(v.marketValue).toBeNull();
    expect(v.unrealized).toBeNull();
  });
});

describe("computePosition — original price vs adding new money", () => {
  it("keeps the original price when selling out and rebuying the SAME amount", () => {
    const pos = computePosition([
      t("BUY", "2024-01-01T10:00:00Z", 100, 10),
      t("SELL", "2024-06-01T10:00:00Z", 100, 30),
      t("BUY", "2024-09-01T10:00:00Z", 100, 28),
    ]);
    // Re-entering a position you already held is not new money.
    expect(pos.originalAvgCost).toBeCloseTo(10, 6);
    expect(pos.currentAvgCost).toBeCloseTo(28, 6);
  });

  it("blends in only the shares that exceed the size previously held", () => {
    const pos = computePosition([
      t("BUY", "2024-01-01T10:00:00Z", 100, 10),
      t("SELL", "2024-06-01T10:00:00Z", 100, 30),
      t("BUY", "2024-09-01T10:00:00Z", 100, 28), // rebuy — protected
      t("BUY", "2024-10-01T10:00:00Z", 100, 20), // genuinely new money
    ]);
    // (100 x 10 + 100 x 20) / 200
    expect(pos.originalAvgCost).toBeCloseTo(15, 6);
    expect(pos.currentQty).toBeCloseTo(200, 6);
  });

  it("keeps the original price when only trimming and topping back up", () => {
    const pos = computePosition([
      t("BUY", "2024-01-01T10:00:00Z", 100, 10),
      t("SELL", "2024-06-01T10:00:00Z", 40, 30),
      t("BUY", "2024-09-01T10:00:00Z", 40, 5),
    ]);
    expect(pos.originalAvgCost).toBeCloseTo(10, 6);
  });

  it("blends a partial top-up that overshoots the previous size", () => {
    const pos = computePosition([
      t("BUY", "2024-01-01T10:00:00Z", 100, 10),
      t("SELL", "2024-06-01T10:00:00Z", 50, 30),
      t("BUY", "2024-09-01T10:00:00Z", 100, 6), // 50 rebuy + 50 new
    ]);
    // (100 x 10 + 50 x 6) / 150
    expect(pos.originalAvgCost).toBeCloseTo(1300 / 150, 6);
  });

  it("still blends straight accumulation with no sells at all", () => {
    const pos = computePosition([
      t("BUY", "2024-01-01T10:00:00Z", 100, 10),
      t("BUY", "2024-02-01T10:00:00Z", 100, 20),
    ]);
    expect(pos.originalAvgCost).toBeCloseTo(15, 6);
  });
});
