"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const inputCls =
  "rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-foreground";

export function AddTradeForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const payload = {
      symbol: String(fd.get("symbol") ?? ""),
      side: String(fd.get("side") ?? "BUY"),
      quantity: String(fd.get("quantity") ?? ""),
      price: String(fd.get("price") ?? ""),
      currency: String(fd.get("currency") ?? "USD"),
      commission: String(fd.get("commission") ?? "0"),
      tradeDatetime: String(fd.get("tradeDatetime") ?? ""),
      notes: String(fd.get("notes") ?? ""),
    };
    try {
      const res = await fetch("/api/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not add trade");
      (e.target as HTMLFormElement).reset();
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add trade");
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-border/40"
      >
        + Add trade manually
      </button>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3 lg:grid-cols-4"
    >
      <label className="flex flex-col gap-1 text-xs text-muted">
        Symbol
        <input name="symbol" required placeholder="AAPL" className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Side
        <select name="side" className={inputCls} defaultValue="BUY">
          <option value="BUY">BUY</option>
          <option value="SELL">SELL</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Quantity
        <input name="quantity" type="number" step="any" required className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Price
        <input name="price" type="number" step="any" required className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Currency
        <input name="currency" defaultValue="USD" className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Commission
        <input name="commission" type="number" step="any" defaultValue="0" className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Date &amp; time
        <input name="tradeDatetime" type="datetime-local" required className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Notes
        <input name="notes" placeholder="optional" className={inputCls} />
      </label>

      <div className="col-span-2 flex items-center gap-3 sm:col-span-3 lg:col-span-4">
        <button
          type="submit"
          disabled={loading}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {loading ? "Saving…" : "Save trade"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md px-3 py-2 text-sm text-muted hover:text-foreground"
        >
          Cancel
        </button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </form>
  );
}
