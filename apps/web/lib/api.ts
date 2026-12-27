import { getWebMessages, type SceneBudgetFailureDetail } from '@snap3d/shared'
import {
  CLIENT_CAPABILITIES_HEADER,
  CURRENT_CLIENT_SCENE_CAPABILITIES,
  formatClientCapabilities,
} from '@snap3d/scene'

import { readClientLocale } from './preferences'

/**
 * API 基地址（浏览器侧）。
 *
 * - 本地开发：不设 NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL → 走同源 `/v1/*`
 *   （Next.js rewrites 代理到 API，cookie 与 JS 同 origin）。
 * - 生产部署：设 NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL=https://api.snap3d.top
 *   API 与 Web 分属不同子域，cookie 写在父域 `.snap3d.top`（COOKIE_DOMAIN），
 *   fetch credentials:'include' + CORS credentials:true + SameSite=None Secure 跨域携带。
 *
 * NEXT_PUBLIC_ 前缀让 Next.js 自动将变量注入客户端 bundle，无需 next.config.ts 中转。
 */
const API_BASE_URL = process.env.NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL?.replace(/\/+$/, '') ?? ''

const CSRF_COOKIE_NAME = 's3d_user_csrf'
const REQUEST_TIMEOUT_MS = 20_000

interface ApiEnvelope<T> {
  code: number
  message: string
  data: T
  timestamp: number
}

export class ApiError extends Error {
  readonly code: number
  readonly status: number
  /** 400 校验失败时的字段级错误，形如 `{ email: '该邮箱已注册' }`。 */
  readonly fields?: Record<string, string>
  /** 422 场景预算超限时的结构化明细。 */
  readonly budget?: SceneBudgetFailureDetail

  constructor(
    code: number,
    status: number,
    message: string,
    fields?: Record<string, string>,
    budget?: SceneBudgetFailureDetail,
  ) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.fields = fields
    this.budget = budget
  }
}

function readCsrfToken(): string | null {
  if (typeof document === 'undefined') return null

  const entry = document.cookie.split('; ').find((item) => item.startsWith(`${CSRF_COOKIE_NAME}=`))
  return entry ? decodeURIComponent(entry.slice(CSRF_COOKIE_NAME.length + 1)) : null
}

/** 浏览器侧 API 绝对地址；页面卸载等场景需要绕过同源假设时使用。 */
export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`
}

/** 写请求所需的公共头：语言、场景能力、CSRF；与 apiFetch 保持同一套语义。 */
export function buildWriteHeaders(): Headers {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  headers.set('Accept-Language', readClientLocale())
  const capabilities = formatClientCapabilities(CURRENT_CLIENT_SCENE_CAPABILITIES)
  if (capabilities) headers.set(CLIENT_CAPABILITIES_HEADER, capabilities)
  const token = readCsrfToken()
  if (token) headers.set('X-CSRF-Token', token)
  return headers
}

/*
 * 公共只读接口的轻量内存缓存：同一 path 在 ttl 内直接复用结果，
 * 减少编辑器首屏 / 列表页之间的重复请求。写操作仍走 apiFetch（no-store）。
 */
interface CachedEntry {
  expiresAt: number
  data: unknown
}

const readCache = new Map<string, CachedEntry>()

const PUBLIC_LOCALE_PATHS = new Set([
  '/v1/languages',
  '/v1/meta/bootstrap',
  '/v1/project-types',
  '/v1/library/assets',
  '/v1/library/materials',
  '/v1/library/environments',
  '/v1/library/lights',
  '/v1/library/catalog',
  '/v1/templates',
])
const PUBLIC_LOCALE_PREFIXES = ['/v1/showcase/', '/v1/library/models/']

/** 公开只读接口把 locale 放进 URL，CDN 缓存键才能区分语言。 */
export function withPublicLocaleQuery(path: string, method = 'GET'): string {
  const verb = method.toUpperCase()
  if (verb !== 'GET' && verb !== 'HEAD') return path
  const queryIndex = path.indexOf('?')
  const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex)
  const publicPath =
    PUBLIC_LOCALE_PATHS.has(pathname) ||
    PUBLIC_LOCALE_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  if (!publicPath) return path
  const search = new URLSearchParams(queryIndex === -1 ? '' : path.slice(queryIndex + 1))
  if (!search.has('locale')) search.set('locale', readClientLocale())
  const query = search.toString()
  return query ? `${pathname}?${query}` : pathname
}

export async function cachedFetch<T>(path: string, ttlMs = 60_000): Promise<T> {
  const key = withPublicLocaleQuery(path, 'GET')
  const hit = readCache.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data as T
  }
  const data = await apiFetch<T>(key)
  readCache.set(key, { expiresAt: Date.now() + ttlMs, data })
  return data
}

/**
 * 统一请求封装：带 Cookie、写操作自动附带 CSRF 头，并按统一响应解包。
 * 401 时回登录页并保留来源；登录 / 注册页自身保留错误提示。
 */
export interface ApiFetchOptions extends RequestInit {
  /** 公开页可选会话等场景可关闭 401 自动跳转。 */
  redirectOnUnauthorized?: boolean
}

const COMPRESS_BODY_THRESHOLD = 16 * 1024

async function compressJsonBody(
  body: BodyInit | null | undefined,
  headers: Headers,
): Promise<BodyInit | null | undefined> {
  if (typeof body !== 'string' || body.length < COMPRESS_BODY_THRESHOLD) return body
  if (headers.has('Content-Encoding')) return body
  if (headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return body
  if (typeof CompressionStream === 'undefined' || typeof Response === 'undefined') return body
  try {
    const stream = new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))
    const compressed = await new Response(stream).arrayBuffer()
    headers.set('Content-Encoding', 'gzip')
    return compressed
  } catch {
    return body
  }
}

export async function apiFetch<T>(path: string, init: ApiFetchOptions = {}): Promise<T> {
  const { redirectOnUnauthorized = true, ...requestInit } = init
  const method = (requestInit.method ?? 'GET').toUpperCase()
  const headers = new Headers(requestInit.headers)
  const locale = readClientLocale()
  const messages = getWebMessages(locale)

  if (requestInit.body && !(requestInit.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  // P2：大 JSON 请求体（场景保存）用 gzip 压缩上传，降低入站流量；服务端兼容未压缩请求。
  const requestBody = await compressJsonBody(requestInit.body, headers)

  // M0-3：声明客户端理解的场景能力；为空时不发头，服务端按“旧客户端”处理。
  const capabilities = formatClientCapabilities(CURRENT_CLIENT_SCENE_CAPABILITIES)
  if (capabilities && !headers.has(CLIENT_CAPABILITIES_HEADER)) {
    headers.set(CLIENT_CAPABILITIES_HEADER, capabilities)
  }

  if (!headers.has('Accept-Language')) headers.set('Accept-Language', locale)

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const token = readCsrfToken()
    if (token) headers.set('X-CSRF-Token', token)
  }

  let response: Response
  const requestPath = withPublicLocaleQuery(path, method)

  try {
    response = await fetch(`${API_BASE_URL}${requestPath}`, {
      ...requestInit,
      method,
      headers,
      body: requestBody,
      credentials: 'include',
      cache: 'no-store',
      signal: requestInit.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch {
    throw new ApiError(50000, 0, messages.apiUnreachable)
  }

  let envelope: ApiEnvelope<T> | null = null

  try {
    envelope = (await response.json()) as ApiEnvelope<T>
  } catch {
    envelope = null
  }

  if (redirectOnUnauthorized && response.status === 401 && typeof window !== 'undefined') {
    const pathname = window.location.pathname
    if (pathname !== '/login' && pathname !== '/register') {
      const next = `${pathname}${window.location.search}`
      window.location.replace(`/login?next=${encodeURIComponent(next)}`)
    }
  }

  if (!response.ok || !envelope || envelope.code !== 0) {
    const failureData = envelope?.data as {
      fields?: Record<string, string>
      budget?: SceneBudgetFailureDetail
    } | null
    throw new ApiError(
      envelope?.code ?? 50000,
      response.status,
      envelope?.message ?? messages.requestFailed,
      failureData?.fields,
      failureData?.budget,
    )
  }

  return envelope.data
}
