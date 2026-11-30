import { createApp } from './app'
import { bootstrapEnv, loadEnv } from './env'

bootstrapEnv()

const env = loadEnv()
const app = createApp()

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
