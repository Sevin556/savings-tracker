"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const inputCls =
  "rounded-md border border-border bg-surface px-2 py-1.5 text-sm outline-none focus:border-foreground";

const CATEGORIES = ["earnings", "fed", "economic", "dividend", "other"];

export function CalendarEventForm() {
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
      const res = await fetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventDate: String(fd.get("eventDate") ?? ""),
          title: String(fd.get("title") ?? ""),
          category: String(fd.get("category") ?? "") || null,
          symbol: String(fd.get("symbol") ?? "") || null,
          notes: String(fd.get("notes") ?? "") || null,
          source: String(fd.get("source") ?? "") || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not add event");
      (e.target as HTMLFormElement).reset();
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add event");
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
        + Add event
      </button>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-3"
    >
      <label className="flex flex-col gap-1 text-xs text-muted">
        Date
        <input name="eventDate" type="date" required className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Title
        <input
          name="title"
          placeholder="e.g. AAPL Q3 earnings"
          required
          className={`${inputCls} w-56`}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Category
        <select name="category" defaultValue="" className={inputCls}>
          <option value="">—</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Symbol
        <input name="symbol" placeholder="optional" className={`${inputCls} w-20`} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Source
        <input name="source" placeholder="optional URL" className={`${inputCls} w-40`} />
      </label>
      <label className="flex w-full flex-col gap-1 text-xs text-muted">
        Notes
        <textarea name="notes" placeholder="optional" rows={2} className={inputCls} />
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
    </form>
  );
}
