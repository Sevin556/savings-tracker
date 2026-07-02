import Link from "next/link";
import { getPortfolioSummary } from "@/lib/portfolio";
import { getSnapshots } from "@/lib/repo";
import { requireUser } from "@/lib/session";
import { formatMoney, formatSignedMoney } from "@/lib/money";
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
    <div className="rounded-lg border border-border bg-surface p-4">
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
          <h1 className="text-2xl font-bold">Portfolio</h1>
          <p className="text-sm text-muted">
            {lastPriceUpdate
              ? `Prices as of ${lastPriceUpdate.slice(0, 16).replace("T", " ")}`
              : "Prices not fetched yet"}
          </p>
          {summary.dayChangeEur != null && (
            <p className="mt-0.5 text-sm">
              <span className="text-muted">Today </span>
              <Pnl value={summary.dayChangeEur} currency="EUR" pct={summary.dayChangePct} />
            </p>
          )}
        </div>
        <RefreshButton />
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
          <section>
            <h2 className="mb-2 text-sm font-semibold text-muted">
              Whole account — EUR, with USD below
              {fxPartial ? " (partial — missing FX rates)" : ""}
            </h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Card label="Invested" hint={`≈ ${formatMoney(totalsUsd.invested, "USD")}`}>
                {formatMoney(totalsEur.invested, "EUR")}
              </Card>
              <Card label="Market value" hint={`≈ ${formatMoney(totalsUsd.marketValue, "USD")}`}>
                {formatMoney(totalsEur.marketValue, "EUR")}
              </Card>
              <Card label="Unrealized P/L" hint={`≈ ${formatSignedMoney(totalsUsd.unrealized, "USD")}`}>
                <Pnl value={totalsEur.unrealized} currency="EUR" />
              </Card>
              <Card label="Realized P/L" hint={`≈ ${formatSignedMoney(totalsUsd.realized, "USD")}`}>
                <Pnl value={totalsEur.realized} currency="EUR" />
              </Card>
            </div>
          </section>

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
                  <h2 className="text-lg font-semibold">{g.currency}</h2>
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
                  <div className="space-y-2 pt-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Sold / expired
                    </h3>
                    <PositionsTable positions={closed} />
                    <PositionCards positions={closed} />
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
