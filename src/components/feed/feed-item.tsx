"use client";
/**
 * One content item in the personalised feed: title, summary, source, date,
 * topics and companies, why it was shown, a link to the source, and the
 * "Was this relevant to you?" question (yes / no / skip, changeable and undoable).
 * Feedback is sent to the server, which stores it and updates learned preferences.
 */
import Link from "next/link";
import { useState } from "react";
import type { ContentItem } from "@/lib/content/model";
import type { Vote } from "@/lib/personalization/learning";
import { topicLabel } from "@/lib/personalization/topics";
import { fmtDateTime } from "@/lib/format";
import { Badge, cx } from "@/components/ui/primitives";
import { AiExplainButton } from "@/components/stock/actions";

export interface FeedEntry {
  item: ContentItem;
  reasons: string[];
  slot: "holding_update" | "personal" | "discovery";
  vote: Vote | null;
}

const KIND_LABEL: Record<ContentItem["kind"], string> = { news: "כתבה", filing: "דיווח רשמי", event: "אירוע בשוק" };

async function sendVote(contentId: string, vote: Vote | null) {
  const res = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contentId, vote }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "השמירה נכשלה");
}

export function FeedItem({ entry, compact = false, canVote = true }: { entry: FeedEntry; compact?: boolean; canVote?: boolean }) {
  const { item, reasons, slot } = entry;
  const [vote, setVote] = useState<Vote | null>(entry.vote);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(v: Vote | null) {
    const prev = vote;
    setVote(v);
    setBusy(true);
    setError(null);
    try {
      await sendVote(item.id, v);
    } catch (e) {
      setVote(prev);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (vote === "no" || vote === "skip") {
    return (
      <li data-testid="feed-item" data-content-id={item.id} data-vote={vote} className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-2.5 text-xs text-muted">
        <span className="truncate">
          {vote === "no" ? "הוסתר. נראה לך פחות תוכן כזה." : "דילגת על הפריט."} <span className="text-text/70">{item.title}</span>
        </span>
        <button type="button" onClick={() => choose(null)} disabled={busy} className="shrink-0 text-accent hover:underline">
          ביטול
        </button>
      </li>
    );
  }

  return (
    <li data-testid="feed-item" data-content-id={item.id} data-vote={vote ?? ""} className={cx("rounded-xl border bg-surface p-4", slot === "discovery" ? "border-accent/40" : slot === "holding_update" ? "border-warn/40" : "border-border")}>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
        {slot === "discovery" ? <Badge tone="accent">גילוי</Badge> : null}
        {slot === "holding_update" ? <Badge tone="warn">עדכון על התיק</Badge> : null}
        <span>{KIND_LABEL[item.kind]}</span>
        <span aria-hidden>·</span>
        <span>{item.source}</span>
        <span aria-hidden>·</span>
        <time dateTime={item.publishedAt}>{fmtDateTime(item.publishedAt)}</time>
        {item.isDemo ? <Badge tone="warn">דמו</Badge> : null}
        {item.reliability === "unverified" ? <Badge tone="neutral">לא מאומת</Badge> : null}
      </div>
      <h3 className="mt-1.5 text-[15px] font-semibold leading-snug">
        {item.url ? (
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
            {item.title}
          </a>
        ) : (
          item.title
        )}
      </h3>
      {!compact && item.summary ? <p className="mt-1 text-sm leading-relaxed text-muted">{item.summary}</p> : null}

      {item.evidence.length ? (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
          {item.evidence.map((e) => (
            <li key={e.label}>
              {e.label}: <span dir="ltr" className="tabular text-text">{e.value}</span> <span className="opacity-70">({e.source})</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-1">
        {item.symbols.slice(0, 4).map((s) => (
          <Link key={s} href={`/stocks/${encodeURIComponent(s)}`} className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] hover:text-accent">
            {s}
          </Link>
        ))}
        {item.topics.slice(0, 4).map((t) => (
          <Link key={t} href={`/explore?topic=${t}`} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted hover:text-accent">
            {topicLabel(t)}
          </Link>
        ))}
      </div>

      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-muted hover:text-text">
          <span className="text-text/80">למה זה מוצג לי:</span> {reasons[0]}
        </summary>
        {reasons.length > 1 ? (
          <ul className="mt-1 list-disc space-y-0.5 ps-5 text-muted">
            {reasons.slice(1).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : null}
      </details>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
        <div className="flex items-center gap-1.5 text-xs" role="group" aria-label="האם זה היה רלוונטי עבורך?">
          {!canVote ? (
            <Link href="/sign-in" className="text-muted hover:text-accent">התחברו כדי לסמן מה רלוונטי לכם</Link>
          ) : (
          <>
          <span className="text-muted">האם זה היה רלוונטי עבורך?</span>
          {vote === "yes" ? (
            <>
              <span className="text-up">✓ סומן כרלוונטי</span>
              <button type="button" onClick={() => choose(null)} disabled={busy} className="text-accent hover:underline">
                ביטול
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => choose("yes")} disabled={busy} className="rounded-md border border-border px-2 py-0.5 hover:border-up hover:text-up">
                כן
              </button>
              <button type="button" onClick={() => choose("no")} disabled={busy} className="rounded-md border border-border px-2 py-0.5 hover:border-down hover:text-down">
                לא
              </button>
              <button type="button" onClick={() => choose("skip")} disabled={busy} className="rounded-md px-2 py-0.5 text-muted hover:text-text">
                דלג
              </button>
            </>
          )}
          </>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs">
          {item.url ? (
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
              למקור ←
            </a>
          ) : null}
        </div>
      </div>
      {error ? <p className="mt-1 text-xs text-down">{error}</p> : null}
      {!compact && canVote ? <AiExplainButton endpoint="/api/ai/explain" body={{ type: "content", contentId: item.id }} label="סכם והסבר בעזרת AI" /> : null}
    </li>
  );
}
