CREATE TABLE "languages" (
	"code" varchar(15) PRIMARY KEY NOT NULL,
	"native_name" varchar(80) NOT NULL,
	"direction" varchar(3) DEFAULT 'ltr' NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "languages_direction_check" CHECK ("languages"."direction" in ('ltr', 'rtl'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "languages_single_default_idx" ON "languages" USING btree ("is_default") WHERE "languages"."is_default" = true;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "featured_sort" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projects_featured_idx" ON "projects" USING btree ("featured", "featured_sort") WHERE "projects"."deleted_at" IS NULL AND "projects"."status" = 'published';