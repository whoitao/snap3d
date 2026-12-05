CREATE TABLE "project_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" varchar(160) NOT NULL,
	"format" varchar(10) NOT NULL,
	"path" text NOT NULL,
	"bytes" integer NOT NULL,
	"triangle_count" integer NOT NULL,
	"vertex_count" integer NOT NULL,
	"mesh_count" integer DEFAULT 0 NOT NULL,
	"status" varchar(20) DEFAULT 'ready' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_models_format_check" CHECK ("project_models"."format" in ('glb', 'gltf', 'obj', 'stl')),
	CONSTRAINT "project_models_status_check" CHECK ("project_models"."status" in ('ready', 'missing', 'failed')),
	CONSTRAINT "project_models_bytes_check" CHECK ("project_models"."bytes" > 0),
	CONSTRAINT "project_models_triangle_count_check" CHECK ("project_models"."triangle_count" >= 0),
	CONSTRAINT "project_models_vertex_count_check" CHECK ("project_models"."vertex_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "project_models" ADD CONSTRAINT "project_models_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_models" ADD CONSTRAINT "project_models_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_models_project_idx" ON "project_models" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_models_owner_idx" ON "project_models" USING btree ("owner_id");
