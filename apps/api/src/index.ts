import { Hono } from 'hono'

import { createApp } from './app'
import { bootstrapEnv, loadEnv } from './env'

// Vercel 上没有 .env 文件（环境变量由 Vercel Dashboard 注入），
// 但本地/CI 开发时 .env 可能在仓库根目录。bootstrapEnv 会在找不到文件时静默跳过。
try {
  bootstrapEnv()
} catch {
  // process.loadEnvFile 在 Node <22 不存在，ignore
}

const env = loadEnv()
const app: Hono = createApp()

// Vercel 的 Hono 零配置部署要求入口导入 hono 并默认导出应用实例。
export default app

// 本地/常驻进程才真正监听端口；Vercel 函数由平台调用 fetch handler。
if (!process.env.VERCEL) {
  void import('@hono/node-server')
    .then(({ serve }) => {
      serve({ fetch: app.fetch, port: env.PORT }, (info) => {
        console.log(`[snap3d-api] listening on http://localhost:${info.port}`)
      })
    })
    .catch((error) => {
      console.error('[snap3d-api] failed to start local server', error)
    })
}
