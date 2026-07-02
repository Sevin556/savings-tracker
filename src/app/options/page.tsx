import Link from "next/link";
import { getPortfolioSummary, type PositionView } from "@/lib/portfolio";
import { requireUser } from "@/lib/session";
import { formatMoney, formatQty } from "@/lib/money";
import { Pnl } from "@/components/display";

export const dynamic = "force-dynamic";

function daysTo(expiry: string | null): number | null {
  if (!expiry) return null;
  return Math.ceil((Date.parse(`${expiry}T23:59:59Z`) - Date.now()) / 86_400_000);
}

const isOpen = (o: PositionView) => Math.abs(o.currentQty) > 1e-9 && !o.expired;

function Card({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular">{children}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export default async function OptionsPage() {
  const userId = await requireUser();
  const summary = await getPortfolioSummary(userId);
  const options = summary.groups.flatMap((g) => g.positions).filter((p) => p.isOption);

  if (options.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Options</h1>
        <div className="rounded-lg border border-dashed border-border bg-surface p-10 text-center">
          <p className="text-lg font-medium">No options yet</p>
          <p className="mt-1 text-sm text-muted">
            Re-import your IBKR CSV — option trades are now included.
          </p>
          <Link
            href="/import"
            className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Import
          </Link>
        </div>
      </div>
    );
  }

  // Group by underlying.
  const byUnderlying = new Map<string, PositionView[]>();
  for (const o of options) {
    const key = o.underlying ?? o.symbol;
    const arr = byUnderlying.get(key) ?? [];
    arr.push(o);
    byUnderlying.set(key, arr);
  }
  const groups = [...byUnderlying.entries()]
    .map(([underlying, rows]) => ({
      underlying,
      // Open contracts first, then expired/closed; each by expiry then strike.
      rows: rows.sort((a, b) => {
        const ao = isOpen(a) ? 0 : 1;
        const bo = isOpen(b) ? 0 : 1;
        if (ao !== bo) return ao - bo;
        return (
          (a.expiry ?? "").localeCompare(b.expiry ?? "") || (a.strike ?? 0) - (b.strike ?? 0)
        );
      }),
    }))
    .sort((a, b) => a.underlying.localeCompare(b.underlying));

  const open = options.filter(isOpen);
  const marketValueEur = open.reduce((s, o) => s + (o.marketValueEur ?? 0), 0);
  const realizedEur = options.reduce((s, o) => s + (o.realizedAvgEur ?? 0), 0);
  const nearExpiry = open.filter((o) => {
    const d = daysTo(o.expiry);
    return d != null && d <= 7;
  }).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Options</h1>
        <p className="text-sm text-muted">
          Grouped by underlying. Values are per contract (× multiplier); short positions show a
          negative quantity. Past-expiry open contracts are auto-settled worthless.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card label="Open market value" hint="EUR">
          {formatMoney(marketValueEur, "EUR")}
        </Card>
        <Card label="Realized (all)" hint="EUR">
          <Pnl value={realizedEur} currency="EUR" />
        </Card>
        <Card label="Open contracts">{open.length}</Card>
        <Card label="Expiring ≤ 7 days">{nearExpiry}</Card>
      </div>

      {groups.map((g) => (
        <section key={g.underlying}>
          <h2 className="mb-2 text-lg font-semibold">{g.underlying}</h2>
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-3 py-2 font-medium">Contract</th>
                  <th className="px-3 py-2 font-medium">Expiry</th>
                  <th className="px-3 py-2 text-right font-medium">DTE</th>
                  <th className="px-3 py-2 text-right font-medium">Qty</th>
                  <th className="px-3 py-2 text-right font-medium">Avg</th>
                  <th className="px-3 py-2 text-right font-medium">Last</th>
                  <th className="px-3 py-2 text-right font-medium">Mkt value</th>
                  <th className="px-3 py-2 text-right font-medium">Unrealized</th>
                  <th className="px-3 py-2 text-right font-medium">Realized</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((o) => {
                  const dte = daysTo(o.expiry);
                  const open = isOpen(o);
                  const near = open && dte != null && dte <= 7;
                  return (
                    <tr
                      key={o.symbol}
                      className={`border-b border-border/60 last:border-0 ${
                        near ? "bg-amber-50" : !open ? "text-muted" : ""
                      }`}
                    >
                      <td className="px-3 py-2">
                        <Link
                          href={`/positions/${encodeURIComponent(o.symbol)}`}
                          className="font-medium hover:underline"
                        >
                          {o.strike != null ? formatMoney(o.strike, o.currency) : "—"}{" "}
                          {o.optRight === "P" ? "Put" : o.optRight === "C" ? "Call" : ""}
                        </Link>
                        {o.expired && (
                          <span className="ml-1.5 rounded bg-muted/20 px-1 py-0.5 text-[10px] font-medium text-muted">
                            expired
                          </span>
                        )}
                        {open && o.currentQty < 0 && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-700">
                            short
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 tabular">{o.expiry ?? "—"}</td>
                      <td className={`px-3 py-2 text-right tabular ${near ? "font-semibold text-amber-700" : ""}`}>
                        {open && dte != null ? dte : "—"}
                      </td>
                      <td className="px-3 py-2 text-right tabular">{formatQty(o.currentQty)}</td>
                      <td className="px-3 py-2 text-right tabular">{formatMoney(o.currentAvgCost, o.currency)}</td>
                      <td className="px-3 py-2 text-right tabular">{formatMoney(o.lastPrice, o.currency)}</td>
                      <td className="px-3 py-2 text-right tabular">{formatMoney(o.marketValue, o.currency)}</td>
                      <td className="px-3 py-2 text-right">
                        <Pnl value={o.unrealized} currency={o.currency} />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Pnl value={o.realizedAvg} currency={o.currency} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
