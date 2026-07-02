"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function PriceSymbolEditor({
  securityId,
  initial,
  placeholder,
}: {
  securityId: number;
  initial: string | null;
  placeholder: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch(`/api/securities/${securityId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceSymbol: value || null }),
      });
      if (res.ok) {
        setSaved(true);
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <input
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setSaved(false);
        }}
        placeholder={placeholder}
        className="w-28 rounded-md border border-border bg-surface px-2 py-1 text-sm outline-none focus:border-foreground"
      />
      <button
        onClick={save}
        disabled={saving}
        className="rounded-md border border-border px-2 py-1 text-xs hover:bg-border/40 disabled:opacity-50"
      >
        {saving ? "…" : saved ? "✓" : "Save"}
      </button>
    </div>
  );
}
