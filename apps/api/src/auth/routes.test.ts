import {
  ADMIN_PERMISSIONS,
  DEFAULT_PROJECT_TYPE_CONFIG,
  EMPTY_PROJECT_SCENE,
  SUPER_ADMIN_PERMISSIONS,
  type AdminUser,
  type AuditLogView,
  type CreateProjectBody,
  type ProjectDetail,
  type ProjectListQuery,
  type ProjectShareView,
  type ProjectTypeView,
  type RoleView,
} from '@snap3d/shared'
import { hashPassword } from '@snap3d/db'
import { createDefaultScene, createSceneId } from '@snap3d/scene'
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'

import type { ContentStore } from '../content/store'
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

  async softDeleteProject(id: string, ownerId: string) {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return false
    this.projects.delete(id)
    return true
  }

  async publishProject(id: string, ownerId: string, visibility: 'unlisted' | 'public') {
    const project = await this.findProjectForOwner(id, ownerId)
    if (!project) return { ok: false, reason: 'not_found' } as const
    project.status = 'published'
    project.visibility = visibility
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
}

describe('M5 注册与项目接口', () => {
  const contentStore = {
    findProjectTypeById: async (id: string) => (id === PROJECT_TYPE_ID ? PROJECT_TYPE : null),
  } as unknown as ContentStore

  function buildWebApp() {
    return createApp({
      store: new MemoryAuthStore(),
      sessionSecret: SECRET,
      secureCookies: false,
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

  it('保存 Scene v1 时校验结构、项目类型与 If-Match', async () => {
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
    expect((createdBody.data as { scene: { schemaVersion: number } }).scene.schemaVersion).toBe(1)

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

    const invalid = await app.request(`/v1/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
        'if-match': '2',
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
