// Dependency-free SVG/CSS charts. Server components, mobile-first.

export const PALETTE = [
  "#2563eb",
  "#16a34a",
  "#f59e0b",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#65a30d",
  "#ea580c",
  "#0d9488",
];

export function colorAt(i: number): string {
  return PALETTE[i % PALETTE.length];
}

export interface DonutSegment {
  label: string;
  pct: number; // 0..1 of total
  color: string;
}

/** SVG donut built from cumulative stroke-dasharray arcs. */
export function Donut({
  segments,
  size = 168,
  thickness = 24,
}: {
  segments: DonutSegment[];
  size?: number;
  thickness?: number;
}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0"
      role="img"
    >
      <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--border)"
          strokeWidth={thickness}
        />
        {segments.map((s, i) => {
          const dash = Math.max(0, s.pct) * c;
          const node = (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={thickness}
              strokeDasharray={`${dash} ${c - dash}`}
              strokeDashoffset={-acc * c}
            />
          );
          acc += Math.max(0, s.pct);
          return node;
        })}
      </g>
    </svg>
  );
}

export function Legend({
  items,
}: {
  items: { label: string; color: string; valueLabel: string }[];
}) {
  return (
    <ul className="space-y-1.5 text-sm">
      {items.map((it) => (
        <li key={it.label} className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-sm"
              style={{ background: it.color }}
            />
            <span className="truncate">{it.label}</span>
          </span>
          <span className="tabular shrink-0 text-muted">{it.valueLabel}</span>
        </li>
      ))}
    </ul>
  );
}

/** Simple responsive line chart (e.g. portfolio value over time). Colored green
 *  if the series ends above where it started, red otherwise. */
export function LineChart({
  points,
  height = 140,
}: {
  points: { value: number }[];
  height?: number;
}) {
  if (points.length < 2) return null;
  const width = 800;
  const pad = 6;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const n = points.length;
  const x = (i: number) => pad + (i / (n - 1)) * (width - 2 * pad);
  const y = (v: number) => pad + (1 - (v - min) / range) * (height - 2 * pad);
  const line = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)},${(height - pad).toFixed(1)} L${x(0).toFixed(
    1
  )},${(height - pad).toFixed(1)} Z`;
  const stroke = values[n - 1] >= values[0] ? "#16a34a" : "#dc2626";
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="w-full"
      style={{ height }}
      role="img"
    >
      <path d={area} fill={stroke} opacity={0.08} />
      <path
        d={line}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface BarItem {
  label: string;
  fill: number; // 0..1 width of the bar
  valueLabel: string;
  color?: string;
  positive?: boolean; // for signed bars (green/red); overrides color
}

/** Labeled horizontal bars. `fill` is the fraction of the track to fill. */
export function BarList({ items }: { items: BarItem[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((it) => {
        const color =
          it.positive == null ? it.color ?? "#2563eb" : it.positive ? "#16a34a" : "#dc2626";
        return (
          <li key={it.label} className="text-sm">
            <div className="flex justify-between gap-2">
              <span className="truncate font-medium">{it.label}</span>
              <span className="tabular text-muted">{it.valueLabel}</span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded bg-border/60">
              <div
                className="h-full rounded"
                style={{ width: `${Math.min(Math.max(it.fill, 0), 1) * 100}%`, background: color }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
