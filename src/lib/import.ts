import { parseIbkrCsv } from "./ibkr";
import {
  createImportBatch,
  ensureSecurity,
  finalizeImportBatch,
  getAllTrades,
  getSplitsForSymbol,
  insertTrade,
  tradeExistsByNaturalKey,
} from "./repo";

type Fill = {
  symbol: string;
  currency: string;
  side: string;
  tradeDatetime: string;
  quantity: number;
  price: number;
};

// Activity statements timestamp the order at its first fill. Only match a
// complete group: unrelated nearby executions must not be silently discarded.
function matchingFills(order: Fill, fills: Fill[]): Fill[] {
  const start = Date.parse(order.tradeDatetime);
  const candidates = fills.filter(f => {
    const elapsed = Date.parse(f.tradeDatetime) - start;
    return f.symbol === order.symbol && f.side === order.side &&
      f.currency === order.currency && elapsed >= 0 && elapsed <= 5000;
  });
  if (!candidates.some(f => f.tradeDatetime === order.tradeDatetime)) return [];
  const qty = candidates.reduce((n, f) => n + f.quantity, 0);
  const gross = candidates.reduce((n, f) => n + f.quantity * f.price, 0);
  // Order commissions net rebates while stored fills use absolute fees.
  return Math.abs(qty - order.quantity) < 1e-7 &&
    Math.abs(gross - order.quantity * order.price) < 0.005 ? candidates : [];
}

export interface ImportSummary {
  warnings: string[];
  batchId: number;
  format: string;
  total: number;
  added: number;
  duplicates: number;
  skipped: number;
}

/** Parse an IBKR CSV and persist its trades, deduplicating by exec id. */
export async function importIbkrCsv(
  userId: string,
  text: string,
  filename: string | null
): Promise<ImportSummary> {
  const parsed = parseIbkrCsv(text);
  // Nasdaq corporate action ECA2025-57. Trade-only exports omit this event.
  if (parsed.trades.some(t => t.symbol === "GSAT" && !t.isOption &&
      t.currency === "USD" && t.tradeDatetime.slice(0, 10) < "2025-02-11")) {
    const recorded = await getSplitsForSymbol(userId, "GSAT");
    if (!recorded.some(s => s.exDate === "2025-02-11" && Math.abs(s.factor - 1 / 15) < 1e-8)) {
      parsed.warnings.push("GSAT: 1-for-15 reverse split. Split-adjusted trading began February 11, 2025.");
    }
  }
  const stored = (await getAllTrades(userId, "original")).filter(t => t.source === "ibkr" && t.ibkrExecId);
  const existingIds = new Set(stored.map(t => t.ibkrExecId));
  const orders = stored.filter(t => t.ibkrExecId?.startsWith(t.symbol + "|"));
  const executions = stored.filter(t => !t.ibkrExecId?.startsWith(t.symbol + "|"));
  const incoming = parsed.trades.filter(t => !t.execIdSynthetic && !existingIds.has(t.execId));
  const covered = new Set<Fill>();
  for (const order of orders) {
    for (const fill of matchingFills(order, incoming)) covered.add(fill);
  }
  const batchId = await createImportBatch(userId, filename);

  let added = 0;
  let duplicates = 0;

  // Cache security ids within this import to avoid repeated upserts.
  const secCache = new Map<string, number>();

  for (const t of parsed.trades) {
    if (covered.has(t) || (t.execIdSynthetic && matchingFills(t, executions).length > 0)) {
      duplicates++;
      continue;
    }
    let securityId = secCache.get(t.symbol);
    if (securityId == null) {
      securityId = await ensureSecurity(userId, {
        symbol: t.symbol,
        name: t.name,
        currency: t.currency,
        assetClass: t.assetClass,
        exchange: t.exchange,
        isOption: t.isOption,
        multiplier: t.multiplier,
        underlying: t.underlying,
        strike: t.strike,
        expiry: t.expiry,
        optRight: t.right,
      });
      secCache.set(t.symbol, securityId);
    }

    // Exports without an execution-id column get a synthesized exec id, which
    // never matches the real IBKR id already stored for the same fill — so
    // dedupe those on the natural key instead, or the trade imports twice.
    if (
      t.execIdSynthetic &&
      (await tradeExistsByNaturalKey(userId, {
        securityId,
        side: t.side,
        quantity: t.quantity,
        price: t.price,
        tradeDatetime: t.tradeDatetime,
      }))
    ) {
      duplicates++;
      continue;
    }

    const inserted = await insertTrade(userId, {
      securityId,
      side: t.side,
      quantity: t.quantity,
      price: t.price,
      currency: t.currency,
      commission: t.commission,
      tradeDatetime: t.tradeDatetime,
      ibkrExecId: t.execId,
      source: "ibkr",
      batchId,
    });
    if (inserted) added++;
    else duplicates++;
  }

  await finalizeImportBatch(userId, batchId, { added, skipped: parsed.skipped, duplicates });

  return {
    batchId,
    format: parsed.format,
    warnings: parsed.warnings,
    total: parsed.trades.length,
    added,
    duplicates,
    skipped: parsed.skipped,
  };
}
