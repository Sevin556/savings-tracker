import YahooFinance from "yahoo-finance2";
import {
  getAllUserIds,
  getSecurities,
  updateSecurityPriceSymbol,
  updateSecurityQuote,
  upsertFxRate,
  upsertSnapshot,
  type Security,
} from "./repo";
import { getPortfolioSummary } from "./portfolio";

const UA =
  "Mozilla/5.0 (compatible; SavingsTracker/1.0; +https://localhost)"; // some endpoints reject empty UA

// Only for option chains (see fetchOptionChain below). Yahoo's unofficial
// v7/finance/options endpoint now requires a session "crumb"; a hand-rolled
// fetch replicating that dance was flaky in practice (worked, then failed with
// "Invalid Cookie", then returned nothing — all within minutes). This library
// handles the full cookie/crumb/consent flow properly and was reliable across
// repeated tests. One instance, reused for every call.
const yahooFinance = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

/** Default lookup symbol (Yahoo-style). US listings resolve with the bare
 *  symbol; other exchanges need a suffix (e.g. VWCE.DE, BHP.AX) set in Settings. */
export function defaultPriceSymbol(sec: Pick<Security, "symbol" | "currency">): string {
  return sec.symbol.toUpperCase().replace(/\s+/g, "");
}

interface Quote {
  price: number;
  source: "stooq" | "yahoo";
  currency: string | null;
  prevClose: number | null;
  name: string | null;
}

function currencyOk(got: string | null, expected: string | undefined): boolean {
  // Accept when either currency is unknown; reject a clear mismatch so we never
  // apply (say) a USD London price to a EUR holding.
  return !expected || !got || got.toUpperCase() === expected.toUpperCase();
}

async function fetchStooq(symbol: string): Promise<number | null> {
  const url = `https://stooq.com/q/l/?s=${encodeURIComponent(
    symbol.toLowerCase()
  )}&f=sd2t2ohlcv&h&e=csv`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
    if (!res.ok) return null;
    const lines = (await res.text()).trim().split(/\r?\n/);
    if (lines.length < 2) return null;
    const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const closeIdx = header.indexOf("close");
    const cols = lines[1].split(",");
    const raw = (closeIdx >= 0 ? cols[closeIdx] : cols[6])?.trim();
    if (!raw || raw.toUpperCase() === "N/D") return null;
    const price = Number(raw);
    return Number.isFinite(price) && price > 0 ? price : null;
  } catch {
    return null;
  }
}

interface YahooQuote {
  price: number;
  currency: string | null;
  prevClose: number | null;
  name: string | null;
}

async function fetchYahoo(symbol: string): Promise<YahooQuote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=1d&range=1d`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      chart?: {
        result?: {
          meta?: {
            regularMarketPrice?: number;
            currency?: string;
            previousClose?: number;
            chartPreviousClose?: number;
            regularMarketPreviousClose?: number;
            longName?: string;
            shortName?: string;
          };
        }[];
      };
    };
    const meta = data.chart?.result?.[0]?.meta;
    const price = meta?.regularMarketPrice;
    if (typeof price !== "number" || price <= 0) return null;
    const prevClose =
      meta?.previousClose ??
      meta?.regularMarketPreviousClose ??
      meta?.chartPreviousClose ??
      null;
    return {
      price,
      currency: meta?.currency ?? null,
      prevClose: typeof prevClose === "number" ? prevClose : null,
      name: meta?.longName ?? meta?.shortName ?? null,
    };
  } catch {
    return null;
  }
}

/** Try Yahoo first (best coverage, incl. European listings), then Stooq. Both
 *  the override symbol and the bare symbol are tried; a quote whose currency
 *  clearly differs from the holding's currency is rejected. */
async function fetchQuote(
  priceSymbol: string,
  fallbackSymbol: string,
  expectedCurrency?: string,
  requireCurrency = false
): Promise<Quote | null> {
  const symbols = [...new Set([priceSymbol, fallbackSymbol].filter(Boolean))];
  for (const s of symbols) {
    const y = await fetchYahoo(s);
    if (y && (!requireCurrency || y.currency) && currencyOk(y.currency, expectedCurrency)) {
      return {
        price: y.price,
        source: "yahoo",
        currency: y.currency,
        prevClose: y.prevClose,
        name: y.name,
      };
    }
  }
  if (requireCurrency) return null;
  for (const s of symbols) {
    const st = await fetchStooq(s);
    if (st != null) {
      return { price: st, source: "stooq", currency: null, prevClose: null, name: null };
    }
  }
  return null;
}

/** Fetch EUR-based FX rates for the given currencies from Frankfurter (ECB). */
async function fetchFxToEur(currencies: string[]): Promise<Map<string, number>> {
  const wanted = [...new Set(currencies)].filter((c) => c && c !== "EUR");
  const out = new Map<string, number>();
  if (wanted.length === 0) return out;
  const url = `https://api.frankfurter.app/latest?base=EUR&symbols=${wanted.join(",")}`;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return out;
    const data = (await res.json()) as { rates?: Record<string, number> };
    for (const [cur, rate] of Object.entries(data.rates ?? {})) {
      if (typeof rate === "number" && rate > 0) out.set(cur, rate);
    }
  } catch {
    // leave empty; EUR totals will be flagged incomplete
  }
  return out;
}

/** Run an async mapper over items with bounded concurrency. */
async function inBatches<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    out.push(...(await Promise.all(chunk.map(fn))));
  }
  return out;
}

interface ChainPrices {
  calls: Map<number, number>;
  puts: Map<number, number>;
}

function pickContractPrice(c: { lastPrice?: number; bid?: number; ask?: number }): number | null {
  if (typeof c.lastPrice === "number" && c.lastPrice > 0) return c.lastPrice;
  if (typeof c.bid === "number" && typeof c.ask === "number" && c.bid > 0 && c.ask > 0)
    return (c.bid + c.ask) / 2;
  if (typeof c.lastPrice === "number") return c.lastPrice; // may be 0 (deep OTM/illiquid)
  return null;
}

/** Fetch a Yahoo option chain for one underlying + expiry, mapping strike → premium. */
async function fetchOptionChain(underlying: string, expiryIso: string): Promise<ChainPrices | null> {
  try {
    const result = await yahooFinance.options(underlying, {
      date: new Date(`${expiryIso}T00:00:00Z`),
    });
    const opt = result.options?.[0];
    if (!opt) return null;
    const calls = new Map<number, number>();
    const puts = new Map<number, number>();
    for (const c of opt.calls ?? []) {
      const p = pickContractPrice(c);
      if (typeof c.strike === "number" && p != null) calls.set(c.strike, p);
    }
    for (const c of opt.puts ?? []) {
      const p = pickContractPrice(c);
      if (typeof c.strike === "number" && p != null) puts.set(c.strike, p);
    }
    return { calls, puts };
  } catch {
    return null;
  }
}

function lookupStrike(map: Map<number, number>, strike: number): number | null {
  if (map.has(strike)) return map.get(strike) ?? null;
  for (const [k, v] of map) if (Math.abs(k - strike) < 0.001) return v;
  return null;
}

export interface RefreshResult {
  updated: { symbol: string; price: number; source: string }[];
  failed: string[];
  fxUpdated: { currency: string; rate: number }[];
  asOf: string;
}

/** Refresh prices for all securities and EUR FX rates, then snapshot the total. */
export async function refreshPrices(userId: string): Promise<RefreshResult> {
  const securities = await getSecurities(userId);
  const asOf = new Date().toISOString();
  const updated: RefreshResult["updated"] = [];
  const failed: string[] = [];

  // Only price what you still hold. Closed positions (net qty 0) and expired
  // options have no live market and contribute no market value, so fetching them
  // is wasted work — and they'd otherwise pile up in `failed` as permanent noise.
  // Quantities come from the engine (not a raw trade sum) so splits and
  // auto-expiry are accounted for; it needs no prices to determine them.
  const before = await getPortfolioSummary(userId);
  const held = new Set(
    before.groups
      .flatMap((g) => g.positions)
      .filter((p) => Math.abs(p.currentQty) > 1e-9 && !p.expired)
      .map((p) => p.symbol)
  );
  const active = securities.filter((s) => held.has(s.symbol));

  const stocks = active.filter((s) => !s.isOption);
  const optionSecs = active.filter((s) => s.isOption);

  // Network fetches are the slow part — do prices in parallel batches and FX
  // concurrently.
  const fxPromise = fetchFxToEur(securities.map((s) => s.currency));

  const quotes = await inBatches(stocks, 6, async (sec) => {
    const priceSymbol = sec.priceSymbol || defaultPriceSymbol(sec);
    const quote = await fetchQuote(priceSymbol, sec.symbol, sec.currency, !!sec.currencyOverride);
    return { sec, priceSymbol, quote };
  });

  for (const { sec, priceSymbol, quote } of quotes) {
    if (quote) {
      await updateSecurityQuote(userId, sec.id, {
        price: quote.price,
        prevClose: quote.prevClose,
        name: quote.name,
        atIso: asOf,
      }, sec.currency);
      if (!sec.priceSymbol) await updateSecurityPriceSymbol(userId, sec.id, priceSymbol);
      updated.push({ symbol: sec.symbol, price: quote.price, source: quote.source });
    } else {
      failed.push(sec.symbol);
    }
  }

  // Options: one chain fetch per (underlying, expiry), then match each contract.
  const optGroups = new Map<string, typeof optionSecs>();
  for (const o of optionSecs) {
    if (!o.underlying || !o.expiry) {
      failed.push(o.symbol);
      continue;
    }
    const key = `${o.underlying}__${o.expiry}`;
    const arr = optGroups.get(key) ?? [];
    arr.push(o);
    optGroups.set(key, arr);
  }
  await inBatches([...optGroups.entries()], 4, async ([key, group]) => {
    const sep = key.indexOf("__");
    const chain = await fetchOptionChain(key.slice(0, sep), key.slice(sep + 2));
    for (const o of group) {
      const price =
        chain && o.strike != null
          ? lookupStrike(o.optRight === "P" ? chain.puts : chain.calls, o.strike)
          : null;
      if (price != null && price >= 0) {
        await updateSecurityQuote(userId, o.id, { price, prevClose: null, name: null, atIso: asOf });
        updated.push({ symbol: o.symbol, price, source: "yahoo-opt" });
      } else {
        failed.push(o.symbol);
      }
    }
    return null;
  });

  const fxMap = await fxPromise;
  const fxUpdated: RefreshResult["fxUpdated"] = [];
  for (const [currency, rate] of fxMap) {
    await upsertFxRate("EUR", currency, rate, asOf.slice(0, 10));
    fxUpdated.push({ currency, rate });
  }

  // Snapshot today's whole-account totals (best-effort).
  try {
    const summary = await getPortfolioSummary(userId);
    await upsertSnapshot(userId, {
      date: asOf.slice(0, 10),
      marketValueEur: summary.totalsEur.marketValue,
      investedEur: summary.totalsEur.invested,
      unrealizedEur: summary.totalsEur.unrealized,
      realizedEur: summary.totalsEur.realized,
      marketValueUsd: summary.totalsUsd.marketValue,
    });
  } catch {
    // snapshot is best-effort; don't fail the refresh
  }

  return { updated, failed, fxUpdated, asOf };
}

/** Refresh every user's holdings — used by the scheduled cron (no session). */
export async function refreshAllUsers(): Promise<{ users: number; updated: number }> {
  const ids = await getAllUserIds();
  let updated = 0;
  for (const id of ids) {
    try {
      const r = await refreshPrices(id);
      updated += r.updated.length;
    } catch {
      // continue with other users
    }
  }
  return { users: ids.length, updated };
}
