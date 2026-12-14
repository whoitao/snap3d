import {
  AUDIT_ACTIONS,
  ERROR_CODES,
  publicLibraryQuerySchema,
  publicSceneTemplateQuerySchema,
  showcaseSlugSchema,
  successResponse,
} from '@snap3d/shared'
import { Hono } from 'hono'

import { recordAudit } from '../audit'
import { fail, readClientIp, type AppContext } from '../http'
import type { AppEnv } from '../types'
import type { AuthStore } from '../auth/store'
import type { ContentStore } from '../content/store'
import { resolveContentLocale } from '../content/locale'

export interface PublicRouteOptions {
  store: ContentStore
  authStore: Pick<AuthStore, 'writeAudit'>
}

/** 公开读取接口（PRD 5.2）：无需会话，只返回启用 / 已发布内容。 */
export function createPublicRouter(options: PublicRouteOptions): Hono<AppEnv> {
  const { store, authStore } = options
  const router = new Hono<AppEnv>()

  async function readLocale(c: AppContext, requested: string | undefined) {
    const languages = await store.listLanguages()
    return {
      locale: resolveContentLocale(requested, c.req.header('accept-language'), languages),
      languages,
    }
  }

  router.get('/languages', async (c) => {
    const languages = await store.listLanguages()
    return c.json(successResponse({ items: languages.filter((language) => language.isEnabled) }))
  })

  router.get('/project-types', async (c) => {
    const parsed = publicLibraryQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    const { locale } = await readLocale(c, parsed.data.locale)
    return c.json(successResponse({ items: await store.listPublicProjectTypes(locale), locale }))
  })

  router.get('/library/assets', async (c) => {
    const parsed = publicLibraryQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    const { locale } = await readLocale(c, parsed.data.locale)
    return c.json(
      successResponse({
        items: await store.listPublicAssets(parsed.data, locale),
        locale,
      }),
    )
  })

  router.get('/library/materials', async (c) => {
    const parsed = publicLibraryQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    const { locale } = await readLocale(c, parsed.data.locale)
    return c.json(
      successResponse({
        items: await store.listPublicMaterials(parsed.data.projectTypeId, locale, parsed.data.q),
        locale,
      }),
    )
  })

  router.get('/library/environments', async (c) => {
    const parsed = publicLibraryQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    const { locale } = await readLocale(c, parsed.data.locale)
    return c.json(
      successResponse({
        items: await store.listPublicEnvironments(parsed.data.projectTypeId, locale, parsed.data.q),
        locale,
      }),
    )
  })

  router.get('/library/lights', async (c) => {
    const parsed = publicLibraryQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    const { locale } = await readLocale(c, parsed.data.locale)
    return c.json(
      successResponse({
        items: await store.listPublicLights(parsed.data.projectTypeId, locale, parsed.data.q),
        locale,
      }),
    )
  })

  router.get('/templates', async (c) => {
    const parsed = publicSceneTemplateQuerySchema.safeParse(c.req.query())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    const { locale } = await readLocale(c, parsed.data.locale)
    return c.json(
      successResponse({
        items: await store.listPublicSceneTemplates(parsed.data, locale),
        locale,
      }),
    )
  })

  router.get('/showcase/:slug', async (c: AppContext) => {
    const parsed = showcaseSlugSchema.safeParse(c.req.param('slug'))
    if (!parsed.success) {
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const { locale } = await readLocale(c, c.req.query('locale'))
    const project = await store.findPublicProjectBySlug(parsed.data, locale)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse(project))
  })

  router.get('/showcase/featured', async (c: AppContext) => {
    const items = await store.listFeaturedPublicProjects()
    return c.json(successResponse({ items }))
  })

  // 供页面代理在渲染前判断真实 HTTP 状态；不读取场景、不写浏览审计。
  router.get('/showcase/share/:token/status', async (c: AppContext) => {
    const token = c.req.param('token') ?? ''
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const status = await store.getPublicShareStatus(token)
    if (status === 'revoked') {
      return fail(c, ERROR_CODES.SHARE_REVOKED, 410, '分享链接已撤销或过期')
    }
    if (status === 'missing') return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse({ status }))
  })

  // 分享链接读取发布快照；撤销或过期返回 410，缺失或下架返回 404。
  router.get('/showcase/share/:token', async (c: AppContext) => {
    const token = c.req.param('token') ?? ''
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const { locale } = await readLocale(c, c.req.query('locale'))
    const result = await store.findPublicProjectByShareToken(token, locale)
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
