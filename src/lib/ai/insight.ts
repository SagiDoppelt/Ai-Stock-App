/** Shape of every AI explanation: one clear bottom line and a few facts. Shared by server and client. */
import { z } from "zod";

export const MAX_POINTS = 3;

export const insightSchema = z.object({
  /** positive / negative for the company or holding; neutral = not material, or no clear implication. */
  sentiment: z.enum(["positive", "negative", "neutral"]),
  bottomLine: z.string().trim().min(1),
  points: z.array(z.string().trim().min(1)).transform((p) => p.slice(0, MAX_POINTS)),
  watch: z.string().trim().nullable().transform((w) => w || null),
});
export type Insight = z.infer<typeof insightSchema>;

/** Sent to the API as `output_config.format`. Lengths and counts are not supported there, so the prompt sets them. */
export const INSIGHT_JSON_SCHEMA = {
  type: "object",
  properties: {
    sentiment: { type: "string", enum: ["positive", "negative", "neutral"] },
    bottomLine: { type: "string", description: "One short sentence: what this means and why" },
    points: { type: "array", items: { type: "string" }, description: "2-3 short supporting facts from the input" },
    watch: { type: ["string", "null"], description: "The main risk or thing to watch, in one short line, or null" },
  },
  required: ["sentiment", "bottomLine", "points", "watch"],
  additionalProperties: false,
};

/** Reads a stored or returned insight. Null for anything else, e.g. reports saved as free text by older versions. */
export function parseInsight(raw: string): Insight | null {
  try {
    return insightSchema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}
