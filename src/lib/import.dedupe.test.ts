import { describe, expect, it } from "vitest";
import fs from "node:fs";

// Throwaway DB so this never touches real data.
const DB = "/tmp/savings-import-dedupe-test.db";
try {
  fs.rmSync(DB, { force: true });
} catch {
  // ignore
}
process.env.DATABASE_URL = `file:${DB}`;

const { importIbkrCsv } = await import("./import");
const { getAllTrades, getTradesForSymbol, getSecurityBySymbol, setCurrencyOverride, updateSecurityQuote } = await import("./repo");

const U = "dedupe-test-user";

it("corrects an ETF currency across imports and restores the broker values on reset", async () => {
  const user = "currency-test";
  const csv = `Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass,TradeID
ETF,BUY,2,100,-1,USD,20250101;100000,STK,first`;
  await importIbkrCsv(user, csv, null);
  const security = await getSecurityBySymbol(user, "ETF");
  const id = security!.id;
  const quote = { price: 110, prevClose: 109, atIso: "2025-01-02", name: null };
  await updateSecurityQuote(user, id, quote);
  expect(await setCurrencyOverride("other", id, "EUR")).toBe(false);
  expect(await setCurrencyOverride(user, id, "EUR")).toBe(true);
  await updateSecurityQuote(user, id, quote, "USD");
  expect(await getSecurityBySymbol(user, "ETF")).toMatchObject({ currency: "EUR", lastPrice: null, prevClose: null });
  expect((await importIbkrCsv(user, csv, null)).added).toBe(0);
  await importIbkrCsv(user, csv.replace("first", "second").replace("20250101", "20250201"), null);
  expect((await getAllTrades(user)).map(t => t.currency)).toEqual(["EUR", "EUR"]);
  expect((await getTradesForSymbol(user, "ETF"))[0]).toMatchObject({ currency: "EUR", price: 100, commission: 1 });
  await setCurrencyOverride(user, id, null);
  expect((await getAllTrades(user)).map(t => t.currency)).toEqual(["USD", "USD"]);
});

it("flags GSAT trades before split-adjusted trading including on re-import", async () => {
  const header = "Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass";
  const buy = header + "\nGSAT,BUY,100,1.82,-0.67,USD,20250128;053727,STK";
  await importIbkrCsv("gsat", buy, null);
  const repeat = await importIbkrCsv("gsat", buy, null);
  expect(repeat.added).toBe(0);
  expect(repeat.warnings.join(" ")).toContain("1-for-15");
  const later = await importIbkrCsv("gsat-later", buy.replace("20250128", "20250211"), null);
  expect(later.warnings).toEqual([]);
});

// Same fill, exported twice: once WITH IBKR's execution id, once from an export
// that has no exec-id column (so the parser synthesizes one).
const WITH_EXEC_ID = `Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass,TradeID
MDA,BUY,50,35.31,-1,USD,20260626;112730,STK,00012dc6.6a3e8be8.01.01`;

const WITHOUT_EXEC_ID = `Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass
MDA,BUY,50,35.31,-1,USD,20260626;112730,STK`;

// Two genuine partial fills: identical size/price/second, DISTINCT real exec ids.
const PARTIAL_FILLS = `Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass,TradeID
AAPL,SELL,1,271.105,-1,USD,20251119;153000,STK,0000d759.691dd42c.01.01
AAPL,SELL,1,271.105,-1,USD,20251119;153000,STK,0000d759.691dd42a.01.01`;

describe("import dedupe across exports with and without exec ids", () => {
  it.each([true, false])("counts a split order once (activity first: %s)", async activityFirst => {
    const user = "split-" + activityFirst;
    const activity = `Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,Comm/Fee
Trades,Data,Order,Stocks,USD,LUNR,"2026-06-15, 04:00:00",100,28,-0.35`;
    const flex = `Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass,TradeID
LUNR,BUY,35,28,-0.40,USD,20260615;040000,STK,a
LUNR,BUY,65,28,0.05,USD,20260615;040002,STK,b
LUNR,BUY,10,28,-0.1,USD,20260615;041000,STK,c`;
    for (const csv of activityFirst ? [activity, flex] : [flex, activity]) {
      await importIbkrCsv(user, csv, "test.csv");
    }
    expect((await getAllTrades(user)).reduce((n,t) => n + t.quantity, 0)).toBe(110);
  });
  it("does not double-import the same fill when the second export lacks exec ids", async () => {
    const first = await importIbkrCsv(U, WITH_EXEC_ID, "with-ids.csv");
    expect(first.added).toBe(1);

    // Re-importing the same trade from an export with no exec-id column must be
    // recognised as a duplicate, not inserted again.
    const second = await importIbkrCsv(U, WITHOUT_EXEC_ID, "no-ids.csv");
    expect(second.added).toBe(0);
    expect(second.duplicates).toBe(1);

    const trades = await getAllTrades(U);
    expect(trades.filter((t) => t.symbol === "MDA")).toHaveLength(1);
  });

  it("still imports genuine partial fills that share size/price/timestamp", async () => {
    // Distinct REAL exec ids => two separate executions, both must be kept.
    const res = await importIbkrCsv(U, PARTIAL_FILLS, "fills.csv");
    expect(res.added).toBe(2);

    const trades = await getAllTrades(U);
    expect(trades.filter((t) => t.symbol === "AAPL")).toHaveLength(2);
  });

  it("is idempotent when the same no-exec-id export is imported twice", async () => {
    const again = await importIbkrCsv(U, WITHOUT_EXEC_ID, "no-ids-again.csv");
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(1);
  });
});
