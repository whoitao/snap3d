ALTER TABLE "roles" ADD COLUMN "max_projects" integer;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_max_projects_check" CHECK ("roles"."max_projects" is null or "roles"."max_projects" > 0);--> statement-breakpoint
UPDATE "roles" SET "max_projects" = 5 WHERE "code" = 'user' AND "max_projects" IS NULL;--> statement-breakpoint
INSERT INTO "roles" ("code", "name", "description", "permissions", "max_projects", "is_system", "sort_order")
VALUES
  ('lite', 'Lite', 'Lite 会员，可创建 20 个项目，无后台权限', '{}', 20, true, 4),
  ('pro', 'Pro', 'Pro 会员，可创建 50 个项目，无后台权限', '{}', 50, true, 5),
  ('ultra', 'Ultra', 'Ultra 会员，可创建 100 个项目，无后台权限', '{}', 100, true, 6)
ON CONFLICT ("code") DO NOTHING;
