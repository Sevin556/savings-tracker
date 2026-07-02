import type { Trade } from "./types";

// Options need bidirectional accounting: a position can be opened long (buy)
// or short (sell-to-open), and a contract carries a multiplier (usually 100).
// We FIFO-match closing trades against open lots in the same direction, so the
// same logic handles long round-trips and short round-trips.

const EPS = 1e-9;

export interface OptionLot {
  date: string;
  qty: number; // signed: > 0 long, < 0 short
  price: number; // premium per share
  commission: number; // remaining open-leg commission for this lot
}

export interface OptionPosition {
  symbol: string;
  currency: string;
  multiplier: number;
  /** Net contracts held now: > 0 long, < 0 short, 0 flat. */
  currentQty: number;
  /** Volume-weighted average open premium (per share) of the remaining lots. */
  avgOpenPrice: number | null;
  /** Realized P/L to date (native currency, ×multiplier, net of commissions). */
  realized: number;
  realizedByYear: Record<string, number>;
  openLots: OptionLot[];
  totalBought: number;
  totalSold: number;
  /** True if past-expiry contracts were auto-closed worthless (no expiration
   *  record was present in the data). */
  expired: boolean;
}

function sortTrades(trades: Trade[]): Trade[] {
  return [...trades].sort((a, b) => {
    if (a.tradeDatetime < b.tradeDatetime) return -1;
    if (a.tradeDatetime > b.tradeDatetime) return 1;
    return (a.id ?? 0) - (b.id ?? 0);
  });
}

const sign = (n: number): number => (n > 0 ? 1 : n < 0 ? -1 : 0);

/** Compute a (possibly short) option position with FIFO open/close matching. */
export function computeOptionPosition(
  input: Trade[],
  multiplier: number,
  opts: { expiry?: string | null; asOf?: Date } = {}
): OptionPosition {
  const trades = sortTrades(input);
  const symbol = input[0]?.symbol ?? "";
  const currency = input[0]?.currency ?? "";
  const mult = multiplier > 0 ? multiplier : 1;

  const lots: OptionLot[] = [];
  let position = 0;
  let realized = 0;
  const realizedByYear: Record<string, number> = {};
  let totalBought = 0;
  let totalSold = 0;

  for (const t of trades) {
    const qty = Math.abs(t.quantity);
    if (qty <= EPS) continue;
    const comm = Math.abs(t.commission ?? 0);
    const signed = t.side === "BUY" ? qty : -qty;
    if (t.side === "BUY") totalBought += qty;
    else totalSold += qty;

    // Opening / increasing the position (same direction or flat).
    if (position === 0 || sign(position) === sign(signed)) {
      lots.push({ date: t.tradeDatetime, qty: signed, price: t.price, commission: comm });
      position += signed;
      continue;
    }

    // Closing (opposite direction) — consume oldest open lots first.
    let remaining = qty;
    const closeCommPerUnit = comm / qty;
    const year = t.tradeDatetime.slice(0, 4);
    while (remaining > EPS && lots.length > 0 && sign(lots[0].qty) !== sign(signed)) {
      const lot = lots[0];
      const lotAbs = Math.abs(lot.qty);
      const take = Math.min(lotAbs, remaining);
      const openCommPerUnit = lotAbs > EPS ? lot.commission / lotAbs : 0;
      // Long lot closed by a sell: (sell - open). Short lot closed by a buy: (open - buy).
      const gross =
        (lot.qty > 0 ? t.price - lot.price : lot.price - t.price) * take * mult;
      const commCost = (openCommPerUnit + closeCommPerUnit) * take;
      const pnl = gross - commCost;
      realized += pnl;
      realizedByYear[year] = (realizedByYear[year] ?? 0) + pnl;

      lot.qty -= sign(lot.qty) * take;
      lot.commission -= openCommPerUnit * take;
      position += sign(signed) * take;
      remaining -= take;
      if (Math.abs(lot.qty) <= EPS) lots.shift();
    }

    // Any leftover flips the position into the opposite direction.
    if (remaining > EPS) {
      lots.push({
        date: t.tradeDatetime,
        qty: sign(signed) * remaining,
        price: t.price,
        commission: closeCommPerUnit * remaining,
      });
      position += sign(signed) * remaining;
    }
  }

  // Auto-expiry: if the contract is past its expiry but still shows open (the
  // export had no expiration record), close the remaining lots worthless — a
  // long loses its premium, a short keeps it.
  let expired = false;
  if (opts.expiry && Math.abs(position) > EPS) {
    const expMs = Date.parse(`${opts.expiry}T23:59:59Z`);
    const asOfMs = (opts.asOf ?? new Date()).getTime();
    if (!Number.isNaN(expMs) && expMs < asOfMs) {
      expired = true;
      const year = opts.expiry.slice(0, 4);
      for (const lot of lots) {
        const lotAbs = Math.abs(lot.qty);
        const gross = (lot.qty > 0 ? -lot.price : lot.price) * lotAbs * mult;
        const pnl = gross - lot.commission;
        realized += pnl;
        realizedByYear[year] = (realizedByYear[year] ?? 0) + pnl;
      }
      position = 0;
      lots.length = 0;
    }
  }

  let openQty = 0;
  let openPremium = 0;
  for (const lot of lots) {
    openQty += Math.abs(lot.qty);
    openPremium += Math.abs(lot.qty) * lot.price;
  }

  return {
    symbol,
    currency,
    multiplier: mult,
    currentQty: Math.abs(position) <= EPS ? 0 : position,
    avgOpenPrice: openQty > EPS ? openPremium / openQty : null,
    realized,
    realizedByYear,
    openLots: lots.filter((l) => Math.abs(l.qty) > EPS),
    totalBought,
    totalSold,
    expired,
  };
}
