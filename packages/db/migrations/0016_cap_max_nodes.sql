UPDATE "project_types"
SET "config" = jsonb_set(
  CASE
    WHEN jsonb_typeof("config" -> 'sceneLimits') = 'object' THEN "config"
    ELSE jsonb_set(COALESCE("config", '{}'::jsonb), '{sceneLimits}', '{}'::jsonb, true)
  END,
  '{sceneLimits,maxNodes}',
  '1000'::jsonb,
  true
)
WHERE COALESCE(("config" -> 'sceneLimits' ->> 'maxNodes')::int, 0) > 1000;--> statement-breakpoint
