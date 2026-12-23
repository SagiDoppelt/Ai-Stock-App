"use client";
/**
 * "My Interests" controls: custom interests, a free-text description (topics
 * found in it are offered, never added automatically), and learned
 * preferences with per-item and full reset. All state lives on the server.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { topicLabel } from "@/lib/personalization/topics";
import { buttonClass, ghostButtonClass, inputClass } from "@/components/ui/primitives";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.issues?.[0]?.split(": ").pop() ?? json.error ?? "הפעולה נכשלה");
  return json;
}

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      start(() => router.refresh());
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  return { pending, error, run };
}

export function CustomInterests({ items }: { items: { id: string; value: string }[] }) {
  const { pending, error, run } = useAction();
  const [value, setValue] = useState("");
  return (
    <div>
      {items.length ? (
        <ul className="mb-3 flex flex-wrap gap-2">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm">
              {i.value}
              <button type="button" aria-label={`הסרת ${i.value}`} disabled={pending} onClick={() => run(() => call(`/api/interests/${i.id}`, "DELETE"))} className="text-muted hover:text-down">
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-3 text-xs text-muted">עוד לא הוספת תחומים משלך.</p>
      )}
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => call("/api/interests", "POST", { kind: "custom", value }))) setValue("");
        }}
      >
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="למשל: אנרגיה גרעינית, Tesla, רכב חשמלי" className={inputClass} maxLength={60} aria-label="תחום עניין חדש" />
        <button type="submit" disabled={pending || value.trim().length < 2} className={buttonClass}>
          הוספה
        </button>
      </form>
      {error ? <p className="mt-2 text-xs text-down">{error}</p> : null}
    </div>
  );
}

export function InterestDescription({ initial, followed }: { initial: string; followed: string[] }) {
  const { pending, error, run } = useAction();
  const [text, setText] = useState(initial);
  const [detected, setDetected] = useState<string[] | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const offer = (detected ?? []).filter((t) => !followed.includes(t) && !added.includes(t));
  return (
    <div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={1000}
        placeholder="למשל: אני משקיע לטווח ארוך, מתעניין בחברות שבבים ובתשתיות חשמל, ופחות בנפט ובבנקים."
        className={`${inputClass} resize-y`}
        aria-label="תיאור תחומי העניין במילים"
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          disabled={pending}
          className={ghostButtonClass}
          onClick={() =>
            run(async () => {
              const r = await call("/api/interests/description", "PUT", { description: text });
              setDetected(r.detectedTopics);
            })
          }
        >
          שמירה וזיהוי נושאים
        </button>
        {detected && !offer.length ? <span className="text-xs text-muted">{detected.length ? "כל הנושאים שזוהו כבר ברשימה שלך." : "לא זיהינו נושאים מוכרים בטקסט. אפשר להוסיף תחום משלך למטה."}</span> : null}
      </div>
      {offer.length ? (
        <div className="mt-2 rounded-lg border border-accent/30 bg-accent/5 p-3 text-sm">
          <p className="text-xs text-muted">זיהינו בטקסט את הנושאים האלה. להוסיף אותם לתחומי העניין?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {offer.map((t) => (
              <button
                key={t}
                type="button"
                disabled={pending}
                onClick={() => run(async () => {
                  await call("/api/interests", "POST", { kind: "topic", value: t });
                  setAdded((a) => [...a, t]);
                })}
                className="rounded-full border border-accent px-3 py-1 text-xs hover:bg-accent/15"
              >
                + {topicLabel(t)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-xs text-down">{error}</p> : null}
    </div>
  );
}

export interface LearnedRow {
  keyType: "topic" | "symbol";
  key: string;
  label: string;
  positive: number;
  negative: number;
  weight: number;
}

export function LearnedPreferences({ rows }: { rows: LearnedRow[] }) {
  const { pending, error, run } = useAction();
  if (!rows.length)
    return <p className="text-xs text-muted" data-testid="learned-empty">עוד אין מה להציג. כשתסמנו פריטים בפיד כרלוונטיים או לא, נראה כאן מה למדנו.</p>;
  return (
    <div>
      <ul className="space-y-2" data-testid="learned-list">
        {rows.map((r) => (
          <li key={`${r.keyType}:${r.key}`} data-key={r.key} data-weight={r.weight.toFixed(3)} className="flex items-center gap-3 text-sm">
            <span className="w-36 shrink-0 truncate">
              {r.keyType === "symbol" ? <span className="font-mono">{r.label}</span> : r.label}
            </span>
            <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <span
                className={`absolute inset-y-0 ${r.weight >= 0 ? "start-1/2 bg-up" : "end-1/2 bg-down"}`}
                style={{ width: `${Math.min(50, Math.abs(r.weight) * 50)}%` }}
              />
            </span>
            <span className="w-36 shrink-0 text-xs text-muted">
              {r.weight > 0.05 ? "מעניין אותך" : r.weight < -0.05 ? "פחות מעניין" : "ניטרלי"} · {r.positive} כן, {r.negative} לא
            </span>
            <button type="button" disabled={pending} onClick={() => run(() => call("/api/interests/learned", "DELETE", { keyType: r.keyType, key: r.key }))} className="text-xs text-muted hover:text-text">
              שכח
            </button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={pending} onClick={() => run(() => call("/api/interests/learned", "DELETE", {}))} className={`${ghostButtonClass} mt-3`}>
        איפוס כל מה שנלמד
      </button>
      {error ? <p className="mt-2 text-xs text-down">{error}</p> : null}
    </div>
  );
}

export function RestoreDismissed({ count }: { count: number }) {
  const { pending, run } = useAction();
  if (!count) return null;
  return (
    <button type="button" disabled={pending} onClick={() => run(() => call("/api/topics/suggestions", "DELETE"))} className="mt-2 text-xs text-accent hover:underline">
      החזרת {count} הצעות שדחית
    </button>
  );
}
