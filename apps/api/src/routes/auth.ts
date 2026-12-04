import type { SessionAudience, SessionView } from '@snap3d/shared'
import {
  AUDIT_ACTIONS,
  CSRF_COOKIE_NAMES,
  ERROR_CODES,
  REMEMBER_SESSION_TTL_SECONDS,
  changePasswordBodySchema,
  loginBodySchema,
  registerBodySchema,
  resolveLocale,
  successResponse,
  updateProfileBodySchema,
} from '@snap3d/shared'
import { hashPassword, verifyPassword } from '@snap3d/db'
import { Hono, type MiddlewareHandler } from 'hono'

import { recordAudit } from '../audit'
import {
  clearSessionCookies,
  createCsrfToken,
  createSessionToken,
  SESSION_TTL_SECONDS,
  setSessionCookies,
} from '../auth/session'
import { readAudienceSession, requireCsrf, toSessionUser } from '../auth/guards'
import type { FixedWindowRateLimiter } from '../auth/rate-limit'
import type { AuthStore } from '../auth/store'
import { fail, forbidden, readClientIp, readCookieValues, readJson, type AppContext } from '../http'
import type { AppEnv } from '../types'

export interface AuthRouteOptions {
  store: AuthStore
  sessionSecret: string | null
  cookieDomain: string | null
  secureCookies: boolean
  adminOrigin: string
  webOrigin: string
  loginLimiter: FixedWindowRateLimiter
  requireAdminSession: MiddlewareHandler<AppEnv>
  requireUserSession: MiddlewareHandler<AppEnv>
  requireAnySession: MiddlewareHandler<AppEnv>
}

/** 按来源选择会话受众：Admin 来源或直连服务端调用落在 admin，Web 来源落在 web。 */
function resolveAudience(c: AppContext, options: AuthRouteOptions): SessionAudience {
  const origin = c.req.header('origin')?.replace(/\/+$/, '')
  return origin === options.webOrigin ? 'web' : 'admin'
}

function hasAllowedOrigin(c: AppContext, options: AuthRouteOptions): boolean {
  const origin = c.req.header('origin')?.replace(/\/+$/, '')
  return !origin || origin === options.adminOrigin || origin === options.webOrigin
}

/** 邮箱前缀生成合法用户名；冲突时追加序号，最长 64 位。 */
function usernameBaseFromEmail(email: string): string {
  const local =
    email
      .split('@')[0]
      ?.toLowerCase()
      .replace(/[^a-z0-9._-]/g, '-') ?? ''
  const trimmed = local.replace(/^[^a-z0-9]+/, '').slice(0, 50)
  return trimmed.length >= 3 ? trimmed : `snap3d-${trimmed || 'user'}`
}

async function resolveUniqueUsername(store: AuthStore, email: string): Promise<string> {
  const base = usernameBaseFromEmail(email)

  for (let index = 1; index <= 50; index += 1) {
    const candidate = index === 1 ? base : `${base.slice(0, 60)}-${index}`
    if (!(await store.findUserByUsername(candidate))) return candidate
  }

  return `${base.slice(0, 48)}-${Date.now().toString(36)}`
}

function csrfMatches(c: AppContext, audience: SessionAudience): boolean {
  const headerToken = c.req.header('x-csrf-token')
  return (
    headerToken !== undefined &&
    readCookieValues(c, CSRF_COOKIE_NAMES[audience]).includes(headerToken)
  )
}

function auditContext(c: AppContext) {
  return {
    ip: readClientIp(c),
    userAgent: c.req.header('user-agent') ?? null,
    requestId: c.get('requestId'),
  }
}

export function createAuthRouter(options: AuthRouteOptions): Hono<AppEnv> {
  const router = new Hono<AppEnv>()
  const cookieOptions = { domain: options.cookieDomain, secure: options.secureCookies }

  router.post('/register', async (c) => {
    if (!hasAllowedOrigin(c, options)) {
      return fail(c, ERROR_CODES.FORBIDDEN, 403)
    }

    const body = await readJson(c, registerBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    const secret = options.sessionSecret
    if (!secret) {
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '服务端会话密钥未配置')
    }

    const { email, password, displayName, preferredLocale } = body.data

    try {
      if (await options.store.findUserByEmail(email)) {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '该邮箱已注册', {
          email: '该邮箱已注册',
        })
      }

      const username = await resolveUniqueUsername(options.store, email)
      const passwordHash = await hashPassword(password)

      const account = await options.store.createUser({
        email,
        username,
        displayName: displayName ?? email.split('@')[0]?.slice(0, 80) ?? username,
        passwordHash,
        roleCode: 'user',
        preferredLocale: preferredLocale ?? resolveLocale(c.req.header('accept-language')),
        isActive: true,
      })

      await options.store.touchLastLogin(account.id)

      const token = createSessionToken(
        {
          sub: account.id,
          email: account.email,
          aud: 'web',
          exp: Date.now() + SESSION_TTL_SECONDS * 1000,
        },
        secret,
      )

      setSessionCookies(c, 'web', token, createCsrfToken(), cookieOptions)

      await recordAudit(options.store, {
        actorId: account.id,
        actorEmail: account.email,
        action: AUDIT_ACTIONS.REGISTER,
        ...auditContext(c),
        metadata: { username: account.username },
      })

      const view: SessionView = { user: toSessionUser(account), audience: 'web' }
      c.header('Cache-Control', 'no-store')
      return c.json(successResponse(view), 201)
    } catch (error) {
      console.error('[snap3d-api] register failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '注册失败，请稍后重试')
    }
  })

  router.post('/login', async (c) => {
    if (!hasAllowedOrigin(c, options)) {
      return fail(c, ERROR_CODES.FORBIDDEN, 403)
    }

    const body = await readJson(c, loginBodySchema)
    if (body.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message)

    const secret = options.sessionSecret
    if (!secret) {
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '服务端会话密钥未配置')
    }

    const ip = readClientIp(c)
    const decision = options.loginLimiter.consume(ip)
    if (!decision.allowed) {
      c.header('Retry-After', String(decision.retryAfterSeconds))
      return fail(c, ERROR_CODES.RATE_LIMITED, 429)
    }

    const audience = resolveAudience(c, options)
    const { identifier, password, remember } = body.data

    let account: Awaited<ReturnType<AuthStore['findUserForLogin']>> = null
    try {
      account = await options.store.findUserForLogin(identifier)
    } catch (error) {
      console.error('[snap3d-api] login lookup failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }

    const passwordMatches = account ? await verifyPassword(password, account.passwordHash) : false

    // 账号不存在、密码错误或被禁用时返回同样的错误，不泄露账号存在性。
    if (!account || !passwordMatches || !account.isActive) {
      await recordAudit(options.store, {
        actorId: account?.id ?? null,
        actorEmail: account?.email ?? null,
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        ip,
        userAgent: c.req.header('user-agent') ?? null,
        requestId: c.get('requestId'),
        metadata: { identifier, reason: 'invalid_credentials' },
      })
      return fail(c, ERROR_CODES.UNAUTHORIZED, 401, '邮箱或密码错误')
    }

    options.loginLimiter.reset(ip)

    await options.store.touchLastLogin(account.id)

    const sessionTtl = remember ? REMEMBER_SESSION_TTL_SECONDS : SESSION_TTL_SECONDS
    const token = createSessionToken(
      {
        sub: account.id,
        email: account.email,
        aud: audience,
        exp: Date.now() + sessionTtl * 1000,
      },
      secret,
    )

    setSessionCookies(c, audience, token, createCsrfToken(), {
      ...cookieOptions,
      maxAge: sessionTtl,
    })

    await recordAudit(options.store, {
      actorId: account.id,
      actorEmail: account.email,
      action: AUDIT_ACTIONS.LOGIN,
      ip,
      userAgent: c.req.header('user-agent') ?? null,
      requestId: c.get('requestId'),
      metadata: { audience },
    })

    const view: SessionView = { user: toSessionUser(account), audience }

    c.header('Cache-Control', 'no-store')
    return c.json(successResponse(view))
  })

  // 同时接受 Admin 与 Web 会话；可用 ?audience=admin|web 显式指定，避免同域双 Cookie 歧义。
  router.get(
    '/session',
    async (c, next) => {
      const requested = c.req.query('audience')

      if (requested === 'admin') return options.requireAdminSession(c, next)
      if (requested === 'web') return options.requireUserSession(c, next)
      return options.requireAnySession(c, next)
    },
    (c) => {
      const view: SessionView = { user: c.get('user'), audience: c.get('audience') }
      c.header('Cache-Control', 'no-store')
      return c.json(successResponse(view))
    },
  )

  // 登出按实际命中的会话受众清理 Cookie，并同样要求双提交 CSRF。
  router.post('/logout', async (c) => {
    const secret = options.sessionSecret
    if (!secret) {
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '服务端会话密钥未配置')
    }

    // 同一浏览器可能同时存在 admin 与 web 会话；登出需清理所有命中的会话，
    // 否则只清掉 admin 后 web 仍处于登录态。CSRF 只需匹配其中任一受众。
    const sessions = (['admin', 'web'] as const)
      .map((audience) => ({ audience, payload: readAudienceSession(c, secret, audience) }))
      .filter((item) => item.payload !== null)

    if (sessions.length === 0) return fail(c, ERROR_CODES.UNAUTHORIZED, 401)
    if (!sessions.some((item) => csrfMatches(c, item.audience))) return forbidden(c)

    for (const session of sessions) {
      clearSessionCookies(c, session.audience, { domain: options.cookieDomain })
    }

    const primary = sessions[0]
    await recordAudit(options.store, {
      actorId: primary.payload!.sub,
      actorEmail: primary.payload!.email,
      action: AUDIT_ACTIONS.LOGOUT,
      ...auditContext(c),
      metadata: { audience: sessions.map((item) => item.audience).join(',') },
    })

    return c.json(successResponse(null))
  })

  // Web 用户资料与密码：仅接受 user 会话，写操作要求 web CSRF。
  router.patch('/profile', options.requireUserSession, requireCsrf('web'), async (c) => {
    const body = await readJson(c, updateProfileBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    const current = c.get('user')
    const updated = await options.store.updateUser(current.id, body.data)
    if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    await recordAudit(options.store, {
      actorId: updated.id,
      actorEmail: updated.email,
      action: AUDIT_ACTIONS.PROFILE_UPDATE,
      ...auditContext(c),
      metadata: { fields: Object.keys(body.data) },
    })

    const view: SessionView = { user: toSessionUser(updated), audience: 'web' }
    return c.json(successResponse(view))
  })

  router.post('/password', options.requireUserSession, requireCsrf('web'), async (c) => {
    const body = await readJson(c, changePasswordBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    const current = c.get('user')

    let account: Awaited<ReturnType<AuthStore['findUserForLogin']>> = null
    try {
      account = await options.store.findUserForLogin(current.email)
    } catch (error) {
      console.error('[snap3d-api] password lookup failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }

    if (!account || !(await verifyPassword(body.data.currentPassword, account.passwordHash))) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '当前密码不正确', {
        currentPassword: '当前密码不正确',
      })
    }

    await options.store.updatePassword(account.id, await hashPassword(body.data.newPassword))

    await recordAudit(options.store, {
      actorId: account.id,
      actorEmail: account.email,
      action: AUDIT_ACTIONS.PASSWORD_CHANGE,
      ...auditContext(c),
    })

    return c.json(successResponse(null))
  })

  return router
}
