/** Display formatting helpers (shared by server and client components). */

/**
 * Wrap a number string in Unicode left-to-right isolate marks so that signs, percent
 * symbols and currency stay in the right order inside the right-to-left (Hebrew) UI.
 */
export function ltr(s: string): string {
  return `\u2066${s}\u2069`;
}

export function fmtNumber(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return ltr(v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }));
}

export function fmtMoney(v: number | null | undefined, digits = 2, currency = "USD"): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return ltr(v.toLocaleString("en-US", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }));
}

/** Compact large values: 1.2T, 345.6B, 12.3M. */
export function fmtCompact(v: number | null | undefined, prefix = "$"): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  const units: [number, string][] = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (const [n, u] of units) if (abs >= n) return ltr(`${sign}${prefix}${(abs / n).toFixed(abs / n >= 100 ? 0 : 1)}${u}`);
  return ltr(`${sign}${prefix}${abs.toFixed(0)}`);
}

/** Fraction -> percent string (0.123 -> "12.3%"). */
export function fmtPct(v: number | null | undefined, digits = 1, signed = false): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const s = (v * 100).toFixed(digits);
  return ltr(`${signed && v > 0 ? "+" : ""}${s}%`);
}

/** Value already in percent units (1.23 -> "+1.23%"). */
export function fmtChangePct(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return ltr(`${v > 0 ? "+" : ""}${v.toFixed(digits)}%`);
}

export function fmtSigned(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return ltr(`${v > 0 ? "+" : ""}${v.toFixed(digits)}`);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("he-IL", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  // A plain date has no time of day; converting it to New York time would show the day before.
  if (iso.length === 10) return fmtDate(iso);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    d.toLocaleString("he-IL", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/New_York" }) + " (שעון ניו יורק)"
  );
}

export function changeTone(v: number | null | undefined): "up" | "down" | "flat" {
  if (v == null || !Number.isFinite(v) || Math.abs(v) < 1e-9) return "flat";
  return v > 0 ? "up" : "down";
}
