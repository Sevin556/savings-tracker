import { describe, expect, it } from "vitest";
import { parseIbkrCsv } from "./ibkr";

it("reports split ratios once across corporate-action legs without creating trades", () => {
  const parsed = parseIbkrCsv(`Corporate Actions,Header,Report Date,Description,Quantity
Corporate Actions,Data,2026-08-14,TEST(ABC) Split 1 for 30,1
Corporate Actions,Data,2026-08-14,TEST.OLD(ABC) Split 1 for 30,-30
Corporate Actions,Data,2026-10-10,TEST(DEF) Split 3 for 2,12`);
  expect(parsed.trades).toEqual([]);
  expect(parsed.warnings).toEqual([
    "TEST: 1-for-30 reverse split (reported 2026-08-14).",
    "TEST: 3-for-2 stock split (reported 2026-10-10).",
  ]);
});

const FLEX = `Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,DateTime,AssetClass,Description,ListingExchange,TradeID
AAPL,BUY,10,150,-1,USD,20240115;100000,STK,APPLE INC,NASDAQ,1001
AAPL,SELL,-4,180,-1,USD,20240520;101500,STK,APPLE INC,NASDAQ,1002
EURUSD,BUY,1000,1.08,-2,USD,20240115;100000,CASH,EUR.USD,IDEALFX,1099`;

const ACTIVITY = `Statement,Header,Field Name,Field Value
Statement,Data,BrokerName,Interactive Brokers
Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,Comm/Fee,Code
Trades,Data,Order,Stocks,USD,AAPL,"2024-01-15, 10:00:00",10,150,-1,O
Trades,Data,Order,Stocks,USD,AAPL,"2024-05-20, 10:15:00",-4,180,-1,C
Trades,SubTotal,,Stocks,USD,AAPL,,6,,,
Trades,Data,Order,Forex,USD,EUR.USD,"2024-01-15, 10:00:00",1000,1.08,-2,
Trades,Total,,,,,,,,,`;

describe("parseIbkrCsv — Flex Query", () => {
  const res = parseIbkrCsv(FLEX);
  it("detects flex format and keeps only stocks", () => {
    expect(res.format).toBe("flex");
    expect(res.trades).toHaveLength(2); // forex row dropped
    expect(res.skipped).toBe(1);
  });
  it("normalizes side, quantity, commission, datetime", () => {
    const [buy, sell] = res.trades;
    expect(buy.side).toBe("BUY");
    expect(buy.quantity).toBe(10);
    expect(buy.commission).toBe(1); // abs of -1
    expect(buy.tradeDatetime).toBe("2024-01-15T10:00:00");
    expect(buy.currency).toBe("USD");
    expect(sell.side).toBe("SELL");
    expect(sell.quantity).toBe(4);
  });
  it("uses provided trade id as exec id", () => {
    expect(res.trades[0].execId).toBe("1001");
  });
});

describe("parseIbkrCsv — Activity Statement", () => {
  const res = parseIbkrCsv(ACTIVITY);
  it("detects activity format and keeps only stocks", () => {
    expect(res.format).toBe("activity");
    expect(res.trades).toHaveLength(2);
  });
  it("parses quoted 'date, time' fields", () => {
    expect(res.trades[0].tradeDatetime).toBe("2024-01-15T10:00:00");
    expect(res.trades[0].symbol).toBe("AAPL");
    expect(res.trades[1].side).toBe("SELL");
  });
  it("synthesizes a stable exec id when none is provided", () => {
    expect(res.trades[0].execId).toContain("AAPL");
    expect(res.trades[0].execId).toContain("BUY");
  });
});

describe("parseIbkrCsv — re-import stability", () => {
  it("produces identical exec ids across parses (idempotent import)", () => {
    const a = parseIbkrCsv(ACTIVITY).trades.map((t) => t.execId);
    const b = parseIbkrCsv(ACTIVITY).trades.map((t) => t.execId);
    expect(a).toEqual(b);
  });
});
