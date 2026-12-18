import Papa from "papaparse";
import type { Side } from "./types";

export interface ParsedTrade {
  symbol: string;
  side: Side;
  quantity: number; // abs
  price: number;
  currency: string;
  commission: number; // abs
  tradeDatetime: string; // ISO-ish: YYYY-MM-DDTHH:MM:SS
  execId: string; // stable dedupe key (synthesized if IBKR didn't provide one)
  /** True when execId was synthesized because the CSV had no execution-id column.
   *  A synthesized id never matches the real IBKR id for the same fill, so the
   *  importer falls back to natural-key matching for these (see import.ts). */
  execIdSynthetic: boolean;
  assetClass: string | null;
  name: string | null;
  exchange: string | null;
  // Options
  isOption: boolean;
  multiplier: number;
  underlying: string | null;
  strike: number | null;
  expiry: string | null; // YYYY-MM-DD
  right: string | null; // 'C' | 'P'
}

export interface ParseResult {
  trades: ParsedTrade[];
  skipped: number;
  format: "flex" | "activity" | "unknown";
  warnings: string[];
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function parseNum(v: string | undefined | null): number {
  if (v == null) return NaN;
  const cleaned = String(v).replace(/["',\s]/g, "");
  if (cleaned === "" || cleaned.toUpperCase() === "N/D") return NaN;
  return Number(cleaned);
}

/** Normalize IBKR datetime variants into "YYYY-MM-DDTHH:MM:SS". */
function parseDateTime(dateRaw: string, timeRaw?: string): string | null {
  let d = (dateRaw ?? "").trim().replace(/^["']|["']$/g, "");
  let t = (timeRaw ?? "").trim();

  // A combined "date, time" or "date;time" field.
  if (!t && /[;,]/.test(d)) {
    const parts = d.split(/[;,]/).map((p) => p.trim());
    d = parts[0];
    t = parts[1] ?? "";
  }

  // Date: YYYYMMDD or YYYY-MM-DD or YYYY/MM/DD.
  let iso: string | null = null;
  const compact = d.match(/^(\d{4})(\d{2})(\d{2})$/);
  const dashed = d.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (compact) iso = `${compact[1]}-${compact[2]}-${compact[3]}`;
  else if (dashed)
    iso = `${dashed[1]}-${dashed[2].padStart(2, "0")}-${dashed[3].padStart(2, "0")}`;
  else return null;

  // Time: HHMMSS or HH:MM:SS (optional).
  let time = "00:00:00";
  if (t) {
    const tc = t.match(/^(\d{2})(\d{2})(\d{2})$/);
    const td = t.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (tc) time = `${tc[1]}:${tc[2]}:${tc[3]}`;
    else if (td) time = `${td[1].padStart(2, "0")}:${td[2]}:${td[3] ?? "00"}`;
  }
  return `${iso}T${time}`;
}

function isTrackedAsset(assetClass: string | null): boolean {
  if (!assetClass) return true; // unknown → keep, don't silently drop
  const x = assetClass.trim().toLowerCase();
  if (["cash", "forex", "fx", "cfd", "fxcfd", "bond"].includes(x)) return false;
  // Flex uses codes (STK/OPT), Activity uses words (Stocks/Options); accept both.
  return /opt|option|stk|stock|etf|equity|fund|adr|share/.test(x);
}

function synthExecId(p: Omit<ParsedTrade, "execId" | "execIdSynthetic">): string {
  return `${p.symbol}|${p.tradeDatetime}|${p.side}|${p.quantity}|${p.price}|${p.currency}`;
}

/** Field accessor over a header-index map with candidate name fallbacks. */
function makeGetter(headerIdx: Map<string, number>) {
  return (row: string[], candidates: string[]): string | undefined => {
    for (const c of candidates) {
      const idx = headerIdx.get(norm(c));
      if (idx != null && idx < row.length) return row[idx];
    }
    return undefined;
  };
}

function buildTrade(
  get: (row: string[], c: string[]) => string | undefined,
  row: string[]
): ParsedTrade | null {
  const symbol = (get(row, ["symbol"]) ?? "").trim().toUpperCase();
  if (!symbol) return null;

  const qtyRaw = parseNum(get(row, ["quantity", "qty"]));
  if (!Number.isFinite(qtyRaw) || qtyRaw === 0) return null;

  const buySell = (get(row, ["buysell"]) ?? "").trim().toUpperCase();
  const side: Side = buySell.startsWith("S") || (!buySell && qtyRaw < 0) ? "SELL" : "BUY";

  const price = parseNum(get(row, ["tprice", "tradeprice", "price"]));
  if (!Number.isFinite(price)) return null;

  const currency = (get(row, ["currencyprimary", "currency"]) ?? "USD").trim().toUpperCase();
  const commission = Math.abs(parseNum(get(row, ["ibcommission", "commission", "commfee", "comm"])) || 0);

  const dt = get(row, ["datetime", "tradedatetime"]);
  const dateOnly = get(row, ["tradedate", "date"]);
  const timeOnly = get(row, ["tradetime", "time"]);
  const tradeDatetime = dt ? parseDateTime(dt) : parseDateTime(dateOnly ?? "", timeOnly);
  if (!tradeDatetime) return null;

  const assetClass = (get(row, ["assetclass", "assetcategory"]) ?? "").trim() || null;
  const name = (get(row, ["description"]) ?? "").trim() || null;
  const exchange = (get(row, ["listingexchange", "exchange"]) ?? "").trim() || null;
  const providedId = (get(row, ["ibexecid", "execid", "tradeid", "transactionid"]) ?? "").trim();

  const cls = (assetClass ?? "").toLowerCase();
  const isOption = /opt|option/.test(cls);
  const multRaw = parseNum(get(row, ["multiplier"]));
  const multiplier = Number.isFinite(multRaw) && multRaw > 0 ? multRaw : isOption ? 100 : 1;
  const underlying =
    (get(row, ["underlyingsymbol", "underlying"]) ?? "").trim().toUpperCase() || null;
  const strikeRaw = parseNum(get(row, ["strike"]));
  const strike = Number.isFinite(strikeRaw) ? strikeRaw : null;
  const expiryRaw = get(row, ["expiry", "expirationdate", "expiration"]);
  const expiry = expiryRaw ? parseDateTime(expiryRaw)?.slice(0, 10) ?? null : null;
  const rightRaw = (get(row, ["putcall", "right"]) ?? "").trim().toUpperCase();
  const right = rightRaw.startsWith("C") ? "C" : rightRaw.startsWith("P") ? "P" : null;

  const base = {
    symbol,
    side,
    quantity: Math.abs(qtyRaw),
    price,
    currency,
    commission,
    tradeDatetime,
    assetClass,
    name,
    exchange,
    isOption,
    multiplier,
    underlying,
    strike,
    expiry,
    right,
  };
  return {
    ...base,
    execId: providedId || synthExecId(base),
    execIdSynthetic: !providedId,
  };
}

function parseFlex(rows: string[][]): ParseResult {
  const warnings: string[] = [];
  const headerRow = rows[0] ?? [];
  const headerIdx = new Map<string, number>();
  headerRow.forEach((h, i) => headerIdx.set(norm(h), i));
  const get = makeGetter(headerIdx);

  const trades: ParsedTrade[] = [];
  let skipped = 0;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0 || (row.length === 1 && row[0] === "")) continue;
    const t = buildTrade(get, row);
    if (!t) {
      skipped++;
      continue;
    }
    if (!isTrackedAsset(t.assetClass)) {
      skipped++;
      continue;
    }
    trades.push(t);
  }
  return { trades, skipped, format: "flex", warnings };
}

function parseActivity(rows: string[][]): ParseResult {
  const warnings: string[] = [];
  const splitNotices = new Set<string>();
  let actionHeader: ReturnType<typeof makeGetter> | undefined;
  const trades: ParsedTrade[] = [];
  let skipped = 0;
  let headerIdx: Map<string, number> | null = null;
  let get: ReturnType<typeof makeGetter> | null = null;

  for (const row of rows) {
    if (row[0] === "Corporate Actions") {
      if (row[1] === "Header") {
        actionHeader = makeGetter(new Map(row.map((name, i) => [norm(name), i])));
      } else if (row[1] === "Data" && actionHeader) {
        const description = actionHeader(row, ["Description"]) ?? "";
        if (/\bsplit\b/i.test(description)) {
          const date = actionHeader(row, ["Report Date"]) || "date unknown";
          const match = description.match(/^\s*([^ (]+).*?\bsplit\s+(\d+(?:\.\d+)?)\s+for\s+(\d+(?:\.\d+)?)/i);
          if (match) {
            const [, ticker, after, before] = match;
            const symbol = ticker.replace(/\.OLD$/i, "");
            const kind = Number(after) < Number(before) ? "reverse split" : "stock split";
            splitNotices.add(`${symbol}: ${after}-for-${before} ${kind} (reported ${date}).`);
          } else {
            splitNotices.add(`Review split reported ${date}: ${description}`);
          }
        }
      }
      continue;
    }
    if (row[0] !== "Trades") continue;
    const kind = row[1];
    const body = row.slice(2);
    if (kind === "Header") {
      headerIdx = new Map();
      body.forEach((h, i) => headerIdx!.set(norm(h), i));
      get = makeGetter(headerIdx);
      continue;
    }
    if (kind !== "Data" || !get) continue;

    // DataDiscriminator is the first body column; keep order-level rows.
    const disc = (body[0] ?? "").trim().toLowerCase();
    if (disc && disc !== "order" && disc !== "trade") continue;

    const t = buildTrade(get, body);
    if (!t) {
      skipped++;
      continue;
    }
    if (!isTrackedAsset(t.assetClass)) {
      skipped++;
      continue;
    }
    trades.push(t);
  }

  // Prefer Order-level rows; if both Order and Trade exist they'd double-count,
  // so de-dupe by execId keeping first occurrence.
  const seen = new Set<string>();
  const deduped = trades.filter((t) => {
    if (seen.has(t.execId)) return false;
    seen.add(t.execId);
    return true;
  });
  warnings.push(...splitNotices);
  return { trades: deduped, skipped, format: "activity", warnings };
}

/** Parse an IBKR trades CSV (Flex Query or Activity Statement). */
export function parseIbkrCsv(text: string): ParseResult {
  const parsed = Papa.parse<string[]>(text.trim(), {
    skipEmptyLines: true,
  });
  const rows = parsed.data.filter((r) => Array.isArray(r));

  if (rows.length === 0) {
    return { trades: [], skipped: 0, format: "unknown", warnings: ["Empty file"] };
  }

  // Activity statements are multi-section: a "Trades" section with Header/Data.
  const looksActivity = rows.some(
    (r) => ["Trades", "Corporate Actions"].includes(r[0]) && (r[1] === "Header" || r[1] === "Data")
  );
  return looksActivity ? parseActivity(rows) : parseFlex(rows);
}
