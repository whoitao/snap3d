import type { NextConfig } from 'next'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * monorepo 共享根目录 .env：next dev 在 apps/web 下运行，默认只找 apps/web/.env*，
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
 * 生产部署（Web → api.snap3d.top 独立子域）时 NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL 会被设置，
 * 前端 lib/api.ts 直接 fetch 子域，不再需要 Next.js rewrites 代理。
 */
const hasPublicApiUrl = Boolean(process.env.NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL)

/**
 * 桌面端发布清单托管在 GitHub Release；同源代理给下载页与 Tauri updater 使用，
 * 避免浏览器跨域，也不用每次发版手动同步站点文件。
 */
const DESKTOP_RELEASES_BASE = 'https://github.com/whoitao/snap3d/releases/latest/download'
const desktopRewrites = [
  { source: '/desktop/latest.json', destination: `${DESKTOP_RELEASES_BASE}/latest.json` },
  { source: '/desktop/releases.json', destination: `${DESKTOP_RELEASES_BASE}/desktop.json` },
]

/** 桌面端「关于」面板显示的 Web 构建标识。 */
const webBuild =
  process.env.NEXT_PUBLIC_S3D_WEB_BUILD || process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'dev'

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_S3D_WEB_BUILD: webBuild,
  },
  transpilePackages: ['@snap3d/shared', '@snap3d/scene', '@snap3d/ui'],
  // /docs 在服务端读取 Markdown，部署时需把 docs 目录一并打进产物。
  outputFileTracingIncludes: {
    '/docs': ['./docs/**/*.md'],
  },
  async rewrites() {
    if (hasPublicApiUrl) {
      return [{ source: '/favicon.ico', destination: '/favicon.svg' }, ...desktopRewrites]
    }
    const apiBaseUrl = process.env.S3D_SERVER_API_BASE_URL ?? 'http://localhost:3001'
    return [
      { source: '/v1/:path*', destination: `${apiBaseUrl}/v1/:path*` },
      { source: '/favicon.ico', destination: '/favicon.svg' },
      ...desktopRewrites,
    ]
  },
}

export default nextConfig
