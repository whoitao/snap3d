import { MODEL_QUOTA_MAX_BYTES, MODEL_QUOTA_MAX_FILES } from '@snap3d/shared'
import type {
  AdminModelListQuery,
  AdminModelView,
  ModelFormat,
  ModelManifest,
  ModelUsage,
} from '@snap3d/shared'
import type { SceneBudgetModelCatalog, SceneBudgetModelInfo } from '@snap3d/scene'
import { getDatabase, projectModels, projects, users, type Database } from '@snap3d/db'
import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm'

export interface RecordModelInput {
  projectId: string
  ownerId: string
  name: string
  format: ModelFormat
  path: string
  bytes: number
  triangleCount: number
  vertexCount: number
  meshCount: number
}

/**
 * D12 模型台账：上传校验、配额统计与公开 manifest 共用一份数据访问。
 * 模型文件不可变，因此没有更新接口；重新导入一定生成新 id。
 */
export interface ModelStore {
  findById(id: string): Promise<ModelManifest | null>
  usage(projectId: string): Promise<ModelUsage>
  record(input: RecordModelInput): Promise<ModelManifest>
  /** D13.7：发布预算用，返回项目内全部模型文件统计与 modelId 索引。 */
  projectModelCatalog?(projectId: string): Promise<SceneBudgetModelCatalog>
  /** 后台台账：跨项目分页查询，按创建时间倒序。 */
  listAdminModels(query: AdminModelListQuery): Promise<{ items: AdminModelView[]; total: number }>
}

type ModelRow = {
  id: string
  projectId: string
  name: string
  format: string
  path: string
  bytes: number
  triangleCount: number
  vertexCount: number
  meshCount: number
  createdAt: Date | string | null
}

function toManifest(row: ModelRow): ModelManifest {
  return {
    id: row.id,
    projectId: row.projectId,
    scope: 'project',
    name: row.name,
    format: row.format as ModelManifest['format'],
    path: row.path,
    bytes: Number(row.bytes),
    triangleCount: Number(row.triangleCount),
    vertexCount: Number(row.vertexCount),
    meshCount: Number(row.meshCount),
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : row.createdAt
          ? String(row.createdAt)
          : null,
  }
}

export function createDrizzleModelStore(getDb: () => Database = getDatabase): ModelStore {
  return {
    async findById(id) {
      const [row] = await getDb()
        .select({
          id: projectModels.id,
          projectId: projectModels.projectId,
          name: projectModels.name,
          format: projectModels.format,
          path: projectModels.path,
          bytes: projectModels.bytes,
          triangleCount: projectModels.triangleCount,
          vertexCount: projectModels.vertexCount,
          meshCount: projectModels.meshCount,
          createdAt: projectModels.createdAt,
        })
        .from(projectModels)
        .where(eq(projectModels.id, id))
        .limit(1)
      return row ? toManifest(row as ModelRow) : null
    },

    async usage(projectId) {
      const [row] = await getDb()
        .select({
          count: sql<number>`count(*)::int`,
          bytes: sql<number>`coalesce(sum(${projectModels.bytes}), 0)::bigint`,
        })
        .from(projectModels)
        .where(eq(projectModels.projectId, projectId))

      return {
        count: Number(row?.count ?? 0),
        bytes: Number(row?.bytes ?? 0),
        maxFiles: MODEL_QUOTA_MAX_FILES,
        maxBytes: MODEL_QUOTA_MAX_BYTES,
      }
    },

    async projectModelCatalog(projectId) {
      const rows = await getDb()
        .select({
          id: projectModels.id,
          bytes: projectModels.bytes,
          triangleCount: projectModels.triangleCount,
          meshCount: projectModels.meshCount,
        })
        .from(projectModels)
        .where(eq(projectModels.projectId, projectId))

      const models: Record<string, SceneBudgetModelInfo> = {}
      let bytes = 0
      for (const row of rows) {
        const rowBytes = Number(row.bytes ?? 0)
        bytes += rowBytes
        models[row.id] = {
          triangleCount: Number(row.triangleCount ?? 0),
          bytes: rowBytes,
          meshCount: Number(row.meshCount ?? 0),
        }
      }

      return { models, files: rows.length, bytes }
    },

    async record(input) {
      const [row] = await getDb()
        .insert(projectModels)
        .values({
          projectId: input.projectId,
          ownerId: input.ownerId,
          name: input.name,
          format: input.format,
          path: input.path,
          bytes: input.bytes,
          triangleCount: input.triangleCount,
          vertexCount: input.vertexCount,
          meshCount: input.meshCount,
        })
        .returning({
          id: projectModels.id,
          projectId: projectModels.projectId,
          name: projectModels.name,
          format: projectModels.format,
          path: projectModels.path,
          bytes: projectModels.bytes,
          triangleCount: projectModels.triangleCount,
          vertexCount: projectModels.vertexCount,
          meshCount: projectModels.meshCount,
          createdAt: projectModels.createdAt,
        })
      return toManifest(row as ModelRow)
    },

    async listAdminModels({ page, limit, q, projectId, format, status }) {
      const db = getDb()
      const conditions: SQL[] = []
      if (q) {
        const pattern = `%${q}%`
        const condition = or(
          ilike(projects.name, pattern),
          ilike(sql`${projects.id}::text`, pattern),
          ilike(users.email, pattern),
          ilike(projectModels.name, pattern),
        )
        if (condition) conditions.push(condition)
      }
      if (projectId) conditions.push(eq(projectModels.projectId, projectId))
      if (format !== 'all') conditions.push(eq(projectModels.format, format))
      if (status !== 'all') conditions.push(eq(projectModels.status, status))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: projectModels.id,
            projectId: projectModels.projectId,
            projectName: projects.name,
            projectLocatable: sql<boolean>`${projects.deletedAt} is null`,
            ownerId: projectModels.ownerId,
            ownerEmail: users.email,
            name: projectModels.name,
            format: projectModels.format,
            status: projectModels.status,
            bytes: projectModels.bytes,
            triangleCount: projectModels.triangleCount,
            vertexCount: projectModels.vertexCount,
            meshCount: projectModels.meshCount,
            storagePath: projectModels.path,
            createdAt: projectModels.createdAt,
          })
          .from(projectModels)
          .innerJoin(projects, eq(projectModels.projectId, projects.id))
          .innerJoin(users, eq(projectModels.ownerId, users.id))
          .where(where)
          .orderBy(desc(projectModels.createdAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(projectModels)
          .innerJoin(projects, eq(projectModels.projectId, projects.id))
          .innerJoin(users, eq(projectModels.ownerId, users.id))
          .where(where),
      ])

      return {
        items: rows.map((row) => ({
          ...row,
          projectLocatable: row.projectLocatable !== false,
          format: row.format as AdminModelView['format'],
          status: row.status as AdminModelView['status'],
          createdAt:
            row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
        })),
        total: totalRows[0]?.value ?? 0,
      }
    },
  }
}
