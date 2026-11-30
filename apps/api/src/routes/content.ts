import {
  ADMIN_PERMISSIONS,
  AUDIT_ACTIONS,
  ERROR_CODES,
  adminProjectListQuerySchema,
  assetPresetListQuerySchema,
  buildPagination,
  createAssetPresetBodySchema,
  createEnvironmentBodySchema,
  createMaterialBodySchema,
  createProjectTypeBodySchema,
  environmentListQuerySchema,
  materialListQuerySchema,
  projectTypeListQuerySchema,
  successResponse,
  unpublishProjectBodySchema,
  updateAssetPresetBodySchema,
  updateEnvironmentBodySchema,
  updateMaterialBodySchema,
  updateProjectTypeBodySchema,
} from '@snap3d/shared'
import { IMAGE_EXTENSIONS, uploadPublicImage } from '@snap3d/db'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'

import { recordAudit } from '../audit'
import { requireAnyPermission, requireCsrf, requirePermission } from '../auth/guards'
import { fail, readClientIp, readJson, type AppContext } from '../http'
import type { AppEnv } from '../types'
import type { ContentStore } from '../content/store'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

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

  // —— 项目类型 ——
  router.get(
    '/project-types',
    requirePermission(ADMIN_PERMISSIONS.PROJECT_TYPES_READ),
    async (c) => {
      const query = readQuery(c, projectTypeListQuerySchema)
      if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

      const { page, limit } = query.data
      const { items, total } = await store.listProjectTypes(query.data)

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
        const created = await store.createProjectType(body.data)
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

      const updated = await store.updateProjectType(id, body.data)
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
    const { items, total } = await store.listAssets(query.data)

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

    try {
      const created = await store.createAsset(body.data)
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
    requirePermission(ADMIN_PERMISSIONS.LIBRARY_WRITE),
    async (c) => {
      const id = readId(c)
      if (!id) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, 'id 必须是 UUID')

      const existing = await store.findAssetById(id)
      if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const body = await readJson(c, updateAssetPresetBodySchema)
      if (body.ok === false)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)
      const patch = body.data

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

      try {
        const updated = await store.updateAsset(id, patch)
        if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

        await recordAudit(store, {
          ...auditContext(c),
          action: AUDIT_ACTIONS.ASSET_UPDATE,
          targetType: 'asset_preset',
          targetId: id,
          metadata: { key: updated.key, fields: Object.keys(patch) },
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

  // —— 材质模板 ——
  router.get('/library/materials', requirePermission(ADMIN_PERMISSIONS.LIBRARY_READ), async (c) => {
    const query = readQuery(c, materialListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listMaterials(query.data)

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
        const created = await store.createMaterial(body.data)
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
        const updated = await store.updateMaterial(id, patch)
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
      const { items, total } = await store.listEnvironments(query.data)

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
        const created = await store.createEnvironment(body.data)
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
        const updated = await store.updateEnvironment(id, patch)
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

  // —— 项目治理：只读检索与下架 ——
  router.get('/projects', requirePermission(ADMIN_PERMISSIONS.PROJECTS_READ_ALL), async (c) => {
    const query = readQuery(c, adminProjectListQuerySchema)
    if (query.ok === false) return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, query.message)

    const { page, limit } = query.data
    const { items, total } = await store.listProjects(query.data)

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
      if (file.size > MAX_UPLOAD_BYTES) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '图片不能超过 5 MB', {
          file: '图片不能超过 5 MB',
        })
      }

      try {
        const uploaded = await uploadPublicImage(await file.arrayBuffer(), file.type)
        return c.json(successResponse(uploaded), 201)
      } catch (error) {
        console.error('[snap3d-api] upload thumbnail failed', error)
        return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '缩略图上传失败')
      }
    },
  )

  return router
}
