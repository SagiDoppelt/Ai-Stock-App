/**
 * Database schema (PostgreSQL, Drizzle ORM).
 * The first four tables follow Better Auth's core schema.
 * Every user-owned table references user.id with ON DELETE CASCADE.
 */
import { boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, date } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------------------------------------------------------------- auth (Better Auth)
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // Who may use the app. Not known to Better Auth, so users cannot set these through its API.
  accessStatus: text("access_status").$type<"pending" | "approved" | "rejected">().notNull().default("pending"),
  accessDecidedAt: ts("access_decided_at"),
  /** Admin who decided; null when approved automatically or before approvals existed. */
  accessDecidedBy: text("access_decided_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------- app
export const userPreferences = pgTable("user_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  interests: jsonb("interests").$type<string[]>().notNull().default([]),
  favoriteSectors: jsonb("favorite_sectors").$type<string[]>().notNull().default([]),
  favoriteSymbols: jsonb("favorite_symbols").$type<string[]>().notNull().default([]),
  theme: text("theme").notNull().default("dark"),
  currency: text("currency").notNull().default("USD"),
  newsCategories: jsonb("news_categories").$type<string[]>().notNull().default([]),
  reportPreMarket: boolean("report_pre_market").notNull().default(true),
  reportPostMarket: boolean("report_post_market").notNull().default(true),
  /** Natural-language description of what the user cares about (optional). */
  interestDescription: text("interest_description"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const watchlists = pgTable(
  "watchlists",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("watchlists_user_idx").on(t.userId)],
);

export const watchlistItems = pgTable(
  "watchlist_items",
  {
    id: text("id").primaryKey(),
    watchlistId: text("watchlist_id")
      .notNull()
      .references(() => watchlists.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    addedAt: ts("added_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("watchlist_items_unique").on(t.watchlistId, t.symbol)],
);

export const portfolios = pgTable(
  "portfolios",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    baseCurrency: text("base_currency").notNull().default("USD"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("portfolios_user_idx").on(t.userId)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    portfolioId: text("portfolio_id")
      .notNull()
      .references(() => portfolios.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    type: text("type", { enum: ["buy", "sell"] }).notNull(),
    /** Null when the user entered only a stock and a purchase price. Never guessed. */
    quantity: doublePrecision("quantity"),
    price: doublePrecision("price").notNull(),
    fee: doublePrecision("fee").notNull().default(0),
    tradeDate: date("trade_date").notNull(),
    note: text("note"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("transactions_portfolio_idx").on(t.portfolioId)],
);

export const newsMetadata = pgTable(
  "news_metadata",
  {
    id: text("id").primaryKey(), // provider news id
    headline: text("headline").notNull(),
    source: text("source").notNull(),
    url: text("url"),
    publishedAt: ts("published_at").notNull(),
    category: text("category").notNull(),
    sectors: jsonb("sectors").$type<string[]>().notNull().default([]),
    symbols: jsonb("symbols").$type<string[]>().notNull().default([]),
    reliability: text("reliability").notNull(),
    aiSummary: text("ai_summary"),
    fetchedAt: ts("fetched_at").notNull().defaultNow(),
  },
  (t) => [index("news_published_idx").on(t.publishedAt)],
);

export const generatedReports = pgTable(
  "generated_reports",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["pre_market", "post_market", "research"] }).notNull(),
    marketDate: date("market_date").notNull(),
    title: text("title").notNull(),
    /** Structured, deterministic sections (numbers computed in code). */
    content: jsonb("content").notNull(),
    /** Optional AI narrative written from `content`. */
    aiNarrative: text("ai_narrative"),
    aiModel: text("ai_model"),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("reports_kind_date_unique").on(t.kind, t.marketDate)],
);

export const cachedMarketData = pgTable("cached_market_data", {
  key: text("key").primaryKey(),
  payload: jsonb("payload").notNull(),
  source: text("source").notNull(),
  expiresAt: ts("expires_at").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Outgoing calls per provider and UTC day, so daily plan limits survive restarts. */
export const providerUsage = pgTable(
  "provider_usage",
  {
    provider: text("provider").notNull(),
    day: date("day").notNull(),
    used: integer("used").notNull().default(0),
    /** Part of `used` spent by background scans. */
    scanUsed: integer("scan_used").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.provider, t.day] })],
);

export const analysisResults = pgTable(
  "analysis_results",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(), // e.g. "opportunity_scan", "ai_explanation"
    symbol: text("symbol"),
    payload: jsonb("payload").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    hits: integer("hits").notNull().default(0),
  },
  (t) => [index("analysis_kind_idx").on(t.kind, t.createdAt)],
);

// ---------------------------------------------------------------- personalization (added in 0001, additive only)

/** Interests the user chose explicitly. Kept separate from learned preferences. */
export const userInterests = pgTable(
  "user_interests",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** "topic" = a known topic id, "custom" = free text typed by the user. */
    kind: text("kind", { enum: ["topic", "custom"] }).notNull(),
    value: text("value").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("user_interests_unique").on(t.userId, t.kind, t.value)],
);

/** Normalised content shared by all users: news, official filings and detected events. */
export const contentItems = pgTable(
  "content_items",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["news", "filing", "event"] }).notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    source: text("source").notNull(),
    url: text("url"),
    publishedAt: ts("published_at").notNull(),
    symbols: jsonb("symbols").$type<string[]>().notNull().default([]),
    topics: jsonb("topics").$type<string[]>().notNull().default([]),
    category: text("category").notNull(),
    importance: doublePrecision("importance").notNull(),
    reliability: text("reliability").notNull(),
    isDemo: boolean("is_demo").notNull().default(false),
    evidence: jsonb("evidence").$type<{ label: string; value: string; source: string; asOf: string | null }[]>().notNull().default([]),
    dedupeKey: text("dedupe_key").notNull(),
    fetchedAt: ts("fetched_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("content_dedupe_unique").on(t.dedupeKey), index("content_published_idx").on(t.publishedAt)],
);

export const contentFeedback = pgTable(
  "content_feedback",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    contentId: text("content_id").notNull(),
    vote: text("vote", { enum: ["yes", "no", "skip"] }).notNull(),
    /** Topics and symbols at the time of the vote, so undo subtracts exactly what was added. */
    topics: jsonb("topics").$type<string[]>().notNull().default([]),
    symbols: jsonb("symbols").$type<string[]>().notNull().default([]),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.contentId] })],
);

/** Preferences inferred from feedback (positive / negative counts per topic or company). */
export const learnedPreferences = pgTable(
  "learned_preferences",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    keyType: text("key_type", { enum: ["topic", "symbol"] }).notNull(),
    key: text("key").notNull(),
    positive: doublePrecision("positive").notNull().default(0),
    negative: doublePrecision("negative").notNull().default(0),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.keyType, t.key] })],
);

/** What was shown to whom, where, with which score and explanation. */
export const feedImpressions = pgTable(
  "feed_impressions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    contentId: text("content_id").notNull(),
    position: integer("position").notNull(),
    slot: text("slot").notNull(),
    score: doublePrecision("score").notNull(),
    reasons: jsonb("reasons").$type<string[]>().notNull().default([]),
    shownCount: integer("shown_count").notNull().default(1),
    firstShownAt: ts("first_shown_at").notNull().defaultNow(),
    lastShownAt: ts("last_shown_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.contentId] })],
);

export const topicSuggestions = pgTable(
  "topic_suggestions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    topicId: text("topic_id").notNull(),
    status: text("status", { enum: ["followed", "dismissed"] }).notNull(),
    reason: text("reason"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.topicId] })],
);

// ---------------------------------------------------------------- in-app assistant (added in 0004, additive only)

export const assistantConversations = pgTable(
  "assistant_conversations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("assistant_conversations_user_idx").on(t.userId, t.updatedAt)],
);

export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: text("id").primaryKey(),
    /** Insertion order inside a conversation. */
    seq: serial("seq").notNull(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => assistantConversations.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    text: text("text").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("assistant_messages_conversation_idx").on(t.conversationId, t.seq)],
);

/** Changes the assistant proposed. Nothing runs until the user confirms the row in the UI. */
export const assistantActions = pgTable(
  "assistant_actions",
  {
    id: text("id").primaryKey(),
    seq: serial("seq").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => assistantConversations.id, { onDelete: "cascade" }),
    /** The assistant message that shows the confirm card. */
    messageId: text("message_id").notNull(),
    payload: jsonb("payload").notNull(),
    summary: text("summary").notNull(),
    status: text("status", { enum: ["pending", "done", "cancelled", "failed"] }).notNull().default("pending"),
    error: text("error"),
    createdAt: ts("created_at").notNull().defaultNow(),
    resolvedAt: ts("resolved_at"),
  },
  (t) => [index("assistant_actions_conversation_idx").on(t.conversationId, t.seq)],
);

/** AI use per day. `scope` is a user id or "*" (everyone) for assistant messages, with an "explain:" prefix for explanations. */
export const assistantUsage = pgTable(
  "assistant_usage",
  {
    scope: text("scope").notNull(),
    day: date("day").notNull(),
    used: integer("used").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.scope, t.day] })],
);
