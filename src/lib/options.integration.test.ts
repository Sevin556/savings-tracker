import { describe, expect, it } from "vitest";
import fs from "node:fs";

// Use a throwaway DB so this never touches real data.
const DB = "/tmp/savings-opt-test.db";
try {
  fs.rmSync(DB, { force: true });
} catch {
  // ignore
}
process.env.DATABASE_URL = `file:${DB}`;

const { importIbkrCsv } = await import("./import");
const { getPortfolioSummary } = await import("./portfolio");
const { getTaxReport } = await import("./tax");
const { upsertFxRate, getSecurities, updateSecurityQuote } = await import("./repo");

const U = "opt-test-user";

const OPT_CSV = `Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass,Description,ListingExchange,TradeID,Multiplier,UnderlyingSymbol,Strike,Expiry,Put/Call
AAPL  240621C00200000,BUY,2,2.50,-1,USD,20240301;100000,OPT,AAPL 21JUN24 200 C,CBOE,5001,100,AAPL,200,20240621,C
AAPL  240621C00200000,SELL,-2,4.00,-1,USD,20240515;100000,OPT,AAPL 21JUN24 200 C,CBOE,5002,100,AAPL,200,20240621,C
TSLA  300920P00150000,SELL,-1,3.00,-1,USD,20240401;100000,OPT,TSLA 20SEP30 150 P,CBOE,5003,100,TSLA,150,20300920,P`;

describe("options end-to-end (import → portfolio → tax)", () => {
  it("imports option trades", async () => {
    const res = await importIbkrCsv(U, OPT_CSV, "opt.csv");
    expect(res.added).toBe(3);
    expect(res.skipped).toBe(0);
  });

  it("reflects a closed long option with realized P/L", async () => {
    const positions = (await getPortfolioSummary(U)).groups.flatMap((g) => g.positions);
    const aapl = positions.find((p) => p.symbol.startsWith("AAPL"));
    expect(aapl?.isOption).toBe(true);
    expect(aapl?.currentQty).toBe(0); // bought 2, sold 2
    expect(aapl?.realizedAvg).toBeCloseTo(298, 6); // (4-2.5)*2*100 - 2 commission
  });

  it("reflects an open short option (negative qty, credit basis)", async () => {
    const positions = (await getPortfolioSummary(U)).groups.flatMap((g) => g.positions);
    const tsla = positions.find((p) => p.symbol.startsWith("TSLA"));
    expect(tsla?.isOption).toBe(true);
    expect(tsla?.currentQty).toBe(-1); // sold-to-open
    expect(tsla?.costBasisRemaining).toBeCloseTo(-300, 6); // 3.00 * 100 * -1 (premium received)
  });

  it("counts option realized P/L as taxable (no 1-year exemption)", async () => {
    await upsertFxRate("EUR", "USD", 1.1, "2024-01-01"); // so USD gains convert to EUR
    const tax = await getTaxReport(U);
    expect(tax.hasData).toBe(true);
    const y2024 = tax.years.find((y) => y.year === "2024");
    expect(y2024?.taxableGainEur ?? 0).toBeGreaterThan(250); // ~298 USD → ~271 EUR
  });

  it("flags an unpriced short and includes its signed change once priced", async () => {
    const user = "short-quote";
    await importIbkrCsv(user, OPT_CSV.replaceAll("USD", "EUR"), "options.csv");
    const short = (await getSecurities(user)).find(s => s.symbol.startsWith("TSLA"))!;
    expect((await getPortfolioSummary(user)).missingPrices).toEqual([short.symbol]);
    await updateSecurityQuote(user, short.id, {
      price: 2, prevClose: 4, name: null, atIso: "2026-01-02T12:00:00Z",
    });
    const summary = await getPortfolioSummary(user);
    expect(summary.dayChangeEur).toBe(200);
    expect(summary.groups[0].positions.find(p => p.symbol === short.symbol)?.dayChangePct).toBe(0.5);
  });

  it("keeps a realized options year visible when its FX rate is missing", async () => {
    const user = "missing-option-fx";
    await importIbkrCsv(user, OPT_CSV.replaceAll("USD", "CAD"), "cad-options.csv");
    const tax = await getTaxReport(user);
    expect(tax.hasData).toBe(true);
    expect(tax.fxComplete).toBe(false);
    expect(tax.years).toContainEqual(expect.objectContaining({
      year: "2024", taxableGainEur: null, estTaxEur: null, exemptGainEur: 0,
    }));
  });

  it("withholds only the affected subtotals for mixed currencies and missing quotes", async () => {
    const user = "mixed-currency";
    const csv = `Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass,Description,ListingExchange,TradeID
ONE,BUY,2,50,0,CAD,20200101;100000,STK,One,TSX,1
ONE,SELL,-1,60,0,CAD,20240201;100000,STK,One,TSX,2
TWO,BUY,10,50,0,EUR,20240101;100000,STK,Two,XETRA,3
TWO,SELL,-10,150,0,EUR,20240201;100000,STK,Two,XETRA,4`;
    await importIbkrCsv(user, csv, "mixed.csv");
    const tax = await getTaxReport(user);
    expect(tax.years).toContainEqual(expect.objectContaining({
      year: "2024", taxableGainEur: 1000, estTaxEur: 95, exemptGainEur: null,
    }));
    expect(tax.openLots).toContainEqual(expect.objectContaining({
      symbol: "ONE", unrealizedEur: null, taxSavedEur: null, estTaxIfSoldEur: 0,
    }));
  });
});
