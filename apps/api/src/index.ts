import { serve } from '@hono/node-server'

import { createApp } from './app'
import { bootstrapEnv, loadEnv } from './env'

bootstrapEnv()

const env = loadEnv()
const app = createApp()

/**
 * Vercel Serverless Function 入口。
 *
 * Vercel 检测到默认导出是 Hono 实例时，自动适配成 Node.js Runtime handler，
 * 内部处理 IncomingMessage ↔ Web Request 转换。
 *
 * 本地开发不走这里，由下方 @hono/node-server 监听端口。
 */
export default app

// 本地/常驻进程监听端口；Vercel 环境（process.env.VERCEL=true）自动跳过
if (!process.env.VERCEL) {
  serve({ fetch: app.fetch, port: env.PORT }, (info) => {
    console.log(`[snap3d-api] listening on http://localhost:${info.port}`)
  })
}
