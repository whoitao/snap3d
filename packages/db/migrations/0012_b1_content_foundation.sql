CREATE TABLE "asset_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(120) NOT NULL,
	"name" varchar(160) NOT NULL,
	"format" varchar(16) NOT NULL,
	"path" text NOT NULL,
	"bytes" bigint DEFAULT 0 NOT NULL,
	"triangle_count" integer DEFAULT 0 NOT NULL,
	"vertex_count" integer DEFAULT 0 NOT NULL,
	"mesh_count" integer DEFAULT 0 NOT NULL,
	"manifest" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"thumbnail_url" text,
	"license" varchar(80),
	"license_url" text,
	"vendor" varchar(160),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_models_format_check" CHECK ("asset_models"."format" in ('glb', 'gltf', 'obj', 'stl'))
);
--> statement-breakpoint
CREATE TABLE "scene_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(120) NOT NULL,
	"project_type_id" uuid NOT NULL,
	"scene" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 3 NOT NULL,
	"thumbnail_url" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_templates_schema_version_check" CHECK ("scene_templates"."schema_version" in (2, 3))
);
--> statement-breakpoint
CREATE TABLE "scene_template_translations" (
	"template_id" uuid NOT NULL,
	"locale" varchar(15) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_template_translations_template_id_locale_pk" PRIMARY KEY("template_id","locale")
);
--> statement-breakpoint
CREATE TABLE "thumbnail_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" varchar(24) NOT NULL,
	"entity_id" uuid NOT NULL,
	"status" varchar(16) DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"requested_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "thumbnail_jobs_entity_type_check" CHECK ("thumbnail_jobs"."entity_type" in ('asset', 'material', 'environment', 'light', 'template', 'project_type')),
	CONSTRAINT "thumbnail_jobs_status_check" CHECK ("thumbnail_jobs"."status" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "thumbnail_jobs_attempts_check" CHECK ("thumbnail_jobs"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "asset_presets" DROP CONSTRAINT "asset_presets_kind_check";
--> statement-breakpoint
ALTER TABLE "project_types" DROP CONSTRAINT "project_types_unit_check";
--> statement-breakpoint
ALTER TABLE "project_types" DROP CONSTRAINT "project_types_display_unit_check";
--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "family_key" varchar(120);
--> statement-breakpoint
ALTER TABLE "asset_presets" ADD COLUMN "variant_params" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "asset_models" ADD CONSTRAINT "asset_models_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "scene_templates" ADD CONSTRAINT "scene_templates_project_type_id_project_types_id_fk" FOREIGN KEY ("project_type_id") REFERENCES "public"."project_types"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "scene_templates" ADD CONSTRAINT "scene_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "scene_template_translations" ADD CONSTRAINT "scene_template_translations_template_id_scene_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."scene_templates"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "scene_template_translations" ADD CONSTRAINT "scene_template_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "thumbnail_jobs" ADD CONSTRAINT "thumbnail_jobs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "asset_models_key_unique" ON "asset_models" USING btree ("key");
--> statement-breakpoint
CREATE INDEX "asset_models_active_idx" ON "asset_models" USING btree ("is_active");
--> statement-breakpoint
CREATE UNIQUE INDEX "scene_templates_key_unique" ON "scene_templates" USING btree ("key");
--> statement-breakpoint
CREATE UNIQUE INDEX "scene_templates_default_per_type" ON "scene_templates" USING btree ("project_type_id") WHERE "scene_templates"."is_default";
--> statement-breakpoint
CREATE INDEX "scene_templates_project_type_sort_idx" ON "scene_templates" USING btree ("project_type_id","sort_order");
--> statement-breakpoint
CREATE INDEX "scene_templates_active_idx" ON "scene_templates" USING btree ("is_active");
--> statement-breakpoint
CREATE INDEX "scene_template_translations_locale_idx" ON "scene_template_translations" USING btree ("locale");
--> statement-breakpoint
CREATE UNIQUE INDEX "thumbnail_jobs_pending_uniq" ON "thumbnail_jobs" USING btree ("entity_type","entity_id") WHERE "thumbnail_jobs"."status" in ('queued', 'running');
--> statement-breakpoint
CREATE INDEX "thumbnail_jobs_status_idx" ON "thumbnail_jobs" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "thumbnail_jobs_entity_idx" ON "thumbnail_jobs" USING btree ("entity_type","entity_id");
--> statement-breakpoint
CREATE INDEX "asset_presets_family_idx" ON "asset_presets" USING btree ("project_type_id","family_key") WHERE "asset_presets"."family_key" is not null;
--> statement-breakpoint
ALTER TABLE "asset_presets" ADD CONSTRAINT "asset_presets_kind_check" CHECK ("asset_presets"."kind" in ('primitive', 'procedural', 'composite'));
--> statement-breakpoint
ALTER TABLE "project_types" ADD CONSTRAINT "project_types_unit_check" CHECK ("project_types"."unit" in ('m', 'cm', 'mm'));
--> statement-breakpoint
ALTER TABLE "project_types" ADD CONSTRAINT "project_types_display_unit_check" CHECK ("project_types"."display_unit" in ('m', 'cm', 'mm'));
