import type {
  CreateProjectBody,
  ProjectDetail,
  ProjectListQuery,
  ProjectShareView,
  ProjectSummary,
  UpdateProjectBody,
} from '@snap3d/shared'
import { EMPTY_PROJECT_SCENE } from '@snap3d/shared'
import type { Database } from '@snap3d/db'
import { projectShares, projectTypes, projectVersions, projects } from '@snap3d/db'
import { and, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'

import { fillSceneMaterialTextures } from '../lib/scene'

import { randomBytes } from 'node:crypto'

export interface PageResult<T> {
  items: T[]
  total: number
}

export type ProjectPublishResult =
  { ok: true; project: ProjectDetail } | { ok: false; reason: 'not_found' }

export type ProjectShareResult =
  { ok: true; share: ProjectShareView } | { ok: false; reason: 'not_found' | 'quota' }

/** 每个项目最多同时存在的有效分享数（PRD 4.9）。 */
export const MAX_ACTIVE_SHARES = 5

/** M5 项目壳数据访问；所有者隔离在 SQL 条件中完成。 */
export interface ProjectStore {
  listProjects(ownerId: string, params: ProjectListQuery): Promise<PageResult<ProjectSummary>>
  countProjects(ownerId: string): Promise<number>
  findProjectForOwner(id: string, ownerId: string): Promise<ProjectDetail | null>
  createProject(ownerId: string, input: CreateProjectBody): Promise<ProjectDetail>
  updateProject(
    id: string,
    ownerId: string,
    patch: UpdateProjectBody,
  ): Promise<ProjectDetail | null>
  softDeleteProject(id: string, ownerId: string): Promise<boolean>

  publishProject(
    id: string,
    ownerId: string,
    visibility: 'unlisted' | 'public',
  ): Promise<ProjectPublishResult>
  unpublishProject(id: string, ownerId: string): Promise<ProjectDetail | null>
  listShares(id: string, ownerId: string): Promise<ProjectShareView[] | null>
  createShare(id: string, ownerId: string, expiresAt: string | null): Promise<ProjectShareResult>
  revokeShare(id: string, shareId: string, ownerId: string): Promise<boolean>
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
  ownerId: projects.ownerId,
  name: projects.name,
  description: projects.description,
  projectTypeId: projects.projectTypeId,
  projectTypeCode: projectTypes.code,
  projectTypeName: projectTypeNameSql,
  status: projects.status,
  visibility: projects.visibility,
  thumbnailUrl: projects.thumbnailUrl,
  revision: projects.revision,
  schemaVersion: projects.schemaVersion,
  scene: projects.scene,
  lastSavedAt: projects.lastSavedAt,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,
}

type ProjectRow = {
  [Key in keyof typeof projectColumns]: unknown
}

const iso = (value: unknown) =>
  value instanceof Date ? value.toISOString() : value ? String(value) : null

function toSummary(row: ProjectRow): ProjectSummary {
  return {
    id: row.id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    projectTypeId: row.projectTypeId as string,
    projectTypeCode: row.projectTypeCode as string,
    projectTypeName: row.projectTypeName as string,
    status: row.status as ProjectSummary['status'],
    visibility: row.visibility as ProjectSummary['visibility'],
    thumbnailUrl: (row.thumbnailUrl as string | null) ?? null,
    revision: Number(row.revision),
    lastSavedAt: iso(row.lastSavedAt),
    createdAt: (row.createdAt as Date).toISOString(),
    updatedAt: (row.updatedAt as Date).toISOString(),
  }
}

function toDetail(row: ProjectRow): ProjectDetail {
  return {
    ...toSummary(row),
    ownerId: row.ownerId as string,
    schemaVersion: Number(row.schemaVersion),
    scene: (row.scene ?? {}) as Record<string, unknown>,
  }
}

function toShareView(row: typeof projectShares.$inferSelect): ProjectShareView {
  return {
    id: row.id,
    token: row.token,
    mode: 'view',
    url: `/share/${row.token}`,
    expiresAt: iso(row.expiresAt),
    revokedAt: iso(row.revokedAt),
    createdAt: row.createdAt.toISOString(),
  }
}

/** 发布 slug：保留 ASCII 字母数字，其余折叠为连字符；中文名回退为 scene。 */
function slugBase(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)

  return ascii || 'scene'
}

function createShareToken(): string {
  return randomBytes(24).toString('base64url')
}

export function createDrizzleProjectStore(getDb: () => Database): ProjectStore {
  async function findProjectForOwner(id: string, ownerId: string): Promise<ProjectDetail | null> {
    const [row] = await getDb()
      .select(projectColumns)
      .from(projects)
      .innerJoin(projectTypes, eq(projects.projectTypeId, projectTypes.id))
      .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
      .limit(1)

    if (!row) return null
    const base = toDetail(row)
    const scene = await fillSceneMaterialTextures(getDb(), base.scene)
    return { ...base, scene }
  }

  return {
    async listProjects(ownerId, { page, limit, q, projectTypeId, status }) {
      const conditions = [eq(projects.ownerId, ownerId), isNull(projects.deletedAt)]
      if (q) conditions.push(ilike(projects.name, `%${q}%`))
      if (projectTypeId) conditions.push(eq(projects.projectTypeId, projectTypeId))
      if (status !== 'all') conditions.push(eq(projects.status, status))

      const where = and(...conditions)
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select(projectColumns)
          .from(projects)
          .innerJoin(projectTypes, eq(projects.projectTypeId, projectTypes.id))
          .where(where)
          .orderBy(desc(projects.updatedAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(projects)
          .where(where),
      ])

      return { items: rows.map(toSummary), total: totalRows[0]?.value ?? 0 }
    },

    async countProjects(ownerId) {
      const [row] = await getDb()
        .select({ value: sql<number>`count(*)::int` })
        .from(projects)
        .where(and(eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))

      return row?.value ?? 0
    },

    findProjectForOwner,

    async createProject(ownerId, input) {
      const scene = input.scene ?? EMPTY_PROJECT_SCENE

      const [inserted] = await getDb()
        .insert(projects)
        .values({
          ownerId,
          projectTypeId: input.projectTypeId,
          name: input.name,
          description: input.description,
          scene,
          schemaVersion: typeof scene.schemaVersion === 'number' ? scene.schemaVersion : 1,
          revision: 1,
          status: 'draft',
          visibility: 'private',
          lastSavedAt: input.scene ? new Date() : null,
        })
        .returning({ id: projects.id })

      if (!inserted) throw new Error('failed to create project')
      const created = await findProjectForOwner(inserted.id, ownerId)
      if (!created) throw new Error('created project not found')
      return created
    },

    async updateProject(id, ownerId, patch) {
      const set: Partial<typeof projects.$inferInsert> = {
        updatedAt: new Date(),
        revision: sql`${projects.revision} + 1` as unknown as number,
      }
      if (patch.name !== undefined) set.name = patch.name
      if (patch.description !== undefined) set.description = patch.description
      if (patch.scene !== undefined) {
        set.scene = patch.scene
        set.schemaVersion =
          typeof patch.scene.schemaVersion === 'number' ? patch.scene.schemaVersion : 1
        set.lastSavedAt = new Date()
      }

      const updated = await getDb()
        .update(projects)
        .set(set)
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .returning({ id: projects.id })

      if (updated.length === 0) return null
      return findProjectForOwner(id, ownerId)
    },

    async softDeleteProject(id, ownerId) {
      const deleted = await getDb()
        .update(projects)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .returning({ id: projects.id })

      return deleted.length > 0
    },

    async publishProject(id, ownerId, visibility) {
      const existing = await findProjectForOwner(id, ownerId)
      if (!existing) return { ok: false, reason: 'not_found' }

      const db = getDb()
      const [maxRow] = await db
        .select({ value: sql<number>`coalesce(max(${projectVersions.version}), 0)::int` })
        .from(projectVersions)
        .where(eq(projectVersions.projectId, id))

      const nextVersion = (maxRow?.value ?? 0) + 1
      const [snapshot] = await db
        .insert(projectVersions)
        .values({
          projectId: id,
          version: nextVersion,
          scene: existing.scene,
          label: `发布 v${nextVersion}`,
          createdBy: ownerId,
        })
        .returning({ id: projectVersions.id })

      if (!snapshot) throw new Error('failed to create project version')

      let slug = ''
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = `${slugBase(existing.name)}-${randomBytes(3).toString('hex')}`
        const [conflict] = await db
          .select({ id: projects.id })
          .from(projects)
          .where(eq(projects.slug, candidate))
          .limit(1)
        if (!conflict) {
          slug = candidate
          break
        }
      }
      if (!slug) slug = `scene-${randomBytes(6).toString('hex')}`

      const updated = await db
        .update(projects)
        .set({
          status: 'published',
          visibility,
          slug,
          publishedVersionId: snapshot.id,
          publishedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .returning({ id: projects.id })

      if (updated.length === 0) return { ok: false, reason: 'not_found' }

      const project = await findProjectForOwner(id, ownerId)
      if (!project) return { ok: false, reason: 'not_found' }
      return { ok: true, project }
    },

    async unpublishProject(id, ownerId) {
      const updated = await getDb()
        .update(projects)
        .set({
          status: 'archived',
          visibility: 'private',
          slug: null,
          publishedVersionId: null,
          publishedAt: null,
          updatedAt: new Date(),
        })
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .returning({ id: projects.id })

      if (updated.length === 0) return null
      return findProjectForOwner(id, ownerId)
    },

    async listShares(id, ownerId) {
      const db = getDb()
      const [owned] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .limit(1)

      if (!owned) return null

      const rows = await db
        .select()
        .from(projectShares)
        .where(
          and(
            eq(projectShares.projectId, id),
            isNull(projectShares.revokedAt),
            or(isNull(projectShares.expiresAt), sql`${projectShares.expiresAt} > now()`),
          ),
        )
        .orderBy(desc(projectShares.createdAt))

      return rows.map(toShareView)
    },

    async createShare(id, ownerId, expiresAt) {
      const db = getDb()
      const [owned] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .limit(1)

      if (!owned) return { ok: false, reason: 'not_found' }

      const [countRow] = await db
        .select({ value: sql<number>`count(*)::int` })
        .from(projectShares)
        .where(
          and(
            eq(projectShares.projectId, id),
            isNull(projectShares.revokedAt),
            or(isNull(projectShares.expiresAt), sql`${projectShares.expiresAt} > now()`),
          ),
        )

      if ((countRow?.value ?? 0) >= MAX_ACTIVE_SHARES) {
        return { ok: false, reason: 'quota' }
      }

      const [row] = await db
        .insert(projectShares)
        .values({
          projectId: id,
          token: createShareToken(),
          mode: 'view',
          expiresAt: expiresAt ? new Date(expiresAt) : null,
          createdBy: ownerId,
        })
        .returning()

      if (!row) throw new Error('failed to create project share')
      return { ok: true, share: toShareView(row) }
    },

    async revokeShare(id, shareId, ownerId) {
      const db = getDb()
      const [owned] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .limit(1)

      if (!owned) return false

      const updated = await db
        .update(projectShares)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(projectShares.id, shareId),
            eq(projectShares.projectId, id),
            isNull(projectShares.revokedAt),
          ),
        )
        .returning({ id: projectShares.id })

      return updated.length > 0
    },
  }
}
