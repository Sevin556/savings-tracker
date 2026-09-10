import { parseIbkrCsv } from "./ibkr";
import {
  createImportBatch,
  ensureSecurity,
  finalizeImportBatch,
  insertTrade,
  tradeExistsByNaturalKey,
} from "./repo";

export interface ImportSummary {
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
  const batchId = await createImportBatch(userId, filename);

  let added = 0;
  let duplicates = 0;

  // Cache security ids within this import to avoid repeated upserts.
  const secCache = new Map<string, number>();

  for (const t of parsed.trades) {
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
    total: parsed.trades.length,
    added,
    duplicates,
    skipped: parsed.skipped,
  };
}
