import type {
  AdminUser,
  AuditLogView,
  CreateApiKeyBody,
  ApiKeyView,
  RoleView,
} from '@snap3d/shared'
import { toAdminPermissions } from '@snap3d/shared'
import type { Database } from '@snap3d/db'
import { apiKeys, auditLogs, roles, users } from '@snap3d/db'
import { and, desc, eq, gt, ilike, isNull, ne, or, sql } from 'drizzle-orm'

/** 登录查询结果：在管理员资料基础上额外返回密码哈希。 */
export interface LoginAccount extends AdminUser {
  passwordHash: string
}

export interface AuthUserPatch {
  username?: string
  displayName?: string
  avatarUrl?: string | null
  roleCode?: string
  preferredLocale?: string
  isActive?: boolean
}

export interface CreateAuthUserInput {
  email: string
  username: string
  displayName: string
  passwordHash: string
  roleCode: string
  preferredLocale: string
  isActive: boolean
}

export interface ListUsersParams {
  page: number
  limit: number
  q?: string
  role?: string
  status: 'all' | 'active' | 'inactive'
}

export interface RolePatch {
  name?: string
  description?: string | null
  permissions?: string[]
  maxProjects?: number | null
}

export interface AuditEntry {
  actorId?: string | null
  actorEmail?: string | null
  action: string
  targetType?: string | null
  targetId?: string | null
  ip?: string | null
  userAgent?: string | null
  requestId?: string | null
  metadata?: Record<string, unknown>
}

export interface ListAuditParams {
  page: number
  limit: number
  action?: string
  actorId?: string
}

export interface PageResult<T> {
  items: T[]
  total: number
}

/**
 * 认证与后台管理所需的数据访问接口。
 * API 路由只依赖该接口，测试可注入内存实现，无需连接真实 Supabase。
 */
export interface AuthStore {
  findUserForLogin(identifier: string): Promise<LoginAccount | null>
  findUserById(id: string): Promise<AdminUser | null>
  touchLastLogin(id: string): Promise<void>
  listUsers(params: ListUsersParams): Promise<PageResult<AdminUser>>
  findUserByEmail(email: string): Promise<{ id: string } | null>
  findUserByUsername(username: string): Promise<{ id: string } | null>
  createUser(input: CreateAuthUserInput): Promise<AdminUser>
  updateUser(id: string, patch: AuthUserPatch): Promise<AdminUser | null>
  updatePassword(id: string, passwordHash: string): Promise<void>
  countActiveSuperAdmins(excludeId?: string): Promise<number>
  listRoles(): Promise<RoleView[]>
  findRoleByCode(code: string): Promise<RoleView | null>
  updateRole(code: string, patch: RolePatch): Promise<RoleView | null>
  writeAudit(entry: AuditEntry): Promise<void>
  listAuditLogs(params: ListAuditParams): Promise<PageResult<AuditLogView>>

  // API Key 管理（M8）
  countActiveApiKeys(userId: string): Promise<number>
  createApiKey(userId: string, body: CreateApiKeyBody, keyHash: string): Promise<ApiKeyView>
  listApiKeys(userId: string): Promise<ApiKeyView[]>
  revokeApiKey(userId: string, id: string): Promise<boolean>
  /** Bearer token 认证使用：按 hash 查找并返回密钥元信息。 */
  findApiKeyByHash(keyHash: string): Promise<{
    id: string
    userId: string
    scopes: string[]
    revokedAt: Date | null
    expiresAt: Date | null
  } | null>
  touchApiKeyLastUsed(id: string): Promise<void>
}

type UserRow = {
  id: string
  email: string
  username: string
  displayName: string
  avatarUrl: string | null
  roleCode: string
  roleName: string
  permissions: string[]
  maxProjects: number | null
  preferredLocale: string
  isActive: boolean
  lastLoginAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const userColumns = {
  id: users.id,
  email: users.email,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
  roleCode: users.roleCode,
  roleName: roles.name,
  permissions: roles.permissions,
  maxProjects: roles.maxProjects,
  preferredLocale: users.preferredLocale,
  isActive: users.isActive,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
}

function toAdminUser(row: UserRow): AdminUser {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    roleCode: row.roleCode,
    roleName: row.roleName,
    permissions: toAdminPermissions(row.permissions),
    maxProjects: row.maxProjects,
    preferredLocale: row.preferredLocale,
    isActive: row.isActive,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toRoleView(row: typeof roles.$inferSelect): RoleView {
  return {
    code: row.code,
    name: row.name,
    description: row.description,
    permissions: toAdminPermissions(row.permissions),
    maxProjects: row.maxProjects,
    isSystem: row.isSystem,
    sortOrder: row.sortOrder,
  }
}

function toApiKeyView(row: {
  id: string
  name: string
  prefix: string
  scopes: string[] | null
  lastUsedAt: Date | null
  expiresAt: Date | null
  revokedAt: Date | null
  createdAt: Date
}): ApiKeyView {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: (row.scopes ?? []) as ApiKeyView['scopes'],
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

/** 默认实现：通过 Drizzle 访问 Postgres；连接在方法调用时才建立。 */
export function createDrizzleAuthStore(getDb: () => Database): AuthStore {
  const normalize = (value: string) => value.trim().toLowerCase()

  async function findUserById(id: string): Promise<AdminUser | null> {
    const [row] = await getDb()
      .select(userColumns)
      .from(users)
      .innerJoin(roles, eq(users.roleCode, roles.code))
      .where(eq(users.id, id))
      .limit(1)

    return row ? toAdminUser(row) : null
  }

  return {
    async findUserForLogin(identifier) {
      const normalized = normalize(identifier)
      const [row] = await getDb()
        .select({ ...userColumns, passwordHash: users.passwordHash })
        .from(users)
        .innerJoin(roles, eq(users.roleCode, roles.code))
        .where(
          or(
            eq(sql`lower(${users.email})`, normalized),
            eq(sql`lower(${users.username})`, normalized),
          ),
        )
        .limit(1)

      if (!row) return null

      return { ...toAdminUser(row), passwordHash: row.passwordHash }
    },

    findUserById,

    async touchLastLogin(id) {
      await getDb().update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, id))
    },

    async listUsers({ page, limit, q, role, status }) {
      const conditions = []

      if (q) {
        const pattern = `%${q}%`
        conditions.push(
          or(
            ilike(users.email, pattern),
            ilike(users.username, pattern),
            ilike(users.displayName, pattern),
          ),
        )
      }
      if (role) conditions.push(eq(users.roleCode, role))
      if (status === 'active') conditions.push(eq(users.isActive, true))
      if (status === 'inactive') conditions.push(eq(users.isActive, false))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select(userColumns)
          .from(users)
          .innerJoin(roles, eq(users.roleCode, roles.code))
          .where(where)
          .orderBy(desc(users.createdAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(users)
          .where(where),
      ])

      return {
        items: rows.map(toAdminUser),
        total: totalRows[0]?.value ?? 0,
      }
    },

    async findUserByEmail(email) {
      const [row] = await getDb()
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`lower(${users.email})`, normalize(email)))
        .limit(1)
      return row ?? null
    },

    async findUserByUsername(username) {
      const [row] = await getDb()
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`lower(${users.username})`, normalize(username)))
        .limit(1)
      return row ?? null
    },

    async createUser(input) {
      const [inserted] = await getDb().insert(users).values(input).returning({ id: users.id })

      if (!inserted) throw new Error('failed to create user')

      const created = await findUserById(inserted.id)
      if (!created) throw new Error('created user not found')
      return created
    },

    async updateUser(id, patch) {
      const set: Partial<typeof users.$inferInsert> = { updatedAt: new Date() }

      if (patch.username !== undefined) set.username = patch.username
      if (patch.displayName !== undefined) set.displayName = patch.displayName
      if (patch.avatarUrl !== undefined) set.avatarUrl = patch.avatarUrl
      if (patch.roleCode !== undefined) set.roleCode = patch.roleCode
      if (patch.preferredLocale !== undefined) set.preferredLocale = patch.preferredLocale
      if (patch.isActive !== undefined) set.isActive = patch.isActive

      await getDb().update(users).set(set).where(eq(users.id, id))
      return findUserById(id)
    },

    async updatePassword(id, passwordHash) {
      await getDb()
        .update(users)
        .set({ passwordHash, updatedAt: new Date() })
        .where(eq(users.id, id))
    },

    async countActiveSuperAdmins(excludeId) {
      const conditions = [eq(users.roleCode, 'super_admin'), eq(users.isActive, true)]
      if (excludeId) conditions.push(ne(users.id, excludeId))

      const [row] = await getDb()
        .select({ value: sql<number>`count(*)::int` })
        .from(users)
        .where(and(...conditions))

      return row?.value ?? 0
    },

    async listRoles() {
      const rows = await getDb().select().from(roles).orderBy(roles.sortOrder, roles.code)
      return rows.map(toRoleView)
    },

    async findRoleByCode(code) {
      const [row] = await getDb().select().from(roles).where(eq(roles.code, code)).limit(1)
      return row ? toRoleView(row) : null
    },

    async updateRole(code, patch) {
      const set: Partial<typeof roles.$inferInsert> = { updatedAt: new Date() }

      if (patch.name !== undefined) set.name = patch.name
      if (patch.description !== undefined) set.description = patch.description
      if (patch.permissions !== undefined) set.permissions = patch.permissions
      if (patch.maxProjects !== undefined) set.maxProjects = patch.maxProjects

      await getDb().update(roles).set(set).where(eq(roles.code, code))

      const [row] = await getDb().select().from(roles).where(eq(roles.code, code)).limit(1)
      return row ? toRoleView(row) : null
    },

    async writeAudit(entry) {
      await getDb()
        .insert(auditLogs)
        .values({
          actorId: entry.actorId ?? null,
          actorEmail: entry.actorEmail ?? null,
          action: entry.action,
          targetType: entry.targetType ?? null,
          targetId: entry.targetId ?? null,
          ip: entry.ip ?? null,
          userAgent: entry.userAgent ?? null,
          requestId: entry.requestId ?? null,
          metadata: entry.metadata ?? {},
        })
    },

    async listAuditLogs({ page, limit, action, actorId }) {
      const conditions = []
      if (action) conditions.push(eq(auditLogs.action, action))
      if (actorId) conditions.push(eq(auditLogs.actorId, actorId))

      const where = conditions.length > 0 ? and(...conditions) : undefined
      const db = getDb()

      const [rows, totalRows] = await Promise.all([
        db
          .select()
          .from(auditLogs)
          .where(where)
          .orderBy(desc(auditLogs.createdAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(auditLogs)
          .where(where),
      ])

      return {
        items: rows.map((row) => ({
          id: row.id,
          actorId: row.actorId,
          actorEmail: row.actorEmail,
          action: row.action,
          targetType: row.targetType,
          targetId: row.targetId,
          ip: row.ip,
          requestId: row.requestId,
          metadata: (row.metadata ?? {}) as Record<string, unknown>,
          createdAt: row.createdAt.toISOString(),
        })),
        total: totalRows[0]?.value ?? 0,
      }
    },

    async countActiveApiKeys(userId) {
      const now = new Date()
      const [row] = await getDb()
        .select({ value: sql<number>`count(*)::int` })
        .from(apiKeys)
        .where(
          and(
            eq(apiKeys.userId, userId),
            isNull(apiKeys.revokedAt),
            or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, now)),
          ),
        )
      return row?.value ?? 0
    },

    async createApiKey(userId, body, keyHash) {
      const expiresAt = body.expiresInDays
        ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
        : null
      const [row] = await getDb()
        .insert(apiKeys)
        .values({
          userId,
          name: body.name,
          prefix: body.prefix,
          keyHash,
          scopes: body.scopes,
          expiresAt,
        })
        .returning()
      return toApiKeyView(row)
    },

    async listApiKeys(userId) {
      const rows = await getDb()
        .select()
        .from(apiKeys)
        .where(eq(apiKeys.userId, userId))
        .orderBy(desc(apiKeys.createdAt))
      return rows.map(toApiKeyView)
    },

    async revokeApiKey(userId, id) {
      const [result] = await getDb()
        .update(apiKeys)
        .set({ revokedAt: new Date() })
        .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
        .returning({ id: apiKeys.id })
      return Boolean(result)
    },

    async findApiKeyByHash(keyHash) {
      const [row] = await getDb()
        .select({
          id: apiKeys.id,
          userId: apiKeys.userId,
          scopes: apiKeys.scopes,
          revokedAt: apiKeys.revokedAt,
          expiresAt: apiKeys.expiresAt,
        })
        .from(apiKeys)
        .where(eq(apiKeys.keyHash, keyHash))
        .limit(1)
      return row ?? null
    },

    async touchApiKeyLastUsed(id) {
      await getDb().update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, id))
    },
  }
}
