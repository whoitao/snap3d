import type {
  AdminProjectListQuery,
  AdminProjectView,
  AssetPresetListQuery,
  AssetPresetView,
  AssetKind,
  CreateAssetPresetBody,
  CreateEnvironmentBody,
  CreateLanguageBody,
  CreateLightBody,
  CreateMaterialBody,
  CreateProjectTypeBody,
  CreateSceneTemplateBody,
  CompositeGeometry,
  EnvironmentListQuery,
  EnvironmentView,
  LanguageView,
  LightListQuery,
  LightView,
  MaterialListQuery,
  MaterialParams,
  MaterialView,
  ProjectTypeListQuery,
  ProjectTypeView,
  PublicAssetPreset,
  PublicEnvironment,
  PublicFeaturedProject,
  PublicLight,
  PublicMaterial,
  PublicProjectType,
  PublicSceneTemplate,
  PublicSceneTemplateQuery,
  PublicSharedShowcase,
  PublicShowcase,
  SceneTemplateListQuery,
  SceneTemplateView,
  ShowcaseVisitsStats,
  UpdateAssetPresetBody,
  AssetManifestImportResult,
  UpdateEnvironmentBody,
  UpdateFeaturedProjectBody,
  UpdateLanguageBody,
  UpdateLightBody,
  TranslationEntityType,
  TranslationMatrixView,
  TranslationStats,
  UpdateMaterialBody,
  UpdateProjectTypeBody,
  UpdateSceneTemplateBody,
  UpsertTranslationBody,
  UserAssetListQuery,
} from '@snap3d/shared'
import {
  computeAssetMetrics,
  parseAssetGeometry,
  parseEnvironmentConfig,
  parseLightConfig,
  parseMaterialParams,
  parseProjectTypeConfig,
  projectTypeDefaultSceneSchema,
} from '@snap3d/shared'
import type { Database } from '@snap3d/db'
import {
  assetPresetTranslations,
  assetPresets,
  auditLogs,
  environments,
  environmentTranslations,
  importAssetManifests,
  languages,
  lightTranslations,
  lights,
  materials,
  materialTranslations,
  projectTypes,
  projectTypeTranslations,
  projectShares,
  projectVersions,
  projects,
  sceneTemplateTranslations,
  sceneTemplates,
  users,
} from '@snap3d/db'
import { and, asc, desc, eq, exists, gt, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import type { AuditEntry } from '../auth/store'
import { fillSceneMaterialTextures } from '../lib/scene'
import {
  FULL_WIDTH_ASCII,
  HALF_WIDTH_ASCII,
  normalizeCatalogSearch,
  readCatalogWhitelist,
} from './catalog-scope'

export interface PageResult<T> {
  items: T[]
  total: number
}

/** 全角转半角 + 小写后做 LIKE，满足大小写与全半角不敏感。 */
function catalogSearchPattern(query: string): string {
  return `%${normalizeCatalogSearch(query)}%`
}

function normalizedLike(column: SQL, pattern: string): SQL {
  return sql`lower(translate(${column}, ${FULL_WIDTH_ASCII}, ${HALF_WIDTH_ASCII})) like ${pattern}`
}

function assetTagsLike(pattern: string): SQL {
  return sql`exists (
    select 1 from unnest(${assetPresets.tags}) as tag
    where lower(translate(tag, ${FULL_WIDTH_ASCII}, ${HALF_WIDTH_ASCII})) like ${pattern}
  )`
}

export type PublicShareStatus = 'ok' | 'revoked' | 'missing'

export type PublicShareLookup =
  { status: 'ok'; showcase: PublicSharedShowcase } | { status: 'revoked' } | { status: 'missing' }

export interface PublicAssetQuery {
  projectTypeId?: string
  category?: string
  q?: string
  limit: number
  supports?: AssetKind[]
}

/** C1a：素材数据已通过路由校验后传给 store；key 与审核字段由服务端生成。 */
export interface UserAssetCreateInput {
  ownerId: string
  projectTypeId: string
  name: string
  description: string | null
  category: string
  geometry: CompositeGeometry
  thumbnailUrl: string | null
}

/** 翻译写操作结果：路由按状态映射 HTTP 错误。 */
export type TranslationMutationStatus =
  'ok' | 'entity_not_found' | 'locale_not_found' | 'default_locked' | 'translation_not_found'

/** M4 内容配置的数据访问接口；API 路由只依赖该接口，测试可注入内存实现。 */
export interface ContentStore {
  listProjectTypes(
    params: ProjectTypeListQuery,
    locale?: string,
  ): Promise<PageResult<ProjectTypeView>>
  findProjectTypeById(id: string, locale?: string): Promise<ProjectTypeView | null>
  findProjectTypeByCode(code: string): Promise<ProjectTypeView | null>
  createProjectType(input: CreateProjectTypeBody, locale?: string): Promise<ProjectTypeView>
  updateProjectType(
    id: string,
    patch: UpdateProjectTypeBody,
    locale?: string,
  ): Promise<ProjectTypeView | null>

  /** C1.5：场景模板（新建项目起点），名称/描述走翻译表。 */
  listSceneTemplates(
    params: SceneTemplateListQuery,
    locale?: string,
  ): Promise<PageResult<SceneTemplateView>>
  findSceneTemplateById(id: string, locale?: string): Promise<SceneTemplateView | null>
  findSceneTemplateByKey(key: string): Promise<SceneTemplateView | null>
  /** 教育教学新建项目：按项目类型取启用的默认模板。 */
  findDefaultSceneTemplate(projectTypeId: string): Promise<SceneTemplateView | null>
  createSceneTemplate(input: CreateSceneTemplateBody, locale?: string): Promise<SceneTemplateView>
  updateSceneTemplate(
    id: string,
    patch: UpdateSceneTemplateBody,
    locale?: string,
  ): Promise<SceneTemplateView | null>
  listPublicSceneTemplates(
    query: PublicSceneTemplateQuery,
    locale: string,
  ): Promise<PublicSceneTemplate[]>

  listAssets(params: AssetPresetListQuery, locale?: string): Promise<PageResult<AssetPresetView>>
  findAssetById(id: string, locale?: string): Promise<AssetPresetView | null>
  findAssetByKey(key: string): Promise<AssetPresetView | null>
  createAsset(input: CreateAssetPresetBody, locale?: string): Promise<AssetPresetView>
  updateAsset(
    id: string,
    patch: UpdateAssetPresetBody,
    locale?: string,
    reviewerId?: string | null,
  ): Promise<AssetPresetView | null>
  createUserAsset(input: UserAssetCreateInput, locale?: string): Promise<AssetPresetView>
  /** C4 后台批量导入首期内容包；默认 dry-run，只有 apply 且零错误才写库。 */
  importAssetManifests(
    manifests: unknown[],
    dryRun: boolean,
    locale?: string,
  ): Promise<AssetManifestImportResult>
  /** 仅返回本人提交的素材（含待审/驳回），用于编辑器自己的素材入口。 */
  listUserAssets(
    ownerId: string,
    params: UserAssetListQuery,
    locale?: string,
  ): Promise<PageResult<AssetPresetView>>

  listMaterials(params: MaterialListQuery, locale?: string): Promise<PageResult<MaterialView>>
  findMaterialById(id: string, locale?: string): Promise<MaterialView | null>
  findMaterialByKey(key: string): Promise<MaterialView | null>
  createMaterial(input: CreateMaterialBody, locale?: string): Promise<MaterialView>
  updateMaterial(
    id: string,
    patch: UpdateMaterialBody,
    locale?: string,
  ): Promise<MaterialView | null>

  listEnvironments(
    params: EnvironmentListQuery,
    locale?: string,
  ): Promise<PageResult<EnvironmentView>>
  findEnvironmentById(id: string, locale?: string): Promise<EnvironmentView | null>
  findEnvironmentByKey(key: string): Promise<EnvironmentView | null>
  createEnvironment(input: CreateEnvironmentBody, locale?: string): Promise<EnvironmentView>
  updateEnvironment(
    id: string,
    patch: UpdateEnvironmentBody,
    locale?: string,
  ): Promise<EnvironmentView | null>

  listLights(params: LightListQuery, locale?: string): Promise<PageResult<LightView>>
  findLightById(id: string, locale?: string): Promise<LightView | null>
  findLightByKey(key: string): Promise<LightView | null>
  createLight(input: CreateLightBody, locale?: string): Promise<LightView>
  updateLight(id: string, patch: UpdateLightBody, locale?: string): Promise<LightView | null>

  listProjects(
    params: AdminProjectListQuery,
    locale?: string,
  ): Promise<PageResult<AdminProjectView>>
  findProjectById(id: string): Promise<AdminProjectView | null>
  unpublishProject(id: string): Promise<AdminProjectView | null>
  updateFeaturedProject(
    id: string,
    patch: UpdateFeaturedProjectBody,
  ): Promise<AdminProjectView | null>
  listFeaturedPublicProjects(): Promise<PublicFeaturedProject[]>
  getShowcaseStats(): Promise<ShowcaseVisitsStats>

  listPublicProjectTypes(locale: string): Promise<PublicProjectType[]>
  listPublicAssets(query: PublicAssetQuery, locale: string): Promise<PublicAssetPreset[]>
  listPublicMaterials(
    projectTypeId: string | undefined,
    locale: string,
    q?: string,
  ): Promise<PublicMaterial[]>
  listPublicEnvironments(
    projectTypeId: string | undefined,
    locale: string,
    q?: string,
  ): Promise<PublicEnvironment[]>
  listPublicLights(
    projectTypeId: string | undefined,
    locale: string,
    q?: string,
  ): Promise<PublicLight[]>
  findPublicProjectBySlug(slug: string, locale: string): Promise<PublicShowcase | null>
  findPublicProjectByShareToken(token: string, locale: string): Promise<PublicShareLookup>
  /** 轻量分享状态查询，供代理在渲染前判断 404/410，不记录浏览审计。 */
  getPublicShareStatus(token: string): Promise<PublicShareStatus>

  listLanguages(): Promise<LanguageView[]>
  createLanguage(input: CreateLanguageBody): Promise<LanguageView>
  updateLanguage(code: string, patch: UpdateLanguageBody): Promise<LanguageView | null>
  setDefaultLanguage(code: string): Promise<LanguageView | null>
  /** 删除语言；默认语言不可删除。 */
  deleteLanguage(code: string): Promise<'ok' | 'not_found' | 'default'>

  /** 读取某实体的全部语言翻译矩阵；实体不存在时返回 null。 */
  listTranslations(
    entity: TranslationEntityType,
    entityId: string,
  ): Promise<TranslationMatrixView | null>
  /** 写入单语言翻译；默认语言同样走此接口。 */
  upsertTranslation(
    entity: TranslationEntityType,
    entityId: string,
    locale: string,
    input: UpsertTranslationBody,
  ): Promise<TranslationMutationStatus>
  /** 删除非默认语言翻译；默认语言翻译受保护。 */
  deleteTranslation(
    entity: TranslationEntityType,
    entityId: string,
    locale: string,
  ): Promise<TranslationMutationStatus>

  writeAudit(entry: AuditEntry): Promise<void>
}

type ProjectTypeRow = typeof projectTypes.$inferSelect
type AssetPresetRow = typeof assetPresets.$inferSelect
type MaterialRow = typeof materials.$inferSelect
type EnvironmentRow = typeof environments.$inferSelect
type LightRow = typeof lights.$inferSelect
type SceneTemplateRow = typeof sceneTemplates.$inferSelect
type LanguageRow = typeof languages.$inferSelect

function toLanguageView(row: LanguageRow): LanguageView {
  return {
    code: row.code,
    nativeName: row.nativeName,
    direction: row.direction === 'rtl' ? 'rtl' : 'ltr',
    isEnabled: row.isEnabled,
    isDefault: row.isDefault,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

const iso = (value: Date | null) => (value ? value.toISOString() : null)

const EMPTY_TRANSLATION_STATS: TranslationStats = { total: 0, translated: 0 }

interface TranslationRecord {
  name: string
  description: string | null
}

/** 展示文本：locale 为实际命中的语言，translated 表示是否命中请求语言。 */
interface TranslationText extends TranslationRecord {
  locale: string
  translated: boolean
}

function parseDefaultScene(value: unknown): Record<string, unknown> {
  const parsed = projectTypeDefaultSceneSchema.safeParse(value)
  if (parsed.success) return parsed.data
  console.error('[snap3d-api] invalid default scene', parsed.error.issues)
  return {}
}

/** 素材引用目录材质时，把材质参数带入 C2 指标（材质数/贴图数）。坏数据按无材质处理。 */
async function readAssetMaterialParams(
  db: Database,
  id: string | null | undefined,
): Promise<MaterialParams | null> {
  if (!id) return null
  const [row] = await db
    .select({ params: materials.params })
    .from(materials)
    .where(eq(materials.id, id))
    .limit(1)
  return row ? parseMaterialParams(row.params) : null
}

/** 用户素材 key：名称可读前缀 + 完整 128 位随机后缀，不依赖撞库重试。 */
function createUserAssetKey(name: string): string {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  return `user.${slug || 'asset'}.${randomUUID().replace(/-/g, '')}`
}

function normalizeProjectTypeUnit(value: string): 'm' | 'cm' | 'mm' {
  return value === 'cm' ? 'cm' : value === 'mm' ? 'mm' : 'm'
}

function toProjectTypeView(
  row: ProjectTypeRow,
  translations: TranslationStats = EMPTY_TRANSLATION_STATS,
  translation?: TranslationRecord,
): ProjectTypeView {
  return {
    id: row.id,
    code: row.code,
    name: translation?.name ?? '',
    description: translation?.description ?? null,
    unit: normalizeProjectTypeUnit(row.unit),
    displayUnit: normalizeProjectTypeUnit(row.displayUnit),
    gridSize: Number(row.gridSize),
    config: parseProjectTypeConfig(row.config),
    defaultScene: parseDefaultScene(row.defaultScene),
    coverUrl: row.coverUrl,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    translations,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicProjectType(row: ProjectTypeRow, text: TranslationText): PublicProjectType {
  return {
    id: row.id,
    code: row.code,
    name: text.name,
    description: text.description,
    unit: normalizeProjectTypeUnit(row.unit),
    displayUnit: normalizeProjectTypeUnit(row.displayUnit),
    gridSize: Number(row.gridSize),
    config: parseProjectTypeConfig(row.config),
    defaultScene: parseDefaultScene(row.defaultScene),
    coverUrl: row.coverUrl,
    sortOrder: row.sortOrder,
    locale: text.locale,
    translated: text.translated,
  }
}

function toSceneTemplateView(
  row: SceneTemplateRow,
  translations: TranslationStats = EMPTY_TRANSLATION_STATS,
  translation?: TranslationRecord,
): SceneTemplateView {
  return {
    id: row.id,
    key: row.key,
    projectTypeId: row.projectTypeId,
    name: translation?.name ?? '',
    description: translation?.description ?? null,
    scene: (row.scene ?? {}) as Record<string, unknown>,
    schemaVersion: row.schemaVersion,
    thumbnailUrl: row.thumbnailUrl,
    isDefault: row.isDefault,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    translations,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicSceneTemplate(row: SceneTemplateRow, text: TranslationText): PublicSceneTemplate {
  return {
    id: row.id,
    key: row.key,
    projectTypeId: row.projectTypeId,
    name: text.name,
    description: text.description,
    scene: (row.scene ?? {}) as Record<string, unknown>,
    schemaVersion: row.schemaVersion,
    thumbnailUrl: row.thumbnailUrl,
    isDefault: row.isDefault,
    sortOrder: row.sortOrder,
    locale: text.locale,
    translated: text.translated,
  }
}

function toAssetPresetView(
  row: AssetPresetRow,
  translations: TranslationStats = EMPTY_TRANSLATION_STATS,
  translation?: TranslationRecord,
): AssetPresetView {
  return {
    id: row.id,
    key: row.key,
    projectTypeId: row.projectTypeId,
    category: row.category,
    name: translation?.name ?? '',
    kind:
      row.kind === 'procedural'
        ? 'procedural'
        : row.kind === 'composite'
          ? 'composite'
          : 'primitive',
    geometry: parseAssetGeometry(row.geometry),
    materialId: row.materialId,
    thumbnailUrl: row.thumbnailUrl,
    triangleCount: row.triangleCount,
    familyKey: row.familyKey,
    variantParams: (row.variantParams ?? {}) as Record<string, unknown>,
    tags: row.tags,
    isSystem: row.isSystem,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    source: row.source === 'manual' || row.source === 'editor' ? row.source : 'system',
    reviewStatus:
      row.reviewStatus === 'approved' || row.reviewStatus === 'rejected'
        ? row.reviewStatus
        : 'pending',
    createdBy: row.createdBy,
    reviewNote: row.reviewNote,
    reviewedBy: row.reviewedBy,
    reviewedAt: iso(row.reviewedAt),
    bbox: row.bbox ?? null,
    anchors: row.anchors ?? null,
    metrics: row.metrics ?? null,
    translations,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicAsset(row: AssetPresetRow, text: TranslationText): PublicAssetPreset {
  return {
    id: row.id,
    key: row.key,
    projectTypeId: row.projectTypeId,
    category: row.category,
    name: text.name,
    description: text.description,
    kind:
      row.kind === 'procedural'
        ? 'procedural'
        : row.kind === 'composite'
          ? 'composite'
          : 'primitive',
    geometry: parseAssetGeometry(row.geometry),
    materialId: row.materialId,
    thumbnailUrl: row.thumbnailUrl,
    triangleCount: row.triangleCount,
    familyKey: row.familyKey,
    variantParams: (row.variantParams ?? {}) as Record<string, unknown>,
    tags: row.tags,
    sortOrder: row.sortOrder,
    locale: text.locale,
    translated: text.translated,
  }
}

function toMaterialView(
  row: MaterialRow,
  translations: TranslationStats = EMPTY_TRANSLATION_STATS,
  translation?: TranslationRecord,
): MaterialView {
  return {
    id: row.id,
    key: row.key ?? '',
    ownerId: row.ownerId,
    projectTypeId: row.projectTypeId,
    name: translation?.name ?? '',
    params: parseMaterialParams(row.params),
    thumbnailUrl: row.thumbnailUrl,
    isSystem: row.isSystem,
    isActive: row.isActive,
    translations,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicMaterial(row: MaterialRow, text: TranslationText): PublicMaterial {
  return {
    id: row.id,
    key: row.key ?? '',
    projectTypeId: row.projectTypeId,
    name: text.name,
    description: text.description,
    params: parseMaterialParams(row.params),
    thumbnailUrl: row.thumbnailUrl,
    locale: text.locale,
    translated: text.translated,
  }
}

function toEnvironmentView(
  row: EnvironmentRow,
  translations: TranslationStats = EMPTY_TRANSLATION_STATS,
  translation?: TranslationRecord,
): EnvironmentView {
  return {
    id: row.id,
    key: row.key,
    name: translation?.name ?? '',
    projectTypeId: row.projectTypeId,
    config: parseEnvironmentConfig(row.config),
    thumbnailUrl: row.thumbnailUrl,
    isSystem: row.isSystem,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    translations,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicEnvironment(row: EnvironmentRow, text: TranslationText): PublicEnvironment {
  return {
    id: row.id,
    key: row.key,
    name: text.name,
    description: text.description,
    projectTypeId: row.projectTypeId,
    config: parseEnvironmentConfig(row.config),
    thumbnailUrl: row.thumbnailUrl,
    sortOrder: row.sortOrder,
    locale: text.locale,
    translated: text.translated,
  }
}

function toLightView(
  row: LightRow,
  translations: TranslationStats = EMPTY_TRANSLATION_STATS,
  translation?: TranslationRecord,
): LightView {
  const kind = row.kind as LightView['kind']
  return {
    id: row.id,
    key: row.key,
    name: translation?.name ?? '',
    projectTypeId: row.projectTypeId,
    kind,
    config: parseLightConfig(row.config, kind),
    thumbnailUrl: row.thumbnailUrl,
    isSystem: row.isSystem,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    translations,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicLight(row: LightRow, text: TranslationText): PublicLight {
  const kind = row.kind as PublicLight['kind']
  return {
    id: row.id,
    key: row.key,
    name: text.name,
    description: text.description,
    projectTypeId: row.projectTypeId,
    kind,
    config: parseLightConfig(row.config, kind),
    thumbnailUrl: row.thumbnailUrl,
    sortOrder: row.sortOrder,
    locale: text.locale,
    translated: text.translated,
  }
}

/** 回退规则：请求语言 → 默认语言；都缺失时名称留空，不回退主表 name。 */
function resolveTranslationText(
  map: Map<string, TranslationRecord>,
  entityId: string,
  locale: string,
  defaultLocale: string,
): TranslationText {
  const direct = map.get(`${entityId}:${locale}`)
  const fallback = map.get(`${entityId}:${defaultLocale}`)
  const hit = direct ?? fallback

  return {
    name: hit?.name ?? '',
    description: hit?.description ?? null,
    locale: direct ? locale : defaultLocale,
    translated: direct !== undefined,
  }
}

/** 项目类型名称取默认语言翻译，缺失时回退类型代码。 */
const projectTypeNameSql = sql<string>`coalesce(
  (
    select pt.name from project_type_translations pt
    where pt.project_type_id = ${projectTypes.id}
      and pt.locale = (select code from languages where is_default = true limit 1)
  ),
  ${projectTypes.code}
)`

const projectColumns = {
  id: projects.id,
  name: projects.name,
  description: projects.description,
  ownerId: projects.ownerId,
  ownerEmail: users.email,
  ownerDisplayName: users.displayName,
  projectTypeId: projects.projectTypeId,
  projectTypeCode: projectTypes.code,
  projectTypeName: projectTypeNameSql,
  status: projects.status,
  visibility: projects.visibility,
  slug: projects.slug,
  thumbnailUrl: projects.thumbnailUrl,
  revision: projects.revision,
  featured: projects.featured,
  featuredSort: projects.featuredSort,
  publishedAt: projects.publishedAt,
  lastSavedAt: projects.lastSavedAt,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,
}

function toAdminProjectView(row: {
  [Key in keyof typeof projectColumns]: unknown
}): AdminProjectView {
  return {
    id: row.id as string,
    name: row.name as string,
    description: row.description as string | null,
    ownerId: row.ownerId as string,
    ownerEmail: row.ownerEmail as string,
    ownerDisplayName: row.ownerDisplayName as string,
    projectTypeId: row.projectTypeId as string,
    projectTypeCode: row.projectTypeCode as string,
    projectTypeName: row.projectTypeName as string,
    status: row.status as AdminProjectView['status'],
    visibility: row.visibility as AdminProjectView['visibility'],
    slug: row.slug as string | null,
    thumbnailUrl: row.thumbnailUrl as string | null,
    revision: row.revision as number,
    featured: Boolean(row.featured),
    featuredSort: Number(row.featuredSort ?? 0),
    publishedAt: iso(row.publishedAt as Date | null),
    lastSavedAt: iso(row.lastSavedAt as Date | null),
    createdAt: (row.createdAt as Date).toISOString(),
    updatedAt: (row.updatedAt as Date).toISOString(),
  }
}

function toPublicFeaturedProject(row: {
  id: string
  name: string
  slug: string | null
  featuredSort: number
  featured: boolean
  thumbnailUrl: string | null
}): PublicFeaturedProject {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug ?? '',
    featuredSort: row.featuredSort,
    featured: row.featured,
    thumbnailUrl: row.thumbnailUrl,
  }
}

type TranslationRowResult = {
  entityId: string
  locale: string
  name: string
  description: string | null
  updatedAt: Date
}

/** 默认实现：Drizzle + Postgres，连接在首次调用时建立。 */
export function createDrizzleContentStore(getDb: () => Database): ContentStore {
  async function readLanguages(): Promise<LanguageRow[]> {
    return getDb().select().from(languages).orderBy(asc(languages.sortOrder), asc(languages.code))
  }

  async function readDefaultLocale(): Promise<string | null> {
    const [row] = await getDb()
      .select({ code: languages.code })
      .from(languages)
      .where(eq(languages.isDefault, true))
      .limit(1)
    return row?.code ?? null
  }

  /** 读取原始 config；白名单语义依赖“字段缺失/null”与“空数组”的差异。 */
  async function readProjectTypeConfig(projectTypeId: string): Promise<unknown> {
    const [row] = await getDb()
      .select({ config: projectTypes.config })
      .from(projectTypes)
      .where(eq(projectTypes.id, projectTypeId))
      .limit(1)
    return row?.config
  }

  async function entityExists(entity: TranslationEntityType, id: string): Promise<boolean> {
    const db = getDb()
    switch (entity) {
      case 'project_type': {
        const [row] = await db
          .select({ id: projectTypes.id })
          .from(projectTypes)
          .where(eq(projectTypes.id, id))
          .limit(1)
        return Boolean(row)
      }
      case 'asset_preset': {
        const [row] = await db
          .select({ id: assetPresets.id })
          .from(assetPresets)
          .where(eq(assetPresets.id, id))
          .limit(1)
        return Boolean(row)
      }
      case 'material': {
        const [row] = await db
          .select({ id: materials.id })
          .from(materials)
          .where(eq(materials.id, id))
          .limit(1)
        return Boolean(row)
      }
      case 'environment': {
        const [row] = await db
          .select({ id: environments.id })
          .from(environments)
          .where(eq(environments.id, id))
          .limit(1)
        return Boolean(row)
      }
      case 'light': {
        const [row] = await db
          .select({ id: lights.id })
          .from(lights)
          .where(eq(lights.id, id))
          .limit(1)
        return Boolean(row)
      }
      case 'scene_template': {
        const [row] = await db
          .select({ id: sceneTemplates.id })
          .from(sceneTemplates)
          .where(eq(sceneTemplates.id, id))
          .limit(1)
        return Boolean(row)
      }
    }

    throw new Error(`unsupported translation entity: ${entity}`)
  }

  async function selectTranslationRows(
    entity: TranslationEntityType,
    ids: string[],
    locales?: string[],
  ): Promise<TranslationRowResult[]> {
    if (ids.length === 0) return []
    if (locales && locales.length === 0) return []

    const db = getDb()
    switch (entity) {
      case 'project_type': {
        const conditions = [inArray(projectTypeTranslations.projectTypeId, ids)]
        if (locales) conditions.push(inArray(projectTypeTranslations.locale, locales))
        return db
          .select({
            entityId: projectTypeTranslations.projectTypeId,
            locale: projectTypeTranslations.locale,
            name: projectTypeTranslations.name,
            description: projectTypeTranslations.description,
            updatedAt: projectTypeTranslations.updatedAt,
          })
          .from(projectTypeTranslations)
          .where(and(...conditions))
      }
      case 'asset_preset': {
        const conditions = [inArray(assetPresetTranslations.assetPresetId, ids)]
        if (locales) conditions.push(inArray(assetPresetTranslations.locale, locales))
        return db
          .select({
            entityId: assetPresetTranslations.assetPresetId,
            locale: assetPresetTranslations.locale,
            name: assetPresetTranslations.name,
            description: assetPresetTranslations.description,
            updatedAt: assetPresetTranslations.updatedAt,
          })
          .from(assetPresetTranslations)
          .where(and(...conditions))
      }
      case 'material': {
        const conditions = [inArray(materialTranslations.materialId, ids)]
        if (locales) conditions.push(inArray(materialTranslations.locale, locales))
        return db
          .select({
            entityId: materialTranslations.materialId,
            locale: materialTranslations.locale,
            name: materialTranslations.name,
            description: materialTranslations.description,
            updatedAt: materialTranslations.updatedAt,
          })
          .from(materialTranslations)
          .where(and(...conditions))
      }
      case 'environment': {
        const conditions = [inArray(environmentTranslations.environmentId, ids)]
        if (locales) conditions.push(inArray(environmentTranslations.locale, locales))
        return db
          .select({
            entityId: environmentTranslations.environmentId,
            locale: environmentTranslations.locale,
            name: environmentTranslations.name,
            description: environmentTranslations.description,
            updatedAt: environmentTranslations.updatedAt,
          })
          .from(environmentTranslations)
          .where(and(...conditions))
      }
      case 'light': {
        const conditions = [inArray(lightTranslations.lightId, ids)]
        if (locales) conditions.push(inArray(lightTranslations.locale, locales))
        return db
          .select({
            entityId: lightTranslations.lightId,
            locale: lightTranslations.locale,
            name: lightTranslations.name,
            description: lightTranslations.description,
            updatedAt: lightTranslations.updatedAt,
          })
          .from(lightTranslations)
          .where(and(...conditions))
      }
      case 'scene_template': {
        const conditions = [inArray(sceneTemplateTranslations.templateId, ids)]
        if (locales) conditions.push(inArray(sceneTemplateTranslations.locale, locales))
        return db
          .select({
            entityId: sceneTemplateTranslations.templateId,
            locale: sceneTemplateTranslations.locale,
            name: sceneTemplateTranslations.name,
            description: sceneTemplateTranslations.description,
            updatedAt: sceneTemplateTranslations.updatedAt,
          })
          .from(sceneTemplateTranslations)
          .where(and(...conditions))
      }
    }

    throw new Error(`unsupported translation entity: ${entity}`)
  }

  async function loadTranslationStats(
    entity: TranslationEntityType,
    ids: string[],
  ): Promise<Map<string, TranslationStats>> {
    const stats = new Map<string, TranslationStats>()
    if (ids.length === 0) return stats

    const enabled = (await readLanguages()).filter((row) => row.isEnabled).map((row) => row.code)
    if (enabled.length === 0) {
      ids.forEach((id) => stats.set(id, { total: 0, translated: 0 }))
      return stats
    }

    const rows = await selectTranslationRows(entity, ids, enabled)
    const counts = new Map<string, number>()
    rows.forEach((row) => counts.set(row.entityId, (counts.get(row.entityId) ?? 0) + 1))
    ids.forEach((id) => stats.set(id, { total: enabled.length, translated: counts.get(id) ?? 0 }))
    return stats
  }

  /**
   * 后台展示文本：优先当前语言，缺失时回退默认语言。
   * locale 由请求的 Accept-Language / ?locale 解析后传入。
   */
  async function loadDisplayTranslations(
    entity: TranslationEntityType,
    ids: string[],
    locale?: string,
  ): Promise<Map<string, TranslationRecord>> {
    const map = new Map<string, TranslationRecord>()
    if (ids.length === 0) return map

    const defaultLocale = await readDefaultLocale()
    const effective = locale?.trim() || defaultLocale
    if (!effective) return map

    const locales =
      defaultLocale && defaultLocale !== effective ? [effective, defaultLocale] : [effective]
    const rows = await selectTranslationRows(entity, ids, locales)

    const direct = new Map<string, TranslationRowResult>()
    const fallback = new Map<string, TranslationRowResult>()
    rows.forEach((row) => {
      if (row.locale === effective) direct.set(row.entityId, row)
      if (defaultLocale && row.locale === defaultLocale) fallback.set(row.entityId, row)
    })

    ids.forEach((id) => {
      const hit = direct.get(id) ?? fallback.get(id)
      if (hit) map.set(id, { name: hit.name, description: hit.description })
    })
    return map
  }

  async function loadTranslationTexts(
    entity: TranslationEntityType,
    ids: string[],
    locales: string[],
  ): Promise<Map<string, TranslationRecord>> {
    const map = new Map<string, TranslationRecord>()
    const unique = [...new Set(locales)]
    const rows = await selectTranslationRows(entity, ids, unique)
    rows.forEach((row) =>
      map.set(`${row.entityId}:${row.locale}`, {
        name: row.name,
        description: row.description,
      }),
    )
    return map
  }

  async function upsertTranslationRow(
    entity: TranslationEntityType,
    entityId: string,
    locale: string,
    input: UpsertTranslationBody,
  ): Promise<void> {
    const db = getDb()
    const updatedAt = new Date()

    switch (entity) {
      case 'project_type':
        await db
          .insert(projectTypeTranslations)
          .values({
            projectTypeId: entityId,
            locale,
            name: input.name,
            description: input.description,
          })
          .onConflictDoUpdate({
            target: [projectTypeTranslations.projectTypeId, projectTypeTranslations.locale],
            set: { name: input.name, description: input.description, updatedAt },
          })
        return
      case 'asset_preset':
        await db
          .insert(assetPresetTranslations)
          .values({
            assetPresetId: entityId,
            locale,
            name: input.name,
            description: input.description,
          })
          .onConflictDoUpdate({
            target: [assetPresetTranslations.assetPresetId, assetPresetTranslations.locale],
            set: { name: input.name, description: input.description, updatedAt },
          })
        return
      case 'material':
        await db
          .insert(materialTranslations)
          .values({
            materialId: entityId,
            locale,
            name: input.name,
            description: input.description,
          })
          .onConflictDoUpdate({
            target: [materialTranslations.materialId, materialTranslations.locale],
            set: { name: input.name, description: input.description, updatedAt },
          })
        return
      case 'environment':
        await db
          .insert(environmentTranslations)
          .values({
            environmentId: entityId,
            locale,
            name: input.name,
            description: input.description,
          })
          .onConflictDoUpdate({
            target: [environmentTranslations.environmentId, environmentTranslations.locale],
            set: { name: input.name, description: input.description, updatedAt },
          })
        return
      case 'light':
        await db
          .insert(lightTranslations)
          .values({
            lightId: entityId,
            locale,
            name: input.name,
            description: input.description,
          })
          .onConflictDoUpdate({
            target: [lightTranslations.lightId, lightTranslations.locale],
            set: { name: input.name, description: input.description, updatedAt },
          })
        return
      case 'scene_template':
        await db
          .insert(sceneTemplateTranslations)
          .values({
            templateId: entityId,
            locale,
            name: input.name,
            description: input.description,
          })
          .onConflictDoUpdate({
            target: [sceneTemplateTranslations.templateId, sceneTemplateTranslations.locale],
            set: { name: input.name, description: input.description, updatedAt },
          })
        return
    }
  }

  /** 主表 name 仅内部标识；写入内容时同步默认语言翻译，保证覆盖率。 */
  async function syncDefaultTranslation(
    entity: TranslationEntityType,
    entityId: string,
    name: string,
    description?: string | null,
  ): Promise<void> {
    const defaultLocale = await readDefaultLocale()
    if (!defaultLocale) {
      console.error('[snap3d-api] default language is not configured; translation skipped')
      return
    }

    // description 未提供时保留翻译表现有值，避免改名时清空描述。
    let resolvedDescription = description ?? null
    if (description === undefined) {
      const [existing] = await selectTranslationRows(entity, [entityId], [defaultLocale])
      resolvedDescription = existing?.description ?? null
    }

    await upsertTranslationRow(entity, entityId, defaultLocale, {
      name,
      description: resolvedDescription,
    })
  }

  async function findProjectTypeById(id: string, locale?: string): Promise<ProjectTypeView | null> {
    const [row] = await getDb().select().from(projectTypes).where(eq(projectTypes.id, id)).limit(1)
    if (!row) return null

    const [stats, display] = await Promise.all([
      loadTranslationStats('project_type', [id]),
      loadDisplayTranslations('project_type', [id], locale),
    ])
    return toProjectTypeView(row, stats.get(id), display.get(id))
  }

  async function findAssetById(id: string, locale?: string): Promise<AssetPresetView | null> {
    const [row] = await getDb().select().from(assetPresets).where(eq(assetPresets.id, id)).limit(1)
    if (!row) return null

    const [stats, display] = await Promise.all([
      loadTranslationStats('asset_preset', [id]),
      loadDisplayTranslations('asset_preset', [id], locale),
    ])
    return toAssetPresetView(row, stats.get(id), display.get(id))
  }

  async function findMaterialById(id: string, locale?: string): Promise<MaterialView | null> {
    const [row] = await getDb().select().from(materials).where(eq(materials.id, id)).limit(1)
    if (!row) return null

    const [stats, display] = await Promise.all([
      loadTranslationStats('material', [id]),
      loadDisplayTranslations('material', [id], locale),
    ])
    return toMaterialView(row, stats.get(id), display.get(id))
  }

  async function findEnvironmentById(id: string, locale?: string): Promise<EnvironmentView | null> {
    const [row] = await getDb().select().from(environments).where(eq(environments.id, id)).limit(1)
    if (!row) return null

    const [stats, display] = await Promise.all([
      loadTranslationStats('environment', [id]),
      loadDisplayTranslations('environment', [id], locale),
    ])
    return toEnvironmentView(row, stats.get(id), display.get(id))
  }

  async function findLightById(id: string, locale?: string): Promise<LightView | null> {
    const [row] = await getDb().select().from(lights).where(eq(lights.id, id)).limit(1)
    if (!row) return null

    const [stats, display] = await Promise.all([
      loadTranslationStats('light', [id]),
      loadDisplayTranslations('light', [id], locale),
    ])
    return toLightView(row, stats.get(id), display.get(id))
  }

  async function findSceneTemplateView(
    id: string,
    locale?: string,
  ): Promise<SceneTemplateView | null> {
    const [row] = await getDb()
      .select()
      .from(sceneTemplates)
      .where(eq(sceneTemplates.id, id))
      .limit(1)
    if (!row) return null

    const [stats, display] = await Promise.all([
      loadTranslationStats('scene_template', [id]),
      loadDisplayTranslations('scene_template', [id], locale),
    ])
    return toSceneTemplateView(row, stats.get(id), display.get(id))
  }

  async function findProjectById(id: string): Promise<AdminProjectView | null> {
    const [row] = await getDb()
      .select(projectColumns)
      .from(projects)
      .innerJoin(users, eq(projects.ownerId, users.id))
      .innerJoin(projectTypes, eq(projects.projectTypeId, projectTypes.id))
      .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
      .limit(1)

    return row ? toAdminProjectView(row) : null
  }

  return {
    async listProjectTypes({ page, limit, q, status }, locale) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(
          or(
            ilike(projectTypes.code, pattern),
            exists(
              getDb()
                .select({ value: sql`1` })
                .from(projectTypeTranslations)
                .where(
                  and(
                    eq(projectTypeTranslations.projectTypeId, projectTypes.id),
                    ilike(projectTypeTranslations.name, pattern),
                  ),
                ),
            ),
          ),
        )
      }
      if (status === 'active') conditions.push(eq(projectTypes.isActive, true))
      if (status === 'inactive') conditions.push(eq(projectTypes.isActive, false))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(projectTypes)
          .where(where)
          .orderBy(asc(projectTypes.sortOrder), asc(projectTypes.code))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(projectTypes)
          .where(where),
      ])

      const ids = rows.map((row) => row.id)
      const [stats, display] = await Promise.all([
        loadTranslationStats('project_type', ids),
        loadDisplayTranslations('project_type', ids, locale),
      ])

      return {
        items: rows.map((row) => toProjectTypeView(row, stats.get(row.id), display.get(row.id))),
        total: totalRows[0]?.value ?? 0,
      }
    },

    findProjectTypeById,

    async findProjectTypeByCode(code) {
      const [row] = await getDb()
        .select()
        .from(projectTypes)
        .where(eq(projectTypes.code, code))
        .limit(1)
      return row ? toProjectTypeView(row) : null
    },

    async createProjectType(input, locale) {
      const [inserted] = await getDb()
        .insert(projectTypes)
        .values({
          code: input.code,
          unit: input.unit,
          displayUnit: input.displayUnit,
          gridSize: String(input.gridSize),
          config: input.config,
          defaultScene: input.defaultScene,
          coverUrl: input.coverUrl,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        })
        .returning({ id: projectTypes.id })

      if (!inserted) throw new Error('failed to create project type')
      await syncDefaultTranslation(
        'project_type',
        inserted.id,
        input.name,
        input.description ?? null,
      )
      const created = await findProjectTypeById(inserted.id, locale)
      if (!created) throw new Error('created project type not found')
      return created
    },

    async updateProjectType(id, patch, locale) {
      const set: Partial<typeof projectTypes.$inferInsert> = { updatedAt: new Date() }
      if (patch.unit !== undefined) set.unit = patch.unit
      if (patch.displayUnit !== undefined) set.displayUnit = patch.displayUnit
      if (patch.gridSize !== undefined) set.gridSize = String(patch.gridSize)
      if (patch.config !== undefined) set.config = patch.config
      if (patch.defaultScene !== undefined) set.defaultScene = patch.defaultScene
      if (patch.coverUrl !== undefined) set.coverUrl = patch.coverUrl
      if (patch.isActive !== undefined) set.isActive = patch.isActive
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder

      await getDb().update(projectTypes).set(set).where(eq(projectTypes.id, id))

      if (patch.name !== undefined || patch.description !== undefined) {
        // 表单里的名称/描述是「当前界面语言」的那条翻译（后台请求带 Accept-Language / ?locale），
        // 因此只写回该语言，不再同步默认语言——否则中文后台保存会把 en-US 行覆盖成中文。
        const targetLocale = locale?.trim() || (await readDefaultLocale())
        if (targetLocale) {
          const existing = (await loadDisplayTranslations('project_type', [id], targetLocale)).get(
            id,
          )
          await upsertTranslationRow('project_type', id, targetLocale, {
            name: patch.name ?? existing?.name ?? '',
            description:
              patch.description !== undefined ? patch.description : (existing?.description ?? null),
          })
        }
      }

      return findProjectTypeById(id, locale)
    },

    async listSceneTemplates({ page, limit, q, projectTypeId, status }, locale) {
      const conditions = []
      if (projectTypeId) conditions.push(eq(sceneTemplates.projectTypeId, projectTypeId))
      if (status === 'active') conditions.push(eq(sceneTemplates.isActive, true))
      if (status === 'inactive') conditions.push(eq(sceneTemplates.isActive, false))
      if (q) {
        const pattern = `%${q}%`
        conditions.push(
          or(
            ilike(sceneTemplates.key, pattern),
            exists(
              getDb()
                .select({ value: sql`1` })
                .from(sceneTemplateTranslations)
                .where(
                  and(
                    eq(sceneTemplateTranslations.templateId, sceneTemplates.id),
                    ilike(sceneTemplateTranslations.name, pattern),
                  ),
                ),
            ),
          ),
        )
      }

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()
      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(sceneTemplates)
          .where(where)
          .orderBy(
            desc(sceneTemplates.isDefault),
            asc(sceneTemplates.sortOrder),
            asc(sceneTemplates.key),
          )
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(sceneTemplates)
          .where(where),
      ])

      const ids = rows.map((row) => row.id)
      const [stats, display] = await Promise.all([
        loadTranslationStats('scene_template', ids),
        loadDisplayTranslations('scene_template', ids, locale),
      ])

      return {
        items: rows.map((row) => toSceneTemplateView(row, stats.get(row.id), display.get(row.id))),
        total: totalRows[0]?.value ?? 0,
      }
    },

    findSceneTemplateById: findSceneTemplateView,

    async findSceneTemplateByKey(key) {
      const [row] = await getDb()
        .select()
        .from(sceneTemplates)
        .where(eq(sceneTemplates.key, key))
        .limit(1)
      return row ? toSceneTemplateView(row) : null
    },

    async findDefaultSceneTemplate(projectTypeId) {
      const [row] = await getDb()
        .select({ id: sceneTemplates.id })
        .from(sceneTemplates)
        .where(
          and(
            eq(sceneTemplates.projectTypeId, projectTypeId),
            eq(sceneTemplates.isDefault, true),
            eq(sceneTemplates.isActive, true),
          ),
        )
        .limit(1)
      return row ? findSceneTemplateView(row.id) : null
    },

    async createSceneTemplate(input, locale) {
      const db = getDb()
      if (input.isDefault) {
        await db
          .update(sceneTemplates)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(
            and(
              eq(sceneTemplates.projectTypeId, input.projectTypeId),
              eq(sceneTemplates.isDefault, true),
            ),
          )
      }

      const [inserted] = await db
        .insert(sceneTemplates)
        .values({
          key: input.key,
          projectTypeId: input.projectTypeId,
          scene: input.scene,
          schemaVersion: input.schemaVersion,
          thumbnailUrl: input.thumbnailUrl,
          isDefault: input.isDefault,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        })
        .returning({ id: sceneTemplates.id })

      if (!inserted) throw new Error('failed to create scene template')
      await syncDefaultTranslation('scene_template', inserted.id, input.name, input.description)
      const created = await findSceneTemplateView(inserted.id, locale)
      if (!created) throw new Error('created scene template not found')
      return created
    },

    async updateSceneTemplate(id, patch, locale) {
      const [existing] = await getDb()
        .select()
        .from(sceneTemplates)
        .where(eq(sceneTemplates.id, id))
        .limit(1)
      if (!existing) return null

      const db = getDb()
      const targetTypeId = patch.projectTypeId ?? existing.projectTypeId
      const wantsDefault = patch.isDefault ?? existing.isDefault
      if (wantsDefault && (patch.isDefault === true || patch.projectTypeId !== undefined)) {
        await db
          .update(sceneTemplates)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(
            and(
              eq(sceneTemplates.projectTypeId, targetTypeId),
              eq(sceneTemplates.isDefault, true),
              ne(sceneTemplates.id, id),
            ),
          )
      }

      const set: Partial<typeof sceneTemplates.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.projectTypeId !== undefined) set.projectTypeId = patch.projectTypeId
      if (patch.scene !== undefined) set.scene = patch.scene
      if (patch.schemaVersion !== undefined) set.schemaVersion = patch.schemaVersion
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.isDefault !== undefined) set.isDefault = patch.isDefault
      if (patch.isActive !== undefined) set.isActive = patch.isActive
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder

      await db.update(sceneTemplates).set(set).where(eq(sceneTemplates.id, id))

      if (patch.name !== undefined || patch.description !== undefined) {
        const current = (await loadDisplayTranslations('scene_template', [id])).get(id)
        await syncDefaultTranslation(
          'scene_template',
          id,
          patch.name ?? current?.name ?? '',
          patch.description !== undefined ? patch.description : (current?.description ?? null),
        )
      }

      return findSceneTemplateView(id, locale)
    },

    async listPublicSceneTemplates(query, locale) {
      let projectTypeId = query.projectTypeId
      if (!projectTypeId && query.code) {
        const [row] = await getDb()
          .select({ id: projectTypes.id })
          .from(projectTypes)
          .where(eq(projectTypes.code, query.code))
          .limit(1)
        if (!row) return []
        projectTypeId = row.id
      }

      // C4.4：公开模板只出启用且有缩略图的记录。
      const conditions = [eq(sceneTemplates.isActive, true), ne(sceneTemplates.thumbnailUrl, '')]
      if (projectTypeId) conditions.push(eq(sceneTemplates.projectTypeId, projectTypeId))

      const rows = await getDb()
        .select()
        .from(sceneTemplates)
        .where(and(...conditions))
        .orderBy(
          desc(sceneTemplates.isDefault),
          asc(sceneTemplates.sortOrder),
          asc(sceneTemplates.key),
        )

      const defaultLocale = (await readDefaultLocale()) ?? locale
      const texts = await loadTranslationTexts(
        'scene_template',
        rows.map((row) => row.id),
        [locale, defaultLocale],
      )

      return rows.map((row) =>
        toPublicSceneTemplate(row, resolveTranslationText(texts, row.id, locale, defaultLocale)),
      )
    },

    async listAssets(
      { page, limit, q, projectTypeId, category, kind, familyKey, status, reviewStatus },
      locale,
    ) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(
          or(
            ilike(assetPresets.key, pattern),
            exists(
              getDb()
                .select({ value: sql`1` })
                .from(assetPresetTranslations)
                .where(
                  and(
                    eq(assetPresetTranslations.assetPresetId, assetPresets.id),
                    ilike(assetPresetTranslations.name, pattern),
                  ),
                ),
            ),
          ),
        )
      }
      if (projectTypeId) conditions.push(eq(assetPresets.projectTypeId, projectTypeId))
      if (category) conditions.push(eq(assetPresets.category, category))
      if (kind) conditions.push(eq(assetPresets.kind, kind))
      if (familyKey) conditions.push(eq(assetPresets.familyKey, familyKey))
      if (status === 'active') conditions.push(eq(assetPresets.isActive, true))
      if (status === 'inactive') conditions.push(eq(assetPresets.isActive, false))
      if (reviewStatus) conditions.push(eq(assetPresets.reviewStatus, reviewStatus))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(assetPresets)
          .where(where)
          .orderBy(asc(assetPresets.sortOrder), asc(assetPresets.key))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(assetPresets)
          .where(where),
      ])

      const ids = rows.map((row) => row.id)
      const [stats, display] = await Promise.all([
        loadTranslationStats('asset_preset', ids),
        loadDisplayTranslations('asset_preset', ids, locale),
      ])

      return {
        items: rows.map((row) => toAssetPresetView(row, stats.get(row.id), display.get(row.id))),
        total: totalRows[0]?.value ?? 0,
      }
    },

    findAssetById,

    async findAssetByKey(key) {
      const [row] = await getDb()
        .select()
        .from(assetPresets)
        .where(eq(assetPresets.key, key))
        .limit(1)
      return row ? toAssetPresetView(row) : null
    },

    async createAsset(input, locale) {
      const materialParams = await readAssetMaterialParams(getDb(), input.materialId)
      const meta = computeAssetMetrics(input.geometry, materialParams)

      const [inserted] = await getDb()
        .insert(assetPresets)
        .values({
          key: input.key,
          projectTypeId: input.projectTypeId,
          category: input.category,
          kind: input.kind,
          geometry: input.geometry,
          materialId: input.materialId,
          thumbnailUrl: input.thumbnailUrl,
          triangleCount: input.triangleCount ?? meta.metrics.triangles,
          familyKey: input.familyKey,
          variantParams: input.variantParams,
          tags: input.tags,
          isSystem: true,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
          source: 'manual',
          reviewStatus: 'approved',
          bbox: meta.bbox,
          anchors: meta.anchors,
          metrics: meta.metrics,
        })
        .returning({ id: assetPresets.id })

      if (!inserted) throw new Error('failed to create asset preset')
      await syncDefaultTranslation('asset_preset', inserted.id, input.name)
      const created = await findAssetById(inserted.id, locale)
      if (!created) throw new Error('created asset preset not found')
      return created
    },

    async updateAsset(id, patch, locale, reviewerId) {
      const set: Partial<typeof assetPresets.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.projectTypeId !== undefined) set.projectTypeId = patch.projectTypeId
      if (patch.category !== undefined) set.category = patch.category
      if (patch.kind !== undefined) set.kind = patch.kind
      if (patch.geometry !== undefined) set.geometry = patch.geometry
      if (patch.materialId !== undefined) set.materialId = patch.materialId
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.triangleCount !== undefined) set.triangleCount = patch.triangleCount
      if (patch.familyKey !== undefined) set.familyKey = patch.familyKey
      if (patch.variantParams !== undefined) set.variantParams = patch.variantParams
      if (patch.tags !== undefined) set.tags = patch.tags
      if (patch.isActive !== undefined) set.isActive = patch.isActive
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder
      if (patch.reviewStatus !== undefined) {
        set.reviewStatus = patch.reviewStatus
        // C1.8：驳回即下架，避免“rejected 但仍 active”继续出现在公开端。
        if (patch.reviewStatus === 'rejected') set.isActive = false
        // 通过后清空历史驳回理由；驳回理由由 schema 保证非空。
        set.reviewNote =
          patch.reviewStatus === 'rejected' ? (patch.reviewNote?.trim() ?? null) : null
        set.reviewedBy = reviewerId ?? null
        set.reviewedAt = new Date()
      }

      // 几何或材质变化时重算 C2 指标；仅改名/分类时不覆盖已有的手工三角面。
      if (patch.geometry !== undefined || patch.materialId !== undefined) {
        const [existing] = await getDb()
          .select({ geometry: assetPresets.geometry, materialId: assetPresets.materialId })
          .from(assetPresets)
          .where(eq(assetPresets.id, id))
          .limit(1)
        if (!existing) return null

        const geometry = patch.geometry ?? parseAssetGeometry(existing.geometry)
        const materialId = patch.materialId !== undefined ? patch.materialId : existing.materialId
        const meta = computeAssetMetrics(
          geometry,
          await readAssetMaterialParams(getDb(), materialId),
        )
        set.bbox = meta.bbox
        set.anchors = meta.anchors
        set.metrics = meta.metrics
        if (patch.triangleCount === undefined) set.triangleCount = meta.metrics.triangles
      }

      await getDb().update(assetPresets).set(set).where(eq(assetPresets.id, id))
      if (patch.name !== undefined) {
        await syncDefaultTranslation('asset_preset', id, patch.name)
      }
      return findAssetById(id, locale)
    },

    async importAssetManifests(manifests, dryRun, locale) {
      const result = await importAssetManifests(getDb(), manifests, !dryRun)
      if (dryRun || !result.applied) return result

      const assets = (
        await Promise.all(
          result.results.map((item) => (item.id ? findAssetById(item.id, locale) : null)),
        )
      ).filter((item): item is AssetPresetView => item !== null)

      return { ...result, assets }
    },

    async createUserAsset(input, locale) {
      const meta = computeAssetMetrics(input.geometry)

      const [inserted] = await getDb()
        .insert(assetPresets)
        .values({
          key: createUserAssetKey(input.name),
          projectTypeId: input.projectTypeId,
          category: input.category,
          kind: 'composite',
          geometry: input.geometry,
          materialId: null,
          thumbnailUrl: input.thumbnailUrl,
          triangleCount: meta.metrics.triangles,
          tags: [],
          isSystem: false,
          isActive: true,
          sortOrder: 0,
          source: 'editor',
          reviewStatus: 'pending',
          createdBy: input.ownerId,
          bbox: meta.bbox,
          anchors: meta.anchors,
          metrics: meta.metrics,
        })
        .returning({ id: assetPresets.id })

      if (!inserted) throw new Error('failed to create user asset')
      await syncDefaultTranslation('asset_preset', inserted.id, input.name, input.description)
      const created = await findAssetById(inserted.id, locale)
      if (!created) throw new Error('created user asset not found')
      return created
    },

    async listUserAssets(ownerId, { page, limit, projectTypeId, reviewStatus }, locale) {
      const conditions = [eq(assetPresets.createdBy, ownerId)]
      if (projectTypeId) conditions.push(eq(assetPresets.projectTypeId, projectTypeId))
      if (reviewStatus) conditions.push(eq(assetPresets.reviewStatus, reviewStatus))
      const where = and(...conditions)

      const db = getDb()
      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(assetPresets)
          .where(where)
          .orderBy(desc(assetPresets.createdAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(assetPresets)
          .where(where),
      ])

      const ids = rows.map((row) => row.id)
      const [stats, display] = await Promise.all([
        loadTranslationStats('asset_preset', ids),
        loadDisplayTranslations('asset_preset', ids, locale),
      ])

      return {
        items: rows.map((row) => toAssetPresetView(row, stats.get(row.id), display.get(row.id))),
        total: totalRows[0]?.value ?? 0,
      }
    },

    async listMaterials({ page, limit, q, projectTypeId, status }, locale) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(
          or(
            ilike(materials.key, pattern),
            exists(
              getDb()
                .select({ value: sql`1` })
                .from(materialTranslations)
                .where(
                  and(
                    eq(materialTranslations.materialId, materials.id),
                    ilike(materialTranslations.name, pattern),
                  ),
                ),
            ),
          ),
        )
      }
      if (projectTypeId) conditions.push(eq(materials.projectTypeId, projectTypeId))
      if (status === 'active') conditions.push(eq(materials.isActive, true))
      if (status === 'inactive') conditions.push(eq(materials.isActive, false))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(materials)
          .where(where)
          .orderBy(asc(materials.key))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(materials)
          .where(where),
      ])

      const ids = rows.map((row) => row.id)
      const [stats, display] = await Promise.all([
        loadTranslationStats('material', ids),
        loadDisplayTranslations('material', ids, locale),
      ])

      return {
        items: rows.map((row) => toMaterialView(row, stats.get(row.id), display.get(row.id))),
        total: totalRows[0]?.value ?? 0,
      }
    },

    findMaterialById,

    async findMaterialByKey(key) {
      const [row] = await getDb().select().from(materials).where(eq(materials.key, key)).limit(1)
      return row ? toMaterialView(row) : null
    },

    async createMaterial(input, locale) {
      const [inserted] = await getDb()
        .insert(materials)
        .values({
          key: input.key,
          ownerId: null,
          projectTypeId: input.projectTypeId,
          params: input.params,
          thumbnailUrl: input.thumbnailUrl,
          isSystem: true,
          isActive: input.isActive,
        })
        .returning({ id: materials.id })

      if (!inserted) throw new Error('failed to create material')
      await syncDefaultTranslation('material', inserted.id, input.name)
      const created = await findMaterialById(inserted.id, locale)
      if (!created) throw new Error('created material not found')
      return created
    },

    async updateMaterial(id, patch, locale) {
      const set: Partial<typeof materials.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.projectTypeId !== undefined) set.projectTypeId = patch.projectTypeId
      if (patch.params !== undefined) set.params = patch.params
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.isActive !== undefined) set.isActive = patch.isActive

      await getDb().update(materials).set(set).where(eq(materials.id, id))
      if (patch.name !== undefined) {
        await syncDefaultTranslation('material', id, patch.name)
      }
      return findMaterialById(id, locale)
    },

    async listEnvironments({ page, limit, q, projectTypeId, status }, locale) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(
          or(
            ilike(environments.key, pattern),
            exists(
              getDb()
                .select({ value: sql`1` })
                .from(environmentTranslations)
                .where(
                  and(
                    eq(environmentTranslations.environmentId, environments.id),
                    ilike(environmentTranslations.name, pattern),
                  ),
                ),
            ),
          ),
        )
      }
      if (projectTypeId) conditions.push(eq(environments.projectTypeId, projectTypeId))
      if (status === 'active') conditions.push(eq(environments.isActive, true))
      if (status === 'inactive') conditions.push(eq(environments.isActive, false))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(environments)
          .where(where)
          .orderBy(asc(environments.sortOrder), asc(environments.key))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(environments)
          .where(where),
      ])

      const ids = rows.map((row) => row.id)
      const [stats, display] = await Promise.all([
        loadTranslationStats('environment', ids),
        loadDisplayTranslations('environment', ids, locale),
      ])

      return {
        items: rows.map((row) => toEnvironmentView(row, stats.get(row.id), display.get(row.id))),
        total: totalRows[0]?.value ?? 0,
      }
    },

    findEnvironmentById,

    async findEnvironmentByKey(key) {
      const [row] = await getDb()
        .select()
        .from(environments)
        .where(eq(environments.key, key))
        .limit(1)
      return row ? toEnvironmentView(row) : null
    },

    async createEnvironment(input, locale) {
      const [inserted] = await getDb()
        .insert(environments)
        .values({
          key: input.key,
          projectTypeId: input.projectTypeId,
          config: input.config,
          thumbnailUrl: input.thumbnailUrl,
          isSystem: true,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        })
        .returning({ id: environments.id })

      if (!inserted) throw new Error('failed to create environment')
      await syncDefaultTranslation('environment', inserted.id, input.name)
      const created = await findEnvironmentById(inserted.id, locale)
      if (!created) throw new Error('created environment not found')
      return created
    },

    async updateEnvironment(id, patch, locale) {
      const set: Partial<typeof environments.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.projectTypeId !== undefined) set.projectTypeId = patch.projectTypeId
      if (patch.config !== undefined) set.config = patch.config
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.isActive !== undefined) set.isActive = patch.isActive
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder

      await getDb().update(environments).set(set).where(eq(environments.id, id))
      if (patch.name !== undefined) {
        await syncDefaultTranslation('environment', id, patch.name)
      }
      return findEnvironmentById(id, locale)
    },

    async listLights({ page, limit, q, projectTypeId, status }, locale) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(
          or(
            ilike(lights.key, pattern),
            exists(
              getDb()
                .select({ value: sql`1` })
                .from(lightTranslations)
                .where(
                  and(
                    eq(lightTranslations.lightId, lights.id),
                    ilike(lightTranslations.name, pattern),
                  ),
                ),
            ),
          ),
        )
      }
      if (projectTypeId) conditions.push(eq(lights.projectTypeId, projectTypeId))
      if (status === 'active') conditions.push(eq(lights.isActive, true))
      if (status === 'inactive') conditions.push(eq(lights.isActive, false))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(lights)
          .where(where)
          .orderBy(asc(lights.sortOrder), asc(lights.key))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(lights)
          .where(where),
      ])

      const ids = rows.map((row) => row.id)
      const [stats, display] = await Promise.all([
        loadTranslationStats('light', ids),
        loadDisplayTranslations('light', ids, locale),
      ])

      return {
        items: rows.map((row) => toLightView(row, stats.get(row.id), display.get(row.id))),
        total: totalRows[0]?.value ?? 0,
      }
    },

    findLightById,

    async findLightByKey(key) {
      const [row] = await getDb().select().from(lights).where(eq(lights.key, key)).limit(1)
      return row ? toLightView(row) : null
    },

    async createLight(input, locale) {
      const [inserted] = await getDb()
        .insert(lights)
        .values({
          key: input.key,
          projectTypeId: input.projectTypeId,
          kind: input.kind,
          config: input.config,
          thumbnailUrl: input.thumbnailUrl,
          isSystem: true,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        })
        .returning({ id: lights.id })

      if (!inserted) throw new Error('failed to create light')
      await syncDefaultTranslation('light', inserted.id, input.name)
      const created = await findLightById(inserted.id, locale)
      if (!created) throw new Error('created light not found')
      return created
    },

    async updateLight(id, patch, locale) {
      const set: Partial<typeof lights.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.projectTypeId !== undefined) set.projectTypeId = patch.projectTypeId
      if (patch.kind !== undefined) set.kind = patch.kind
      if (patch.config !== undefined) set.config = patch.config
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.isActive !== undefined) set.isActive = patch.isActive
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder

      await getDb().update(lights).set(set).where(eq(lights.id, id))
      if (patch.name !== undefined) {
        await syncDefaultTranslation('light', id, patch.name)
      }
      return findLightById(id, locale)
    },

    async listProjects(
      { page, limit, q, owner, status, visibility, projectTypeId, featured },
      locale,
    ) {
      const conditions = [isNull(projects.deletedAt)]
      if (q) {
        const pattern = `%${q}%`
        const condition = or(
          ilike(projects.name, pattern),
          ilike(projects.slug, pattern),
          ilike(users.email, pattern),
          ilike(users.displayName, pattern),
        )
        if (condition) conditions.push(condition)
      }
      if (owner) {
        const pattern = `%${owner}%`
        const condition = or(ilike(users.email, pattern), ilike(users.displayName, pattern))
        if (condition) conditions.push(condition)
      }
      if (status !== 'all') conditions.push(eq(projects.status, status))
      if (visibility !== 'all') conditions.push(eq(projects.visibility, visibility))
      if (projectTypeId) conditions.push(eq(projects.projectTypeId, projectTypeId))
      if (featured === 'true') conditions.push(eq(projects.featured, true))
      if (featured === 'false') conditions.push(eq(projects.featured, false))

      const where = and(...conditions)
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select(projectColumns)
          .from(projects)
          .innerJoin(users, eq(projects.ownerId, users.id))
          .innerJoin(projectTypes, eq(projects.projectTypeId, projectTypes.id))
          .where(where)
          .orderBy(desc(projects.updatedAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(projects)
          .innerJoin(users, eq(projects.ownerId, users.id))
          .where(where),
      ])

      // 项目类型名称按后台展示语言解析，与项目类型下拉框保持一致；缺失时回退 SQL 中的默认语言。
      const display = await loadDisplayTranslations(
        'project_type',
        [...new Set(rows.map((row) => row.projectTypeId as string))],
        locale,
      )

      const items = rows.map((row) => {
        const view = toAdminProjectView(row)
        const translated = display.get(view.projectTypeId)
        return translated?.name ? { ...view, projectTypeName: translated.name } : view
      })

      return { items, total: totalRows[0]?.value ?? 0 }
    },

    findProjectById,

    async unpublishProject(id) {
      await getDb()
        .update(projects)
        .set({ status: 'archived', visibility: 'private', updatedAt: new Date() })
        .where(eq(projects.id, id))
      return findProjectById(id)
    },

    async updateFeaturedProject(id, patch) {
      const db = getDb()
      const [row] = await db.select().from(projects).where(eq(projects.id, id)).limit(1)
      if (!row || row.deletedAt) return null
      if (row.status !== 'published') {
        // 只有已发布项目可以设置为精选；此处静默忽略 featured 字段，只允许调整 featuredSort
      }

      const set: Record<string, unknown> = { updatedAt: new Date() }
      if (patch.featured !== undefined) {
        // 只有 published 项目允许标记为精选，已发布项目可以随时取消
        if (row.status === 'published') set.featured = patch.featured
        else set.featured = false
      }
      if (patch.featuredSort !== undefined) set.featuredSort = patch.featuredSort
      await db.update(projects).set(set).where(eq(projects.id, id))
      return findProjectById(id)
    },

    async listFeaturedPublicProjects() {
      const rows = await getDb()
        .select({
          id: projects.id,
          name: projects.name,
          slug: projects.slug,
          featuredSort: projects.featuredSort,
          featured: projects.featured,
          thumbnailUrl: projects.thumbnailUrl,
        })
        .from(projects)
        .where(
          and(
            eq(projects.status, 'published'),
            isNull(projects.deletedAt),
            eq(projects.featured, true),
          ),
        )
        .orderBy(asc(projects.featuredSort), asc(projects.publishedAt))

      return rows.map(toPublicFeaturedProject)
    },

    async getShowcaseStats() {
      const db = getDb()
      const totalCount = await db.$count(
        projectShares,
        and(isNull(projectShares.revokedAt), sql`expires_at is null or expires_at > now()`),
      )

      const day7 = new Date()
      day7.setDate(day7.getDate() - 7)
      const day30 = new Date()
      day30.setDate(day30.getDate() - 30)

      const day7Query = and(
        eq(auditLogs.action, 'showcase_share_view'),
        gt(auditLogs.createdAt, day7),
      )
      const day30Query = and(
        eq(auditLogs.action, 'showcase_share_view'),
        gt(auditLogs.createdAt, day30),
      )
      const totalViewsQuery = eq(auditLogs.action, 'showcase_share_view')

      const [day7Count, day30Count, totalViews, uniqueSharers] = await Promise.all([
        db.$count(auditLogs, day7Query),
        db.$count(auditLogs, day30Query),
        db.$count(auditLogs, totalViewsQuery),
        db
          .select({ value: sql<number>`count(distinct target_id)::int` })
          .from(auditLogs)
          .where(eq(auditLogs.action, 'showcase_share_view')),
      ])

      return {
        total: Number(totalViews ?? 0),
        day30: Number(day30Count ?? 0),
        day7: Number(day7Count ?? 0),
        shareOpenCount: Number(totalCount ?? 0),
        uniqueSharers: Number(uniqueSharers[0]?.value ?? 0),
      }
    },

    async listPublicProjectTypes(locale) {
      const rows = await getDb()
        .select()
        .from(projectTypes)
        .where(eq(projectTypes.isActive, true))
        .orderBy(asc(projectTypes.sortOrder), asc(projectTypes.code))

      const defaultLocale = (await readDefaultLocale()) ?? locale
      const texts = await loadTranslationTexts(
        'project_type',
        rows.map((row) => row.id),
        [locale, defaultLocale],
      )

      return rows.map((row) =>
        toPublicProjectType(row, resolveTranslationText(texts, row.id, locale, defaultLocale)),
      )
    },

    async listPublicAssets({ projectTypeId, category, q, limit, supports }, locale) {
      // C1.8：公开素材 = 启用 + 系统素材或审核通过；rejected/待审不可见。
      // C4.4：没有缩略图的素材不再进入公开目录（覆盖率已达 100%）。
      const visible = or(eq(assetPresets.isSystem, true), eq(assetPresets.reviewStatus, 'approved'))
      const conditions = [eq(assetPresets.isActive, true), ne(assetPresets.thumbnailUrl, '')]
      if (visible) conditions.push(visible)
      let categoryWhitelist: string[] | null = null
      if (projectTypeId) {
        const scope = or(
          isNull(assetPresets.projectTypeId),
          eq(assetPresets.projectTypeId, projectTypeId),
        )
        if (scope) conditions.push(scope)

        categoryWhitelist = readCatalogWhitelist(
          await readProjectTypeConfig(projectTypeId),
          'assetCategories',
        )
        // 空数组表示该项目类型不开放任何素材分类。
        if (categoryWhitelist?.length === 0) return []
        if (categoryWhitelist) conditions.push(inArray(assetPresets.category, categoryWhitelist))
      }
      if (category) conditions.push(eq(assetPresets.category, category))
      if (supports && supports.length > 0) conditions.push(inArray(assetPresets.kind, supports))
      if (q) {
        const pattern = catalogSearchPattern(q)
        const search = or(
          normalizedLike(sql`${assetPresets.key}`, pattern),
          normalizedLike(sql`${assetPresets.category}`, pattern),
          assetTagsLike(pattern),
          exists(
            getDb()
              .select({ value: sql`1` })
              .from(assetPresetTranslations)
              .where(
                and(
                  eq(assetPresetTranslations.assetPresetId, assetPresets.id),
                  normalizedLike(sql`${assetPresetTranslations.name}`, pattern),
                ),
              ),
          ),
        )
        if (search) conditions.push(search)
      }

      const rows = await getDb()
        .select()
        .from(assetPresets)
        .where(and(...conditions))
        .orderBy(asc(assetPresets.sortOrder), asc(assetPresets.key))
        .limit(limit)

      const defaultLocale = (await readDefaultLocale()) ?? locale
      const texts = await loadTranslationTexts(
        'asset_preset',
        rows.map((row) => row.id),
        [locale, defaultLocale],
      )

      return rows.map((row) =>
        toPublicAsset(row, resolveTranslationText(texts, row.id, locale, defaultLocale)),
      )
    },

    async listPublicMaterials(projectTypeId, locale, q) {
      const conditions = [
        eq(materials.isSystem, true),
        eq(materials.isActive, true),
        ne(materials.thumbnailUrl, ''),
      ]
      if (projectTypeId) {
        const scope = or(
          isNull(materials.projectTypeId),
          eq(materials.projectTypeId, projectTypeId),
        )
        if (scope) conditions.push(scope)

        const whitelist = readCatalogWhitelist(
          await readProjectTypeConfig(projectTypeId),
          'materialKeys',
        )
        if (whitelist?.length === 0) return []
        if (whitelist) conditions.push(inArray(materials.key, whitelist))
      }
      if (q) {
        const pattern = catalogSearchPattern(q)
        const search = or(
          normalizedLike(sql`${materials.key}`, pattern),
          exists(
            getDb()
              .select({ value: sql`1` })
              .from(materialTranslations)
              .where(
                and(
                  eq(materialTranslations.materialId, materials.id),
                  normalizedLike(sql`${materialTranslations.name}`, pattern),
                ),
              ),
          ),
        )
        if (search) conditions.push(search)
      }

      const rows = await getDb()
        .select()
        .from(materials)
        .where(and(...conditions))
        .orderBy(asc(materials.key))

      const defaultLocale = (await readDefaultLocale()) ?? locale
      const texts = await loadTranslationTexts(
        'material',
        rows.map((row) => row.id),
        [locale, defaultLocale],
      )

      return rows.map((row) =>
        toPublicMaterial(row, resolveTranslationText(texts, row.id, locale, defaultLocale)),
      )
    },

    async listPublicEnvironments(projectTypeId, locale, q) {
      const conditions = [
        eq(environments.isSystem, true),
        eq(environments.isActive, true),
        ne(environments.thumbnailUrl, ''),
      ]
      if (projectTypeId) {
        const scope = or(
          isNull(environments.projectTypeId),
          eq(environments.projectTypeId, projectTypeId),
        )
        if (scope) conditions.push(scope)

        const whitelist = readCatalogWhitelist(
          await readProjectTypeConfig(projectTypeId),
          'environmentKeys',
        )
        if (whitelist?.length === 0) return []
        if (whitelist) conditions.push(inArray(environments.key, whitelist))
      }
      if (q) {
        const pattern = catalogSearchPattern(q)
        const search = or(
          normalizedLike(sql`${environments.key}`, pattern),
          exists(
            getDb()
              .select({ value: sql`1` })
              .from(environmentTranslations)
              .where(
                and(
                  eq(environmentTranslations.environmentId, environments.id),
                  normalizedLike(sql`${environmentTranslations.name}`, pattern),
                ),
              ),
          ),
        )
        if (search) conditions.push(search)
      }

      const rows = await getDb()
        .select()
        .from(environments)
        .where(and(...conditions))
        .orderBy(asc(environments.sortOrder), asc(environments.key))

      const defaultLocale = (await readDefaultLocale()) ?? locale
      const texts = await loadTranslationTexts(
        'environment',
        rows.map((row) => row.id),
        [locale, defaultLocale],
      )

      return rows.map((row) =>
        toPublicEnvironment(row, resolveTranslationText(texts, row.id, locale, defaultLocale)),
      )
    },

    async listPublicLights(projectTypeId, locale, q) {
      const conditions = [
        eq(lights.isSystem, true),
        eq(lights.isActive, true),
        ne(lights.thumbnailUrl, ''),
      ]
      if (projectTypeId) {
        const scope = or(isNull(lights.projectTypeId), eq(lights.projectTypeId, projectTypeId))
        if (scope) conditions.push(scope)
      }
      // 项目类型配置目前没有 lightKeys；environmentKeys 是环境预设 key，
      // 不能复用作灯光白名单，否则会把所有灯光过滤为空。
      if (q) {
        const pattern = catalogSearchPattern(q)
        const search = or(
          normalizedLike(sql`${lights.key}`, pattern),
          exists(
            getDb()
              .select({ value: sql`1` })
              .from(lightTranslations)
              .where(
                and(
                  eq(lightTranslations.lightId, lights.id),
                  normalizedLike(sql`${lightTranslations.name}`, pattern),
                ),
              ),
          ),
        )
        if (search) conditions.push(search)
      }

      const rows = await getDb()
        .select()
        .from(lights)
        .where(and(...conditions))
        .orderBy(asc(lights.sortOrder), asc(lights.key))

      const defaultLocale = (await readDefaultLocale()) ?? locale
      const texts = await loadTranslationTexts(
        'light',
        rows.map((row) => row.id),
        [locale, defaultLocale],
      )

      return rows.map((row) =>
        toPublicLight(row, resolveTranslationText(texts, row.id, locale, defaultLocale)),
      )
    },

    async findPublicProjectBySlug(slug, locale) {
      const [row] = await getDb()
        .select({
          id: projects.id,
          name: projects.name,
          description: projects.description,
          slug: projects.slug,
          scene: projectVersions.scene,
          thumbnailUrl: projects.thumbnailUrl,
          publishedAt: projects.publishedAt,
          updatedAt: projects.updatedAt,
          ownerId: users.id,
          ownerDisplayName: users.displayName,
          ownerUsername: users.username,
          projectTypeId: projectTypes.id,
          projectTypeCode: projectTypes.code,
          unit: projectTypes.unit,
          displayUnit: projectTypes.displayUnit,
          gridSize: projectTypes.gridSize,
          projectTypeConfig: projectTypes.config,
        })
        .from(projects)
        .innerJoin(users, eq(projects.ownerId, users.id))
        .innerJoin(projectTypes, eq(projects.projectTypeId, projectTypes.id))
        .leftJoin(projectVersions, eq(projects.publishedVersionId, projectVersions.id))
        .where(
          and(
            eq(projects.slug, slug),
            eq(projects.status, 'published'),
            eq(projects.visibility, 'public'),
            isNull(projects.deletedAt),
          ),
        )
        .limit(1)

      if (!row || !row.slug) return null

      const defaultLocale = (await readDefaultLocale()) ?? locale
      const texts = await loadTranslationTexts(
        'project_type',
        [row.projectTypeId],
        [locale, defaultLocale],
      )

      return {
        id: row.id,
        name: row.name,
        description: row.description,
        slug: row.slug,
        scene: (row.scene ?? {}) as Record<string, unknown>,
        thumbnailUrl: row.thumbnailUrl,
        projectType: {
          id: row.projectTypeId,
          code: row.projectTypeCode,
          name: resolveTranslationText(texts, row.projectTypeId, locale, defaultLocale).name,
          unit: normalizeProjectTypeUnit(row.unit),
          displayUnit: normalizeProjectTypeUnit(row.displayUnit),
          gridSize: Number(row.gridSize),
          config: parseProjectTypeConfig(row.projectTypeConfig),
        },
        owner: {
          id: row.ownerId,
          displayName: row.ownerDisplayName,
          username: row.ownerUsername,
        },
        publishedAt: iso(row.publishedAt),
        updatedAt: row.updatedAt.toISOString(),
      }
    },

    async getPublicShareStatus(token) {
      const [row] = await getDb()
        .select({
          shareExpiresAt: projectShares.expiresAt,
          shareRevokedAt: projectShares.revokedAt,
          status: projects.status,
          publishedVersionId: projectVersions.id,
        })
        .from(projectShares)
        .innerJoin(projects, eq(projectShares.projectId, projects.id))
        .leftJoin(projectVersions, eq(projects.publishedVersionId, projectVersions.id))
        .where(and(eq(projectShares.token, token), isNull(projects.deletedAt)))
        .limit(1)

      if (!row) return 'missing'
      if (row.shareRevokedAt) return 'revoked'
      if (row.shareExpiresAt && row.shareExpiresAt.getTime() <= Date.now()) return 'revoked'
      if (row.status !== 'published' || !row.publishedVersionId) return 'missing'
      return 'ok'
    },

    async findPublicProjectByShareToken(token, locale) {
      const [row] = await getDb()
        .select({
          shareToken: projectShares.token,
          shareExpiresAt: projectShares.expiresAt,
          shareRevokedAt: projectShares.revokedAt,
          id: projects.id,
          name: projects.name,
          description: projects.description,
          slug: projects.slug,
          visibility: projects.visibility,
          status: projects.status,
          scene: projectVersions.scene,
          thumbnailUrl: projects.thumbnailUrl,
          publishedAt: projects.publishedAt,
          updatedAt: projects.updatedAt,
          ownerId: users.id,
          ownerDisplayName: users.displayName,
          ownerUsername: users.username,
          projectTypeId: projectTypes.id,
          projectTypeCode: projectTypes.code,
          unit: projectTypes.unit,
          displayUnit: projectTypes.displayUnit,
          gridSize: projectTypes.gridSize,
          projectTypeConfig: projectTypes.config,
        })
        .from(projectShares)
        .innerJoin(projects, eq(projectShares.projectId, projects.id))
        .innerJoin(users, eq(projects.ownerId, users.id))
        .innerJoin(projectTypes, eq(projects.projectTypeId, projectTypes.id))
        .leftJoin(projectVersions, eq(projects.publishedVersionId, projectVersions.id))
        .where(and(eq(projectShares.token, token), isNull(projects.deletedAt)))
        .limit(1)

      if (!row) return { status: 'missing' }
      if (row.shareRevokedAt) return { status: 'revoked' }
      if (row.shareExpiresAt && row.shareExpiresAt.getTime() <= Date.now()) {
        return { status: 'revoked' }
      }
      if (row.status !== 'published' || !row.scene || !row.slug) {
        return { status: 'missing' }
      }

      const defaultLocale = (await readDefaultLocale()) ?? locale
      const texts = await loadTranslationTexts(
        'project_type',
        [row.projectTypeId],
        [locale, defaultLocale],
      )

      return {
        status: 'ok',
        showcase: {
          id: row.id,
          name: row.name,
          description: row.description,
          slug: row.slug,
          scene: await fillSceneMaterialTextures(getDb(), row.scene as Record<string, unknown>),
          thumbnailUrl: row.thumbnailUrl,
          projectType: {
            id: row.projectTypeId,
            code: row.projectTypeCode,
            name: resolveTranslationText(texts, row.projectTypeId, locale, defaultLocale).name,
            unit: normalizeProjectTypeUnit(row.unit),
            displayUnit: normalizeProjectTypeUnit(row.displayUnit),
            gridSize: Number(row.gridSize),
            config: parseProjectTypeConfig(row.projectTypeConfig),
          },
          owner: {
            id: row.ownerId,
            displayName: row.ownerDisplayName,
            username: row.ownerUsername,
          },
          publishedAt: iso(row.publishedAt),
          updatedAt: row.updatedAt.toISOString(),
          mode: 'view',
          visibility: row.visibility as PublicSharedShowcase['visibility'],
          shareToken: row.shareToken,
        },
      }
    },

    async listLanguages() {
      const rows = await getDb()
        .select()
        .from(languages)
        .orderBy(asc(languages.sortOrder), asc(languages.code))
      return rows.map(toLanguageView)
    },

    async createLanguage(input) {
      const [row] = await getDb()
        .insert(languages)
        .values({
          code: input.code,
          nativeName: input.nativeName,
          direction: input.direction,
          isEnabled: input.isEnabled,
          sortOrder: input.sortOrder,
        })
        .returning()

      if (!row) throw new Error('failed to create language')
      return toLanguageView(row)
    },

    async updateLanguage(code, patch) {
      const set: Partial<typeof languages.$inferInsert> = { updatedAt: new Date() }
      if (patch.nativeName !== undefined) set.nativeName = patch.nativeName
      if (patch.direction !== undefined) set.direction = patch.direction
      if (patch.isEnabled !== undefined) set.isEnabled = patch.isEnabled
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder

      const [row] = await getDb()
        .update(languages)
        .set(set)
        .where(eq(languages.code, code))
        .returning()

      return row ? toLanguageView(row) : null
    },

    async setDefaultLanguage(code) {
      return getDb().transaction(async (tx) => {
        const [target] = await tx.select().from(languages).where(eq(languages.code, code)).limit(1)
        if (!target) return null

        // 部分唯一索引只允许一个默认语言：先清空旧默认，再设置新默认。
        await tx
          .update(languages)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(eq(languages.isDefault, true))

        const [row] = await tx
          .update(languages)
          .set({ isDefault: true, isEnabled: true, updatedAt: new Date() })
          .where(eq(languages.code, code))
          .returning()

        return row ? toLanguageView(row) : null
      })
    },

    async deleteLanguage(code) {
      const [row] = await getDb()
        .select({ isDefault: languages.isDefault })
        .from(languages)
        .where(eq(languages.code, code))
        .limit(1)

      if (!row) return 'not_found'
      if (row.isDefault) return 'default'

      await getDb().delete(languages).where(eq(languages.code, code))
      return 'ok'
    },

    async listTranslations(entity, entityId) {
      if (!(await entityExists(entity, entityId))) return null

      const [languageRows, rows] = await Promise.all([
        readLanguages(),
        selectTranslationRows(entity, [entityId]),
      ])
      const defaultLocale = languageRows.find((row) => row.isDefault)?.code ?? ''
      const byLocale = new Map(rows.map((row) => [row.locale, row]))

      const items = languageRows.map((language) => {
        const row = byLocale.get(language.code)
        return {
          locale: language.code,
          nativeName: language.nativeName,
          direction: language.direction === 'rtl' ? ('rtl' as const) : ('ltr' as const),
          isDefault: language.isDefault,
          isEnabled: language.isEnabled,
          name: row?.name ?? null,
          description: row?.description ?? null,
          translated: Boolean(row),
          updatedAt: row ? row.updatedAt.toISOString() : null,
        }
      })

      return {
        entity,
        entityId,
        defaultLocale,
        items,
        // 只有启用语言才算待补；停用语言保留历史翻译但不计入完成度。
        missingLocales: items
          .filter((item) => item.isEnabled && !item.translated)
          .map((item) => item.locale),
      }
    },

    async upsertTranslation(entity, entityId, locale, input) {
      if (!(await entityExists(entity, entityId))) return 'entity_not_found'

      const language = (await readLanguages()).find((row) => row.code === locale)
      if (!language) return 'locale_not_found'

      await upsertTranslationRow(entity, entityId, locale, input)
      return 'ok'
    },

    async deleteTranslation(entity, entityId, locale) {
      if (!(await entityExists(entity, entityId))) return 'entity_not_found'

      const language = (await readLanguages()).find((row) => row.code === locale)
      if (!language) return 'locale_not_found'
      if (language.isDefault) return 'default_locked'

      const db = getDb()
      switch (entity) {
        case 'project_type': {
          const deleted = await db
            .delete(projectTypeTranslations)
            .where(
              and(
                eq(projectTypeTranslations.projectTypeId, entityId),
                eq(projectTypeTranslations.locale, locale),
              ),
            )
            .returning({ locale: projectTypeTranslations.locale })
          return deleted.length > 0 ? 'ok' : 'translation_not_found'
        }
        case 'asset_preset': {
          const deleted = await db
            .delete(assetPresetTranslations)
            .where(
              and(
                eq(assetPresetTranslations.assetPresetId, entityId),
                eq(assetPresetTranslations.locale, locale),
              ),
            )
            .returning({ locale: assetPresetTranslations.locale })
          return deleted.length > 0 ? 'ok' : 'translation_not_found'
        }
        case 'material': {
          const deleted = await db
            .delete(materialTranslations)
            .where(
              and(
                eq(materialTranslations.materialId, entityId),
                eq(materialTranslations.locale, locale),
              ),
            )
            .returning({ locale: materialTranslations.locale })
          return deleted.length > 0 ? 'ok' : 'translation_not_found'
        }
        case 'environment': {
          const deleted = await db
            .delete(environmentTranslations)
            .where(
              and(
                eq(environmentTranslations.environmentId, entityId),
                eq(environmentTranslations.locale, locale),
              ),
            )
            .returning({ locale: environmentTranslations.locale })
          return deleted.length > 0 ? 'ok' : 'translation_not_found'
        }
        case 'light': {
          const deleted = await db
            .delete(lightTranslations)
            .where(
              and(eq(lightTranslations.lightId, entityId), eq(lightTranslations.locale, locale)),
            )
            .returning({ locale: lightTranslations.locale })
          return deleted.length > 0 ? 'ok' : 'translation_not_found'
        }
      }

      throw new Error(`unsupported translation entity: ${entity}`)
    },

    async writeAudit(entry: AuditEntry) {
      await getDb()
        .insert(auditLogs)
        .values({
          actorId: entry.actorId ?? null,
          actorEmail: entry.actorEmail ?? null,
          action: entry.action,
          targetType: entry.targetType ?? null,
          targetId: entry.targetId ?? null,
          ip: entry.ip ?? null,
          userAgent: entry.userAgent ?? null,
          requestId: entry.requestId ?? null,
          metadata: entry.metadata ?? {},
        })
    },
  }
}
