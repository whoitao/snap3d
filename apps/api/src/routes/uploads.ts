import {
  AVATAR_UPLOAD_MAX_BYTES,
  AVATAR_UPLOAD_MIME_TYPES,
  ERROR_CODES,
  MODEL_UPLOAD_MAX_BYTES,
  ModelValidationError,
  TEXTURE_UPLOAD_MAX_BYTES,
  TEXTURE_UPLOAD_MIME_TYPES,
  detectModelFormat,
  inspectModelBytes,
  successResponse,
  type AvatarUploadResult,
  type ModelManifest,
  type ModelUploadResult,
  type TextureUploadResult,
} from '@snap3d/shared'
import {
  removeProjectModel,
  removePublicImage,
  uploadProjectModel,
  uploadPublicImage,
} from '@snap3d/db'
import { Hono, type MiddlewareHandler } from 'hono'

import { fail, type AppContext } from '../http'
import type { ModelStore } from '../models/store'
import type { ProjectStore } from '../projects/store'
import type { AppEnv } from '../types'
import { createDrizzleTextureQuota, type TextureUsageCounter } from '../uploads/quota'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface UploadRouteOptions {
  store: ProjectStore
  requireSession: MiddlewareHandler<AppEnv>
  requireCsrf: MiddlewareHandler<AppEnv>
  /** 测试注入；默认按 `project_textures` 台账统计。 */
  quota?: TextureUsageCounter
  /** D12：模型上传台账；测试可注入内存实现。 */
  modelStore: ModelStore
}

function isAllowedMimeType(value: string): boolean {
  return (TEXTURE_UPLOAD_MIME_TYPES as readonly string[]).includes(value)
}

function quotaFailure(c: AppContext, usage: TextureUploadResult['usage']) {
  return fail(
    c,
    ERROR_CODES.RATE_LIMITED,
    429,
    `贴图配额已用尽：${usage.count}/${usage.maxFiles} 个，${usage.bytes}/${usage.maxBytes} 字节`,
    {
      usedFiles: String(usage.count),
      limitFiles: String(usage.maxFiles),
      usedBytes: String(usage.bytes),
      limitBytes: String(usage.maxBytes),
    },
  )
}

/**
 * B5 用户贴图上传：登录用户在自己项目的编辑器内上传 PBR 贴图。
 * - 只接受 png/jpeg/webp 且 ≤ 2 MB；
 * - 每个项目 50 个文件 / 20 MB；额度按 `project_textures` 台账统计；
 * - 二进制进对象存储，数据库只记路径、字节数与 MIME；
 * - 项目归属校验在落库前完成，越权访问他人项目返回 403。
 */
export function createUploadRouter(options: UploadRouteOptions) {
  const router = new Hono<AppEnv>()
  const quota = options.quota ?? createDrizzleTextureQuota()
  const modelStore = options.modelStore

  router.post('/uploads/texture', options.requireSession, options.requireCsrf, async (c) => {
    const ownerId = c.get('user').id

    let form: FormData
    try {
      form = await c.req.formData()
    } catch {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '请求必须是 multipart/form-data')
    }

    const projectId = String(form.get('projectId') ?? '').trim()
    if (!UUID_PATTERN.test(projectId)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '缺少合法的 projectId', {
        projectId: '缺少合法的 projectId',
      })
    }

    const project = await options.store.findProjectForOwner(projectId, ownerId)
    if (!project) {
      const exists = await options.store.projectExists(projectId)
      return exists ? fail(c, ERROR_CODES.FORBIDDEN, 403) : fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const file = form.get('file')
    if (!(file instanceof File)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '缺少 file 字段', {
        file: '缺少 file 字段',
      })
    }
    if (!isAllowedMimeType(file.type)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '仅支持 PNG / JPEG / WebP', {
        file: '仅支持 PNG / JPEG / WebP',
      })
    }
    if (file.size > TEXTURE_UPLOAD_MAX_BYTES) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '贴图不能超过 2 MB', {
        file: '贴图不能超过 2 MB',
      })
    }

    const usage = await quota.usage(projectId)
    if (usage.count + 1 > usage.maxFiles || usage.bytes + file.size > usage.maxBytes) {
      return quotaFailure(c, usage)
    }

    let uploaded: { path: string } | null = null
    try {
      uploaded = await uploadPublicImage(await file.arrayBuffer(), file.type, 'textures')
      await quota.record({
        projectId,
        ownerId,
        url: uploaded.path,
        bytes: file.size,
        mimeType: file.type,
      })

      const result: TextureUploadResult = {
        path: uploaded.path,
        bytes: file.size,
        mimeType: file.type as TextureUploadResult['mimeType'],
        usage: {
          count: usage.count + 1,
          bytes: usage.bytes + file.size,
          maxFiles: usage.maxFiles,
          maxBytes: usage.maxBytes,
        },
      }
      return c.json(successResponse(result), 201)
    } catch (error) {
      console.error('[snap3d-api] upload project texture failed', error)
      // 落库失败时回收刚上传的对象，避免存储里留下无台账的孤儿文件。
      if (uploaded) {
        try {
          await removePublicImage(uploaded.path, 'textures')
        } catch (removeError) {
          console.error('[snap3d-api] rollback texture upload failed', uploaded.path, removeError)
        }
      }
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '贴图上传失败')
    }
  })

  /**
   * 用户头像上传：客户端已裁剪为 180×180 并压缩到 10KB 以内，服务端只做兜底校验。
   * - png/jpeg/webp，≤ 64 KB；
   * - 二进制进对象存储，资料接口只保存相对路径。
   */
  router.post('/uploads/avatar', options.requireSession, options.requireCsrf, async (c) => {
    let form: FormData
    try {
      form = await c.req.formData()
    } catch {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '请求必须是 multipart/form-data')
    }

    const file = form.get('file')
    if (!(file instanceof File)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '缺少 file 字段', {
        file: '缺少 file 字段',
      })
    }
    if (!(AVATAR_UPLOAD_MIME_TYPES as readonly string[]).includes(file.type)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '仅支持 PNG / JPEG / WebP', {
        file: '仅支持 PNG / JPEG / WebP',
      })
    }
    if (file.size > AVATAR_UPLOAD_MAX_BYTES) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '头像不能超过 64 KB', {
        file: '头像不能超过 64 KB',
      })
    }

    try {
      const uploaded = await uploadPublicImage(await file.arrayBuffer(), file.type, 'avatars')
      const result: AvatarUploadResult = {
        path: uploaded.path,
        bytes: file.size,
        mimeType: file.type,
      }
      return c.json(successResponse(result), 201)
    } catch (error) {
      console.error('[snap3d-api] upload avatar failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '头像上传失败')
    }
  })

  /**
   * D12.1/D12.3：导入模型上传。
   * - 单文件 25MB，每项目 50 个 / 100MB，单模型 150k 三角面；
   * - 服务端重新解析/校验，不信任客户端统计；损坏、压缩、外链、动画模型直接拒绝；
   * - 先上传对象再落库，落库失败时按路径回滚，避免无台账孤儿文件。
   */
  router.post('/uploads/model', options.requireSession, options.requireCsrf, async (c) => {
    const ownerId = c.get('user').id

    let form: FormData
    try {
      form = await c.req.formData()
    } catch {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '请求必须是 multipart/form-data')
    }

    const projectId = String(form.get('projectId') ?? '').trim()
    if (!UUID_PATTERN.test(projectId)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '缺少合法的 projectId', {
        projectId: '缺少合法的 projectId',
      })
    }

    const project = await options.store.findProjectForOwner(projectId, ownerId)
    if (!project) {
      const exists = await options.store.projectExists(projectId)
      return exists ? fail(c, ERROR_CODES.FORBIDDEN, 403) : fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const file = form.get('file')
    if (!(file instanceof File)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '缺少 file 字段', {
        file: '缺少 file 字段',
      })
    }
    if (file.size > MODEL_UPLOAD_MAX_BYTES) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 413, '模型不能超过 25 MB', {
        file: '模型不能超过 25 MB',
      })
    }

    const format = detectModelFormat(file.name, file.type)
    if (!format) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '仅支持 GLB / glTF / OBJ / STL', {
        file: '仅支持 GLB / glTF / OBJ / STL',
      })
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    let info
    try {
      info = inspectModelBytes(bytes, format)
    } catch (error) {
      if (error instanceof ModelValidationError) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, error.message, {
          file: error.message,
          code: error.code,
        })
      }
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '模型文件无法解析')
    }

    const usage = await modelStore.usage(projectId)
    if (usage.count + 1 > usage.maxFiles || usage.bytes + bytes.byteLength > usage.maxBytes) {
      return fail(
        c,
        ERROR_CODES.RATE_LIMITED,
        429,
        `模型配额已用尽：${usage.count}/${usage.maxFiles} 个，${usage.bytes}/${usage.maxBytes} 字节`,
        {
          usedFiles: String(usage.count),
          limitFiles: String(usage.maxFiles),
          usedBytes: String(usage.bytes),
          limitBytes: String(usage.maxBytes),
        },
      )
    }

    const baseName = file.name.split(/[\\/]/).pop() ?? 'model'
    const name =
      Array.from(baseName)
        .filter((char) => char.charCodeAt(0) > 31)
        .join('')
        .trim()
        .slice(0, 160) || `model.${format}`

    let uploaded: { path: string } | null = null
    try {
      uploaded = await uploadProjectModel(
        projectId,
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        format,
      )
      const model: ModelManifest = await modelStore.record({
        projectId,
        ownerId,
        name,
        format,
        path: uploaded.path,
        bytes: bytes.byteLength,
        triangleCount: info.triangleCount,
        vertexCount: info.vertexCount,
        meshCount: info.meshCount,
      })

      const result: ModelUploadResult = {
        model,
        usage: {
          count: usage.count + 1,
          bytes: usage.bytes + bytes.byteLength,
          maxFiles: usage.maxFiles,
          maxBytes: usage.maxBytes,
        },
      }
      return c.json(successResponse(result), 201)
    } catch (error) {
      console.error('[snap3d-api] upload project model failed', error)
      if (uploaded) {
        try {
          await removeProjectModel(uploaded.path)
        } catch (removeError) {
          console.error('[snap3d-api] rollback model upload failed', uploaded.path, removeError)
        }
      }
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '模型上传失败')
    }
  })

  return router
}
