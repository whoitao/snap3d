CREATE TABLE "site_settings" (
  "id" varchar(40) PRIMARY KEY NOT NULL,
  "maintenance_enabled" boolean DEFAULT false NOT NULL,
  "maintenance_message_zh" text,
  "maintenance_message_en" text,
  "updated_by" varchar(320),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
INSERT INTO "site_settings" ("id") VALUES ('default') ON CONFLICT ("id") DO NOTHING;
