"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatMoney, formatQty } from "@/lib/money";

export interface EditableTrade {
  id: number;
  symbol: string;
  side: "BUY" | "SELL";
  quantity: number;
  price: number;
  commission: number;
  currency: string;
  tradeDatetime: string;
}

const inp =
  "rounded border border-border bg-surface px-1.5 py-1 text-sm outline-none focus:border-foreground";

export function EditableTradesTable({
  trades,
  showSymbol = true,
}: {
  trades: EditableTrade[];
  showSymbol?: boolean;
}) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(id: number, form: HTMLFormElement) {
    setBusy(true);
    setError(null);
    const fd = new FormData(form);
    try {
      const res = await fetch(`/api/trades/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          side: fd.get("side"),
          quantity: fd.get("quantity"),
          price: fd.get("price"),
          commission: fd.get("commission"),
          tradeDatetime: fd.get("tradeDatetime"),
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Save failed");
      }
      setEditingId(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function del(id: number) {
    if (!window.confirm("Delete this trade?")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/trades/${id}`, { method: "DELETE" });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const cols = (showSymbol ? 1 : 0) + 6;

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <th className="px-3 py-2 font-medium">Date</th>
            {showSymbol && <th className="px-3 py-2 font-medium">Symbol</th>}
            <th className="px-3 py-2 font-medium">Side</th>
            <th className="px-3 py-2 text-right font-medium">Qty</th>
            <th className="px-3 py-2 text-right font-medium">Price</th>
            <th className="px-3 py-2 text-right font-medium">Fee</th>
            <th className="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {trades.map((t) => {
            if (editingId === t.id) {
              return (
                <tr key={t.id} className="border-b border-border/60 bg-background/50">
                  <td colSpan={cols} className="px-3 py-2">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        save(t.id, e.currentTarget);
                      }}
                      className="flex flex-wrap items-end gap-2"
                    >
                      <label className="flex flex-col gap-0.5 text-[10px] text-muted">
                        Date
                        <input
                          name="tradeDatetime"
                          type="datetime-local"
                          defaultValue={t.tradeDatetime.slice(0, 16)}
                          required
                          className={inp}
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-muted">
                        Side
                        <select name="side" defaultValue={t.side} className={inp}>
                          <option value="BUY">BUY</option>
                          <option value="SELL">SELL</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-muted">
                        Qty (shares)
                        <input
                          name="quantity"
                          type="number"
                          step="any"
                          defaultValue={t.quantity}
                          required
                          className={`${inp} w-24`}
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-muted">
                        Price
                        <input
                          name="price"
                          type="number"
                          step="any"
                          defaultValue={t.price}
                          required
                          className={`${inp} w-24`}
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-muted">
                        Fee
                        <input
                          name="commission"
                          type="number"
                          step="any"
                          defaultValue={t.commission}
                          className={`${inp} w-20`}
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                      >
                        {busy ? "…" : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2 py-1.5 text-sm text-muted hover:text-foreground"
                      >
                        Cancel
                      </button>
                      {error && <span className="text-xs text-red-600">{error}</span>}
                    </form>
                  </td>
                </tr>
              );
            }
            return (
              <tr key={t.id} className="border-b border-border/60 last:border-0">
                <td className="px-3 py-2 tabular">{t.tradeDatetime.replace("T", " ")}</td>
                {showSymbol && (
                  <td className="px-3 py-2">
                    <Link
                      href={`/positions/${encodeURIComponent(t.symbol)}`}
                      className="font-medium hover:underline"
                    >
                      {t.symbol}
                    </Link>
                  </td>
                )}
                <td className="px-3 py-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                      t.side === "BUY" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                    }`}
                  >
                    {t.side}
                  </span>
                </td>
                <td className="px-3 py-2 text-right tabular">{formatQty(t.quantity)}</td>
                <td className="px-3 py-2 text-right tabular">{formatMoney(t.price, t.currency)}</td>
                <td className="px-3 py-2 text-right tabular">
                  {formatMoney(t.commission, t.currency)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button
                    onClick={() => {
                      setEditingId(t.id);
                      setError(null);
                    }}
                    className="rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => del(t.id)}
                    disabled={busy}
                    className="rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
