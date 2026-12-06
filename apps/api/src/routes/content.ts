import {
  ADMIN_PERMISSIONS,
  ASSET_THUMBNAIL_MAX_BYTES,
  AUDIT_ACTIONS,
  ERROR_CODES,
  adminProjectListQuerySchema,
  assetManifestImportBodySchema,
  assetPresetListQuerySchema,
  batchTranslationsBodySchema,
  buildPagination,
  createAssetPresetBodySchema,
  createEnvironmentBodySchema,
  createLightBodySchema,
  createMaterialBodySchema,
  createProjectTypeBodySchema,
  createSceneTemplateBodySchema,
  environmentListQuerySchema,
  hasPermission,
  inferFastenerUnit,
  lightListQuerySchema,
  materialListQuerySchema,
  projectTypeListQuerySchema,
  sceneTemplateListQuerySchema,
  successResponse,
  unpublishProjectBodySchema,
  updateAssetPresetBodySchema,
  updateEnvironmentBodySchema,
  updateLightBodySchema,
  updateMaterialBodySchema,
  updateProjectTypeBodySchema,
  updateSceneTemplateBodySchema,
  upsertTranslationBodySchema,
  validateFastenerGeometry,
  type AdminPermission,
  type AssetGeometry,
  type FastenerValidationIssue,
  type TranslationEntityType,
} from '@snap3d/shared'
import {
  IMAGE_EXTENSIONS,
  removePublicImage,
  uploadPublicImage,
  type StorageCategory,
} from '@snap3d/db'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'

import { recordAudit } from '../audit'
import { requireAnyPermission, requireCsrf, requirePermission } from '../auth/guards'
import { resolveContentLocale } from '../content/locale'
import { fail, forbidden, readClientIp, readJson, type AppContext } from '../http'
import type { AppEnv } from '../types'
import type { ContentStore, TranslationMutationStatus } from '../content/store'
import { validateSceneForType } from '../projects/scene-guard'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024
const MAX_TEXTURE_UPLOAD_BYTES = MAX_UPLOAD_BYTES
const MAX_THUMBNAIL_BYTES = ASSET_THUMBNAIL_MAX_BYTES

/** 上传成功后再删除被替换的旧图片；删除失败只记日志，不影响本次上传结果。 */
async function deleteReplacedImage(value: unknown, category: StorageCategory): Promise<void> {
  if (typeof value !== 'string') return
  const path = value.trim()
  if (!path) return

  try {
    await removePublicImage(path, category)
  } catch (error) {
    console.error(`[snap3d-api] 删除被替换的旧图片失败：${path}`, error)
  }
}

export interface ContentRouteOptions {
  store: ContentStore
  requireSession: MiddlewareHandler<AppEnv>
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

function pgErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}

function readId(c: AppContext): string | null {
  const id = c.req.param('id') ?? ''
  return UUID_PATTERN.test(id) ? id : null
}

export function createContentRouter(options: ContentRouteOptions): Hono<AppEnv> {
  const { store } = options
  const router = new Hono<AppEnv>()

  /** 后台展示语言：优先 ?locale，其次 Accept-Language，缺失回退默认语言。 */
  async function readDisplayLocale(c: AppContext): Promise<string> {
    const languages = await store.listLanguages()
    return resolveContentLocale(c.req.query('locale'), c.req.header('accept-language'), languages)
  }

  router.use('*', options.requireSession, requireCsrf())

  const auditContext = (c: AppContext) => ({
    actorId: c.get('user').id,
    actorEmail: c.get('user').email,
    ip: readClientIp(c),
    userAgent: c.req.header('user-agent') ?? null,
    requestId: c.get('requestId'),
  })

  async function ensureProjectType(projectTypeId: string | null | undefined) {
    if (!projectTypeId) return true
    return (await store.findProjectTypeById(projectTypeId)) !== null
  }

  /**
   * B2：紧固件素材入库校验。直径按项目类型内部单位换算为 mm 后须为 M3–M12；
   * 螺栓/螺钉/螺柱要求杆长 > 0，非螺柱的螺纹长度不超过杆长；螺母/垫圈的
   * 高度/厚度与覆盖尺寸可缺省，缺省时按 ISO 标准值生成。越界返回 422。
   */
  async function validateFastenerAsset(
    geometry: AssetGeometry,
    projectTypeId: string | null | undefined,
  ): Promise<FastenerValidationIssue | null> {
    const geometries =
      geometry.kind === 'composite'
        ? geometry.nodes.flatMap((node) =>
            node.geometry?.kind === 'procedural' && node.geometry.shape === 'threadedFastener'
              ? [node.geometry]
              : [],
          )
        : geometry.kind === 'procedural' && geometry.shape === 'threadedFastener'
          ? [geometry]
          : []
    if (geometries.length === 0) return null

    const projectType = projectTypeId ? await store.findProjectTypeById(projectTypeId) : null
    for (const fastener of geometries) {
      const unit = projectType?.unit ?? inferFastenerUnit(fastener.params.diameter)
      const issue = validateFastenerGeometry(fastener, unit)
      if (issue) return issue
    }
    return null
  }

  // —— 项目类型 ——
  router.get(
    '/project-types',
    requirePermission(ADMIN_PERMISSIONS.PROJECT_TYPES_READ),
    async (c) => {
      const query = readQuery(c, projectTypeListQuerySchema)
      if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

      const { page, limit } = query.data
      const { items, total } = await store.listProjectTypes(query.data, await readDisplayLocale(c))

      return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
    },
  )

  router.post(
    '/project-types',
    requirePermission(ADMIN_PERMISSIONS.PROJECT_TYPES_WRITE),
    async (c) => {
      const body = await readJson(c, createProjectTypeBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      if (await store.findProjectTypeByCode(body.data.code)) {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '项目类型代码已存在', {
          code: '项目类型代码已存在',
        })
      }

      try {
        const created = await store.createProjectType(body.data, await readDisplayLocale(c))
        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.PROJECT_TYPE_CREATE,
          targetType: 'project_type',
          targetId: created.id,
          metadata: { code: created.code, name: created.name },
        })
        return c.json(successResponse(created), 201)
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '项目类型代码已存在', {
            code: '项目类型代码已存在',
          })
        }
        console.error('[snap3d-api] create project type failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }
    },
  )

  router.patch(
    '/project-types/:id',
    requirePermission(ADMIN_PERMISSIONS.PROJECT_TYPES_WRITE),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findProjectTypeById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateProjectTypeBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      const updated = await store.updateProjectType(id, body.data, await readDisplayLocale(c))
      if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.PROJECT_TYPE_UPDATE,
        targetType: 'project_type',
        targetId: id,
        metadata: { code: updated.code, fields: Object.keys(body.data) },
      })

      return c.json(successResponse(updated))
    },
  )

  // —— 素材预设 ——
  router.get('/library/assets', requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ), async (c) => {
    const query = readQuery(c, assetPresetListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listAssets(query.data, await readDisplayLocale(c))

    return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
  })

  router.post('/library/assets', requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE), async (c) => {
    const body = await readJson(c, createAssetPresetBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    if (await store.findAssetByKey(body.data.key)) {
      return fail(c, ERROR_CODES.INVALID_STATE, 409, '素材键已存在', { key: '素材键已存在' })
    }
    if (!(await ensureProjectType(body.data.projectTypeId))) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
        projectTypeId: '项目类型不存在',
      })
    }
    if (body.data.materialId && !(await store.findMaterialById(body.data.materialId))) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '默认材质不存在', {
        materialId: '默认材质不存在',
      })
    }
    const fastenerIssue = await validateFastenerAsset(body.data.geometry, body.data.projectTypeId)
    if (fastenerIssue) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, fastenerIssue.message, {
        [fastenerIssue.field]: fastenerIssue.message,
      })
    }

    try {
      const created = await store.createAsset(body.data, await readDisplayLocale(c))
      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.ASSET_CREATE,
        targetType: 'asset_preset',
        targetId: created.id,
        metadata: { key: created.key, name: created.name },
      })
      return c.json(successResponse(created), 201)
    } catch (error) {
      if (pgErrorCode(error) === '23505') {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '素材键已存在', { key: '素材键已存在' })
      }
      console.error('[snap3d-api] create asset preset failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }
  })

  router.patch(
    '/library/assets/:id',
    // 编辑与审核共用 PATCH：先放行任一权限，再按字段做细分校验。
    requireAnyPermission(ADMIN_PERMISSIONS.LIBRARY_WRITE, ADMIN_PERMISSIONS.LIBRARY_REVIEW),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findAssetById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateAssetPresetBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)
      const patch = body.data

      const permissions = c.get('user').permissions
      const canWrite = hasPermission(permissions, ADMIN_PERMISSIONS.LIBRARY_WRITE)
      const canReview = hasPermission(permissions, ADMIN_PERMISSIONS.LIBRARY_REVIEW)
      const contentKeys = Object.keys(patch).filter(
        (key) => key !== 'reviewStatus' && key !== 'reviewNote',
      )

      if (patch.reviewStatus !== undefined && !canReview) return forbidden(c)
      if (contentKeys.length > 0 && !canWrite) return forbidden(c)

      const nextKind = patch.kind ?? existing.kind
      const nextGeometry = patch.geometry ?? existing.geometry
      if (nextKind !== nextGeometry.kind) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'kind 必须与 geometry.kind 一致', {
          kind: 'kind 必须与 geometry.kind 一致',
        })
      }

      if (patch.key !== undefined) {
        const duplicate = await store.findAssetByKey(patch.key)
        if (duplicate && duplicate.id !== id) {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '素材键已存在', { key: '素材键已存在' })
        }
      }
      if (patch.projectTypeId !== undefined && !(await ensureProjectType(patch.projectTypeId))) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
          projectTypeId: '项目类型不存在',
        })
      }
      if (
        patch.materialId !== undefined &&
        patch.materialId !== null &&
        !(await store.findMaterialById(patch.materialId))
      ) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '默认材质不存在', {
          materialId: '默认材质不存在',
        })
      }
      const fastenerIssue = await validateFastenerAsset(
        nextGeometry,
        patch.projectTypeId !== undefined ? patch.projectTypeId : existing.projectTypeId,
      )
      if (fastenerIssue) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 422, fastenerIssue.message, {
          [fastenerIssue.field]: fastenerIssue.message,
        })
      }

      try {
        const updated = await store.updateAsset(
          id,
          patch,
          await readDisplayLocale(c),
          c.get('user').id,
        )
        if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

        await recordAudit(store, {
          ...auditContext(c),
          action:
            patch.reviewStatus !== undefined
              ? AUDIT_ACTIONS.ASSET_REVIEW
              : AUDIT_ACTIONS.ASSET_UPDATE,
          targetType: 'asset_preset',
          targetId: id,
          metadata: {
            key: updated.key,
            fields: Object.keys(patch),
            ...(patch.reviewStatus !== undefined
              ? { reviewStatus: patch.reviewStatus, reviewNote: patch.reviewNote ?? null }
              : {}),
          },
        })

        return c.json(successResponse(updated))
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '素材键已存在', { key: '素材键已存在' })
        }
        console.error('[snap3d-api] update asset preset failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }
    },
  )

  // —— 内容包批量导入（C4）——
  router.post(
    '/library/assets/import-manifests',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const body = await readJson(c, assetManifestImportBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      const result = await store.importAssetManifests(
        body.data.manifests,
        body.data.dryRun,
        await readDisplayLocale(c),
      )

      if (result.applied) {
        for (const item of result.results) {
          if (item.action === 'create') {
            await recordAudit(store, {
              ...auditContext(c),
              action: AUDIT_ACTIONS.ASSET_CREATE,
              targetType: 'asset_preset',
              targetId: item.id ?? item.key,
              metadata: { key: item.key, source: 'manifest' },
            })
          } else if (item.action === 'update') {
            await recordAudit(store, {
              ...auditContext(c),
              action: AUDIT_ACTIONS.ASSET_UPDATE,
              targetType: 'asset_preset',
              targetId: item.id ?? item.key,
              metadata: { key: item.key, source: 'manifest' },
            })
          }
        }
      }

      return c.json(successResponse(result))
    },
  )

  // —— 材质模板 ——
  router.get('/library/materials', requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ), async (c) => {
    const query = readQuery(c, materialListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listMaterials(query.data, await readDisplayLocale(c))

    return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
  })

  router.post(
    '/library/materials',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const body = await readJson(c, createMaterialBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      if (await store.findMaterialByKey(body.data.key)) {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '材质键已存在', { key: '材质键已存在' })
      }
      if (!(await ensureProjectType(body.data.projectTypeId))) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
          projectTypeId: '项目类型不存在',
        })
      }

      try {
        const created = await store.createMaterial(body.data, await readDisplayLocale(c))
        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.MATERIAL_CREATE,
          targetType: 'material',
          targetId: created.id,
          metadata: { key: created.key, name: created.name },
        })
        return c.json(successResponse(created), 201)
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '材质键已存在', { key: '材质键已存在' })
        }
        console.error('[snap3d-api] create material failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }
    },
  )

  router.patch(
    '/library/materials/:id',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findMaterialById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateMaterialBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)
      const patch = body.data

      if (patch.key !== undefined) {
        const duplicate = await store.findMaterialByKey(patch.key)
        if (duplicate && duplicate.id !== id) {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '材质键已存在', { key: '材质键已存在' })
        }
      }
      if (patch.projectTypeId !== undefined && !(await ensureProjectType(patch.projectTypeId))) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
          projectTypeId: '项目类型不存在',
        })
      }

      try {
        const updated = await store.updateMaterial(id, patch, await readDisplayLocale(c))
        if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.MATERIAL_UPDATE,
          targetType: 'material',
          targetId: id,
          metadata: { key: updated.key, fields: Object.keys(patch) },
        })

        return c.json(successResponse(updated))
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '材质键已存在', { key: '材质键已存在' })
        }
        console.error('[snap3d-api] update material failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }
    },
  )

  // —— 环境预设 ——
  router.get(
    '/library/environments',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ),
    async (c) => {
      const query = readQuery(c, environmentListQuerySchema)
      if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

      const { page, limit } = query.data
      const { items, total } = await store.listEnvironments(query.data, await readDisplayLocale(c))

      return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
    },
  )

  router.post(
    '/library/environments',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const body = await readJson(c, createEnvironmentBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      if (await store.findEnvironmentByKey(body.data.key)) {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '环境键已存在', {
          key: '环境键已存在',
        })
      }
      if (!(await ensureProjectType(body.data.projectTypeId))) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
          projectTypeId: '项目类型不存在',
        })
      }

      try {
        const created = await store.createEnvironment(body.data, await readDisplayLocale(c))
        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.ENVIRONMENT_CREATE,
          targetType: 'environment',
          targetId: created.id,
          metadata: { key: created.key, name: created.name },
        })
        return c.json(successResponse(created), 201)
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '环境键已存在', {
            key: '环境键已存在',
          })
        }
        console.error('[snap3d-api] create environment failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }
    },
  )

  router.patch(
    '/library/environments/:id',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findEnvironmentById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateEnvironmentBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)
      const patch = body.data

      if (patch.key !== undefined) {
        const duplicate = await store.findEnvironmentByKey(patch.key)
        if (duplicate && duplicate.id !== id) {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '环境键已存在', {
            key: '环境键已存在',
          })
        }
      }
      if (patch.projectTypeId !== undefined && !(await ensureProjectType(patch.projectTypeId))) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
          projectTypeId: '项目类型不存在',
        })
      }

      try {
        const updated = await store.updateEnvironment(id, patch, await readDisplayLocale(c))
        if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.ENVIRONMENT_UPDATE,
          targetType: 'environment',
          targetId: id,
          metadata: { key: updated.key, fields: Object.keys(patch) },
        })

        return c.json(successResponse(updated))
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '环境键已存在', {
            key: '环境键已存在',
          })
        }
        console.error('[snap3d-api] update environment failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }
    },
  )

  // —— 灯光目录 ——
  router.get('/library/lights', requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ), async (c) => {
    const query = readQuery(c, lightListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listLights(query.data, await readDisplayLocale(c))

    return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
  })

  router.post('/library/lights', requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE), async (c) => {
    const body = await readJson(c, createLightBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    if (await store.findLightByKey(body.data.key)) {
      return fail(c, ERROR_CODES.INVALID_STATE, 409, '灯光键已存在', { key: '灯光键已存在' })
    }
    if (!(await ensureProjectType(body.data.projectTypeId))) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
        projectTypeId: '项目类型不存在',
      })
    }

    try {
      const created = await store.createLight(body.data, await readDisplayLocale(c))
      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.LIGHT_CREATE,
        targetType: 'light',
        targetId: created.id,
        metadata: { key: created.key, name: created.name },
      })
      return c.json(successResponse(created), 201)
    } catch (error) {
      if (pgErrorCode(error) === '23505') {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '灯光键已存在', { key: '灯光键已存在' })
      }
      console.error('[snap3d-api] create light failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }
  })

  router.patch(
    '/library/lights/:id',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findLightById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateLightBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)
      const patch = body.data

      if (patch.key !== undefined) {
        const duplicate = await store.findLightByKey(patch.key)
        if (duplicate && duplicate.id !== id) {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '灯光键已存在', { key: '灯光键已存在' })
        }
      }
      if (patch.projectTypeId !== undefined && !(await ensureProjectType(patch.projectTypeId))) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
          projectTypeId: '项目类型不存在',
        })
      }

      try {
        const updated = await store.updateLight(id, patch, await readDisplayLocale(c))
        if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.LIGHT_UPDATE,
          targetType: 'light',
          targetId: id,
          metadata: { key: updated.key, fields: Object.keys(patch) },
        })

        return c.json(successResponse(updated))
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '灯光键已存在', { key: '灯光键已存在' })
        }
        console.error('[snap3d-api] update light failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }
    },
  )

  // —— C1.5 场景模板：新建项目起点，scene 写入前按 v2/v3 校验 ——
  router.get('/scene-templates', requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ), async (c) => {
    const query = readQuery(c, sceneTemplateListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listSceneTemplates(query.data, await readDisplayLocale(c))

    return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
  })

  router.post('/scene-templates', requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE), async (c) => {
    const body = await readJson(c, createSceneTemplateBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    const input = body.data
    const projectType = await store.findProjectTypeById(input.projectTypeId)
    if (!projectType) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
        projectTypeId: '项目类型不存在',
      })
    }

    const checked = validateSceneForType(input.scene, projectType, input.schemaVersion)
    if (checked.ok === false) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, checked.message, checked.fields)
    }

    if (await store.findSceneTemplateByKey(input.key)) {
      return fail(c, ERROR_CODES.INVALID_STATE, 409, '模板键已存在', { key: '模板键已存在' })
    }

    try {
      const created = await store.createSceneTemplate(
        { ...input, scene: checked.scene },
        await readDisplayLocale(c),
      )
      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.SCENE_TEMPLATE_CREATE,
        targetType: 'scene_template',
        targetId: created.id,
        metadata: { key: created.key, projectTypeId: created.projectTypeId },
      })
      return c.json(successResponse(created), 201)
    } catch (error) {
      if (pgErrorCode(error) === '23505') {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '模板键或默认模板冲突：该类型已有默认模板', {
          isDefault: '该类型已有默认模板',
        })
      }
      console.error('[snap3d-api] create scene template failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }
  })

  router.patch(
    '/scene-templates/:id',
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findSceneTemplateById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateSceneTemplateBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)
      const patch = body.data

      if (patch.key !== undefined) {
        const duplicate = await store.findSceneTemplateByKey(patch.key)
        if (duplicate && duplicate.id !== id) {
          return fail(c, ERROR_CODES.INVALID_STATE, 409, '模板键已存在', {
            key: '模板键已存在',
          })
        }
      }

      const projectTypeId = patch.projectTypeId ?? existing.projectTypeId
      const projectType = await store.findProjectTypeById(projectTypeId)
      if (!projectType) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在', {
          projectTypeId: '项目类型不存在',
        })
      }

      let scene = patch.scene
      if (scene !== undefined) {
        const schemaVersion = patch.schemaVersion ?? existing.schemaVersion
        const checked = validateSceneForType(scene, projectType, schemaVersion)
        if (checked.ok === false) {
          return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, checked.message, checked.fields)
        }
        scene = checked.scene
      }

      try {
        const updated = await store.updateSceneTemplate(
          id,
          scene ? { ...patch, scene } : patch,
          await readDisplayLocale(c),
        )
        if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.SCENE_TEMPLATE_UPDATE,
          targetType: 'scene_template',
          targetId: id,
          metadata: { key: updated.key, fields: Object.keys(patch) },
        })

        return c.json(successResponse(updated))
      } catch (error) {
        if (pgErrorCode(error) === '23505') {
          return fail(
            c,
            ERROR_CODES.INVALID_STATE,
            409,
            '模板键或默认模板冲突：该类型已有默认模板',
            { isDefault: '该类型已有默认模板' },
          )
        }
        console.error('[snap3d-api] update scene template failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
      }
    },
  )

  // —— 项目治理：只读检索与下架 ——
  router.get('/projects', requirePermission(ADMIN_PERMISSIONS.PROJECTS_READ_ALL), async (c) => {
    const query = readQuery(c, adminProjectListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listProjects(query.data, await readDisplayLocale(c))

    return c.json(successResponse({ items, pagination: buildPagination(page, limit, total) }))
  })

  router.post(
    '/projects/:id/unpublish',
    requirePermission(ADMIN_PERMISSIONS.PROJECTS_MODERATE),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findProjectById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)
      if (existing.status === 'archived') {
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '项目已下架')
      }

      const body = await readJson(c, unpublishProjectBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      const updated = await store.unpublishProject(id)
      if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.PROJECT_UNPUBLISH,
        targetType: 'project',
        targetId: id,
        metadata: {
          name: existing.name,
          previousStatus: existing.status,
          previousVisibility: existing.visibility,
          reason: body.data.reason ?? null,
        },
      })

      return c.json(successResponse(updated))
    },
  )

  // —— 缩略图上传：项目类型封面与素材库共用 ——
  router.post(
    '/uploads/thumbnail',
    requireAnyPermission(ADMIN_PERMISSIONS.PROJECT_TYPES_WRITE, ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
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
      if (!Object.hasOwn(IMAGE_EXTENSIONS, file.type)) {
        return fail(c, ERROR_CODES.UNSUPPORTED_FORMAT, 415, '仅支持 PNG / JPEG / WebP / SVG', {
          file: '仅支持 PNG / JPEG / WebP / SVG',
        })
      }
      if (file.size > MAX_THUMBNAIL_BYTES) {
        return fail(
          c,
          ERROR_CODES.VALIDATION_FAILED,
          400,
          `缩略图不能超过 ${Math.round(MAX_THUMBNAIL_BYTES / 1024)} KB`,
          { file: `缩略图不能超过 ${Math.round(MAX_THUMBNAIL_BYTES / 1024)} KB` },
        )
      }

      try {
        const uploaded = await uploadPublicImage(await file.arrayBuffer(), file.type, 'thumbnails')
        await deleteReplacedImage(form.get('replace'), 'thumbnails')
        return c.json(successResponse({ path: uploaded.path }), 201)
      } catch (error) {
        console.error('[snap3d-api] upload thumbnail failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '缩略图上传失败')
      }
    },
  )

  // —— 纹理上传：材质 PBR 贴图（map / normal / roughness），落到 textures 路径前缀 ——
  router.post(
    '/uploads/texture',
    requireAnyPermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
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
      if (!Object.hasOwn(IMAGE_EXTENSIONS, file.type)) {
        return fail(c, ERROR_CODES.UNSUPPORTED_FORMAT, 415, '仅支持 PNG / JPEG / WebP / SVG', {
          file: '仅支持 PNG / JPEG / WebP / SVG',
        })
      }
      if (file.size > MAX_TEXTURE_UPLOAD_BYTES) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '纹理图片不能超过 4 MB', {
          file: '纹理图片不能超过 4 MB',
        })
      }

      try {
        const uploaded = await uploadPublicImage(await file.arrayBuffer(), file.type, 'textures')
        await deleteReplacedImage(form.get('replace'), 'textures')
        return c.json(successResponse({ path: uploaded.path }), 201)
      } catch (error) {
        console.error('[snap3d-api] upload texture failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '纹理上传失败')
      }
    },
  )

  // —— 内容翻译：四种目录共用同一套接口，仅权限与路径不同 ——
  function translationFailure(c: AppContext, status: TranslationMutationStatus) {
    switch (status) {
      case 'entity_not_found':
        return fail(c, ERROR_CODES.NOT_FOUND, 404)
      case 'locale_not_found':
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '语言不存在', {
          locale: '语言不存在',
        })
      case 'default_locked':
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '默认语言翻译不可删除', {
          locale: '默认语言翻译不可删除',
        })
      case 'translation_not_found':
        return fail(c, ERROR_CODES.NOT_FOUND, 404, '翻译不存在')
      case 'ok':
        return null
    }
  }

  function registerTranslationRoutes(
    basePath: string,
    entity: TranslationEntityType,
    readPermission: AdminPermission,
    writePermission: AdminPermission,
  ) {
    router.get(`${basePath}/:id/translations`, requirePermission(readPermission), async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const matrix = await store.listTranslations(entity, id)
      if (!matrix) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      return c.json(successResponse(matrix))
    })

    router.put(
      `${basePath}/:id/translations/:locale`,
      requirePermission(writePermission),
      async (c) => {
        const id = readId(c)
        if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

        const locale = (c.req.param('locale') ?? '').trim()
        if (!locale) {
          return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '语言代码不能为空', {
            locale: '语言代码不能为空',
          })
        }

        const body = await readJson(c, upsertTranslationBodySchema)
        if (body.ok === false)
          return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

        const status = await store.upsertTranslation(entity, id, locale, body.data)
        const failure = translationFailure(c, status)
        if (failure) return failure

        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.TRANSLATION_UPDATE,
          targetType: entity,
          targetId: id,
          metadata: { locale },
        })

        return c.json(successResponse(await store.listTranslations(entity, id)))
      },
    )

    router.delete(
      `${basePath}/:id/translations/:locale`,
      requirePermission(writePermission),
      async (c) => {
        const id = readId(c)
        if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

        const locale = (c.req.param('locale') ?? '').trim()
        if (!locale) {
          return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '语言代码不能为空', {
            locale: '语言代码不能为空',
          })
        }

        const status = await store.deleteTranslation(entity, id, locale)
        const failure = translationFailure(c, status)
        if (failure) return failure

        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.TRANSLATION_DELETE,
          targetType: entity,
          targetId: id,
          metadata: { locale },
        })

        return c.json(successResponse(await store.listTranslations(entity, id)))
      },
    )

    router.put(`${basePath}/:id/translations`, requirePermission(writePermission), async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const body = await readJson(c, batchTranslationsBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

      for (const item of body.data.translations) {
        const status = await store.upsertTranslation(entity, id, item.locale, {
          name: item.name,
          description: item.description,
        })
        const failure = translationFailure(c, status)
        if (failure) return failure
      }

      await recordAudit(store, {
        ...auditContext(c),
        action: AUDIT_ACTIONS.TRANSLATION_UPDATE,
        targetType: entity,
        targetId: id,
        metadata: { locales: body.data.translations.map((item) => item.locale) },
      })

      return c.json(successResponse(await store.listTranslations(entity, id)))
    })
  }

  registerTranslationRoutes(
    '/project-types',
    'project_type',
    ADMIN_PERMISSIONS.PROJECT_TYPES_READ,
    ADMIN_PERMISSIONS.PROJECT_TYPES_WRITE,
  )
  registerTranslationRoutes(
    '/library/assets',
    'asset_preset',
    ADMIN_PERMISSIONS.LIBRARY_READ,
    ADMIN_PERMISSIONS.LIBRARY_WRITE,
  )
  registerTranslationRoutes(
    '/library/materials',
    'material',
    ADMIN_PERMISSIONS.LIBRARY_READ,
    ADMIN_PERMISSIONS.LIBRARY_WRITE,
  )
  registerTranslationRoutes(
    '/library/environments',
    'environment',
    ADMIN_PERMISSIONS.LIBRARY_READ,
    ADMIN_PERMISSIONS.LIBRARY_WRITE,
  )
  registerTranslationRoutes(
    '/library/lights',
    'light',
    ADMIN_PERMISSIONS.LIBRARY_READ,
    ADMIN_PERMISSIONS.LIBRARY_WRITE,
  )
  registerTranslationRoutes(
    '/scene-templates',
    'scene_template',
    ADMIN_PERMISSIONS.LIBRARY_READ,
    ADMIN_PERMISSIONS.LIBRARY_WRITE,
  )

  return router
}
