/**
 * Lightweight server-rendered SVG charts (no client JS): sparklines, bar
 * charts and indicator line charts. Hover titles provide exact values.
 */
import { cx } from "@/components/ui/primitives";

export function Sparkline({ values, className, width = 120, height = 36 }: { values: number[]; className?: string; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-[11px] text-muted">אין נתוני מגמה</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - ((v - min) / range) * (height - 4) - 2}`);
  const up = values.at(-1)! >= values[0];
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={cx("overflow-visible", className)} width={width} height={height} role="img" aria-label={`מגמה ${up ? "עולה" : "יורדת"}`}>
      <polyline fill="none" strokeWidth={1.75} className={up ? "stroke-up" : "stroke-down"} points={pts.join(" ")} />
    </svg>
  );
}

export interface BarDatum {
  label: string;
  value: number | null;
}

export function BarChart({
  data,
  format,
  height = 140,
  title,
}: {
  data: BarDatum[];
  format: (v: number) => string;
  height?: number;
  title: string;
}) {
  const vals = data.map((d) => d.value).filter((v): v is number => v != null);
  if (!vals.length) return <p className="text-xs text-muted">אין נתונים עבור {title}.</p>;
  const max = Math.max(0, ...vals);
  const min = Math.min(0, ...vals);
  const range = max - min || 1;
  const zeroY = (max / range) * height;
  const w = 100 / data.length;
  return (
    <figure dir="ltr">
      <figcaption className="mb-1 text-xs font-medium text-muted">{title}</figcaption>
      <svg viewBox={`0 0 100 ${height + 18}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label={title}>
        <line x1={0} x2={100} y1={zeroY} y2={zeroY} className="stroke-border" strokeWidth={0.3} />
        {data.map((d, i) => {
          if (d.value == null) return null;
          const h = (Math.abs(d.value) / range) * height;
          const y = d.value >= 0 ? zeroY - h : zeroY;
          return (
            <g key={d.label}>
              <title>{`${d.label}: ${format(d.value)}`}</title>
              <rect x={i * w + w * 0.18} y={y} width={w * 0.64} height={Math.max(h, 0.5)} rx={0.6} className={d.value >= 0 ? "fill-accent" : "fill-down"} />
            </g>
          );
        })}
      </svg>
      <div className="flex text-[10px] text-muted">
        {data.map((d) => (
          <div key={d.label} className="tabular truncate text-center" style={{ width: `${w}%` }} title={d.value != null ? format(d.value) : "לא זמין"}>
            {d.label}
            <div className="text-text">{d.value != null ? format(d.value) : "לא זמין"}</div>
          </div>
        ))}
      </div>
    </figure>
  );
}

export function LineChart({
  series,
  height = 110,
  guides = [],
  title,
}: {
  series: { name: string; values: (number | null)[]; className: string }[];
  height?: number;
  guides?: { value: number; label: string }[];
  title: string;
}) {
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  if (!all.length) return <p className="text-xs text-muted">אין מספיק נתונים עבור {title}.</p>;
  const gv = guides.map((g) => g.value);
  const min = Math.min(...all, ...gv);
  const max = Math.max(...all, ...gv);
  const range = max - min || 1;
  const n = Math.max(...series.map((s) => s.values.length));
  const y = (v: number) => height - ((v - min) / range) * (height - 6) - 3;
  return (
    <figure dir="ltr">
      <figcaption className="mb-1 flex flex-wrap items-center gap-3 text-xs text-muted">
        <span className="font-medium">{title}</span>
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1">
            <svg width="12" height="4" aria-hidden>
              <line x1="0" x2="12" y1="2" y2="2" strokeWidth="2" className={s.className} />
            </svg>
            {s.name}
          </span>
        ))}
      </figcaption>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="h-28 w-full" role="img" aria-label={title}>
        {guides.map((g) => (
          <g key={g.label}>
            <line x1={0} x2={100} y1={y(g.value)} y2={y(g.value)} className="stroke-muted" strokeDasharray="1 1" strokeWidth={0.3} />
          </g>
        ))}
        {series.map((s) => {
          const pts: string[] = [];
          s.values.forEach((v, i) => {
            if (v != null) pts.push(`${(i / (n - 1)) * 100},${y(v)}`);
          });
          return <polyline key={s.name} fill="none" strokeWidth={0.6} vectorEffect="non-scaling-stroke" className={s.className} points={pts.join(" ")} />;
        })}
      </svg>
    </figure>
  );
}
