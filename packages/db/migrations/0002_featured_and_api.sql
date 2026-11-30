-- M8 平台化：projects 新增精选治理字段，api_keys 扩展只读公开 API scope。

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS featured_sort integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS projects_featured_idx
  ON projects (featured, featured_sort)
  WHERE deleted_at IS NULL AND status = 'published';
