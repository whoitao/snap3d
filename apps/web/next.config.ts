import type { NextConfig } from 'next'

/**
 * 本地开发保留同源 rewrites，方便浏览器直接打 `/api/*`。
 * 生产部署（Web → api.snap3d.top 独立子域）时 NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL 会被设置，
 * 前端 lib/api.ts 直接 fetch 子域，不再需要 Next.js rewrites 代理。
 */
const hasPublicApiUrl = Boolean(process.env.NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL)

const nextConfig: NextConfig = {
  transpilePackages: ['@snap3d/shared', '@snap3d/scene', '@snap3d/ui'],
  async rewrites() {
    if (hasPublicApiUrl) {
      return [{ source: '/favicon.ico', destination: '/favicon.svg' }]
    }
    const apiBaseUrl = process.env.S3D_SERVER_API_BASE_URL ?? 'http://localhost:3001'
    return [
      { source: '/api/:path*', destination: `${apiBaseUrl}/api/:path*` },
      { source: '/favicon.ico', destination: '/favicon.svg' },
    ]
  },
}

export default nextConfig
