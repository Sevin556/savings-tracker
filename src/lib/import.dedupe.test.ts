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
const { getAllTrades } = await import("./repo");

const U = "dedupe-test-user";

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
