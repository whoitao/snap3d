import type {
  CreateProjectBody,
  ProjectDetail,
  ProjectListQuery,
  ProjectShareView,
  ProjectSummary,
  ProjectVersionDetail,
  ProjectVersionSummary,
  UpdateProjectBody,
} from '@snap3d/shared'
import { EMPTY_PROJECT_SCENE } from '@snap3d/shared'
import type { Database } from '@snap3d/db'
import { projectShares, projectTypes, projectVersions, projects, users } from '@snap3d/db'
import { computeSceneBudget, type SceneBudgetScene } from '@snap3d/scene'
import { and, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm'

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

export type RestoreVersionResult =
  | { ok: true; project: ProjectDetail; version: ProjectVersionSummary }
  | {
      ok: false
      reason: 'not_found' | 'version_not_found' | 'revision_mismatch'
    }

export interface RestoreVersionInput {
  expectedRevision: number
  /** 已按目标写入版本校验 / 迁移、可直接落库的场景（v2 或 v3）。 */
  scene: Record<string, unknown>
  schemaVersion: number
  authorName: string | null
}

/** 保存场景时的并发与缩小保护参数。 */
export interface SaveProjectSceneOptions {
  expectedRevision: number
  /** 用户已确认大幅删除；自动保存不得传 true。 */
  allowSceneShrink?: boolean
}

export type SaveProjectSceneResult =
  | { ok: true; project: ProjectDetail; backupVersion: number | null }
  | { ok: false; reason: 'not_found' | 'revision_mismatch' }
  | { ok: false; reason: 'scene_shrink'; existingNodes: number; incomingNodes: number }

/** 旧场景达到该节点数才启用缩小保护，避免小场景频繁误伤。 */
const SCENE_SHRINK_MIN_EXISTING_NODES = 50
/** 新场景低于旧场景的该比例时视为灾难性缩小。 */
const SCENE_SHRINK_MIN_RATIO = 0.1
/** 新场景节点数下限；低于它且旧场景够大就必须确认。 */
const SCENE_SHRINK_FLOOR_NODES = 20

export function sceneNodeCount(scene: unknown): number {
  if (!scene || typeof scene !== 'object') return 0
  const nodes = (scene as { nodes?: unknown }).nodes
  return Array.isArray(nodes) ? nodes.length : 0
}

function isCatastrophicSceneShrink(existingNodes: number, incomingNodes: number): boolean {
  if (existingNodes < SCENE_SHRINK_MIN_EXISTING_NODES) return false
  return (
    incomingNodes <
    Math.max(SCENE_SHRINK_FLOOR_NODES, Math.floor(existingNodes * SCENE_SHRINK_MIN_RATIO))
  )
}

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
  /**
   * 场景保存：revision 校验、灾难性缩小拦截、覆盖前快照与落库在同一事务内完成。
   * 只有 name/description 的 PATCH 仍走 updateProject。
   */
  saveProjectScene(
    id: string,
    ownerId: string,
    patch: UpdateProjectBody & { scene: Record<string, unknown> },
    options: SaveProjectSceneOptions,
  ): Promise<SaveProjectSceneResult>
  softDeleteProject(id: string, ownerId: string): Promise<boolean>

  publishProject(
    id: string,
    ownerId: string,
    visibility: 'unlisted' | 'public',
    thumbnailUrl?: string | null,
  ): Promise<ProjectPublishResult>
  unpublishProject(id: string, ownerId: string): Promise<ProjectDetail | null>
  listShares(id: string, ownerId: string): Promise<ProjectShareView[] | null>
  createShare(id: string, ownerId: string, expiresAt: string | null): Promise<ProjectShareResult>
  revokeShare(id: string, shareId: string, ownerId: string): Promise<boolean>

  /** 仅判断项目是否存在（不看归属），用于把他人项目区分为 403。 */
  projectExists(id: string): Promise<boolean>
  listVersions(
    id: string,
    params: { page: number; limit: number },
  ): Promise<PageResult<ProjectVersionSummary>>
  findVersion(id: string, versionId: string): Promise<ProjectVersionDetail | null>
  /** 判断封面路径是否仍被任一项目或版本引用；发布失败补偿前必须确认。 */
  isThumbnailReferenced(path: string): Promise<boolean>
  /** 删除指定历史版本快照；仅项目所有者可删，返回是否命中了该版本。 */
  deleteVersion(id: string, ownerId: string, versionId: string): Promise<boolean>
  restoreVersion(
    id: string,
    ownerId: string,
    versionId: string,
    input: RestoreVersionInput,
  ): Promise<RestoreVersionResult>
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

/**
 * 存储路径上追加版本/修订号，避免 CDN 或浏览器缓存把旧封面串到新版本；
 * 绝对地址与已有 query 的路径也能安全处理。
 */
function withCacheBust(path: string | null, version: number): string | null {
  if (!path) return null
  return `${path}${path.includes('?') ? '&' : '?'}v=${version}`
}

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
    thumbnailUrl: withCacheBust((row.thumbnailUrl as string | null) ?? null, Number(row.revision)),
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

const versionColumns = {
  id: projectVersions.id,
  version: projectVersions.version,
  label: projectVersions.label,
  thumbnailUrl: projectVersions.thumbnailUrl,
  createdBy: projectVersions.createdBy,
  createdAt: projectVersions.createdAt,
  scene: projectVersions.scene,
  authorName: users.displayName,
}

type VersionRow = {
  id: string
  version: number
  label: string | null
  thumbnailUrl: string | null
  createdBy: string | null
  createdAt: Date
  scene: unknown
  authorName: string | null
}

/** 版本摘要指标按快照现算，避免给历史行补冗余字段。 */
function versionMetrics(scene: Record<string, unknown>) {
  const budget = computeSceneBudget(
    {
      ...scene,
      nodes: Array.isArray(scene.nodes) ? scene.nodes : [],
    } as unknown as SceneBudgetScene,
    { collectBreakdown: false },
  )
  return {
    nodeCount: budget.totals.nodes,
    triangleCount: budget.totals.triangles,
    byteSize: budget.totals.bytes ?? 0,
  }
}

function toVersionSummary(row: VersionRow & { authorName: string | null }): ProjectVersionSummary {
  const scene = (row.scene ?? {}) as Record<string, unknown>
  return {
    id: row.id,
    version: Number(row.version),
    label: row.label ?? null,
    createdBy: row.createdBy ?? null,
    authorName: row.authorName ?? null,
    createdAt: row.createdAt.toISOString(),
    ...versionMetrics(scene),
    thumbnailUrl: withCacheBust(row.thumbnailUrl ?? null, Number(row.version)),
  }
}

function toVersionDetail(row: VersionRow & { authorName: string | null }): ProjectVersionDetail {
  const scene = (row.scene ?? {}) as Record<string, unknown>
  return {
    ...toVersionSummary(row),
    schemaVersion: typeof scene.schemaVersion === 'number' ? scene.schemaVersion : 1,
    scene,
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

      const items = rows.map(toSummary)
      const publishedIds = items
        .filter((item) => item.status === 'published')
        .map((item) => item.id)

      if (publishedIds.length > 0) {
        const shareRows = await db
          .select({ projectId: projectShares.projectId, token: projectShares.token })
          .from(projectShares)
          .where(
            and(
              inArray(projectShares.projectId, publishedIds),
              isNull(projectShares.revokedAt),
              or(isNull(projectShares.expiresAt), sql`${projectShares.expiresAt} > now()`),
            ),
          )
          .orderBy(desc(projectShares.createdAt))

        const shareUrlByProject = new Map<string, string>()
        for (const share of shareRows) {
          if (!shareUrlByProject.has(share.projectId)) {
            shareUrlByProject.set(share.projectId, `/share/${share.token}`)
          }
        }
        for (const item of items) {
          item.shareUrl = shareUrlByProject.get(item.id) ?? null
        }
      }

      return { items, total: totalRows[0]?.value ?? 0 }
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

    async saveProjectScene(id, ownerId, patch, options) {
      const db = getDb()

      const saved = await db.transaction(async (tx) => {
        // 行锁 + 显式 revision 条件：并发保存只有一个能成功，另一个拿到 409。
        const [row] = await tx
          .select({
            ownerId: projects.ownerId,
            revision: projects.revision,
            scene: projects.scene,
            thumbnailUrl: projects.thumbnailUrl,
            deletedAt: projects.deletedAt,
          })
          .from(projects)
          .where(eq(projects.id, id))
          .for('update')

        if (!row || row.ownerId !== ownerId || row.deletedAt !== null) {
          return { ok: false as const, reason: 'not_found' as const }
        }
        if (row.revision !== options.expectedRevision) {
          return { ok: false as const, reason: 'revision_mismatch' as const }
        }

        const existingNodes = sceneNodeCount(row.scene)
        const incomingNodes = sceneNodeCount(patch.scene)
        const shrink = isCatastrophicSceneShrink(existingNodes, incomingNodes)

        if (shrink && options.allowSceneShrink !== true) {
          return {
            ok: false as const,
            reason: 'scene_shrink' as const,
            existingNodes,
            incomingNodes,
          }
        }

        const set: Partial<typeof projects.$inferInsert> = {
          scene: patch.scene,
          schemaVersion:
            typeof patch.scene.schemaVersion === 'number' ? patch.scene.schemaVersion : 1,
          lastSavedAt: new Date(),
          updatedAt: new Date(),
          revision: sql`${projects.revision} + 1` as unknown as number,
        }
        if (patch.name !== undefined) set.name = patch.name
        if (patch.description !== undefined) set.description = patch.description

        const updated = await tx
          .update(projects)
          .set(set)
          .where(
            and(
              eq(projects.id, id),
              eq(projects.ownerId, ownerId),
              eq(projects.revision, options.expectedRevision),
              isNull(projects.deletedAt),
            ),
          )
          .returning({ id: projects.id })

        if (updated.length === 0) {
          return { ok: false as const, reason: 'revision_mismatch' as const }
        }

        // 只有用户显式允许的灾难性缩小才留“覆盖前备份”，避免每次保存都涨版本。
        let backupVersion: number | null = null
        if (shrink) {
          const [maxRow] = await tx
            .select({ value: sql<number>`coalesce(max(${projectVersions.version}), 0)::int` })
            .from(projectVersions)
            .where(eq(projectVersions.projectId, id))

          backupVersion = (maxRow?.value ?? 0) + 1
          await tx.insert(projectVersions).values({
            projectId: id,
            version: backupVersion,
            scene: row.scene,
            label: `覆盖前备份 rev ${row.revision}`,
            thumbnailUrl: row.thumbnailUrl,
            createdBy: ownerId,
          })
        }

        return { ok: true as const, backupVersion }
      })

      if (saved.ok === false) return saved

      const project = await findProjectForOwner(id, ownerId)
      if (!project) return { ok: false, reason: 'not_found' }

      return { ok: true, project, backupVersion: saved.backupVersion }
    },

    async softDeleteProject(id, ownerId) {
      const deleted = await getDb()
        .update(projects)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .returning({ id: projects.id })

      return deleted.length > 0
    },

    async publishProject(id, ownerId, visibility, thumbnailUrl) {
      const existing = await findProjectForOwner(id, ownerId)
      if (!existing) return { ok: false, reason: 'not_found' }

      // 快照只记录本次截图；客户端截图失败时留空，绝不复用旧封面冒充新版本。
      const versionThumbnail = thumbnailUrl ?? null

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
          thumbnailUrl: versionThumbnail,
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
          // undefined = 截图失败且未显式清空：保留已有封面，只更新快照。
          ...(thumbnailUrl !== undefined ? { thumbnailUrl } : {}),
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

    async projectExists(id) {
      const [row] = await getDb()
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
        .limit(1)

      return Boolean(row)
    },

    async listVersions(id, { page, limit }) {
      const db = getDb()
      const where = eq(projectVersions.projectId, id)
      const [rows, totalRows] = await Promise.all([
        db
          .select(versionColumns)
          .from(projectVersions)
          .leftJoin(users, eq(projectVersions.createdBy, users.id))
          .where(where)
          .orderBy(desc(projectVersions.version))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(projectVersions)
          .where(where),
      ])

      return {
        items: rows.map((row) => toVersionSummary(row as VersionRow)),
        total: totalRows[0]?.value ?? 0,
      }
    },

    async findVersion(id, versionId) {
      const [row] = await getDb()
        .select(versionColumns)
        .from(projectVersions)
        .leftJoin(users, eq(projectVersions.createdBy, users.id))
        .where(and(eq(projectVersions.id, versionId), eq(projectVersions.projectId, id)))
        .limit(1)

      return row ? toVersionDetail(row as VersionRow) : null
    },

    async isThumbnailReferenced(path) {
      const normalized = path.trim()
      if (!normalized) return false

      const db = getDb()
      const [version, project] = await Promise.all([
        db
          .select({ id: projectVersions.id })
          .from(projectVersions)
          .where(eq(projectVersions.thumbnailUrl, normalized))
          .limit(1),
        db
          .select({ id: projects.id })
          .from(projects)
          .where(eq(projects.thumbnailUrl, normalized))
          .limit(1),
      ])

      return version.length > 0 || project.length > 0
    },

    async deleteVersion(id, ownerId, versionId) {
      const db = getDb()
      const [owned] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .limit(1)

      if (!owned) return false

      const removed = await db
        .delete(projectVersions)
        .where(and(eq(projectVersions.id, versionId), eq(projectVersions.projectId, id)))
        .returning({ id: projectVersions.id })

      return removed.length > 0
    },

    async restoreVersion(id, ownerId, versionId, input) {
      const db = getDb()
      const [owned] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId), isNull(projects.deletedAt)))
        .limit(1)

      if (!owned) return { ok: false, reason: 'not_found' }

      const restored = await db.transaction(async (tx) => {
        const [source] = await tx
          .select({ version: projectVersions.version, thumbnailUrl: projectVersions.thumbnailUrl })
          .from(projectVersions)
          .where(and(eq(projectVersions.id, versionId), eq(projectVersions.projectId, id)))
          .limit(1)

        if (!source) return { ok: false as const, reason: 'version_not_found' as const }

        // 先按 revision 条件更新拿到行锁：并发恢复后到者在此失败 → 409。
        // 封面跟随被恢复的历史版本（可能为空），不能用恢复前的当前封面冒充。
        const updated = await tx
          .update(projects)
          .set({
            scene: input.scene,
            schemaVersion: input.schemaVersion,
            thumbnailUrl: source.thumbnailUrl,
            lastSavedAt: new Date(),
            updatedAt: new Date(),
            revision: sql`${projects.revision} + 1` as unknown as number,
          })
          .where(
            and(
              eq(projects.id, id),
              eq(projects.ownerId, ownerId),
              eq(projects.revision, input.expectedRevision),
              isNull(projects.deletedAt),
            ),
          )
          .returning({ id: projects.id })

        if (updated.length === 0)
          return { ok: false as const, reason: 'revision_mismatch' as const }

        const [maxRow] = await tx
          .select({ value: sql<number>`coalesce(max(${projectVersions.version}), 0)::int` })
          .from(projectVersions)
          .where(eq(projectVersions.projectId, id))

        const nextVersion = (maxRow?.value ?? 0) + 1
        const [snapshot] = await tx
          .insert(projectVersions)
          .values({
            projectId: id,
            version: nextVersion,
            scene: input.scene,
            label: `恢复自 v${source.version}`,
            thumbnailUrl: source.thumbnailUrl,
            createdBy: ownerId,
          })
          .returning()

        if (!snapshot) throw new Error('failed to create restored project version')

        return {
          ok: true as const,
          version: toVersionSummary({
            ...snapshot,
            authorName: input.authorName,
          } as VersionRow),
        }
      })

      if (restored.ok === false) return restored

      const project = await findProjectForOwner(id, ownerId)
      if (!project) return { ok: false, reason: 'not_found' }
      return { ok: true, project, version: restored.version }
    },
  }
}
