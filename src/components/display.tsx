import { formatPct, formatSignedMoney } from "@/lib/money";

function dirOf(v: number | null | undefined): number {
  if (v == null) return 0;
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

export function pnlColor(v: number | null | undefined): string {
  const d = dirOf(v);
  if (d > 0) return "text-green-600";
  if (d < 0) return "text-red-600";
  return "text-muted";
}

/** Signed P/L amount with a direction arrow + color, plus optional %. */
export function Pnl({
  value,
  currency,
  pct,
}: {
  value: number | null | undefined;
  currency: string;
  pct?: number | null;
}) {
  if (value == null) return <span className="text-muted">—</span>;
  const d = dirOf(value);
  const arrow = d > 0 ? "▲" : d < 0 ? "▼" : "";
  return (
    <span className={`tabular font-medium ${pnlColor(value)}`}>
      {arrow && <span className="mr-0.5 align-middle text-[0.7em]">{arrow}</span>}
      {formatSignedMoney(value, currency)}
      {pct != null && <span className="ml-1 text-xs opacity-80">({formatPct(pct)})</span>}
    </span>
  );
}

/** Bold colored pill for at-a-glance up/down — direction arrow + magnitude %. */
export function PctPill({ pct }: { pct: number | null | undefined }) {
  if (pct == null) return <span className="text-xs text-muted">—</span>;
  const up = pct > 0;
  const down = pct < 0;
  const cls = up
    ? "bg-green-100 text-green-700"
    : down
      ? "bg-red-100 text-red-700"
      : "bg-border/60 text-muted";
  const arrow = up ? "▲" : down ? "▼" : "•";
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold tabular ${cls}`}
    >
      <span className="text-[0.7em]">{arrow}</span>
      {Math.abs(pct * 100).toFixed(2)}%
    </span>
  );
}

/** Left-border accent class reflecting up/down direction (use with border-l-4). */
export function accentBorder(v: number | null | undefined): string {
  const d = dirOf(v);
  if (d > 0) return "border-l-green-500";
  if (d < 0) return "border-l-red-500";
  return "border-l-transparent";
}
