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
        task: `What is the overall picture of ${input.symbol} right now, weighing growth, valuation, balance sheet, chart and recent news? Give the single most important conclusion and the facts that decide it.`,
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
          "What does this news mean for the companies or sectors it affects most? Name them in the bottom line.",
        facts: {
          isDemoData: n.meta.isDemo,
          classification: { category: n.category, sectors: n.sectors, reliability: n.reliability, relatedSymbols: n.relatedSymbols },
          publishedAt: n.publishedAt,
          matchingThemes: matchThemes(`${n.headline} ${n.summary}`).map((t) => ({ theme: t.name, impacts: t.impacts, risks: t.risks })),
        },
        documents: [{ id: n.id, title: n.headline, source: `${n.source} (${n.reliability})`, url: n.url, text: n.summary }],
      });
    }
    case "opportunity": {
      const { scan } = await getOpportunities();
      const o = scan.opportunities.find((x) => x.id === input.opportunityId);
      if (!o) throw new Error("ההזדמנות לא נמצאה (האותות מחושבים מחדש כשהנתונים משתנים).");
      return ai.generate({
        task: "What does this signal mean for the stock or sector, and does the evidence support it? Use watch for what would invalidate it.",
        facts: { isDemoData: o.isDemo, opportunity: { ...o, rule: undefined } },
      });
    }
    case "report": {
      const report = await repo.getReport(await getDb(), input.reportId);
      if (!report) throw new Error("הדוח לא נמצא.");
      return ai.generate({ task: "What is the single most important takeaway from this market report? Sentiment refers to the overall market.", facts: report.content });
    }
    case "content": {
      const item = await prepo.getContentItem(await getDb(), input.contentId);
      if (!item) throw new Error("הפריט לא נמצא.");
      return ai.generate({
        task:
          "What does this item mean for the companies listed (or, if none, the topics)? If it is a filing whose contents are not provided, do not guess them: say there is no clear implication without reading it, and what this type of filing usually covers.",
        facts: { kind: item.kind, isDemoData: item.isDemo, companies: item.symbols, topics: item.topics, evidence: item.evidence, publishedAt: item.publishedAt },
        documents: [{ id: item.id, title: item.title, source: `${item.source} (${item.reliability})`, url: item.url, text: item.summary }],
      });
    }
  }
}
