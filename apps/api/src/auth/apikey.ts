import { createHash } from 'node:crypto'
import { ERROR_CODES } from '@snap3d/shared'
import type { MiddlewareHandler } from 'hono'

import type { AuthStore } from './store'
import { fail } from '../http'
import type { ApiKeyPrincipal, AppEnv } from '../types'

function sha256(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex')
}

/** 可选 Bearer Token 中间件：
 *  - 未携带 Authorization 头时静默跳过（不强制 API Key）。
 *  - 携带但不合法时返回 401。
 *  - 合法则注入 c.set('apikey', { id, userId, scopes })，并异步刷新 lastUsedAt。
 */
export function optionalApiKeyAuth(store: AuthStore): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const header = c.req.header('authorization')
    if (!header) return next()

    const match = header.match(/^Bearer\s+(\S+)$/i)
    if (!match) {
      return fail(c, ERROR_CODES.UNAUTHORIZED, 401, 'Authorization 头格式应为 "Bearer <token>"')
    }

    const token = match[1]!
    if (!/^sk_(live|test)_[A-Za-z0-9_-]{16,}$/.test(token)) {
      return fail(c, ERROR_CODES.UNAUTHORIZED, 401, '无效的 API Key 格式')
    }

    const keyHash = sha256(token)
    const row = await store.findApiKeyByHash(keyHash)
    if (!row) return fail(c, ERROR_CODES.UNAUTHORIZED, 401, 'API Key 不存在')
    if (row.revokedAt) return fail(c, ERROR_CODES.NOT_FOUND, 410, 'API Key 已撤销')
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
      return fail(c, ERROR_CODES.NOT_FOUND, 410, 'API Key 已过期')
    }

    c.set('apikey', { id: row.id, userId: row.userId, scopes: row.scopes } as ApiKeyPrincipal)

    // 异步刷新 last_used_at，不阻塞响应。
    void store.touchApiKeyLastUsed(row.id).catch(() => undefined)

    await next()
  }
}

/** 强制 Bearer 中间件：在 optional 基础上，未携带时直接 401。 */
export function requireApiKey(store: AuthStore): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const header = c.req.header('authorization')
    if (!header) {
      return fail(c, ERROR_CODES.UNAUTHORIZED, 401, '需要 API Key（Authorization: Bearer sk_...）')
    }
    return optionalApiKeyAuth(store)(c, next)
  }
}

/** 作用域守卫：必须在 requireApiKey 之后使用。 */
export function requireApiKeyScope(scopes: string[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const principal = c.get('apikey')
    if (!principal) return fail(c, ERROR_CODES.UNAUTHORIZED, 401)
    const missing = scopes.filter((scope) => !principal.scopes.includes(scope))
    if (missing.length > 0) {
      return fail(c, ERROR_CODES.FORBIDDEN, 403, `缺少 scope: ${missing.join(', ')}`)
    }
    await next()
  }
}
