import Link from "next/link";
import type { PositionView } from "@/lib/portfolio";
import { formatMoney, formatQty } from "@/lib/money";
import { Pnl, PctPill, accentBorder } from "./display";
import { EditableQty } from "./EditableQty";

function asOf(iso: string | null): string {
  if (!iso) return "—";
  return iso.slice(0, 10);
}

/** Desktop table (sm and up). */
export function PositionsTable({ positions }: { positions: PositionView[] }) {
  return (
    <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface sm:block">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <th className="px-3 py-2 font-medium">Symbol</th>
            <th className="px-3 py-2 text-right font-medium">Qty</th>
            <th className="px-3 py-2 text-right font-medium">Orig avg</th>
            <th className="px-3 py-2 text-right font-medium">Cur avg</th>
            <th className="px-3 py-2 text-right font-medium">Last</th>
            <th className="px-3 py-2 text-right font-medium">Unrealized</th>
            <th className="px-3 py-2 text-right font-medium">Realized</th>
            <th className="px-3 py-2 text-right font-medium">Mkt value</th>
          </tr>
        </thead>
        <tbody>
          {positions.map((p) => {
            const closed = Math.abs(p.currentQty) < 1e-9;
            return (
            <tr
              key={p.symbol}
              className={`border-b border-border/60 last:border-0 ${
                closed ? "bg-border/25 text-muted" : "hover:bg-background/60"
              }`}
            >
              <td className={`border-l-4 px-3 py-2 ${accentBorder(p.unrealized)}`}>
                <Link
                  href={`/positions/${encodeURIComponent(p.symbol)}`}
                  className={`hover:underline ${closed ? "font-medium line-through decoration-muted/50" : "font-medium"}`}
                >
                  {p.symbol}
                </Link>
                {p.isOption && (
                  <span className="ml-1.5 rounded bg-purple-100 px-1 py-0.5 text-[10px] font-medium text-purple-700">
                    OPT{p.expiry ? ` ${p.expiry}` : ""}
                  </span>
                )}
                {!closed && p.currentQty < 0 && (
                  <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-700">
                    short
                  </span>
                )}
                {p.name && <div className="max-w-[14rem] truncate text-xs text-muted">{p.name}</div>}
                {closed && (
                  <span className="mt-0.5 inline-block rounded bg-muted/20 px-1.5 py-0.5 text-[10px] font-medium text-muted">
                    closed
                  </span>
                )}
                {closed && p.avgSellPrice != null && (
                  <div className="text-[10px] text-muted">
                    avg sell <span className="tabular">{formatMoney(p.avgSellPrice, p.currency)}</span>
                  </div>
                )}
              </td>
              <td className="px-3 py-2 text-right">
                {p.isOption ? (
                  <span className="tabular">{formatQty(p.currentQty)}</span>
                ) : (
                  <EditableQty symbol={p.symbol} quantity={p.currentQty} />
                )}
              </td>
              <td className="px-3 py-2 text-right tabular">{formatMoney(p.originalAvgCost, p.currency)}</td>
              <td className="px-3 py-2 text-right tabular">{formatMoney(p.currentAvgCost, p.currency)}</td>
              <td className="px-3 py-2 text-right tabular">
                {formatMoney(p.lastPrice, p.currency)}
                <div className="text-[10px] text-muted">{asOf(p.lastPriceAt)}</div>
                {p.dayChangePct != null && (
                  <div className="mt-0.5 flex justify-end">
                    <PctPill pct={p.dayChangePct} />
                  </div>
                )}
              </td>
              <td className="px-3 py-2 text-right">
                <div>
                  <Pnl value={p.unrealized} currency={p.currency} />
                </div>
                {p.unrealizedPct != null && (
                  <div className="mt-0.5 flex justify-end">
                    <PctPill pct={p.unrealizedPct} />
                  </div>
                )}
              </td>
              <td className="px-3 py-2 text-right">
                <Pnl value={p.realizedAvg} currency={p.currency} />
              </td>
              <td className="px-3 py-2 text-right tabular">{formatMoney(p.marketValue, p.currency)}</td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Mobile cards (below sm). */
export function PositionCards({ positions }: { positions: PositionView[] }) {
  return (
    <div className="space-y-3 sm:hidden">
      {positions.map((p) => {
        const closed = p.currentQty <= 0;
        return (
        <Link
          key={p.symbol}
          href={`/positions/${encodeURIComponent(p.symbol)}`}
          className={`block rounded-lg border border-l-4 p-3 ${
            closed
              ? "border-dashed border-muted/40 bg-border/25"
              : `border-border bg-surface ${accentBorder(p.unrealized)}`
          }`}
        >
          <div className="flex items-baseline justify-between">
            <div>
              <span className={`font-semibold ${closed ? "text-muted line-through decoration-muted/50" : ""}`}>
                {p.symbol}
              </span>
              {p.isOption && (
                <span className="ml-1.5 rounded bg-purple-100 px-1 py-0.5 text-[10px] font-medium text-purple-700">
                  OPT
                </span>
              )}
              {!closed && p.currentQty < 0 && (
                <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-700">
                  short
                </span>
              )}
              {closed && (
                <span className="ml-2 rounded bg-muted/20 px-1.5 py-0.5 text-[10px] font-medium text-muted">
                  closed
                </span>
              )}
              {closed && p.avgSellPrice != null && (
                <div className="text-[10px] text-muted">
                  avg sell <span className="tabular">{formatMoney(p.avgSellPrice, p.currency)}</span>
                </div>
              )}
              {p.name && <div className="max-w-[12rem] truncate text-xs text-muted">{p.name}</div>}
            </div>
            <div className="text-right">
              <div className="tabular text-sm">{formatMoney(p.marketValue, p.currency)}</div>
              <div className="mt-0.5 text-xs">
                <Pnl value={p.unrealized} currency={p.currency} />
              </div>
              {p.unrealizedPct != null && (
                <div className="mt-1 flex justify-end">
                  <PctPill pct={p.unrealizedPct} />
                </div>
              )}
            </div>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted">
            <div className="flex justify-between">
              <dt>Qty</dt>
              <dd className="tabular text-foreground">{formatQty(p.currentQty)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Last</dt>
              <dd className="tabular text-foreground">{formatMoney(p.lastPrice, p.currency)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>Today</dt>
              <dd>
                {p.dayChangePct != null ? (
                  <PctPill pct={p.dayChangePct} />
                ) : (
                  <span className="text-foreground">—</span>
                )}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Orig avg</dt>
              <dd className="tabular text-foreground">{formatMoney(p.originalAvgCost, p.currency)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Cur avg</dt>
              <dd className="tabular text-foreground">{formatMoney(p.currentAvgCost, p.currency)}</dd>
            </div>
            <div className="col-span-2 flex justify-between">
              <dt>Realized</dt>
              <dd>
                <Pnl value={p.realizedAvg} currency={p.currency} />
              </dd>
            </div>
          </dl>
        </Link>
        );
      })}
    </div>
  );
}
