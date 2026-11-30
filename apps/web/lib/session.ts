import type { SessionView } from '@snap3d/shared'
import { cookies } from 'next/headers'

const SERVER_API_BASE = (
  process.env.S3D_API_BASE_URL ??
  process.env.S3D_API_BASE_URL ??
  'http://localhost:3001'
).replace(/\/+$/, '')

/**
 * 服务端读取当前 Web 会话；Admin 会话（aud=admin）不被接受。
 * 返回 null 表示未登录或 API 不可达，由页面决定跳转。
 */
export async function getWebSession(): Promise<SessionView | null> {
  const cookieHeader = (await cookies()).toString()
  if (!cookieHeader) return null

  try {
    const response = await fetch(`${SERVER_API_BASE}/api/v1/auth/session?audience=web`, {
      headers: { cookie: cookieHeader },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })

    if (!response.ok) return null

    const body = (await response.json()) as { code: number; data: SessionView | null }
    if (body.code !== 0 || !body.data || body.data.audience !== 'web') return null
    return body.data
  } catch {
    return null
  }
}
