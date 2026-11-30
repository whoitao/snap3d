/**
 * Vercel 入口：优先命中本文件（根目录 index 优先于 src/index）。
 * 直接复用 tsup 产物，避免 Vercel 把 @snap3d 工作区 TS 包当外部依赖，
 * 导致运行时找不到 packages 下的 TS 源码。dist 由 build 命令在部署前生成。
 */
import { Hono } from 'hono'

import app from './dist/index.js'

export { Hono }
export default app
