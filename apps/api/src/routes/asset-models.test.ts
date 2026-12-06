import type {
  AssetModelListQuery,
  AssetModelUploadResult,
  AssetModelView,
  AssetPresetView,
  ModelFormat,
  ModelManifest,
  SessionUser,
} from '@snap3d/shared'
import { ADMIN_PERMISSIONS, SUPER_ADMIN_PERMISSIONS } from '@snap3d/shared'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import type { AssetModelStore, RecordAssetModelInput } from '../models/asset-store'
import type { ModelStore } from '../models/store'
import type { AppEnv } from '../types'
import { createAssetModelRouter } from './asset-models'
import { createModelRouter } from './models'

const ADMIN_ID = '11111111-1111-4111-8111-111111111111'
const MODEL_ID = '22222222-2222-4222-8222-222222222222'

function makeModel(overrides: Partial<AssetModelView> = {}): AssetModelView {
  return {
    id: MODEL_ID,
    key: 'industrial.bearing.6205',
    name: '6205 bearing',
    format: 'obj',
    path: 'models/assets/bearing.obj',
    bytes: 1024,
    triangleCount: 12,
    vertexCount: 8,
    meshCount: 1,
    manifest: {
      format: 'obj',
      triangleCount: 12,
      vertexCount: 8,
      meshCount: 1,
      nodes: [
        {
          meshKey: 'mesh_1',
          name: 'OBJ',
          position: [0, 0, 0],
          rotation: [0, 0, 0, 1],
          scale: [1, 1, 1],
          triangleCount: 12,
        },
      ],
    },
    thumbnailUrl: null,
    license: null,
    licenseUrl: null,
    vendor: null,
    isActive: true,
    createdBy: ADMIN_ID,
    createdAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
    ...overrides,
  }
}

class MemoryAssetStore implements AssetModelStore {
  models: AssetModelView[] = []
  listCalls: AssetModelListQuery[] = []

  async findById(id: string) {
    return this.models.find((model) => model.id === id) ?? null
  }

  async findByKey(key: string) {
    return this.models.find((model) => model.key === key) ?? null
  }

  async findManifestById(id: string): Promise<ModelManifest | null> {
    const model = await this.findById(id)
    if (!model || !model.isActive) return null
    return {
      id: model.id,
      projectId: null,
      scope: 'asset',
      name: model.name,
      format: model.format,
      path: model.path,
      bytes: model.bytes,
      triangleCount: model.triangleCount,
      vertexCount: model.vertexCount,
      meshCount: model.meshCount,
      manifest: model.manifest,
      createdAt: model.createdAt,
    }
  }

  async list(query: AssetModelListQuery) {
    this.listCalls.push(query)
    const needle = query.q?.toLowerCase()
    const matched = this.models.filter((model) => {
      if (query.format !== 'all' && model.format !== query.format) return false
      if (query.status === 'active' && !model.isActive) return false
      if (query.status === 'inactive' && model.isActive) return false
      if (!needle) return true
      return model.key.toLowerCase().includes(needle) || model.name.toLowerCase().includes(needle)
    })
    const start = (query.page - 1) * query.limit
    return { items: matched.slice(start, start + query.limit), total: matched.length }
  }

  async record(input: RecordAssetModelInput) {
    const model = makeModel({
      id: '33333333-3333-4333-8333-333333333333',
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
    })
    this.models.push(model)
    return model
  }

  async update(id: string, patch: Partial<AssetModelView>) {
    const index = this.models.findIndex((model) => model.id === id)
    if (index < 0) return null
    const next = { ...this.models[index]!, ...patch } as AssetModelView
    this.models[index] = next
    return next
  }

  async remove(id: string) {
    this.models = this.models.filter((model) => model.id !== id)
  }
}

function createTestApp(
  permissions: string[],
  store: MemoryAssetStore,
  contentStore: Record<string, unknown>,
  upload: (
    bytes: ArrayBuffer,
    format: ModelFormat,
  ) => Promise<{ bucket: string; path: string }> = async () => ({
    bucket: 'project-models',
    path: 'models/assets/test.obj',
  }),
) {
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
    createAssetModelRouter({
      store,
      contentStore: contentStore as never,
      requireSession: async (_c, next) => next(),
      upload,
      removeUploaded: async () => undefined,
    }),
  )
  return app
}

const csrfHeaders = { Cookie: 's3d_admin_csrf=token', 'X-CSRF-Token': 'token' }

function objFile(body: string): File {
  return new File([body], 'bearing.obj', { type: 'text/plain' })
}

const SIMPLE_OBJ = `v 0 0 0
v 1 0 0
v 0 1 0
g body
f 1 2 3
`

function manyMeshObj(count: number): string {
  const lines = ['v 0 0 0', 'v 1 0 0', 'v 0 1 0']
  for (let index = 0; index < count; index += 1) {
    lines.push(`g mesh_${index}`, 'f 1 2 3')
  }
  return `${lines.join('\n')}\n`
}

describe('GET /v1/admin/asset-models', () => {
  it('缺少库读取权限返回 403', async () => {
    const store = new MemoryAssetStore()
    const response = await createTestApp([], store, {}).request('/v1/admin/asset-models')
    expect(response.status).toBe(403)
    expect(store.listCalls).toHaveLength(0)
  })

  it('按格式、状态与关键字筛选并分页', async () => {
    const store = new MemoryAssetStore()
    store.models = [
      makeModel(),
      makeModel({
        id: '44444444-4444-4444-8444-444444444444',
        key: 'industrial.motor',
        name: 'Motor',
        format: 'glb',
        isActive: false,
      }),
    ]
    const app = createTestApp([ADMIN_PERMISSIONS.LIBRARY_READ], store, {})

    const all = (await (await app.request('/v1/admin/asset-models?page=1&limit=1')).json()) as {
      data: { items: AssetModelView[]; pagination: { total: number; totalPages: number } }
    }
    expect(all.data.items).toHaveLength(1)
    expect(all.data.pagination).toMatchObject({ total: 2, totalPages: 2 })

    const inactive = (await (
      await app.request('/v1/admin/asset-models?status=inactive')
    ).json()) as { data: { items: AssetModelView[] } }
    expect(inactive.data.items.map((item) => item.key)).toEqual(['industrial.motor'])

    const search = (await (await app.request('/v1/admin/asset-models?q=bearing')).json()) as {
      data: { items: AssetModelView[] }
    }
    expect(search.data.items.map((item) => item.key)).toEqual(['industrial.bearing.6205'])
  })

  it('非法格式返回 400', async () => {
    const store = new MemoryAssetStore()
    const response = await createTestApp([ADMIN_PERMISSIONS.LIBRARY_READ], store, {}).request(
      '/v1/admin/asset-models?format=fbx',
    )
    expect(response.status).toBe(400)
  })
})

describe('POST /v1/admin/asset-models', () => {
  it('上传 OBJ 后记录台账并生成组合素材草稿', async () => {
    const store = new MemoryAssetStore()
    let createdDraft: Record<string, unknown> | null = null
    const contentStore = {
      findAssetByKey: async () => null,
      createAsset: async (input: Record<string, unknown>) => {
        createdDraft = input
        return { ...input, id: '55555555-5555-4555-8555-555555555555' } as AssetPresetView
      },
      writeAudit: async () => undefined,
      findProjectTypeById: async () => null,
      findMaterialById: async () => null,
    }
    const app = createTestApp(SUPER_ADMIN_PERMISSIONS, store, contentStore)

    const form = new FormData()
    form.append('file', objFile(SIMPLE_OBJ))
    form.append('key', 'industrial.bearing.6205')
    form.append('name', '6205 bearing')
    form.append('category', 'bearing')

    const response = await app.request('/v1/admin/asset-models', {
      method: 'POST',
      headers: csrfHeaders,
      body: form,
    })
    expect(response.status).toBe(201)

    const body = (await response.json()) as { data: AssetModelUploadResult }
    expect(body.data.model.key).toBe('industrial.bearing.6205')
    expect(body.data.model.triangleCount).toBe(1)
    expect(body.data.draftAsset?.key).toBe('industrial.bearing.6205')
    expect(createdDraft).toMatchObject({ kind: 'composite', category: 'bearing' })
    expect(store.models).toHaveLength(1)
  })

  it('缺少 CSRF 头返回 403', async () => {
    const store = new MemoryAssetStore()
    const app = createTestApp(SUPER_ADMIN_PERMISSIONS, store, {})
    const form = new FormData()
    form.append('file', objFile(SIMPLE_OBJ))
    form.append('key', 'industrial.bearing.6205')
    form.append('name', '6205 bearing')

    const response = await app.request('/v1/admin/asset-models', { method: 'POST', body: form })
    expect(response.status).toBe(403)
  })

  it('重复模型键返回 409', async () => {
    const store = new MemoryAssetStore()
    store.models = [makeModel()]
    const app = createTestApp(SUPER_ADMIN_PERMISSIONS, store, {})
    const form = new FormData()
    form.append('file', objFile(SIMPLE_OBJ))
    form.append('key', 'industrial.bearing.6205')
    form.append('name', '6205 bearing')

    const response = await app.request('/v1/admin/asset-models', {
      method: 'POST',
      headers: csrfHeaders,
      body: form,
    })
    expect(response.status).toBe(409)
  })

  it('超过 50 mesh 返回 422 且不上传', async () => {
    const store = new MemoryAssetStore()
    let uploaded = false
    const app = createTestApp(SUPER_ADMIN_PERMISSIONS, store, {}, async () => {
      uploaded = true
      return { bucket: 'project-models', path: 'models/assets/test.obj' }
    })
    const form = new FormData()
    form.append('file', objFile(manyMeshObj(51)))
    form.append('key', 'industrial.many')
    form.append('name', 'Many meshes')

    const response = await app.request('/v1/admin/asset-models', {
      method: 'POST',
      headers: csrfHeaders,
      body: form,
    })
    expect(response.status).toBe(422)
    expect(uploaded).toBe(false)
    expect(store.models).toHaveLength(0)
  })
})

describe('PATCH /v1/admin/asset-models/:id', () => {
  it('更新元数据并拒绝重复键', async () => {
    const store = new MemoryAssetStore()
    store.models = [
      makeModel(),
      makeModel({ id: '66666666-6666-4666-8666-666666666666', key: 'industrial.motor' }),
    ]
    const app = createTestApp(SUPER_ADMIN_PERMISSIONS, store, {})

    const response = await app.request(`/v1/admin/asset-models/${MODEL_ID}`, {
      method: 'PATCH',
      headers: { ...csrfHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '6205 bearing (updated)', license: 'CC0', isActive: false }),
    })
    expect(response.status).toBe(200)
    const body = (await response.json()) as { data: AssetModelView }
    expect(body.data).toMatchObject({ name: '6205 bearing (updated)', license: 'CC0' })
    expect(body.data.isActive).toBe(false)

    const duplicate = await app.request(`/v1/admin/asset-models/${MODEL_ID}`, {
      method: 'PATCH',
      headers: { ...csrfHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'industrial.motor' }),
    })
    expect(duplicate.status).toBe(409)
  })
})

describe('GET /v1/library/models/:id', () => {
  it('素材模型优先于项目模型，返回 scope=asset', async () => {
    const store = new MemoryAssetStore()
    store.models = [makeModel()]
    let projectLookups = 0
    const projectStore: ModelStore = {
      findById: async () => {
        projectLookups += 1
        return null
      },
      usage: async () => ({ count: 0, bytes: 0, maxFiles: 50, maxBytes: 1 }),
      record: async () => {
        throw new Error('not used')
      },
      listAdminModels: async () => ({ items: [], total: 0 }),
    }
    const app = new Hono<AppEnv>()
    app.route('/v1', createModelRouter({ store: projectStore, assetStore: store }))

    const response = await app.request(`/v1/library/models/${MODEL_ID}`)
    expect(response.status).toBe(200)
    const body = (await response.json()) as { data: ModelManifest }
    expect(body.data.scope).toBe('asset')
    expect(body.data.projectId).toBeNull()
    expect(projectLookups).toBe(0)
  })

  it('素材模型停用时回退项目模型', async () => {
    const store = new MemoryAssetStore()
    store.models = [makeModel({ isActive: false })]
    let projectLookups = 0
    const projectStore: ModelStore = {
      findById: async () => {
        projectLookups += 1
        return null
      },
      usage: async () => ({ count: 0, bytes: 0, maxFiles: 50, maxBytes: 1 }),
      record: async () => {
        throw new Error('not used')
      },
      listAdminModels: async () => ({ items: [], total: 0 }),
    }
    const app = new Hono<AppEnv>()
    app.route('/v1', createModelRouter({ store: projectStore, assetStore: store }))

    const response = await app.request(`/v1/library/models/${MODEL_ID}`)
    expect(response.status).toBe(404)
    expect(projectLookups).toBe(1)
  })
})
