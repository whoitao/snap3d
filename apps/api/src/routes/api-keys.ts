import {
  MAX_ACTIVE_API_KEYS_PER_USER,
  createApiKeyBodySchema,
  apiKeyCreatedViewSchema,
  AUDIT_ACTIONS,
  ERROR_CODES,
  successResponse,
} from '@snap3d/shared'
import { createHash, randomBytes } from 'node:crypto'
import { Hono, type MiddlewareHandler } from 'hono'

import { recordAudit } from '../audit'
import type { AuthStore } from '../auth/store'
import { fail, readJson } from '../http'
import type { AppEnv } from '../types'

export interface ApiKeyRouteOptions {
  store: AuthStore
  requireSession: MiddlewareHandler<AppEnv>
}

function sha256(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex')
}

function generateApiKeyPlaintext(prefix: string): string {
  // 96 bit → 128 字符 base62 去掉 padding 的 URL-safe 随机串（实际约 24 字符）
  const random = randomBytes(24).toString('base64url').replace(/=+$/, '')
  return `${prefix}${random}`
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 用户侧 API Key 管理：创建、列表、撤销。明文只在 POST 响应里返回一次。 */
export function createApiKeyRouter(options: ApiKeyRouteOptions): Hono<AppEnv> {
  const { store, requireSession } = options
  const router = new Hono<AppEnv>()

  router.use('*', requireSession)

  router.get('/', async (c) => {
    const user = c.get('user')

    const items = await store.listApiKeys(user.id)
    return c.json(successResponse({ items }))
  })

  router.post('/', async (c) => {
    const user = c.get('user')

    const body = await readJson(c, createApiKeyBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    // 配额校验
    const activeCount = await store.countActiveApiKeys(user.id)
    if (activeCount >= MAX_ACTIVE_API_KEYS_PER_USER) {
      return fail(
        c,
        ERROR_CODES.QUOTA_EXCEEDED,
        422,
        `有效 API Key 数量已达上限 ${MAX_ACTIVE_API_KEYS_PER_USER}，请先撤销旧密钥`,
      )
    }

    const plaintext = generateApiKeyPlaintext(body.data.prefix)
    const keyHash = sha256(plaintext)
    const key = await store.createApiKey(user.id, body.data, keyHash)

    const created = apiKeyCreatedViewSchema.parse({
      ...key,
      keyPreview: plaintext, // 仅这一次返回明文
    })

    await recordAudit(store, {
      actorId: user.id,
      actorEmail: user.email,
      action: AUDIT_ACTIONS.API_KEY_CREATE,
      targetType: 'api_key',
      targetId: created.id,
      ip: c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      metadata: {
        prefix: created.prefix,
        name: created.name,
        scopes: created.scopes,
      },
    })

    return c.json(successResponse(created), 201)
  })

  router.delete('/:id', async (c) => {
    const user = c.get('user')

    const id = c.req.param('id') ?? ''
    if (!UUID_PATTERN.test(id)) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const ok = await store.revokeApiKey(user.id, id)
    if (!ok) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    await recordAudit(store, {
      actorId: user.id,
      actorEmail: user.email,
      action: AUDIT_ACTIONS.API_KEY_REVOKE,
      targetType: 'api_key',
      targetId: id,
    })

    return c.json(successResponse({ ok: true }))
  })

  return router
}
