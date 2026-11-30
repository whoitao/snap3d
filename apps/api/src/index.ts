import { createApp } from './app'
import { bootstrapEnv, loadEnv } from './env'

bootstrapEnv()

const env = loadEnv()
const app = createApp()

export { app }
export default app

// 本地 dev 监听端口，Vercel 跳过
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
