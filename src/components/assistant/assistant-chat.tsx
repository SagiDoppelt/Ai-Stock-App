"use client";
/**
 * Assistant chat, used by the floating panel and by /assistant. Changes the
 * assistant proposes appear as cards and run only when the user confirms.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantEvent } from "@/lib/assistant/agent";
import type { AssistantState } from "@/lib/assistant/service";
import type { ActionView, MessageView } from "@/lib/db/assistant-repo";
import { SafeMarkdown } from "@/components/stock/actions";
import { Card, Skeleton, buttonClass, cx, ghostButtonClass, inputClass } from "@/components/ui/primitives";

const EXAMPLES = ["מה מצב התיק שלי?", "מה חדש בעדכונים שלי?", "תוסיף את NVDA לתיק, קניתי ב-120 דולר", "תעקוב אחרי הנושא סייבר"];
const NETWORK_ERROR = "החיבור לשרת נכשל. נסו שוב.";

async function errorText(res: Response) {
  return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "משהו השתבש. נסו שוב.";
}

export function AssistantChat({ variant }: { variant: "panel" | "page" }) {
  const router = useRouter();
  const [state, setState] = useState<AssistantState | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [actions, setActions] = useState<ActionView[]>([]);
  const [remaining, setRemaining] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async (which?: string) => {
    try {
      const res = await fetch(`/api/assistant${which ? `?conversation=${which}` : ""}`);
      if (res.status === 401) return setSignedOut(true);
      if (!res.ok) return setError(await errorText(res));
      const s = (await res.json()) as AssistantState;
      setState(s);
      setRemaining(s.remaining);
      setConversationId(s.conversation?.id ?? null);
      setMessages(s.conversation?.messages ?? []);
      setActions(s.conversation?.actions ?? []);
      setError(null);
    } catch {
      setError(NETWORK_ERROR);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request returns
    void load();
    return () => abortRef.current?.abort();
  }, [load]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, actions, status, error]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    setStatus("חושב");
    setDraft("");
    const userId = `local-${Date.now()}`;
    let replyId: string | null = null;
    let finished = false;
    setMessages((m) => [...m, { id: userId, role: "user", text: message }]);
    const abort = new AbortController();
    abortRef.current = abort;
    const patchReply = (f: (t: string) => string) => setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, text: f(x.text) } : x)));

    const handle = (e: AssistantEvent) => {
      if (e.type === "start") {
        replyId = e.messageId;
        setConversationId(e.conversationId);
        setMessages((m) => [...m, { id: e.messageId, role: "assistant", text: "" }]);
      } else if (e.type === "text") {
        if (e.delta.trim()) setStatus(null);
        patchReply((t) => t + e.delta);
      } else if (e.type === "status") {
        setStatus(e.label);
        patchReply(() => "");
      } else if (e.type === "action") setActions((a) => [...a, e.action]);
      else {
        finished = true;
        setRemaining(e.remaining);
        if (e.type === "done") patchReply(() => e.text);
        else {
          patchReply(() => "");
          setError(e.message);
        }
      }
    };

    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId, message }), signal: abort.signal });
      if (!res.ok || !res.body) {
        // Not accepted: give the text back so it can be sent again.
        setMessages((m) => m.filter((x) => x.id !== userId));
        setDraft(message);
        setError(await errorText(res));
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) if (line) handle(JSON.parse(line) as AssistantEvent);
      }
      if (!finished) setError(NETWORK_ERROR);
    } catch {
      if (!abort.signal.aborted) setError(NETWORK_ERROR);
    } finally {
      setBusy(false);
      setStatus(null);
    }
  }

  async function decide(id: string, decision: "confirm" | "cancel") {
    setError(null);
    try {
      const res = await fetch(`/api/assistant/actions/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      if (!res.ok) return setError(await errorText(res));
      const { action } = (await res.json()) as { action: ActionView };
      setActions((a) => a.map((x) => (x.id === id ? action : x)));
      if (action.status === "done") router.refresh();
    } catch {
      setError(NETWORK_ERROR);
    }
  }

  async function removeConversation() {
    if (!conversationId || !window.confirm("למחוק את השיחה הזו? אי אפשר לשחזר אותה.")) return;
    const res = await fetch(`/api/assistant/conversations/${conversationId}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) await load();
    else setError(res ? await errorText(res) : NETWORK_ERROR);
  }

  if (signedOut)
    return (
      <div className="space-y-3 p-4 text-sm">
        <p>כדי לשאול את העוזר צריך להתחבר.</p>
        <Link href="/sign-in?next=/assistant" className={buttonClass}>
          התחברות
        </Link>
      </div>
    );

  const disabled = !state?.enabled || remaining <= 0;
  const body = (
    <div className={cx("flex min-h-0 flex-col", variant === "page" ? "h-[65vh] min-h-96" : "h-full")}>
      <div className="flex items-center gap-3 border-b border-border px-3 py-2 text-xs text-muted">
        <button type="button" className="hover:text-text disabled:opacity-50" disabled={busy || messages.length === 0} onClick={() => void load("new")}>
          שיחה חדשה
        </button>
        {variant === "page" && state && state.conversations.length > 0 ? (
          <select aria-label="שיחות קודמות" className="min-w-0 max-w-56 truncate rounded border border-border bg-surface-2 px-2 py-1" disabled={busy} value={state.conversations.some((c) => c.id === conversationId) ? (conversationId ?? "") : ""} onChange={(e) => void load(e.target.value)}>
            <option value="" disabled>
              שיחות קודמות
            </option>
            {state.conversations.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        ) : null}
        {variant === "page" && conversationId ? (
          <button type="button" className="hover:text-down disabled:opacity-50" disabled={busy} onClick={() => void removeConversation()}>
            מחיקת השיחה
          </button>
        ) : null}
        {state?.enabled ? (
          <span className="ms-auto" data-testid="assistant-remaining">
            נשארו היום {remaining} מתוך {state.limit} הודעות
          </span>
        ) : null}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
        {!state && !error ? <Skeleton className="h-24" /> : null}
        {state && !state.enabled ? (
          <p role="status" className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm">
            העוזר עוד לא פעיל: חסר מפתח API של Anthropic. אחרי שמוסיפים אותו לקובץ ההגדרות ומפעילים מחדש את השרת, אפשר לשאול כאן שאלות.
          </p>
        ) : null}
        {state?.enabled && messages.length === 0 ? (
          <div className="space-y-2 text-sm">
            <p>היי, במה אפשר לעזור?</p>
            {EXAMPLES.map((q) => (
              <button key={q} type="button" disabled={disabled || busy} onClick={() => void send(q)} className="block w-full rounded-lg border border-border px-3 py-2 text-start text-muted hover:bg-surface-2 hover:text-text disabled:opacity-50">
                {q}
              </button>
            ))}
          </div>
        ) : null}
        {messages.map((m) => {
          const cards = actions.filter((a) => a.messageId === m.id);
          if (!m.text.trim() && !cards.length) return null;
          return (
            <div key={m.id} className="space-y-2">
              {m.text.trim() ? (
                <div className={cx("w-fit max-w-[90%] rounded-xl px-3 py-2 text-sm", m.role === "user" ? "bg-accent/20" : "ms-auto bg-surface-2")} data-role={m.role}>
                  {m.role === "user" ? <p className="whitespace-pre-wrap">{m.text}</p> : <SafeMarkdown text={m.text} />}
                </div>
              ) : null}
              {cards.map((a) => (
                <ActionCard key={a.id} action={a} onDecide={decide} />
              ))}
            </div>
          );
        })}
        {status ? <p className="text-xs text-muted">{status}…</p> : null}
        {error ? (
          <p role="alert" className="rounded-lg border border-down/40 bg-down/10 p-2 text-sm">
            {error}
          </p>
        ) : null}
      </div>

      <form
        className="flex gap-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <input aria-label="שאלה לעוזר" className={inputClass} value={draft} maxLength={1000} disabled={disabled} onChange={(e) => setDraft(e.target.value)} placeholder={state?.enabled && remaining <= 0 ? "נגמרו ההודעות להיום" : "כתבו שאלה או בקשה"} />
        <button type="submit" className={buttonClass} disabled={disabled || busy || !draft.trim()}>
          שליחה
        </button>
      </form>
      <p className="px-3 pb-2 text-[10px] text-muted">התשובות נכתבות בעזרת AI וייתכנו טעויות. זה לא ייעוץ השקעות.</p>
    </div>
  );
  return variant === "page" ? <Card className="p-0">{body}</Card> : body;
}

const RESULT: Record<Exclude<ActionView["status"], "pending">, string> = { done: "בוצע ✓", cancelled: "בוטל", failed: "לא בוצע" };

function ActionCard({ action, onDecide }: { action: ActionView; onDecide: (id: string, d: "confirm" | "cancel") => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const click = async (d: "confirm" | "cancel") => {
    setBusy(true);
    await onDecide(action.id, d);
    setBusy(false);
  };
  return (
    <div data-testid="assistant-action" className={cx("rounded-xl border p-3 text-sm", action.status === "pending" ? (action.destructive ? "border-down/50" : "border-accent/50") : "border-border")}>
      <p>{action.summary}</p>
      {action.status === "pending" ? (
        <div className="mt-2 flex gap-2">
          <button type="button" className={buttonClass} disabled={busy} onClick={() => void click("confirm")}>
            {action.destructive ? "כן, למחוק" : "אישור"}
          </button>
          <button type="button" className={ghostButtonClass} disabled={busy} onClick={() => void click("cancel")}>
            ביטול
          </button>
        </div>
      ) : (
        <p className={cx("mt-1 text-xs", action.status === "done" ? "text-up" : action.status === "failed" ? "text-down" : "text-muted")}>
          {RESULT[action.status]}
          {action.error ? `: ${action.error}` : ""}
        </p>
      )}
    </div>
  );
}
