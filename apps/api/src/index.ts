import { getRequestListener } from '@hono/node-server'

import { createApp } from './app'
import { bootstrapEnv, loadEnv } from './env'

bootstrapEnv()

const env = loadEnv()
const app = createApp()

/**
 * Vercel Node Serverless Function 入口。
 *
 * Vercel Node Runtime 期望签名 (req: IncomingMessage, res: ServerResponse)。
 * getRequestListener 把 Hono app.fetch (Web Fetch API) 自动适配成 Node 签名：
 *   IncomingMessage → Web Request → app.fetch → Web Response → ServerResponse
 *
 * 这样 pg 等原生 Node 依赖也能正常用（Edge Runtime 不支持）。
 */
export default getRequestListener(app.fetch)

// 兼容直接 import app 的场景（测试 / 内部调用）
export { app }

// 本地开发：@hono/node-server 监听端口
// Vercel 环境：VERCEL 自动为 true，跳过监听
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
