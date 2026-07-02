import type { FxRate } from "./repo";

/** Map of "units of currency per 1 EUR" (base is always EUR). EUR maps to 1. */
export type FxMap = Map<string, number>;

export function buildFxMap(rates: FxRate[]): FxMap {
  const m: FxMap = new Map();
  m.set("EUR", 1);
  for (const r of rates) {
    if (r.base === "EUR") m.set(r.quote, r.rate);
  }
  return m;
}

/** Convert a native-currency amount to EUR. Returns null if the rate is unknown. */
export function toEur(
  amount: number | null | undefined,
  currency: string,
  fx: FxMap
): number | null {
  if (amount == null) return null;
  if (currency === "EUR") return amount;
  const rate = fx.get(currency);
  if (!rate) return null;
  return amount / rate;
}

/** Convert between any two currencies via EUR. Returns null if a rate is unknown. */
export function convert(
  amount: number | null | undefined,
  from: string,
  to: string,
  fx: FxMap
): number | null {
  if (amount == null) return null;
  if (from === to) return amount;
  const eur = toEur(amount, from, fx);
  if (eur == null) return null;
  if (to === "EUR") return eur;
  const rate = fx.get(to); // 1 EUR = rate units of `to`
  if (!rate) return null;
  return eur * rate;
}

const LOCALE = "en-IE"; // euro-style grouping; currency symbol comes from the code

export function formatMoney(amount: number | null | undefined, currency: string): string {
  if (amount == null || Number.isNaN(amount)) return "—";
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export function formatNumber(n: number | null | undefined, digits = 2): string {
  if (n == null || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function formatQty(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  // Show up to 4 decimals for fractional shares, trim trailing zeros.
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 }).format(n);
}

export function formatPct(p: number | null | undefined): string {
  if (p == null || Number.isNaN(p)) return "—";
  const sign = p > 0 ? "+" : "";
  return `${sign}${(p * 100).toFixed(2)}%`;
}

export function formatSignedMoney(
  amount: number | null | undefined,
  currency: string
): string {
  if (amount == null || Number.isNaN(amount)) return "—";
  const sign = amount > 0 ? "+" : "";
  return sign + formatMoney(amount, currency);
}
