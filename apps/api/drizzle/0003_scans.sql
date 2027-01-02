CREATE TABLE "scan_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"text" text NOT NULL,
	"checked_by" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scan_texts" ADD CONSTRAINT "scan_texts_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_texts" ADD CONSTRAINT "scan_texts_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_texts" ADD CONSTRAINT "scan_texts_checked_by_people_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scan_texts_submission" ON "scan_texts" USING btree ("submission_id");--> statement-breakpoint
CREATE TRIGGER scan_texts_add_only BEFORE UPDATE OR DELETE ON "scan_texts" FOR EACH ROW EXECUTE FUNCTION refuse_change();--> statement-breakpoint
CREATE TRIGGER scan_texts_no_truncate BEFORE TRUNCATE ON "scan_texts" FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();
