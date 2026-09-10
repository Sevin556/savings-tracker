"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function ExportTokenManager({ initialToken }: { initialToken: string | null }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(initialToken);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("https://your-app");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  async function generate() {
    setBusy(true);
    setCopied(false);
    try {
      const res = await fetch("/api/export-token", { method: "POST" });
      if (res.ok) {
        const data = (await res.json()) as { token: string };
        setToken(data.token);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!confirm("Revoke this token? Any client using it will stop working.")) return;
    setBusy(true);
    setCopied(false);
    try {
      const res = await fetch("/api/export-token", { method: "DELETE" });
      if (res.ok) {
        setToken(null);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (!token) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4">
        <p className="mb-3 text-sm text-muted">
          No API token yet. Generate one to let a headless client (e.g. Claude) read your
          export and read/log your calendar.
        </p>
        <button
          onClick={generate}
          disabled={busy}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-border/40 disabled:opacity-50"
        >
          {busy ? "Generating…" : "Generate token"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <div>
        <div className="mb-1 text-xs uppercase tracking-wide text-muted">Your API token</div>
        <div className="flex items-center gap-2">
          <input
            readOnly
            value={token}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full min-w-0 rounded-md border border-border bg-background px-2 py-1 font-mono text-xs outline-none"
          />
          <button
            onClick={copy}
            className="shrink-0 rounded-md border border-border px-2 py-1 text-xs hover:bg-border/40"
          >
            {copied ? "Copied ✓" : "Copy"}
          </button>
        </div>
      </div>

      <div>
        <div className="mb-1 text-xs uppercase tracking-wide text-muted">Usage</div>
        <pre className="overflow-x-auto rounded-md border border-border bg-background px-2 py-1.5 font-mono text-xs">
          {`curl -H "Authorization: Bearer ${token}" \\
  ${origin}/api/export

curl -H "Authorization: Bearer ${token}" \\
  ${origin}/api/calendar`}
        </pre>
      </div>

      <div className="flex gap-2">
        <button
          onClick={generate}
          disabled={busy}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-border/40 disabled:opacity-50"
        >
          {busy ? "…" : "Regenerate"}
        </button>
        <button
          onClick={revoke}
          disabled={busy}
          className="rounded-md border border-border px-3 py-1.5 text-sm text-red-600 hover:bg-red-500/10 disabled:opacity-50"
        >
          Revoke
        </button>
      </div>
    </div>
  );
}
