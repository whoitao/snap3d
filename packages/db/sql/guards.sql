-- Snap3D 数据库守卫与 RLS 基线
-- 由 src/migrator.ts 在 Drizzle 迁移之后幂等执行，所有语句均可重复运行。

-- ---------------------------------------------------------------------------
-- RLS 基线（PRD 4.2 / 7.7）
-- API 使用 Postgres 连接（表 owner，绕过 RLS）；Supabase 的 anon / authenticated
-- 角色没有任何策略，默认拒绝。后续引入 Supabase Auth 时再按需添加策略。
-- ---------------------------------------------------------------------------
ALTER TABLE IF EXISTS roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS project_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS project_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS environments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS asset_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS lights ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS project_type_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS material_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS environment_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS asset_preset_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS light_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS project_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS export_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS audit_logs ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- project_types.code 创建后不可修改（稳定标识被项目与场景引用）
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION s3d_guard_project_type_code_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.code <> OLD.code THEN
    RAISE EXCEPTION 'project_types.code is immutable (id=%)', OLD.id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_types_code_immutable ON project_types;
CREATE TRIGGER project_types_code_immutable
BEFORE UPDATE OF code ON project_types
FOR EACH ROW
EXECUTE FUNCTION s3d_guard_project_type_code_immutable();

-- ---------------------------------------------------------------------------
-- 系统角色 / 素材 / 环境 / 素材预设禁止物理删除，只能下架（is_active = false）
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION s3d_guard_system_row_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.is_system THEN
    RAISE EXCEPTION 'system row in % cannot be deleted; deactivate it instead', TG_TABLE_NAME
      USING ERRCODE = '23514';
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS roles_system_delete_guard ON roles;
CREATE TRIGGER roles_system_delete_guard
BEFORE DELETE ON roles
FOR EACH ROW
EXECUTE FUNCTION s3d_guard_system_row_delete();

DROP TRIGGER IF EXISTS materials_system_delete_guard ON materials;
CREATE TRIGGER materials_system_delete_guard
BEFORE DELETE ON materials
FOR EACH ROW
EXECUTE FUNCTION s3d_guard_system_row_delete();

DROP TRIGGER IF EXISTS environments_system_delete_guard ON environments;
CREATE TRIGGER environments_system_delete_guard
BEFORE DELETE ON environments
FOR EACH ROW
EXECUTE FUNCTION s3d_guard_system_row_delete();

DROP TRIGGER IF EXISTS asset_presets_system_delete_guard ON asset_presets;
CREATE TRIGGER asset_presets_system_delete_guard
BEFORE DELETE ON asset_presets
FOR EACH ROW
EXECUTE FUNCTION s3d_guard_system_row_delete();

DROP TRIGGER IF EXISTS lights_system_delete_guard ON lights;
CREATE TRIGGER lights_system_delete_guard
BEFORE DELETE ON lights
FOR EACH ROW
EXECUTE FUNCTION s3d_guard_system_row_delete();

-- ---------------------------------------------------------------------------
-- 审计日志只追加：禁止 UPDATE / DELETE（PRD 2.4「日志只追加不修改」）
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION s3d_guard_audit_log_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % is not allowed', TG_OP
    USING ERRCODE = '23514';
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
CREATE TRIGGER audit_logs_no_update
BEFORE UPDATE ON audit_logs
FOR EACH ROW
EXECUTE FUNCTION s3d_guard_audit_log_immutable();

DROP TRIGGER IF EXISTS audit_logs_no_delete ON audit_logs;
CREATE TRIGGER audit_logs_no_delete
BEFORE DELETE ON audit_logs
FOR EACH ROW
EXECUTE FUNCTION s3d_guard_audit_log_immutable();

-- ---------------------------------------------------------------------------
-- projects.published_version_id → project_versions.id
-- 该外键存在 projects ↔ project_versions 循环依赖，无法在 Drizzle 建表时声明。
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'projects_published_version_fk'
  ) THEN
    ALTER TABLE projects
      ADD CONSTRAINT projects_published_version_fk
      FOREIGN KEY (published_version_id)
      REFERENCES project_versions(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;
