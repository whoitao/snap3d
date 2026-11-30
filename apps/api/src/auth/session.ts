import {
  CSRF_COOKIE_NAMES,
  SESSION_COOKIE_NAMES,
  SESSION_TTL_SECONDS,
  type SessionAudience,
} from '@snap3d/shared'
import { deleteCookie, setCookie } from 'hono/cookie'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

import type { AppContext } from '../http'

export { CSRF_COOKIE_NAMES, SESSION_COOKIE_NAMES, SESSION_TTL_SECONDS }

export interface SessionPayload {
  /** 本地 users.id */
  sub: string
  /** 登录邮箱；每次请求回查账号状态时用于展示与失效判断 */
  email: string
  /** 会话受众：admin / web，跨端使用无效 */
  aud: SessionAudience
  /** Unix 毫秒过期时间 */
  exp: number
}

function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url')
}

/** 会话令牌 = base64url(payload).HMAC-SHA256，避免引入额外 JWT 依赖。 */
export function createSessionToken(payload: SessionPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(body, secret)}`
}

export function verifySessionToken(
  token: string,
  secret: string,
  expectedAudience?: SessionAudience,
): SessionPayload | null {
  const [body, signature] = token.split('.')
  if (!body || !signature) return null

  const provided = Buffer.from(signature)
  const computed = Buffer.from(sign(body, secret))

  if (provided.length !== computed.length || !timingSafeEqual(provided, computed)) return null

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as unknown

    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof (payload as SessionPayload).sub !== 'string' ||
      typeof (payload as SessionPayload).email !== 'string' ||
      typeof (payload as SessionPayload).aud !== 'string' ||
      typeof (payload as SessionPayload).exp !== 'number'
    ) {
      return null
    }

    const session = payload as SessionPayload
    if (session.exp <= Date.now()) return null
    if (expectedAudience && session.aud !== expectedAudience) return null

    return session
  } catch {
    return null
  }
}

/** 双提交 CSRF token：写入可读 Cookie，并要求请求头带回同值。 */
export function createCsrfToken(): string {
  return randomBytes(24).toString('base64url')
}

export interface CookieOptions {
  domain: string | null
  secure: boolean
  maxAge?: number
}

/** PRD 6.7：HttpOnly + SameSite + Secure，8 小时过期。
 * 同域部署（cookieDomain 为空）时 SameSite=Lax；
 * 跨子域部署（cookieDomain 指向父域，如 .snap3d.top）时 SameSite=None 以允许跨域 fetch 带 cookie。
 */
export function setSessionCookies(
  c: AppContext,
  audience: SessionAudience,
  token: string,
  csrfToken: string,
  options: CookieOptions,
) {
  const domain = options.domain ?? undefined
  const maxAge = options.maxAge ?? SESSION_TTL_SECONDS
  // 父域 Cookie + 跨子域 fetch → 必须 SameSite=None（且 Secure 在选项里已强制）。
  const sameSite = options.domain ? 'None' : 'Lax'

  setCookie(c, SESSION_COOKIE_NAMES[audience], token, {
    httpOnly: true,
    secure: options.secure,
    sameSite,
    path: '/',
    domain,
    maxAge,
  })

  setCookie(c, CSRF_COOKIE_NAMES[audience], csrfToken, {
    httpOnly: false,
    secure: options.secure,
    sameSite,
    path: '/',
    domain,
    maxAge,
  })
}

export function clearSessionCookies(
  c: AppContext,
  audience: SessionAudience,
  options: Pick<CookieOptions, 'domain'>,
) {
  const domain = options.domain ?? undefined

  deleteCookie(c, SESSION_COOKIE_NAMES[audience], { path: '/', domain })
  deleteCookie(c, CSRF_COOKIE_NAMES[audience], { path: '/', domain })

  // 父域模式下一并清掉历史 host-only Cookie，避免同名旧值遮挡。
  if (domain) {
    deleteCookie(c, SESSION_COOKIE_NAMES[audience], { path: '/' })
    deleteCookie(c, CSRF_COOKIE_NAMES[audience], { path: '/' })
  }
}

/** 仅接受域名形态，避免把 URL 或空串写进 Set-Cookie。 */
export function normalizeCookieDomain(value: string | null | undefined): string | null {
  const domain = value?.trim()
  if (!domain) return null
  if (!/^\.?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(domain)) {
    console.error('[snap3d-api] COOKIE_DOMAIN 不是合法域名，已忽略', domain)
    return null
  }
  return domain
}
