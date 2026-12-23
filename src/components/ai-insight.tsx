import type { Insight } from "@/lib/ai/insight";
import { Badge } from "@/components/ui/primitives";

const SENTIMENT = {
  positive: { tone: "up", label: "חיובי" },
  negative: { tone: "down", label: "שלילי" },
  neutral: { tone: "neutral", label: "ניטרלי" },
} as const;

/** One AI explanation: badge, bottom line, a few facts and what to watch. */
export function AiInsight({ insight }: { insight: Insight }) {
  const s = SENTIMENT[insight.sentiment];
  return (
    <div className="space-y-2 text-sm leading-relaxed" data-testid="ai-insight">
      <Badge tone={s.tone}>{s.label}</Badge>
      <p className="font-semibold">{insight.bottomLine}</p>
      {insight.points.length ? (
        <ul className="list-disc space-y-1 ps-5">
          {insight.points.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      ) : null}
      {insight.watch ? <p className="text-xs text-muted">מה לעקוב: {insight.watch}</p> : null}
    </div>
  );
}
