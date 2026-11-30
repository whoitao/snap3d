/**
 * Vercel Node Serverless Function handler.
 * Vercel 会先跑 `pnpm --filter @snap3d/api build` 生成 dist，
 * 然后调用本文件导出的 handler。
 */
import { getRequestListener } from '@hono/node-server'
import { app } from './dist/index.js'

export default getRequestListener(app.fetch)
