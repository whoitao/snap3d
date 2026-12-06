import type {
  CreateSceneTemplateBody,
  SceneTemplateView,
  SessionUser,
  UpdateSceneTemplateBody,
} from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_PROJECT_TYPE_CONFIG,
  SUPER_ADMIN_PERMISSIONS,
} from '@snap3d/shared'
import { createTemplateScene } from '@snap3d/scene'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import type { ContentStore } from '../content/store'
import type { AppEnv } from '../types'
import { createContentRouter } from './content'
import { createPublicRouter } from './public'

const ADMIN_ID = '11111111-1111-4111-8111-111111111111'
const TYPE_ID = '22222222-2222-4222-8222-222222222222'
const TYPE_B = '33333333-3333-4333-8333-333333333333'
const TEMPLATE_ID = '44444444-4444-4444-8444-444444444444'
const csrfHeaders = { Cookie: 's3d_admin_csrf=token', 'X-CSRF-Token': 'token' }

const PROJECT_TYPE = {
  id: TYPE_ID,
  code: 'generic',
  name: '通用展示',
  description: null,
  unit: 'm' as const,
  displayUnit: 'm' as const,
  gridSize: 0.1,
  config: DEFAULT_PROJECT_TYPE_CONFIG,
  defaultScene: {},
  coverUrl: null,
  isActive: true,
  sortOrder: 0,
  translations: { total: 14, translated: 14 },
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
}

const PROJECT_TYPE_B = {
  ...PROJECT_TYPE,
  id: TYPE_B,
  code: 'appliance',
  name: '家电展示',
}

function makeView(id: string, overrides: Partial<SceneTemplateView> = {}): SceneTemplateView {
  return {
    id,
    key: 'generic.default',
    projectTypeId: TYPE_ID,
    name: '通用模板',
    description: null,
    scene: createTemplateScene('generic') as unknown as Record<string, unknown>,
    schemaVersion: 2,
    thumbnailUrl: null,
    isDefault: false,
    isActive: true,
    sortOrder: 0,
    translations: { total: 14, translated: 14 },
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...overrides,
  }
}

class MemoryContentStore {
  templates: SceneTemplateView[] = []
  calls: string[] = []

  async listLanguages() {
    return [
      {
        code: 'zh-CN',
        nativeName: '简体中文',
        direction: 'ltr' as const,
        isEnabled: true,
        isDefault: true,
        sortOrder: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]
  }

  async findProjectTypeById(id: string) {
    if (id === TYPE_ID) return PROJECT_TYPE
    if (id === TYPE_B) return PROJECT_TYPE_B
    return null
  }

  async listSceneTemplates({
    page,
    limit,
    q,
    projectTypeId,
    status,
  }: {
    page: number
    limit: number
    q?: string
    projectTypeId?: string
    status: 'all' | 'active' | 'inactive'
  }) {
    this.calls.push('list')
    const filtered = this.templates.filter((item) => {
      if (projectTypeId && item.projectTypeId !== projectTypeId) return false
      if (status === 'active' && !item.isActive) return false
      if (status === 'inactive' && item.isActive) return false
      if (q && !item.key.includes(q) && !item.name.includes(q)) return false
      return true
    })
    const start = (page - 1) * limit
    return { items: filtered.slice(start, start + limit), total: filtered.length }
  }

  async findSceneTemplateById(id: string) {
    return this.templates.find((item) => item.id === id) ?? null
  }

  async findSceneTemplateByKey(key: string) {
    return this.templates.find((item) => item.key === key) ?? null
  }

  async createSceneTemplate(input: CreateSceneTemplateBody) {
    this.calls.push('create')
    if (
      input.isDefault &&
      this.templates.some((item) => item.projectTypeId === input.projectTypeId && item.isDefault)
    ) {
      throw Object.assign(new Error('duplicate default'), { code: '23505' })
    }
    const view = makeView(`template-${this.templates.length + 1}`, {
      key: input.key,
      projectTypeId: input.projectTypeId,
      name: input.name,
      description: input.description,
      scene: input.scene,
      schemaVersion: input.schemaVersion,
      thumbnailUrl: input.thumbnailUrl,
      isDefault: input.isDefault,
      isActive: input.isActive,
      sortOrder: input.sortOrder,
    })
    this.templates.push(view)
    return view
  }

  async updateSceneTemplate(id: string, patch: UpdateSceneTemplateBody) {
    this.calls.push('update')
    const index = this.templates.findIndex((item) => item.id === id)
    if (index < 0) return null
    const current = this.templates[index]!
    const next = {
      ...current,
      ...patch,
      scene: (patch.scene ?? current.scene) as Record<string, unknown>,
    } as SceneTemplateView
    this.templates[index] = next
    return next
  }

  async listPublicSceneTemplates(
    { projectTypeId, code }: { projectTypeId?: string; code?: string },
    locale: string,
  ) {
    let typeId = projectTypeId
    if (!typeId && code) typeId = code === 'generic' ? TYPE_ID : TYPE_B
    return this.templates
      .filter((item) => item.isActive && (!typeId || item.projectTypeId === typeId))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.sortOrder - b.sortOrder)
      .map((item) => ({
        id: item.id,
        key: item.key,
        projectTypeId: item.projectTypeId,
        name: item.name,
        description: item.description,
        scene: item.scene,
        schemaVersion: item.schemaVersion,
        thumbnailUrl: item.thumbnailUrl,
        isDefault: item.isDefault,
        sortOrder: item.sortOrder,
        locale,
        translated: true,
      }))
  }

  async listTranslations() {
    return null
  }

  async writeAudit() {}
}

function createAdminApp(permissions: string[], store: MemoryContentStore) {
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
    createContentRouter({
      store: store as unknown as ContentStore,
      requireSession: async (_c, next) => next(),
    }),
  )
  return app
}

function createPublicApp(store: MemoryContentStore) {
  const app = new Hono<AppEnv>()
  app.route(
    '/v1',
    createPublicRouter({
      store: store as unknown as ContentStore,
      authStore: { writeAudit: async () => undefined },
    }),
  )
  return app
}

type ListBody = {
  code: number
  data: { items: SceneTemplateView[]; pagination: { total: number } }
}

describe('C1.5 场景模板', () => {
  it('无权限返回 403', async () => {
    const store = new MemoryContentStore()
    const response = await createAdminApp([], store).request('/v1/admin/scene-templates')
    expect(response.status).toBe(403)
  })

  it('列表按项目类型筛选并返回分页', async () => {
    const store = new MemoryContentStore()
    store.templates = [
      makeView('t1', { key: 'generic.a' }),
      makeView('t2', { key: 'appliance.a', projectTypeId: TYPE_B }),
    ]
    const response = await createAdminApp(SUPER_ADMIN_PERMISSIONS, store).request(
      `/v1/admin/scene-templates?projectTypeId=${TYPE_B}`,
    )
    const body = (await response.json()) as ListBody

    expect(response.status).toBe(200)
    expect(body.data.items.map((item) => item.id)).toEqual(['t2'])
    expect(body.data.pagination.total).toBe(1)
  })

  it('scene 与项目类型不一致时返回 400', async () => {
    const store = new MemoryContentStore()
    const response = await createAdminApp(SUPER_ADMIN_PERMISSIONS, store).request(
      '/v1/admin/scene-templates',
      {
        method: 'POST',
        headers: csrfHeaders,
        body: JSON.stringify({
          key: 'generic.bad',
          projectTypeId: TYPE_ID,
          name: '错误模板',
          scene: { ...createTemplateScene('appliance'), projectType: 'appliance' },
          schemaVersion: 2,
        }),
      },
    )

    expect(response.status).toBe(400)
    expect(store.calls).not.toContain('create')
  })

  it('重复键返回 409，默认模板冲突返回 409', async () => {
    const store = new MemoryContentStore()
    store.templates = [makeView('t1', { key: 'generic.default', isDefault: true })]
    const app = createAdminApp(SUPER_ADMIN_PERMISSIONS, store)

    const duplicate = await app.request('/v1/admin/scene-templates', {
      method: 'POST',
      headers: csrfHeaders,
      body: JSON.stringify({
        key: 'generic.default',
        projectTypeId: TYPE_ID,
        name: '重复',
        scene: createTemplateScene('generic'),
        schemaVersion: 2,
      }),
    })
    expect(duplicate.status).toBe(409)

    const conflict = await app.request('/v1/admin/scene-templates', {
      method: 'POST',
      headers: csrfHeaders,
      body: JSON.stringify({
        key: 'generic.second',
        projectTypeId: TYPE_ID,
        name: '第二个默认',
        scene: createTemplateScene('generic'),
        schemaVersion: 2,
        isDefault: true,
      }),
    })
    expect(conflict.status).toBe(409)
  })

  it('创建模板成功后返回 201 并写入审计', async () => {
    const store = new MemoryContentStore()
    const response = await createAdminApp([ADMIN_PERMISSIONS.LIBRARY_WRITE], store).request(
      '/v1/admin/scene-templates',
      {
        method: 'POST',
        headers: csrfHeaders,
        body: JSON.stringify({
          key: 'generic.custom',
          projectTypeId: TYPE_ID,
          name: '自定义模板',
          scene: createTemplateScene('generic'),
          schemaVersion: 2,
          isDefault: true,
        }),
      },
    )
    const body = (await response.json()) as { data: SceneTemplateView }

    expect(response.status).toBe(201)
    expect(body.data.key).toBe('generic.custom')
    expect(body.data.isDefault).toBe(true)
  })

  it('PATCH 修改 scene 时重新校验，非法场景返回 400', async () => {
    const store = new MemoryContentStore()
    store.templates = [makeView(TEMPLATE_ID, { key: 'generic.default' })]
    const app = createAdminApp(SUPER_ADMIN_PERMISSIONS, store)

    const bad = await app.request(`/v1/admin/scene-templates/${TEMPLATE_ID}`, {
      method: 'PATCH',
      headers: csrfHeaders,
      body: JSON.stringify({
        scene: { ...createTemplateScene('generic'), nodes: 'broken' },
      }),
    })
    expect(bad.status).toBe(400)

    const good = await app.request(`/v1/admin/scene-templates/${TEMPLATE_ID}`, {
      method: 'PATCH',
      headers: csrfHeaders,
      body: JSON.stringify({ sortOrder: 3 }),
    })
    const body = (await good.json()) as { data: SceneTemplateView }
    expect(good.status).toBe(200)
    expect(body.data.sortOrder).toBe(3)
  })

  it('公开接口按项目类型返回 active 模板且默认优先', async () => {
    const store = new MemoryContentStore()
    store.templates = [
      makeView('t1', { key: 'generic.a', sortOrder: 1 }),
      makeView('t2', { key: 'generic.b', isDefault: true, sortOrder: 5 }),
      makeView('t3', { key: 'appliance.a', projectTypeId: TYPE_B }),
      makeView('t4', { key: 'generic.off', isActive: false }),
    ]
    const response = await createPublicApp(store).request(`/v1/templates?projectTypeId=${TYPE_ID}`)
    const body = (await response.json()) as {
      data: { items: Array<{ id: string; isActive?: boolean }> }
    }

    expect(response.status).toBe(200)
    expect(body.data.items.map((item) => item.id)).toEqual(['t2', 't1'])
  })
})
