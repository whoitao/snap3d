import { getAdminMessages } from '@snap3d/shared'

import { readClientLocale } from './preferences'

/** 浏览器侧 API 基地址；服务端会话读取见 lib/session.ts。 */
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL ?? 'http://localhost:3001'
).replace(/\/+$/, '')

const CSRF_COOKIE_NAME = 's3d_admin_csrf'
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
  /** 400 校验失败时的字段级错误，形如 `{ email: '邮箱已存在' }`。 */
  readonly fields?: Record<string, string>

  constructor(code: number, status: number, message: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.fields = fields
  }
}

function readCsrfToken(): string | null {
  if (typeof document === 'undefined') return null

  const entry = document.cookie.split('; ').find((item) => item.startsWith(`${CSRF_COOKIE_NAME}=`))

  return entry ? decodeURIComponent(entry.slice(CSRF_COOKIE_NAME.length + 1)) : null
}

/**
 * 统一请求封装：带 Cookie、写操作自动附带 CSRF 头，并按统一响应解包。
 * 401 时回登录页；登录页自身的 401 保留错误提示。
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  const locale = readClientLocale()
  const messages = getAdminMessages(locale)

  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  if (!headers.has('Accept-Language')) headers.set('Accept-Language', locale)

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const token = readCsrfToken()
    if (token) headers.set('X-CSRF-Token', token)
  }

  let response: Response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      method,
      headers,
      credentials: 'include',
      cache: 'no-store',
      signal: init.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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

  if (response.status === 401 && typeof window !== 'undefined') {
    if (window.location.pathname !== '/login') {
      const next = `${window.location.pathname}${window.location.search}`
      window.location.replace(`/login?next=${encodeURIComponent(next)}`)
    }
  }

  if (!response.ok || !envelope || envelope.code !== 0) {
    const failureData = envelope?.data as { fields?: Record<string, string> } | null
    throw new ApiError(
      envelope?.code ?? 50000,
      response.status,
      envelope?.message ?? messages.requestFailed,
      failureData?.fields,
    )
  }

  return envelope.data
}
