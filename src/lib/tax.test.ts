import { describe, expect, it } from "vitest";
import { computeSymbolTax } from "./tax";
import type { Trade } from "./types";

function t(side: "BUY" | "SELL", date: string, quantity: number, price: number): Trade {
  return {
    side,
    quantity,
    price,
    commission: 0,
    currency: "USD",
    symbol: "TEST",
    tradeDatetime: date,
  };
}

describe("computeSymbolTax — Slovak 1-year holding test", () => {
  const { sales, openLots } = computeSymbolTax("TEST", "USD", [
    t("BUY", "2023-01-01T10:00:00", 10, 10),
    t("SELL", "2023-06-01T10:00:00", 4, 20), // ~151 days held -> taxable
    t("SELL", "2024-03-01T10:00:00", 3, 25), // ~425 days held -> exempt
  ]);

  it("flags a sale held under a year as taxable", () => {
    expect(sales[0].exempt).toBe(false);
    expect(sales[0].gain).toBeCloseTo(40, 6); // 4 * (20 - 10)
    expect(sales[0].heldDays).toBeGreaterThan(140);
  });

  it("flags a sale held over a year as exempt", () => {
    expect(sales[1].exempt).toBe(true);
    expect(sales[1].gain).toBeCloseTo(45, 6); // 3 * (25 - 10)
    expect(sales[1].heldDays).toBeGreaterThan(365);
  });

  it("leaves the unsold lot open", () => {
    expect(openLots).toHaveLength(1);
    expect(openLots[0].qty).toBeCloseTo(3, 6);
  });

  it("treats exactly one year as NOT exempt (must exceed 1 year)", () => {
    const oneYear = computeSymbolTax("TEST", "USD", [
      t("BUY", "2023-01-01T10:00:00", 1, 10),
      t("SELL", "2024-01-01T10:00:00", 1, 20), // exactly 1 year
    ]);
    expect(oneYear.sales[0].exempt).toBe(false);
  });
});
