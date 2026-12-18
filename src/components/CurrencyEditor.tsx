"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshButton } from "./RefreshButton";

export function CurrencyEditor({ id, current }: { id: number; current: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  async function save() {
    setStatus("saving");
    try {
      const response = await fetch(`/api/securities/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currencyOverride: value || null }),
      });
      if (!response.ok) throw new Error();
      setStatus("saved");
      router.refresh();
    } catch {
      setStatus("error");
    }
  }

  return (
    <section className="space-y-2 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="position-currency" className="font-semibold">Position currency</label>
        <select id="position-currency" value={value} disabled={status === "saving"}
          onChange={event => { setValue(event.target.value); setStatus("idle"); }}
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm">
          <option value="">Use original currencies</option>
          <option value="EUR">EUR · Euro</option>
          <option value="USD">USD · US dollar</option>
        </select>
        <button type="button" onClick={save} disabled={status === "saving" || value === (current ?? "")}
          className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">
          {status === "saving" ? "Saving…" : "Save currency"}
        </button>
      </div>
      <p className="text-sm text-muted">Applies to all past and future trades for this position. Prices and fees keep their numeric values. No exchange rate is applied.</p>
      {status === "error" && <p role="alert">Couldn’t save the currency. Try again.</p>}
      {status === "saved" && <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
        Currency saved. Refresh prices to get a new quote. <RefreshButton />
      </div>}
    </section>
  );
}
