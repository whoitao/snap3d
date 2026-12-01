import {
  ADMIN_PERMISSIONS,
  AUDIT_ACTIONS,
  ERROR_CODES,
  createLanguageBodySchema,
  successResponse,
  updateLanguageBodySchema,
} from '@snap3d/shared'
import { Hono, type MiddlewareHandler } from 'hono'

import { recordAudit } from '../audit'
import { requireCsrf, requirePermission } from '../auth/guards'
import type { ContentStore } from '../content/store'
import { fail, readClientIp, readJson, type AppContext } from '../http'
import type { AppEnv } from '../types'

export interface LanguageRouteOptions {
  store: ContentStore
  requireSession: MiddlewareHandler<AppEnv>
}

function pgErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}

/** 语言维度管理：列表、新增、编辑、设默认与删除。 */
export function createLanguageRouter(options: LanguageRouteOptions): Hono<AppEnv> {
  const { store } = options
  const router = new Hono<AppEnv>()

  router.use('*', options.requireSession, requireCsrf())

  const auditContext = (c: AppContext) => ({
    actorId: c.get('user').id,
    actorEmail: c.get('user').email,
    ip: readClientIp(c),
    userAgent: c.req.header('user-agent') ?? null,
    requestId: c.get('requestId'),
  })

  router.get('/languages', requirePermission(ADMIN_PERMISSIONS.SETTINGS_READ), async (c) =>
    c.json(successResponse({ items: await store.listLanguages() })),
  )

  router.post('/languages', requirePermission(ADMIN_PERMISSIONS.SETTINGS_WRITE), async (c) => {
    const body = await readJson(c, createLanguageBodySchema)
    if (body.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message)

    try {
      const created = await store.createLanguage(body.data)
      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.LANGUAGE_CREATE,
        targetType: 'language',
        targetId: created.code,
        metadata: { nativeName: created.nativeName },
      })
      return c.json(successResponse(created), 201)
    } catch (error) {
      if (pgErrorCode(error) === '23505') {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '语言代码已存在', {
          code: '语言代码已存在',
        })
      }
      throw error
    }
  })

  router.patch(
    '/languages/:code',
    requirePermission(ADMIN_PERMISSIONS.SETTINGS_WRITE),
    async (c) => {
      const code = c.req.param('code') ?? ''
      const body = await readJson(c, updateLanguageBodySchema)
      if (body.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message)

      const items = await store.listLanguages()
      const target = items.find((item) => item.code === code)
      if (!target) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      // 默认语言必须保持启用，否则站点会失去默认语言。
      if (body.data.isEnabled === false && target.isDefault) {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '默认语言不可停用')
      }

      const updated = await store.updateLanguage(code, body.data)
      if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.LANGUAGE_UPDATE,
        targetType: 'language',
        targetId: code,
        metadata: { fields: Object.keys(body.data) },
      })

      return c.json(successResponse(updated))
    },
  )

  router.post(
    '/languages/:code/default',
    requirePermission(ADMIN_PERMISSIONS.SETTINGS_WRITE),
    async (c) => {
      const code = c.req.param('code') ?? ''
      const updated = await store.setDefaultLanguage(code)
      if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.LANGUAGE_SET_DEFAULT,
        targetType: 'language',
        targetId: code,
      })

      return c.json(successResponse(updated))
    },
  )

  router.delete(
    '/languages/:code',
    requirePermission(ADMIN_PERMISSIONS.SETTINGS_WRITE),
    async (c) => {
      const code = c.req.param('code') ?? ''
      let status: Awaited<ReturnType<typeof store.deleteLanguage>>
      try {
        status = await store.deleteLanguage(code)
      } catch (error) {
        // 翻译表 locale 外键为 RESTRICT：被翻译引用的语言不能删除。
        if (pgErrorCode(error) === '23503') {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '语言已被内容翻译引用，无法删除', {
            code: '语言已被内容翻译引用，无法删除',
          })
        }
        throw error
      }

      if (status === 'not_found') return fail(c, ERROR_CODES.NOT_FOUND, 404)
      if (status === 'default') return fail(c, ERROR_CODES.INVALID_STATE, 409, '默认语言不可删除')

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.LANGUAGE_DELETE,
        targetType: 'language',
        targetId: code,
      })

      return c.json(successResponse(null))
    },
  )

  return router
}
