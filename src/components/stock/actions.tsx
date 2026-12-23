"use client";
/**
 * Client actions shared across pages: add to watchlist and AI explanations.
 * Each shows a clear reason when an action is unavailable.
 */
import Link from "next/link";
import { useState } from "react";
import { AiInsight } from "@/components/ai-insight";
import { ghostButtonClass } from "@/components/ui/primitives";
import type { Insight } from "@/lib/ai/insight";

export function WatchButton({ symbol }: { symbol: string }) {
  const [state, setState] = useState<"idle" | "busy" | "added" | "auth" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  async function add() {
    setState("busy");
    const res = await fetch("/api/watchlist/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol }),
    });
    if (res.status === 401) return setState("auth");
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMsg(json.error ?? "לא ניתן היה להוסיף לרשימת המעקב");
      return setState("error");
    }
    setState("added");
  }
  if (state === "auth")
    return (
      <Link href={`/sign-in?next=/stocks/${encodeURIComponent(symbol)}`} className={ghostButtonClass}>
        התחבר כדי להשתמש ברשימות מעקב
      </Link>
    );
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={add} disabled={state === "busy" || state === "added"} className={ghostButtonClass}>
        {state === "added" ? "✓ ברשימת המעקב" : state === "busy" ? "מוסיף…" : "+ רשימת מעקב"}
      </button>
      {state === "error" ? <span className="text-xs text-down">{msg}</span> : null}
    </span>
  );
}

/** Minimal, safe markdown rendering (headings, bullets, bold) without HTML injection. */
export function SafeMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(
        <ul key={`ul-${out.length}`}>
          {list.map((l, i) => (
            <li key={i}>{inline(l)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*[-*]\s+/.test(line)) {
      list.push(line.replace(/^\s*[-*]\s+/, ""));
      continue;
    }
    flush();
    if (/^#{1,3}\s/.test(line)) out.push(<h3 key={out.length}>{inline(line.replace(/^#{1,3}\s/, ""))}</h3>);
    else if (line.trim()) out.push(<p key={out.length}>{inline(line)}</p>);
  }
  flush();
  return <div className="prose-ai text-sm leading-relaxed">{out}</div>;
}

function inline(s: string): React.ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
}

export function AiExplainButton({ endpoint, body, label = "הסבר בעזרת AI" }: { endpoint: string; body: unknown; label?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [insight, setInsight] = useState<Insight | null>(null);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState<string | null>(null);
  async function run() {
    setState("busy");
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "בקשת ה-AI נכשלה");
      setInsight(json.insight);
      setMeta(`נוצר ב-${new Date(json.generatedAt).toLocaleString("he-IL")} · ${json.model}`);
      setState("done");
    } catch (e) {
      setError((e as Error).message);
      setState("error");
    }
  }
  return (
    <div className="mt-2">
      {state !== "done" ? (
        <button type="button" onClick={run} disabled={state === "busy"} className={ghostButtonClass}>
          {state === "busy" ? "מנתח…" : `✦ ${label}`}
        </button>
      ) : null}
      {state === "error" ? <p className="mt-2 text-xs text-warn">{error}</p> : null}
      {state === "done" && insight ? (
        <div className="mt-2 rounded-lg border border-accent/30 bg-accent/5 p-3">
          <AiInsight insight={insight} />
          <p className="mt-2 text-[10px] text-muted">{meta} · נוצר בעזרת AI מהנתונים שמוצגים בעמוד. ייתכנו טעויות. לא ייעוץ השקעות.</p>
        </div>
      ) : null}
    </div>
  );
}
