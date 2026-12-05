import { ERROR_CODES, successResponse } from '@snap3d/shared'
import { Hono } from 'hono'

import { fail, type AppContext } from '../http'
import type { ModelStore } from '../models/store'
import type { AppEnv } from '../types'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ModelRouteOptions {
  store: ModelStore
}

/**
 * D12.6：分享页/缩略图所需的模型 manifest。
 * 模型桶是随机路径公开读；这里只暴露 id、格式、统计与存储路径，不暴露归属用户。
 */
export function createModelRouter(options: ModelRouteOptions) {
  const router = new Hono<AppEnv>()

  router.get('/library/models/:id', async (c: AppContext) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_PATTERN.test(id)) {
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }
    const model = await options.store.findById(id)
    if (!model) {
      return fail(c, ERROR_CODES.NOT_FOUND, 404, '模型不存在或已被删除')
    }
    return c.json(successResponse(model))
  })

  return router
}
