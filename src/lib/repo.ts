import { getDb } from "./db";
import type { Side, Trade } from "./types";

export interface Security {
  currencyOverride?: string | null;
  id: number;
  symbol: string;
  name: string | null;
  currency: string;
  assetClass: string | null;
  exchange: string | null;
  priceSymbol: string | null;
  lastPrice: number | null;
  lastPriceAt: string | null;
  prevClose: number | null;
  isOption: boolean;
  multiplier: number;
  underlying: string | null;
  strike: number | null;
  expiry: string | null;
  optRight: string | null;
}

export interface StoredTrade extends Trade {
  id: number;
  securityId: number;
  symbol: string;
  batchId: number | null;
}

export interface ImportBatch {
  id: number;
  filename: string | null;
  importedAt: string;
  added: number;
  skipped: number;
  duplicates: number;
}

type Row = Record<string, unknown>;

const num = (v: unknown): number => (v == null ? 0 : Number(v));
const numOrNull = (v: unknown): number | null => (v == null ? null : Number(v));
const str = (v: unknown): string => (v == null ? "" : String(v));
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v));

function toSecurity(r: Row): Security {
  return {
    id: num(r.id),
    symbol: str(r.symbol),
    name: strOrNull(r.name),
    currency: str(r.currency_override ?? r.currency),
    currencyOverride: strOrNull(r.currency_override),
    assetClass: strOrNull(r.asset_class),
    exchange: strOrNull(r.exchange),
    priceSymbol: strOrNull(r.price_symbol),
    lastPrice: numOrNull(r.last_price),
    lastPriceAt: strOrNull(r.last_price_at),
    prevClose: numOrNull(r.prev_close),
    isOption: num(r.is_option) === 1,
    multiplier: r.multiplier == null ? 1 : Number(r.multiplier),
    underlying: strOrNull(r.underlying),
    strike: numOrNull(r.strike),
    expiry: strOrNull(r.expiry),
    optRight: strOrNull(r.opt_right),
  };
}

function toTrade(r: Row): StoredTrade {
  return {
    id: num(r.id),
    securityId: num(r.security_id),
    symbol: str(r.symbol),
    side: str(r.side) as Side,
    quantity: num(r.quantity),
    price: num(r.price),
    currency: str(r.currency_override ?? r.currency),
    commission: num(r.commission),
    tradeDatetime: str(r.trade_datetime),
    ibkrExecId: strOrNull(r.ibkr_exec_id),
    source: str(r.source),
    notes: strOrNull(r.notes),
    batchId: numOrNull(r.batch_id),
  };
}

/** Distinct users that have any securities (used by the scheduled refresh). */
export async function getAllUserIds(): Promise<string[]> {
  const db = await getDb();
  const res = await db.execute("SELECT DISTINCT user_id FROM securities");
  return res.rows.map((r) => str((r as Row).user_id)).filter(Boolean);
}

// --- Securities ---

export interface SecurityInput {
  symbol: string;
  name?: string | null;
  currency: string;
  assetClass?: string | null;
  exchange?: string | null;
  priceSymbol?: string | null;
  isOption?: boolean;
  multiplier?: number;
  underlying?: string | null;
  strike?: number | null;
  expiry?: string | null;
  optRight?: string | null;
}

/** Insert a security for a user, or return the existing one's id. */
export async function ensureSecurity(userId: string, input: SecurityInput): Promise<number> {
  const db = await getDb();
  const res = await db.execute({
    sql: `INSERT INTO securities
            (user_id, symbol, name, currency, asset_class, exchange, price_symbol,
             is_option, multiplier, underlying, strike, expiry, opt_right)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, symbol) DO UPDATE SET
            name = COALESCE(securities.name, excluded.name),
            asset_class = COALESCE(securities.asset_class, excluded.asset_class),
            exchange = COALESCE(securities.exchange, excluded.exchange),
            price_symbol = COALESCE(securities.price_symbol, excluded.price_symbol),
            is_option = excluded.is_option,
            multiplier = COALESCE(securities.multiplier, excluded.multiplier),
            underlying = COALESCE(securities.underlying, excluded.underlying),
            strike = COALESCE(securities.strike, excluded.strike),
            expiry = COALESCE(securities.expiry, excluded.expiry),
            opt_right = COALESCE(securities.opt_right, excluded.opt_right),
            updated_at = datetime('now')
          RETURNING id`,
    args: [
      userId,
      input.symbol,
      input.name ?? null,
      input.currency,
      input.assetClass ?? null,
      input.exchange ?? null,
      input.priceSymbol ?? null,
      input.isOption ? 1 : 0,
      input.multiplier ?? 1,
      input.underlying ?? null,
      input.strike ?? null,
      input.expiry ?? null,
      input.optRight ?? null,
    ],
  });
  return Number(res.rows[0].id);
}

export async function getSecurities(userId: string): Promise<Security[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT * FROM securities WHERE user_id = ? ORDER BY symbol",
    args: [userId],
  });
  return res.rows.map((r) => toSecurity(r as Row));
}

export async function getSecurityBySymbol(
  userId: string,
  symbol: string
): Promise<Security | null> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT * FROM securities WHERE user_id = ? AND symbol = ?",
    args: [userId, symbol],
  });
  return res.rows[0] ? toSecurity(res.rows[0] as Row) : null;
}

export async function setCurrencyOverride(userId: string, id: number, currency: string | null) {
  const db = await getDb();
  const result = await db.execute({
    sql: `UPDATE securities SET currency_override = ?, last_price = NULL,
          prev_close = NULL, last_price_at = NULL, updated_at = datetime('now')
          WHERE id = ? AND user_id = ? AND is_option = 0`,
    args: [currency, id, userId],
  });
  return result.rowsAffected > 0;
}

export async function updateSecurityQuote(
  userId: string,
  id: number,
  q: { price: number; prevClose: number | null; name: string | null; atIso: string },
  expectedCurrency?: string
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE securities
          SET last_price = ?, prev_close = ?, last_price_at = ?,
              name = COALESCE(name, ?), updated_at = datetime('now')
          WHERE id = ? AND user_id = ? AND (? IS NULL OR COALESCE(currency_override, currency) = ?)`,
    args: [q.price, q.prevClose, q.atIso, q.name, id, userId, expectedCurrency ?? null, expectedCurrency ?? null],
  });
}

export async function updateSecurityPriceSymbol(
  userId: string,
  id: number,
  priceSymbol: string | null
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE securities SET price_symbol = ?, updated_at = datetime('now')
          WHERE id = ? AND user_id = ?`,
    args: [priceSymbol, id, userId],
  });
}

// --- Trades ---

export interface TradeInput {
  securityId: number;
  side: Side;
  quantity: number;
  price: number;
  currency: string;
  commission: number;
  tradeDatetime: string;
  ibkrExecId?: string | null;
  source?: string;
  notes?: string | null;
  batchId?: number | null;
}

/** Insert a trade, skipping duplicates by (user_id, ibkr_exec_id). */
export async function insertTrade(userId: string, input: TradeInput): Promise<boolean> {
  const db = await getDb();
  const res = await db.execute({
    sql: `INSERT OR IGNORE INTO trades
            (user_id, security_id, side, quantity, price, currency, commission, trade_datetime, ibkr_exec_id, source, notes, batch_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      userId,
      input.securityId,
      input.side,
      input.quantity,
      input.price,
      input.currency,
      input.commission,
      input.tradeDatetime,
      input.ibkrExecId ?? null,
      input.source ?? "manual",
      input.notes ?? null,
      input.batchId ?? null,
    ],
  });
  return res.rowsAffected > 0;
}

/** Does a trade with this natural key already exist, whatever its exec id?
 *
 *  Used only for imports whose CSV had no execution-id column: the parser
 *  synthesizes an id for those, which can never match the REAL IBKR id already
 *  stored for the same fill from an earlier export — so the same trade would
 *  import twice. Trades that carry a real IBKR exec id are deduped on that id
 *  alone, so genuine partial fills (identical size/price/second, distinct exec
 *  ids) still import separately. Amounts compared with a tolerance, not float
 *  equality. */
export async function tradeExistsByNaturalKey(
  userId: string,
  key: {
    securityId: number;
    side: Side;
    quantity: number;
    price: number;
    tradeDatetime: string;
  }
): Promise<boolean> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT 1 FROM trades
          WHERE user_id = ? AND security_id = ? AND side = ? AND trade_datetime = ?
            AND ABS(quantity - ?) < 0.0000001
            AND ABS(price - ?) < 0.0000001
          LIMIT 1`,
    args: [
      userId,
      key.securityId,
      key.side,
      key.tradeDatetime,
      key.quantity,
      key.price,
    ],
  });
  return res.rows.length > 0;
}

export async function getAllTrades(userId: string, currencyMode: "effective" | "original" = "effective"): Promise<StoredTrade[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT t.*, s.symbol, CASE WHEN ? = 'effective' THEN s.currency_override END AS currency_override
          FROM trades t JOIN securities s ON s.id = t.security_id
          WHERE t.user_id = ?
          ORDER BY t.trade_datetime ASC, t.id ASC`,
    args: [currencyMode, userId],
  });
  return res.rows.map((r) => toTrade(r as Row));
}

export async function getTradesForSymbol(
  userId: string,
  symbol: string
): Promise<StoredTrade[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT t.*, s.symbol, s.currency_override
          FROM trades t JOIN securities s ON s.id = t.security_id
          WHERE t.user_id = ? AND s.symbol = ?
          ORDER BY t.trade_datetime ASC, t.id ASC`,
    args: [userId, symbol],
  });
  return res.rows.map((r) => toTrade(r as Row));
}

export async function deleteTrade(userId: string, id: number): Promise<void> {
  const db = await getDb();
  await db.execute({ sql: "DELETE FROM trades WHERE id = ? AND user_id = ?", args: [id, userId] });
}

export async function updateTrade(
  userId: string,
  id: number,
  fields: {
    side: Side;
    quantity: number;
    price: number;
    commission: number;
    tradeDatetime: string;
    notes?: string | null;
  }
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE trades
          SET side = ?, quantity = ?, price = ?, commission = ?, trade_datetime = ?, notes = ?
          WHERE id = ? AND user_id = ?`,
    args: [
      fields.side,
      fields.quantity,
      fields.price,
      fields.commission,
      fields.tradeDatetime,
      fields.notes ?? null,
      id,
      userId,
    ],
  });
}

// --- Import batches ---

export async function createImportBatch(userId: string, filename: string | null): Promise<number> {
  const db = await getDb();
  const res = await db.execute({
    sql: "INSERT INTO import_batches (user_id, filename) VALUES (?, ?) RETURNING id",
    args: [userId, filename],
  });
  return Number(res.rows[0].id);
}

export async function finalizeImportBatch(
  userId: string,
  id: number,
  counts: { added: number; skipped: number; duplicates: number }
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE import_batches SET added = ?, skipped = ?, duplicates = ?
          WHERE id = ? AND user_id = ?`,
    args: [counts.added, counts.skipped, counts.duplicates, id, userId],
  });
}

export async function getImportBatches(userId: string): Promise<ImportBatch[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT * FROM import_batches WHERE user_id = ? ORDER BY imported_at DESC, id DESC",
    args: [userId],
  });
  return res.rows.map((r) => {
    const row = r as Row;
    return {
      id: num(row.id),
      filename: strOrNull(row.filename),
      importedAt: str(row.imported_at),
      added: num(row.added),
      skipped: num(row.skipped),
      duplicates: num(row.duplicates),
    };
  });
}

/** Delete an import batch and the trades it created. Returns trades removed. */
export async function deleteImportBatch(userId: string, id: number): Promise<number> {
  const db = await getDb();
  const del = await db.execute({
    sql: "DELETE FROM trades WHERE batch_id = ? AND user_id = ?",
    args: [id, userId],
  });
  await db.execute({
    sql: "DELETE FROM import_batches WHERE id = ? AND user_id = ?",
    args: [id, userId],
  });
  return del.rowsAffected;
}

// --- FX rates (global; currency rates are shared across users) ---

export async function upsertFxRate(
  base: string,
  quote: string,
  rate: number,
  asOf: string | null
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO fx_rates (base, quote, rate, as_of_date, updated_at)
          VALUES (?, ?, ?, ?, datetime('now'))
          ON CONFLICT(base, quote) DO UPDATE SET
            rate = excluded.rate, as_of_date = excluded.as_of_date, updated_at = datetime('now')`,
    args: [base, quote, rate, asOf],
  });
}

export interface FxRate {
  base: string;
  quote: string;
  rate: number;
  asOfDate: string | null;
  updatedAt: string;
}

export async function getFxRates(): Promise<FxRate[]> {
  const db = await getDb();
  const res = await db.execute("SELECT * FROM fx_rates");
  return res.rows.map((r) => {
    const row = r as Row;
    return {
      base: str(row.base),
      quote: str(row.quote),
      rate: num(row.rate),
      asOfDate: strOrNull(row.as_of_date),
      updatedAt: str(row.updated_at),
    };
  });
}

// --- Settings ---

export async function getSetting(userId: string, key: string): Promise<string | null> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT value FROM settings WHERE user_id = ? AND key = ?",
    args: [userId, key],
  });
  return res.rows[0] ? strOrNull((res.rows[0] as Row).value) : null;
}

export async function setSetting(userId: string, key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?)
          ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
    args: [userId, key, value],
  });
}

export async function deleteSetting(userId: string, key: string): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: "DELETE FROM settings WHERE user_id = ? AND key = ?",
    args: [userId, key],
  });
}

/** Settings key holding a user's plaintext API token for /api/export. */
export const EXPORT_TOKEN_KEY = "export_token";

/** Reverse-lookup the user who owns an export token. Returns null for an empty
 *  token or no match. Tokens are 256-bit random, so plaintext equality is safe. */
export async function getUserIdByExportToken(token: string): Promise<string | null> {
  if (!token) return null;
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT user_id FROM settings WHERE key = ? AND value = ?",
    args: [EXPORT_TOKEN_KEY, token],
  });
  return res.rows[0] ? strOrNull((res.rows[0] as Row).user_id) : null;
}

// --- Splits (corporate actions) ---

export interface Split {
  id: number;
  securityId: number;
  symbol: string;
  exDate: string;
  factor: number;
  note: string | null;
}

function toSplit(r: Row): Split {
  return {
    id: num(r.id),
    securityId: num(r.security_id),
    symbol: str(r.symbol),
    exDate: str(r.ex_date),
    factor: num(r.factor),
    note: strOrNull(r.note),
  };
}

export async function getSplits(userId: string): Promise<Split[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT sp.*, s.symbol AS symbol
          FROM splits sp JOIN securities s ON s.id = sp.security_id
          WHERE sp.user_id = ?
          ORDER BY sp.ex_date ASC`,
    args: [userId],
  });
  return res.rows.map((r) => toSplit(r as Row));
}

export async function getSplitsForSymbol(userId: string, symbol: string): Promise<Split[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT sp.*, s.symbol AS symbol
          FROM splits sp JOIN securities s ON s.id = sp.security_id
          WHERE sp.user_id = ? AND s.symbol = ?
          ORDER BY sp.ex_date ASC`,
    args: [userId, symbol],
  });
  return res.rows.map((r) => toSplit(r as Row));
}

export async function insertSplit(
  userId: string,
  input: { securityId: number; exDate: string; factor: number; note?: string | null }
): Promise<number> {
  const db = await getDb();
  const res = await db.execute({
    sql: `INSERT INTO splits (user_id, security_id, ex_date, factor, note) VALUES (?, ?, ?, ?, ?) RETURNING id`,
    args: [userId, input.securityId, input.exDate, input.factor, input.note ?? null],
  });
  return Number(res.rows[0].id);
}

export async function deleteSplit(userId: string, id: number): Promise<void> {
  const db = await getDb();
  await db.execute({ sql: "DELETE FROM splits WHERE id = ? AND user_id = ?", args: [id, userId] });
}

// --- Portfolio value snapshots (one row per user per day) ---

export interface Snapshot {
  date: string;
  marketValueEur: number | null;
  investedEur: number | null;
  unrealizedEur: number | null;
  realizedEur: number | null;
  marketValueUsd: number | null;
}

export async function upsertSnapshot(
  userId: string,
  s: {
    date: string;
    marketValueEur: number;
    investedEur: number;
    unrealizedEur: number;
    realizedEur: number;
    marketValueUsd: number;
  }
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO snapshots (user_id, date, ts, market_value_eur, invested_eur, unrealized_eur, realized_eur, market_value_usd)
          VALUES (?, ?, datetime('now'), ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, date) DO UPDATE SET
            ts = datetime('now'),
            market_value_eur = excluded.market_value_eur,
            invested_eur = excluded.invested_eur,
            unrealized_eur = excluded.unrealized_eur,
            realized_eur = excluded.realized_eur,
            market_value_usd = excluded.market_value_usd`,
    args: [
      userId,
      s.date,
      s.marketValueEur,
      s.investedEur,
      s.unrealizedEur,
      s.realizedEur,
      s.marketValueUsd,
    ],
  });
}

export async function getSnapshots(userId: string): Promise<Snapshot[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT * FROM snapshots WHERE user_id = ? ORDER BY date ASC",
    args: [userId],
  });
  return res.rows.map((r) => {
    const row = r as Row;
    return {
      date: str(row.date),
      marketValueEur: numOrNull(row.market_value_eur),
      investedEur: numOrNull(row.invested_eur),
      unrealizedEur: numOrNull(row.unrealized_eur),
      realizedEur: numOrNull(row.realized_eur),
      marketValueUsd: numOrNull(row.market_value_usd),
    };
  });
}

// --- Calendar (news / catalysts — earnings, macro events, custom notes) ---

export interface CalendarEvent {
  id: number;
  eventDate: string; // YYYY-MM-DD
  title: string;
  category: string | null; // freeform: 'earnings' | 'fed' | 'economic' | 'dividend' | 'other' | ...
  symbol: string | null; // optional link to a holding; not FK-enforced
  notes: string | null;
  source: string | null; // optional URL/citation
  createdAt: string;
}

export interface CalendarEventInput {
  eventDate: string;
  title: string;
  category?: string | null;
  symbol?: string | null;
  notes?: string | null;
  source?: string | null;
}

function toCalendarEvent(r: Row): CalendarEvent {
  return {
    id: num(r.id),
    eventDate: str(r.event_date),
    title: str(r.title),
    category: strOrNull(r.category),
    symbol: strOrNull(r.symbol),
    notes: strOrNull(r.notes),
    source: strOrNull(r.source),
    createdAt: str(r.created_at),
  };
}

/** All calendar events for a user, oldest first. Filter client-side by date for
 *  "upcoming"/"past" views — the table is small enough that this stays simple. */
export async function getCalendarEvents(userId: string): Promise<CalendarEvent[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT * FROM calendar_events WHERE user_id = ? ORDER BY event_date ASC, id ASC",
    args: [userId],
  });
  return res.rows.map((r) => toCalendarEvent(r as Row));
}

export async function addCalendarEvent(
  userId: string,
  input: CalendarEventInput
): Promise<number> {
  const db = await getDb();
  const res = await db.execute({
    sql: `INSERT INTO calendar_events (user_id, event_date, title, category, symbol, notes, source)
          VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    args: [
      userId,
      input.eventDate,
      input.title,
      input.category ?? null,
      input.symbol ?? null,
      input.notes ?? null,
      input.source ?? null,
    ],
  });
  return Number(res.rows[0].id);
}

export async function deleteCalendarEvent(userId: string, id: number): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: "DELETE FROM calendar_events WHERE id = ? AND user_id = ?",
    args: [id, userId],
  });
}
