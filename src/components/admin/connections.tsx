import "server-only";
import { seesSystemStatus } from "@/lib/auth";
import { configStatus } from "@/lib/config/env";
import { budgetStatus } from "@/lib/providers/request-budget";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";

/** Settings section with data providers and remaining quota. Renders nothing for anyone but an admin. */
export async function Connections() {
  if (!(await seesSystemStatus())) return null;
  const cfg = configStatus();
  const budget = cfg.dataMode === "live" ? await budgetStatus().catch(() => null) : null;
  return (
    <Card className="mt-4">
      <CardHeader title="חיבורי נתונים" subtitle="מוגדרים בשרת דרך משתני סביבה. המפתחות אף פעם לא מוצגים." />
      <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <li className="flex justify-between">מצב נתונים <Badge tone={cfg.dataMode === "demo" ? "warn" : "up"}>{cfg.dataMode === "demo" ? "דמו" : "חי"}</Badge></li>
        <li className="flex justify-between">Finnhub (מחירים, חדשות, דירוגים) <Badge tone={cfg.finnhub ? "up" : "neutral"}>{cfg.finnhub ? "מחובר" : "חסר"}</Badge></li>
        <li className="flex justify-between">Financial Modeling Prep (היסטוריה, דוחות כספיים) <Badge tone={cfg.fmp ? "up" : "neutral"}>{cfg.fmp ? "מחובר" : "חסר"}</Badge></li>
        <li className="flex justify-between">SEC EDGAR (דיווחים לרשות) <Badge tone={cfg.secEdgar ? "up" : "neutral"}>{cfg.secEdgar ? "מחובר" : "חסר"}</Badge></li>
        <li className="flex justify-between">AI ({cfg.aiProvider} · {cfg.aiModel}) <Badge tone={cfg.ai ? "up" : "neutral"}>{cfg.ai ? "מחובר" : "חסר"}</Badge></li>
        <li className="flex justify-between">מסד נתונים <Badge>{cfg.database}</Badge></li>
        <li className="flex justify-between">דוחות מתוזמנים (CRON_SECRET) <Badge tone={cfg.cron ? "up" : "neutral"}>{cfg.cron ? "מוגדר" : "חסר"}</Badge></li>
      </ul>
      {budget ? (
        <div className="mt-3 space-y-1 border-t border-border pt-3 text-xs text-muted">
          {cfg.fmp ? (
            <p>
              מכסת FMP היום: נשארו <span className="tabular font-semibold text-text">{budget.fmp.remaining}</span> מתוך <span className="tabular">{budget.fmp.limit}</span> קריאות. מתאפסת ב-{budget.fmp.resetsAt}.
            </p>
          ) : null}
          {cfg.finnhub ? (
            <p>
              Finnhub: <span className="tabular">{budget.finnhub.usedLastMinute}</span> קריאות בדקה האחרונה, מתוך <span className="tabular">{budget.finnhub.limit}</span>.
            </p>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
