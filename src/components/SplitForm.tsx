"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const inputCls =
  "rounded-md border border-border bg-surface px-2 py-1.5 text-sm outline-none focus:border-foreground";

export function SplitForm({ symbol }: { symbol: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/splits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol,
          exDate: String(fd.get("exDate") ?? ""),
          numerator: String(fd.get("numerator") ?? ""),
          denominator: String(fd.get("denominator") ?? ""),
          note: String(fd.get("note") ?? ""),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not add split");
      (e.target as HTMLFormElement).reset();
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add split");
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-border/40"
      >
        + Add stock split
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-3">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Ex-date
        <input name="exDate" type="date" required className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Ratio (new : old)
        <span className="flex items-center gap-1">
          <input name="numerator" type="number" step="any" defaultValue="4" required className={`${inputCls} w-16`} />
          <span>:</span>
          <input name="denominator" type="number" step="any" defaultValue="1" required className={`${inputCls} w-16`} />
        </span>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Note
        <input name="note" placeholder="optional" className={inputCls} />
      </label>
      <button
        type="submit"
        disabled={loading}
        className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
      >
        {loading ? "Saving…" : "Save"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted hover:text-foreground">
        Cancel
      </button>
      {error && <span className="w-full text-sm text-red-600">{error}</span>}
      <p className="w-full text-xs text-muted">
        Forward split e.g. <span className="font-mono">4 : 1</span>; reverse split e.g.{" "}
        <span className="font-mono">1 : 10</span>. Trades before the ex-date are adjusted.
      </p>
    </form>
  );
}
