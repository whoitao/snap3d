import { cookies } from 'next/headers'

const SERVER_API_BASE = (
  process.env.S3D_API_BASE_URL ??
  process.env.S3D_API_BASE_URL ??
  'http://localhost:3001'
).replace(/\/+$/, '')

export interface ServerApiResult<T> {
  status: number
  data: T | null
}

/** 服务端读取 API：携带浏览器 Cookie，供页面守卫与首屏数据使用。 */
export async function serverApiFetch<T>(path: string): Promise<ServerApiResult<T>> {
  const cookieHeader = (await cookies()).toString()

  try {
    const response = await fetch(`${SERVER_API_BASE}${path}`, {
      headers: cookieHeader ? { cookie: cookieHeader } : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })

    const body = (await response.json()) as { code: number; data: T | null }
    return {
      status: response.status,
      data: response.ok && body.code === 0 ? body.data : null,
    }
  } catch {
    return { status: 0, data: null }
  }
}
