import "server-only";
/**
 * Builds AI requests from deterministic app data. The model receives only
 * computed facts and source documents; it never fetches or calculates numbers.
 */
import { getAI, AI_UNAVAILABLE_MESSAGE, type AIResponse } from "./provider";
import { getStockReport } from "@/lib/services/stock-service";
import { getMarketNews, getOpportunities } from "@/lib/services/market-service";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import * as prepo from "@/lib/db/personalization-repo";
import { matchThemes } from "@/lib/opportunities/geo-impact";
import type { z } from "zod";
import type { aiExplainSchema } from "@/lib/validation";

export class AIUnavailableError extends Error {
  constructor(message = AI_UNAVAILABLE_MESSAGE) {
    super(message);
  }
}

export async function explain(input: z.infer<typeof aiExplainSchema>): Promise<AIResponse> {
  const ai = getAI();
  if (!ai) throw new AIUnavailableError();
  switch (input.type) {
    case "stock": {
      const r = await getStockReport(input.symbol);
      if (r.notFound) throw new Error(`אין נתונים עבור ${input.symbol}.`);
      return ai.generate({
        task: `Explain the fundamental and technical picture of ${input.symbol} for a private investor: business and segments, growth drivers, valuation, balance sheet, chart/indicator readings, active signals, what analysts (attributed) think, and the main risks. Mention which data is missing.`,
        facts: {
          isDemoData: r.mode === "demo",
          profile: r.profile.data,
          quote: r.quote.data,
          metrics: r.metrics.data,
          historicalGrowth: r.historical,
          forwardGrowth: r.forward,
          annualIncome: r.annual.data?.income,
          segments: r.segments.data?.segments,
          analystConsensus: r.consensus.data,
          indicators: r.indicators,
          patternsDetected: r.patterns.filter((p) => p.detected).map((p) => ({ name: p.name, details: p.details })),
          volume: r.volume,
          researchScore: { overall: r.score.overall, status: r.score.status, reasons: r.score.reasons },
          signals: r.opportunities.map((o) => ({ title: o.title, evidence: o.evidence })),
          unavailable: Object.fromEntries(
            (["candles", "annual", "estimates", "consensus", "segments", "earnings", "filings"] as const)
              .filter((k) => r[k].error)
              .map((k) => [k, r[k].error]),
          ),
        },
        documents: r.news.data.slice(0, 8).map((n) => ({ id: n.id, title: n.headline, source: `${n.source} (${n.reliability})`, url: n.url, text: n.summary })),
      });
    }
    case "news": {
      const news = await getMarketNews();
      const n = news.data.find((x) => x.id === input.newsId);
      if (!n) throw new Error("הידיעה לא נמצאה (ייתכן שהיא כבר ירדה מהפיד).");
      return ai.generate({
        task:
          "Analyze this news event: what happened; when it happened vs. when it was published; why it matters; which sectors and companies could be affected; possible scenarios; risks. State whether it is confirmed or an initial report/speculation.",
        facts: {
          isDemoData: n.meta.isDemo,
          classification: { category: n.category, sectors: n.sectors, reliability: n.reliability, relatedSymbols: n.relatedSymbols },
          publishedAt: n.publishedAt,
          matchingThemes: matchThemes(`${n.headline} ${n.summary}`).map((t) => ({ theme: t.name, impacts: t.impacts, risks: t.risks })),
        },
        documents: [{ id: n.id, title: n.headline, source: `${n.source} (${n.reliability})`, url: n.url, text: n.summary }],
        maxTokens: 1800,
      });
    }
    case "opportunity": {
      const { scan } = await getOpportunities();
      const o = scan.opportunities.find((x) => x.id === input.opportunityId);
      if (!o) throw new Error("ההזדמנות לא נמצאה (האותות מחושבים מחדש כשהנתונים משתנים).");
      return ai.generate({
        task: "Explain this research idea to a private investor: what triggered it, how strong the evidence is, what would confirm or invalidate it, and the key risks. Do not recommend buying or selling.",
        facts: { isDemoData: o.isDemo, opportunity: { ...o, rule: undefined } },
        maxTokens: 1500,
      });
    }
    case "report": {
      const report = await repo.getReport(await getDb(), input.reportId);
      if (!report) throw new Error("הדוח לא נמצא.");
      return ai.generate({ task: "Summarize this market report in 5 bullet points for a busy investor.", facts: report.content, maxTokens: 1200 });
    }
    case "content": {
      const item = await prepo.getContentItem(await getDb(), input.contentId);
      if (!item) throw new Error("הפריט לא נמצא.");
      return ai.generate({
        task:
          "Summarize this item for a private investor in plain language: what happened, why it may matter for the companies and topics listed, and what is still unknown. Use only the document and facts provided. If it is a filing, explain what this type of filing usually contains and point the reader to the original document; do not guess its contents.",
        facts: { kind: item.kind, isDemoData: item.isDemo, companies: item.symbols, topics: item.topics, evidence: item.evidence, publishedAt: item.publishedAt },
        documents: [{ id: item.id, title: item.title, source: `${item.source} (${item.reliability})`, url: item.url, text: item.summary }],
        maxTokens: 1000,
      });
    }
  }
}
