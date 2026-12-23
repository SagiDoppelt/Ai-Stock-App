import "server-only";
/**
 * Market report generator. Independent of any scheduler: call
 * `generateMarketReport()` from a cron route (Vercel Cron, Cloud Scheduler)
 * or from the UI. All sections are built from provider data with
 * deterministic code; the optional AI narrative is written from those
 * sections only.
 */
import { getIndices, getMarketNews, getOpportunities, getUpcomingEarnings, sectorMoves } from "@/lib/services/market-service";
import { getAI } from "@/lib/ai/provider";
import { marketStatus, nextTradingDay, type ReportKind } from "@/lib/market/calendar";
import type { NewsCategory } from "@/lib/types/market";

export interface ReportContent {
  kind: ReportKind;
  marketDate: string;
  generatedAt: string;
  isDemo: boolean;
  dataMode: string;
  indices: { name: string; price: number; changePercent: number; source: string; freshness: string }[];
  sectors: { sector: string; avgChange: number; count: number }[];
  movers: { symbol: string; name: string; changePercent: number }[];
  headlines: { headline: string; source: string; publishedAt: string; category: NewsCategory; url: string | null; reliability: string }[];
  macro: { headline: string; source: string; publishedAt: string; url: string | null }[];
  earnings: { symbol: string; date: string; hour: string | null }[];
  opportunities: { title: string; kind: string; direction: string; strength: number; symbol: string | null; sector: string | null }[];
  watchNext: string[];
  gaps: string[];
}

const CATEGORY_PRIORITY: NewsCategory[] = ["geopolitics", "macro", "earnings", "mergers_acquisitions", "index_changes", "company", "other"];

export async function buildReportContent(kind: ReportKind, now = new Date()): Promise<ReportContent> {
  const status = marketStatus(now);
  const [indices, news, earnings, opp] = await Promise.all([getIndices(), getMarketNews(), getUpcomingEarnings(kind === "pre_market" ? 1 : 3), getOpportunities()]);
  const gaps: string[] = [];
  if (indices.error) gaps.push(`נתוני המדדים לא זמינים: ${indices.error}`);
  if (news.error) gaps.push(`החדשות לא זמינות: ${news.error}`);
  if (earnings.error) gaps.push(`לוח הדוחות הרבעוניים לא זמין: ${earnings.error}`);
  gaps.push(...opp.dataErrors.slice(0, 3));

  const windowStart = new Date(now.getTime() - (kind === "pre_market" ? 18 : 10) * 3600 * 1000).toISOString();
  const recent = news.data.filter((n) => n.publishedAt >= windowStart);
  const pool = recent.length >= 5 ? recent : news.data.slice(0, 30);
  if (recent.length < 5) gaps.push("מעט כתבות בחלון הזמן של הדוח, ולכן נכללו גם כותרות ישנות יותר.");
  const headlines = [...pool]
    .sort((a, b) => CATEGORY_PRIORITY.indexOf(a.category) - CATEGORY_PRIORITY.indexOf(b.category) || (a.publishedAt < b.publishedAt ? 1 : -1))
    .slice(0, 8);

  const movers = opp.reports
    .filter((r) => r.quote.data)
    .map((r) => ({ symbol: r.symbol, name: r.profile.data?.name ?? r.symbol, changePercent: r.quote.data!.changePercent }))
    .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
    .slice(0, 6);

  const topOpps = opp.scan.opportunities.slice(0, 6);
  const nextDay = nextTradingDay(status.nyDate);
  const watchNext = [
    ...earnings.data.slice(0, 5).map((e) => `${e.symbol} מפרסמת דוח רבעוני ב-${e.date}${e.hour ? ` (${e.hour === "bmo" ? "לפני הפתיחה" : e.hour === "amc" ? "אחרי הסגירה" : e.hour})` : ""}`),
    ...topOpps.slice(0, 3).map((o) => `למעקב: ${o.title}`),
  ];
  if (kind === "post_market") watchNext.unshift(`יום המסחר הבא: ${nextDay}`);

  return {
    kind,
    marketDate: status.nyDate,
    generatedAt: now.toISOString(),
    isDemo: indices.data.some((i) => i.meta.isDemo) || news.data.some((n) => n.meta.isDemo),
    dataMode: opp.reports[0]?.mode ?? "unknown",
    indices: indices.data.map((i) => ({ name: i.name, price: i.price, changePercent: i.changePercent, source: i.meta.source, freshness: i.meta.freshness })),
    sectors: sectorMoves(opp.reports),
    movers,
    headlines: headlines.map((n) => ({ headline: n.headline, source: n.source, publishedAt: n.publishedAt, category: n.category, url: n.url, reliability: n.reliability })),
    macro: news.data
      .filter((n) => n.category === "macro")
      .slice(0, 5)
      .map((n) => ({ headline: n.headline, source: n.source, publishedAt: n.publishedAt, url: n.url })),
    earnings: earnings.data.slice(0, 15).map((e) => ({ symbol: e.symbol, date: e.date, hour: e.hour })),
    opportunities: topOpps.map((o) => ({ title: o.title, kind: o.kind, direction: o.direction, strength: o.strength, symbol: o.symbol, sector: o.sector })),
    watchNext,
    gaps,
  };
}

export async function writeNarrative(content: ReportContent): Promise<{ text: string; model: string } | null> {
  const ai = getAI();
  if (!ai) return null;
  const res = await ai.generate({
    task:
      content.kind === "pre_market"
        ? "Pre-market: what is the single most important thing for the market today? Sentiment refers to the overall market. Use watch for the main event today."
        : "Post-market: what is the single most important takeaway from today's session? Sentiment refers to the overall market. Use watch for tomorrow.",
    facts: content,
  });
  // Stored as JSON in the text column; the reports page also reads older free-text summaries.
  return { text: JSON.stringify(res.insight), model: res.model };
}

export function reportTitle(kind: ReportKind, date: string, isDemo: boolean) {
  return `${kind === "pre_market" ? "דוח טרום פתיחה" : "דוח אחרי סגירה"} · ${date}${isDemo ? " (נתוני דמו)" : ""}`;
}
