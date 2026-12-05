import type {
  AdminModelListQuery,
  AdminModelView,
  ModelManifest,
  SessionUser,
} from '@snap3d/shared'
import { ADMIN_PERMISSIONS, SUPER_ADMIN_PERMISSIONS } from '@snap3d/shared'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import type { AuthStore } from '../auth/store'
import type { ContentStore } from '../content/store'
import type { ModelStore } from '../models/store'
import type { AppEnv } from '../types'
import { createAdminRouter } from './admin'

const ADMIN_ID = '11111111-1111-4111-8111-111111111111'
const PROJECT_A = '22222222-2222-4222-8222-222222222222'
const PROJECT_B = '33333333-3333-4333-8333-333333333333'

const MODEL_A: AdminModelView = {
  id: '44444444-4444-4444-8444-444444444444',
  projectId: PROJECT_A,
  projectName: '电视',
  projectLocatable: true,
  ownerId: ADMIN_ID,
  ownerEmail: 'whoitao@example.com',
  name: 'washer.glb',
  format: 'glb',
  status: 'ready',
  bytes: 2048,
  triangleCount: 1200,
  vertexCount: 900,
  meshCount: 2,
  storagePath: 'project-models/aaaa/washer.glb',
  createdAt: '2026-12-05T08:00:00.000Z',
}

const MODEL_B: AdminModelView = {
  ...MODEL_A,
  id: '55555555-5555-4555-8555-555555555555',
  projectId: PROJECT_B,
  projectName: '书柜',
  ownerEmail: 'other@example.com',
  name: 'shelf.obj',
  format: 'obj',
  status: 'missing',
  bytes: 4096,
  createdAt: '2026-12-04T08:00:00.000Z',
}

class MemoryModelStore implements ModelStore {
  readonly calls: AdminModelListQuery[] = []

  async findById(): Promise<ModelManifest | null> {
    return null
  }

  async usage() {
    return { count: 0, bytes: 0, maxFiles: 50, maxBytes: 100 * 1024 * 1024 }
  }

  async record(): Promise<ModelManifest> {
    throw new Error('not used')
  }

  async listAdminModels(query: AdminModelListQuery) {
    this.calls.push(query)
    const needle = query.q?.toLowerCase()
    const matched = [MODEL_A, MODEL_B].filter((model) => {
      if (query.projectId && model.projectId !== query.projectId) return false
      if (query.format !== 'all' && model.format !== query.format) return false
      if (query.status !== 'all' && model.status !== query.status) return false
      if (!needle) return true
      return [model.projectName, model.projectId, model.ownerEmail, model.name].some((value) =>
        value.toLowerCase().includes(needle),
      )
    })
    const start = (query.page - 1) * query.limit
    return { items: matched.slice(start, start + query.limit), total: matched.length }
  }
}

function createTestApp(permissions: string[], modelStore: MemoryModelStore) {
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
    createAdminRouter({
      store: {} as AuthStore,
      contentStore: {} as ContentStore,
      modelStore,
      requireSession: async (_c, next) => next(),
    }),
  )
  return app
}

type ListBody = {
  code: number
  data: {
    items: AdminModelView[]
    pagination: { page: number; limit: number; total: number; totalPages: number }
  }
}

describe('GET /v1/admin/models', () => {
  it('无权限返回 403，不调用模型台账', async () => {
    const store = new MemoryModelStore()
    const response = await createTestApp([], store).request('/v1/admin/models')

    expect(response.status).toBe(403)
    expect(store.calls).toHaveLength(0)
  })

  it('默认每页 20 条并按服务端分页返回', async () => {
    const store = new MemoryModelStore()
    const response = await createTestApp(SUPER_ADMIN_PERMISSIONS, store).request(
      '/v1/admin/models?page=2&limit=1',
    )
    const body = (await response.json()) as ListBody

    expect(response.status).toBe(200)
    expect(body.data.items).toHaveLength(1)
    expect(body.data.items[0]?.id).toBe(MODEL_B.id)
    expect(body.data.pagination).toMatchObject({ page: 2, limit: 1, total: 2 })
    expect(store.calls[0]?.limit).toBe(1)
  })

  it('q 同时匹配项目名、项目 ID、上传者邮箱与文件名', async () => {
    const store = new MemoryModelStore()
    const app = createTestApp([ADMIN_PERMISSIONS.PROJECTS_READ_ALL], store)
    const cases = ['电视', PROJECT_B, 'other@example.com', 'washer.glb']

    for (const q of cases) {
      const response = await app.request(`/v1/admin/models?q=${encodeURIComponent(q)}`)
      const body = (await response.json()) as ListBody
      expect(response.status).toBe(200)
      expect(body.data.pagination.total).toBe(1)
    }
  })

  it('格式与状态筛选可组合', async () => {
    const store = new MemoryModelStore()
    const app = createTestApp([ADMIN_PERMISSIONS.PROJECTS_READ_ALL], store)

    const obj = (await (await app.request('/v1/admin/models?format=obj')).json()) as ListBody
    expect(obj.data.items.map((item) => item.id)).toEqual([MODEL_B.id])

    const missing = (await (
      await app.request('/v1/admin/models?status=missing&format=obj')
    ).json()) as ListBody
    expect(missing.data.pagination.total).toBe(1)

    const empty = (await (
      await app.request('/v1/admin/models?status=ready&format=obj')
    ).json()) as ListBody
    expect(empty.data.items).toHaveLength(0)
  })

  it('非法格式与非法 UUID 返回 400', async () => {
    const store = new MemoryModelStore()
    const app = createTestApp([ADMIN_PERMISSIONS.PROJECTS_READ_ALL], store)

    const format = await app.request('/v1/admin/models?format=fbx')
    expect(format.status).toBe(400)

    const projectId = await app.request('/v1/admin/models?projectId=abc')
    expect(projectId.status).toBe(400)
  })
})
