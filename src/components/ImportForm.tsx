"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface Summary {
  warnings: string[];
  format: string;
  total: number;
  added: number;
  duplicates: number;
  skipped: number;
}

export function ImportForm() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError("Choose a CSV file first.");
      return;
    }
    setLoading(true);
    setError(null);
    setSummary(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Import failed");
      setSummary(data);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="block w-full cursor-pointer rounded-md border border-border bg-surface text-sm file:mr-3 file:border-0 file:bg-primary file:px-4 file:py-2 file:text-primary-foreground"
      />
      <button
        type="submit"
        disabled={loading}
        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
      >
        {loading ? "Importing…" : "Import CSV"}
      </button>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {summary && (
        <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          Imported from <strong>{summary.format}</strong> file: {summary.added} added,{" "}
          {summary.duplicates} duplicate(s) skipped, {summary.skipped} non-trade row(s)
          ignored.
          {summary.warnings.length > 0 && (
            <div className="mt-3 rounded-md bg-amber-50 p-3 text-amber-950">
              <strong>Import notices</strong>
              <ul className="list-disc pl-5">
                {summary.warnings.map(message => <li key={message}>{message}</li>)}
              </ul>
              {summary.warnings.some(message => /\bsplit\b/i.test(message)) && (
                <p>Check the split history on the position page. If the split is missing, confirm its effective date with your broker before adding it.</p>
              )}
            </div>
          )}
        </div>
      )}
    </form>
  );
}
