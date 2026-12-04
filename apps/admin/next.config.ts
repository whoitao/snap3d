import type { NextConfig } from 'next'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * monorepo 共享根目录 .env：next dev 在 apps/admin 下运行，默认只找 apps/admin/.env*，
 * 这里手动把仓库根的 .env 注入到 process.env，让 NEXT_PUBLIC_* 能正确编译进 JS bundle。
 * 优先级：已存在的 process.env 不覆盖（允许 shell 显式传参覆盖 .env）。
 */
const ROOT_ENV = resolve(__dirname, '..', '..', '.env')
if (existsSync(ROOT_ENV)) {
  const text = readFileSync(ROOT_ENV, 'utf8')
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    const key = line.slice(0, eq).trim()
    const value = line.slice(eq + 1).trim()
    if (!(key in process.env)) {
      process.env[key] = value.replace(/^['"]|['"]$/g, '')
    }
  }
}

/**
 * 本地开发保留同源 rewrites，方便浏览器直接打 `/v1/*`。
 * 生产部署（Admin → api.snap3d.top 独立子域）时 NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL 会被设置，
 * 前端 lib/api.ts 直接 fetch 子域，不再需要 Next.js rewrites 代理。
 */
const hasPublicApiUrl = Boolean(process.env.NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL)

const nextConfig: NextConfig = {
  transpilePackages: ['@snap3d/shared', '@snap3d/ui', '@snap3d/scene'],
  async rewrites() {
    if (hasPublicApiUrl) {
      return [{ source: '/favicon.ico', destination: '/favicon.svg' }]
    }
    const apiBaseUrl = process.env.S3D_SERVER_API_BASE_URL ?? 'http://localhost:3001'
    return [
      { source: '/v1/:path*', destination: `${apiBaseUrl}/v1/:path*` },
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
