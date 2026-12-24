import {
  ADMIN_PERMISSIONS,
  DEFAULT_PROJECT_TYPE_CONFIG,
  EMPTY_PROJECT_SCENE,
  ERROR_CODES,
  SUPER_ADMIN_PERMISSIONS,
  type AdminUser,
  type AuditLogView,
  type CreateProjectBody,
  type ProjectDetail,
  type ProjectListQuery,
  type ProjectShareView,
  type ProjectTypeView,
  type ProjectVersionDetail,
  type ProjectVersionSummary,
  type RoleView,
} from '@snap3d/shared'
import { hashPassword } from '@snap3d/db'
import {
  computeSceneBudget,
  createDefaultScene,
  createSceneId,
  downgradeScene,
  migrateSceneV3,
  type SceneBudgetScene,
} from '@snap3d/scene'
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'

import type { ContentStore } from '../content/store'
import type { ModelStore } from '../models/store'
import type { ProjectStore } from '../projects/store'
import { createApp } from '../app'
import { createSessionToken } from './session'
import type {
  AuditEntry,
  AuthStore,
  AuthUserPatch,
  CreateAuthUserInput,
  ListAuditParams,
  ListUsersParams,
  LoginAccount,
  PageResult,
  RolePatch,
} from './store'

const SECRET = 'test-session-secret-0123456789'
const ADMIN_ID = '11111111-1111-4111-8111-111111111111'
const CONTENT_ADMIN_ID = '22222222-2222-4222-8222-222222222222'
const NOW = new Date('2026-01-01T00:00:00.000Z')

const CONTENT_ADMIN_PERMISSIONS = [
  ADMIN_PERMISSIONS.DASHBOARD_READ,
  ADMIN_PERMISSIONS.PROJECT_TYPES_READ,
  ADMIN_PERMISSIONS.PROJECT_TYPES_WRITE,
  ADMIN_PERMISSIONS.LIBRARY_READ,
  ADMIN_PERMISSIONS.LIBRARY_WRITE,
  ADMIN_PERMISSIONS.PROJECTS_READ_ALL,
  ADMIN_PERMISSIONS.PROJECTS_MODERATE,
  ADMIN_PERMISSIONS.USERS_READ,
]

function buildRole(
  code: string,
  name: string,
  permissions: readonly string[],
  sortOrder: number,
  maxProjects: number | null = null,
): RoleView {
  return {
    code,
    name,
    description: null,
    permissions: [...permissions],
    maxProjects,
    isSystem: true,
    sortOrder,
  }
}

/** 内存实现：认证与 RBAC 测试不依赖真实 Supabase。 */
class MemoryAuthStore implements AuthStore {
  readonly users = new Map<string, LoginAccount>()
  readonly auditLogs: AuditLogView[] = []
  readonly roleList: RoleView[] = [
    buildRole('super_admin', 'Super Admin', SUPER_ADMIN_PERMISSIONS, 1),
    buildRole('content_admin', 'Content Admin', CONTENT_ADMIN_PERMISSIONS, 2),
    buildRole('user', 'User', [], 3),
  ]

  seedUser(input: {
    id: string
    email: string
    username: string
    displayName: string
    roleCode: string
    passwordHash: string
    isActive?: boolean
  }): void {
    const role = this.roleList.find((item) => item.code === input.roleCode)
    if (!role) throw new Error(`unknown role ${input.roleCode}`)

    this.users.set(input.id, {
      id: input.id,
      email: input.email,
      username: input.username,
      displayName: input.displayName,
      avatarUrl: null,
      roleCode: role.code,
      roleName: role.name,
      permissions: [...role.permissions],
      maxProjects: role.maxProjects,
      preferredLocale: 'zh-CN',
      isActive: input.isActive ?? true,
      lastLoginAt: null,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      passwordHash: input.passwordHash,
    })
  }

  async findUserForLogin(identifier: string): Promise<LoginAccount | null> {
    const key = identifier.trim().toLowerCase()
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === key || user.username.toLowerCase() === key) return user
    }
    return null
  }

  async findUserById(id: string): Promise<AdminUser | null> {
    return this.users.get(id) ?? null
  }

  async touchLastLogin(id: string): Promise<void> {
    const user = this.users.get(id)
    if (user) user.lastLoginAt = new Date().toISOString()
  }

  async listUsers(params: ListUsersParams): Promise<PageResult<AdminUser>> {
    const keyword = params.q?.toLowerCase()
    const items = [...this.users.values()].filter((user) => {
      if (params.role && user.roleCode !== params.role) return false
      if (params.status === 'active' && !user.isActive) return false
      if (params.status === 'inactive' && user.isActive) return false
      if (!keyword) return true
      return [user.email, user.username, user.displayName].some((value) =>
        value.toLowerCase().includes(keyword),
      )
    })

    const start = (params.page - 1) * params.limit
    return { items: items.slice(start, start + params.limit), total: items.length }
  }

  async findUserByEmail(email: string): Promise<{ id: string } | null> {
    const key = email.trim().toLowerCase()
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === key) return { id: user.id }
    }
    return null
  }

  async findUserByUsername(username: string): Promise<{ id: string } | null> {
    const key = username.trim().toLowerCase()
    for (const user of this.users.values()) {
      if (user.username.toLowerCase() === key) return { id: user.id }
    }
    return null
  }

  async createUser(input: CreateAuthUserInput): Promise<AdminUser> {
    const role = this.roleList.find((item) => item.code === input.roleCode)
    if (!role) throw new Error('unknown role')

    const now = new Date().toISOString()
    const created: LoginAccount = {
      id: randomUUID(),
      email: input.email,
      username: input.username,
      displayName: input.displayName,
      avatarUrl: null,
      roleCode: role.code,
      roleName: role.name,
      permissions: [...role.permissions],
      maxProjects: role.maxProjects,
      preferredLocale: input.preferredLocale,
      isActive: input.isActive,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      passwordHash: input.passwordHash,
    }
    this.users.set(created.id, created)
    return created
  }

  async updateUser(id: string, patch: AuthUserPatch): Promise<AdminUser | null> {
    const user = this.users.get(id)
    if (!user) return null

    if (patch.username !== undefined) user.username = patch.username
    if (patch.displayName !== undefined) user.displayName = patch.displayName
    if (patch.preferredLocale !== undefined) user.preferredLocale = patch.preferredLocale
    if (patch.isActive !== undefined) user.isActive = patch.isActive

    if (patch.roleCode !== undefined) {
      const role = this.roleList.find((item) => item.code === patch.roleCode)
      if (!role) throw new Error('unknown role')
      user.roleCode = role.code
      user.roleName = role.name
      user.permissions = [...role.permissions]
    }

    user.updatedAt = new Date().toISOString()
    return user
  }

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    const user = this.users.get(id)
    if (user) user.passwordHash = passwordHash
  }

  async countActiveSuperAdmins(excludeId?: string): Promise<number> {
    return [...this.users.values()].filter(
      (user) => user.roleCode === 'super_admin' && user.isActive && user.id !== excludeId,
    ).length
  }

  async listRoles(): Promise<RoleView[]> {
    return [...this.roleList].sort((a, b) => a.sortOrder - b.sortOrder)
  }

  async findRoleByCode(code: string): Promise<RoleView | null> {
    return this.roleList.find((role) => role.code === code) ?? null
  }

  async updateRole(code: string, patch: RolePatch): Promise<RoleView | null> {
    const role = this.roleList.find((item) => item.code === code)
    if (!role) return null

    if (patch.name !== undefined) role.name = patch.name
    if (patch.description !== undefined) role.description = patch.description
    if (patch.permissions !== undefined) role.permissions = patch.permissions
    if (patch.maxProjects !== undefined) role.maxProjects = patch.maxProjects
    return role
  }

  async writeAudit(entry: AuditEntry): Promise<void> {
    this.auditLogs.push({
      id: randomUUID(),
      actorId: entry.actorId ?? null,
      actorEmail: entry.actorEmail ?? null,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      ip: entry.ip ?? null,
      requestId: entry.requestId ?? null,
      metadata: entry.metadata ?? {},
      createdAt: new Date().toISOString(),
    })
  }

  async listAuditLogs(params: ListAuditParams): Promise<PageResult<AuditLogView>> {
    const items = this.auditLogs.filter((log) => {
      if (params.action && log.action !== params.action) return false
      if (params.actorId && log.actorId !== params.actorId) return false
      return true
    })

    const start = (params.page - 1) * params.limit
    return { items: items.slice(start, start + params.limit), total: items.length }
  }

  // —— API Key stubs（M8）：测试场景不使用真实密钥，直接返回空集合。 ——
  async countActiveApiKeys() {
    return 0
  }
  async createApiKey() {
    const scopes: Array<'projects.read' | 'projects.publish' | 'assets.read'> = ['projects.read']
    return {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'stub',
      prefix: 'sk_test_',
      scopes,
      lastUsedAt: null,
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    }
  }
  async listApiKeys() {
    return []
  }
  async revokeApiKey() {
    return false
  }
  async findApiKeyByHash() {
    return null
  }
  async touchApiKeyLastUsed() {
    // no-op
  }
}

type TestApp = ReturnType<typeof createApp>

/** D13.7：发布读取项目模型台账；测试注入空台账，避免走真实数据库。 */
const EMPTY_MODEL_STORE = {
  projectModelCatalog: async () => ({ models: {}, files: 0, bytes: 0 }),
} as unknown as ModelStore

function readCookie(response: Response, name: string): string | undefined {
  const header = response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`))
  if (!header) return undefined
  const pair = header.split(';')[0] ?? ''
  return pair.slice(pair.indexOf('=') + 1)
}

function cookieHeader(response: Response, names: string[]): string {
  return names
    .map((name) => {
      const value = readCookie(response, name)
      return value ? `${name}=${value}` : null
    })
    .filter((value): value is string => value !== null)
    .join('; ')
}

interface JsonBody {
  code: number
  message: string
  data: Record<string, unknown> | null
}

const readBody = async (response: Response): Promise<JsonBody> =>
  (await response.json()) as JsonBody

async function login(
  app: TestApp,
  identifier: string,
  password: string,
  origin?: string,
): Promise<{ response: Response; body: JsonBody; cookie: string; csrf: string }> {
  const response = await app.request('/v1/auth/login', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify({ identifier, password }),
  })
  const body = await readBody(response)
  const cookie = cookieHeader(response, [
    's3d_admin_session',
    's3d_admin_csrf',
    's3d_user_session',
    's3d_user_csrf',
  ])
  const csrf = readCookie(response, 's3d_admin_csrf') ?? readCookie(response, 's3d_user_csrf') ?? ''

  return { response, body, cookie, csrf }
}

describe('认证与管理接口', () => {
  let store: MemoryAuthStore
  let app: TestApp

  beforeAll(async () => {
    const passwordHash = await hashPassword('Passw0rd!')
    store = new MemoryAuthStore()
    store.seedUser({
      id: ADMIN_ID,
      email: 'admin@snap3d.local',
      username: 'admin',
      displayName: 'Snap3D Admin',
      roleCode: 'super_admin',
      passwordHash,
    })
    store.seedUser({
      id: CONTENT_ADMIN_ID,
      email: 'editor@snap3d.local',
      username: 'editor',
      displayName: 'Content Editor',
      roleCode: 'content_admin',
      passwordHash,
    })

    app = createApp({ store, sessionSecret: SECRET, secureCookies: false })
  })

  it('正确密码登录并写入会话与 CSRF Cookie', async () => {
    const { response, body, cookie, csrf } = await login(app, 'admin@snap3d.local', 'Passw0rd!')

    expect(response.status).toBe(200)
    expect(body.code).toBe(0)
    expect((body.data?.user as { roleCode: string }).roleCode).toBe('super_admin')
    expect(cookie).toContain('s3d_admin_session=')
    expect(csrf).not.toBe('')
    expect(store.auditLogs.some((log) => log.action === 'auth.login')).toBe(true)
  })

  it('账号不存在与密码错误返回同一提示，不泄露账号存在性', async () => {
    const wrongPassword = await login(app, 'admin@snap3d.local', 'wrong-password')
    const unknownUser = await login(app, 'ghost@snap3d.local', 'Passw0rd!')

    expect(wrongPassword.response.status).toBe(401)
    expect(unknownUser.response.status).toBe(401)
    expect(wrongPassword.body.message).toBe(unknownUser.body.message)
    expect(wrongPassword.body.code).toBe(40100)
  })

  it('同域同时存在 Admin 与 Web Cookie 时按 audience 精确返回', async () => {
    const adminLogin = await login(app, 'admin@snap3d.local', 'Passw0rd!')
    const webLogin = await login(app, 'admin@snap3d.local', 'Passw0rd!', 'http://localhost:3002')

    const adminToken = readCookie(adminLogin.response, 's3d_admin_session')
    const webToken = readCookie(webLogin.response, 's3d_user_session')
    expect(adminToken).toBeDefined()
    expect(webToken).toBeDefined()

    const cookie = `s3d_admin_session=${adminToken}; s3d_user_session=${webToken}`

    const webSession = await app.request('/v1/auth/session?audience=web', {
      headers: { cookie },
    })
    expect((await readBody(webSession)).data?.audience).toBe('web')

    const adminSession = await app.request('/v1/auth/session?audience=admin', {
      headers: { cookie },
    })
    expect((await readBody(adminSession)).data?.audience).toBe('admin')
  })

  it('缺少会话时返回 401，带会话时可读取资料', async () => {
    const anonymous = await app.request('/v1/auth/session')
    expect(anonymous.status).toBe(401)

    const { cookie } = await login(app, 'admin@snap3d.local', 'Passw0rd!')
    const response = await app.request('/v1/auth/session', { headers: { cookie } })
    const body = await readBody(response)

    expect(response.status).toBe(200)
    expect((body.data?.user as { email: string }).email).toBe('admin@snap3d.local')
  })

  it('过期会话与篡改令牌均返回 401', async () => {
    const expired = createSessionToken(
      {
        sub: ADMIN_ID,
        email: 'admin@snap3d.local',
        aud: 'admin',
        exp: Date.now() - 1000,
      },
      SECRET,
    )
    const expiredResponse = await app.request('/v1/auth/session', {
      headers: { cookie: `s3d_admin_session=${expired}` },
    })
    expect(expiredResponse.status).toBe(401)

    const { response: loginResponse } = await login(app, 'admin@snap3d.local', 'Passw0rd!')
    const sessionToken = readCookie(loginResponse, 's3d_admin_session')
    const tampered = await app.request('/v1/auth/session', {
      headers: { cookie: `s3d_admin_session=${sessionToken}tampered` },
    })
    expect(tampered.status).toBe(401)
  })

  it('登出必须携带 CSRF 头，成功后清除会话 Cookie', async () => {
    const { cookie, csrf } = await login(app, 'admin@snap3d.local', 'Passw0rd!')

    const missingCsrf = await app.request('/v1/auth/logout', {
      method: 'POST',
      headers: { cookie },
    })
    expect(missingCsrf.status).toBe(403)

    const response = await app.request('/v1/auth/logout', {
      method: 'POST',
      headers: { cookie, 'x-csrf-token': csrf },
    })

    expect(response.status).toBe(200)
    expect(
      response.headers
        .getSetCookie()
        .some((value) => value.startsWith('s3d_admin_session=') && value.includes('Max-Age=0')),
    ).toBe(true)
  })

  it('同一浏览器同时存在 web 与 admin 会话时，登出清理全部会话', async () => {
    const registered = await app.request('/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3002' },
      body: JSON.stringify({ email: 'both@snap3d.local', password: 'Passw0rd!' }),
    })
    expect(registered.status).toBe(201)
    const webCookie = cookieHeader(registered, ['s3d_user_session', 's3d_user_csrf'])
    const webCsrf = readCookie(registered, 's3d_user_csrf') ?? ''

    const admin = await login(app, 'admin@snap3d.local', 'Passw0rd!')

    const response = await app.request('/v1/auth/logout', {
      method: 'POST',
      headers: { cookie: `${webCookie}; ${admin.cookie}`, 'x-csrf-token': webCsrf },
    })

    expect(response.status).toBe(200)
    const setCookies = response.headers.getSetCookie()
    for (const name of ['s3d_user_session', 's3d_admin_session']) {
      expect(
        setCookies.some((value) => value.startsWith(`${name}=`) && value.includes('Max-Age=0')),
      ).toBe(true)
    }
  })

  it('内容管理员可读用户但不可写用户或读取审计', async () => {
    const { cookie, csrf } = await login(app, 'editor@snap3d.local', 'Passw0rd!')

    const list = await app.request('/v1/admin/users', { headers: { cookie } })
    expect(list.status).toBe(200)

    const create = await app.request('/v1/admin/users', {
      method: 'POST',
      headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'new@snap3d.local',
        username: 'newuser',
        displayName: 'New User',
        password: 'Passw0rd!',
        roleCode: 'content_admin',
      }),
    })
    expect(create.status).toBe(403)

    const audit = await app.request('/v1/admin/audit-logs', { headers: { cookie } })
    expect(audit.status).toBe(403)
  })

  it('超级管理员可创建用户并写入审计日志', async () => {
    const { cookie, csrf } = await login(app, 'admin@snap3d.local', 'Passw0rd!')

    const response = await app.request('/v1/admin/users', {
      method: 'POST',
      headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'designer@snap3d.local',
        username: 'designer',
        displayName: 'Designer',
        password: 'Passw0rd!',
        roleCode: 'content_admin',
      }),
    })
    const body = await readBody(response)

    expect(response.status).toBe(201)
    expect((body.data as { email: string }).email).toBe('designer@snap3d.local')
    expect(store.auditLogs.some((log) => log.action === 'user.create')).toBe(true)

    const audit = await app.request('/v1/admin/audit-logs', { headers: { cookie } })
    const auditBody = await readBody(audit)
    expect(audit.status).toBe(200)
    expect((auditBody.data?.items as unknown[]).length).toBeGreaterThan(0)
  })

  it('Web 受众的会话不能访问 Admin 接口', async () => {
    const { response } = await login(
      app,
      'admin@snap3d.local',
      'Passw0rd!',
      'http://localhost:3002',
    )
    const webToken = readCookie(response, 's3d_user_session')

    expect(webToken).toBeDefined()

    const admin = await app.request('/v1/auth/session', {
      headers: { cookie: `s3d_admin_session=${webToken}` },
    })
    expect(admin.status).toBe(401)
  })

  it('透传请求 ID 并在响应头返回', async () => {
    const response = await app.request('/healthz', {
      headers: { 'x-request-id': 'trace-test-123' },
    })
    expect(response.headers.get('x-request-id')).toBe('trace-test-123')
  })

  it('连续登录失败触发 15 分钟限流', async () => {
    const isolated = createApp({
      store: new MemoryAuthStore(),
      sessionSecret: SECRET,
      secureCookies: false,
      modelStore: EMPTY_MODEL_STORE,
    })

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { response } = await login(isolated, 'admin@snap3d.local', 'wrong-password')
      expect(response.status).toBe(401)
    }

    const blocked = await login(isolated, 'admin@snap3d.local', 'wrong-password')
    expect(blocked.response.status).toBe(429)
    expect(blocked.body.code).toBe(42900)
    expect(blocked.response.headers.get('retry-after')).not.toBeNull()
  })
})

const PROJECT_TYPE_ID = '33333333-3333-4333-8333-333333333333'

const PROJECT_TYPE: ProjectTypeView = {
  id: PROJECT_TYPE_ID,
  code: 'appliance',
  name: '家电产品',
  description: null,
  unit: 'm',
  displayUnit: 'm',
  gridSize: 0.1,
  config: DEFAULT_PROJECT_TYPE_CONFIG,
  defaultScene: { schemaVersion: 1, nodes: [] },
  coverUrl: null,
  isActive: true,
  sortOrder: 0,
  translations: { total: 1, translated: 1 },
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
}

/** M5 项目壳内存实现：只覆盖路由所需的所有者隔离与版本递增。 */
class MemoryProjectStore implements ProjectStore {
  private readonly projects = new Map<string, ProjectDetail>()
  private readonly shares = new Map<string, { share: ProjectShareView; projectId: string }>()
  private readonly versions = new Map<string, ProjectVersionDetail & { projectId: string }>()

  private addVersion(
    projectId: string,
    scene: Record<string, unknown>,
    label: string | ((version: number) => string),
    createdBy: string | null,
    authorName: string | null,
    thumbnailUrl: string | null = null,
  ): ProjectVersionSummary {
    const existing = [...this.versions.values()].filter((item) => item.projectId === projectId)
    const version = existing.reduce((max, item) => Math.max(max, item.version), 0) + 1
    const budget = computeSceneBudget(
      {
        ...scene,
        nodes: Array.isArray(scene.nodes) ? scene.nodes : [],
      } as unknown as SceneBudgetScene,
      { collectBreakdown: false },
    )
    const detail: ProjectVersionDetail & { projectId: string } = {
      id: randomUUID(),
      projectId,
      version,
      label: typeof label === 'function' ? label(version) : label,
      createdBy,
      authorName,
      createdAt: new Date().toISOString(),
      nodeCount: budget.totals.nodes,
      triangleCount: budget.totals.triangles,
      byteSize: budget.totals.bytes ?? 0,
      thumbnailUrl,
      schemaVersion: typeof scene.schemaVersion === 'number' ? scene.schemaVersion : 1,
      scene,
    }
    this.versions.set(detail.id, detail)
    return this.versionView(detail)
  }

  /** 测试专用：绕过发布流程直接写入历史快照（含 v1 等历史结构）。 */
  seedVersion(
    projectId: string,
    scene: Record<string, unknown>,
    label = '测试版本',
    thumbnailUrl: string | null = null,
  ) {
    return this.addVersion(projectId, scene, label, null, null, thumbnailUrl)
  }

  /** 与真实 store 一致：读取时追加版本号，避免缓存串图。 */
  private versionView(version: ProjectVersionDetail & { projectId: string }) {
    return {
      id: version.id,
      version: version.version,
      label: version.label,
      createdBy: version.createdBy,
      authorName: version.authorName,
      createdAt: version.createdAt,
      nodeCount: version.nodeCount,
      triangleCount: version.triangleCount,
      byteSize: version.byteSize,
      thumbnailUrl: version.thumbnailUrl ? `${version.thumbnailUrl}?v=${version.version}` : null,
    } satisfies ProjectVersionSummary
  }

  async listProjects(ownerId: string, params: ProjectListQuery) {
    const items = [...this.projects.values()].filter((project) => {
      if (project.ownerId !== ownerId) return false
      if (params.projectTypeId && project.projectTypeId !== params.projectTypeId) return false
      if (params.status !== 'all' && project.status !== params.status) return false
      if (params.q && !project.name.toLowerCase().includes(params.q.toLowerCase())) return false
      return true
    })

    const start = (params.page - 1) * params.limit
    return { items: items.slice(start, start + params.limit), total: items.length }
  }

  async countProjects(ownerId: string) {
    return [...this.projects.values()].filter((project) => project.ownerId === ownerId).length
  }

  async findProjectForOwner(id: string, ownerId: string) {
    const project = this.projects.get(id)
    return project && project.ownerId === ownerId ? project : null
  }

  async createProject(ownerId: string, input: CreateProjectBody) {
    const now = new Date().toISOString()
    const scene = (input.scene ?? EMPTY_PROJECT_SCENE) as ProjectDetail['scene']
    const project: ProjectDetail = {
      id: randomUUID(),
      ownerId,
      name: input.name,
      description: input.description,
      projectTypeId: PROJECT_TYPE_ID,
      projectTypeCode: PROJECT_TYPE.code,
      projectTypeName: PROJECT_TYPE.name,
      status: 'draft',
      visibility: 'private',
      thumbnailUrl: null,
      revision: 1,
      schemaVersion: typeof scene.schemaVersion === 'number' ? scene.schemaVersion : 1,
      scene,
      lastSavedAt: input.scene ? now : null,
      createdAt: now,
      updatedAt: now,
    }
    this.projects.set(project.id, project)
    return project
  }

  async updateProject(
    id: string,
    ownerId: string,
    patch: { name?: string; description?: string | null; scene?: Record<string, unknown> },
  ) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return null

    if (patch.name !== undefined) project.name = patch.name
    if (patch.description !== undefined) project.description = patch.description
    if (patch.scene !== undefined) {
      project.scene = patch.scene
      project.schemaVersion =
        typeof patch.scene.schemaVersion === 'number' ? patch.scene.schemaVersion : 1
      project.lastSavedAt = new Date().toISOString()
    }
    project.revision += 1
    project.updatedAt = new Date().toISOString()
    return project
  }

  async saveProjectScene(
    id: string,
    ownerId: string,
    patch: { name?: string; description?: string | null; scene: Record<string, unknown> },
    options: { expectedRevision: number; allowSceneShrink?: boolean },
  ) {
    const project = this.projects.get(id)
    if (!project || project.ownerId !== ownerId) {
      return { ok: false as const, reason: 'not_found' as const }
    }
    if (project.revision !== options.expectedRevision) {
      return { ok: false as const, reason: 'revision_mismatch' as const }
    }

    const existingNodes = Array.isArray(project.scene.nodes) ? project.scene.nodes.length : 0
    const incomingNodes = Array.isArray(patch.scene.nodes) ? patch.scene.nodes.length : 0
    const shrink =
      existingNodes >= 50 && incomingNodes < Math.max(20, Math.floor(existingNodes * 0.1))

    if (shrink && options.allowSceneShrink !== true) {
      return { ok: false as const, reason: 'scene_shrink' as const, existingNodes, incomingNodes }
    }

    let backupVersion: number | null = null
    if (shrink) {
      backupVersion = this.addVersion(
        id,
        project.scene,
        `覆盖前备份 rev ${project.revision}`,
        ownerId,
        'Owner',
        project.thumbnailUrl,
      ).version
    }

    const updated = await this.updateProject(id, ownerId, patch)
    if (!updated) return { ok: false as const, reason: 'not_found' as const }
    return { ok: true as const, project: updated, backupVersion }
  }

  async softDeleteProject(id: string, ownerId: string) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return false
    this.projects.delete(id)
    return true
  }

  async publishProject(
    id: string,
    ownerId: string,
    visibility: 'unlisted' | 'public',
    thumbnailUrl?: string | null,
  ) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return { ok: false, reason: 'not_found' } as const
    this.addVersion(
      id,
      project.scene,
      (version) => `发布 v${version}`,
      ownerId,
      'Owner',
      thumbnailUrl ?? null,
    )
    project.status = 'published'
    project.visibility = visibility
    if (thumbnailUrl !== undefined) project.thumbnailUrl = thumbnailUrl
    project.updatedAt = new Date().toISOString()
    return { ok: true, project } as const
  }

  async unpublishProject(id: string, ownerId: string) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return null
    project.status = 'archived'
    project.visibility = 'private'
    return project
  }

  async listShares(id: string, ownerId: string) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return null
    return [...this.shares.values()]
      .filter((item) => item.projectId === id && !item.share.revokedAt)
      .map((item) => item.share)
  }

  async createShare(id: string, ownerId: string, expiresAt: string | null) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return { ok: false, reason: 'not_found' } as const
    const active = (await this.listShares(id, ownerId)) ?? []
    if (active.length >= 5) return { ok: false, reason: 'quota' } as const

    const token = randomUUID().replace(/-/g, '')
    const share: ProjectShareView = {
      id: randomUUID(),
      token,
      mode: 'view',
      url: `/share/${token}`,
      expiresAt,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    }
    this.shares.set(share.id, { share, projectId: id })
    return { ok: true, share } as const
  }

  async revokeShare(id: string, shareId: string, ownerId: string) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return false
    const record = this.shares.get(shareId)
    if (!record || record.projectId !== id) return false
    record.share.revokedAt = new Date().toISOString()
    return true
  }

  async projectExists(id: string) {
    return this.projects.has(id)
  }

  async listVersions(id: string, params: { page: number; limit: number }) {
    const items = [...this.versions.values()]
      .filter((item) => item.projectId === id)
      .sort((a, b) => b.version - a.version)
    const start = (params.page - 1) * params.limit
    return {
      items: items.slice(start, start + params.limit).map((item) => this.versionView(item)),
      total: items.length,
    }
  }

  async findVersion(id: string, versionId: string) {
    const version = this.versions.get(versionId)
    if (!version || version.projectId !== id) return null
    return { ...version, ...this.versionView(version) }
  }

  async isThumbnailReferenced(path: string) {
    return (
      [...this.versions.values()].some((version) => version.thumbnailUrl === path) ||
      [...this.projects.values()].some((project) => project.thumbnailUrl === path)
    )
  }

  async deleteVersion(id: string, ownerId: string, versionId: string) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return false
    const version = this.versions.get(versionId)
    if (!version || version.projectId !== id) return false
    this.versions.delete(versionId)
    return true
  }

  async restoreVersion(
    id: string,
    ownerId: string,
    versionId: string,
    input: {
      expectedRevision: number
      scene: Record<string, unknown>
      schemaVersion: number
      authorName: string | null
    },
  ) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return { ok: false, reason: 'not_found' } as const

    const source = this.versions.get(versionId)
    if (!source || source.projectId !== id) {
      return { ok: false, reason: 'version_not_found' } as const
    }
    if (project.revision !== input.expectedRevision) {
      return { ok: false, reason: 'revision_mismatch' } as const
    }

    project.scene = input.scene
    project.schemaVersion = input.schemaVersion
    project.thumbnailUrl = source.thumbnailUrl
    project.lastSavedAt = new Date().toISOString()
    project.updatedAt = new Date().toISOString()
    project.revision += 1

    const version = this.addVersion(
      id,
      input.scene,
      `恢复自 v${source.version}`,
      ownerId,
      input.authorName,
      source.thumbnailUrl,
    )
    return { ok: true, project, version } as const
  }
}

describe('M5 注册与项目接口', () => {
  const contentStore = {
    findProjectTypeById: async (id: string) => (id === PROJECT_TYPE_ID ? PROJECT_TYPE : null),
  } as unknown as ContentStore

  function buildWebApp(authStore = new MemoryAuthStore()) {
    return createApp({
      store: authStore,
      sessionSecret: SECRET,
      secureCookies: false,
      modelStore: EMPTY_MODEL_STORE,
      projectStore: new MemoryProjectStore(),
      contentStore,
      maxProjects: 2,
    })
  }

  it('注册后写入 Web 会话并可创建、列表、修改与删除项目', async () => {
    const app = buildWebApp()

    const registered = await app.request('/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3002' },
      body: JSON.stringify({ email: 'maker@snap3d.local', password: 'Passw0rd!' }),
    })
    const registeredBody = await readBody(registered)

    expect(registered.status).toBe(201)
    expect((registeredBody.data?.user as { roleCode: string }).roleCode).toBe('user')

    const sessionCookie = cookieHeader(registered, ['s3d_user_session', 's3d_user_csrf'])
    const csrf = readCookie(registered, 's3d_user_csrf') ?? ''

    const session = await app.request('/v1/auth/session', {
      headers: { cookie: sessionCookie },
    })
    const sessionBody = await readBody(session)
    expect(session.status).toBe(200)
    expect(sessionBody.data?.audience).toBe('web')

    const created = await app.request('/v1/projects', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: sessionCookie,
        'x-csrf-token': csrf,
      },
      body: JSON.stringify({ name: '我的第一个场景', projectTypeId: PROJECT_TYPE_ID }),
    })
    const createdBody = await readBody(created)
    expect(created.status).toBe(201)

    const projectId = (createdBody.data as { id: string }).id
    const list = await app.request('/v1/projects', { headers: { cookie: sessionCookie } })
    const listBody = await readBody(list)
    expect(list.status).toBe(200)
    expect((listBody.data?.items as unknown[]).length).toBe(1)
    expect((listBody.data?.quota as { maxProjects: number }).maxProjects).toBe(2)

    const withoutIfMatch = await app.request(`/v1/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: sessionCookie,
        'x-csrf-token': csrf,
      },
      body: JSON.stringify({ name: '改名' }),
    })
    expect(withoutIfMatch.status).toBe(409)

    const renamed = await app.request(`/v1/projects/${projectId}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: sessionCookie,
        'x-csrf-token': csrf,
        'if-match': '1',
      },
      body: JSON.stringify({ name: '改名' }),
    })
    const renamedBody = await readBody(renamed)
    expect(renamed.status).toBe(200)
    expect((renamedBody.data as { revision: number }).revision).toBe(2)

    const deleted = await app.request(`/v1/projects/${projectId}`, {
      method: 'DELETE',
      headers: { cookie: sessionCookie, 'x-csrf-token': csrf },
    })
    expect(deleted.status).toBe(200)

    const emptyList = await app.request('/v1/projects', { headers: { cookie: sessionCookie } })
    const emptyBody = await readBody(emptyList)
    expect((emptyBody.data?.items as unknown[]).length).toBe(0)
  })

  it('保存 Scene 时校验结构、项目类型与 If-Match，v1/v2 入参自动升级为 v3', async () => {
    const app = buildWebApp()
    const email = 'scene@snap3d.local'

    const registered = await app.request('/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3002' },
      body: JSON.stringify({ email, password: 'Passw0rd!' }),
    })
    const cookie = cookieHeader(registered, ['s3d_user_session', 's3d_user_csrf'])
    const token = readCookie(registered, 's3d_user_csrf') ?? ''

    const scene = createDefaultScene({ projectType: PROJECT_TYPE.code })
    const created = await app.request('/v1/projects', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
      },
      body: JSON.stringify({
        name: '场景保存验收',
        projectTypeId: PROJECT_TYPE_ID,
        scene,
      }),
    })
    const createdBody = await readBody(created)
    expect(created.status).toBe(201)
    expect((createdBody.data as { scene: { schemaVersion: number } }).scene.schemaVersion).toBe(3)

    const projectId = (createdBody.data as { id: string }).id
    const savedScene = {
      ...scene,
      nodes: [
        ...scene.nodes,
        {
          id: createSceneId('n'),
          type: 'mesh',
          name: '验收方块',
          parentId: null,
          transform: { position: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          geometry: {
            kind: 'primitive',
            shape: 'box',
            params: { width: 1, height: 1, depth: 1 },
          },
          materialId: Object.keys(scene.materials)[0],
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        },
      ],
    }

    const saved = await app.request(`/v1/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
        'if-match': '1',
      },
      body: JSON.stringify({ name: '场景保存验收', scene: savedScene }),
    })
    const savedBody = await readBody(saved)
    expect(saved.status).toBe(200)
    expect((savedBody.data as { revision: number }).revision).toBe(2)
    expect((savedBody.data as { scene: { nodes: unknown[] } }).scene.nodes.length).toBe(2)

    // 旧客户端只会发 v1：服务端迁移到当前写入版本（v3）后再落库，不把 v1 原样写入。
    const legacyScene = downgradeScene(savedScene)
    expect(legacyScene.ok).toBe(true)
    if (!legacyScene.ok) return
    expect(legacyScene.scene.schemaVersion).toBe(1)

    const savedLegacy = await app.request(`/v1/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
        'if-match': '2',
      },
      body: JSON.stringify({ scene: legacyScene.scene }),
    })
    const legacyBody = await readBody(savedLegacy)
    expect(savedLegacy.status).toBe(200)
    expect((legacyBody.data as { revision: number }).revision).toBe(3)
    expect((legacyBody.data as { scene: { schemaVersion: number } }).scene.schemaVersion).toBe(3)
    expect((legacyBody.data as { scene: { rendering?: unknown } }).scene.rendering).toBeDefined()

    const invalid = await app.request(`/v1/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
        'if-match': '3',
      },
      body: JSON.stringify({ scene: { schemaVersion: 1, nodes: [] } }),
    })
    const invalidBody = await readBody(invalid)
    expect(invalid.status).toBe(400)
    expect(
      Object.keys((invalidBody.data as { fields: Record<string, string> }).fields).some((key) =>
        key.startsWith('scene.'),
      ),
    ).toBe(true)
  })

  it('场景灾难性缩小时拦截，显式允许后写入覆盖前备份', async () => {
    const authStore = new MemoryAuthStore()
    const app = buildWebApp(authStore)
    const email = 'shrink@snap3d.local'

    const registered = await app.request('/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3002' },
      body: JSON.stringify({ email, password: 'Passw0rd!' }),
    })
    const registeredBody = await readBody(registered)
    const userId = (registeredBody.data?.user as { id: string }).id
    const cookie = cookieHeader(registered, ['s3d_user_session', 's3d_user_csrf'])
    const token = readCookie(registered, 's3d_user_csrf') ?? ''

    const base = createDefaultScene({ projectType: PROJECT_TYPE.code })
    const materialId = Object.keys(base.materials)[0] ?? ''
    const mesh = (index: number) => ({
      id: createSceneId('n'),
      type: 'mesh' as const,
      name: `方块 ${index}`,
      parentId: null,
      transform: { position: [index, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      geometry: {
        kind: 'primitive' as const,
        shape: 'box' as const,
        params: { width: 1, height: 1, depth: 1 },
      },
      materialId,
      visible: true,
      locked: false,
      castShadow: true,
      receiveShadow: true,
    })
    const largeScene = {
      ...base,
      nodes: [...base.nodes, ...Array.from({ length: 60 }, (_, index) => mesh(index))],
    }

    const created = await app.request('/v1/projects', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
      },
      body: JSON.stringify({
        name: '缩小保护验收',
        projectTypeId: PROJECT_TYPE_ID,
        scene: largeScene,
      }),
    })
    expect(created.status).toBe(201)
    const projectId = ((await readBody(created)).data as { id: string }).id

    const tinyScene = { ...largeScene, nodes: largeScene.nodes.slice(0, 1) }

    const blocked = await app.request(`/v1/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
        'if-match': '1',
      },
      body: JSON.stringify({ scene: tinyScene }),
    })
    const blockedBody = await readBody(blocked)
    expect(blocked.status).toBe(409)
    expect(blockedBody.code).toBe(ERROR_CODES.SCENE_SHRINK_BLOCKED)
    expect(authStore.auditLogs.some((log) => log.action === 'project.save')).toBe(false)

    const unchanged = await app.request(`/v1/projects/${projectId}`, {
      headers: { cookie },
    })
    const unchangedBody = await readBody(unchanged)
    expect((unchangedBody.data as { revision: number }).revision).toBe(1)
    expect((unchangedBody.data as { scene: { nodes: unknown[] } }).scene.nodes.length).toBe(61)

    const allowed = await app.request(`/v1/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
        'if-match': '1',
      },
      body: JSON.stringify({ scene: tinyScene, allowSceneShrink: true }),
    })
    const allowedBody = await readBody(allowed)
    expect(allowed.status).toBe(200)
    expect((allowedBody.data as { revision: number }).revision).toBe(2)
    expect((allowedBody.data as { scene: { nodes: unknown[] } }).scene.nodes.length).toBe(1)
    expect(allowed.headers.get('x-snap3d-backup-version')).toBe('1')

    const versions = await app.request(`/v1/projects/${projectId}/versions`, {
      headers: { cookie },
    })
    const versionsBody = await readBody(versions)
    const items = (versionsBody.data as { items: { label: string; nodeCount: number }[] }).items
    expect(versions.status).toBe(200)
    expect(items).toHaveLength(1)
    expect(items[0]?.label).toBe('覆盖前备份 rev 1')
    expect(items[0]?.nodeCount).toBe(61)

    const saveAudits = authStore.auditLogs.filter((log) => log.action === 'project.save')
    expect(saveAudits).toHaveLength(1)
    expect(saveAudits[0]).toMatchObject({
      actorId: userId,
      actorEmail: email,
      targetType: 'project',
      targetId: projectId,
      metadata: {
        revision: 2,
        existingNodes: 61,
        incomingNodes: 1,
        allowedShrink: true,
        backupVersion: 1,
      },
    })
  })

  it('重复邮箱注册返回 409，未登录访问项目返回 401', async () => {
    const app = buildWebApp()
    const payload = JSON.stringify({ email: 'dup@snap3d.local', password: 'Passw0rd!' })

    const first = await app.request('/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3002' },
      body: payload,
    })
    expect(first.status).toBe(201)

    const duplicate = await app.request('/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3002' },
      body: payload,
    })
    expect(duplicate.status).toBe(409)

    const anonymous = await app.request('/v1/projects')
    expect(anonymous.status).toBe(401)
  })
})

describe('A5 发布前场景预算体检', () => {
  const LIMITED_PROJECT_TYPE: ProjectTypeView = {
    ...PROJECT_TYPE,
    config: {
      ...PROJECT_TYPE.config,
      sceneLimits: { maxNodes: 500, maxTriangles: 1000, maxShadowLights: 8 },
    },
  }

  function buildBudgetApp(
    projectType: ProjectTypeView,
    featureFlags?: NonNullable<Parameters<typeof createApp>[0]>['featureFlags'],
    modelStore: ModelStore = EMPTY_MODEL_STORE,
  ): {
    app: TestApp
    projectStore: MemoryProjectStore
    contentStore: ContentStore
  } {
    const projectStore = new MemoryProjectStore()
    const contentStore = {
      findProjectTypeById: async (id: string) => (id === PROJECT_TYPE_ID ? projectType : null),
    } as unknown as ContentStore

    const app = createApp({
      store: new MemoryAuthStore(),
      sessionSecret: SECRET,
      secureCookies: false,
      modelStore,
      projectStore,
      contentStore,
      maxProjects: 5,
      featureFlags,
    })

    return { app, projectStore, contentStore }
  }

  async function registerUser(app: TestApp, email: string) {
    const response = await app.request('/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3002' },
      body: JSON.stringify({ email, password: 'Passw0rd!' }),
    })
    const body = await readBody(response)
    return {
      userId: (body.data?.user as { id: string }).id,
      cookie: cookieHeader(response, ['s3d_user_session', 's3d_user_csrf']),
      csrf: readCookie(response, 's3d_user_csrf') ?? '',
    }
  }

  function sceneWithSpheres(count: number) {
    const scene = createDefaultScene({ projectType: PROJECT_TYPE.code })
    const materialId = Object.keys(scene.materials)[0] ?? ''
    return {
      ...scene,
      nodes: [
        ...scene.nodes,
        ...Array.from({ length: count }, () => ({
          id: createSceneId('n'),
          type: 'mesh' as const,
          name: '球体',
          parentId: null,
          transform: { position: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          geometry: {
            kind: 'primitive' as const,
            shape: 'sphere',
            params: { radius: 0.5, widthSegments: 32, heightSegments: 16 },
          },
          materialId,
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        })),
      ],
    }
  }

  async function createProject(
    app: TestApp,
    auth: { cookie: string; csrf: string },
    scene: Record<string, unknown>,
  ) {
    const response = await app.request('/v1/projects', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
      },
      body: JSON.stringify({
        name: '预算体检项目',
        projectTypeId: PROJECT_TYPE_ID,
        scene,
      }),
    })
    const body = await readBody(response)
    expect(response.status).toBe(201)
    return (body.data as { id: string }).id
  }

  it('未声明能力时拒绝保存含新字段的场景（409 UPGRADE_REQUIRED）', async () => {
    const { app } = buildBudgetApp(PROJECT_TYPE)
    const auth = await registerUser(app, 'capability-gate@snap3d.local')
    const scene = sceneWithSpheres(1) as unknown as {
      nodes: Array<Record<string, unknown>>
    }
    scene.nodes[1] = {
      ...scene.nodes[1],
      modifiers: [{ id: 'mod_1', type: 'bevel', enabled: true }],
    }

    const response = await app.request('/v1/projects', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
        'accept-language': 'zh-CN',
      },
      body: JSON.stringify({
        name: '能力门槛项目',
        projectTypeId: PROJECT_TYPE_ID,
        scene,
      }),
    })
    const body = await readBody(response)

    expect(response.status).toBe(409)
    expect(body.code).toBe(40906)
    expect(body.message).toContain('场景能力')
  })

  it('声明 M2 能力后可以保存修改器/材质槽场景', async () => {
    const { app } = buildBudgetApp(PROJECT_TYPE)
    const auth = await registerUser(app, 'capability-m2@snap3d.local')
    const scene = sceneWithSpheres(2) as unknown as {
      nodes: Array<Record<string, unknown>>
      materials: Record<string, unknown>
    }
    const materialId = Object.keys(scene.materials)[0]!
    scene.nodes[1] = {
      ...scene.nodes[1],
      modifiers: [
        {
          id: 'mod_m2_bevel',
          type: 'bevel',
          enabled: true,
          amount: 0.002,
          segments: 2,
          angleLimit: 30,
          clampOverlap: true,
        },
      ],
      materialSlots: [materialId, 'mat_wood00000001'],
      groupSlots: [1],
    }
    scene.materials.mat_wood00000001 = {
      ...(Object.values(scene.materials)[0] as Record<string, unknown>),
      name: '木纹',
      projection: 'box',
    }

    const response = await app.request('/v1/projects', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
        'x-snap3d-capabilities': 'modifiers,uvProjection,materialSlots',
        'accept-language': 'zh-CN',
      },
      body: JSON.stringify({
        name: 'M2 能力项目',
        projectTypeId: PROJECT_TYPE_ID,
        scene,
      }),
    })
    const body = await readBody(response)
    expect(response.status).toBe(201)
    expect((body.data as { id?: string }).id).toBeTruthy()
  })

  it('自定义几何需要 meshEdit 能力，声明后可保存', async () => {
    const { app } = buildBudgetApp(PROJECT_TYPE)
    const auth = await registerUser(app, 'capability-m3@snap3d.local')
    const scene = sceneWithSpheres(1) as unknown as {
      nodes: Array<Record<string, unknown>>
    }
    scene.nodes[1] = {
      ...scene.nodes[1],
      geometry: {
        kind: 'custom',
        positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
        indices: [0, 1, 2],
        uvs: [0, 0, 1, 0, 0, 1],
      },
    }
    const body = JSON.stringify({
      name: 'M3 自定义几何项目',
      projectTypeId: PROJECT_TYPE_ID,
      scene,
    })
    const request = (capabilities?: string) =>
      app.request('/v1/projects', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: auth.cookie,
          'x-csrf-token': auth.csrf,
          'accept-language': 'zh-CN',
          ...(capabilities ? { 'x-snap3d-capabilities': capabilities } : {}),
        },
        body,
      })

    const blocked = await request('modifiers,uvProjection,materialSlots')
    expect(blocked.status).toBe(409)

    const accepted = await request('modifiers,uvProjection,materialSlots,meshEdit')
    expect(accepted.status).toBe(201)
  })

  it('普通场景不因缺少能力声明而被拒绝', async () => {
    const { app } = buildBudgetApp(PROJECT_TYPE)
    const auth = await registerUser(app, 'capability-baseline@snap3d.local')
    const projectId = await createProject(app, auth, sceneWithSpheres(1))
    expect(projectId).toBeTruthy()
  })

  const publish = (app: TestApp, auth: { cookie: string; csrf: string }, projectId: string) =>
    app.request(`/v1/projects/${projectId}/publish`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
        'accept-language': 'zh-CN',
      },
      body: JSON.stringify({ visibility: 'public' }),
    })

  it('未超限时发布成功并返回分享链接', async () => {
    const { app } = buildBudgetApp(LIMITED_PROJECT_TYPE)
    const auth = await registerUser(app, 'budget-ok@snap3d.local')
    const projectId = await createProject(app, auth, sceneWithSpheres(1))

    const response = await publish(app, auth, projectId)
    const body = await readBody(response)

    expect(response.status).toBe(200)
    expect((body.data as { showcaseUrl: string }).showcaseUrl).toContain('/share/')
  })

  it('导入模型三角面计入发布预算并返回 modelStats 明细', async () => {
    const modelStore = {
      projectModelCatalog: async () => ({
        models: {
          '11111111-1111-4111-8111-111111111111': { triangleCount: 500, bytes: 2048, meshCount: 1 },
        },
        files: 1,
        bytes: 2048,
      }),
    } as unknown as ModelStore
    const { app } = buildBudgetApp(LIMITED_PROJECT_TYPE, { sceneV3: true }, modelStore)
    const auth = await registerUser(app, 'budget-model@snap3d.local')
    const scene = createDefaultScene({ projectType: PROJECT_TYPE.code })
    const projectId = await createProject(app, auth, {
      ...scene,
      nodes: [
        ...scene.nodes,
        {
          id: createSceneId('n'),
          type: 'mesh',
          name: '导入模型',
          parentId: null,
          transform: { position: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          geometry: {
            kind: 'model',
            modelId: '11111111-1111-4111-8111-111111111111',
            meshKey: 'mesh_0',
          },
          materialId: null,
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        },
      ],
    })

    const response = await publish(app, auth, projectId)
    const body = await readBody(response)

    expect(response.status).toBe(200)
    expect((body.data as { modelStats: unknown }).modelStats).toEqual({
      files: 1,
      bytes: 2048,
      triangles: 500,
    })
  })

  it('模型三角面超限时 422 明细包含模型节点', async () => {
    const modelStore = {
      projectModelCatalog: async () => ({
        models: { '11111111-1111-4111-8111-111111111111': { triangleCount: 5000 } },
        files: 1,
        bytes: 4096,
      }),
    } as unknown as ModelStore
    const { app } = buildBudgetApp(LIMITED_PROJECT_TYPE, { sceneV3: true }, modelStore)
    const auth = await registerUser(app, 'budget-model-over@snap3d.local')
    const scene = createDefaultScene({ projectType: PROJECT_TYPE.code })
    const projectId = await createProject(app, auth, {
      ...scene,
      nodes: [
        ...scene.nodes,
        {
          id: createSceneId('n'),
          type: 'mesh',
          name: '高面数模型',
          parentId: null,
          transform: { position: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          geometry: {
            kind: 'model',
            modelId: '11111111-1111-4111-8111-111111111111',
            meshKey: 'mesh_0',
          },
          materialId: null,
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        },
      ],
    })

    const response = await publish(app, auth, projectId)
    const body = await readBody(response)

    expect(response.status).toBe(422)
    const budget = (
      body.data as {
        budget: {
          totals: { models: unknown }
          nodes: Array<{ shape: string; source: string; triangles: number }>
        }
      }
    ).budget
    expect(budget.totals.models).toEqual({ files: 1, bytes: 4096, triangles: 5000 })
    expect(budget.nodes).toContainEqual(
      expect.objectContaining({ shape: 'model', source: 'exact', triangles: 5000 }),
    )
  })

  it('超限返回 422 与结构化预算明细', async () => {
    const { app } = buildBudgetApp(LIMITED_PROJECT_TYPE)
    const auth = await registerUser(app, 'budget-over@snap3d.local')
    const projectId = await createProject(app, auth, sceneWithSpheres(2))

    const response = await publish(app, auth, projectId)
    const body = await readBody(response)

    expect(response.status).toBe(422)
    expect(body.code).toBe(ERROR_CODES.SCENE_BUDGET_EXCEEDED)

    const data = body.data as {
      fields: Record<string, string>
      budget: {
        totals: { triangles: number }
        violations: Array<{
          metric: string
          value: number
          limit: number | null
          nodeIds: string[]
          advice: string
          suggestion?: string
        }>
        nodes: Array<{ triangles: number }>
      }
    }

    expect(data.fields.scene).toContain('无法发布')
    expect(data.fields['scene.budget.triangles']).toContain('1000')
    expect(data.budget.totals.triangles).toBe(1920)

    const violation = data.budget.violations[0]
    expect(violation).toMatchObject({
      metric: 'triangles',
      value: 1920,
      limit: 1000,
      advice: 'reduce_triangles',
    })
    expect(violation?.nodeIds).toHaveLength(2)
    expect(violation?.suggestion).toBeTruthy()
    expect(data.budget.nodes[0]?.triangles).toBe(960)
  })

  it('场景含未知几何时在结构校验前给出 422 阻断', async () => {
    const { app, projectStore } = buildBudgetApp(LIMITED_PROJECT_TYPE)
    const auth = await registerUser(app, 'budget-unknown@snap3d.local')

    const scene = {
      ...sceneWithSpheres(0),
      nodes: [
        {
          id: createSceneId('n'),
          type: 'mesh',
          name: '未来几何',
          parentId: null,
          transform: { position: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          geometry: { kind: 'primitive', shape: 'hypercube', params: {} },
          materialId: null,
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        },
      ],
    }

    // 模拟历史数据：绕过创建接口校验直接落库
    const seeded = await projectStore.createProject(auth.userId, {
      name: '历史未知几何',
      description: null,
      projectTypeId: PROJECT_TYPE_ID,
      scene,
    } as unknown as CreateProjectBody)

    const response = await publish(app, auth, seeded.id)
    const body = await readBody(response)

    expect(response.status).toBe(422)
    expect(body.code).toBe(ERROR_CODES.SCENE_BUDGET_EXCEEDED)
    const budget = (body.data as { budget: { violations: Array<{ metric: string }> } }).budget
    expect(budget.violations.map((item) => item.metric)).toContain('unknownGeometry')
  })

  function v3Scene(): Record<string, unknown> {
    const migrated = migrateSceneV3(sceneWithSpheres(1))
    if (!migrated.ok) throw new Error(migrated.message)
    return migrated.scene
  }

  it('Q1：sceneV3 关闭时 v3 场景保存被硬门槛拒绝，项目仍保持 v2', async () => {
    const { app, projectStore } = buildBudgetApp(PROJECT_TYPE, { sceneV3: false })
    const auth = await registerUser(app, 'v3-save-off@snap3d.local')
    const projectId = await createProject(app, auth, sceneWithSpheres(0))

    const response = await app.request(`/v1/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
        'if-match': '1',
      },
      body: JSON.stringify({ scene: v3Scene() }),
    })
    const body = await readBody(response)

    expect(response.status).toBe(409)
    expect(body.code).toBe(ERROR_CODES.INVALID_STATE)

    const stored = await projectStore.findProjectForOwner(projectId, auth.userId)
    expect(stored?.revision).toBe(1)
    expect(stored?.schemaVersion).toBe(2)
    expect((stored?.scene as { schemaVersion: number }).schemaVersion).toBe(2)
  })

  it('Q1：默认写入 v3，保存 v2 入参也会升级为 v3', async () => {
    const { app, projectStore } = buildBudgetApp(PROJECT_TYPE)
    const auth = await registerUser(app, 'v3-save-on@snap3d.local')
    const projectId = await createProject(app, auth, sceneWithSpheres(1))

    const response = await app.request(`/v1/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
        'if-match': '1',
      },
      body: JSON.stringify({ scene: sceneWithSpheres(2) }),
    })
    const body = await readBody(response)

    expect(response.status).toBe(200)
    expect((body.data as { scene: { schemaVersion: number } }).scene.schemaVersion).toBe(3)

    const stored = await projectStore.findProjectForOwner(projectId, auth.userId)
    expect(stored?.schemaVersion).toBe(3)
    expect((stored?.scene as { schemaVersion: number }).schemaVersion).toBe(3)
    expect(
      (stored?.scene as { rendering: { postProcessing?: unknown } }).rendering.postProcessing,
    ).toBeDefined()
  })

  it('Q1：v3 历史快照可正常发布，版本表与项目保持同一版本', async () => {
    const { app, projectStore } = buildBudgetApp(PROJECT_TYPE)
    const auth = await registerUser(app, 'v3-publish@snap3d.local')
    const seeded = await projectStore.createProject(auth.userId, {
      name: 'v3 历史项目',
      description: null,
      projectTypeId: PROJECT_TYPE_ID,
      scene: v3Scene(),
    } as unknown as CreateProjectBody)

    const response = await publish(app, auth, seeded.id)
    expect(response.status).toBe(200)

    const versions = await projectStore.listVersions(seeded.id, { page: 1, limit: 10 })
    expect(versions.total).toBe(1)
    const version = await projectStore.findVersion(seeded.id, versions.items[0]!.id)
    expect(version?.schemaVersion).toBe(3)
    expect((version?.scene as { schemaVersion: number }).schemaVersion).toBe(3)
  })

  it('Q1：sceneV3 关闭时 v2 场景发布快照仍写 v2', async () => {
    const { app, projectStore } = buildBudgetApp(PROJECT_TYPE, { sceneV3: false })
    const auth = await registerUser(app, 'v2-publish@snap3d.local')
    const projectId = await createProject(app, auth, sceneWithSpheres(1))

    const response = await publish(app, auth, projectId)
    expect(response.status).toBe(200)

    const versions = await projectStore.listVersions(projectId, { page: 1, limit: 10 })
    expect(versions.total).toBe(1)
    const version = await projectStore.findVersion(projectId, versions.items[0]!.id)
    expect(version?.schemaVersion).toBe(2)
    expect((version?.scene as { schemaVersion: number }).schemaVersion).toBe(2)
  })

  it('Q1：关闭开关不破坏已存在的 v3 数据，只拦截新写入/发布', async () => {
    const { app, projectStore } = buildBudgetApp(PROJECT_TYPE, { sceneV3: false })
    const auth = await registerUser(app, 'v3-existing-off@snap3d.local')
    const seeded = await projectStore.createProject(auth.userId, {
      name: '已有 v3 项目',
      description: null,
      projectTypeId: PROJECT_TYPE_ID,
      scene: v3Scene(),
    } as unknown as CreateProjectBody)

    const detail = await app.request(`/v1/projects/${seeded.id}`, {
      headers: { cookie: auth.cookie },
    })
    const detailBody = await readBody(detail)
    expect(detail.status).toBe(200)
    expect((detailBody.data as { schemaVersion: number }).schemaVersion).toBe(3)
    expect((detailBody.data as { scene: { schemaVersion: number } }).scene.schemaVersion).toBe(3)

    const save = await app.request(`/v1/projects/${seeded.id}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
        'if-match': '1',
      },
      body: JSON.stringify({ scene: v3Scene() }),
    })
    expect(save.status).toBe(409)

    // 即使客户端退回 v2 入参，也不能把已有 v3 项目静默覆盖成 v2。
    const downgradeSave = await app.request(`/v1/projects/${seeded.id}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
        'if-match': '1',
      },
      body: JSON.stringify({ scene: sceneWithSpheres(1) }),
    })
    expect(downgradeSave.status).toBe(409)

    const publishResponse = await publish(app, auth, seeded.id)
    expect(publishResponse.status).toBe(409)

    const stored = await projectStore.findProjectForOwner(seeded.id, auth.userId)
    expect(stored?.revision).toBe(1)
    expect(stored?.schemaVersion).toBe(3)
    expect((stored?.scene as { schemaVersion: number }).schemaVersion).toBe(3)
  })

  it('项目类型未设置 maxTriangles 时不按面数拦截', async () => {
    const unlimited = {
      maxNodes: LIMITED_PROJECT_TYPE.config.sceneLimits.maxNodes,
      maxShadowLights: LIMITED_PROJECT_TYPE.config.sceneLimits.maxShadowLights,
    }
    const typeWithoutLimit: ProjectTypeView = {
      ...LIMITED_PROJECT_TYPE,
      config: {
        ...LIMITED_PROJECT_TYPE.config,
        sceneLimits: unlimited as ProjectTypeView['config']['sceneLimits'],
      },
    }

    const { app } = buildBudgetApp(typeWithoutLimit)
    const auth = await registerUser(app, 'budget-no-limit@snap3d.local')
    const projectId = await createProject(app, auth, sceneWithSpheres(2))

    const response = await publish(app, auth, projectId)
    expect(response.status).toBe(200)
  })

  async function publishSeeded(
    email: string,
    scene: Record<string, unknown>,
  ): Promise<{ status: number; body: JsonBody }> {
    const { app, projectStore } = buildBudgetApp(PROJECT_TYPE)
    const auth = await registerUser(app, email)
    const seeded = await projectStore.createProject(auth.userId, {
      name: '验收场景',
      description: null,
      projectTypeId: PROJECT_TYPE_ID,
      scene,
    } as unknown as CreateProjectBody)

    const response = await publish(app, auth, seeded.id)
    return { status: response.status, body: await readBody(response) }
  }

  const meshNode = (index: number, shape = 'box') => ({
    id: createSceneId('n'),
    type: 'mesh' as const,
    name: `网格 ${index}`,
    parentId: null,
    transform: { position: [index, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    geometry: {
      kind: 'primitive' as const,
      shape,
      params:
        shape === 'sphere'
          ? { radius: 0.5, widthSegments: 32, heightSegments: 16 }
          : { width: 1, height: 1, depth: 1 },
    },
    materialId: null,
    visible: true,
    locked: false,
    castShadow: true,
    receiveShadow: true,
  })

  const shadowLightNode = (index: number) => ({
    id: createSceneId('n'),
    type: 'light' as const,
    name: `灯 ${index}`,
    parentId: null,
    transform: { position: [0, 3, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    light: {
      kind: 'directional' as const,
      color: '#ffffff',
      intensity: 1,
      target: [0, 0, 0],
      castShadow: true,
    },
    visible: true,
    locked: false,
  })

  const baseNodes = () => createDefaultScene({ projectType: PROJECT_TYPE.code }).nodes

  it('2001 个节点发布被 422 阻断，并列出超出上限的节点 id', async () => {
    const { status, body } = await publishSeeded('budget-nodes@snap3d.local', {
      ...createDefaultScene({ projectType: PROJECT_TYPE.code }),
      nodes: [...baseNodes(), ...Array.from({ length: 2000 }, (_, index) => meshNode(index))],
    })

    expect(status).toBe(422)
    expect(body.code).toBe(ERROR_CODES.SCENE_BUDGET_EXCEEDED)
    const violation = (
      body.data as { budget: { violations: Array<Record<string, unknown>> } }
    ).budget.violations.find((item) => item.metric === 'nodes')
    expect(violation).toMatchObject({ value: 2001, limit: 2000 })
    expect((violation?.nodeIds as string[] | undefined)?.length).toBe(1)
  })

  it('300001 三角面发布被 422 阻断，并指出贡献最大的节点', async () => {
    const spheres = Array.from({ length: 313 }, (_, index) => meshNode(index, 'sphere'))
    const { status, body } = await publishSeeded('budget-triangles@snap3d.local', {
      ...createDefaultScene({ projectType: PROJECT_TYPE.code }),
      nodes: [...baseNodes(), ...spheres],
    })

    expect(status).toBe(422)
    expect(body.code).toBe(ERROR_CODES.SCENE_BUDGET_EXCEEDED)
    const budget = (
      body.data as {
        budget: {
          totals: { triangles: number }
          violations: Array<{ metric: string; value: number; limit: number; nodeIds: string[] }>
        }
      }
    ).budget
    expect(budget.totals.triangles).toBe(300_480)
    const violation = budget.violations.find((item) => item.metric === 'triangles')
    expect(violation).toMatchObject({ value: 300_480, limit: 300_000 })
    expect(violation?.nodeIds).toHaveLength(10)
  })

  it('2.1MB 场景按 UTF-8 计被 422 阻断', async () => {
    const scene = createDefaultScene({ projectType: PROJECT_TYPE.code })
    const materialId = Object.keys(scene.materials)[0] ?? ''
    const huge = {
      ...scene,
      materials: {
        ...scene.materials,
        [materialId]: {
          ...scene.materials[materialId],
          // 历史数据可能因 UTF-8 口径变化而超限；直接落库模拟
          map: 'textures/'.concat('长'.repeat(700_000)),
        },
      },
    }

    const { status, body } = await publishSeeded('budget-bytes@snap3d.local', huge)

    expect(status).toBe(422)
    expect(body.code).toBe(ERROR_CODES.SCENE_BUDGET_EXCEEDED)
    const violation = (
      body.data as { budget: { violations: Array<Record<string, unknown>> } }
    ).budget.violations.find((item) => item.metric === 'bytes')
    expect(violation?.value as number).toBeGreaterThan(2_000_000)
    expect(violation?.limit).toBe(2_000_000)
  })

  it('9 盏阴影灯发布被 422 阻断', async () => {
    const { status, body } = await publishSeeded('budget-lights@snap3d.local', {
      ...createDefaultScene({ projectType: PROJECT_TYPE.code }),
      nodes: [...baseNodes(), ...Array.from({ length: 9 }, (_, index) => shadowLightNode(index))],
    })

    expect(status).toBe(422)
    expect(body.code).toBe(ERROR_CODES.SCENE_BUDGET_EXCEEDED)
    const violation = (
      body.data as { budget: { violations: Array<Record<string, unknown>> } }
    ).budget.violations.find((item) => item.metric === 'shadowLights')
    expect(violation).toMatchObject({ value: 9, limit: 8 })
    expect((violation?.nodeIds as string[] | undefined)?.length).toBe(9)
  })
})

describe('A6 版本列表与恢复', () => {
  function buildVersionApp(
    projectType: ProjectTypeView = PROJECT_TYPE,
    projectCoverRemover?: (path: string) => Promise<void>,
  ) {
    const projectStore = new MemoryProjectStore()
    const contentStore = {
      findProjectTypeById: async (id: string) => (id === PROJECT_TYPE_ID ? projectType : null),
    } as unknown as ContentStore

    const app = createApp({
      store: new MemoryAuthStore(),
      sessionSecret: SECRET,
      secureCookies: false,
      modelStore: EMPTY_MODEL_STORE,
      projectStore,
      contentStore,
      maxProjects: 5,
      projectCoverRemover,
    })

    return { app, projectStore, contentStore }
  }

  async function registerUser(app: TestApp, email: string) {
    const response = await app.request('/v1/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3002' },
      body: JSON.stringify({ email, password: 'Passw0rd!' }),
    })
    const body = await readBody(response)
    return {
      userId: (body.data?.user as { id: string }).id,
      cookie: cookieHeader(response, ['s3d_user_session', 's3d_user_csrf']),
      csrf: readCookie(response, 's3d_user_csrf') ?? '',
    }
  }

  async function createProject(app: TestApp, auth: { cookie: string; csrf: string }) {
    const response = await app.request('/v1/projects', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
      },
      body: JSON.stringify({
        name: '版本恢复项目',
        projectTypeId: PROJECT_TYPE_ID,
        scene: sceneWithSpheres(1),
      }),
    })
    const body = await readBody(response)
    expect(response.status).toBe(201)
    return body.data as ProjectDetail
  }

  const publish = (app: TestApp, auth: { cookie: string; csrf: string }, projectId: string) =>
    app.request(`/v1/projects/${projectId}/publish`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
      },
      body: JSON.stringify({ visibility: 'unlisted' }),
    })

  /** A7：带封面的发布；body 原样透传，便于测试非法路径。 */
  const publishWith = (
    app: TestApp,
    auth: { cookie: string; csrf: string },
    projectId: string,
    body: Record<string, unknown>,
  ) =>
    app.request(`/v1/projects/${projectId}/publish`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
      },
      body: JSON.stringify(body),
    })

  const getVersion = (
    app: TestApp,
    auth: { cookie: string; csrf: string },
    projectId: string,
    versionId: string,
  ) =>
    app.request(`/v1/projects/${projectId}/versions/${versionId}`, {
      headers: { cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    })

  const listVersions = (
    app: TestApp,
    auth: { cookie: string; csrf: string },
    projectId: string,
    query = '',
  ) =>
    app.request(`/v1/projects/${projectId}/versions${query}`, {
      headers: { cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    })

  const restore = (
    app: TestApp,
    auth: { cookie: string; csrf: string },
    projectId: string,
    versionId: string,
    revision: string,
  ) =>
    app.request(`/v1/projects/${projectId}/versions/${versionId}/restore`, {
      method: 'POST',
      headers: {
        cookie: auth.cookie,
        'x-csrf-token': auth.csrf,
        'if-match': revision,
        'accept-language': 'zh-CN',
      },
    })

  const deleteVersion = (
    app: TestApp,
    auth: { cookie: string; csrf: string },
    projectId: string,
    versionId: string,
  ) =>
    app.request(`/v1/projects/${projectId}/versions/${versionId}`, {
      method: 'DELETE',
      headers: { cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    })

  function sceneWithSpheres(count: number) {
    const scene = createDefaultScene({ projectType: PROJECT_TYPE.code })
    const materialId = Object.keys(scene.materials)[0] ?? ''
    return {
      ...scene,
      nodes: [
        ...scene.nodes,
        ...Array.from({ length: count }, () => ({
          id: createSceneId('n'),
          type: 'mesh' as const,
          name: '球体',
          parentId: null,
          transform: { position: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          geometry: {
            kind: 'primitive' as const,
            shape: 'sphere',
            params: { radius: 0.5, widthSegments: 32, heightSegments: 16 },
          },
          materialId,
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        })),
      ],
    }
  }

  it('列表按版本号倒序分页，并返回作者、节点与面数', async () => {
    const { app } = buildVersionApp()
    const auth = await registerUser(app, 'versions-list@snap3d.local')
    const project = await createProject(app, auth)

    for (let index = 0; index < 3; index += 1) {
      expect((await publish(app, auth, project.id)).status).toBe(200)
    }

    const first = await listVersions(app, auth, project.id, '?page=1&limit=20')
    const firstBody = await readBody(first)
    expect(first.status).toBe(200)
    const page = firstBody.data as {
      items: ProjectVersionSummary[]
      pagination: { page: number; limit: number; total: number; totalPages: number }
    }
    expect(page.items.map((item) => item.version)).toEqual([3, 2, 1])
    expect(page.items[0]?.label).toBe('发布 v3')
    expect(page.items[0]?.authorName).toBeTruthy()
    expect(page.items[0]?.nodeCount).toBeGreaterThan(0)
    expect(page.items[0]?.triangleCount).toBeGreaterThanOrEqual(0)
    expect(page.pagination).toMatchObject({ page: 1, limit: 20, total: 3, totalPages: 1 })

    const second = await listVersions(app, auth, project.id, '?page=2&limit=2')
    const secondBody = await readBody(second)
    const secondPage = secondBody.data as {
      items: ProjectVersionSummary[]
      pagination: { totalPages: number }
    }
    expect(secondPage.items.map((item) => item.version)).toEqual([1])
    expect(secondPage.pagination.totalPages).toBe(2)
  })

  it('他人项目返回 403，未知项目与版本返回 404', async () => {
    const { app } = buildVersionApp()
    const owner = await registerUser(app, 'versions-owner@snap3d.local')
    const intruder = await registerUser(app, 'versions-intruder@snap3d.local')
    const project = await createProject(app, owner)
    expect((await publish(app, owner, project.id)).status).toBe(200)

    const forbiddenList = await listVersions(app, intruder, project.id)
    expect(forbiddenList.status).toBe(403)
    expect((await readBody(forbiddenList)).code).toBe(ERROR_CODES.FORBIDDEN)

    const detail = await listVersions(app, owner, project.id)
    const versionId = ((await readBody(detail)).data as { items: ProjectVersionSummary[] }).items[0]
      ?.id as string

    const forbiddenRestore = await restore(app, intruder, project.id, versionId, '1')
    expect(forbiddenRestore.status).toBe(403)

    const missingProject = await listVersions(app, owner, randomUUID())
    expect(missingProject.status).toBe(404)

    const missingVersion = await restore(app, owner, project.id, randomUUID(), '1')
    expect(missingVersion.status).toBe(404)
    expect((await readBody(missingVersion)).code).toBe(ERROR_CODES.NOT_FOUND)
  })

  it('删除历史版本：本人可删并同步列表，他人 403，未知版本 404', async () => {
    const { app } = buildVersionApp()
    const owner = await registerUser(app, 'versions-delete@snap3d.local')
    const intruder = await registerUser(app, 'versions-delete-intruder@snap3d.local')
    const project = await createProject(app, owner)
    expect((await publish(app, owner, project.id)).status).toBe(200)
    expect((await publish(app, owner, project.id)).status).toBe(200)

    const items = (
      (await readBody(await listVersions(app, owner, project.id))).data as {
        items: ProjectVersionSummary[]
      }
    ).items
    expect(items).toHaveLength(2)
    const target = items[0]!

    expect((await deleteVersion(app, intruder, project.id, target.id)).status).toBe(403)
    expect((await deleteVersion(app, owner, project.id, randomUUID())).status).toBe(404)

    expect((await deleteVersion(app, owner, project.id, target.id)).status).toBe(200)

    const remaining = (
      (await readBody(await listVersions(app, owner, project.id))).data as {
        items: ProjectVersionSummary[]
      }
    ).items
    expect(remaining.map((item) => item.version)).toEqual([1])
  })

  it('恢复到指定版本：revision+1、新增“恢复自 vN”记录且历史保留', async () => {
    const { app, projectStore } = buildVersionApp()
    const auth = await registerUser(app, 'versions-restore@snap3d.local')
    const project = await createProject(app, auth)

    const firstScene = sceneWithSpheres(1)
    projectStore.seedVersion(project.id, firstScene, '发布 v1')
    projectStore.seedVersion(project.id, sceneWithSpheres(2), '发布 v2')
    projectStore.seedVersion(project.id, sceneWithSpheres(3), '发布 v3')

    const listBody = await readBody(await listVersions(app, auth, project.id))
    const firstVersion = (listBody.data as { items: ProjectVersionSummary[] }).items.find(
      (item) => item.version === 1,
    )
    expect(firstVersion).toBeTruthy()

    const response = await restore(
      app,
      auth,
      project.id,
      firstVersion!.id,
      String(project.revision),
    )
    const body = await readBody(response)
    expect(response.status).toBe(200)

    const result = body.data as {
      project: ProjectDetail
      version: ProjectVersionSummary
    }
    expect(result.project.revision).toBe(project.revision + 1)
    expect(result.project.scene.nodes).toHaveLength(
      (firstScene as { nodes: unknown[] }).nodes.length,
    )
    expect(result.version).toMatchObject({ version: 4, label: '恢复自 v1' })

    const after = await readBody(await listVersions(app, auth, project.id))
    const afterPage = after.data as {
      items: ProjectVersionSummary[]
      pagination: { total: number }
    }
    expect(afterPage.pagination.total).toBe(4)
    expect(afterPage.items[0]?.version).toBe(4)
    expect(afterPage.items[0]?.label).toBe('恢复自 v1')
  })

  it('恢复 v1 快照时迁移到 v3 再写回', async () => {
    const { app, projectStore } = buildVersionApp()
    const auth = await registerUser(app, 'versions-v1@snap3d.local')
    const project = await createProject(app, auth)

    const legacy = downgradeScene(sceneWithSpheres(1))
    expect(legacy.ok).toBe(true)
    if (!legacy.ok) return
    const seeded = projectStore.seedVersion(project.id, legacy.scene, '历史 v1')

    const response = await restore(app, auth, project.id, seeded.id, String(project.revision))
    const body = await readBody(response)
    expect(response.status).toBe(200)

    const result = body.data as {
      project: ProjectDetail
      version: ProjectVersionSummary
    }
    expect(result.project.schemaVersion).toBe(3)
    expect((result.project.scene as { schemaVersion: number }).schemaVersion).toBe(3)
    expect(result.version.label).toBe('恢复自 v1')
  })

  it('恢复超预算快照返回 422 且不写入新版本', async () => {
    const limited: ProjectTypeView = {
      ...PROJECT_TYPE,
      config: {
        ...PROJECT_TYPE.config,
        sceneLimits: { maxNodes: 500, maxTriangles: 1000, maxShadowLights: 8 },
      },
    }
    const { app, projectStore } = buildVersionApp(limited)
    const auth = await registerUser(app, 'versions-budget@snap3d.local')
    const project = await createProject(app, auth)
    const heavy = projectStore.seedVersion(project.id, sceneWithSpheres(2), '超预算快照')

    const response = await restore(app, auth, project.id, heavy.id, String(project.revision))
    const body = await readBody(response)

    expect(response.status).toBe(422)
    expect(body.code).toBe(ERROR_CODES.SCENE_BUDGET_EXCEEDED)
    expect((body.data as { fields: Record<string, string> }).fields.scene).toContain('无法恢复')

    const after = await readBody(await listVersions(app, auth, project.id))
    expect((after.data as { pagination: { total: number } }).pagination.total).toBe(1)
  })

  it('发布写入版本封面与项目封面，列表/详情返回带版本号的 URL', async () => {
    const { app } = buildVersionApp()
    const auth = await registerUser(app, 'a7-publish@snap3d.local')
    const project = await createProject(app, auth)
    const cover = 'covers/uploads/2026-12-04/cover-a.png'

    const response = await publishWith(app, auth, project.id, {
      visibility: 'unlisted',
      thumbnailUrl: cover,
    })
    const body = await readBody(response)
    expect(response.status).toBe(200)
    expect((body.data as { project: ProjectDetail }).project.thumbnailUrl).toContain(cover)

    const listed = await readBody(await listVersions(app, auth, project.id))
    const item = (listed.data as { items: ProjectVersionSummary[] }).items[0]
    expect(item?.thumbnailUrl).toBe(`${cover}?v=1`)

    const detail = await readBody(await getVersion(app, auth, project.id, item!.id))
    expect((detail.data as ProjectVersionSummary).thumbnailUrl).toBe(`${cover}?v=1`)
  })

  it('发布未带封面时版本封面为 null，不伪造图片', async () => {
    const { app } = buildVersionApp()
    const auth = await registerUser(app, 'a7-no-cover@snap3d.local')
    const project = await createProject(app, auth)

    expect((await publish(app, auth, project.id)).status).toBe(200)
    const listed = await readBody(await listVersions(app, auth, project.id))
    expect((listed.data as { items: ProjectVersionSummary[] }).items[0]?.thumbnailUrl).toBeNull()
  })

  it('发布拒绝非本存储的封面路径', async () => {
    const { app } = buildVersionApp()
    const auth = await registerUser(app, 'a7-bad-cover@snap3d.local')
    const project = await createProject(app, auth)

    const response = await publishWith(app, auth, project.id, {
      visibility: 'unlisted',
      thumbnailUrl: 'https://evil.example/cover.png',
    })
    expect(response.status).toBe(400)
    expect((await readBody(response)).code).toBe(ERROR_CODES.VALIDATION_FAILED)
  })

  it('恢复历史版本时封面跟随该版本，而不是沿用当前封面', async () => {
    const { app, projectStore } = buildVersionApp()
    const auth = await registerUser(app, 'a7-restore-cover@snap3d.local')
    const project = await createProject(app, auth)

    const coverA = 'covers/uploads/2026-12-04/cover-a.png'
    const coverB = 'covers/uploads/2026-12-04/cover-b.png'
    const first = projectStore.seedVersion(project.id, sceneWithSpheres(1), '发布 v1', coverA)
    projectStore.seedVersion(project.id, sceneWithSpheres(2), '发布 v2', coverB)

    const response = await restore(app, auth, project.id, first.id, String(project.revision))
    const body = await readBody(response)
    expect(response.status).toBe(200)

    const result = body.data as { project: ProjectDetail; version: ProjectVersionSummary }
    expect(result.project.thumbnailUrl).toContain(coverA)
    expect(result.version.thumbnailUrl).toBe(`${coverA}?v=3`)

    const listed = await readBody(await listVersions(app, auth, project.id))
    const items = (listed.data as { items: ProjectVersionSummary[] }).items
    expect(items.find((item) => item.version === 2)?.thumbnailUrl).toBe(`${coverB}?v=2`)
    expect(items.find((item) => item.version === 3)?.thumbnailUrl).toBe(`${coverA}?v=3`)
  })

  it('恢复到无封面版本时清空项目封面，不拿当前封面冒充', async () => {
    const { app, projectStore } = buildVersionApp()
    const auth = await registerUser(app, 'a7-restore-null@snap3d.local')
    const project = await createProject(app, auth)

    expect(
      (
        await publishWith(app, auth, project.id, {
          visibility: 'unlisted',
          thumbnailUrl: 'covers/uploads/2026-12-04/cover-a.png',
        })
      ).status,
    ).toBe(200)
    const legacy = projectStore.seedVersion(project.id, sceneWithSpheres(2), '无封面快照', null)

    const response = await restore(app, auth, project.id, legacy.id, String(project.revision))
    const body = await readBody(response)
    expect(response.status).toBe(200)
    const result = body.data as { project: ProjectDetail; version: ProjectVersionSummary }
    expect(result.project.thumbnailUrl).toBeNull()
    expect(result.version.thumbnailUrl).toBeNull()
  })

  it('发布失败时删除本次上传且未被引用的项目封面', async () => {
    const removed: string[] = []
    const { app, projectStore } = buildVersionApp(PROJECT_TYPE, async (path) => {
      removed.push(path)
    })
    const auth = await registerUser(app, 'a7-compensate@snap3d.local')
    const project = await createProject(app, auth)
    await projectStore.updateProject(project.id, auth.userId, {
      scene: createDefaultScene({ projectType: PROJECT_TYPE.code }),
    })
    const cover = `covers/projects/${project.id}/uploads/2026-12-04/cover-a.webp`

    const response = await publishWith(app, auth, project.id, {
      visibility: 'unlisted',
      thumbnailUrl: cover,
    })
    expect(response.status).toBe(409)
    expect(removed).toEqual([cover])
  })

  it('发布失败时不会删除已被版本引用的封面', async () => {
    const removed: string[] = []
    const { app, projectStore } = buildVersionApp(PROJECT_TYPE, async (path) => {
      removed.push(path)
    })
    const auth = await registerUser(app, 'a7-compensate-ref@snap3d.local')
    const project = await createProject(app, auth)
    const cover = `covers/projects/${project.id}/uploads/2026-12-04/cover-a.webp`

    expect(
      (
        await publishWith(app, auth, project.id, {
          visibility: 'unlisted',
          thumbnailUrl: cover,
        })
      ).status,
    ).toBe(200)

    await projectStore.updateProject(project.id, auth.userId, {
      scene: createDefaultScene({ projectType: PROJECT_TYPE.code }),
    })
    removed.length = 0

    const response = await publishWith(app, auth, project.id, {
      visibility: 'unlisted',
      thumbnailUrl: cover,
    })
    expect(response.status).toBe(409)
    expect(removed).toEqual([])
  })

  it('封面补偿删除失败不改变发布失败的响应', async () => {
    const { app, projectStore } = buildVersionApp(PROJECT_TYPE, async () => {
      throw new Error('storage unavailable')
    })
    const auth = await registerUser(app, 'a7-compensate-fail@snap3d.local')
    const project = await createProject(app, auth)
    await projectStore.updateProject(project.id, auth.userId, {
      scene: createDefaultScene({ projectType: PROJECT_TYPE.code }),
    })
    const cover = `covers/projects/${project.id}/uploads/2026-12-04/cover-a.webp`

    const response = await publishWith(app, auth, project.id, {
      visibility: 'unlisted',
      thumbnailUrl: cover,
    })
    expect(response.status).toBe(409)
    expect((await readBody(response)).code).toBe(ERROR_CODES.INVALID_STATE)
  })

  it('If-Match 与当前 revision 不一致时返回 409', async () => {
    const { app } = buildVersionApp()
    const auth = await registerUser(app, 'versions-conflict@snap3d.local')
    const project = await createProject(app, auth)
    expect((await publish(app, auth, project.id)).status).toBe(200)

    const listBody = await readBody(await listVersions(app, auth, project.id))
    const versionId = (listBody.data as { items: ProjectVersionSummary[] }).items[0]?.id as string

    const response = await restore(app, auth, project.id, versionId, '99')
    expect(response.status).toBe(409)
    expect((await readBody(response)).code).toBe(ERROR_CODES.REVISION_MISMATCH)
  })
})
