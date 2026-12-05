import {
  ADMIN_PERMISSIONS,
  AUDIT_ACTIONS,
  ERROR_CODES,
  SUPER_ADMIN_PERMISSIONS,
  adminModelListQuerySchema,
  adminProjectListQuerySchema,
  adminUserListQuerySchema,
  auditLogListQuerySchema,
  buildPagination,
  createUserBodySchema,
  resetUserPasswordBodySchema,
  successResponse,
  updateFeaturedProjectBodySchema,
  updateRoleBodySchema,
  updateUserBodySchema,
} from '@snap3d/shared'
import { hashPassword } from '@snap3d/db'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'

import { recordAudit } from '../audit'
import { requireCsrf, requirePermission } from '../auth/guards'
import type { AuthStore } from '../auth/store'
import { resolveContentLocale } from '../content/locale'
import type { ContentStore } from '../content/store'
import { fail, readClientIp, readJson, type AppContext } from '../http'
import type { ModelStore } from '../models/store'
import type { AppEnv } from '../types'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface AdminRouteOptions {
  store: AuthStore
  contentStore: ContentStore
  modelStore: ModelStore
  requireSession: MiddlewareHandler<AppEnv>
}

function readQuery<T>(
  c: AppContext,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; message: string } {
  const parsed = schema.safeParse(c.req.query())
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, message: issue?.message ?? '查询参数不合法' }
  }
  return { ok: true, data: parsed.data }
}

function pgErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}

export function createAdminRouter(options: AdminRouteOptions): Hono<AppEnv> {
  const { store, contentStore, modelStore } = options
  const router = new Hono<AppEnv>()

  router.use('*', options.requireSession, requireCsrf())

  const auditContext = (c: AppContext) => ({
    actorId: c.get('user').id,
    actorEmail: c.get('user').email,
    ip: readClientIp(c),
    userAgent: c.req.header('user-agent') ?? null,
    requestId: c.get('requestId'),
  })

  // —— 用户 ——
  router.get('/users', requirePermission(ADMIN_PERMISSIONS.USERS_READ), async (c) => {
    const query = readQuery(c, adminUserListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listUsers(query.data)

    return c.json(
      successResponse({
        items,
        pagination: buildPagination(page, limit, total),
      }),
    )
  })

  router.post('/users', requirePermission(ADMIN_PERMISSIONS.USERS_WRITE), async (c) => {
    const body = await readJson(c, createUserBodySchema)
    if (body.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message)

    const role = await store.findRoleByCode(body.data.roleCode)
    if (!role) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '角色不存在', {
        roleCode: '角色不存在',
      })
    }

    if (await store.findUserByEmail(body.data.email)) {
      return fail(c, ERROR_CODES.INVALID_STATE, 409, '邮箱已存在', { email: '邮箱已存在' })
    }
    if (await store.findUserByUsername(body.data.username)) {
      return fail(c, ERROR_CODES.INVALID_STATE, 409, '用户名已存在', {
        username: '用户名已存在',
      })
    }

    try {
      const created = await store.createUser({
        email: body.data.email,
        username: body.data.username,
        displayName: body.data.displayName,
        passwordHash: await hashPassword(body.data.password),
        roleCode: body.data.roleCode,
        preferredLocale: body.data.preferredLocale,
        isActive: body.data.isActive,
      })

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.USER_CREATE,
        targetType: 'user',
        targetId: created.id,
        metadata: { email: created.email, roleCode: created.roleCode },
      })

      return c.json(successResponse(created), 201)
    } catch (error) {
      if (pgErrorCode(error) === '23505') {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '邮箱或用户名已被使用')
      }
      console.error('[snap3d-api] create user failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }
  })

  router.patch('/users/:id', requirePermission(ADMIN_PERMISSIONS.USERS_WRITE), async (c) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_PATTERN.test(id)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')
    }

    const existing = await store.findUserById(id)
    if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const body = await readJson(c, updateUserBodySchema)
    if (body.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message)
    const patch = body.data

    if (id === c.get('user').id && patch.isActive === false) {
      return fail(c, ERROR_CODES.INVALID_STATE, 409, '不能停用当前登录的账号')
    }

    if (patch.username) {
      const duplicate = await store.findUserByUsername(patch.username)
      if (duplicate && duplicate.id !== id) {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '用户名已存在', {
          username: '用户名已存在',
        })
      }
    }

    if (patch.roleCode) {
      const role = await store.findRoleByCode(patch.roleCode)
      if (!role) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '角色不存在', {
          roleCode: '角色不存在',
        })
      }
    }

    const nextRole = patch.roleCode ?? existing.roleCode
    const nextActive = patch.isActive ?? existing.isActive
    if (existing.roleCode === 'super_admin' && (nextRole !== 'super_admin' || !nextActive)) {
      if ((await store.countActiveSuperAdmins(id)) === 0) {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '至少保留一个启用的超级管理员')
      }
    }

    try {
      const updated = await store.updateUser(id, patch)
      if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.USER_UPDATE,
        targetType: 'user',
        targetId: id,
        metadata: { fields: Object.keys(patch), roleCode: updated.roleCode },
      })

      return c.json(successResponse(updated))
    } catch (error) {
      if (pgErrorCode(error) === '23505') {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '用户名已存在')
      }
      console.error('[snap3d-api] update user failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }
  })

  router.put('/users/:id/password', requirePermission(ADMIN_PERMISSIONS.USERS_WRITE), async (c) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_PATTERN.test(id)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')
    }

    const existing = await store.findUserById(id)
    if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const body = await readJson(c, resetUserPasswordBodySchema)
    if (body.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message)

    await store.updatePassword(id, await hashPassword(body.data.password))

    await recordAudit(store, {
      ...auditContext(c),
      action: AUDIT_ACTIONS.USER_PASSWORD_RESET,
      targetType: 'user',
      targetId: id,
      metadata: { email: existing.email },
    })

    return c.json(successResponse(null))
  })

  // —— 角色 ——
  router.get('/roles', requirePermission(ADMIN_PERMISSIONS.ROLES_READ), async (c) => {
    return c.json(successResponse({ items: await store.listRoles() }))
  })

  router.patch('/roles/:code', requirePermission(ADMIN_PERMISSIONS.ROLES_WRITE), async (c) => {
    const code = c.req.param('code') ?? ''
    const existing = await store.findRoleByCode(code)
    if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const body = await readJson(c, updateRoleBodySchema)
    if (body.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message)

    if (code === 'super_admin' && body.data.permissions) {
      const complete = SUPER_ADMIN_PERMISSIONS.every((permission) =>
        body.data.permissions?.includes(permission),
      )
      if (!complete) {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '超级管理员必须保留全部权限')
      }
    }

    const updated = await store.updateRole(code, body.data)
    if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    await recordAudit(store, {
      ...auditContext(c),
      action: AUDIT_ACTIONS.ROLE_UPDATE,
      targetType: 'role',
      targetId: code,
      metadata: {
        fields: Object.keys(body.data),
        permissionCount: updated.permissions.length,
      },
    })

    return c.json(successResponse(updated))
  })

  // —— 审计日志：M2 复用 settings:read，P1 再拆分独立权限 ——
  router.get('/audit-logs', requirePermission(ADMIN_PERMISSIONS.SETTINGS_READ), async (c) => {
    const query = readQuery(c, auditLogListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listAuditLogs(query.data)

    return c.json(
      successResponse({
        items,
        pagination: buildPagination(page, limit, total),
      }),
    )
  })

  // —— 导入模型台账（只读） ——
  router.get('/models', requirePermission(ADMIN_PERMISSIONS.PROJECTS_READ_ALL), async (c) => {
    const query = readQuery(c, adminModelListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await modelStore.listAdminModels(query.data)

    return c.json(
      successResponse({
        items,
        pagination: buildPagination(page, limit, total),
      }),
    )
  })

  // —— 项目治理 M8 ——
  router.get('/projects', requirePermission(ADMIN_PERMISSIONS.PROJECTS_READ_ALL), async (c) => {
    const query = readQuery(c, adminProjectListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const languages = await contentStore.listLanguages()
    const locale = resolveContentLocale(
      c.req.query('locale'),
      c.req.header('accept-language'),
      languages,
    )
    const { items, total } = await contentStore.listProjects(query.data, locale)

    return c.json(
      successResponse({
        items,
        pagination: buildPagination(page, limit, total),
      }),
    )
  })

  router.get('/projects/:id', requirePermission(ADMIN_PERMISSIONS.PROJECTS_READ_ALL), async (c) => {
    const id = c.req.param('id')
    if (!id || !UUID_PATTERN.test(id)) return fail(c, ERROR_CODES.NOT_FOUND, 404)
    const project = await contentStore.findProjectById(id)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)
    return c.json(successResponse(project))
  })

  router.post(
    '/projects/:id/unpublish',
    requirePermission(ADMIN_PERMISSIONS.PROJECTS_MODERATE),
    async (c) => {
      const id = c.req.param('id')
      if (!id || !UUID_PATTERN.test(id)) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const project = await contentStore.unpublishProject(id)
      if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.PROJECT_UNPUBLISH,
        targetType: 'project',
        targetId: id,
        metadata: { name: project.name },
      })
      return c.json(successResponse(project))
    },
  )

  router.patch(
    '/projects/:id/featured',
    requirePermission(ADMIN_PERMISSIONS.PROJECTS_MODERATE),
    async (c) => {
      const id = c.req.param('id')
      if (!id || !UUID_PATTERN.test(id)) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateFeaturedProjectBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      const project = await contentStore.updateFeaturedProject(id, body.data)
      if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.PROJECT_FEATURE,
        targetType: 'project',
        targetId: id,
        metadata: {
          featured: body.data.featured,
          featuredSort: body.data.featuredSort,
        },
      })
      return c.json(successResponse(project))
    },
  )

  router.get(
    '/stats/showcase',
    requirePermission(ADMIN_PERMISSIONS.PROJECTS_READ_ALL),
    async (c) => {
      return c.json(successResponse(await contentStore.getShowcaseStats()))
    },
  )

  return router
}
