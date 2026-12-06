import {
  ADMIN_PERMISSIONS,
  AUDIT_ACTIONS,
  ERROR_CODES,
  buildPagination,
  createThumbnailJobsBodySchema,
  successResponse,
  thumbnailJobListQuerySchema,
  updateThumbnailJobBodySchema,
} from '@snap3d/shared'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'

import { recordAudit } from '../audit'
import { requireCsrf, requirePermission } from '../auth/guards'
import { fail, readClientIp, readJson, type AppContext } from '../http'
import type { AppEnv } from '../types'
import type { AuthStore } from '../auth/store'
import type { ThumbnailJobStore } from '../thumbnails/store'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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

export interface ThumbnailJobRouteOptions {
  store: ThumbnailJobStore
  auditStore?: Pick<AuthStore, 'writeAudit'>
  requireSession: MiddlewareHandler<AppEnv>
}

/** C1.6：缩略图任务队列与覆盖率；实际渲染由后台客户端领取任务后回写状态。 */
export function createThumbnailJobRouter(options: ThumbnailJobRouteOptions): Hono<AppEnv> {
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

  router.get('/thumbnail-jobs', requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ), async (c) => {
    const query = readQuery(c, thumbnailJobListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.list(query.data)
    return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
  })

  router.post('/thumbnail-jobs', requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE), async (c) => {
    const body = await readJson(c, createThumbnailJobsBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    const created = await store.enqueue(body.data, c.get('user').id)
    if (options.auditStore) {
      await recordAudit(options.auditStore, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.ASSET_UPDATE,
        targetType: 'thumbnail_job',
        targetId: created[0]?.id ?? body.data.entityType,
        metadata: {
          entityType: body.data.entityType,
          requested: body.data.ids.length,
          created: created.length,
        },
      })
    }

    return c.json(
      successResponse({ items: created, skipped: body.data.ids.length - created.length }),
      201,
    )
  })

  router.patch(
    '/thumbnail-jobs/:id',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const id = c.req.param('id') ?? ''
      if (!UUID_PATTERN.test(id)) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')
      }

      const body = await readJson(c, updateThumbnailJobBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      const updated = await store.update(id, body.data)
      if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      return c.json(successResponse(updated))
    },
  )

  router.get('/library/coverage', requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ), async (c) =>
    c.json(successResponse(await store.coverage())),
  )

  return router
}
