import type { Trade } from "./types";

export interface CurrencyCapital {
  currency: string;
  bought: number; // total cash paid out, incl. commissions
  sold: number; // total cash taken in, net of commissions
  net: number; // bought - sold = your own money still deployed
}

/**
 * How much of your OWN money is in the market, per currency.
 *
 * "Invested" elsewhere in the app is the book cost of what you currently hold —
 * which includes money recycled out of earlier sales. This answers a different
 * question: every buy consumes cash and every sell returns it, so proceeds you
 * reinvest are not counted as your money a second time.
 *
 * Algebraically this equals `invested - realized`, but it's computed straight
 * from cash flows: that keeps it correct per currency and independent of the
 * cost-basis engine's averaging and pool-reset rules.
 *
 * Options are counted at premium x multiplier, since that's the cash that
 * actually moved.
 */
export function computeCapitalFlow(
  trades: Trade[],
  multiplierFor: (symbol: string) => number
): CurrencyCapital[] {
  const byCcy = new Map<string, CurrencyCapital>();

  for (const t of trades) {
    const currency = t.currency || "USD";
    let e = byCcy.get(currency);
    if (!e) {
      e = { currency, bought: 0, sold: 0, net: 0 };
      byCcy.set(currency, e);
    }
    const mult = multiplierFor(t.symbol ?? "") || 1;
    const gross = Math.abs(t.quantity) * t.price * mult;
    const commission = Math.abs(t.commission ?? 0);
    if (t.side === "BUY") e.bought += gross + commission;
    else e.sold += gross - commission;
  }

  for (const e of byCcy.values()) e.net = e.bought - e.sold;
  return [...byCcy.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}
