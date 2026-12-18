import Link from "next/link";
import { getPortfolioSummary } from "@/lib/portfolio";
import { getSnapshots } from "@/lib/repo";
import { requireUser } from "@/lib/session";
import { formatMoney, formatPct, formatSignedMoney } from "@/lib/money";
import { RefreshButton } from "@/components/RefreshButton";
import { PositionsTable, PositionCards } from "@/components/Positions";
import { LineChart } from "@/components/charts";
import { Pnl } from "@/components/display";

export const dynamic = "force-dynamic";

function Card({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-surface p-4">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular">{children}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export default async function DashboardPage() {
  const userId = await requireUser();
  const [summary, snapshots] = await Promise.all([
    getPortfolioSummary(userId),
    getSnapshots(userId),
  ]);
  const { totalsEur, totalsUsd, groups, missingPrices, lastPriceUpdate } = summary;
  const fxPartial = !totalsEur.complete || !totalsUsd.complete;
  const chartPoints = snapshots
    .filter((s) => s.marketValueEur != null)
    .map((s) => ({ value: s.marketValueEur as number, date: s.date }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Portfolio</h1>
          <p className="text-sm text-muted">
            {lastPriceUpdate
              ? `Prices as of ${lastPriceUpdate.slice(0, 16).replace("T", " ")}`
              : "Prices not fetched yet"}
          </p>
        </div>
        {summary.hasData && (
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/import" className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:border-primary">Import trades</Link>
            <RefreshButton />
          </div>
        )}
      </div>

      {!summary.hasData ? (
        <div className="rounded-lg border border-dashed border-border bg-surface p-10 text-center">
          <p className="text-lg font-medium">No trades yet</p>
          <p className="mt-1 text-sm text-muted">
            Import an Interactive Brokers CSV to get started.
          </p>
          <Link
            href="/import"
            className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Import trades
          </Link>
        </div>
      ) : (
        <>
          {/* Combined EUR totals */}
          <section aria-label="Account overview" className="space-y-3">
            <div className="overflow-hidden rounded-2xl bg-[#123f37] px-5 py-6 text-white sm:px-8 sm:py-8">
              <h2 className="text-sm font-medium text-emerald-100">Portfolio market value</h2>
              <p className="mt-2 break-words text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{formatMoney(totalsEur.marketValue, "EUR")}</p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-emerald-100">
                <span>≈ {formatMoney(totalsUsd.marketValue, "USD")}</span>
                {summary.dayChangeEur != null && <span>Today {formatSignedMoney(summary.dayChangeEur, "EUR")} {summary.dayChangePct != null && `(${formatPct(summary.dayChangePct)})`}</span>}
              </div>
              {(fxPartial || missingPrices.length > 0) && <p className="mt-4 text-sm text-amber-200">Partial valuation · {[
                fxPartial && "missing exchange rates",
                missingPrices.length > 0 && "missing prices",
              ].filter(Boolean).join(" and ")}</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Card label="Invested" hint={`≈ ${formatMoney(totalsUsd.invested, "USD")}`}>
                {formatMoney(totalsEur.invested, "EUR")}
              </Card>
              <Card label="Unrealized P/L" hint={`≈ ${formatSignedMoney(totalsUsd.unrealized, "USD")}`}>
                <Pnl value={totalsEur.unrealized} currency="EUR" />
              </Card>
              <Card label="Realized P/L" hint={`≈ ${formatSignedMoney(totalsUsd.realized, "USD")}`}>
                <Pnl value={totalsEur.realized} currency="EUR" />
              </Card>
            </div>
          </section>

          {/* Your own money, as opposed to proceeds recycled out of earlier sales */}
          {summary.ownCapitalEur != null && (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-muted">
                Capital and return
              </h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <Card
                  label="Your capital deployed"
                  hint="total bought − total sold, all time"
                >
                  {formatMoney(summary.ownCapitalEur, "EUR")}
                </Card>
                <Card
                  label="Total return on your money"
                  hint={`market value ${formatMoney(totalsEur.marketValue, "EUR")} − your capital`}
                >
                  <Pnl
                    value={missingPrices.length ? null : totalsEur.marketValue - summary.ownCapitalEur}
                    currency="EUR"
                    pct={
                      summary.ownCapitalEur > 0
                        ? (totalsEur.marketValue - summary.ownCapitalEur) / summary.ownCapitalEur
                        : null
                    }
                  />
                </Card>
                <Card label="By currency" hint="native amounts, no FX conversion">
                  <span className="text-sm font-normal">
                    {summary.ownCapital.map((c) => (
                      <span key={c.currency} className="mr-3 inline-block whitespace-nowrap">
                        {formatMoney(c.net, c.currency)}
                      </span>
                    ))}
                  </span>
                </Card>
              </div>
            </section>
          )}

          {chartPoints.length >= 2 && (
            <section className="rounded-lg border border-border bg-surface p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-muted">Portfolio value (EUR)</h2>
                <span className="text-xs text-muted">
                  {chartPoints[0].date} → {chartPoints[chartPoints.length - 1].date}
                </span>
              </div>
              <LineChart points={chartPoints} />
            </section>
          )}

          {missingPrices.length > 0 && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              No price for: {missingPrices.join(", ")}. Click “Refresh prices”, or set a price
              symbol in{" "}
              <Link href="/settings" className="underline">
                Settings
              </Link>
              .
            </p>
          )}

          {/* Per-currency groups: currently owned first, then sold/expired. */}
          {groups.map((g) => {
            const owned = g.positions.filter((p) => Math.abs(p.currentQty) > 1e-9);
            const closed = g.positions.filter((p) => Math.abs(p.currentQty) < 1e-9);
            return (
              <section key={g.currency} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">{g.currency} holdings</h2>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                    <span>
                      Invested{" "}
                      <span className="tabular text-foreground">{formatMoney(g.invested, g.currency)}</span>
                    </span>
                    <span>
                      Value{" "}
                      <span className="tabular text-foreground">{formatMoney(g.marketValue, g.currency)}</span>
                    </span>
                    <span>
                      Unrl <Pnl value={g.unrealized} currency={g.currency} />
                    </span>
                    <span>
                      Real <Pnl value={g.realized} currency={g.currency} />
                    </span>
                  </div>
                </div>

                {owned.length > 0 && (
                  <>
                    <PositionsTable positions={owned} />
                    <PositionCards positions={owned} />
                  </>
                )}

                {closed.length > 0 && (
                  <details className="space-y-2 pt-1">
                    <summary className="cursor-pointer py-2 text-sm font-medium text-muted">
                      Closed positions ({closed.length})
                    </summary>
                    <PositionsTable positions={closed} />
                    <PositionCards positions={closed} />
                  </details>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
