import type { AssetAnchors, AssetBbox, AssetMetrics } from '@snap3d/shared'
import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

const auditColumns = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}

/** 角色与权限：M2 接入 RBAC 中间件，M1 只负责种子数据。 */
export const roles = pgTable(
  'roles',
  {
    code: varchar('code', { length: 40 }).primaryKey(),
    name: varchar('name', { length: 80 }).notNull(),
    description: text('description'),
    permissions: text('permissions')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** 会员等级的项目配额；为空表示使用平台默认上限（S3D_MAX_PROJECTS）。 */
    maxProjects: integer('max_projects'),
    isSystem: boolean('is_system').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    ...auditColumns,
  },
  (table) => [
    check(
      'roles_max_projects_check',
      sql`${table.maxProjects} is null or ${table.maxProjects} > 0`,
    ),
  ],
)

/** 平台用户：邮箱与用户名大小写不敏感唯一；密码只存哈希。 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: varchar('email', { length: 320 }).notNull(),
    username: varchar('username', { length: 64 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: varchar('display_name', { length: 80 }).notNull(),
    avatarUrl: text('avatar_url'),
    roleCode: varchar('role_code', { length: 40 })
      .notNull()
      .references(() => roles.code, { onDelete: 'restrict' }),
    preferredLocale: varchar('preferred_locale', { length: 16 }).notNull().default('zh-CN'),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('users_email_unique').on(sql`lower(${table.email})`),
    uniqueIndex('users_username_unique').on(sql`lower(${table.username})`),
    index('users_role_code_idx').on(table.roleCode),
  ],
)

/** 语言维度：翻译表外键目标；全库仅允许一个默认语言。 */
export const languages = pgTable(
  'languages',
  {
    code: varchar('code', { length: 15 }).primaryKey(),
    nativeName: varchar('native_name', { length: 80 }).notNull(),
    direction: varchar('direction', { length: 3 }).notNull().default('ltr'),
    isEnabled: boolean('is_enabled').notNull().default(true),
    isDefault: boolean('is_default').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('languages_single_default_idx')
      .on(table.isDefault)
      .where(sql`${table.isDefault} = true`),
    check('languages_direction_check', sql`${table.direction} in ('ltr', 'rtl')`),
  ],
)

/** 项目类型：编辑器入口、单位、网格与默认场景模板。 */
export const projectTypes = pgTable(
  'project_types',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: varchar('code', { length: 40 }).notNull(),
    unit: varchar('unit', { length: 10 }).notNull().default('m'),
    displayUnit: varchar('display_unit', { length: 10 }).notNull().default('m'),
    gridSize: numeric('grid_size', { precision: 10, scale: 4 })
      .notNull()
      .default(sql`0.1`),
    config: jsonb('config')
      .notNull()
      .default(sql`'{}'::jsonb`),
    defaultScene: jsonb('default_scene')
      .notNull()
      .default(sql`'{}'::jsonb`),
    coverUrl: text('cover_url'),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('project_types_code_unique').on(table.code),
    index('project_types_active_sort_idx').on(table.isActive, table.sortOrder),
    check('project_types_unit_check', sql`${table.unit} in ('m', 'cm', 'mm')`),
    check('project_types_display_unit_check', sql`${table.displayUnit} in ('m', 'cm', 'mm')`),
    check('project_types_grid_size_check', sql`${table.gridSize} > 0`),
  ],
)

/** 项目：草稿场景与发布指向分离，删除使用 deleted_at 软删除。 */
export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    projectTypeId: uuid('project_type_id')
      .notNull()
      .references(() => projectTypes.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    scene: jsonb('scene')
      .notNull()
      .default(sql`'{}'::jsonb`),
    schemaVersion: integer('schema_version').notNull().default(1),
    revision: integer('revision').notNull().default(1),
    thumbnailUrl: text('thumbnail_url'),
    status: varchar('status', { length: 20 }).notNull().default('draft'),
    visibility: varchar('visibility', { length: 20 }).notNull().default('private'),
    slug: varchar('slug', { length: 160 }),
    // 外键在 sql/guards.sql 中补充，避免 projects ↔ project_versions 的循环依赖阻塞建表。
    publishedVersionId: uuid('published_version_id'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    featured: boolean('featured').notNull().default(false),
    featuredSort: integer('featured_sort').notNull().default(0),
    lastSavedAt: timestamp('last_saved_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    stats: jsonb('stats')
      .notNull()
      .default(sql`'{}'::jsonb`),
    ...auditColumns,
  },
  (table) => [
    index('projects_owner_idx').on(table.ownerId),
    index('projects_project_type_idx').on(table.projectTypeId),
    index('projects_status_idx').on(table.status),
    uniqueIndex('projects_slug_unique')
      .on(table.slug)
      .where(sql`${table.slug} is not null and ${table.deletedAt} is null`),
    check('projects_status_check', sql`${table.status} in ('draft', 'published', 'archived')`),
    check(
      'projects_visibility_check',
      sql`${table.visibility} in ('private', 'unlisted', 'public')`,
    ),
  ],
)

/** 项目版本：不可变场景快照，用于发布与历史恢复。 */
export const projectVersions = pgTable(
  'project_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    scene: jsonb('scene')
      .notNull()
      .default(sql`'{}'::jsonb`),
    label: varchar('label', { length: 120 }),
    /** 版本列表展示用的场景指标，语义与 Go `sceneMetrics` 一致，避免列表读取完整 scene。 */
    nodeCount: integer('node_count').notNull().default(0),
    triangleCount: integer('triangle_count').notNull().default(0),
    byteSize: bigint('byte_size', { mode: 'number' }).notNull().default(0),
    /** A7：该快照发布/恢复时的封面，存存储相对路径；历史版本保留自己的图片。 */
    thumbnailUrl: text('thumbnail_url'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('project_versions_project_version_unique').on(table.projectId, table.version),
    index('project_versions_project_idx').on(table.projectId),
  ],
)

/** 用户上传的项目贴图：只记录对象存储路径与元数据，二进制不进数据库。 */
export const projectTextures = pgTable(
  'project_textures',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    url: text('url').notNull(),
    bytes: integer('bytes').notNull(),
    mimeType: varchar('mime_type', { length: 80 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('project_textures_project_idx').on(table.projectId),
    index('project_textures_owner_idx').on(table.ownerId),
    check('project_textures_bytes_check', sql`${table.bytes} > 0`),
  ],
)

/** 导入模型台账：文件在独立公开桶，数据库只保存路径与校验后的统计。 */
export const projectModels = pgTable(
  'project_models',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 160 }).notNull(),
    format: varchar('format', { length: 10 }).notNull(),
    path: text('path').notNull(),
    bytes: integer('bytes').notNull(),
    triangleCount: integer('triangle_count').notNull(),
    vertexCount: integer('vertex_count').notNull(),
    meshCount: integer('mesh_count').notNull().default(0),
    status: varchar('status', { length: 20 }).notNull().default('ready'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('project_models_project_idx').on(table.projectId),
    index('project_models_owner_idx').on(table.ownerId),
    check('project_models_format_check', sql`${table.format} in ('glb', 'gltf', 'obj', 'stl')`),
    check('project_models_status_check', sql`${table.status} in ('ready', 'missing', 'failed')`),
    check('project_models_bytes_check', sql`${table.bytes} > 0`),
    check('project_models_triangle_count_check', sql`${table.triangleCount} >= 0`),
    check('project_models_vertex_count_check', sql`${table.vertexCount} >= 0`),
  ],
)

/** 材质模板：系统材质与用户材质共用一张表。 */
export const materials = pgTable(
  'materials',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: varchar('key', { length: 80 }),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    projectTypeId: uuid('project_type_id').references(() => projectTypes.id, {
      onDelete: 'set null',
    }),
    params: jsonb('params')
      .notNull()
      .default(sql`'{}'::jsonb`),
    thumbnailUrl: text('thumbnail_url'),
    isSystem: boolean('is_system').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('materials_key_unique').on(table.key),
    index('materials_owner_idx').on(table.ownerId),
    index('materials_project_type_idx').on(table.projectTypeId),
    index('materials_active_idx').on(table.isActive),
  ],
)

/** 环境预设：背景、曝光、色调映射与默认灯光组合。 */
export const environments = pgTable(
  'environments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: varchar('key', { length: 80 }).notNull(),
    projectTypeId: uuid('project_type_id').references(() => projectTypes.id, {
      onDelete: 'set null',
    }),
    config: jsonb('config')
      .notNull()
      .default(sql`'{}'::jsonb`),
    thumbnailUrl: text('thumbnail_url'),
    isSystem: boolean('is_system').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('environments_key_unique').on(table.key),
    index('environments_project_type_idx').on(table.projectTypeId),
    index('environments_active_sort_idx').on(table.isActive, table.sortOrder),
  ],
)

/** 灯光目录：入库的灯光预设，编辑器灯光列表由该表驱动。 */
export const lights = pgTable(
  'lights',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: varchar('key', { length: 80 }).notNull(),
    projectTypeId: uuid('project_type_id').references(() => projectTypes.id, {
      onDelete: 'set null',
    }),
    kind: varchar('kind', { length: 20 }).notNull(),
    config: jsonb('config')
      .notNull()
      .default(sql`'{}'::jsonb`),
    thumbnailUrl: text('thumbnail_url'),
    isSystem: boolean('is_system').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('lights_key_unique').on(table.key),
    index('lights_project_type_idx').on(table.projectTypeId),
    index('lights_active_sort_idx').on(table.isActive, table.sortOrder),
    check(
      'lights_kind_check',
      sql`${table.kind} in ('ambient', 'hemisphere', 'directional', 'point', 'spot')`,
    ),
  ],
)

/** 素材预设：基础几何体或组合节点模板。 */
export const assetPresets = pgTable(
  'asset_presets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: varchar('key', { length: 80 }).notNull(),
    projectTypeId: uuid('project_type_id').references(() => projectTypes.id, {
      onDelete: 'set null',
    }),
    category: varchar('category', { length: 40 }).notNull(),
    kind: varchar('kind', { length: 20 }).notNull().default('primitive'),
    geometry: jsonb('geometry')
      .notNull()
      .default(sql`'{}'::jsonb`),
    materialId: uuid('material_id').references(() => materials.id, { onDelete: 'set null' }),
    thumbnailUrl: text('thumbnail_url'),
    triangleCount: integer('triangle_count'),
    /** C1.4：同族素材分组；变体参数只做展示与派生，不参与渲染。 */
    familyKey: varchar('family_key', { length: 120 }),
    variantParams: jsonb('variant_params')
      .notNull()
      .default(sql`'{}'::jsonb`),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    isSystem: boolean('is_system').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    /** 素材来源：系统内置 / 后台手工录入 / 编辑器用户保存。 */
    source: varchar('source', { length: 20 }).notNull().default('system'),
    reviewStatus: varchar('review_status', { length: 20 }).notNull().default('pending'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    reviewNote: text('review_note'),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    /** C2 自动生成的资产元数据；历史数据由回填脚本补写。 */
    bbox: jsonb('bbox').$type<AssetBbox>(),
    anchors: jsonb('anchors').$type<AssetAnchors>(),
    metrics: jsonb('metrics').$type<AssetMetrics>(),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('asset_presets_key_unique').on(table.key),
    index('asset_presets_project_type_idx').on(table.projectTypeId),
    index('asset_presets_category_idx').on(table.category),
    index('asset_presets_material_idx').on(table.materialId),
    index('asset_presets_active_sort_idx').on(table.isActive, table.sortOrder),
    index('asset_presets_review_status_idx').on(table.reviewStatus),
    index('asset_presets_created_by_idx').on(table.createdBy),
    index('asset_presets_family_idx')
      .on(table.projectTypeId, table.familyKey)
      .where(sql`${table.familyKey} is not null`),
    check(
      'asset_presets_kind_check',
      sql`${table.kind} in ('primitive', 'procedural', 'composite')`,
    ),
    check('asset_presets_source_check', sql`${table.source} in ('system', 'manual', 'editor')`),
    check(
      'asset_presets_review_status_check',
      sql`${table.reviewStatus} in ('pending', 'approved', 'rejected')`,
    ),
    check(
      'asset_presets_review_note_check',
      sql`${table.reviewStatus} <> 'rejected' or (${table.reviewNote} is not null and length(btrim(${table.reviewNote})) > 0)`,
    ),
  ],
)

// —— 内容翻译表：默认语言同样写入，(entity_id, locale) 为主键 ——
const translationColumns = {
  name: varchar('name', { length: 120 }).notNull(),
  description: text('description'),
  ...auditColumns,
}

/** 项目类型翻译：locale 外键指向 languages.code，删除语言时 RESTRICT。 */
export const projectTypeTranslations = pgTable(
  'project_type_translations',
  {
    projectTypeId: uuid('project_type_id')
      .notNull()
      .references(() => projectTypes.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 15 })
      .notNull()
      .references(() => languages.code, { onDelete: 'restrict' }),
    ...translationColumns,
  },
  (table) => [
    primaryKey({ columns: [table.projectTypeId, table.locale] }),
    index('project_type_translations_locale_idx').on(table.locale),
  ],
)

/** 材质模板翻译。 */
export const materialTranslations = pgTable(
  'material_translations',
  {
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 15 })
      .notNull()
      .references(() => languages.code, { onDelete: 'restrict' }),
    ...translationColumns,
  },
  (table) => [
    primaryKey({ columns: [table.materialId, table.locale] }),
    index('material_translations_locale_idx').on(table.locale),
  ],
)

/** 环境预设翻译。 */
export const environmentTranslations = pgTable(
  'environment_translations',
  {
    environmentId: uuid('environment_id')
      .notNull()
      .references(() => environments.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 15 })
      .notNull()
      .references(() => languages.code, { onDelete: 'restrict' }),
    ...translationColumns,
  },
  (table) => [
    primaryKey({ columns: [table.environmentId, table.locale] }),
    index('environment_translations_locale_idx').on(table.locale),
  ],
)

/** 灯光目录翻译。 */
export const lightTranslations = pgTable(
  'light_translations',
  {
    lightId: uuid('light_id')
      .notNull()
      .references(() => lights.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 15 })
      .notNull()
      .references(() => languages.code, { onDelete: 'restrict' }),
    ...translationColumns,
  },
  (table) => [
    primaryKey({ columns: [table.lightId, table.locale] }),
    index('light_translations_locale_idx').on(table.locale),
  ],
)

/** 素材预设翻译。 */
export const assetPresetTranslations = pgTable(
  'asset_preset_translations',
  {
    assetPresetId: uuid('asset_preset_id')
      .notNull()
      .references(() => assetPresets.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 15 })
      .notNull()
      .references(() => languages.code, { onDelete: 'restrict' }),
    ...translationColumns,
  },
  (table) => [
    primaryKey({ columns: [table.assetPresetId, table.locale] }),
    index('asset_preset_translations_locale_idx').on(table.locale),
  ],
)

/** C1.3 公共模型素材台账：与项目私有 project_models 分离，文件在独立公开桶。 */
export const assetModels = pgTable(
  'asset_models',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: varchar('key', { length: 120 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    format: varchar('format', { length: 16 }).notNull(),
    path: text('path').notNull(),
    bytes: bigint('bytes', { mode: 'number' }).notNull().default(0),
    triangleCount: integer('triangle_count').notNull().default(0),
    vertexCount: integer('vertex_count').notNull().default(0),
    meshCount: integer('mesh_count').notNull().default(0),
    manifest: jsonb('manifest')
      .notNull()
      .default(sql`'{}'::jsonb`),
    thumbnailUrl: text('thumbnail_url'),
    license: varchar('license', { length: 80 }),
    licenseUrl: text('license_url'),
    vendor: varchar('vendor', { length: 160 }),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('asset_models_key_unique').on(table.key),
    index('asset_models_active_idx').on(table.isActive),
    check('asset_models_format_check', sql`${table.format} in ('glb', 'gltf', 'obj', 'stl')`),
  ],
)

/** C1.5 场景模板：新建项目起点；每类型最多一个默认模板。 */
export const sceneTemplates = pgTable(
  'scene_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: varchar('key', { length: 120 }).notNull(),
    projectTypeId: uuid('project_type_id')
      .notNull()
      .references(() => projectTypes.id, { onDelete: 'cascade' }),
    scene: jsonb('scene')
      .notNull()
      .default(sql`'{}'::jsonb`),
    schemaVersion: integer('schema_version').notNull().default(3),
    thumbnailUrl: text('thumbnail_url'),
    isDefault: boolean('is_default').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex('scene_templates_key_unique').on(table.key),
    uniqueIndex('scene_templates_default_per_type')
      .on(table.projectTypeId)
      .where(sql`${table.isDefault}`),
    index('scene_templates_project_type_sort_idx').on(table.projectTypeId, table.sortOrder),
    index('scene_templates_active_idx').on(table.isActive),
    check('scene_templates_schema_version_check', sql`${table.schemaVersion} in (2, 3)`),
  ],
)

export const sceneTemplateTranslations = pgTable(
  'scene_template_translations',
  {
    templateId: uuid('template_id')
      .notNull()
      .references(() => sceneTemplates.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 15 })
      .notNull()
      .references(() => languages.code, { onDelete: 'restrict' }),
    ...translationColumns,
  },
  (table) => [
    primaryKey({ columns: [table.templateId, table.locale] }),
    index('scene_template_translations_locale_idx').on(table.locale),
  ],
)

/** C1.6 缩略图任务：同实体只允许一个 queued/running，支持重试与暂停。 */
export const thumbnailJobs = pgTable(
  'thumbnail_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entityType: varchar('entity_type', { length: 24 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    status: varchar('status', { length: 16 }).notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('thumbnail_jobs_pending_uniq')
      .on(table.entityType, table.entityId)
      .where(sql`${table.status} in ('queued', 'running')`),
    index('thumbnail_jobs_status_idx').on(table.status),
    index('thumbnail_jobs_entity_idx').on(table.entityType, table.entityId),
    check(
      'thumbnail_jobs_entity_type_check',
      sql`${table.entityType} in ('asset', 'material', 'environment', 'light', 'template', 'project_type')`,
    ),
    check(
      'thumbnail_jobs_status_check',
      sql`${table.status} in ('queued', 'running', 'done', 'failed')`,
    ),
    check('thumbnail_jobs_attempts_check', sql`${table.attempts} >= 0`),
  ],
)

/** 项目分享：128 位随机 token，首期只读。 */
export const projectShares = pgTable(
  'project_shares',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    token: varchar('token', { length: 64 }).notNull(),
    mode: varchar('mode', { length: 20 }).notNull().default('view'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /** 多人漫游默认关闭；围观者不占 maxPlayers 名额。 */
    allowMultiplayer: boolean('allow_multiplayer').notNull().default(false),
    maxPlayers: integer('max_players').notNull().default(20),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('project_shares_token_unique').on(table.token),
    index('project_shares_project_idx').on(table.projectId),
    check('project_shares_mode_check', sql`${table.mode} in ('view')`),
    check('project_shares_max_players_check', sql`${table.maxPlayers} between 1 and 20`),
  ],
)

/** 接口密钥：只保存 SHA-256 哈希，明文仅展示一次。 */
export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    prefix: varchar('prefix', { length: 16 }).notNull(),
    keyHash: text('key_hash').notNull(),
    scopes: text('scopes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('api_keys_user_idx').on(table.userId)],
)

/** 导出任务：M7 接入队列后的持久化记录，M1 先建表。 */
export const exportJobs = pgTable(
  'export_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
    format: varchar('format', { length: 20 }).notNull(),
    options: jsonb('options')
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: varchar('status', { length: 20 }).notNull().default('queued'),
    fileUrl: text('file_url'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    errorCode: varchar('error_code', { length: 40 }),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    index('export_jobs_project_idx').on(table.projectId),
    index('export_jobs_status_idx').on(table.status),
    check('export_jobs_format_check', sql`${table.format} in ('glb', 'gltf', 'obj', 'stl')`),
    check(
      'export_jobs_status_check',
      sql`${table.status} in ('queued', 'running', 'succeeded', 'failed')`,
    ),
  ],
)

/** 站点级配置：单例行，id 固定为 default。 */
export const siteSettings = pgTable('site_settings', {
  id: varchar('id', { length: 40 }).primaryKey(),
  maintenanceEnabled: boolean('maintenance_enabled').notNull().default(false),
  maintenanceMessageZh: text('maintenance_message_zh'),
  maintenanceMessageEn: text('maintenance_message_en'),
  updatedBy: varchar('updated_by', { length: 320 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** 审计日志：只追加，记录后台登录与高风险配置操作（PRD 2.4 / FR-32）。 */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: varchar('actor_email', { length: 320 }),
    action: varchar('action', { length: 80 }).notNull(),
    targetType: varchar('target_type', { length: 40 }),
    targetId: varchar('target_id', { length: 80 }),
    ip: varchar('ip', { length: 64 }),
    userAgent: text('user_agent'),
    requestId: varchar('request_id', { length: 64 }),
    metadata: jsonb('metadata')
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_logs_actor_idx').on(table.actorId),
    index('audit_logs_action_idx').on(table.action),
    index('audit_logs_created_at_idx').on(table.createdAt),
  ],
)

export type Role = typeof roles.$inferSelect
export type NewRole = typeof roles.$inferInsert
export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type ProjectType = typeof projectTypes.$inferSelect
export type Project = typeof projects.$inferSelect
export type ProjectVersion = typeof projectVersions.$inferSelect
export type Material = typeof materials.$inferSelect
export type Environment = typeof environments.$inferSelect
export type AssetPreset = typeof assetPresets.$inferSelect
export type Light = typeof lights.$inferSelect
export type AssetModel = typeof assetModels.$inferSelect
export type SceneTemplate = typeof sceneTemplates.$inferSelect
export type ThumbnailJob = typeof thumbnailJobs.$inferSelect
export type ProjectShare = typeof projectShares.$inferSelect
export type ApiKey = typeof apiKeys.$inferSelect
export type ExportJob = typeof exportJobs.$inferSelect
export type SiteSetting = typeof siteSettings.$inferSelect
export type NewSiteSetting = typeof siteSettings.$inferInsert
export type AuditLog = typeof auditLogs.$inferSelect
export type NewAuditLog = typeof auditLogs.$inferInsert
