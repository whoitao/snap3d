import type {
  CreateThumbnailJobsBody,
  ThumbnailCoverage,
  ThumbnailCoverageItem,
  ThumbnailEntityType,
  ThumbnailJobListQuery,
  ThumbnailJobView,
  UpdateThumbnailJobBody,
} from '@snap3d/shared'
import type { Database } from '@snap3d/db'
import {
  assetPresets,
  environments,
  getDatabase,
  lights,
  materials,
  projectTypes,
  sceneTemplates,
  thumbnailJobs,
} from '@snap3d/db'
import { and, count, desc, eq, inArray, sql, type AnyColumn } from 'drizzle-orm'

export interface ThumbnailJobStore {
  enqueue(input: CreateThumbnailJobsBody, requestedBy: string | null): Promise<ThumbnailJobView[]>
  list(query: ThumbnailJobListQuery): Promise<{ items: ThumbnailJobView[]; total: number }>
  update(id: string, patch: UpdateThumbnailJobBody): Promise<ThumbnailJobView | null>
  coverage(): Promise<ThumbnailCoverage>
}

type JobRow = typeof thumbnailJobs.$inferSelect

function toJobView(row: JobRow): ThumbnailJobView {
  return {
    id: row.id,
    entityType: row.entityType as ThumbnailEntityType,
    entityId: row.entityId,
    status: row.status as ThumbnailJobView['status'],
    attempts: row.attempts,
    lastError: row.lastError,
    requestedBy: row.requestedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  }
}

const THUMBNAIL_ENTITY_TYPES: ThumbnailEntityType[] = [
  'asset',
  'material',
  'environment',
  'light',
  'template',
  'project_type',
]

export function createDrizzleThumbnailJobStore(
  getDb: () => Database = getDatabase,
): ThumbnailJobStore {
  return {
    async enqueue({ entityType, ids }, requestedBy) {
      if (ids.length === 0) return []
      const db = getDb()

      // 部分唯一索引让同实体只保留一个 queued/running；已存在的直接跳过。
      const rows = await db
        .insert(thumbnailJobs)
        .values(ids.map((entityId) => ({ entityType, entityId, requestedBy })))
        .onConflictDoNothing()
        .returning()

      return rows.map(toJobView)
    },

    async list({ status, entityType, page, limit }) {
      const conditions = []
      if (status !== 'all') conditions.push(eq(thumbnailJobs.status, status))
      if (entityType !== 'all') conditions.push(eq(thumbnailJobs.entityType, entityType))
      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totals] = await Promise.all([
        db
          .select()
          .from(thumbnailJobs)
          .where(where)
          .orderBy(desc(thumbnailJobs.createdAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db.select({ value: count() }).from(thumbnailJobs).where(where),
      ])

      return { items: rows.map(toJobView), total: Number(totals[0]?.value ?? 0) }
    },

    async update(id, patch) {
      const db = getDb()
      const set: Partial<typeof thumbnailJobs.$inferInsert> = { updatedAt: new Date() }
      if (patch.status === 'running') {
        set.status = 'running'
        set.lastError = null
        set.attempts = sql`${thumbnailJobs.attempts} + 1` as unknown as number
      }
      if (patch.status === 'done') {
        set.status = 'done'
        set.lastError = null
        set.completedAt = new Date()
      }
      if (patch.status === 'failed') {
        set.status = 'failed'
        set.lastError = patch.error ?? '缩略图生成失败'
      }

      const [row] = await db
        .update(thumbnailJobs)
        .set(set)
        .where(eq(thumbnailJobs.id, id))
        .returning()
      return row ? toJobView(row) : null
    },

    async coverage() {
      const db = getDb()

      const covered = (column: AnyColumn) =>
        sql<number>`count(*) filter (where ${column} is not null and btrim(${column}) <> '')::int`

      const [assetRows, materialRows, environmentRows, lightRows, templateRows, typeRows] =
        await Promise.all([
          db
            .select({ total: count(), withThumb: covered(assetPresets.thumbnailUrl) })
            .from(assetPresets)
            .where(and(eq(assetPresets.isActive, true), eq(assetPresets.reviewStatus, 'approved'))),
          db
            .select({ total: count(), withThumb: covered(materials.thumbnailUrl) })
            .from(materials)
            .where(eq(materials.isActive, true)),
          db
            .select({ total: count(), withThumb: covered(environments.thumbnailUrl) })
            .from(environments)
            .where(eq(environments.isActive, true)),
          db
            .select({ total: count(), withThumb: covered(lights.thumbnailUrl) })
            .from(lights)
            .where(eq(lights.isActive, true)),
          db
            .select({ total: count(), withThumb: covered(sceneTemplates.thumbnailUrl) })
            .from(sceneTemplates)
            .where(eq(sceneTemplates.isActive, true)),
          db
            .select({ total: count(), withThumb: covered(projectTypes.coverUrl) })
            .from(projectTypes)
            .where(eq(projectTypes.isActive, true)),
        ])

      const jobRows = await db
        .select({
          entityType: thumbnailJobs.entityType,
          status: thumbnailJobs.status,
          value: count(),
        })
        .from(thumbnailJobs)
        .where(inArray(thumbnailJobs.status, ['queued', 'running', 'failed']))
        .groupBy(thumbnailJobs.entityType, thumbnailJobs.status)

      const jobCounts = new Map<string, Record<'queued' | 'running' | 'failed', number>>()
      for (const row of jobRows) {
        const entry = jobCounts.get(row.entityType) ?? { queued: 0, running: 0, failed: 0 }
        entry[row.status as 'queued' | 'running' | 'failed'] = Number(row.value)
        jobCounts.set(row.entityType, entry)
      }

      const totals: Record<ThumbnailEntityType, { total: number; withThumb: number }> = {
        asset: {
          total: Number(assetRows[0]?.total ?? 0),
          withThumb: Number(assetRows[0]?.withThumb ?? 0),
        },
        material: {
          total: Number(materialRows[0]?.total ?? 0),
          withThumb: Number(materialRows[0]?.withThumb ?? 0),
        },
        environment: {
          total: Number(environmentRows[0]?.total ?? 0),
          withThumb: Number(environmentRows[0]?.withThumb ?? 0),
        },
        light: {
          total: Number(lightRows[0]?.total ?? 0),
          withThumb: Number(lightRows[0]?.withThumb ?? 0),
        },
        template: {
          total: Number(templateRows[0]?.total ?? 0),
          withThumb: Number(templateRows[0]?.withThumb ?? 0),
        },
        project_type: {
          total: Number(typeRows[0]?.total ?? 0),
          withThumb: Number(typeRows[0]?.withThumb ?? 0),
        },
      }

      const items: ThumbnailCoverageItem[] = THUMBNAIL_ENTITY_TYPES.map((entityType) => {
        const { total, withThumb } = totals[entityType]
        const jobs = jobCounts.get(entityType) ?? { queued: 0, running: 0, failed: 0 }
        return {
          entityType,
          total,
          withThumb,
          missing: Math.max(total - withThumb, 0),
          queued: jobs.queued,
          running: jobs.running,
          failed: jobs.failed,
        }
      })

      return { items }
    },
  }
}
