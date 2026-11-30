import type { NextConfig } from 'next'

/**
 * 本地开发保留同源 rewrites，方便浏览器直接打 `/api/*`。
 * 生产部署（Admin → api.snap3d.top 独立子域）时 S3D_CLIENT_API_BASE_URL 会被设置，
 * 前端 lib/api.ts 直接 fetch 子域，不再需要 Next.js rewrites 代理。
 */
const hasPublicApiUrl = Boolean(process.env.S3D_CLIENT_API_BASE_URL)

const nextConfig: NextConfig = {
  transpilePackages: ['@snap3d/shared', '@snap3d/ui'],
  // 无前缀的 env 需要显式注入到客户端 bundle（admin/lib/api.ts 在浏览器里读取）
  env: {
    S3D_CLIENT_API_BASE_URL: process.env.S3D_CLIENT_API_BASE_URL ?? '',
  },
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
  // "跟随系统"主题需要首帧就知道系统配色；Chromium 通过客户端提示提供。
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Accept-CH', value: 'Sec-CH-Prefers-Color-Scheme' },
          { key: 'Critical-CH', value: 'Sec-CH-Prefers-Color-Scheme' },
          { key: 'Vary', value: 'Sec-CH-Prefers-Color-Scheme' },
        ],
      },
    ]
  },
}

export default nextConfig
