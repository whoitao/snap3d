import { createApp } from './app'
import { bootstrapEnv, loadEnv } from './env'

bootstrapEnv()

const env = loadEnv()
const app = createApp()

/**
 * Vercel Node Serverless Function 入口。
 * Vercel 要求默认导出是 async function handler(request: Request) 返回 Response。
 * Hono app.fetch 的签名刚好匹配，直接透传即可。
 *
 * 本地开发不走这里，由下面的 @hono/node-server 监听端口。
 */
export default async function handler(request: Request): Promise<Response> {
  return app.fetch(request)
}

// 兼容直接 import app 的场景（测试 / 内部 require）
export { app }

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
