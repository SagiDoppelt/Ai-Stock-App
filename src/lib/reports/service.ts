import "server-only";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { buildReportContent, reportTitle, writeNarrative } from "./generator";
import type { ReportKind } from "@/lib/market/calendar";

/** Builds a report, optionally adds an AI narrative, and stores it (one per kind per market date). */
export async function generateAndStoreReport(kind: ReportKind, now = new Date()) {
  const content = await buildReportContent(kind, now);
  let narrative: { text: string; model: string } | null = null;
  let aiError: string | null = null;
  try {
    narrative = await writeNarrative(content);
  } catch (e) {
    aiError = e instanceof Error ? e.message : "יצירת הסיכום בעזרת AI נכשלה";
    console.error("[reports] AI narrative failed", e);
  }
  const db = await getDb();
  await repo.saveReport(db, {
    kind,
    marketDate: content.marketDate,
    title: reportTitle(kind, content.marketDate, content.isDemo),
    content,
    aiNarrative: narrative?.text ?? null,
    aiModel: narrative?.model ?? null,
    isDemo: content.isDemo,
  });
  return { marketDate: content.marketDate, aiIncluded: Boolean(narrative), aiError };
}
