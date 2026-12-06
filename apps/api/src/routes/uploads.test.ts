import { removeProjectModel, uploadProjectModel } from '@snap3d/db'
import type { ModelManifest, ModelUploadResult, SessionUser } from '@snap3d/shared'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@snap3d/db', () => ({
  getDatabase: vi.fn(),
  projectTextures: {},
  uploadProjectModel: vi.fn(async () => ({ path: 'project-models/test.obj' })),
  removeProjectModel: vi.fn(async () => undefined),
  uploadPublicImage: vi.fn(async () => ({ path: 'textures/test.png' })),
  removePublicImage: vi.fn(async () => undefined),
}))

import type { ModelStore } from '../models/store'
import type { ProjectStore } from '../projects/store'
import type { AppEnv } from '../types'
import { createModelRouter } from './models'
import { createUploadRouter } from './uploads'

const OWNER_ID = '11111111-1111-4111-8111-111111111111'
const PROJECT_ID = '22222222-2222-4222-8222-222222222222'

const USER: SessionUser = {
  id: OWNER_ID,
  email: 'whoitao@example.com',
  username: 'whoitao',
  displayName: 'Whoitao',
  avatarUrl: null,
  roleCode: 'user',
  roleName: 'User',
  permissions: [],
  maxProjects: 50,
  preferredLocale: 'zh-CN',
  isActive: true,
}

const OBJ_BYTES = new TextEncoder().encode(`o triangle
v 0 0 0
v 1 0 0
v 0 1 0
f 1 2 3
`)

class MemoryModelStore implements ModelStore {
  readonly recorded: ModelManifest[] = []
  failRecord = false

  async findById(id: string): Promise<ModelManifest | null> {
    return this.recorded.find((model) => model.id === id) ?? null
  }

  async usage() {
    return {
      count: this.recorded.length,
      bytes: this.recorded.reduce((total, model) => total + model.bytes, 0),
      maxFiles: 50,
      maxBytes: 100 * 1024 * 1024,
    }
  }

  async listAdminModels() {
    return { items: [], total: 0 }
  }

  async record(input: {
    projectId: string
    name: string
    format: ModelManifest['format']
    path: string
    bytes: number
    triangleCount: number
    vertexCount: number
    meshCount: number
  }): Promise<ModelManifest> {
    if (this.failRecord) throw new Error('insert failed')
    const model: ModelManifest = {
      id: '33333333-3333-4333-8333-333333333333',
      projectId: input.projectId,
      scope: 'project',
      name: input.name,
      format: input.format,
      path: input.path,
      bytes: input.bytes,
      triangleCount: input.triangleCount,
      vertexCount: input.vertexCount,
      meshCount: input.meshCount,
      createdAt: '2026-12-05T00:00:00.000Z',
    }
    this.recorded.push(model)
    return model
  }
}

function createTestApp(
  modelStore: MemoryModelStore,
  access: 'owner' | 'other' | 'missing' = 'owner',
) {
  const app = new Hono<AppEnv>()
  app.use('*', async (c, next) => {
    c.set('user', USER)
    c.set('audience', 'web')
    await next()
  })
  app.route(
    '/v1',
    createUploadRouter({
      store: {
        findProjectForOwner: async () =>
          access === 'owner' ? ({ id: PROJECT_ID } as never) : null,
        projectExists: async () => access !== 'missing',
      } as unknown as ProjectStore,
      requireSession: async (_c, next) => next(),
      requireCsrf: async (_c, next) => next(),
      modelStore,
      quota: {
        usage: async () => ({ count: 0, bytes: 0, maxFiles: 50, maxBytes: 20 * 1024 * 1024 }),
        record: async () => undefined,
      },
    }),
  )
  return app
}

function modelForm(name: string, bytes: Uint8Array, type = 'text/plain'): FormData {
  const form = new FormData()
  form.set('projectId', PROJECT_ID)
  form.set('file', new File([bytes], name, { type }))
  return form
}

describe('模型导入上传', () => {
  beforeEach(() => {
    vi.mocked(uploadProjectModel).mockClear()
    vi.mocked(removeProjectModel).mockClear()
  })

  it('OBJ 上传后落库并返回 manifest 与最新配额', async () => {
    const store = new MemoryModelStore()
    const response = await createTestApp(store).request('/v1/uploads/model', {
      method: 'POST',
      body: modelForm('triangle.obj', OBJ_BYTES),
    })
    const body = (await response.json()) as { code: number; data: ModelUploadResult }

    expect(response.status).toBe(201)
    expect(body.code).toBe(0)
    expect(body.data.model.format).toBe('obj')
    expect(body.data.model.triangleCount).toBe(1)
    expect(body.data.usage.count).toBe(1)
    expect(uploadProjectModel).toHaveBeenCalledTimes(1)
    expect(removeProjectModel).not.toHaveBeenCalled()
  })

  it('损坏模型返回 422，不写对象存储', async () => {
    const store = new MemoryModelStore()
    const response = await createTestApp(store).request('/v1/uploads/model', {
      method: 'POST',
      body: modelForm('broken.obj', new TextEncoder().encode('not an obj')),
    })
    const body = (await response.json()) as { code: number; message: string }

    expect(response.status).toBe(422)
    expect(body.code).toBe(40001)
    expect(store.recorded).toHaveLength(0)
    expect(uploadProjectModel).not.toHaveBeenCalled()
  })

  it('非模型扩展名返回 422', async () => {
    const store = new MemoryModelStore()
    const response = await createTestApp(store).request('/v1/uploads/model', {
      method: 'POST',
      body: modelForm('readme.txt', new TextEncoder().encode('hello')),
    })

    expect(response.status).toBe(422)
    expect(uploadProjectModel).not.toHaveBeenCalled()
  })

  it('项目不存在返回 404，他人项目返回 403', async () => {
    const store = new MemoryModelStore()
    const missing = await createTestApp(store, 'missing').request('/v1/uploads/model', {
      method: 'POST',
      body: modelForm('triangle.obj', OBJ_BYTES),
    })
    expect(missing.status).toBe(404)

    const forbidden = await createTestApp(store, 'other').request('/v1/uploads/model', {
      method: 'POST',
      body: modelForm('triangle.obj', OBJ_BYTES),
    })
    expect(forbidden.status).toBe(403)
    expect(store.recorded).toHaveLength(0)
    expect(uploadProjectModel).not.toHaveBeenCalled()
  })

  it('公开模型 manifest 按 id 返回，非法 id 与不存在都返回 404', async () => {
    const store = new MemoryModelStore()
    await store.record({
      projectId: PROJECT_ID,
      name: 'triangle.obj',
      format: 'obj',
      path: 'project-models/test.obj',
      bytes: OBJ_BYTES.byteLength,
      triangleCount: 1,
      vertexCount: 3,
      meshCount: 1,
    })
    const app = new Hono<AppEnv>().route('/v1', createModelRouter({ store }))
    const [model] = store.recorded

    const found = await app.request(`/v1/library/models/${model!.id}`)
    expect(found.status).toBe(200)
    const body = (await found.json()) as { data: ModelManifest }
    expect(body.data.path).toBe('project-models/test.obj')

    expect((await app.request('/v1/library/models/not-a-uuid')).status).toBe(404)
    expect(
      (await app.request('/v1/library/models/99999999-9999-4999-8999-999999999999')).status,
    ).toBe(404)
  })

  it('台账写入失败时回滚已上传对象并返回 500', async () => {
    const store = new MemoryModelStore()
    store.failRecord = true
    const response = await createTestApp(store).request('/v1/uploads/model', {
      method: 'POST',
      body: modelForm('triangle.obj', OBJ_BYTES),
    })

    expect(response.status).toBe(500)
    expect(removeProjectModel).toHaveBeenCalledWith('project-models/test.obj')
  })
})
