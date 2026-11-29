import { addYears, differenceInCalendarDays, format, parseISO } from "date-fns";
import { adjustTradesForSplits } from "./costBasis";
import { computeOptionPosition } from "./options";
import { buildFxMap, convert } from "./money";
import { getAllTrades, getFxRates, getSecurities, getSplits } from "./repo";
import type { Trade } from "./types";

// Slovak personal-income simplification: gains on securities held > 1 year are
// tax-exempt (time test). Short-term gains are taxed at the PIT rate, with a
// per-year allowance on securities income. These are defaults — see the
// disclaimer in the UI; this is an estimate, not tax advice.
export const TAX_RATE = 0.19;
export const ANNUAL_ALLOWANCE_EUR = 500;

const EPS = 1e-9;

export interface TaxSale {
  symbol: string;
  currency: string;
  buyDate: string;
  sellDate: string;
  quantity: number;
  gain: number; // native currency
  gainEur: number | null;
  heldDays: number;
  exempt: boolean; // held > 1 year
}

interface DatedLot {
  date: string;
  qty: number;
  costPerShare: number;
}

function sortTrades(trades: Trade[]): Trade[] {
  return [...trades].sort((a, b) => {
    if (a.tradeDatetime < b.tradeDatetime) return -1;
    if (a.tradeDatetime > b.tradeDatetime) return 1;
    if (a.side !== b.side) return a.side === "BUY" ? -1 : 1;
    return (a.id ?? 0) - (b.id ?? 0);
  });
}

/** "More than 1 year" between acquisition and sale (strictly after buy + 1yr). */
function isExempt(buyIso: string, sellIso: string): boolean {
  try {
    return parseISO(sellIso) > addYears(parseISO(buyIso), 1);
  } catch {
    return false;
  }
}

function diffDays(buyIso: string, sellIso: string): number {
  try {
    return differenceInCalendarDays(parseISO(sellIso), parseISO(buyIso));
  } catch {
    return 0;
  }
}

/** FIFO match sells against dated buy lots, classifying each by holding period. */
export function computeSymbolTax(
  symbol: string,
  currency: string,
  trades: Trade[]
): { sales: TaxSale[]; openLots: DatedLot[] } {
  const sorted = sortTrades(trades);
  const lots: DatedLot[] = [];
  const sales: TaxSale[] = [];

  for (const t of sorted) {
    const qty = Math.abs(t.quantity);
    const comm = Math.abs(t.commission ?? 0);
    if (t.side === "BUY") {
      lots.push({ date: t.tradeDatetime, qty, costPerShare: (qty * t.price + comm) / qty });
      continue;
    }
    // SELL — consume oldest lots first.
    let remaining = qty;
    const sellCommPerShare = qty > 0 ? comm / qty : 0;
    while (remaining > EPS && lots.length > 0) {
      const lot = lots[0];
      const take = Math.min(lot.qty, remaining);
      const proceeds = take * t.price - take * sellCommPerShare;
      const cost = take * lot.costPerShare;
      sales.push({
        symbol,
        currency,
        buyDate: lot.date,
        sellDate: t.tradeDatetime,
        quantity: take,
        gain: proceeds - cost,
        gainEur: null,
        heldDays: diffDays(lot.date, t.tradeDatetime),
        exempt: isExempt(lot.date, t.tradeDatetime),
      });
      lot.qty -= take;
      remaining -= take;
      if (lot.qty <= EPS) lots.shift();
    }
  }
  return { sales, openLots: lots.filter((l) => l.qty > EPS) };
}

export interface OpenLotTax {
  symbol: string;
  currency: string;
  buyDate: string;
  quantity: number;
  taxFreeDate: string;
  isFree: boolean;
  heldDays: number;
  daysLeft: number; // 0 once the lot is free
  unrealized: number | null;
  unrealizedEur: number | null;
  estTaxIfSoldEur: number | null; // 0 for free lots — nothing to pay
  taxSavedEur: number | null; // what the exemption spares you, free lots only
}

export interface YearTax {
  year: string;
  taxableGainEur: number | null;
  exemptGainEur: number | null;
  estTaxEur: number | null;
  saleCount: number;
}

export interface TaxReport {
  years: YearTax[];
  taxableSales: TaxSale[];
  exemptSalesCount: number;
  openLots: OpenLotTax[];
  rate: number;
  allowanceEur: number;
  fxComplete: boolean;
  hasData: boolean;
}

/** An incomplete EUR subtotal stays unknown even when later values are known. */
export function addKnownAmounts(total: number | null, amount: number | null): number | null {
  return total === null || amount === null ? null : total + amount;
}

export async function getTaxReport(userId: string): Promise<TaxReport> {
  const [trades, securities, fxRates, splits] = await Promise.all([
    getAllTrades(userId),
    getSecurities(userId),
    getFxRates(),
    getSplits(userId),
  ]);
  const fx = buildFxMap(fxRates);
  const secBySymbol = new Map(securities.map((s) => [s.symbol, s]));

  const tradesBySymbol = new Map<string, Trade[]>();
  for (const t of trades) {
    const arr = tradesBySymbol.get(t.symbol) ?? [];
    arr.push(t);
    tradesBySymbol.set(t.symbol, arr);
  }
  const splitsBySymbol = new Map<string, { exDate: string; factor: number }[]>();
  for (const sp of splits) {
    const arr = splitsBySymbol.get(sp.symbol) ?? [];
    arr.push({ exDate: sp.exDate, factor: sp.factor });
    splitsBySymbol.set(sp.symbol, arr);
  }

  const allSales: TaxSale[] = [];
  const openLots: OpenLotTax[] = [];
  const yearMap = new Map<string, YearTax>();
  function recordGain(year: string, amount: number | null, exempt: boolean) {
    const row = yearMap.get(year) ?? {
      year, taxableGainEur: 0, exemptGainEur: 0, estTaxEur: null, saleCount: 0,
    };
    if (exempt) {
      row.exemptGainEur = addKnownAmounts(row.exemptGainEur, amount);
    } else {
      row.taxableGainEur = addKnownAmounts(row.taxableGainEur, amount);
      row.saleCount++;
    }
    if (amount === null) fxComplete = false;
    yearMap.set(year, row);
  }
  let fxComplete = true;
  const now = new Date();

  for (const [symbol, symTrades] of tradesBySymbol) {
    const sec = secBySymbol.get(symbol);
    const currency = symTrades[0].currency || sec?.currency || "USD";

    // Options are always taxable (no 1-year exemption) and have no holding timeline.
    if (sec?.isOption) {
      const op = computeOptionPosition(symTrades, sec.multiplier || 100, {
        expiry: sec.expiry,
      });
      for (const [year, val] of Object.entries(op.realizedByYear)) {
        const eur = convert(val, currency, "EUR", fx);
        recordGain(year, eur, false);
      }
      continue;
    }

    const adjusted = adjustTradesForSplits(symTrades, splitsBySymbol.get(symbol) ?? []);
    const { sales, openLots: lots } = computeSymbolTax(symbol, currency, adjusted);

    for (const s of sales) {
      s.gainEur = convert(s.gain, currency, "EUR", fx);
      recordGain(s.sellDate.slice(0, 4), s.gainEur, s.exempt);
      allSales.push(s);
    }

    const lastPrice = sec?.lastPrice ?? null;
    for (const lot of lots) {
      const taxFree = addYears(parseISO(lot.date), 1);
      const isFree = now > taxFree;
      const unrealized = lastPrice != null ? lot.qty * (lastPrice - lot.costPerShare) : null;
      const unrealizedEur = convert(unrealized, currency, "EUR", fx);
      // A gain only ever costs tax while the lot is short-term; past the time
      // test the same gain is what the exemption saves you.
      const taxOnGain = unrealizedEur === null ? null : Math.max(0, unrealizedEur) * TAX_RATE;
      openLots.push({
        symbol,
        currency,
        buyDate: lot.date,
        quantity: lot.qty,
        taxFreeDate: format(taxFree, "yyyy-MM-dd"),
        isFree,
        heldDays: Math.max(0, diffDays(lot.date, now.toISOString())),
        daysLeft: Math.max(0, differenceInCalendarDays(taxFree, now)),
        unrealized,
        unrealizedEur,
        estTaxIfSoldEur: isFree ? 0 : taxOnGain,
        taxSavedEur: isFree ? taxOnGain : 0,
      });
    }
  }

  // Aggregate realized sales by tax year (netting taxable gains/losses).
  const years = [...yearMap.values()].sort((a, b) => b.year.localeCompare(a.year));
  for (const row of years) {
    if (row.taxableGainEur !== null) {
      row.estTaxEur = Math.max(0, row.taxableGainEur - ANNUAL_ALLOWANCE_EUR) * TAX_RATE;
    }
  }

  const taxableSales = allSales
    .filter((s) => !s.exempt)
    .sort((a, b) => b.sellDate.localeCompare(a.sellDate));

  // Still-taxable lots first, soonest to free up at the top; then the free ones,
  // biggest tax-free gain first.
  openLots.sort((a, b) => {
    if (a.isFree !== b.isFree) return Number(a.isFree) - Number(b.isFree);
    if (!a.isFree) return a.daysLeft - b.daysLeft;
    const av = a.unrealizedEur;
    const bv = b.unrealizedEur;
    if (av == null || bv == null) return Number(av == null) - Number(bv == null);
    return bv - av;
  });

  return {
    years,
    taxableSales,
    exemptSalesCount: allSales.length - taxableSales.length,
    openLots,
    rate: TAX_RATE,
    allowanceEur: ANNUAL_ALLOWANCE_EUR,
    fxComplete,
    hasData: years.length > 0 || openLots.length > 0,
  };
}
