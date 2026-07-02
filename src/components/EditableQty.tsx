"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatQty } from "@/lib/money";

/** Inline-editable share count for a position in the dashboard table. */
export function EditableQty({ symbol, quantity }: { symbol: string; quantity: number }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(quantity));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(false);
    try {
      const res = await fetch(`/api/positions/${encodeURIComponent(symbol)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity: val }),
      });
      if (!res.ok) throw new Error();
      setEditing(false);
      router.refresh();
    } catch {
      setErr(true);
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setVal(String(quantity));
          setEditing(true);
        }}
        title="Click to edit quantity"
        className="group inline-flex items-center gap-1 tabular hover:text-blue-600"
      >
        {formatQty(quantity)}
        <span className="text-[10px] text-muted group-hover:text-blue-600">✎</span>
      </button>
    );
  }

  return (
    <form onSubmit={save} className="inline-flex items-center gap-1">
      <input
        autoFocus
        type="number"
        step="any"
        min="0"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        className={`w-20 rounded border px-1.5 py-0.5 text-right text-sm outline-none ${
          err ? "border-red-500" : "border-border focus:border-foreground"
        }`}
      />
      <button type="submit" disabled={busy} className="text-sm text-green-600 disabled:opacity-50" title="Save">
        ✓
      </button>
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="text-sm text-muted hover:text-foreground"
        title="Cancel"
      >
        ✕
      </button>
    </form>
  );
}
