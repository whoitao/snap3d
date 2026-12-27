ALTER TABLE "project_shares" ADD COLUMN "allow_multiplayer" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_shares" ADD COLUMN "max_players" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_shares" ADD CONSTRAINT "project_shares_max_players_check" CHECK ("project_shares"."max_players" between 1 and 20);