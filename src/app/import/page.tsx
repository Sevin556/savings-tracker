import { getImportBatches } from "@/lib/repo";
import { requireUser } from "@/lib/session";
import { ImportForm } from "@/components/ImportForm";
import { DeleteButton } from "@/components/DeleteButton";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const userId = await requireUser();
  const batches = await getImportBatches(userId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Import from Interactive Brokers</h1>
        <p className="mt-1 text-sm text-muted">
          Upload a trades CSV you downloaded from IBKR. Nothing connects to your broker —
          the app only reads the file. Re-importing is safe; duplicate trades are skipped.
        </p>
      </div>

      <div className="rounded-lg border border-border bg-surface p-4">
        <ImportForm />
      </div>

      <details className="rounded-lg border border-border bg-surface p-4 text-sm">
        <summary className="cursor-pointer font-medium">
          How to export from IBKR (Flex Query)
        </summary>
        <div className="mt-3 space-y-2 text-muted">
          <p>
            In IBKR: <strong>Performance &amp; Reports → Flex Queries → Trades</strong>. Create a
            query with format <strong>CSV</strong> and include at least these fields:
          </p>
          <p className="font-mono text-xs text-foreground">
            Symbol, Buy/Sell, Quantity, TradePrice, IBCommission, CurrencyPrimary, DateTime,
            AssetClass, Description, ListingExchange, TradeID
          </p>
          <p>
            Run the query, download the CSV, and upload it above. The standard{" "}
            <strong>Activity Statement</strong> CSV (Reports → Statements) also works.
          </p>
        </div>
      </details>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Recent imports</h2>
        {batches.length === 0 ? (
          <p className="text-sm text-muted">No imports yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-3 py-2 font-medium">When</th>
                  <th className="px-3 py-2 font-medium">File</th>
                  <th className="px-3 py-2 text-right font-medium">Added</th>
                  <th className="px-3 py-2 text-right font-medium">Dupes</th>
                  <th className="px-3 py-2 text-right font-medium">Skipped</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2 tabular">{b.importedAt.replace("T", " ")}</td>
                    <td className="max-w-[16rem] truncate px-3 py-2">{b.filename ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular">{b.added}</td>
                    <td className="px-3 py-2 text-right tabular">{b.duplicates}</td>
                    <td className="px-3 py-2 text-right tabular">{b.skipped}</td>
                    <td className="px-3 py-2 text-right">
                      <DeleteButton
                        url={`/api/batches/${b.id}`}
                        label="Undo import"
                        confirmText="Delete this import and the trades it added?"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
