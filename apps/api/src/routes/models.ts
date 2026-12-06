import { ERROR_CODES, successResponse } from '@snap3d/shared'
import { Hono } from 'hono'

import { fail, type AppContext } from '../http'
import type { AssetModelStore } from '../models/asset-store'
import type { ModelStore } from '../models/store'
import type { AppEnv } from '../types'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ModelRouteOptions {
  store: ModelStore
  /** C1.3：公共素材模型；命中时优先于项目私有模型。 */
  assetStore?: AssetModelStore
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
    // C1.3：素材模型与项目模型共用公开 manifest 接口，先查素材台账。
    const assetModel = options.assetStore ? await options.assetStore.findManifestById(id) : null
    if (assetModel) return c.json(successResponse(assetModel))

    const model = await options.store.findById(id)
    if (!model) {
      return fail(c, ERROR_CODES.NOT_FOUND, 404, '模型不存在或已被删除')
    }
    return c.json(successResponse(model))
  })

  return router
}
