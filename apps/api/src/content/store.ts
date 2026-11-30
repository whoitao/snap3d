import type {
  AdminProjectListQuery,
  AdminProjectView,
  AssetPresetListQuery,
  AssetPresetView,
  CreateAssetPresetBody,
  CreateEnvironmentBody,
  CreateMaterialBody,
  CreateProjectTypeBody,
  EnvironmentListQuery,
  EnvironmentView,
  MaterialListQuery,
  MaterialView,
  ProjectTypeListQuery,
  ProjectTypeView,
  PublicAssetPreset,
  PublicEnvironment,
  PublicFeaturedProject,
  PublicMaterial,
  PublicProjectType,
  PublicSharedShowcase,
  PublicShowcase,
  ShowcaseVisitsStats,
  UpdateAssetPresetBody,
  UpdateEnvironmentBody,
  UpdateFeaturedProjectBody,
  UpdateMaterialBody,
  UpdateProjectTypeBody,
} from '@snap3d/shared'
import {
  parseAssetGeometry,
  parseEnvironmentConfig,
  parseMaterialParams,
  parseProjectTypeConfig,
  projectTypeDefaultSceneSchema,
} from '@snap3d/shared'
import type { Database } from '@snap3d/db'
import {
  assetPresets,
  auditLogs,
  environments,
  materials,
  projectTypes,
  projectShares,
  projectVersions,
  projects,
  users,
} from '@snap3d/db'
import { and, asc, desc, eq, gt, ilike, isNull, or, sql } from 'drizzle-orm'

import type { AuditEntry } from '../auth/store'

export interface PageResult<T> {
  items: T[]
  total: number
}

export type PublicShareLookup =
  { status: 'ok'; showcase: PublicSharedShowcase } | { status: 'revoked' } | { status: 'missing' }

export interface PublicAssetQuery {
  projectTypeId?: string
  category?: string
  q?: string
  limit: number
}

/** M4 内容配置的数据访问接口；API 路由只依赖该接口，测试可注入内存实现。 */
export interface ContentStore {
  listProjectTypes(params: ProjectTypeListQuery): Promise<PageResult<ProjectTypeView>>
  findProjectTypeById(id: string): Promise<ProjectTypeView | null>
  findProjectTypeByCode(code: string): Promise<ProjectTypeView | null>
  createProjectType(input: CreateProjectTypeBody): Promise<ProjectTypeView>
  updateProjectType(id: string, patch: UpdateProjectTypeBody): Promise<ProjectTypeView | null>

  listAssets(params: AssetPresetListQuery): Promise<PageResult<AssetPresetView>>
  findAssetById(id: string): Promise<AssetPresetView | null>
  findAssetByKey(key: string): Promise<AssetPresetView | null>
  createAsset(input: CreateAssetPresetBody): Promise<AssetPresetView>
  updateAsset(id: string, patch: UpdateAssetPresetBody): Promise<AssetPresetView | null>

  listMaterials(params: MaterialListQuery): Promise<PageResult<MaterialView>>
  findMaterialById(id: string): Promise<MaterialView | null>
  findMaterialByKey(key: string): Promise<MaterialView | null>
  createMaterial(input: CreateMaterialBody): Promise<MaterialView>
  updateMaterial(id: string, patch: UpdateMaterialBody): Promise<MaterialView | null>

  listEnvironments(params: EnvironmentListQuery): Promise<PageResult<EnvironmentView>>
  findEnvironmentById(id: string): Promise<EnvironmentView | null>
  findEnvironmentByKey(key: string): Promise<EnvironmentView | null>
  createEnvironment(input: CreateEnvironmentBody): Promise<EnvironmentView>
  updateEnvironment(id: string, patch: UpdateEnvironmentBody): Promise<EnvironmentView | null>

  listProjects(params: AdminProjectListQuery): Promise<PageResult<AdminProjectView>>
  findProjectById(id: string): Promise<AdminProjectView | null>
  unpublishProject(id: string): Promise<AdminProjectView | null>
  updateFeaturedProject(
    id: string,
    patch: UpdateFeaturedProjectBody,
  ): Promise<AdminProjectView | null>
  listFeaturedPublicProjects(): Promise<PublicFeaturedProject[]>
  getShowcaseStats(): Promise<ShowcaseVisitsStats>

  listPublicProjectTypes(): Promise<PublicProjectType[]>
  listPublicAssets(query: PublicAssetQuery): Promise<PublicAssetPreset[]>
  listPublicMaterials(projectTypeId?: string): Promise<PublicMaterial[]>
  listPublicEnvironments(projectTypeId?: string): Promise<PublicEnvironment[]>
  findPublicProjectBySlug(slug: string): Promise<PublicShowcase | null>
  findPublicProjectByShareToken(token: string): Promise<PublicShareLookup>

  writeAudit(entry: AuditEntry): Promise<void>
}

type ProjectTypeRow = typeof projectTypes.$inferSelect
type AssetPresetRow = typeof assetPresets.$inferSelect
type MaterialRow = typeof materials.$inferSelect
type EnvironmentRow = typeof environments.$inferSelect

const iso = (value: Date | null) => (value ? value.toISOString() : null)

function parseDefaultScene(value: unknown): Record<string, unknown> {
  const parsed = projectTypeDefaultSceneSchema.safeParse(value)
  if (parsed.success) return parsed.data
  console.error('[snap3d-api] invalid default scene', parsed.error.issues)
  return {}
}

function toProjectTypeView(row: ProjectTypeRow): ProjectTypeView {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    unit: row.unit === 'cm' ? 'cm' : 'm',
    displayUnit: row.displayUnit === 'cm' ? 'cm' : 'm',
    gridSize: Number(row.gridSize),
    config: parseProjectTypeConfig(row.config),
    defaultScene: parseDefaultScene(row.defaultScene),
    coverUrl: row.coverUrl,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicProjectType(row: ProjectTypeRow): PublicProjectType {
  const view = toProjectTypeView(row)
  return {
    id: view.id,
    code: view.code,
    name: view.name,
    description: view.description,
    unit: view.unit,
    displayUnit: view.displayUnit,
    gridSize: view.gridSize,
    config: view.config,
    defaultScene: view.defaultScene,
    coverUrl: view.coverUrl,
    sortOrder: view.sortOrder,
  }
}

function toAssetPresetView(row: AssetPresetRow): AssetPresetView {
  return {
    id: row.id,
    key: row.key,
    projectTypeId: row.projectTypeId,
    category: row.category,
    name: row.name,
    kind: row.kind === 'composite' ? 'composite' : 'primitive',
    geometry: parseAssetGeometry(row.geometry),
    materialId: row.materialId,
    thumbnailUrl: row.thumbnailUrl,
    triangleCount: row.triangleCount,
    tags: row.tags,
    isSystem: row.isSystem,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicAsset(row: AssetPresetRow): PublicAssetPreset {
  const view = toAssetPresetView(row)
  return {
    id: view.id,
    key: view.key,
    projectTypeId: view.projectTypeId,
    category: view.category,
    name: view.name,
    kind: view.kind,
    geometry: view.geometry,
    materialId: view.materialId,
    thumbnailUrl: view.thumbnailUrl,
    triangleCount: view.triangleCount,
    tags: view.tags,
    sortOrder: view.sortOrder,
  }
}

function toMaterialView(row: MaterialRow): MaterialView {
  return {
    id: row.id,
    key: row.key ?? '',
    ownerId: row.ownerId,
    projectTypeId: row.projectTypeId,
    name: row.name,
    params: parseMaterialParams(row.params),
    thumbnailUrl: row.thumbnailUrl,
    isSystem: row.isSystem,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicMaterial(row: MaterialRow): PublicMaterial {
  const view = toMaterialView(row)
  return {
    id: view.id,
    key: view.key,
    projectTypeId: view.projectTypeId,
    name: view.name,
    params: view.params,
    thumbnailUrl: view.thumbnailUrl,
  }
}

function toEnvironmentView(row: EnvironmentRow): EnvironmentView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    projectTypeId: row.projectTypeId,
    config: parseEnvironmentConfig(row.config),
    thumbnailUrl: row.thumbnailUrl,
    isSystem: row.isSystem,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toPublicEnvironment(row: EnvironmentRow): PublicEnvironment {
  const view = toEnvironmentView(row)
  return {
    id: view.id,
    key: view.key,
    name: view.name,
    projectTypeId: view.projectTypeId,
    config: view.config,
    thumbnailUrl: view.thumbnailUrl,
    sortOrder: view.sortOrder,
  }
}

const projectColumns = {
  id: projects.id,
  name: projects.name,
  description: projects.description,
  ownerId: projects.ownerId,
  ownerEmail: users.email,
  ownerDisplayName: users.displayName,
  projectTypeId: projects.projectTypeId,
  projectTypeCode: projectTypes.code,
  projectTypeName: projectTypes.name,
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

/** 默认实现：Drizzle + Postgres，连接在首次调用时建立。 */
export function createDrizzleContentStore(getDb: () => Database): ContentStore {
  async function findProjectTypeById(id: string): Promise<ProjectTypeView | null> {
    const [row] = await getDb().select().from(projectTypes).where(eq(projectTypes.id, id)).limit(1)
    return row ? toProjectTypeView(row) : null
  }

  async function findAssetById(id: string): Promise<AssetPresetView | null> {
    const [row] = await getDb().select().from(assetPresets).where(eq(assetPresets.id, id)).limit(1)
    return row ? toAssetPresetView(row) : null
  }

  async function findMaterialById(id: string): Promise<MaterialView | null> {
    const [row] = await getDb().select().from(materials).where(eq(materials.id, id)).limit(1)
    return row ? toMaterialView(row) : null
  }

  async function findEnvironmentById(id: string): Promise<EnvironmentView | null> {
    const [row] = await getDb().select().from(environments).where(eq(environments.id, id)).limit(1)
    return row ? toEnvironmentView(row) : null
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
    async listProjectTypes({ page, limit, q, status }) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(or(ilike(projectTypes.name, pattern), ilike(projectTypes.code, pattern)))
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

      return { items: rows.map(toProjectTypeView), total: totalRows[0]?.value ?? 0 }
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

    async createProjectType(input) {
      const [inserted] = await getDb()
        .insert(projectTypes)
        .values({
          code: input.code,
          name: input.name,
          description: input.description,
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
      const created = await findProjectTypeById(inserted.id)
      if (!created) throw new Error('created project type not found')
      return created
    },

    async updateProjectType(id, patch) {
      const set: Partial<typeof projectTypes.$inferInsert> = { updatedAt: new Date() }
      if (patch.name !== undefined) set.name = patch.name
      if (patch.description !== undefined) set.description = patch.description
      if (patch.unit !== undefined) set.unit = patch.unit
      if (patch.displayUnit !== undefined) set.displayUnit = patch.displayUnit
      if (patch.gridSize !== undefined) set.gridSize = String(patch.gridSize)
      if (patch.config !== undefined) set.config = patch.config
      if (patch.defaultScene !== undefined) set.defaultScene = patch.defaultScene
      if (patch.coverUrl !== undefined) set.coverUrl = patch.coverUrl
      if (patch.isActive !== undefined) set.isActive = patch.isActive
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder

      await getDb().update(projectTypes).set(set).where(eq(projectTypes.id, id))
      return findProjectTypeById(id)
    },

    async listAssets({ page, limit, q, projectTypeId, category, kind, status }) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(or(ilike(assetPresets.name, pattern), ilike(assetPresets.key, pattern)))
      }
      if (projectTypeId) conditions.push(eq(assetPresets.projectTypeId, projectTypeId))
      if (category) conditions.push(eq(assetPresets.category, category))
      if (kind) conditions.push(eq(assetPresets.kind, kind))
      if (status === 'active') conditions.push(eq(assetPresets.isActive, true))
      if (status === 'inactive') conditions.push(eq(assetPresets.isActive, false))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(assetPresets)
          .where(where)
          .orderBy(asc(assetPresets.sortOrder), asc(assetPresets.name))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(assetPresets)
          .where(where),
      ])

      return { items: rows.map(toAssetPresetView), total: totalRows[0]?.value ?? 0 }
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

    async createAsset(input) {
      const [inserted] = await getDb()
        .insert(assetPresets)
        .values({
          key: input.key,
          projectTypeId: input.projectTypeId,
          category: input.category,
          name: input.name,
          kind: input.kind,
          geometry: input.geometry,
          materialId: input.materialId,
          thumbnailUrl: input.thumbnailUrl,
          triangleCount: input.triangleCount,
          tags: input.tags,
          isSystem: true,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        })
        .returning({ id: assetPresets.id })

      if (!inserted) throw new Error('failed to create asset preset')
      const created = await findAssetById(inserted.id)
      if (!created) throw new Error('created asset preset not found')
      return created
    },

    async updateAsset(id, patch) {
      const set: Partial<typeof assetPresets.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.projectTypeId !== undefined) set.projectTypeId = patch.projectTypeId
      if (patch.category !== undefined) set.category = patch.category
      if (patch.name !== undefined) set.name = patch.name
      if (patch.kind !== undefined) set.kind = patch.kind
      if (patch.geometry !== undefined) set.geometry = patch.geometry
      if (patch.materialId !== undefined) set.materialId = patch.materialId
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.triangleCount !== undefined) set.triangleCount = patch.triangleCount
      if (patch.tags !== undefined) set.tags = patch.tags
      if (patch.isActive !== undefined) set.isActive = patch.isActive
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder

      await getDb().update(assetPresets).set(set).where(eq(assetPresets.id, id))
      return findAssetById(id)
    },

    async listMaterials({ page, limit, q, projectTypeId, status }) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(or(ilike(materials.name, pattern), ilike(materials.key, pattern)))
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
          .orderBy(asc(materials.name))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(materials)
          .where(where),
      ])

      return { items: rows.map(toMaterialView), total: totalRows[0]?.value ?? 0 }
    },

    findMaterialById,

    async findMaterialByKey(key) {
      const [row] = await getDb().select().from(materials).where(eq(materials.key, key)).limit(1)
      return row ? toMaterialView(row) : null
    },

    async createMaterial(input) {
      const [inserted] = await getDb()
        .insert(materials)
        .values({
          key: input.key,
          ownerId: null,
          projectTypeId: input.projectTypeId,
          name: input.name,
          params: input.params,
          thumbnailUrl: input.thumbnailUrl,
          isSystem: true,
          isActive: input.isActive,
        })
        .returning({ id: materials.id })

      if (!inserted) throw new Error('failed to create material')
      const created = await findMaterialById(inserted.id)
      if (!created) throw new Error('created material not found')
      return created
    },

    async updateMaterial(id, patch) {
      const set: Partial<typeof materials.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.projectTypeId !== undefined) set.projectTypeId = patch.projectTypeId
      if (patch.name !== undefined) set.name = patch.name
      if (patch.params !== undefined) set.params = patch.params
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.isActive !== undefined) set.isActive = patch.isActive

      await getDb().update(materials).set(set).where(eq(materials.id, id))
      return findMaterialById(id)
    },

    async listEnvironments({ page, limit, q, projectTypeId, status }) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(or(ilike(environments.name, pattern), ilike(environments.key, pattern)))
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
          .orderBy(asc(environments.sortOrder), asc(environments.name))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(environments)
          .where(where),
      ])

      return { items: rows.map(toEnvironmentView), total: totalRows[0]?.value ?? 0 }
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

    async createEnvironment(input) {
      const [inserted] = await getDb()
        .insert(environments)
        .values({
          key: input.key,
          name: input.name,
          projectTypeId: input.projectTypeId,
          config: input.config,
          thumbnailUrl: input.thumbnailUrl,
          isSystem: true,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        })
        .returning({ id: environments.id })

      if (!inserted) throw new Error('failed to create environment')
      const created = await findEnvironmentById(inserted.id)
      if (!created) throw new Error('created environment not found')
      return created
    },

    async updateEnvironment(id, patch) {
      const set: Partial<typeof environments.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.name !== undefined) set.name = patch.name
      if (patch.projectTypeId !== undefined) set.projectTypeId = patch.projectTypeId
      if (patch.config !== undefined) set.config = patch.config
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.isActive !== undefined) set.isActive = patch.isActive
      if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder

      await getDb().update(environments).set(set).where(eq(environments.id, id))
      return findEnvironmentById(id)
    },

    async listProjects({ page, limit, q, status, visibility, projectTypeId, featured }) {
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

      return { items: rows.map(toAdminProjectView), total: totalRows[0]?.value ?? 0 }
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

    async listPublicProjectTypes() {
      const rows = await getDb()
        .select()
        .from(projectTypes)
        .where(eq(projectTypes.isActive, true))
        .orderBy(asc(projectTypes.sortOrder), asc(projectTypes.code))
      return rows.map(toPublicProjectType)
    },

    async listPublicAssets({ projectTypeId, category, q, limit }) {
      const conditions = [eq(assetPresets.isSystem, true), eq(assetPresets.isActive, true)]
      if (projectTypeId) {
        const scope = or(
          isNull(assetPresets.projectTypeId),
          eq(assetPresets.projectTypeId, projectTypeId),
        )
        if (scope) conditions.push(scope)
      }
      if (category) conditions.push(eq(assetPresets.category, category))
      if (q) {
        const pattern = `%${q}%`
        const search = or(ilike(assetPresets.name, pattern), ilike(assetPresets.key, pattern))
        if (search) conditions.push(search)
      }

      const rows = await getDb()
        .select()
        .from(assetPresets)
        .where(and(...conditions))
        .orderBy(asc(assetPresets.sortOrder), asc(assetPresets.name))
        .limit(limit)

      return rows.map(toPublicAsset)
    },

    async listPublicMaterials(projectTypeId) {
      const conditions = [eq(materials.isSystem, true), eq(materials.isActive, true)]
      if (projectTypeId) {
        const scope = or(
          isNull(materials.projectTypeId),
          eq(materials.projectTypeId, projectTypeId),
        )
        if (scope) conditions.push(scope)
      }

      const rows = await getDb()
        .select()
        .from(materials)
        .where(and(...conditions))
        .orderBy(asc(materials.name))

      return rows.map(toPublicMaterial)
    },

    async listPublicEnvironments(projectTypeId) {
      const conditions = [eq(environments.isSystem, true), eq(environments.isActive, true)]
      if (projectTypeId) {
        const scope = or(
          isNull(environments.projectTypeId),
          eq(environments.projectTypeId, projectTypeId),
        )
        if (scope) conditions.push(scope)
      }

      const rows = await getDb()
        .select()
        .from(environments)
        .where(and(...conditions))
        .orderBy(asc(environments.sortOrder), asc(environments.name))

      return rows.map(toPublicEnvironment)
    },

    async findPublicProjectBySlug(slug) {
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
          projectTypeName: projectTypes.name,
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
          name: row.projectTypeName,
          unit: row.unit === 'cm' ? 'cm' : 'm',
          displayUnit: row.displayUnit === 'cm' ? 'cm' : 'm',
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

    async findPublicProjectByShareToken(token) {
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
          projectTypeName: projectTypes.name,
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

      return {
        status: 'ok',
        showcase: {
          id: row.id,
          name: row.name,
          description: row.description,
          slug: row.slug,
          scene: row.scene as Record<string, unknown>,
          thumbnailUrl: row.thumbnailUrl,
          projectType: {
            id: row.projectTypeId,
            code: row.projectTypeCode,
            name: row.projectTypeName,
            unit: row.unit === 'cm' ? 'cm' : 'm',
            displayUnit: row.displayUnit === 'cm' ? 'cm' : 'm',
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
