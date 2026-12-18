import Link from "next/link";
import { notFound } from "next/navigation";
import { getSecurityBySymbol, getSplitsForSymbol, getTradesForSymbol } from "@/lib/repo";
import { requireUser } from "@/lib/session";
import { adjustTradesForSplits, computePosition, valuePosition } from "@/lib/costBasis";
import { formatMoney, formatQty } from "@/lib/money";
import { Pnl } from "@/components/display";
import { SplitForm } from "@/components/SplitForm";
import { CurrencyEditor } from "@/components/CurrencyEditor";
import { DeleteButton } from "@/components/DeleteButton";
import { EditableTradesTable } from "@/components/EditableTradesTable";

export const dynamic = "force-dynamic";

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular">{children}</div>
    </div>
  );
}

export default async function PositionPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const userId = await requireUser();
  const { symbol: raw } = await params;
  const symbol = decodeURIComponent(raw).toUpperCase();
  const trades = await getTradesForSymbol(userId, symbol);
  if (trades.length === 0) notFound();

  const [sec, splits] = await Promise.all([
    getSecurityBySymbol(userId, symbol),
    getSplitsForSymbol(userId, symbol),
  ]);
  const pos = computePosition(
    adjustTradesForSplits(
      trades,
      splits.map((s) => ({ exDate: s.exDate, factor: s.factor }))
    )
  );
  const ccy = pos.currency;
  const { marketValue, unrealized, unrealizedPct } = valuePosition(pos, sec?.lastPrice ?? null);
  const years = Object.keys(pos.realizedFifoByYear).sort();

  // Gentle heuristic: a big gap between average cost and price can mean an
  // unrecorded split. Only hint when none has been entered yet.
  const avg = pos.currentAvgCost;
  const last = sec?.lastPrice ?? null;
  let splitHint: string | null = null;
  if (avg && last && pos.currentQty > 0 && splits.length === 0) {
    if (avg / last >= 1.8)
      splitHint = `Your average cost is ${(avg / last).toFixed(1)}× the current price. If the stock had a forward split, add it below so your share count and cost basis line up.`;
    else if (last / avg >= 1.8)
      splitHint = `The current price is ${(last / avg).toFixed(1)}× your average cost. If the stock had a reverse split, add it below.`;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-sm text-muted hover:underline">
          ← Portfolio
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{symbol}</h1>
        <p className="text-sm text-muted">
          {sec?.name ?? "—"} · {ccy}
          {pos.currentQty <= 0 && " · closed position"}
        </p>
      </div>

      {splitHint && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          ⚠ {splitHint}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Quantity">{formatQty(pos.currentQty)}</Stat>
        <Stat label="Original avg">{formatMoney(pos.originalAvgCost, ccy)}</Stat>
        <Stat label="Current avg">{formatMoney(pos.currentAvgCost, ccy)}</Stat>
        <Stat label="Avg sell">{formatMoney(pos.avgSellPrice, ccy)}</Stat>
        <Stat label="Last price">{formatMoney(sec?.lastPrice ?? null, ccy)}</Stat>
        <Stat label="Market value">{formatMoney(marketValue, ccy)}</Stat>
        <Stat label="Unrealized">
          <Pnl value={unrealized} currency={ccy} pct={unrealizedPct} />
        </Stat>
        <Stat label="Realized (avg)">
          <Pnl value={pos.realizedAvg} currency={ccy} />
        </Stat>
        <Stat label="Realized (FIFO)">
          <Pnl value={pos.realizedFifo} currency={ccy} />
        </Stat>
      </div>

      {sec && !sec.isOption && <CurrencyEditor id={sec.id} current={sec.currencyOverride ?? null} />}

      {/* Corporate actions: stock splits */}
      <section className="space-y-3 rounded-lg border border-border bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Stock splits</h2>
            <p className="max-w-xl text-xs text-muted">
              IBKR records splits under <strong>Corporate Actions</strong>, not in the trades
              export — so they aren’t imported. Add any splits here and pre-split trades are
              adjusted automatically (share count up, price down; cost basis unchanged).
            </p>
          </div>
          <SplitForm symbol={symbol} />
        </div>
        {splits.length > 0 && (
          <ul className="divide-y divide-border/60 text-sm">
            {splits.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-1.5">
                <span className="text-muted">
                  <span className="tabular text-foreground">{s.exDate}</span> · factor{" "}
                  <span className="tabular text-foreground">{s.factor}</span>
                  {s.note ? ` · ${s.note}` : ""}
                </span>
                <DeleteButton url={`/api/splits/${s.id}`} confirmText="Remove this split?" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Open FIFO lots */}
        <section>
          <h2 className="mb-2 text-lg font-semibold">Open lots (FIFO, for tax)</h2>
          {pos.openLots.length === 0 ? (
            <p className="text-sm text-muted">No open lots — position is closed.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-surface">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                    <th className="px-3 py-2 font-medium">Acquired</th>
                    <th className="px-3 py-2 text-right font-medium">Qty</th>
                    <th className="px-3 py-2 text-right font-medium">Cost / share</th>
                  </tr>
                </thead>
                <tbody>
                  {pos.openLots.map((l, i) => (
                    <tr key={i} className="border-b border-border/60 last:border-0">
                      <td className="px-3 py-2 tabular">{l.date.slice(0, 10)}</td>
                      <td className="px-3 py-2 text-right tabular">{formatQty(l.quantity)}</td>
                      <td className="px-3 py-2 text-right tabular">{formatMoney(l.costPerShare, ccy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Realized by year */}
        <section>
          <h2 className="mb-2 text-lg font-semibold">Realized P/L by tax year (FIFO)</h2>
          {years.length === 0 ? (
            <p className="text-sm text-muted">Nothing sold yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-surface">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                    <th className="px-3 py-2 font-medium">Year</th>
                    <th className="px-3 py-2 text-right font-medium">Realized (FIFO)</th>
                  </tr>
                </thead>
                <tbody>
                  {years.map((y) => (
                    <tr key={y} className="border-b border-border/60 last:border-0">
                      <td className="px-3 py-2 tabular">{y}</td>
                      <td className="px-3 py-2 text-right">
                        <Pnl value={pos.realizedFifoByYear[y]} currency={ccy} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Trade history */}
      <section>
        <h2 className="mb-2 text-lg font-semibold">Trade history</h2>
        {splits.length > 0 && (
          <p className="mb-2 text-xs text-muted">
            Shown as originally imported; split adjustments are applied to the position totals
            and lots above.
          </p>
        )}
        <EditableTradesTable trades={[...trades].reverse()} showSymbol={false} />
      </section>
    </div>
  );
}
