-- Accounts that exist before this change keep their access; new ones wait for approval.
ALTER TABLE "user" ADD COLUMN "access_status" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "access_status" SET DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "access_decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "access_decided_by" text;
