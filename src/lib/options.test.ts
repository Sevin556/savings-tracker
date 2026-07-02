import { describe, expect, it } from "vitest";
import { computeOptionPosition } from "./options";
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
    symbol: "AAPL  240621C00200000",
    tradeDatetime: date,
  };
}

describe("computeOptionPosition", () => {
  it("long round-trip realizes (sell - buy) × qty × multiplier", () => {
    const p = computeOptionPosition(
      [t("BUY", "2024-01-01T10:00:00", 2, 2.5), t("SELL", "2024-03-01T10:00:00", 2, 4.0)],
      100
    );
    expect(p.currentQty).toBe(0);
    expect(p.realized).toBeCloseTo(300, 6); // (4.0 - 2.5) * 2 * 100
    expect(p.realizedByYear["2024"]).toBeCloseTo(300, 6);
  });

  it("short round-trip (sell-to-open, buy-to-close) realizes (open - close)", () => {
    const p = computeOptionPosition(
      [t("SELL", "2024-01-01T10:00:00", 1, 3.0), t("BUY", "2024-02-01T10:00:00", 1, 1.0)],
      100
    );
    expect(p.currentQty).toBe(0);
    expect(p.realized).toBeCloseTo(200, 6); // (3.0 - 1.0) * 1 * 100
  });

  it("tracks an open long position", () => {
    const p = computeOptionPosition([t("BUY", "2024-01-01T10:00:00", 3, 1.0)], 100);
    expect(p.currentQty).toBe(3);
    expect(p.avgOpenPrice).toBeCloseTo(1.0, 6);
    expect(p.realized).toBe(0);
  });

  it("tracks an open short position (negative qty)", () => {
    const p = computeOptionPosition([t("SELL", "2024-01-01T10:00:00", 2, 2.0)], 100);
    expect(p.currentQty).toBe(-2);
    expect(p.avgOpenPrice).toBeCloseTo(2.0, 6);
  });

  it("closes then flips direction on an oversized opposite trade", () => {
    const p = computeOptionPosition(
      [t("BUY", "2024-01-01T10:00:00", 1, 1.0), t("SELL", "2024-02-01T10:00:00", 3, 2.0)],
      100
    );
    // closes the 1 long: (2-1)*1*100 = 100, then opens short 2 @ 2.0
    expect(p.realized).toBeCloseTo(100, 6);
    expect(p.currentQty).toBe(-2);
    expect(p.avgOpenPrice).toBeCloseTo(2.0, 6);
  });

  it("nets commissions into realized P/L on close", () => {
    const p = computeOptionPosition(
      [t("BUY", "2024-01-01T10:00:00", 1, 2.0, 1), t("SELL", "2024-02-01T10:00:00", 1, 3.0, 1)],
      100
    );
    expect(p.realized).toBeCloseTo(98, 6); // (3-2)*100 - 1 - 1
  });

  it("auto-expires a past-dated open LONG worthless (full loss)", () => {
    const p = computeOptionPosition([t("BUY", "2019-06-01T10:00:00", 1, 2.0)], 100, {
      expiry: "2020-01-01",
    });
    expect(p.expired).toBe(true);
    expect(p.currentQty).toBe(0);
    expect(p.realized).toBeCloseTo(-200, 6); // -2.0 * 1 * 100
  });

  it("auto-expires a past-dated open SHORT worthless (keep premium)", () => {
    const p = computeOptionPosition([t("SELL", "2019-06-01T10:00:00", 1, 3.0)], 100, {
      expiry: "2020-01-01",
    });
    expect(p.expired).toBe(true);
    expect(p.currentQty).toBe(0);
    expect(p.realized).toBeCloseTo(300, 6); // 3.0 * 1 * 100
  });

  it("does not expire a future-dated contract", () => {
    const p = computeOptionPosition([t("BUY", "2024-01-01T10:00:00", 1, 2.0)], 100, {
      expiry: "2099-01-01",
    });
    expect(p.expired).toBe(false);
    expect(p.currentQty).toBe(1);
  });
});
