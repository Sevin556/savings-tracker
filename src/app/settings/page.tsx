import { EXPORT_TOKEN_KEY, getSecurities, getSetting } from "@/lib/repo";
import { requireUser } from "@/lib/session";
import { defaultPriceSymbol } from "@/lib/prices";
import { formatMoney } from "@/lib/money";
import { PriceSymbolEditor } from "@/components/PriceSymbolEditor";
import { ExportTokenManager } from "@/components/ExportTokenManager";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const userId = await requireUser();
  const [securities, exportToken] = await Promise.all([
    getSecurities(userId),
    getSetting(userId, EXPORT_TOKEN_KEY),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="mt-1 text-sm text-muted">
          Combined totals are converted to <strong>EUR</strong> using daily ECB rates. Each
          position is also shown in its own native currency.
        </p>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Price symbols</h2>
        <p className="mb-3 text-sm text-muted">
          Prices come from Yahoo Finance (Stooq fallback). US listings resolve with the bare
          ticker (e.g. <code className="font-mono">AAPL</code>). European and other exchanges need
          an exchange suffix — e.g. <code className="font-mono">VWCE.DE</code> /{" "}
          <code className="font-mono">VWCE.MI</code> (Xetra / Milan, EUR),{" "}
          <code className="font-mono">VUAA.DE</code>, <code className="font-mono">BHP.AX</code>{" "}
          (ASX). Pick the listing in the holding&rsquo;s own currency — a mismatched-currency
          quote is rejected.
        </p>

        {securities.length === 0 ? (
          <p className="text-sm text-muted">No securities yet — import or add a trade first.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-3 py-2 font-medium">Symbol</th>
                  <th className="px-3 py-2 font-medium">Currency</th>
                  <th className="px-3 py-2 text-right font-medium">Last price</th>
                  <th className="px-3 py-2 font-medium">Price symbol</th>
                </tr>
              </thead>
              <tbody>
                {securities.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2 font-medium">{s.symbol}</td>
                    <td className="px-3 py-2">{s.currency}</td>
                    <td className="px-3 py-2 text-right tabular">
                      {formatMoney(s.lastPrice, s.currency)}
                    </td>
                    <td className="px-3 py-2">
                      <PriceSymbolEditor
                        securityId={s.id}
                        initial={s.priceSymbol}
                        placeholder={defaultPriceSymbol(s)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Data export / API access</h2>
        <p className="mb-3 text-sm text-muted">
          <code className="font-mono">/api/export</code> returns your full portfolio as JSON, and{" "}
          <code className="font-mono">/api/calendar</code> reads and logs your news/catalyst
          calendar. In the browser both use your login; a headless client (e.g. Claude)
          authenticates with the per-user token below instead. The token is scoped to{" "}
          <strong>only your</strong> data across those two endpoints — nothing else in the app.
          Regenerate to rotate, or revoke to disable it.
        </p>
        <ExportTokenManager initialToken={exportToken} />
      </section>
    </div>
  );
}
