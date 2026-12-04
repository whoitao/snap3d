import { getDatabase, projectTextures, type Database } from '@snap3d/db'
import { TEXTURE_QUOTA_MAX_BYTES, TEXTURE_QUOTA_MAX_FILES, type TextureUsage } from '@snap3d/shared'
import { eq, sql } from 'drizzle-orm'

export interface TextureUsageCounter {
  usage(projectId: string): Promise<TextureUsage>
  record(input: {
    projectId: string
    ownerId: string
    url: string
    bytes: number
    mimeType: string
  }): Promise<void>
}

/**
 * B5：按项目统计贴图文件数与总字节。
 * 配额只在“上传前”检查；删除材质不会级联删除贴图（v2.1 再做 GC），
 * 因此台账可能包含已不再被场景引用的文件，这是方案里明确的取舍。
 */
export function createDrizzleTextureQuota(
  getDb: () => Database = getDatabase,
): TextureUsageCounter {
  return {
    async usage(projectId) {
      const [row] = await getDb()
        .select({
          count: sql<number>`count(*)::int`,
          bytes: sql<number>`coalesce(sum(${projectTextures.bytes}), 0)::bigint`,
        })
        .from(projectTextures)
        .where(eq(projectTextures.projectId, projectId))

      return {
        count: Number(row?.count ?? 0),
        bytes: Number(row?.bytes ?? 0),
        maxFiles: TEXTURE_QUOTA_MAX_FILES,
        maxBytes: TEXTURE_QUOTA_MAX_BYTES,
      }
    },

    async record(input) {
      await getDb().insert(projectTextures).values({
        projectId: input.projectId,
        ownerId: input.ownerId,
        url: input.url,
        bytes: input.bytes,
        mimeType: input.mimeType,
      })
    },
  }
}
