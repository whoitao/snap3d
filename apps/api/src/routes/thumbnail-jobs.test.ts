import type { SessionUser, ThumbnailJobView } from '@snap3d/shared'
import { ADMIN_PERMISSIONS, SUPER_ADMIN_PERMISSIONS } from '@snap3d/shared'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import type { AppEnv } from '../types'
import type { ThumbnailJobStore } from '../thumbnails/store'
import { createThumbnailJobRouter } from './thumbnail-jobs'

const ADMIN_ID = '11111111-1111-4111-8111-111111111111'
const ASSET_A = '22222222-2222-4222-8222-222222222222'
const ASSET_B = '33333333-3333-4333-8333-333333333333'
const JOB_ID = '44444444-4444-4444-8444-444444444444'
const csrfHeaders = { Cookie: 's3d_admin_csrf=token', 'X-CSRF-Token': 'token' }

function makeJob(overrides: Partial<ThumbnailJobView> = {}): ThumbnailJobView {
  return {
    id: JOB_ID,
    entityType: 'asset',
    entityId: ASSET_A,
    status: 'queued',
    attempts: 0,
    lastError: null,
    requestedBy: ADMIN_ID,
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    completedAt: null,
    ...overrides,
  }
}

class MemoryJobStore implements ThumbnailJobStore {
  jobs: ThumbnailJobView[] = []
  enqueued: string[][] = []

  async enqueue(input: { entityType: ThumbnailJobView['entityType']; ids: string[] }) {
    this.enqueued.push(input.ids)
    const pending = new Set(
      this.jobs
        .filter((job) => job.status === 'queued' || job.status === 'running')
        .map((job) => job.entityId),
    )
    const created = input.ids
      .filter((id) => !pending.has(id))
      .map((entityId, index) =>
        makeJob({
          id: `55555555-5555-4555-8555-55555555555${index}`,
          entityType: input.entityType,
          entityId,
        }),
      )
    this.jobs.push(...created)
    return created
  }

  async list({ status }: { status: 'all' | ThumbnailJobView['status'] }) {
    const items = status === 'all' ? this.jobs : this.jobs.filter((job) => job.status === status)
    return { items, total: items.length }
  }

  async update(
    id: string,
    patch: { status: 'running' | 'done' | 'failed'; error?: string | null },
  ) {
    const index = this.jobs.findIndex((job) => job.id === id)
    if (index < 0) return null
    const current = this.jobs[index]!
    const next: ThumbnailJobView = {
      ...current,
      status: patch.status,
      attempts: patch.status === 'running' ? current.attempts + 1 : current.attempts,
      lastError: patch.status === 'failed' ? (patch.error ?? '缩略图生成失败') : null,
      completedAt: patch.status === 'done' ? '2026-12-05T01:00:00.000Z' : current.completedAt,
    }
    this.jobs[index] = next
    return next
  }

  async coverage() {
    return {
      items: [
        {
          entityType: 'asset' as const,
          total: 10,
          withThumb: 7,
          missing: 3,
          queued: 3,
          running: 0,
          failed: 0,
        },
        {
          entityType: 'material' as const,
          total: 19,
          withThumb: 0,
          missing: 19,
          queued: 0,
          running: 0,
          failed: 0,
        },
        {
          entityType: 'environment' as const,
          total: 5,
          withThumb: 0,
          missing: 5,
          queued: 0,
          running: 0,
          failed: 0,
        },
        {
          entityType: 'light' as const,
          total: 5,
          withThumb: 0,
          missing: 5,
          queued: 0,
          running: 0,
          failed: 0,
        },
        {
          entityType: 'template' as const,
          total: 0,
          withThumb: 0,
          missing: 0,
          queued: 0,
          running: 0,
          failed: 0,
        },
        {
          entityType: 'project_type' as const,
          total: 4,
          withThumb: 3,
          missing: 1,
          queued: 0,
          running: 0,
          failed: 0,
        },
      ],
    }
  }
}

function createApp(permissions: string[], store: MemoryJobStore) {
  const user: SessionUser = {
    id: ADMIN_ID,
    email: 'admin@snap3d.local',
    username: 'admin',
    displayName: 'Admin',
    avatarUrl: null,
    roleCode: 'super_admin',
    roleName: 'Super admin',
    permissions,
    maxProjects: 100,
    preferredLocale: 'zh-CN',
    isActive: true,
  }

  const app = new Hono<AppEnv>()
  app.use('*', async (c, next) => {
    c.set('user', user)
    c.set('audience', 'admin')
    await next()
  })
  app.route(
    '/v1/admin',
    createThumbnailJobRouter({
      store,
      requireSession: async (_c, next) => next(),
    }),
  )
  return app
}

describe('C1.6 缩略图任务', () => {
  it('无权限返回 403', async () => {
    const response = await createApp([], new MemoryJobStore()).request('/v1/admin/thumbnail-jobs')
    expect(response.status).toBe(403)
  })

  it('批量入队并自动跳过已有 pending', async () => {
    const store = new MemoryJobStore()
    store.jobs = [makeJob({ entityId: ASSET_A })]
    const app = createApp(SUPER_ADMIN_PERMISSIONS, store)

    const response = await app.request('/v1/admin/thumbnail-jobs', {
      method: 'POST',
      headers: csrfHeaders,
      body: JSON.stringify({ entityType: 'asset', ids: [ASSET_A, ASSET_B] }),
    })
    const body = (await response.json()) as {
      data: { items: ThumbnailJobView[]; skipped: number }
    }

    expect(response.status).toBe(201)
    expect(body.data.items).toHaveLength(1)
    expect(body.data.items[0]?.entityId).toBe(ASSET_B)
    expect(body.data.skipped).toBe(1)
  })

  it('缺少 CSRF 返回 403', async () => {
    const response = await createApp(SUPER_ADMIN_PERMISSIONS, new MemoryJobStore()).request(
      '/v1/admin/thumbnail-jobs',
      {
        method: 'POST',
        body: JSON.stringify({ entityType: 'asset', ids: [ASSET_A] }),
      },
    )
    expect(response.status).toBe(403)
  })

  it('列表按状态过滤并分页', async () => {
    const store = new MemoryJobStore()
    store.jobs = [
      makeJob({ entityId: ASSET_A }),
      makeJob({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', entityId: ASSET_B, status: 'done' }),
    ]
    const response = await createApp([ADMIN_PERMISSIONS.LIBRARY_READ], store).request(
      '/v1/admin/thumbnail-jobs?status=failed',
    )
    const body = (await response.json()) as {
      data: { items: ThumbnailJobView[]; pagination: { total: number } }
    }

    expect(response.status).toBe(200)
    expect(body.data.items).toHaveLength(0)
    expect(body.data.pagination.total).toBe(0)
  })

  it('PATCH 更新状态；非法 UUID 返回 400，缺失任务返回 404', async () => {
    const store = new MemoryJobStore()
    store.jobs = [makeJob()]
    const app = createApp([ADMIN_PERMISSIONS.LIBRARY_WRITE], store)

    const badId = await app.request('/v1/admin/thumbnail-jobs/abc', {
      method: 'PATCH',
      headers: csrfHeaders,
      body: JSON.stringify({ status: 'running' }),
    })
    expect(badId.status).toBe(400)

    const missing = await app.request(
      '/v1/admin/thumbnail-jobs/99999999-9999-4999-8999-999999999999',
      {
        method: 'PATCH',
        headers: csrfHeaders,
        body: JSON.stringify({ status: 'running' }),
      },
    )
    expect(missing.status).toBe(404)

    const running = await app.request(`/v1/admin/thumbnail-jobs/${JOB_ID}`, {
      method: 'PATCH',
      headers: csrfHeaders,
      body: JSON.stringify({ status: 'running' }),
    })
    const runningBody = (await running.json()) as { data: ThumbnailJobView }
    expect(running.status).toBe(200)
    expect(runningBody.data.status).toBe('running')
    expect(runningBody.data.attempts).toBe(1)

    const done = await app.request(`/v1/admin/thumbnail-jobs/${JOB_ID}`, {
      method: 'PATCH',
      headers: csrfHeaders,
      body: JSON.stringify({ status: 'done' }),
    })
    const doneBody = (await done.json()) as { data: ThumbnailJobView }
    expect(doneBody.data.completedAt).not.toBeNull()
  })

  it('覆盖率按实体类型返回 total/withThumb/missing', async () => {
    const response = await createApp(
      [ADMIN_PERMISSIONS.LIBRARY_READ],
      new MemoryJobStore(),
    ).request('/v1/admin/library/coverage')
    const body = (await response.json()) as {
      data: { items: Array<{ entityType: string; missing: number }> }
    }

    expect(response.status).toBe(200)
    expect(body.data.items).toHaveLength(6)
    const asset = body.data.items.find((item) => item.entityType === 'asset')
    expect(asset).toMatchObject({ missing: 3 })
  })
})
