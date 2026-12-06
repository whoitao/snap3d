import {
  ASSET_THUMBNAIL_MAX_BYTES,
  ERROR_CODES,
  buildPagination,
  computeAssetMetrics,
  createUserAssetBodySchema,
  resolveLocale,
  successResponse,
  userAssetListQuerySchema,
} from '@snap3d/shared'
import { removePublicImage, uploadPublicImage } from '@snap3d/db'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'

import type { ContentStore } from '../content/store'
import { fail, readJson, type AppContext } from '../http'
import type { AssetModelStore } from '../models/asset-store'
import type { ProjectStore } from '../projects/store'
import type { AppEnv } from '../types'

export interface LibraryUserRouteOptions {
  contentStore: ContentStore
  projectStore: ProjectStore
  /** C3.4：校验组合素材里的模型引用必须是公共模型素材。 */
  assetStore?: AssetModelStore
  requireSession: MiddlewareHandler<AppEnv>
  requireCsrf: MiddlewareHandler<AppEnv>
}

function readQuery<T>(
  c: AppContext,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; message: string } {
  const parsed = schema.safeParse(c.req.query())
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, message: issue?.message ?? '查询参数不合法' }
  }
  return { ok: true, data: parsed.data }
}

const DATA_URL_PATTERN = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/

/** 只接受 WebGL canvas 导出的三种格式，并校验文件头，避免把任意字节伪装成图片。 */
function decodeThumbnail(
  value: string,
): { ok: true; bytes: Uint8Array; mime: string } | { ok: false; message: string } {
  const match = DATA_URL_PATTERN.exec(value)
  if (!match) return { ok: false, message: '缩略图必须是 WebP / PNG / JPEG 的 base64 data URL' }

  const bytes = Buffer.from(match[2]!, 'base64')
  if (bytes.byteLength === 0) return { ok: false, message: '缩略图内容为空' }
  if (bytes.byteLength > ASSET_THUMBNAIL_MAX_BYTES) {
    return {
      ok: false,
      message: `缩略图不能超过 ${Math.round(ASSET_THUMBNAIL_MAX_BYTES / 1024)} KB`,
    }
  }

  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50

  const declared = match[1]!
  const detected = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : null
  if (!detected || detected !== declared) {
    return { ok: false, message: '缩略图格式与内容不一致' }
  }

  return { ok: true, bytes, mime: detected }
}

/**
 * C1a：登录用户在编辑器内「存为素材」。
 * - 项目归属与分类合法性全部在服务端校验；
 * - key 由服务端生成，审核状态固定 pending，来源 editor；
 * - 缩略图由浏览器 WebGL 生成后以 data URL 回传，这里只负责校验与落公开桶。
 */
export function createLibraryUserRouter(options: LibraryUserRouteOptions) {
  const router = new Hono<AppEnv>()
  const { contentStore, projectStore } = options

  router.post('/library/assets', options.requireSession, options.requireCsrf, async (c) => {
    const ownerId = c.get('user').id
    const body = await readJson(c, createUserAssetBodySchema)
    if (body.ok === false) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)
    }

    const project = await projectStore.findProjectForOwner(body.data.projectId, ownerId)
    if (!project) {
      const exists = await projectStore.projectExists(body.data.projectId)
      return exists ? fail(c, ERROR_CODES.FORBIDDEN, 403) : fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const projectType = await contentStore.findProjectTypeById(project.projectTypeId)
    if (!projectType) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '项目类型不存在')
    }

    const categories = projectType.config.assetCategories
    if (categories.length > 0 && !categories.some((item) => item.key === body.data.category)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '分类不属于当前项目类型', {
        category: '分类不属于当前项目类型',
      })
    }

    if (options.assetStore) {
      const modelIds = new Set(
        body.data.geometry.nodes.flatMap((node) =>
          node.type === 'mesh' && node.geometry?.kind === 'model' ? [node.geometry.modelId] : [],
        ),
      )
      for (const modelId of modelIds) {
        if (!(await options.assetStore.findManifestById(modelId))) {
          const message = '项目私有模型不能直接存为素材，请先上传为公共模型素材'
          return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, message, { geometry: message })
        }
      }
    }

    const meta = computeAssetMetrics(body.data.geometry)
    const limits = projectType.config.sceneLimits
    if (meta.metrics.nodes > limits.maxNodes) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, `节点数量不能超过 ${limits.maxNodes}`, {
        geometry: `节点数量不能超过 ${limits.maxNodes}`,
      })
    }
    if (meta.metrics.triangles > limits.maxTriangles) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, `三角面不能超过 ${limits.maxTriangles}`, {
        geometry: `三角面不能超过 ${limits.maxTriangles}`,
      })
    }

    let uploaded: { path: string } | null = null
    if (body.data.thumbnail) {
      const decoded = decodeThumbnail(body.data.thumbnail)
      if (decoded.ok === false) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, decoded.message, {
          thumbnail: decoded.message,
        })
      }
      try {
        uploaded = await uploadPublicImage(decoded.bytes, decoded.mime, 'thumbnails')
      } catch (error) {
        console.error('[snap3d-api] upload asset thumbnail failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '缩略图上传失败')
      }
    }

    try {
      const created = await contentStore.createUserAsset(
        {
          ownerId,
          projectTypeId: project.projectTypeId,
          name: body.data.name,
          description: body.data.description,
          category: body.data.category,
          geometry: body.data.geometry,
          thumbnailUrl: uploaded?.path ?? null,
        },
        resolveLocale(c.req.header('accept-language')),
      )
      return c.json(successResponse(created), 201)
    } catch (error) {
      console.error('[snap3d-api] create user asset failed', error)
      if (uploaded) {
        try {
          await removePublicImage(uploaded.path, 'thumbnails')
        } catch (removeError) {
          console.error('[snap3d-api] rollback asset thumbnail failed', uploaded.path, removeError)
        }
      }
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '素材保存失败')
    }
  })

  router.get('/library/my-assets', options.requireSession, async (c) => {
    const query = readQuery(c, userAssetListQuerySchema)
    if (query.ok === false) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)
    }

    const { page, limit } = query.data
    const { items, total } = await contentStore.listUserAssets(
      c.get('user').id,
      query.data,
      resolveLocale(c.req.header('accept-language')),
    )

    return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
  })

  return router
}
