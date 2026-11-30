import { getRequestListener } from '@hono/node-server'

import { createApp } from './app'
import { bootstrapEnv, loadEnv } from './env'

// Vercel 上没有 .env 文件（环境变量由 Vercel Dashboard 注入），
// 但本地/CI 开发时 .env 可能在仓库根目录。bootstrapEnv 会在找不到文件时静默跳过。
try {
  bootstrapEnv()
} catch {
  // process.loadEnvFile 在 Node <22 不存在，ignore
}

const app = createApp()

/**
 * Vercel Node Runtime (Node 20+) handler。
 * @hono/node-server 的 getRequestListener 把 Hono fetch 签名
 * 自动适配成 (IncomingMessage, ServerResponse) 签名，
 * 这是 Vercel Node Runtime 唯一能识别的 handler 签名。
 */
export default getRequestListener(app.fetch)

// 本地/常驻进程监听端口；Vercel 环境（process.env.VERCEL）自动跳过
if (!process.env.VERCEL) {
  const env = loadEnv()
  const { serve } = await import('@hono/node-server')
  serve({ fetch: app.fetch, port: env.PORT }, (info) => {
    console.log(`[snap3d-api] listening on http://localhost:${info.port}`)
  })
}
