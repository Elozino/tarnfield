ALTER TABLE "agent_runs" ADD COLUMN "request_hash" text;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "step" text DEFAULT 'read' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" DROP COLUMN "kind";