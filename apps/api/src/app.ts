import { getDatabase } from '@snap3d/db'
import {
  ERROR_CODES,
  errorResponse,
  resolveFeatureFlags,
  resolveFeatureFlagsFromEnv,
  resolveLocale,
  successResponse,
  type FeatureFlagOverrides,
  type HealthData,
} from '@snap3d/shared'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { randomUUID } from 'node:crypto'

import { createApiRateLimiter, createLoginRateLimiter } from './auth/rate-limit'
import {
  createRequireAdminSession,
  createRequireAnySession,
  createRequireUserSession,
  requireCsrf,
} from './auth/guards'
import { createDrizzleAuthStore, type AuthStore } from './auth/store'
import { normalizeCookieDomain } from './auth/session'
import { createAdminRouter } from './routes/admin'
import { createApiKeyRouter } from './routes/api-keys'
import { createAssetModelRouter } from './routes/asset-models'
import { createAuthRouter } from './routes/auth'
import { createContentRouter } from './routes/content'
import { createLanguageRouter } from './routes/languages'
import { createLibraryUserRouter } from './routes/library-user'
import { createProjectRouter } from './routes/projects'
import { createProjectVersionRouter } from './routes/project-versions'
import { createModelRouter } from './routes/models'
import { createUploadRouter } from './routes/uploads'
import { createPublicRouter } from './routes/public'
import { createDrizzleContentStore, type ContentStore } from './content/store'
import { createDrizzleAssetModelStore, type AssetModelStore } from './models/asset-store'
import { createThumbnailJobRouter } from './routes/thumbnail-jobs'
import { createDrizzleThumbnailJobStore, type ThumbnailJobStore } from './thumbnails/store'
import { createDrizzleModelStore, type ModelStore } from './models/store'
import { createDrizzleProjectStore, type ProjectStore } from './projects/store'
import type { TextureUsageCounter } from './uploads/quota'
import type { AppEnv } from './types'

export const SERVICE_NAME = 'snap3d-api'
export const SERVICE_VERSION = '0.1.0'

export interface AppOptions {
  startedAt?: number
  version?: string
  adminOrigin?: string
  webOrigin?: string
  /** 覆盖环境变量，便于测试与本地联调。 */
  sessionSecret?: string | null
  /** 会话 Cookie 父域；Admin 与 API 跨子域部署时必填。 */
  cookieDomain?: string | null
  /** 测试注入的内存实现；默认为 Drizzle + Postgres。 */
  store?: AuthStore
  /** M4 内容配置数据访问；测试可注入内存实现。 */
  contentStore?: ContentStore
  /** M5 用户项目数据访问；测试可注入内存实现。 */
  projectStore?: ProjectStore
  /** 测试注入封面删除；默认删除公开桶 `covers/` 文件。 */
  projectCoverRemover?: (path: string) => Promise<void>
  /** 测试注入贴图配额台账；默认按 `project_textures` 统计。 */
  textureQuota?: TextureUsageCounter
  /** D12 导入模型台账；默认按 `project_models` 统计。 */
  modelStore?: ModelStore
  /** C1.3 公共模型素材台账；默认按 `asset_models` 统计。 */
  assetModelStore?: AssetModelStore
  /** C1.6 缩略图任务与覆盖率；测试可注入内存实现。 */
  thumbnailJobStore?: ThumbnailJobStore
  /** 角色未配置项目配额时的平台默认上限，默认 50（PRD S3D_MAX_PROJECTS）。 */
  maxProjects?: number
  /** V2.1 能力开关；未提供时读取 SNAP3D_FEATURE_* 环境变量（默认全部关闭）。 */
  featureFlags?: FeatureFlagOverrides
  /** 本地 http 调试可关闭 Secure；默认开启。 */
  secureCookies?: boolean
  /** 限流窗口时钟，测试可注入。 */
  now?: () => number
}

/**
 * API 基座：健康检查、统一响应、请求 ID、认证与后台管理接口（M2）。
 */
export function createApp(options: AppOptions = {}): Hono<AppEnv> {
  const { startedAt = Date.now(), version = SERVICE_VERSION } = options
  const app = new Hono<AppEnv>()

  // 请求 ID 透传/生成：审计与错误排查共用。
  app.use('*', async (c, next) => {
    const incoming = c.req.header('x-request-id')
    const requestId = incoming && /^[A-Za-z0-9._-]{1,64}$/.test(incoming) ? incoming : randomUUID()

    c.set('requestId', requestId)
    await next()
    c.header('x-request-id', requestId)
  })

  const adminOrigin = (
    options.adminOrigin ??
    process.env.ADMIN_ORIGIN ??
    'http://localhost:3000'
  ).replace(/\/+$/, '')

  const webOrigin = (
    options.webOrigin ??
    process.env.WEB_ORIGIN ??
    'http://localhost:3002'
  ).replace(/\/+$/, '')

  const allowedOrigins = new Set([adminOrigin, webOrigin])

  const sessionSecret =
    options.sessionSecret !== undefined
      ? options.sessionSecret?.trim() || null
      : process.env.SESSION_SECRET?.trim() || null

  const cookieDomain =
    options.cookieDomain !== undefined
      ? normalizeCookieDomain(options.cookieDomain)
      : normalizeCookieDomain(process.env.COOKIE_DOMAIN)

  const featureFlags = resolveFeatureFlags(options.featureFlags ?? resolveFeatureFlagsFromEnv())

  const store = options.store ?? createDrizzleAuthStore(getDatabase)
  const contentStore = options.contentStore ?? createDrizzleContentStore(getDatabase)
  const projectStore = options.projectStore ?? createDrizzleProjectStore(getDatabase)
  const modelStore = options.modelStore ?? createDrizzleModelStore(getDatabase)
  const assetModelStore = options.assetModelStore ?? createDrizzleAssetModelStore(getDatabase)
  const thumbnailJobStore = options.thumbnailJobStore ?? createDrizzleThumbnailJobStore(getDatabase)
  const loginLimiter = createLoginRateLimiter(options.now)
  const apiLimiter = createApiRateLimiter(options.now)

  const guardOptions = {
    store,
    sessionSecret,
    cookieDomain,
    apiLimiter,
  }

  const requireSession = createRequireAdminSession(guardOptions)
  const requireUserSession = createRequireUserSession(guardOptions)
  const requireAnySession = createRequireAnySession(guardOptions)

  const configuredMaxProjects = Number(process.env.S3D_MAX_PROJECTS)
  const maxProjects =
    options.maxProjects ??
    (Number.isInteger(configuredMaxProjects) && configuredMaxProjects > 0
      ? configuredMaxProjects
      : 50)

  const readHealth = (): HealthData => ({
    status: 'ok',
    service: SERVICE_NAME,
    version,
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
  })

  app.get('/health', (c) => c.json(successResponse(readHealth())))
  app.get('/healthz', (c) => c.json(successResponse(readHealth())))

  app.get('/readyz', async (c) => {
    const locale = resolveLocale(c.req.header('accept-language'))

    // M0 允许在没有 DATABASE_URL 的情况下本地启动；M1 起必须连通 Supabase。
    if (!process.env.DATABASE_URL) {
      return c.json(successResponse({ ...readHealth(), database: 'not_configured' }))
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), 3000)
    })

    let databaseOk = false
    try {
      databaseOk = await Promise.race([
        getDatabase()
          .execute('select 1')
          .then(() => true)
          .catch(() => false),
        timeout,
      ])
    } catch {
      databaseOk = false
    } finally {
      clearTimeout(timer)
    }

    if (!databaseOk) {
      return c.json(errorResponse(ERROR_CODES.INTERNAL_ERROR, { locale }), 503)
    }

    return c.json(successResponse({ ...readHealth(), database: 'ok' }))
  })

  app.use(
    '/v1/*',
    cors({
      origin: (origin) => (allowedOrigins.has(origin) ? origin : null),
      credentials: true,
      allowHeaders: [
        'Content-Type',
        'X-CSRF-Token',
        'X-Request-Id',
        'X-Snap3D-Capabilities',
        'Authorization',
        'If-Match',
      ],
      exposeHeaders: ['X-Request-Id', 'Retry-After'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      maxAge: 600,
    }),
  )

  // —— M8 安全加固：在所有响应写入基础安全头。 ——
  app.use('*', async (c, next) => {
    await next()
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('X-Frame-Options', 'DENY')
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    if (c.req.path.startsWith('/v1/')) {
      c.header(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: https:; connect-src 'self' https:; style-src 'self' 'unsafe-inline'",
      )
    }
  })

  app.get('/v1/meta', (c) =>
    c.json(
      successResponse({
        service: SERVICE_NAME,
        version,
        apps: [
          { name: 'admin', port: 3000 },
          { name: 'api', port: 3001 },
          { name: 'web', port: 3002 },
        ],
        packages: ['config', 'db', 'shared', 'ui'],
      }),
    ),
  )

  // PRD 5.2：认证（登录 / 登出 / 会话）与后台管理接口。
  app.route(
    '/v1/auth',
    createAuthRouter({
      store,
      sessionSecret,
      cookieDomain,
      // domain 有值（跨子域部署）时必须 Secure + SameSite=None；本地 dev 自动关掉两个。
      secureCookies:
        options.secureCookies !== undefined
          ? options.secureCookies
          : Boolean(cookieDomain) || process.env.NODE_ENV !== 'development',
      adminOrigin,
      webOrigin,
      loginLimiter,
      requireAdminSession: requireSession,
      requireUserSession,
      requireAnySession,
    }),
  )

  app.route('/v1/admin', createAdminRouter({ store, contentStore, modelStore, requireSession }))
  app.route('/v1/admin', createContentRouter({ store: contentStore, requireSession }))
  app.route(
    '/v1/admin',
    createAssetModelRouter({ store: assetModelStore, contentStore, requireSession }),
  )
  app.route('/v1/admin', createLanguageRouter({ store: contentStore, requireSession }))
  app.route(
    '/v1/admin',
    createThumbnailJobRouter({
      store: thumbnailJobStore,
      auditStore: store,
      requireSession,
    }),
  )
  app.route(
    '/v1',
    createProjectRouter({
      store: projectStore,
      contentStore,
      requireSession: requireUserSession,
      requireCsrf: requireCsrf('web'),
      maxProjects,
      featureFlags,
      removeCover: options.projectCoverRemover,
      modelStore,
      auditStore: store,
    }),
  )
  app.route(
    '/v1',
    createProjectVersionRouter({
      store: projectStore,
      contentStore,
      requireSession: requireUserSession,
      requireCsrf: requireCsrf('web'),
      featureFlags,
      modelStore,
    }),
  )
  app.route(
    '/v1',
    createUploadRouter({
      store: projectStore,
      requireSession: requireUserSession,
      requireCsrf: requireCsrf('web'),
      quota: options.textureQuota,
      modelStore,
    }),
  )
  app.route('/v1', createModelRouter({ store: modelStore, assetStore: assetModelStore }))
  app.route(
    '/v1',
    createLibraryUserRouter({
      contentStore,
      projectStore,
      assetStore: assetModelStore,
      requireSession: requireUserSession,
      requireCsrf: requireCsrf('web'),
    }),
  )
  app.route('/v1', createPublicRouter({ store: contentStore, authStore: store }))
  app.route('/v1/api-keys', createApiKeyRouter({ store, requireSession: requireUserSession }))

  app.notFound((c) => {
    const locale = resolveLocale(c.req.header('accept-language'))
    return c.json(errorResponse(ERROR_CODES.NOT_FOUND, { locale }), 404)
  })

  app.onError((error, c) => {
    console.error('[snap3d-api] unexpected error', error)
    const locale = resolveLocale(c.req.header('accept-language'))
    return c.json(errorResponse(ERROR_CODES.INTERNAL_ERROR, { locale }), 500)
  })

  return app
}
