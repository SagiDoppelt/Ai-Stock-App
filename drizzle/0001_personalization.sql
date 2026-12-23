CREATE TABLE "content_feedback" (
	"user_id" text NOT NULL,
	"content_id" text NOT NULL,
	"vote" text NOT NULL,
	"topics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"symbols" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_feedback_user_id_content_id_pk" PRIMARY KEY("user_id","content_id")
);
--> statement-breakpoint
CREATE TABLE "content_items" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"source" text NOT NULL,
	"url" text,
	"published_at" timestamp with time zone NOT NULL,
	"symbols" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"topics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"category" text NOT NULL,
	"importance" double precision NOT NULL,
	"reliability" text NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dedupe_key" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_impressions" (
	"user_id" text NOT NULL,
	"content_id" text NOT NULL,
	"position" integer NOT NULL,
	"slot" text NOT NULL,
	"score" double precision NOT NULL,
	"reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"shown_count" integer DEFAULT 1 NOT NULL,
	"first_shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_impressions_user_id_content_id_pk" PRIMARY KEY("user_id","content_id")
);
--> statement-breakpoint
CREATE TABLE "learned_preferences" (
	"user_id" text NOT NULL,
	"key_type" text NOT NULL,
	"key" text NOT NULL,
	"positive" double precision DEFAULT 0 NOT NULL,
	"negative" double precision DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learned_preferences_user_id_key_type_key_pk" PRIMARY KEY("user_id","key_type","key")
);
--> statement-breakpoint
CREATE TABLE "topic_suggestions" (
	"user_id" text NOT NULL,
	"topic_id" text NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topic_suggestions_user_id_topic_id_pk" PRIMARY KEY("user_id","topic_id")
);
--> statement-breakpoint
CREATE TABLE "user_interests" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "interest_description" text;--> statement-breakpoint
ALTER TABLE "content_feedback" ADD CONSTRAINT "content_feedback_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_impressions" ADD CONSTRAINT "feed_impressions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learned_preferences" ADD CONSTRAINT "learned_preferences_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_suggestions" ADD CONSTRAINT "topic_suggestions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_interests" ADD CONSTRAINT "user_interests_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "content_dedupe_unique" ON "content_items" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "content_published_idx" ON "content_items" USING btree ("published_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_interests_unique" ON "user_interests" USING btree ("user_id","kind","value");--> statement-breakpoint
-- Copy interests that users already saved (free-form strings in user_preferences.interests)
-- into the new table. Known names become topics, anything else becomes a custom interest.
-- The old column is left untouched.
INSERT INTO "user_interests" ("id", "user_id", "kind", "value")
SELECT gen_random_uuid()::text, p."user_id",
       CASE WHEN m."topic" IS NULL THEN 'custom' ELSE 'topic' END,
       COALESCE(m."topic", btrim(i."v"))
FROM "user_preferences" p
CROSS JOIN LATERAL jsonb_array_elements_text(p."interests") AS i("v")
LEFT JOIN (VALUES
  ('ai','ai'),('artificial intelligence','ai'),('semiconductors','semiconductors'),('chips','semiconductors'),
  ('energy','energy'),('defense','defense'),('financials','banks'),('healthcare','healthcare'),
  ('technology','cloud'),('utilities','power_infrastructure'),('consumer','consumer'),('industrials','industrials'),
  ('materials','materials'),('real estate','real_estate'),('transportation','airlines'),('communication','communication')
) AS m("legacy", "topic") ON lower(btrim(i."v")) = m."legacy"
WHERE btrim(i."v") <> ''
ON CONFLICT DO NOTHING;
