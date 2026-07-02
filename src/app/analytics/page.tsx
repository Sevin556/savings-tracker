import Link from "next/link";
import { getPortfolioSummary } from "@/lib/portfolio";
import { requireUser } from "@/lib/session";
import { computeAnalytics, type PerformerRow } from "@/lib/analytics";
import { formatMoney, formatPct, formatSignedMoney } from "@/lib/money";
import { Pnl } from "@/components/display";
import { BarList, Donut, Legend, colorAt } from "@/components/charts";

export const dynamic = "force-dynamic";

const pctLabel = (p: number) => `${(p * 100).toFixed(1)}%`;

function Card({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular">{children}</div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <h2 className="mb-3 text-sm font-semibold text-muted">{title}</h2>
      {children}
    </section>
  );
}

function PerformerTable({ rows, empty }: { rows: PerformerRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <table className="w-full text-sm">
      <tbody>
        {rows.map((r) => (
          <tr key={r.symbol} className="border-b border-border/60 last:border-0">
            <td className="py-1.5 font-medium">
              <Link href={`/positions/${encodeURIComponent(r.symbol)}`} className="hover:underline">
                {r.symbol}
              </Link>
            </td>
            <td className="py-1.5 text-right">
              <span className={r.unrealizedPct && r.unrealizedPct < 0 ? "text-red-600" : "text-green-600"}>
                {formatPct(r.unrealizedPct)}
              </span>
            </td>
            <td className="py-1.5 text-right">
              <Pnl value={r.unrealizedEur} currency="EUR" />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function AnalyticsPage() {
  const userId = await requireUser();
  const summary = await getPortfolioSummary(userId);
  const a = computeAnalytics(summary);

  if (!summary.hasData) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-surface p-10 text-center">
        <p className="text-lg font-medium">Nothing to analyze yet</p>
        <p className="mt-1 text-sm text-muted">Import trades first.</p>
        <Link
          href="/import"
          className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Import trades
        </Link>
      </div>
    );
  }

  // Donut segments: top 8 holdings + "Others".
  const top = a.allocationByPosition.slice(0, 8);
  const rest = a.allocationByPosition.slice(8);
  const restPct = rest.reduce((s, x) => s + x.pct, 0);
  const segments = top.map((x, i) => ({ label: x.label, pct: x.pct, color: colorAt(i) }));
  if (restPct > 0) segments.push({ label: "Others", pct: restPct, color: "#94a3b8" });
  const legendItems = segments.map((s) => ({
    label: s.label,
    color: s.color,
    valueLabel: pctLabel(s.pct),
  }));

  const ccyBars = a.allocationByCurrency.map((x, i) => ({
    label: x.label,
    fill: x.pct,
    valueLabel: `${formatMoney(x.valueEur, "EUR")} · ${pctLabel(x.pct)}`,
    color: colorAt(i),
  }));

  const maxAbsYear = Math.max(...a.realizedByYearEur.map((y) => Math.abs(y.value)), 0.0001);
  const yearBars = a.realizedByYearEur.map((y) => ({
    label: y.year,
    fill: Math.abs(y.value) / maxAbsYear,
    valueLabel: formatSignedMoney(y.value, "EUR"),
    positive: y.value >= 0,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Analytics</h1>
        <p className="text-sm text-muted">All figures converted to EUR.</p>
      </div>

      {a.incompleteFx && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Some EUR figures are missing FX rates or prices — totals may be partial. Try “Refresh
          prices” on the dashboard.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card label="Market value">{formatMoney(a.totalMarketValueEur, "EUR")}</Card>
        <Card label="Unrealized P/L">
          <Pnl value={a.realizedVsUnrealizedEur.unrealized} currency="EUR" />
        </Card>
        <Card label="Realized P/L">
          <Pnl value={a.realizedVsUnrealizedEur.realized} currency="EUR" />
        </Card>
        <Card label="Top holding">
          {a.allocationByPosition[0]
            ? `${a.allocationByPosition[0].label} · ${pctLabel(a.concentrationPct ?? 0)}`
            : "—"}
        </Card>
      </div>

      {a.hasValues ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Allocation by holding">
              <div className="flex flex-wrap items-center gap-6">
                <Donut segments={segments} />
                <div className="min-w-[12rem] flex-1">
                  <Legend items={legendItems} />
                </div>
              </div>
            </Panel>
            <Panel title="Allocation by currency">
              <BarList items={ccyBars} />
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Top performers (unrealized)">
              <PerformerTable rows={a.topPerformers} empty="No priced holdings yet." />
            </Panel>
            <Panel title="Worst performers (unrealized)">
              <PerformerTable rows={a.bottomPerformers} empty="No priced holdings yet." />
            </Panel>
          </div>
        </>
      ) : (
        <p className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-muted">
          Allocation and performance need current prices. Click “Refresh prices” on the dashboard.
        </p>
      )}

      <Panel title="Realized P/L by tax year (FIFO, EUR)">
        {yearBars.length === 0 ? (
          <p className="text-sm text-muted">Nothing sold yet.</p>
        ) : (
          <BarList items={yearBars} />
        )}
      </Panel>
    </div>
  );
}
