CREATE TABLE "blocked_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"name" text NOT NULL,
	"threat" text NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "blocked_files" ADD CONSTRAINT "blocked_files_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blocked_files_submission" ON "blocked_files" USING btree ("submission_id");--> statement-breakpoint
CREATE TRIGGER blocked_files_add_only BEFORE UPDATE OR DELETE ON "blocked_files" FOR EACH ROW EXECUTE FUNCTION refuse_change();--> statement-breakpoint
CREATE TRIGGER blocked_files_no_truncate BEFORE TRUNCATE ON "blocked_files" FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();
