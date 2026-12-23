"use client";
/**
 * Small client controls for interests: follow / dismiss a suggested topic,
 * and quick-pick topics during onboarding. Every change goes to the server,
 * then the page re-renders from the server's data.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cx } from "@/components/ui/primitives";

async function post(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "הפעולה נכשלה");
}

export interface SuggestionView {
  topicId: string;
  label: string;
  reason: string;
}

export function TopicSuggestionList({ suggestions }: { suggestions: SuggestionView[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState<Record<string, "follow" | "dismiss">>({});
  const [error, setError] = useState<string | null>(null);

  async function act(s: SuggestionView, action: "follow" | "dismiss") {
    setError(null);
    try {
      await post("/api/topics/suggestions", { topicId: s.topicId, action, reason: s.reason });
      setDone((d) => ({ ...d, [s.topicId]: action }));
      start(() => router.refresh());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!suggestions.length) return <p className="text-xs text-muted">אין כרגע הצעות חדשות. הצעות יופיעו אחרי שיתווספו תחומי עניין או מניות לתיק.</p>;
  return (
    <ul className="space-y-2.5" data-testid="topic-suggestions">
      {suggestions.map((s) => (
        <li key={s.topicId} data-topic-id={s.topicId} className="rounded-lg border border-border p-3">
          <p className="text-sm font-medium">{s.label}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">{s.reason}</p>
          {done[s.topicId] ? (
            <p className="mt-2 text-xs text-up">{done[s.topicId] === "follow" ? "✓ נוסף לתחומי העניין שלך" : "לא נציע את זה שוב"}</p>
          ) : (
            <div className="mt-2 flex gap-2 text-xs">
              <button type="button" disabled={pending} onClick={() => act(s, "follow")} className="rounded-md bg-accent px-2.5 py-1 text-white hover:opacity-90">
                עקוב
              </button>
              <button type="button" disabled={pending} onClick={() => act(s, "dismiss")} className="rounded-md px-2 py-1 text-muted hover:text-text">
                לא מעניין
              </button>
            </div>
          )}
        </li>
      ))}
      {error ? <li className="text-xs text-down">{error}</li> : null}
    </ul>
  );
}

/** Toggle chips for known topics. Selected = explicit interest saved on the server. */
export function TopicPicker({ topics, selected }: { topics: { id: string; label: string; interestId?: string }[]; selected: Record<string, string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [local, setLocal] = useState<Record<string, boolean>>(Object.fromEntries(Object.keys(selected).map((k) => [k, true])));
  const [error, setError] = useState<string | null>(null);

  async function toggle(id: string) {
    setError(null);
    const on = !local[id];
    setLocal((l) => ({ ...l, [id]: on }));
    try {
      if (on) await post("/api/interests", { kind: "topic", value: id });
      else if (selected[id]) await fetch(`/api/interests/${selected[id]}`, { method: "DELETE" }).then((r) => (r.ok ? null : Promise.reject(new Error("ההסרה נכשלה"))));
      start(() => router.refresh());
    } catch (e) {
      setLocal((l) => ({ ...l, [id]: !on }));
      setError((e as Error).message);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2" data-testid="topic-picker">
        {topics.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={Boolean(local[t.id])}
            disabled={pending}
            onClick={() => toggle(t.id)}
            className={cx(
              "rounded-full border px-3 py-1.5 text-sm transition-colors",
              local[t.id] ? "border-accent bg-accent/15 text-text" : "border-border text-muted hover:border-accent/60 hover:text-text",
            )}
          >
            {local[t.id] ? "✓ " : "+ "}
            {t.label}
          </button>
        ))}
      </div>
      {error ? <p className="mt-2 text-xs text-down">{error}</p> : null}
    </div>
  );
}
