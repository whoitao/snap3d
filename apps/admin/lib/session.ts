import type { SessionUser, SessionView } from '@snap3d/shared'
import { cookies } from 'next/headers'

// 生产环境两个变量同值；S3D_SERVER_API_BASE_URL 未配置时回落到公开地址，避免 SSR 打到 localhost。
const SERVER_API_BASE = (
  process.env.S3D_SERVER_API_BASE_URL ||
  process.env.NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL ||
  'http://localhost:3001'
).replace(/\/+$/, '')

/**
 * 服务端读取当前管理员会话（PRD 7.1：Admin 路由与 API 双重鉴权）。
 * 返回 null 表示未认证或 API 不可达，由调用方决定跳转。
 */
export async function getAdminSession(): Promise<SessionUser | null> {
  const cookieHeader = (await cookies()).toString()
  if (!cookieHeader) return null

  try {
    const response = await fetch(`${SERVER_API_BASE}/api/v1/auth/session?audience=admin`, {
      headers: { cookie: cookieHeader },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })

    if (!response.ok) return null

    const body = (await response.json()) as { code: number; data: SessionView | null }
    return body.code === 0 && body.data && body.data.audience === 'admin' ? body.data.user : null
  } catch {
    return null
  }
}
