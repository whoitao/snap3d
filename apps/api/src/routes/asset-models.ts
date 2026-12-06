import {
  ADMIN_PERMISSIONS,
  AUDIT_ACTIONS,
  ERROR_CODES,
  MODEL_MAX_TRIANGLES,
  MODEL_UPLOAD_MAX_BYTES,
  ModelValidationError,
  assetModelListQuerySchema,
  buildPagination,
  createAssetModelBodySchema,
  detectModelFormat,
  inspectModelManifest,
  successResponse,
  updateAssetModelBodySchema,
  type AssetModelUploadResult,
  type CompositeNode,
  type CreateAssetPresetBody,
} from '@snap3d/shared'
import { removeProjectModel, uploadAssetModel } from '@snap3d/db'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'

import { recordAudit } from '../audit'
import { requireCsrf, requirePermission } from '../auth/guards'
import type { ContentStore } from '../content/store'
import { fail, readClientIp, readJson, type AppContext } from '../http'
import type { AssetModelStore } from '../models/asset-store'
import type { AppEnv } from '../types'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_ASSET_MODEL_MESHES = 50

export interface AssetModelRouteOptions {
  store: AssetModelStore
  contentStore: ContentStore
  requireSession: MiddlewareHandler<AppEnv>
  /** 测试注入；默认写公开模型桶 `models/assets/`。 */
  upload?: typeof uploadAssetModel
  /** 测试注入；默认删除公开模型桶对象。 */
  removeUploaded?: typeof removeProjectModel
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

function readId(c: AppContext): string | null {
  const id = c.req.param('id') ?? ''
  return UUID_PATTERN.test(id) ? id : null
}

function readBoolean(value: FormDataEntryValue | null, fallback: boolean): boolean {
  if (value === null) return fallback
  const normalized = String(value).trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  return fallback
}

function readOptionalText(value: FormDataEntryValue | null): string | null {
  if (value === null) return null
  const text = String(value).trim()
  return text ? text : null
}

/**
 * C1.3：模型素材台账。
 *
 * - multipart 上传 GLB/glTF/OBJ/STL，服务端重新解析，不信任客户端统计；
 * - 单文件 25 MB、150k 三角面、50 mesh，超限 422 且不落库；
 * - 上传成功后按 manifest 自动生成 composite 素材草稿（每个 mesh 一个节点）；
 * - 与项目私有 `project_models` 完全隔离，配额与清理逻辑不受影响。
 */
export function createAssetModelRouter(options: AssetModelRouteOptions) {
  const { store, contentStore } = options
  const upload = options.upload ?? uploadAssetModel
  const removeUploaded = options.removeUploaded ?? removeProjectModel
  const router = new Hono<AppEnv>()

  router.use('*', options.requireSession, requireCsrf())

  const auditContext = (c: AppContext) => ({
    actorId: c.get('user').id,
    actorEmail: c.get('user').email,
    ip: readClientIp(c),
    userAgent: c.req.header('user-agent') ?? null,
    requestId: c.get('requestId'),
  })

  router.get('/asset-models', requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ), async (c) => {
    const query = readQuery(c, assetModelListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.list(query.data)

    return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
  })

  router.post('/asset-models', requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE), async (c) => {
    let form: FormData
    try {
      form = await c.req.formData()
    } catch {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '请求必须是 multipart/form-data')
    }

    const body = createAssetModelBodySchema.safeParse({
      key: String(form.get('key') ?? '').trim(),
      name: String(form.get('name') ?? '').trim(),
      license: readOptionalText(form.get('license')),
      licenseUrl: readOptionalText(form.get('licenseUrl')),
      vendor: readOptionalText(form.get('vendor')),
      isActive: readBoolean(form.get('isActive'), true),
    })
    if (!body.success) {
      const issue = body.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '上传参数不合法', {
        [issue?.path.join('.') || 'form']: issue?.message ?? '上传参数不合法',
      })
    }

    if (await store.findByKey(body.data.key)) {
      return fail(c, ERROR_CODES.INVALID_STATE, 409, '模型键已存在', { key: '模型键已存在' })
    }

    const file = form.get('file')
    if (!(file instanceof File)) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '缺少 file 字段', {
        file: '缺少 file 字段',
      })
    }
    if (file.size > MODEL_UPLOAD_MAX_BYTES) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '模型不能超过 25 MB', {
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
      info = inspectModelManifest(bytes, format)
    } catch (error) {
      if (error instanceof ModelValidationError) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, error.message, {
          file: error.message,
          code: error.code,
        })
      }
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, '模型文件无法解析')
    }

    if (info.meshCount > MAX_ASSET_MODEL_MESHES || info.nodes.length > MAX_ASSET_MODEL_MESHES) {
      return fail(
        c,
        ERROR_CODES.VALIDATION_FAILED,
        422,
        `模型 mesh 数量 ${Math.max(info.meshCount, info.nodes.length)} 超过上限 ${MAX_ASSET_MODEL_MESHES}`,
        { file: `mesh 数量超过上限 ${MAX_ASSET_MODEL_MESHES}` },
      )
    }
    if (info.triangleCount > MODEL_MAX_TRIANGLES) {
      return fail(
        c,
        ERROR_CODES.VALIDATION_FAILED,
        422,
        `模型三角面 ${info.triangleCount} 超过上限 ${MODEL_MAX_TRIANGLES}`,
        { file: `三角面超过上限 ${MODEL_MAX_TRIANGLES}` },
      )
    }

    const projectTypeId = readOptionalText(form.get('projectTypeId'))
    if (projectTypeId) {
      if (!UUID_PATTERN.test(projectTypeId)) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'projectTypeId 必须是 UUID', {
          projectTypeId: 'projectTypeId 必须是 UUID',
        })
      }
      if (!(await contentStore.findProjectTypeById(projectTypeId))) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
          projectTypeId: '项目类型不存在',
        })
      }
    }

    const materialId = readOptionalText(form.get('materialId'))
    if (materialId) {
      if (!UUID_PATTERN.test(materialId)) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'materialId 必须是 UUID', {
          materialId: 'materialId 必须是 UUID',
        })
      }
      if (!(await contentStore.findMaterialById(materialId))) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '默认材质不存在', {
          materialId: '默认材质不存在',
        })
      }
    }

    const category = (readOptionalText(form.get('category')) ?? 'model').slice(0, 40)
    const createDraft = readBoolean(form.get('createDraft'), true)

    let uploaded: { path: string } | null = null
    let recorded: Awaited<ReturnType<AssetModelStore['record']>> | null = null
    try {
      uploaded = await upload(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        format,
      )

      const model = await store.record({
        key: body.data.key,
        name: body.data.name,
        format,
        path: uploaded.path,
        bytes: bytes.byteLength,
        triangleCount: info.triangleCount,
        vertexCount: info.vertexCount,
        meshCount: Math.max(info.meshCount, info.nodes.length),
        manifest: { format, ...info },
        license: body.data.license,
        licenseUrl: body.data.licenseUrl,
        vendor: body.data.vendor,
        isActive: body.data.isActive,
        createdBy: c.get('user').id,
      })
      recorded = model

      let draftAsset: AssetModelUploadResult['draftAsset'] = null
      if (createDraft && !(await contentStore.findAssetByKey(body.data.key))) {
        const nodes: CompositeNode[] = info.nodes
          .slice(0, MAX_ASSET_MODEL_MESHES)
          .map((node, index) => ({
            id: `n_${index + 1}`,
            name: node.name.slice(0, 120),
            parentId: null,
            type: 'mesh',
            transform: {
              position: node.position,
              rotation: node.rotation,
              scale: node.scale,
            },
            geometry: {
              kind: 'model',
              modelId: model.id,
              meshKey: node.meshKey,
            },
            visible: true,
            castShadow: true,
            receiveShadow: true,
          }))

        if (nodes.length > 0) {
          const input: CreateAssetPresetBody = {
            key: body.data.key,
            projectTypeId,
            category,
            name: body.data.name,
            kind: 'composite',
            geometry: { kind: 'composite', nodes },
            materialId,
            thumbnailUrl: null,
            triangleCount: info.triangleCount,
            familyKey: null,
            variantParams: {},
            tags: [],
            isActive: body.data.isActive,
            sortOrder: 0,
          }
          draftAsset = await contentStore.createAsset(input, 'zh-CN')
        }
      }

      await recordAudit(contentStore, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.ASSET_CREATE,
        targetType: 'asset_model',
        targetId: model.id,
        metadata: {
          key: model.key,
          name: model.name,
          draftAssetId: draftAsset?.id ?? null,
        },
      })

      return c.json(successResponse({ model, draftAsset }), 201)
    } catch (error) {
      console.error('[snap3d-api] upload asset model failed', error)
      if (recorded) {
        try {
          await store.remove(recorded.id)
        } catch (removeError) {
          console.error('[snap3d-api] rollback asset model row failed', recorded.id, removeError)
        }
      }
      if (uploaded) {
        try {
          await removeUploaded(uploaded.path)
        } catch (removeError) {
          console.error(
            '[snap3d-api] rollback asset model upload failed',
            uploaded.path,
            removeError,
          )
        }
      }
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '模型上传失败')
    }
  })

  router.patch(
    '/asset-models/:id',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateAssetModelBodySchema)
      if (body.ok === false) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)
      }

      if (body.data.key !== undefined && body.data.key !== existing.key) {
        const duplicate = await store.findByKey(body.data.key)
        if (duplicate && duplicate.id !== id) {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '模型键已存在', { key: '模型键已存在' })
        }
      }

      const updated = await store.update(id, body.data)
      if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      return c.json(successResponse(updated))
    },
  )

  return router
}
