// Shared domain types for the portfolio tracker.

export type Side = "BUY" | "SELL";

/** A single executed trade. Quantity and commission are always >= 0; `side`
 *  carries the direction (IBKR's signed quantity is normalized into this). */
export interface Trade {
  id?: number;
  securityId?: number;
  symbol?: string;
  side: Side;
  quantity: number; // absolute number of shares, > 0
  price: number; // price per share, in the trade's native currency
  currency: string;
  commission: number; // absolute, native currency, >= 0
  tradeDatetime: string; // ISO 8601, e.g. "2024-03-01T14:30:00Z"
  ibkrExecId?: string | null;
  source?: string; // "ibkr" | "manual"
  notes?: string | null;
}

/** A realized (sell) event, valued under both average-cost and FIFO methods. */
export interface RealizedEvent {
  date: string; // ISO
  quantity: number;
  proceeds: number; // sellQty*price - commission
  costBasisAvg: number; // cost removed under average-cost method
  costBasisFifo: number; // cost removed under FIFO method
  realizedAvg: number; // proceeds - costBasisAvg
  realizedFifo: number; // proceeds - costBasisFifo
}

/** A remaining open lot under FIFO accounting (for the tax view). */
export interface OpenLot {
  date: string; // ISO of the originating buy
  quantity: number; // remaining shares
  costPerShare: number; // includes allocated commission
}

/** Everything the cost-basis engine derives for one security. Currency-agnostic:
 *  all monetary values are in the security's native currency. */
export interface PositionResult {
  symbol: string;
  currency: string;
  currentQty: number;
  /** Average-cost per share of currently held shares (incl. commissions). */
  currentAvgCost: number | null;
  /** The "keep original price" figure: weighted-average cost frozen just before
   *  the first sell, preserved through later sell→rebuy cycles. Falls back to the
   *  current average when nothing has been sold yet. */
  originalAvgCost: number | null;
  totalBuyQty: number;
  totalSellQty: number;
  /** Volume-weighted average sell price (gross), or null if nothing was sold. */
  avgSellPrice: number | null;
  /** Total cost basis (avg method) of the shares still held. */
  costBasisRemaining: number;
  /** Realized P/L to date under the average-cost method (the default view). */
  realizedAvg: number;
  /** Realized P/L to date under FIFO (the tax view). */
  realizedFifo: number;
  /** FIFO realized P/L bucketed by calendar year, e.g. { "2024": 123.45 }. */
  realizedFifoByYear: Record<string, number>;
  openLots: OpenLot[];
  events: RealizedEvent[];
}
