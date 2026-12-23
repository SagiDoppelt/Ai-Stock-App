"use client";
import { useState } from "react";
import { Card, CardHeader, buttonClass, inputClass, cx } from "@/components/ui/primitives";
import type { Preferences } from "@/lib/db/repo";
import { sectorLabel } from "@/lib/news/classify";

const INTERESTS = ["AI", "Semiconductors", "Technology", "Energy", "Defense", "Financials", "Healthcare", "Industrials"].map((s) => [s, sectorLabel(s)] as const);
const SECTORS = ["Technology", "Semiconductors", "AI", "Energy", "Defense", "Financials", "Healthcare", "Industrials", "Consumer", "Materials", "Utilities", "Real Estate", "Communication", "Transportation"].map((s) => [s, sectorLabel(s)] as const);
const NEWS = [
  ["geopolitics", "גיאופוליטיקה"],
  ["mergers_acquisitions", "מיזוגים ורכישות"],
  ["index_changes", "שינויים במדדים"],
  ["earnings", "דוחות רבעוניים"],
  ["macro", "מאקרו"],
] as const;

function Chips({ options, value, onChange, label }: { options: readonly (string | readonly [string, string])[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-muted">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const [id, text] = typeof o === "string" ? [o, o] : o;
          const on = value.includes(id);
          return (
            <button key={id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== id) : [...value, id])} className={cx("rounded-lg border px-2.5 py-1 text-xs", on ? "border-accent bg-accent/15 text-text" : "border-border text-muted hover:text-text")}>
              {on ? "✓ " : ""}
              {text}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SettingsForm({ initial }: { initial: Preferences }) {
  const [p, setP] = useState(initial);
  const [symbols, setSymbols] = useState(initial.favoriteSymbols.join(", "));
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    const body = { ...p, favoriteSymbols: symbols.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean) };
    const res = await fetch("/api/preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setStatus({ ok: false, msg: json.issues?.join("; ") ?? json.error ?? "השמירה נכשלה" });
    setP(json.preferences);
    document.documentElement.classList.toggle("light", json.preferences.theme === "light");
    localStorage.setItem("theme", json.preferences.theme);
    window.dispatchEvent(new Event("themechange"));
    setStatus({ ok: true, msg: "ההעדפות נשמרו." });
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card>
        <CardHeader title="תחומי עניין ומיקוד" subtitle="משמש לתעדוף פיד החדשות. חדשות כלל-שוקיות תמיד ממשיכות להופיע." />
        <div className="space-y-4">
          <Chips label="נושאים שמעניינים אותי" options={INTERESTS} value={p.interests} onChange={(v) => setP({ ...p, interests: v })} />
          <Chips label="סקטורים מועדפים" options={SECTORS} value={p.favoriteSectors} onChange={(v) => setP({ ...p, favoriteSectors: v })} />
          <label className="block text-xs font-medium text-muted">
            מניות מועדפות (מופרדות בפסיק)
            <input className={`${inputClass} mt-1 uppercase`} value={symbols} onChange={(e) => setSymbols(e.target.value)} placeholder="NVDA, MSFT" />
          </label>
          <Chips label="קטגוריות חדשות להדגשה" options={NEWS} value={p.newsCategories} onChange={(v) => setP({ ...p, newsCategories: v })} />
        </div>
      </Card>
      <Card>
        <CardHeader title="תצוגה ודוחות" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="text-xs font-medium text-muted">
            ערכת צבעים
            <select className={`${inputClass} mt-1`} value={p.theme} onChange={(e) => setP({ ...p, theme: e.target.value })}>
              <option value="dark">כהה</option>
              <option value="light">בהירה</option>
            </select>
          </label>
          <label className="text-xs font-medium text-muted">
            מטבע תצוגה
            <select className={`${inputClass} mt-1`} value={p.currency} onChange={(e) => setP({ ...p, currency: e.target.value })}>
              <option value="USD">דולר (המטבע היחיד שנתמך בגרסה הזו)</option>
            </select>
          </label>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={p.reportPreMarket} onChange={(e) => setP({ ...p, reportPreMarket: e.target.checked })} /> הצגת דוחות טרום פתיחה
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={p.reportPostMarket} onChange={(e) => setP({ ...p, reportPostMarket: e.target.checked })} /> הצגת דוחות אחרי סגירה
            </label>
          </div>
        </div>
      </Card>
      <div className="flex items-center gap-3">
        <button type="submit" className={buttonClass} disabled={busy}>{busy ? "שומר…" : "שמירת העדפות"}</button>
        {status ? <span role="status" className={cx("text-sm", status.ok ? "text-up" : "text-down")}>{status.msg}</span> : null}
      </div>
    </form>
  );
}
