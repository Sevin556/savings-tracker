import Link from "next/link";
import { getAllTrades } from "@/lib/repo";
import { requireUser } from "@/lib/session";
import { AddTradeForm } from "@/components/AddTradeForm";
import { EditableTradesTable } from "@/components/EditableTradesTable";

export const dynamic = "force-dynamic";

export default async function TradesPage() {
  const userId = await requireUser();
  const trades = await getAllTrades(userId);
  const rows = [...trades].reverse(); // newest first

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Trades</h1>
      </div>

      <AddTradeForm />

      {rows.length === 0 ? (
        <p className="text-sm text-muted">
          No trades yet. Add one above or{" "}
          <Link href="/import" className="underline">
            import from IBKR
          </Link>
          .
        </p>
      ) : (
        <>
          <p className="text-xs text-muted">
            Click <span className="font-medium text-blue-600">Edit</span> on any row to fix the
            share count, price, side, or date.
          </p>
          <EditableTradesTable trades={rows} showSymbol />
        </>
      )}
    </div>
  );
}
