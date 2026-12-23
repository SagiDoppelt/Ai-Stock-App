/** Request validation schemas (zod). Shared by API routes and forms. */
import { z } from "zod";

export const symbolSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9.\-]{0,9}$/, "סימול מניה לא תקין");

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "יש להשתמש בפורמט YYYY-MM-DD")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "תאריך לא תקין");

const positiveNumber = z.coerce.number().positive("הכמות חייבת להיות חיובית").max(1e9);

export const transactionSchema = z
  .object({
    symbol: symbolSchema,
    type: z.enum(["buy", "sell"]).default("buy"),
    /** Null or missing = the user did not say how many shares. */
    quantity: z.union([z.null(), positiveNumber]).default(null),
    price: z.coerce.number().min(0, "המחיר לא יכול להיות שלילי").max(1e7),
    fee: z.coerce.number().min(0).max(1e6).default(0),
    date: isoDateSchema
      .refine((d) => d <= new Date(Date.now() + 86400000).toISOString().slice(0, 10), "תאריך העסקה לא יכול להיות בעתיד")
      .default(() => new Date().toISOString().slice(0, 10)),
    note: z.string().trim().max(500).nullish(),
  })
  .refine((t) => t.quantity != null || t.price > 0, { path: ["price"], message: "יש להזין מחיר קנייה גדול מאפס" })
  .refine((t) => t.quantity != null || t.type === "buy", { path: ["quantity"], message: "כדי לרשום מכירה צריך להזין כמות" });

export const nameSchema = z.object({ name: z.string().trim().min(1, "חובה להזין שם").max(60) });

export const watchItemSchema = z.object({ symbol: symbolSchema, watchlistId: z.string().uuid().optional() });

const shortList = z.array(z.string().trim().min(1).max(40)).max(30);

export const preferencesSchema = z.object({
  interests: shortList,
  favoriteSectors: shortList,
  favoriteSymbols: z.array(symbolSchema).max(50),
  theme: z.enum(["dark", "light"]),
  currency: z.enum(["USD"]),
  newsCategories: shortList,
  reportPreMarket: z.boolean(),
  reportPostMarket: z.boolean(),
});

export const aiExplainSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stock"), symbol: symbolSchema }),
  z.object({ type: z.literal("news"), newsId: z.string().max(100) }),
  z.object({ type: z.literal("opportunity"), opportunityId: z.string().max(200) }),
  z.object({ type: z.literal("report"), reportId: z.string().uuid() }),
  z.object({ type: z.literal("content"), contentId: z.string().min(1).max(200) }),
]);

export const reportKindSchema = z.enum(["pre_market", "post_market"]);

// ---------------------------------------------------------------- personalization
export const feedbackSchema = z.object({
  contentId: z.string().min(1).max(200),
  /** null removes (undoes) the vote. */
  vote: z.enum(["yes", "no", "skip"]).nullable(),
});

export const addInterestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("topic"), value: z.string().regex(/^[a-z_]{2,40}$/, "נושא לא מוכר") }),
  z.object({ kind: z.literal("custom"), value: z.string().trim().min(2, "לפחות 2 תווים").max(60, "עד 60 תווים") }),
]);

export const interestDescriptionSchema = z.object({ description: z.string().trim().max(1000, "עד 1000 תווים") });

export const resetLearnedSchema = z.object({
  keyType: z.enum(["topic", "symbol"]).optional(),
  key: z.string().max(60).optional(),
});

export const topicSuggestionSchema = z.object({
  topicId: z.string().regex(/^[a-z_]{2,40}$/),
  action: z.enum(["follow", "dismiss"]),
  reason: z.string().max(500).nullish(),
});

// ---------------------------------------------------------------- assistant
export const assistantMessageSchema = z.object({
  conversationId: z.string().uuid().nullish(),
  message: z.string().trim().min(1, "כתבו שאלה").max(1000, "עד 1000 תווים"),
});

export const assistantDecisionSchema = z.object({ decision: z.enum(["confirm", "cancel"]) });
