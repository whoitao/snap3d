-- C1.8 内容数据卫生：驳回素材下架、标签词表规范化。
-- 仅数据修复，不改结构与语义；上线前先在生产只读执行同款 SELECT 计数。
BEGIN;

DO $$
DECLARE
  rejected_before integer;
  rejected_after integer;
  invalid_before integer;
  invalid_after integer;
BEGIN
  SELECT count(*) INTO rejected_before
  FROM asset_presets
  WHERE review_status = 'rejected' AND is_active;

  SELECT count(*) INTO invalid_before
  FROM asset_presets
  WHERE EXISTS (
    SELECT 1
    FROM unnest(tags) AS tag
    WHERE tag !~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$'
  );

  RAISE NOTICE 'C1.8 before: rejected_active=%, invalid_tags_rows=%', rejected_before, invalid_before;

  -- 1) rejected 不允许上架。
  UPDATE asset_presets
  SET is_active = false,
      updated_at = now()
  WHERE review_status = 'rejected'
    AND is_active;

  -- 2) 标签统一小写、去空白、去重；历史自由标签加 legacy: 前缀保留语义。
  WITH normalized AS (
    SELECT
      id,
      COALESCE(
        array_agg(DISTINCT normalized_tag ORDER BY normalized_tag)
          FILTER (WHERE normalized_tag <> ''),
        '{}'::text[]
      ) AS next_tags
    FROM (
      SELECT
        id,
        left(
          CASE
            WHEN lower(btrim(tag)) ~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$'
              THEN lower(btrim(tag))
            ELSE 'legacy:' || COALESCE(
              NULLIF(
                regexp_replace(
                  regexp_replace(lower(btrim(tag)), '[^a-z0-9._-]+', '-', 'g'),
                  '^[^a-z0-9]+',
                  ''
                ),
                ''
              ),
              substr(md5(lower(btrim(tag))), 1, 12)
            )
          END,
          40
        ) AS normalized_tag
      FROM asset_presets
      CROSS JOIN LATERAL unnest(tags) AS tag
      WHERE btrim(tag) <> ''
    ) AS expanded
    GROUP BY id
  )
  UPDATE asset_presets AS preset
  SET tags = normalized.next_tags,
      updated_at = now()
  FROM normalized
  WHERE preset.id = normalized.id
    AND preset.tags IS DISTINCT FROM normalized.next_tags;

  SELECT count(*) INTO rejected_after
  FROM asset_presets
  WHERE review_status = 'rejected' AND is_active;

  SELECT count(*) INTO invalid_after
  FROM asset_presets
  WHERE EXISTS (
    SELECT 1
    FROM unnest(tags) AS tag
    WHERE tag !~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$'
  );

  RAISE NOTICE 'C1.8 after: rejected_active=%, invalid_tags_rows=%', rejected_after, invalid_after;

  IF rejected_after <> 0 THEN
    RAISE EXCEPTION 'C1.8 hygiene failed: % rejected assets are still active', rejected_after;
  END IF;
  IF invalid_after <> 0 THEN
    RAISE EXCEPTION 'C1.8 hygiene failed: % rows still have invalid tags', invalid_after;
  END IF;
END $$;

COMMIT;
