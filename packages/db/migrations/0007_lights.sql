CREATE TABLE "lights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(80) NOT NULL,
	"project_type_id" uuid,
	"kind" varchar(20) NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"thumbnail_url" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lights_kind_check" CHECK ("lights"."kind" in ('ambient', 'hemisphere', 'directional', 'point', 'spot'))
);
--> statement-breakpoint
CREATE TABLE "light_translations" (
	"light_id" uuid NOT NULL,
	"locale" varchar(15) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "light_translations_light_id_locale_pk" PRIMARY KEY("light_id","locale")
);
--> statement-breakpoint
ALTER TABLE "lights" ADD CONSTRAINT "lights_project_type_id_project_types_id_fk" FOREIGN KEY ("project_type_id") REFERENCES "public"."project_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "light_translations" ADD CONSTRAINT "light_translations_light_id_lights_id_fk" FOREIGN KEY ("light_id") REFERENCES "public"."lights"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "light_translations" ADD CONSTRAINT "light_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lights_key_unique" ON "lights" USING btree ("key");--> statement-breakpoint
CREATE INDEX "lights_project_type_idx" ON "lights" USING btree ("project_type_id");--> statement-breakpoint
CREATE INDEX "lights_active_sort_idx" ON "lights" USING btree ("is_active","sort_order");--> statement-breakpoint
CREATE INDEX "light_translations_locale_idx" ON "light_translations" USING btree ("locale");
