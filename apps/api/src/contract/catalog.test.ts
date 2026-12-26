import * as shared from '@snap3d/shared'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { createApp } from '../app'
import {
  API_CONTRACT_CATALOG,
  CONTRACT_GROUPS,
  ERROR_CODE_MATRIX,
  PERMISSION_MATRIX,
  errorResponseSchema,
  successResponseSchema,
  type ApiEndpointContract,
  type ContractAuth,
  type ContractCsrf,
  type PermissionContract,
} from './catalog'

const E = shared.ERROR_CODES
const P = shared.ADMIN_PERMISSIONS
const UUID = '11111111-1111-4111-8111-111111111111'
const PROJECT_ID = '22222222-2222-4222-8222-222222222222'
const PAGINATION = { page: 1, limit: 20, total: 0, totalPages: 0 }
const EMPTY_PAGE = { items: [], pagination: PAGINATION }

function key(method: string, path: string): string {
  return `${method} ${path}`
}

function contractKey(contract: Pick<ApiEndpointContract, 'method' | 'path'>): string {
  return key(contract.method, contract.path)
}

const FOUNDATION_PATHS = new Set(['/health', '/healthz', '/readyz', '/v1/meta'])
const PUBLIC_GET_PATHS = new Set([
  '/v1/languages',
  '/v1/project-types',
  '/v1/library/assets',
  '/v1/library/materials',
  '/v1/library/environments',
  '/v1/library/lights',
  '/v1/library/models/:id',
  '/v1/templates',
  '/v1/showcase/:slug',
  '/v1/showcase/featured',
  '/v1/showcase/share/:token',
  '/v1/showcase/share/:token/status',
])

/** 独立按 app.ts 的挂载顺序与路由器 guard 声明推导，不复用 catalog。 */
function expectedAuth(method: string, path: string): ContractAuth {
  if (FOUNDATION_PATHS.has(path)) return 'public'
  if (path.startsWith('/v1/admin/')) return 'admin'
  if (path === '/v1/auth/register' || path === '/v1/auth/login') return 'public'
  if (path === '/v1/auth/session' || path === '/v1/auth/logout') return 'any'
  if (method === 'GET' && PUBLIC_GET_PATHS.has(path)) return 'public'
  return 'web'
}

function expectedCsrf(method: string, path: string): ContractCsrf {
  if (path.startsWith('/v1/admin/')) return 'admin'
  if (path === '/v1/auth/logout') return 'any'
  if (path === '/v1/auth/profile' || path === '/v1/auth/password') return 'web'
  if (path === '/v1/library/my-assets' || path.startsWith('/v1/api-keys')) return 'none'
  if (path.startsWith('/v1/projects')) return 'web'
  if (path.startsWith('/v1/uploads/')) return 'web'
  if (method === 'POST' && path === '/v1/library/assets') return 'web'
  return 'none'
}

const ASSET_FIELD_RULES: PermissionContract = {
  anyOf: [P.LIBRARY_WRITE, P.LIBRARY_REVIEW],
  fieldRules: [
    { fields: ['reviewStatus', 'reviewNote'], permission: P.LIBRARY_REVIEW },
    {
      fields: 'otherFields',
      exclude: ['reviewStatus', 'reviewNote'],
      permission: P.LIBRARY_WRITE,
    },
  ],
}

function required(permission: shared.AdminPermission): PermissionContract {
  return { anyOf: [permission] }
}

/** 独立按 admin/content/asset-models/languages/thumbnail-jobs 路由权限中间件推导。 */
function expectedPermissions(method: string, path: string): PermissionContract {
  if (!path.startsWith('/v1/admin/')) return { anyOf: [] }
  if (method === 'PATCH' && path === '/v1/admin/library/assets/:id') {
    return ASSET_FIELD_RULES
  }
  if (path === '/v1/admin/uploads/thumbnail') {
    return { anyOf: [P.PROJECT_TYPES_WRITE, P.LIBRARY_WRITE] }
  }
  if (path === '/v1/admin/uploads/texture') return required(P.LIBRARY_WRITE)
  if (path === '/v1/admin/users' || path.startsWith('/v1/admin/users/')) {
    return required(method === 'GET' ? P.USERS_READ : P.USERS_WRITE)
  }
  if (path === '/v1/admin/roles' || path.startsWith('/v1/admin/roles/')) {
    return required(method === 'GET' ? P.ROLES_READ : P.ROLES_WRITE)
  }
  if (path === '/v1/admin/audit-logs') return required(P.SETTINGS_READ)
  if (path === '/v1/admin/models') return required(P.PROJECTS_READ_ALL)
  if (path === '/v1/admin/stats/showcase') return required(P.PROJECTS_READ_ALL)
  if (path === '/v1/admin/projects' || path.startsWith('/v1/admin/projects/')) {
    return required(method === 'GET' ? P.PROJECTS_READ_ALL : P.PROJECTS_MODERATE)
  }
  if (path === '/v1/admin/project-types' || path.startsWith('/v1/admin/project-types/')) {
    return required(method === 'GET' ? P.PROJECT_TYPES_READ : P.PROJECT_TYPES_WRITE)
  }
  if (path === '/v1/admin/languages' || path.startsWith('/v1/admin/languages/')) {
    return required(method === 'GET' ? P.SETTINGS_READ : P.SETTINGS_WRITE)
  }
  if (path.startsWith('/v1/admin/library/')) {
    return required(method === 'GET' ? P.LIBRARY_READ : P.LIBRARY_WRITE)
  }
  if (path === '/v1/admin/scene-templates' || path.startsWith('/v1/admin/scene-templates/')) {
    return required(method === 'GET' ? P.LIBRARY_READ : P.LIBRARY_WRITE)
  }
  if (path === '/v1/admin/asset-models' || path.startsWith('/v1/admin/asset-models/')) {
    return required(method === 'GET' ? P.LIBRARY_READ : P.LIBRARY_WRITE)
  }
  if (path === '/v1/admin/thumbnail-jobs' || path.startsWith('/v1/admin/thumbnail-jobs/')) {
    return required(method === 'GET' ? P.LIBRARY_READ : P.LIBRARY_WRITE)
  }
  throw new Error(`未映射的 Admin 权限路由：${key(method, path)}`)
}

const primitiveGeometry = { kind: 'primitive', shape: 'box', params: {} }
const BODY_EXAMPLES = new Map<z.ZodType, unknown>([
  [shared.registerBodySchema, { email: 'user@example.com', password: 'Password1' }],
  [shared.loginBodySchema, { identifier: 'user@example.com', password: 'secret' }],
  [shared.updateProfileBodySchema, { displayName: 'User' }],
  [shared.changePasswordBodySchema, { currentPassword: 'old', newPassword: 'Password1' }],
  [shared.createProjectBodySchema, { name: 'Project', projectTypeId: PROJECT_ID }],
  [shared.updateProjectBodySchema, { name: 'Project' }],
  [
    shared.createUserAssetBodySchema,
    {
      projectId: PROJECT_ID,
      rootId: 'root',
      name: 'Asset',
      category: 'custom',
      geometry: {
        kind: 'composite',
        nodes: [{ id: 'root', name: 'Root', type: 'group' }],
      },
    },
  ],
  [
    shared.createApiKeyBodySchema,
    { name: 'CI', prefix: 'sk_test_', scopes: [shared.API_KEY_SCOPES.PROJECTS_READ] },
  ],
  [
    shared.createUserBodySchema,
    {
      email: 'user@example.com',
      username: 'user',
      displayName: 'User',
      password: 'Password1',
    },
  ],
  [shared.updateUserBodySchema, { displayName: 'User' }],
  [shared.resetUserPasswordBodySchema, { password: 'Password1' }],
  [shared.updateRoleBodySchema, { name: 'Role' }],
  [shared.createProjectTypeBodySchema, { code: 'interior', name: 'Interior' }],
  [shared.updateProjectTypeBodySchema, { name: 'Interior' }],
  [
    shared.createAssetPresetBodySchema,
    {
      key: 'interior.box',
      category: 'furniture',
      name: 'Box',
      kind: 'primitive',
      geometry: primitiveGeometry,
    },
  ],
  [shared.updateAssetPresetBodySchema, { name: 'Box' }],
  [shared.assetManifestImportBodySchema, { manifests: [{}] }],
  [shared.createMaterialBodySchema, { key: 'material', name: 'Material' }],
  [shared.updateMaterialBodySchema, { name: 'Material' }],
  [shared.createEnvironmentBodySchema, { key: 'environment', name: 'Environment' }],
  [shared.updateEnvironmentBodySchema, { name: 'Environment' }],
  [shared.createLightBodySchema, { key: 'light', name: 'Light', kind: 'ambient', config: {} }],
  [shared.updateLightBodySchema, { name: 'Light' }],
  [
    shared.createSceneTemplateBodySchema,
    { key: 'template', projectTypeId: PROJECT_ID, name: 'Template', scene: {} },
  ],
  [shared.updateSceneTemplateBodySchema, { name: 'Template' }],
  [shared.updateAssetModelBodySchema, { name: 'Model' }],
  [shared.createLanguageBodySchema, { code: 'en-US', nativeName: 'English' }],
  [shared.createThumbnailJobsBodySchema, { entityType: 'asset', ids: [UUID] }],
  [shared.updateThumbnailJobBodySchema, { status: 'done' }],
  [shared.upsertTranslationBodySchema, { name: 'Name' }],
  [shared.batchTranslationsBodySchema, { translations: [{ locale: 'en-US', name: 'Name' }] }],
])

const MULTIPART_FIELD_EXAMPLES: Record<string, unknown> = {
  '/v1/uploads/texture': { projectId: PROJECT_ID },
  '/v1/uploads/model': { projectId: PROJECT_ID },
  '/v1/admin/asset-models': { key: 'model', name: 'Model' },
}

const health = {
  status: 'ok',
  service: 'snap3d-api',
  version: '0.1.0',
  uptimeSeconds: 0,
}
const sessionUser = {
  id: UUID,
  email: 'user@example.com',
  username: 'user',
  displayName: 'User',
  avatarUrl: null,
  roleCode: 'user',
  roleName: 'User',
  permissions: [],
  maxProjects: null,
  preferredLocale: 'zh-CN',
  isActive: true,
}
const session = { user: sessionUser, audience: 'web' }

const RESPONSE_EXAMPLES = new Map<string, unknown>([
  ['GET /health', health],
  ['GET /healthz', health],
  ['GET /readyz', { ...health, database: 'not_configured' }],
  [
    'GET /v1/meta',
    {
      service: 'snap3d-api',
      version: '0.1.0',
      apps: [
        { name: 'admin', port: 3000 },
        { name: 'api', port: 6037 },
        { name: 'web', port: 3002 },
      ],
      packages: ['config', 'db', 'shared', 'ui'],
    },
  ],
  ['POST /v1/auth/register', session],
  ['POST /v1/auth/login', session],
  ['GET /v1/auth/session', session],
  ['PATCH /v1/auth/profile', session],
  ['POST /v1/auth/logout', null],
  ['POST /v1/auth/password', null],
  ['GET /v1/languages', { items: [] }],
  ['GET /v1/project-types', { items: [], locale: 'zh-CN' }],
  ['GET /v1/library/assets', { items: [], locale: 'zh-CN' }],
  ['GET /v1/library/materials', { items: [], locale: 'zh-CN' }],
  ['GET /v1/library/environments', { items: [], locale: 'zh-CN' }],
  ['GET /v1/library/lights', { items: [], locale: 'zh-CN' }],
  ['GET /v1/templates', { items: [], locale: 'zh-CN' }],
  ['GET /v1/showcase/featured', { items: [] }],
  ['GET /v1/showcase/share/:token/status', { status: 'ok' }],
  ['GET /v1/projects', { ...EMPTY_PAGE, quota: { maxProjects: 50, usedProjects: 0 } }],
  ['GET /v1/projects/:id/versions', EMPTY_PAGE],
  ['DELETE /v1/projects/:id', null],
  ['DELETE /v1/projects/:id/shares/:shareId', null],
  ['DELETE /v1/projects/:id/versions/:versionId', { id: UUID }],
  ['POST /v1/projects/:id/thumbnail', { path: 'covers/projects/a.webp' }],
  [
    'POST /v1/uploads/texture',
    {
      path: 'textures/a.png',
      bytes: 1,
      mimeType: 'image/png',
      usage: { count: 1, bytes: 1, maxFiles: 50, maxBytes: 20 * 1024 * 1024 },
    },
  ],
  ['POST /v1/uploads/avatar', { path: 'avatars/a.png', bytes: 1, mimeType: 'image/png' }],
  [
    'POST /v1/uploads/model',
    {
      model: {
        id: UUID,
        projectId: PROJECT_ID,
        scope: 'project',
        name: 'model.glb',
        format: 'glb',
        path: 'project-models/a.glb',
        bytes: 1,
        triangleCount: 0,
        vertexCount: 0,
        meshCount: 0,
      },
      usage: { count: 1, bytes: 1, maxFiles: 50, maxBytes: 100 * 1024 * 1024 },
    },
  ],
  ['GET /v1/library/my-assets', EMPTY_PAGE],
  ['GET /v1/api-keys', { items: [] }],
  ['DELETE /v1/api-keys/:id', { ok: true }],
  ['GET /v1/admin/users', EMPTY_PAGE],
  ['PUT /v1/admin/users/:id/password', null],
  ['GET /v1/admin/roles', { items: [] }],
  ['GET /v1/admin/audit-logs', EMPTY_PAGE],
  ['GET /v1/admin/models', EMPTY_PAGE],
  ['GET /v1/admin/projects', EMPTY_PAGE],
  ['GET /v1/admin/project-types', EMPTY_PAGE],
  ['GET /v1/admin/library/assets', EMPTY_PAGE],
  [
    'POST /v1/admin/library/assets/import-manifests',
    {
      dryRun: true,
      applied: false,
      summary: { total: 0, create: 0, update: 0, unchanged: 0, error: 0 },
      results: [],
    },
  ],
  ['GET /v1/admin/library/materials', EMPTY_PAGE],
  ['GET /v1/admin/library/environments', EMPTY_PAGE],
  ['GET /v1/admin/library/lights', EMPTY_PAGE],
  ['GET /v1/admin/scene-templates', EMPTY_PAGE],
  ['POST /v1/admin/uploads/thumbnail', { path: 'thumbnails/a.png' }],
  ['POST /v1/admin/uploads/texture', { path: 'textures/a.png' }],
  ['GET /v1/admin/asset-models', EMPTY_PAGE],
  ['GET /v1/admin/languages', { items: [] }],
  ['DELETE /v1/admin/languages/:code', null],
  ['GET /v1/admin/thumbnail-jobs', EMPTY_PAGE],
  ['POST /v1/admin/thumbnail-jobs', { items: [], skipped: 0 }],
  ['GET /v1/admin/library/coverage', { items: [] }],
])

function paramsExample(contract: ApiEndpointContract): Record<string, string> {
  const result: Record<string, string> = {}
  for (const match of contract.path.matchAll(/:([A-Za-z]+)/g)) {
    const name = match[1]!
    result[name] =
      name === 'id' || name === 'versionId' || name === 'shareId'
        ? UUID
        : name === 'slug'
          ? 'demo-project'
          : name === 'token'
            ? 'abcdefgh_1234567'
            : name === 'locale'
              ? 'en-US'
              : name === 'code'
                ? contract.path.includes('/languages/')
                  ? 'en-US'
                  : 'content_admin'
                : 'value'
  }
  return result
}

function responseExample(contract: ApiEndpointContract): unknown {
  const direct = RESPONSE_EXAMPLES.get(contractKey(contract))
  if (direct !== undefined) return direct
  if (contract.path.endsWith('/translations') || contract.path.endsWith('/translations/:locale')) {
    const entity = contract.path.includes('/project-types/')
      ? 'project_type'
      : contract.path.includes('/library/assets/')
        ? 'asset_preset'
        : contract.path.includes('/library/materials/')
          ? 'material'
          : contract.path.includes('/library/environments/')
            ? 'environment'
            : contract.path.includes('/library/lights/')
              ? 'light'
              : 'scene_template'
    return {
      entity,
      entityId: UUID,
      defaultLocale: 'zh-CN',
      items: [],
      missingLocales: [],
    }
  }
  return undefined
}

describe('API 117 接口契约', () => {
  it('Method+Path 恰好为 117，且与完整 createApp 无缺失或多余', () => {
    const app = createApp({ sessionSecret: 'contract-test-secret', startedAt: 0 })
    const actual = new Set(
      app.routes
        .filter((route) => route.method !== 'ALL')
        .map((route) => key(route.method, route.path)),
    )
    const declared = API_CONTRACT_CATALOG.map(contractKey)

    expect(API_CONTRACT_CATALOG).toHaveLength(117)
    expect(new Set(declared).size).toBe(117)
    expect(actual.size).toBe(117)
    expect([...declared].sort()).toEqual([...actual].sort())
  })

  it('分组数量与 foundation/auth/public/projects/user/admin 基线一致', () => {
    const counts = Object.fromEntries(CONTRACT_GROUPS.map((group) => [group, 0]))
    for (const contract of API_CONTRACT_CATALOG) counts[contract.group]! += 1

    expect(counts).toEqual({
      foundation: 4,
      auth: 6,
      public: 12,
      projects: 17,
      user: 8,
      admin: 70,
    })
  })

  it('auth、CSRF 与权限声明和实际挂载策略一致', () => {
    const catalog = new Map(
      API_CONTRACT_CATALOG.map((contract) => [contractKey(contract), contract]),
    )
    const app = createApp({ sessionSecret: 'contract-test-secret' })
    const actual = new Set(
      app.routes
        .filter((route) => route.method !== 'ALL')
        .map((route) => key(route.method, route.path)),
    )

    for (const routeKey of actual) {
      const separator = routeKey.indexOf(' ')
      const method = routeKey.slice(0, separator)
      const path = routeKey.slice(separator + 1)
      const contract = catalog.get(routeKey)!
      expect(contract.auth, `${routeKey} auth`).toBe(expectedAuth(method, path))
      expect(contract.csrf, `${routeKey} csrf`).toBe(expectedCsrf(method, path))
      expect(contract.permissions, `${routeKey} permissions`).toEqual(
        expectedPermissions(method, path),
      )
    }

    expect(PERMISSION_MATRIX.map(contractKey)).toEqual(API_CONTRACT_CATALOG.map(contractKey))
  })

  it('每条 request、response 与 envelope 都是 Zod schema，并解析真实最小样例', () => {
    for (const contract of API_CONTRACT_CATALOG) {
      const label = contractKey(contract)
      for (const [name, schema] of [
        ['query', contract.query],
        ['body', contract.body],
        ['params', contract.params],
        ['responseData', contract.responseData],
      ] as const) {
        expect(schema, `${label} ${name}`).toBeInstanceOf(z.ZodType)
      }

      const query = contract.query.safeParse({})
      expect(query.success, `${label} query: ${query.success ? '' : query.error.message}`).toBe(
        true,
      )

      const bodyExample = BODY_EXAMPLES.get(contract.body) ?? {}
      const body = contract.body.safeParse(bodyExample)
      expect(body.success, `${label} body: ${body.success ? '' : body.error.message}`).toBe(true)

      const params = contract.params.safeParse(paramsExample(contract))
      expect(params.success, `${label} params: ${params.success ? '' : params.error.message}`).toBe(
        true,
      )

      if (contract.multipart) {
        expect(contract.multipart.fields).toBeInstanceOf(z.ZodType)
        const fieldsExample = MULTIPART_FIELD_EXAMPLES[contract.path] ?? {}
        const fields = contract.multipart.fields.safeParse(fieldsExample)
        expect(
          fields.success,
          `${label} multipart: ${fields.success ? '' : fields.error.message}`,
        ).toBe(true)
        expect(contract.multipart.file.required).toBe(true)
        expect(contract.multipart.file.maxBytes).toBeGreaterThan(0)
        expect(contract.multipart.file.mimeTypes.length).toBeGreaterThan(0)
      }

      const envelope = successResponseSchema(contract)
      expect(envelope).toBeInstanceOf(z.ZodType)
      const data = responseExample(contract)
      if (data !== undefined) {
        const parsed = envelope.safeParse({
          code: shared.SUCCESS_CODE,
          message: shared.SUCCESS_MESSAGE,
          data,
          timestamp: 0,
        })
        expect(
          parsed.success,
          `${label} response: ${parsed.success ? '' : parsed.error.message}`,
        ).toBe(true)
      }
    }
  })

  it('错误码矩阵只使用 shared 错误码并覆盖通用及显式业务错误', () => {
    const knownCodes = new Set<number>(Object.values(E))
    expect(ERROR_CODE_MATRIX.map(contractKey)).toEqual(API_CONTRACT_CATALOG.map(contractKey))

    for (const row of ERROR_CODE_MATRIX) {
      const label = key(row.method, row.path)
      expect(row.common, label).toEqual(
        expect.arrayContaining([E.VALIDATION_FAILED, E.NOT_FOUND, E.INTERNAL_ERROR]),
      )
      for (const code of row.all) {
        expect(knownCodes.has(code), `${label} code ${code}`).toBe(true)
        expect(
          errorResponseSchema.safeParse({
            code,
            message: 'error',
            data: null,
            timestamp: 0,
          }).success,
        ).toBe(true)
      }
      for (const code of row.business) expect(row.all).toContain(code)
    }

    const save = ERROR_CODE_MATRIX.find(
      (row) => row.method === 'PATCH' && row.path === '/v1/projects/:id',
    )!
    expect(save.all).toEqual(
      expect.arrayContaining([
        E.REVISION_MISMATCH,
        E.SCENE_SHRINK_BLOCKED,
        E.UPGRADE_REQUIRED,
        E.INVALID_STATE,
      ]),
    )
    const publish = ERROR_CODE_MATRIX.find(
      (row) => row.method === 'POST' && row.path === '/v1/projects/:id/publish',
    )!
    expect(publish.all).toContain(E.SCENE_BUDGET_EXCEEDED)
  })

  it('保留 Admin 重复路由的先生效行为及 strict 项目查询现状', () => {
    const list = API_CONTRACT_CATALOG.find(
      (contract) => contract.method === 'GET' && contract.path === '/v1/admin/projects',
    )!
    expect(list.query.safeParse({}).success).toBe(true)
    expect(list.query.safeParse({ locale: 'en-US' }).success).toBe(false)

    const unpublish = API_CONTRACT_CATALOG.find(
      (contract) =>
        contract.method === 'POST' && contract.path === '/v1/admin/projects/:id/unpublish',
    )!
    expect(unpublish.body.safeParse({}).success).toBe(true)
    expect(unpublish.body.safeParse({ reason: 'policy violation' }).success).toBe(true)
    expect(unpublish.successStatus).toBe(200)
    expect(unpublish.errors).not.toContain(E.INVALID_STATE)
    expect(unpublish.params.safeParse({ id: 'not-a-uuid' }).success).toBe(false)
  })
})
