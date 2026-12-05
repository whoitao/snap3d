import { MODEL_QUOTA_MAX_BYTES, MODEL_QUOTA_MAX_FILES } from '@snap3d/shared'
import type { ModelFormat, ModelManifest, ModelUsage } from '@snap3d/shared'
import { getDatabase, projectModels, type Database } from '@snap3d/db'
import { eq, sql } from 'drizzle-orm'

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
  }
}
