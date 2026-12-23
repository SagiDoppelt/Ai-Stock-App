"use client";
/**
 * Interactive price chart (TradingView Lightweight Charts, Apache-2.0).
 * Line or candlestick view, range selector, volume bars and SMA overlays.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "@/lib/types/market";
import { sma } from "@/lib/calc/indicators";

const RANGES = [
  { id: "1M", label: "חודש", days: 31 },
  { id: "3M", label: "3 חודשים", days: 92 },
  { id: "6M", label: "חצי שנה", days: 183 },
  { id: "1Y", label: "שנה", days: 366 },
  { id: "All", label: "הכול", days: 100000 },
] as const;

function toTime(date: string) {
  return (Date.parse(`${date}T00:00:00Z`) / 1000) as UTCTimestamp;
}

function cssVar(name: string, fallback: string) {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export function PriceChart({ candles, height = 360, defaultRange = "6M" }: { candles: Candle[]; height?: number; defaultRange?: (typeof RANGES)[number]["id"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>(defaultRange);
  const [mode, setMode] = useState<"candles" | "line">("candles");
  const [showSma, setShowSma] = useState(true);

  const hasOhlc = useMemo(() => candles.some((c) => c.open !== c.close || c.high !== c.low), [candles]);
  const effectiveMode = hasOhlc ? mode : "line";

  useEffect(() => {
    if (!ref.current || candles.length === 0) return;
    const up = cssVar("--color-up", "#22c55e");
    const down = cssVar("--color-down", "#ef4444");
    const text = cssVar("--color-muted", "#8a97b0");
    const grid = cssVar("--color-border", "#1e2a40");
    const chart = createChart(ref.current, {
      height,
      autoSize: true,
      localization: { locale: "he-IL" },
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: text, attributionLogo: true },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: grid },
      timeScale: { borderColor: grid },
      crosshair: { mode: 0 },
    });
    chartRef.current = chart;

    const all = candles;
    const cutoff = new Date(Date.now() - (RANGES.find((r) => r.id === range)?.days ?? 183) * 86400000).toISOString().slice(0, 10);
    const visible = all.filter((c) => c.date >= cutoff);
    const data = visible.length > 1 ? visible : all;

    if (effectiveMode === "candles") {
      const s = chart.addSeries(CandlestickSeries, { upColor: up, downColor: down, borderVisible: false, wickUpColor: up, wickDownColor: down });
      s.setData(data.map((c) => ({ time: toTime(c.date), open: c.open, high: c.high, low: c.low, close: c.close })));
    } else {
      const s = chart.addSeries(LineSeries, { color: cssVar("--color-accent", "#3b82f6"), lineWidth: 2 });
      s.setData(data.map((c) => ({ time: toTime(c.date), value: c.close })));
    }

    if (showSma) {
      const closes = all.map((c) => c.close);
      const overlay = (period: number, color: string) => {
        const vals = sma(closes, period);
        const pts = all
          .map((c, i) => ({ time: toTime(c.date), value: vals[i] }))
          .filter((p): p is { time: UTCTimestamp; value: number } => p.value != null && p.time >= toTime(data[0].date));
        if (pts.length) chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }).setData(pts);
      };
      overlay(50, "#f59e0b");
      overlay(200, "#a855f7");
    }

    if (data.some((c) => c.volume > 0)) {
      const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      vol.setData(
        data.map((c, i) => ({
          time: toTime(c.date),
          value: c.volume,
          color: (i > 0 ? c.close >= data[i - 1].close : c.close >= c.open) ? `${up}66` : `${down}66`,
        })),
      );
    }
    chart.timeScale().fitContent();
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [candles, range, effectiveMode, showSma, height]);

  if (candles.length === 0) return <p className="text-sm text-muted">אין היסטוריית מחירים זמינה.</p>;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <div className="inline-flex rounded-lg border border-border p-0.5" role="group" aria-label="טווח זמן">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              aria-pressed={range === r.id}
              className={`rounded-md px-2 py-1 ${range === r.id ? "bg-accent text-white" : "text-muted hover:text-text"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-lg border border-border p-0.5" role="group" aria-label="סוג גרף">
          <button
            type="button"
            onClick={() => setMode("candles")}
            disabled={!hasOhlc}
            title={hasOhlc ? undefined : "אין נתוני פתיחה/גבוה/נמוך/סגירה לסדרה הזו"}
            aria-pressed={effectiveMode === "candles"}
            className={`rounded-md px-2 py-1 disabled:opacity-40 ${effectiveMode === "candles" ? "bg-accent text-white" : "text-muted hover:text-text"}`}
          >
            נרות
          </button>
          <button
            type="button"
            onClick={() => setMode("line")}
            aria-pressed={effectiveMode === "line"}
            className={`rounded-md px-2 py-1 ${effectiveMode === "line" ? "bg-accent text-white" : "text-muted hover:text-text"}`}
          >
            קו
          </button>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted">
          <input type="checkbox" checked={showSma} onChange={(e) => setShowSma(e.target.checked)} className="accent-[var(--color-accent)]" />
          <span>
            SMA <span className="text-warn">50</span> / <span className="text-purple-400">200</span>
          </span>
        </label>
      </div>
      <div ref={ref} dir="ltr" style={{ height }} className="w-full" data-testid="price-chart" />
    </div>
  );
}
