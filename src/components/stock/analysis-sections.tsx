/**
 * Reusable analysis sections used by the Stock Details, Fundamental and
 * Technical pages. All take a StockReport (computed server-side).
 */
import type { StockReport } from "@/lib/services/stock-service";
import { Badge, Card, CardHeader, DataFreshness, EmptyState, ErrorState, Stat, cx } from "@/components/ui/primitives";
import { BarChart, LineChart } from "@/components/charts/svg-charts";
import { PriceChart } from "@/components/charts/price-chart";
import { fmtCompact, fmtDate, fmtMoney, fmtNumber, fmtPct } from "@/lib/format";
import { margin, yoySeries } from "@/lib/calc/fundamentals";
import { cci, macd, rsi } from "@/lib/calc/indicators";

const SIGNAL_LABELS: Record<string, string> = { bullish: "חיובי", bearish: "שלילי", neutral: "ניטרלי", unavailable: "לא זמין" };
const TREND_LABELS: Record<string, string> = { rising: "עולה", falling: "יורדת", flat: "יציבה", unavailable: "לא זמין" };
const PRESSURE_LABELS: Record<string, string> = {
  "accumulation (estimated)": "צבירה (הערכה)",
  "distribution (estimated)": "פיזור (הערכה)",
  "balanced (estimated)": "מאוזן (הערכה)",
  unavailable: "לא זמין",
};

const NOT_FROM_PROVIDER = "לא זמין: ספק הנתונים לא מחזיר את הערך הזה עבור החברה.";
const NEEDS_HISTORY = "החישוב כאן מבוסס על היסטוריית מחירים יומית.";

/** A stat that explains itself when the value is missing. */
function MetricStat({ label, value, text, hint, missing }: { label: string; value: number | null | undefined; text: string; hint?: string; missing: string }) {
  return <Stat label={label} value={text} hint={value == null ? missing : hint} />;
}

export function PriceSection({ r }: { r: StockReport }) {
  return (
    <Card>
      <CardHeader title="גרף מחיר" subtitle="נרות יומיים עם ממוצעים נעים 50/200 ונפח מסחר." action={<DataFreshness meta={r.quote.data?.meta} />} />
      {r.candles.error ? <ErrorState title="היסטוריית המחירים לא זמינה" message={r.candles.error} /> : <PriceChart candles={r.candles.data} />}
    </Card>
  );
}

export function KeyMetricsSection({ r }: { r: StockReport }) {
  const m = r.metrics.data;
  const missing = r.metrics.error ?? NOT_FROM_PROVIDER;
  return (
    <Card>
      <CardHeader title="נתונים פיננסיים מרכזיים" subtitle="TTM = שנים-עשר החודשים האחרונים. ערכים עתידיים מבוססים על הערכות קונצנזוס של אנליסטים." action={<DataFreshness meta={m?.meta} />} />
      {r.metrics.error ? <ErrorState message={r.metrics.error} /> : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <MetricStat label="שווי שוק" value={r.profile.data?.marketCap} text={fmtCompact(r.profile.data?.marketCap)} missing={r.profile.error ?? NOT_FROM_PROVIDER} />
        <MetricStat label="מכפיל רווח עתידי" value={m?.forwardPE} text={fmtNumber(m?.forwardPE, 1)} hint="מחיר ÷ תחזית הרווח למניה" missing={missing} />
        <MetricStat label="מכפיל רווח היסטורי" value={m?.trailingPE} text={fmtNumber(m?.trailingPE, 1)} missing={missing} />
        <MetricStat label="חוב / הון" value={m?.debtToEquity} text={fmtNumber(m?.debtToEquity)} missing={missing} />
        <MetricStat label="מרווח תפעולי" value={m?.operatingMargin} text={fmtPct(m?.operatingMargin)} missing={missing} />
        <MetricStat label="צמיחת הכנסות (TTM)" value={m?.revenueGrowthTTM} text={fmtPct(m?.revenueGrowthTTM)} missing={missing} />
        <MetricStat label="צמיחת EPS‏ (TTM)" value={m?.epsGrowthTTM} text={fmtPct(m?.epsGrowthTTM)} missing={missing} />
        <MetricStat label="בטא" value={m?.beta} text={fmtNumber(m?.beta)} missing={missing} />
      </div>
    </Card>
  );
}

export function GrowthSection({ r }: { r: StockReport }) {
  const f = r.forward;
  const h = r.historical;
  return (
    <Card>
      <CardHeader title="צמיחה: היסטוריה מול תחזיות" subtitle="כל נתון מסומן לפי הבסיס שלו, כדי שתחזיות לא יתערבבו עם תוצאות מדווחות." />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center gap-2">
            <Badge>היסטורי (מדווח)</Badge>
            <span className="text-xs text-muted">{h.years ? `צמיחה שנתית ממוצעת ל-${h.years} שנים` : "אין מספיק היסטוריה"}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="צמיחת הכנסות שנתית" value={fmtPct(h.revenueCagr)} />
            <Stat label="צמיחת EPS שנתית" value={fmtPct(h.epsCagr)} />
          </div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center gap-2">
            <Badge tone={f.basis === "unavailable" ? "warn" : "accent"}>{f.basis === "unavailable" ? "אין תחזית" : "תחזית (הערכות אנליסטים)"}</Badge>
            <span className="text-xs text-muted">{f.horizonYears ? `${f.baseYear}→${(f.baseYear ?? 0) + f.horizonYears}` : ""}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="צמיחת הכנסות שנתית" value={fmtPct(f.revenueCagr)} />
            <Stat label="צמיחת EPS שנתית" value={fmtPct(f.epsCagr)} />
          </div>
          <p className="mt-2 text-[11px] text-muted">{r.estimates.error ? `תחזיות אנליסטים: ${r.estimates.error}` : f.note}</p>
        </div>
      </div>
      {r.estimates.data.length ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-start text-muted">
              <tr>
                <th className="py-1">שנת כספים (הערכה)</th>
                <th className="py-1 text-end">הכנסות (ממוצע)</th>
                <th className="py-1 text-end">EPS (ממוצע)</th>
                <th className="py-1 text-end">אנליסטים</th>
              </tr>
            </thead>
            <tbody>
              {r.estimates.data.map((e) => (
                <tr key={e.fiscalYear} className="border-t border-border">
                  <td className="py-1">FY{e.fiscalYear}E</td>
                  <td className="tabular py-1 text-end">{fmtCompact(e.revenueAvg)}</td>
                  <td className="tabular py-1 text-end">{fmtMoney(e.epsAvg)}</td>
                  <td className="tabular py-1 text-end">{e.numberOfAnalysts ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Card>
  );
}

export function StatementsSection({ r }: { r: StockReport }) {
  const st = r.annual.data;
  if (r.annual.error) return <Card><CardHeader title="דוחות כספיים" /><ErrorState message={r.annual.error} /></Card>;
  if (!st || !st.income.length) return <Card><CardHeader title="דוחות כספיים" /><EmptyState title="אין דוחות כספיים זמינים" description="לא נמצא דוח שנתי מסוג 10-K. חברות זרות, כמו TSM, מגישות דוח בפורמט אחר שהספק לא מפענח." /></Card>;
  const inc = st.income;
  const debtByPeriod = new Map(st.balance.map((b) => [b.period, b.totalDebt]));
  const fcfByPeriod = new Map(st.cashFlow.map((c) => [c.period, c.freeCashFlow]));
  const revYoy = yoySeries(inc.map((i) => i.revenue));
  return (
    <Card>
      <CardHeader title="דוחות כספיים (שנתיים, מדווחים)" subtitle="ערך שמסומן כלא זמין לא מופיע כשורה נפרדת בדוח שהחברה הגישה. סך החוב הוא חוב פיננסי, ובחלק מהחברות הוא לא כולל חכירות." action={<DataFreshness meta={st.meta} />} />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <BarChart title="הכנסות" data={inc.map((i) => ({ label: i.period, value: i.revenue }))} format={(v) => fmtCompact(v)} />
        <BarChart title="רווח נקי" data={inc.map((i) => ({ label: i.period, value: i.netIncome }))} format={(v) => fmtCompact(v)} />
        <BarChart title="רווח למניה (מדולל)" data={inc.map((i) => ({ label: i.period, value: i.eps }))} format={(v) => fmtMoney(v)} />
        <BarChart title="מרווח תפעולי" data={inc.map((i) => ({ label: i.period, value: margin(i.operatingIncome, i.revenue) }))} format={(v) => fmtPct(v)} />
        <BarChart title="תזרים מזומנים חופשי" data={inc.map((i) => ({ label: i.period, value: fcfByPeriod.get(i.period) ?? null }))} format={(v) => fmtCompact(v)} />
        <BarChart title="סך החוב" data={inc.map((i) => ({ label: i.period, value: debtByPeriod.get(i.period) ?? null }))} format={(v) => fmtCompact(v)} />
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer text-xs text-muted hover:text-text">הצגת טבלאות הדוחות</summary>
        <StatementTable
          title="דוח רווח והפסד"
          periods={inc.map((i) => i.period)}
          rows={[
            ["הכנסות", inc.map((i) => fmtCompact(i.revenue))],
            ["שינוי בהכנסות משנה קודמת", revYoy.map((v) => fmtPct(v))],
            ["רווח גולמי", inc.map((i) => fmtCompact(i.grossProfit))],
            ["רווח תפעולי", inc.map((i) => fmtCompact(i.operatingIncome))],
            ["רווח נקי", inc.map((i) => fmtCompact(i.netIncome))],
            ["רווח למניה", inc.map((i) => fmtMoney(i.eps))],
          ]}
        />
        {st.balance.length ? (
          <StatementTable
            title="מאזן"
            periods={st.balance.map((b) => b.period)}
            rows={[
              ["סך הנכסים", st.balance.map((b) => fmtCompact(b.totalAssets))],
              ["סך ההתחייבויות", st.balance.map((b) => fmtCompact(b.totalLiabilities))],
              ["הון עצמי", st.balance.map((b) => fmtCompact(b.totalEquity))],
              ["סך החוב", st.balance.map((b) => fmtCompact(b.totalDebt))],
              ["מזומנים", st.balance.map((b) => fmtCompact(b.cash))],
            ]}
          />
        ) : null}
        {st.cashFlow.length ? (
          <StatementTable
            title="דוח תזרים מזומנים"
            periods={st.cashFlow.map((c) => c.period)}
            rows={[
              ["תזרים מפעילות שוטפת", st.cashFlow.map((c) => fmtCompact(c.operatingCashFlow))],
              ["השקעות הוניות", st.cashFlow.map((c) => fmtCompact(c.capitalExpenditure))],
              ["תזרים מזומנים חופשי", st.cashFlow.map((c) => fmtCompact(c.freeCashFlow))],
            ]}
          />
        ) : null}
      </details>
    </Card>
  );
}

function StatementTable({ title, periods, rows }: { title: string; periods: string[]; rows: [string, string[]][] }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <h4 className="mb-1 text-xs font-semibold">{title}</h4>
      <table className="w-full text-xs">
        <thead className="text-muted">
          <tr>
            <th className="py-1 text-start">דולר</th>
            {periods.map((p) => (
              <th key={p} className="py-1 text-end">
                {p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, vals]) => (
            <tr key={label} className="border-t border-border">
              <td className="py-1 text-muted">{label}</td>
              {vals.map((v, i) => (
                <td key={i} className="tabular py-1 text-end">
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SegmentsSection({ r }: { r: StockReport }) {
  const seg = r.segments.data;
  return (
    <Card>
      <CardHeader
        title="מגזרי פעילות"
        subtitle="הכנסות לפי מגזר מתוך הדיווחים של החברה (10-K), דרך ספק הנתונים. מנועי הצמיחה נגזרים ממגמות המגזרים. תחזית ההנהלה דורשת את מסמכי המקור."
        action={<DataFreshness meta={seg?.meta} />}
      />
      {r.segments.error ? <ErrorState title="נתוני המגזרים לא זמינים" message={r.segments.error} /> : null}
      {!r.segments.error && (!seg || !seg.segments.length) ? (
        <EmptyState title="אין פילוח לפי מגזרים" description="ייתכן שהחברה מדווחת על מגזר אחד בלבד, או שלספק אין נתוני מגזרים עבורה." />
      ) : null}
      {seg && seg.segments.length ? <SegmentTable seg={seg} /> : null}
      <FilingsList r={r} />
    </Card>
  );
}

function SegmentTable({ seg }: { seg: NonNullable<StockReport["segments"]["data"]> }) {
  const periods = [...new Set(seg.segments.flatMap((s) => s.values.map((v) => v.period)))].sort();
  const lastP = periods.at(-1);
  const prevP = periods.at(-2);
  const firstP = periods[0];
  const totalLast = seg.segments.reduce((a, s) => a + (s.values.find((v) => v.period === lastP)?.revenue ?? 0), 0);
  const rows = seg.segments
    .map((s) => {
      const lastV = s.values.find((v) => v.period === lastP)?.revenue ?? null;
      const prevV = s.values.find((v) => v.period === prevP)?.revenue ?? null;
      const firstV = s.values.find((v) => v.period === firstP)?.revenue ?? null;
      const yoy = lastV != null && prevV ? lastV / prevV - 1 : null;
      const years = periods.length - 1;
      const cagr = lastV && firstV && years > 0 && lastV > 0 && firstV > 0 ? Math.pow(lastV / firstV, 1 / years) - 1 : null;
      return { name: s.segment, lastV, share: lastV != null && totalLast ? lastV / totalLast : null, yoy, cagr };
    })
    .sort((a, b) => (b.lastV ?? 0) - (a.lastV ?? 0));
  const drivers = rows.filter((x) => (x.yoy ?? 0) > 0.1 && (x.share ?? 0) > 0.1);
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-start text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th className="py-1.5">מגזר</th>
              <th className="py-1.5 text-end">הכנסות {lastP}</th>
              <th className="py-1.5 text-end">חלק</th>
              <th className="py-1.5 text-end">שינוי שנתי</th>
              <th className="py-1.5 text-end">צמיחה שנתית ממוצעת {firstP}–{lastP}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.name} className="border-t border-border">
                <td className="py-1.5">{x.name}</td>
                <td className="tabular py-1.5 text-end">{fmtCompact(x.lastV)}</td>
                <td className="py-1.5 text-end">
                  <div className="flex items-center justify-end gap-2">
                    <div className="hidden h-1.5 w-16 overflow-hidden rounded bg-surface-2 sm:block" aria-hidden>
                      <div className="h-full bg-accent" style={{ width: `${(x.share ?? 0) * 100}%` }} />
                    </div>
                    <span className="tabular">{fmtPct(x.share)}</span>
                  </div>
                </td>
                <td className={cx("tabular py-1.5 text-end", (x.yoy ?? 0) >= 0 ? "text-up" : "text-down")}>{fmtPct(x.yoy, 1, true)}</td>
                <td className="tabular py-1.5 text-end">{fmtPct(x.cagr, 1, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">
        <span className="font-medium text-text">מנועי צמיחה (כלל: מגזר שמהווה לפחות 10% מההכנסות וצומח ביותר מ-10% בשנה): </span>
        {drivers.length ? drivers.map((d) => d.name).join(", ") : "אף מגזר לא עומד בכלל בשנה האחרונה."}
      </p>
    </>
  );
}

function FilingsList({ r }: { r: StockReport }) {
  return (
    <div className="mt-4">
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">מסמכי מקור (SEC EDGAR)</h4>
      {r.filings.error ? <p className="text-xs text-muted">{r.filings.error}</p> : null}
      {!r.filings.error && !r.filings.data.length ? <p className="text-xs text-muted">לא נמצאו דיווחים אחרונים.</p> : null}
      <ul className="space-y-1 text-xs">
        {r.filings.data.slice(0, 8).map((f) => (
          <li key={f.url}>
            <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
              {f.form} · הוגש ב-{fmtDate(f.filedAt)}
            </a>
            {f.description ? <span className="text-muted"> — {f.description}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function NeedsHistory({ title, error }: { title: string; error: string }) {
  return (
    <Card>
      <CardHeader title={title} />
      <ErrorState message={`${NEEDS_HISTORY} ${error}`} />
    </Card>
  );
}

export function TechnicalSection({ r }: { r: StockReport }) {
  if (r.candles.error) return <NeedsHistory title="מדדים טכניים" error={r.candles.error} />;
  const c = r.candles.data.slice(-260);
  const closes = c.map((x) => x.close);
  const r14 = rsi(closes).slice(-130);
  const m = macd(closes);
  const cc = cci(c.map((x) => x.high), c.map((x) => x.low), closes).slice(-130);
  const signalTone = (s: string) => (s === "bullish" ? "up" : s === "bearish" ? "down" : s === "neutral" ? "neutral" : "warn") as "up" | "down" | "neutral" | "warn";
  return (
    <Card>
      <CardHeader title="מדדים טכניים" subtitle="מחושבים בקוד ממחירי הסגירה היומיים. הפרשנות לפי כללי ספר הלימוד, לא תחזית." />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {r.indicators.map((i) => (
          <div key={i.name} className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">{i.name}</span>
              <Badge tone={signalTone(i.signal)}>{SIGNAL_LABELS[i.signal] ?? i.signal}</Badge>
            </div>
            <p className="tabular mt-1 text-xl font-semibold">{fmtNumber(i.value, 2)}</p>
            <p className="mt-1 text-[11px] text-muted">{i.interpretation}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <LineChart title="RSI (14)" series={[{ name: "RSI", values: r14, className: "stroke-accent" }]} guides={[{ value: 70, label: "70" }, { value: 30, label: "30" }]} />
        <LineChart
          title="MACD (12,26,9)"
          series={[
            { name: "MACD", values: m.macd.slice(-130), className: "stroke-accent" },
            { name: "קו אות", values: m.signal.slice(-130), className: "stroke-warn" },
          ]}
          guides={[{ value: 0, label: "0" }]}
        />
        <LineChart title="CCI (20)" series={[{ name: "CCI", values: cc, className: "stroke-accent" }]} guides={[{ value: 100, label: "+100" }, { value: -100, label: "-100" }]} />
      </div>
    </Card>
  );
}

export function PatternsSection({ r }: { r: StockReport }) {
  if (r.candles.error) return <NeedsHistory title="תבניות גרף" error={r.candles.error} />;
  return (
    <Card>
      <CardHeader title="תבניות גרף" subtitle="תבנית מסומנת כמזוהה רק כשכל הקריטריונים המתועדים מתקיימים." />
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {r.patterns.map((p) => (
          <div key={p.id} className={cx("rounded-lg border p-3", p.detected ? "border-accent/40 bg-accent/5" : "border-border")}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{p.name}</span>
              <Badge tone={p.detected ? "accent" : "neutral"}>{p.detected ? "זוהתה" : "לא זוהתה"}</Badge>
            </div>
            <p className="mt-1 text-xs">{p.details}</p>
            <p className="mt-1 text-[11px] text-muted">קריטריונים: {p.criteria}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function VolumeSection({ r }: { r: StockReport }) {
  if (r.candles.error) return <NeedsHistory title="ניתוח נפח מסחר" error={r.candles.error} />;
  const v = r.volume;
  return (
    <Card>
      <CardHeader title="ניתוח נפח מסחר" subtitle="הלחץ הוא הערכה לפי כיוון המחיר היומי והנפח, ולא מדידה של פקודות קנייה ומכירה בפועל." />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="נפח אחרון" value={fmtCompact(v.latestVolume, "")} />
        <Stat label="ממוצע 20 יום" value={fmtCompact(v.avgVolume20, "")} />
        <Stat label="ממוצע 50 יום" value={fmtCompact(v.avgVolume50, "")} />
        <Stat label="נפח יחסי" value={v.relativeVolume != null ? `פי ${fmtNumber(v.relativeVolume)}` : "—"} />
        <Stat label="מגמת נפח (20 יום)" value={TREND_LABELS[v.volumeTrend] ?? v.volumeTrend} />
        <Stat label="נפח עליות/ירידות" value={fmtNumber(v.upDownVolumeRatio)} hint={PRESSURE_LABELS[v.pressureEstimate] ?? v.pressureEstimate} />
      </div>
    </Card>
  );
}
