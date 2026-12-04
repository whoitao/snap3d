ALTER TABLE "asset_presets" ADD COLUMN "source" varchar(20) DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "review_status" varchar(20) DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "bbox" jsonb;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "anchors" jsonb;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "metrics" jsonb;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD CONSTRAINT "asset_presets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD CONSTRAINT "asset_presets_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "asset_presets" SET "review_status" = 'approved' WHERE "is_system" = true;--> statement-breakpoint
ALTER TABLE "asset_presets" ADD CONSTRAINT "asset_presets_source_check" CHECK ("asset_presets"."source" in ('system', 'manual', 'editor'));--> statement-breakpoint
ALTER TABLE "asset_presets" ADD CONSTRAINT "asset_presets_review_status_check" CHECK ("asset_presets"."review_status" in ('pending', 'approved', 'rejected'));--> statement-breakpoint
ALTER TABLE "asset_presets" ADD CONSTRAINT "asset_presets_review_note_check" CHECK ("asset_presets"."review_status" <> 'rejected' OR ("asset_presets"."review_note" IS NOT NULL AND length(btrim("asset_presets"."review_note")) > 0));--> statement-breakpoint
CREATE INDEX "asset_presets_review_status_idx" ON "asset_presets" USING btree ("review_status");--> statement-breakpoint
CREATE INDEX "asset_presets_created_by_idx" ON "asset_presets" USING btree ("created_by");
