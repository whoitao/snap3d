ALTER TABLE "project_versions" ADD COLUMN "node_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "triangle_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "byte_size" bigint DEFAULT 0 NOT NULL;
