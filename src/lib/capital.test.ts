import { describe, expect, it } from "vitest";
import { computeCapitalFlow } from "./capital";
import type { Trade } from "./types";

function t(
  side: "BUY" | "SELL",
  quantity: number,
  price: number,
  commission = 0,
  currency = "USD",
  symbol = "TEST"
): Trade {
  return { side, quantity, price, commission, currency, symbol, tradeDatetime: "2024-01-01T10:00:00Z" };
}

const noMultiplier = () => 1;

describe("computeCapitalFlow", () => {
  it("counts reinvested proceeds only once", () => {
    // Put in 100, sell for 150, put the whole 150 back to work.
    // Own money at risk is still only the original 100.
    const [usd] = computeCapitalFlow(
      [t("BUY", 10, 10), t("SELL", 10, 15), t("BUY", 10, 15)],
      noMultiplier
    );
    expect(usd.bought).toBeCloseTo(250, 6);
    expect(usd.sold).toBeCloseTo(150, 6);
    expect(usd.net).toBeCloseTo(100, 6);
  });

  it("matches invested - realized", () => {
    // buy 100, sell 50 @ 20 (cost 10 -> realized 500), leaving 50 @ 10 = 500 invested.
    // invested - realized = 500 - 500 = 0 of own money left in.
    const [usd] = computeCapitalFlow([t("BUY", 100, 10), t("SELL", 50, 20)], noMultiplier);
    expect(usd.net).toBeCloseTo(0, 6);
  });

  it("goes negative once you have taken out more than you put in", () => {
    const [usd] = computeCapitalFlow([t("BUY", 10, 10), t("SELL", 10, 30)], noMultiplier);
    expect(usd.net).toBeCloseTo(-200, 6);
  });

  it("includes commissions on both sides", () => {
    const [usd] = computeCapitalFlow([t("BUY", 10, 10, 5), t("SELL", 10, 10, 5)], noMultiplier);
    // paid 105 out, got 95 back -> 10 of own money consumed by fees
    expect(usd.net).toBeCloseTo(10, 6);
  });

  it("applies the option multiplier to premium", () => {
    const [usd] = computeCapitalFlow([t("BUY", 2, 5.91, 0, "USD", "OPT")], () => 100);
    expect(usd.bought).toBeCloseTo(1182, 6); // 2 x 5.91 x 100
  });

  it("keeps currencies separate", () => {
    const rows = computeCapitalFlow(
      [t("BUY", 10, 10, 0, "USD"), t("BUY", 10, 10, 0, "EUR")],
      noMultiplier
    );
    expect(rows.map((r) => r.currency)).toEqual(["EUR", "USD"]);
    expect(rows.every((r) => r.net === 100)).toBe(true);
  });
});
