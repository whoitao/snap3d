CREATE TABLE "asset_preset_translations" (
	"asset_preset_id" uuid NOT NULL,
	"locale" varchar(15) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_preset_translations_asset_preset_id_locale_pk" PRIMARY KEY("asset_preset_id","locale")
);
--> statement-breakpoint
CREATE TABLE "environment_translations" (
	"environment_id" uuid NOT NULL,
	"locale" varchar(15) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "environment_translations_environment_id_locale_pk" PRIMARY KEY("environment_id","locale")
);
--> statement-breakpoint
CREATE TABLE "material_translations" (
	"material_id" uuid NOT NULL,
	"locale" varchar(15) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "material_translations_material_id_locale_pk" PRIMARY KEY("material_id","locale")
);
--> statement-breakpoint
CREATE TABLE "project_type_translations" (
	"project_type_id" uuid NOT NULL,
	"locale" varchar(15) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_type_translations_project_type_id_locale_pk" PRIMARY KEY("project_type_id","locale")
);
--> statement-breakpoint
ALTER TABLE "asset_preset_translations" ADD CONSTRAINT "asset_preset_translations_asset_preset_id_asset_presets_id_fk" FOREIGN KEY ("asset_preset_id") REFERENCES "public"."asset_presets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_preset_translations" ADD CONSTRAINT "asset_preset_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_translations" ADD CONSTRAINT "environment_translations_environment_id_environments_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_translations" ADD CONSTRAINT "environment_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_translations" ADD CONSTRAINT "material_translations_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_translations" ADD CONSTRAINT "material_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_type_translations" ADD CONSTRAINT "project_type_translations_project_type_id_project_types_id_fk" FOREIGN KEY ("project_type_id") REFERENCES "public"."project_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_type_translations" ADD CONSTRAINT "project_type_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_preset_translations_locale_idx" ON "asset_preset_translations" USING btree ("locale");--> statement-breakpoint
CREATE INDEX "environment_translations_locale_idx" ON "environment_translations" USING btree ("locale");--> statement-breakpoint
CREATE INDEX "material_translations_locale_idx" ON "material_translations" USING btree ("locale");--> statement-breakpoint
CREATE INDEX "project_type_translations_locale_idx" ON "project_type_translations" USING btree ("locale");--> statement-breakpoint
-- 一次性回填：把主表内容写入默认语言翻译行，保证默认语言覆盖率 100%。
INSERT INTO "project_type_translations" ("project_type_id", "locale", "name", "description")
SELECT p."id", l."code", p."name", p."description"
FROM "project_types" p
JOIN "languages" l ON l."is_default" = true
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "material_translations" ("material_id", "locale", "name")
SELECT m."id", l."code", m."name"
FROM "materials" m
JOIN "languages" l ON l."is_default" = true
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "environment_translations" ("environment_id", "locale", "name")
SELECT e."id", l."code", e."name"
FROM "environments" e
JOIN "languages" l ON l."is_default" = true
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "asset_preset_translations" ("asset_preset_id", "locale", "name")
SELECT a."id", l."code", a."name"
FROM "asset_presets" a
JOIN "languages" l ON l."is_default" = true
ON CONFLICT DO NOTHING;