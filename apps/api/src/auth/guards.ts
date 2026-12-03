import {
  CSRF_COOKIE_NAMES,
  SESSION_COOKIE_NAMES,
  SESSION_AUDIENCES,
  hasPermission,
  type AdminPermission,
  type AdminUser,
  type SessionAudience,
  type SessionUser,
} from '@snap3d/shared'
import { ERROR_CODES } from '@snap3d/shared'
import type { MiddlewareHandler } from 'hono'

import { fail, forbidden, readCookieValues, unauthenticated, type AppContext } from '../http'
import type { AppEnv } from '../types'
import type { FixedWindowRateLimiter } from './rate-limit'
import { clearSessionCookies, verifySessionToken, type SessionPayload } from './session'
import type { AuthStore } from './store'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export interface GuardOptions {
  store: AuthStore
  sessionSecret: string | null
  cookieDomain: string | null
  apiLimiter: FixedWindowRateLimiter
}

export function toSessionUser(user: AdminUser): SessionUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    roleCode: user.roleCode,
    roleName: user.roleName,
    permissions: user.permissions,
    maxProjects: user.maxProjects,
    preferredLocale: user.preferredLocale,
    isActive: user.isActive,
  }
}

/**
 * 同名 Cookie 可能并存（父域与 host-only），按写入顺序倒序验证，优先采用最新值。
 */
export function readAudienceSession(
  c: AppContext,
  secret: string,
  audience: SessionAudience,
): SessionPayload | null {
  const tokens = readCookieValues(c, SESSION_COOKIE_NAMES[audience])

  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const payload = verifySessionToken(tokens[index] ?? '', secret, audience)
    if (payload) return payload
  }

  return null
}

/** 校验指定受众的会话：签名、受众、过期时间，并回查账号是否仍启用。 */
export function createRequireSession(
  audience: SessionAudience,
  options: GuardOptions,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const secret = options.sessionSecret
    if (!secret) {
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '服务端会话密钥未配置')
    }

    const payload = readAudienceSession(c, secret, audience)
    if (!payload) return unauthenticated(c)

    let user: AdminUser | null = null
    try {
      user = await options.store.findUserById(payload.sub)
    } catch (error) {
      console.error('[snap3d-api] session lookup failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }

    if (!user || !user.isActive) {
      clearSessionCookies(c, audience, { domain: options.cookieDomain })
      return unauthenticated(c)
    }

    const decision = options.apiLimiter.consume(`user:${user.id}`)
    if (!decision.allowed) {
      c.header('Retry-After', String(decision.retryAfterSeconds))
      return fail(c, ERROR_CODES.RATE_LIMITED, 429)
    }

    c.set('user', toSessionUser(user))
    c.set('audience', audience)
    await next()
  }
}

export function createRequireAdminSession(options: GuardOptions): MiddlewareHandler<AppEnv> {
  return createRequireSession('admin', options)
}

export function createRequireUserSession(options: GuardOptions): MiddlewareHandler<AppEnv> {
  return createRequireSession('web', options)
}

/**
 * 会话查询与登出需要同时接受 Admin 与 Web：先看 Admin Cookie，再看 Web Cookie，
 * 两者都无有效令牌时返回 401。
 */
export function createRequireAnySession(options: GuardOptions): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const secret = options.sessionSecret
    if (!secret) {
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '服务端会话密钥未配置')
    }

    for (const audience of SESSION_AUDIENCES) {
      const payload = readAudienceSession(c, secret, audience)
      if (!payload) continue

      let user: AdminUser | null = null
      try {
        user = await options.store.findUserById(payload.sub)
      } catch (error) {
        console.error('[snap3d-api] session lookup failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }

      if (!user || !user.isActive) {
        clearSessionCookies(c, audience, { domain: options.cookieDomain })
        return unauthenticated(c)
      }

      const decision = options.apiLimiter.consume(`user:${user.id}`)
      if (!decision.allowed) {
        c.header('Retry-After', String(decision.retryAfterSeconds))
        return fail(c, ERROR_CODES.RATE_LIMITED, 429)
      }

      c.set('user', toSessionUser(user))
      c.set('audience', audience)
      await next()
      return
    }

    return unauthenticated(c)
  }
}

/** 路由级权限校验：权限来自 roles 表，未知角色天然无权限。 */
export function requirePermission(permission: AdminPermission): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!hasPermission(c.get('user').permissions, permission)) {
      return forbidden(c)
    }
    await next()
  }
}

/** 满足任一权限即可，用于项目类型与素材库共用的缩略图上传。 */
export function requireAnyPermission(...permissions: AdminPermission[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const granted = c.get('user').permissions
    if (!permissions.some((permission) => hasPermission(granted, permission))) {
      return forbidden(c)
    }
    await next()
  }
}

/** 双提交 CSRF：写请求必须带回与对应受众 Cookie 同值的 x-csrf-token。 */
export function requireCsrf(audience: SessionAudience = 'admin'): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (MUTATING_METHODS.has(c.req.method)) {
      const headerToken = c.req.header('x-csrf-token')
      const matches =
        headerToken !== undefined &&
        readCookieValues(c, CSRF_COOKIE_NAMES[audience]).includes(headerToken)

      if (!matches) return forbidden(c)
    }

    await next()
  }
}
