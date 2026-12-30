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

/** 桌面端「关于」面板显示的 Web 构建标识。 */
const webBuild =
  process.env.NEXT_PUBLIC_S3D_WEB_BUILD || process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'dev'

/**
 * next/image 远程图片白名单：内容与项目缩略图存放在 Supabase Storage，
 * 只放行配置的 Supabase 主机，避免把所有远程域名都开放给图片优化器。
 */
const imageRemotePatterns: { protocol: 'http' | 'https'; hostname: string }[] = []
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
if (supabaseUrl) {
  try {
    const parsed = new URL(supabaseUrl)
    imageRemotePatterns.push({
      protocol: parsed.protocol.replace(':', '') as 'http' | 'https',
      hostname: parsed.hostname,
    })
  } catch {
    // 非法 URL 时忽略，退化为仅同源图片。
  }
}

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_S3D_WEB_BUILD: webBuild,
  },
  images: {
    remotePatterns: imageRemotePatterns,
  },
  transpilePackages: ['@snap3d/shared', '@snap3d/scene', '@snap3d/ui'],
  // /docs 在服务端读取 Markdown，部署时需把 docs 目录一并打进产物；
  // /llms-full.txt 直接输出英文手册原文，同样需要该文件随部署打包。
  outputFileTracingIncludes: {
    '/docs': ['./docs/**/*.md'],
    '/llms-full.txt': ['./docs/manual.en.md'],
  },
  async rewrites() {
    if (hasPublicApiUrl) {
      return [{ source: '/favicon.ico', destination: '/favicon.svg' }]
    }
    const apiBaseUrl = process.env.S3D_SERVER_API_BASE_URL ?? 'http://localhost:6037'
    return [
      { source: '/v1/:path*', destination: `${apiBaseUrl}/v1/:path*` },
      { source: '/favicon.ico', destination: '/favicon.svg' },
    ]
  },
}

export default nextConfig
