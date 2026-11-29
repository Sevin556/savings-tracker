import Link from "next/link";
import { addKnownAmounts, getTaxReport } from "@/lib/tax";
import { requireUser } from "@/lib/session";
import { formatMoney, formatQty } from "@/lib/money";
import { Pnl } from "@/components/display";

export const dynamic = "force-dynamic";

function Card({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular">{children}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export default async function TaxPage() {
  const userId = await requireUser();
  const r = await getTaxReport(userId);
  const ratePct = `${(r.rate * 100).toFixed(0)}%`;
  const notFree = r.openLots.filter((l) => !l.isFree);
  const free = r.openLots.filter((l) => l.isFree);
  const exposureNow = notFree.map(l => l.estTaxIfSoldEur).reduce(addKnownAmounts, 0);
  const savedNow = free.map(l => l.taxSavedEur).reduce(addKnownAmounts, 0);
  const freeGain = free.map(l => l.unrealizedEur).reduce(addKnownAmounts, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Tax (Slovakia)</h1>
        <p className="text-sm text-muted">
          Securities held <strong>more than 1 year</strong> are exempt; shorter holds are taxed at{" "}
          {ratePct}.
        </p>
      </div>

      <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        Simplified estimate, not tax advice. Uses FIFO lot matching, a {ratePct} rate and a{" "}
        {formatMoney(r.allowanceEur, "EUR")}/yr securities allowance. Gains are converted to EUR at
        the latest FX rate (real filing uses the ECB rate at each trade date) and this ignores the
        health levy and the higher-income bracket. Verify with a tax advisor.
        {(!r.fxComplete || r.openLots.some(l => l.unrealizedEur === null)) &&
          " Some prices or exchange rates are missing. A dash marks amounts that cannot be calculated. Try refreshing prices."}
      </p>

      {!r.hasData ? (
        <div className="rounded-lg border border-dashed border-border bg-surface p-10 text-center">
          <p className="text-lg font-medium">Nothing to tax yet</p>
          <p className="mt-1 text-sm text-muted">Import trades to see your tax picture.</p>
          <Link href="/import" className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
            Import trades
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card label="Tax if sold today" hint={`${notFree.length} lot(s) under 1 year`}>
              {formatMoney(exposureNow, "EUR")}
            </Card>
            <Card label="Tax saved by waiting" hint={`${free.length} lot(s) over 1 year`}>
              {formatMoney(savedNow, "EUR")}
            </Card>
            <Card label="Gains already tax-free" hint="unrealized, exempt if sold now">
              <Pnl value={freeGain} currency="EUR" />
            </Card>
            <Card label="Next lot frees up" hint={notFree.length > 0 ? notFree[0].symbol : undefined}>
              {notFree.length > 0 ? `${notFree[0].daysLeft} days` : "—"}
            </Card>
          </div>

          {/* Estimated tax by year */}
          <section>
            <h2 className="mb-2 text-lg font-semibold">Estimated tax by year (realized sales)</h2>
            {r.years.length === 0 ? (
              <p className="text-sm text-muted">No sales yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                      <th className="px-3 py-2 font-medium">Year</th>
                      <th className="px-3 py-2 text-right font-medium">Taxable gain</th>
                      <th className="px-3 py-2 text-right font-medium">Exempt gain (&gt;1y)</th>
                      <th className="px-3 py-2 text-right font-medium">Est. tax ({ratePct})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.years.map((y) => (
                      <tr key={y.year} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2 tabular">{y.year}</td>
                        <td className="px-3 py-2 text-right">
                          <Pnl value={y.taxableGainEur} currency="EUR" />
                        </td>
                        <td className="px-3 py-2 text-right tabular text-muted">
                          {formatMoney(y.exemptGainEur, "EUR")}
                        </td>
                        <td className="px-3 py-2 text-right tabular font-semibold">
                          {formatMoney(y.estTaxEur, "EUR")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Holdings approaching the 1-year mark */}
          <section>
            <h2 className="mb-2 text-lg font-semibold">Holdings not yet tax-free</h2>
            {notFree.length === 0 ? (
              <p className="text-sm text-muted">No open securities lots in this group.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                      <th className="px-3 py-2 font-medium">Symbol</th>
                      <th className="px-3 py-2 text-right font-medium">Qty</th>
                      <th className="px-3 py-2 font-medium">Bought</th>
                      <th className="px-3 py-2 font-medium">Tax-free on</th>
                      <th className="px-3 py-2 text-right font-medium">Days left</th>
                      <th className="px-3 py-2 text-right font-medium">Unrealized</th>
                      <th className="px-3 py-2 text-right font-medium">Tax if sold now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notFree.map((l, i) => (
                      <tr key={`${l.symbol}-${i}`} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2">
                          <Link href={`/positions/${encodeURIComponent(l.symbol)}`} className="font-medium hover:underline">
                            {l.symbol}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-right tabular">{formatQty(l.quantity)}</td>
                        <td className="px-3 py-2 tabular">{l.buyDate.slice(0, 10)}</td>
                        <td className="px-3 py-2 tabular">{l.taxFreeDate}</td>
                        <td className="px-3 py-2 text-right tabular font-medium">{l.daysLeft}</td>
                        <td className="px-3 py-2 text-right">
                          <Pnl value={l.unrealizedEur} currency="EUR" />
                        </td>
                        <td className="px-3 py-2 text-right tabular">
                          {formatMoney(l.estTaxIfSoldEur, "EUR")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Holdings already past the time test */}
          <section>
            <h2 className="mb-2 text-lg font-semibold">Tax-free holdings</h2>
            {free.length === 0 ? (
              <p className="text-sm text-muted">
                Nothing has passed the 1-year mark yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                      <th className="px-3 py-2 font-medium">Symbol</th>
                      <th className="px-3 py-2 text-right font-medium">Qty</th>
                      <th className="px-3 py-2 font-medium">Bought</th>
                      <th className="px-3 py-2 font-medium">Free since</th>
                      <th className="px-3 py-2 text-right font-medium">Held (days)</th>
                      <th className="px-3 py-2 text-right font-medium">Unrealized</th>
                      <th className="px-3 py-2 text-right font-medium">Tax saved</th>
                    </tr>
                  </thead>
                  <tbody>
                    {free.map((l, i) => (
                      <tr key={`${l.symbol}-${i}`} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2">
                          <Link href={`/positions/${encodeURIComponent(l.symbol)}`} className="font-medium hover:underline">
                            {l.symbol}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-right tabular">{formatQty(l.quantity)}</td>
                        <td className="px-3 py-2 tabular">{l.buyDate.slice(0, 10)}</td>
                        <td className="px-3 py-2 tabular">{l.taxFreeDate}</td>
                        <td className="px-3 py-2 text-right tabular">{l.heldDays}</td>
                        <td className="px-3 py-2 text-right">
                          <Pnl value={l.unrealizedEur} currency="EUR" />
                        </td>
                        <td className="px-3 py-2 text-right tabular text-green-600">
                          {formatMoney(l.taxSavedEur, "EUR")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Taxable realized sales detail */}
          {r.taxableSales.length > 0 && (
            <section>
              <h2 className="mb-2 text-lg font-semibold">Taxable sales (held under 1 year)</h2>
              <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                      <th className="px-3 py-2 font-medium">Symbol</th>
                      <th className="px-3 py-2 text-right font-medium">Qty</th>
                      <th className="px-3 py-2 font-medium">Bought</th>
                      <th className="px-3 py-2 font-medium">Sold</th>
                      <th className="px-3 py-2 text-right font-medium">Held (days)</th>
                      <th className="px-3 py-2 text-right font-medium">Gain (EUR)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.taxableSales.map((s, i) => (
                      <tr key={`${s.symbol}-${i}`} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2 font-medium">{s.symbol}</td>
                        <td className="px-3 py-2 text-right tabular">{formatQty(s.quantity)}</td>
                        <td className="px-3 py-2 tabular">{s.buyDate.slice(0, 10)}</td>
                        <td className="px-3 py-2 tabular">{s.sellDate.slice(0, 10)}</td>
                        <td className="px-3 py-2 text-right tabular">{s.heldDays}</td>
                        <td className="px-3 py-2 text-right">
                          <Pnl value={s.gainEur} currency="EUR" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {r.exemptSalesCount > 0 && (
                <p className="mt-2 text-xs text-muted">
                  Plus {r.exemptSalesCount} tax-free sale(s) held over 1 year (not taxed).
                </p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
