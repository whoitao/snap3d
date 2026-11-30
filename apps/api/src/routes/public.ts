import {
  AUDIT_ACTIONS,
  ERROR_CODES,
  publicLibraryQuerySchema,
  showcaseSlugSchema,
  successResponse,
} from '@snap3d/shared'
import { Hono } from 'hono'

import { recordAudit } from '../audit'
import { fail, readClientIp, type AppContext } from '../http'
import type { AppEnv } from '../types'
import type { AuthStore } from '../auth/store'
import type { ContentStore } from '../content/store'

export interface PublicRouteOptions {
  store: ContentStore
  authStore: Pick<AuthStore, 'writeAudit'>
}

/** 公开读取接口（PRD 5.2）：无需会话，只返回启用 / 已发布内容。 */
export function createPublicRouter(options: PublicRouteOptions): Hono<AppEnv> {
  const { store, authStore } = options
  const router = new Hono<AppEnv>()

  router.get('/project-types', async (c) => {
    return c.json(successResponse({ items: await store.listPublicProjectTypes() }))
  })

  router.get('/library/assets', async (c) => {
    const parsed = publicLibraryQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    return c.json(
      successResponse({
        items: await store.listPublicAssets(parsed.data),
      }),
    )
  })

  router.get('/library/materials', async (c) => {
    const parsed = publicLibraryQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    return c.json(
      successResponse({
        items: await store.listPublicMaterials(parsed.data.projectTypeId),
      }),
    )
  })

  router.get('/library/environments', async (c) => {
    const parsed = publicLibraryQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    return c.json(
      successResponse({
        items: await store.listPublicEnvironments(parsed.data.projectTypeId),
      }),
    )
  })

  router.get('/showcase/:slug', async (c: AppContext) => {
    const parsed = showcaseSlugSchema.safeParse(c.req.param('slug'))
    if (!parsed.success) {
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const project = await store.findPublicProjectBySlug(parsed.data)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse(project))
  })

  router.get('/showcase/featured', async (c: AppContext) => {
    const items = await store.listFeaturedPublicProjects()
    return c.json(successResponse({ items }))
  })

  // 分享链接读取发布快照；撤销或过期返回 410，缺失或下架返回 404。
  router.get('/showcase/share/:token', async (c: AppContext) => {
    const token = c.req.param('token') ?? ''
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const result = await store.findPublicProjectByShareToken(token)
    if (result.status === 'revoked') {
      return fail(c, ERROR_CODES.SHARE_REVOKED, 410, '分享链接已撤销或过期')
    }
    if (result.status !== 'ok') return fail(c, ERROR_CODES.NOT_FOUND, 404)

    // 公开访问无会话：actorId 留空，用 clientIp 标识来源。
    await recordAudit(authStore, {
      actorId: null,
      action: AUDIT_ACTIONS.SHOWCASE_SHARE_VIEW,
      targetType: 'project',
      targetId: result.showcase.id,
      ip: readClientIp(c),
      userAgent: c.req.header('user-agent'),
    })

    return c.json(successResponse(result.showcase))
  })

  return router
}
