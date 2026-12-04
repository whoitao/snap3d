CREATE TABLE "project_textures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"url" text NOT NULL,
	"bytes" integer NOT NULL,
	"mime_type" varchar(80) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_textures_bytes_check" CHECK ("project_textures"."bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "project_textures" ADD CONSTRAINT "project_textures_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_textures" ADD CONSTRAINT "project_textures_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_textures_project_idx" ON "project_textures" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_textures_owner_idx" ON "project_textures" USING btree ("owner_id");
