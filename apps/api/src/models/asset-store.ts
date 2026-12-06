import {
  assetModelManifestSchema,
  type AssetModelListQuery,
  type AssetModelManifest,
  type AssetModelView,
  type ModelManifest,
  type UpdateAssetModelBody,
} from '@snap3d/shared'
import { getDatabase, assetModels, type Database } from '@snap3d/db'
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm'

type AssetModelRow = typeof assetModels.$inferSelect

export interface RecordAssetModelInput {
  key: string
  name: string
  format: ModelManifest['format']
  path: string
  bytes: number
  triangleCount: number
  vertexCount: number
  meshCount: number
  manifest: AssetModelManifest
  license: string | null
  licenseUrl: string | null
  vendor: string | null
  isActive: boolean
  createdBy: string | null
}

/**
 * C1.3：素材模型台账。与项目私有 `project_models` 分开：
 * - 后台按 key 管理、可停用，模型文件在公开模型桶 `models/assets/`；
 * - 公开端按 id 返回 unified ModelManifest，供编辑器/缩略图解析。
 */
export interface AssetModelStore {
  findById(id: string): Promise<AssetModelView | null>
  findByKey(key: string): Promise<AssetModelView | null>
  findManifestById(id: string): Promise<ModelManifest | null>
  list(query: AssetModelListQuery): Promise<{ items: AssetModelView[]; total: number }>
  record(input: RecordAssetModelInput): Promise<AssetModelView>
  update(id: string, patch: UpdateAssetModelBody): Promise<AssetModelView | null>
  /** 失败补偿：草稿创建失败时删除台账行，存储对象由调用方回滚。 */
  remove(id: string): Promise<void>
}

function parseManifest(value: unknown): AssetModelManifest {
  const parsed = assetModelManifestSchema.safeParse(value)
  if (parsed.success) return parsed.data
  return {
    format: 'glb',
    triangleCount: 0,
    vertexCount: 0,
    meshCount: 0,
    nodes: [],
  }
}

function toView(row: AssetModelRow): AssetModelView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    format: row.format as AssetModelView['format'],
    path: row.path,
    bytes: Number(row.bytes),
    triangleCount: row.triangleCount,
    vertexCount: row.vertexCount,
    meshCount: row.meshCount,
    manifest: parseManifest(row.manifest),
    thumbnailUrl: row.thumbnailUrl,
    license: row.license,
    licenseUrl: row.licenseUrl,
    vendor: row.vendor,
    isActive: row.isActive,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toModelManifest(row: AssetModelRow): ModelManifest {
  return {
    id: row.id,
    projectId: null,
    scope: 'asset',
    name: row.name,
    format: row.format as ModelManifest['format'],
    path: row.path,
    bytes: Number(row.bytes),
    triangleCount: row.triangleCount,
    vertexCount: row.vertexCount,
    meshCount: row.meshCount,
    createdAt: row.createdAt.toISOString(),
    manifest: parseManifest(row.manifest),
  }
}

export function createDrizzleAssetModelStore(getDb: () => Database = getDatabase): AssetModelStore {
  async function selectById(id: string): Promise<AssetModelRow | null> {
    const [row] = await getDb().select().from(assetModels).where(eq(assetModels.id, id)).limit(1)
    return row ?? null
  }

  return {
    async findById(id) {
      const row = await selectById(id)
      return row ? toView(row) : null
    },

    async findByKey(key) {
      const [row] = await getDb()
        .select()
        .from(assetModels)
        .where(eq(assetModels.key, key))
        .limit(1)
      return row ? toView(row) : null
    },

    async findManifestById(id) {
      const row = await selectById(id)
      if (!row || !row.isActive) return null
      return toModelManifest(row)
    },

    async list({ page, limit, q, format, status }) {
      const conditions = []
      if (q) {
        const pattern = `%${q}%`
        conditions.push(or(ilike(assetModels.key, pattern), ilike(assetModels.name, pattern)))
      }
      if (format !== 'all') conditions.push(eq(assetModels.format, format))
      if (status === 'active') conditions.push(eq(assetModels.isActive, true))
      if (status === 'inactive') conditions.push(eq(assetModels.isActive, false))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()
      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(assetModels)
          .where(where)
          .orderBy(desc(assetModels.createdAt), asc(assetModels.key))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(assetModels)
          .where(where),
      ])

      return { items: rows.map(toView), total: Number(totalRows[0]?.count ?? 0) }
    },

    async record(input) {
      const [row] = await getDb()
        .insert(assetModels)
        .values({
          key: input.key,
          name: input.name,
          format: input.format,
          path: input.path,
          bytes: input.bytes,
          triangleCount: input.triangleCount,
          vertexCount: input.vertexCount,
          meshCount: input.meshCount,
          manifest: input.manifest,
          license: input.license,
          licenseUrl: input.licenseUrl,
          vendor: input.vendor,
          isActive: input.isActive,
          createdBy: input.createdBy,
        })
        .returning()
      if (!row) throw new Error('failed to record asset model')
      return toView(row)
    },

    async update(id, patch) {
      const set: Partial<typeof assetModels.$inferInsert> = { updatedAt: new Date() }
      if (patch.key !== undefined) set.key = patch.key
      if (patch.name !== undefined) set.name = patch.name
      if (patch.license !== undefined) set.license = patch.license
      if (patch.licenseUrl !== undefined) set.licenseUrl = patch.licenseUrl
      if (patch.vendor !== undefined) set.vendor = patch.vendor
      if (patch.thumbnailUrl !== undefined) set.thumbnailUrl = patch.thumbnailUrl
      if (patch.isActive !== undefined) set.isActive = patch.isActive

      const [row] = await getDb()
        .update(assetModels)
        .set(set)
        .where(eq(assetModels.id, id))
        .returning()
      return row ? toView(row) : null
    },

    async remove(id) {
      await getDb().delete(assetModels).where(eq(assetModels.id, id))
    },
  }
}
