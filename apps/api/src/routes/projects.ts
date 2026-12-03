import {
  ERROR_CODES,
  buildPagination,
  createProjectBodySchema,
  createProjectShareBodySchema,
  projectListQuerySchema,
  publishProjectBodySchema,
  successResponse,
  updateProjectBodySchema,
} from '@snap3d/shared'
import type { ProjectTypeView } from '@snap3d/shared'
import { parseScene } from '@snap3d/scene'
import { Hono, type MiddlewareHandler } from 'hono'

import type { ContentStore } from '../content/store'
import { fail, readJson, type AppContext } from '../http'
import type { ProjectStore } from '../projects/store'
import type { AppEnv } from '../types'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ProjectRouteOptions {
  store: ProjectStore
  contentStore: ContentStore
  requireSession: MiddlewareHandler<AppEnv>
  requireCsrf: MiddlewareHandler<AppEnv>
  maxProjects: number
}

function readId(c: AppContext): string | null {
  const id = c.req.param('id') ?? ''
  return UUID_PATTERN.test(id) ? id : null
}

/** If-Match: {revision}；缺失或非正整数按版本冲突处理。 */
function readIfMatch(c: AppContext): number | null {
  const raw = c.req.header('if-match')?.replace(/^W\//, '').replace(/"/g, '').trim()
  if (!raw) return null

  const value = Number(raw)
  return Number.isInteger(value) && value > 0 ? value : null
}

/** 用项目类型上限校验 Scene v1，并把 Zod 路径映射为 data.fields。 */
function validateSceneForType(
  scene: Record<string, unknown>,
  projectType: ProjectTypeView,
):
  | { ok: true; scene: Record<string, unknown> }
  | { ok: false; message: string; fields: Record<string, string> } {
  const parsed = parseScene(scene, {
    maxNodes: projectType.config.sceneLimits.maxNodes,
    maxShadowLights: projectType.config.sceneLimits.maxShadowLights,
  })

  if (parsed.success === false) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.issues.slice(0, 20)) {
      const key = issue.path.length > 0 ? `scene.${issue.path.join('.')}` : 'scene'
      if (!(key in fields)) fields[key] = issue.message
    }
    return { ok: false, message: '场景数据不合法', fields }
  }

  if (parsed.data.projectType !== projectType.code) {
    return {
      ok: false,
      message: '场景项目类型与项目不一致',
      fields: { 'scene.projectType': '场景项目类型与项目不一致' },
    }
  }

  return { ok: true, scene: parsed.data as unknown as Record<string, unknown> }
}

/** 发布校验：至少 1 个可见网格。 */
function hasVisibleMesh(scene: Record<string, unknown>): boolean {
  const nodes = Array.isArray(scene.nodes) ? scene.nodes : []
  return nodes.some((node) => {
    if (!node || typeof node !== 'object') return false
    const value = node as { type?: unknown; visible?: unknown }
    return value.type === 'mesh' && value.visible !== false
  })
}

export function createProjectRouter(options: ProjectRouteOptions): Hono<AppEnv> {
  const { store, contentStore } = options
  const router = new Hono<AppEnv>()
  const guard = [options.requireSession, options.requireCsrf] as const

  /** 配额优先取会员等级（角色）配置，未配置时回退到平台默认上限。 */
  const resolveQuota = (c: AppContext): number => c.get('user').maxProjects ?? options.maxProjects

  router.get('/projects', ...guard, async (c) => {
    const parsed = projectListQuerySchema.safeParse(c.req.query())
    if (parsed.success === false) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    const ownerId = c.get('user').id
    const { items, total } = await store.listProjects(ownerId, parsed.data)
    const usedProjects = await store.countProjects(ownerId)

    return c.json(
      successResponse({
        items,
        pagination: buildPagination(parsed.data.page, parsed.data.limit, total),
        quota: { maxProjects: resolveQuota(c), usedProjects },
      }),
    )
  })

  router.post('/projects', ...guard, async (c) => {
    const body = await readJson(c, createProjectBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    const ownerId = c.get('user').id
    const used = await store.countProjects(ownerId)
    if (used >= resolveQuota(c)) {
      return fail(c, ERROR_CODES.QUOTA_EXCEEDED, 422, '项目数量已达上限')
    }

    const projectType = await contentStore.findProjectTypeById(body.data.projectTypeId)
    if (!projectType || !projectType.isActive) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在或已停用', {
        projectTypeId: '项目类型不存在或已停用',
      })
    }

    let payload = body.data
    if (body.data.scene) {
      const scene = validateSceneForType(body.data.scene, projectType)
      if (scene.ok === false) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, scene.message, scene.fields)
      }
      payload = { ...body.data, scene: scene.scene }
    }

    try {
      const created = await store.createProject(ownerId, payload)
      return c.json(successResponse(created), 201)
    } catch (error) {
      console.error('[snap3d-api] create project failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500)
    }
  })

  router.get('/projects/:id', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const project = await store.findProjectForOwner(id, c.get('user').id)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse(project))
  })

  const saveProject = async (c: AppContext) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const ownerId = c.get('user').id
    const existing = await store.findProjectForOwner(id, ownerId)
    if (!existing) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const expectedRevision = readIfMatch(c)
    if (expectedRevision === null || expectedRevision !== existing.revision) {
      return fail(c, ERROR_CODES.REVISION_MISMATCH, 409, '项目已被更新，请刷新后重试')
    }

    const body = await readJson(c, updateProjectBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    let payload = body.data
    if (body.data.scene) {
      const projectType = await contentStore.findProjectTypeById(existing.projectTypeId)
      if (!projectType) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const scene = validateSceneForType(body.data.scene, projectType)
      if (scene.ok === false) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, scene.message, scene.fields)
      }
      payload = { ...body.data, scene: scene.scene }
    }

    const updated = await store.updateProject(id, ownerId, payload)
    if (!updated) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse(updated))
  }

  router.patch('/projects/:id', ...guard, saveProject)
  router.put('/projects/:id', ...guard, saveProject)

  router.delete('/projects/:id', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const deleted = await store.softDeleteProject(id, c.get('user').id)
    if (!deleted) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse(null))
  })

  // —— M7 发布与分享 ——

  router.post('/projects/:id/publish', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const ownerId = c.get('user').id
    const project = await store.findProjectForOwner(id, ownerId)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const body = await readJson(c, publishProjectBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    if (!project.name.trim()) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '发布前请填写项目名称', {
        name: '项目名称不能为空',
      })
    }

    const projectType = await contentStore.findProjectTypeById(project.projectTypeId)
    if (!projectType) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const scene = validateSceneForType(project.scene, projectType)
    if (scene.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, scene.message, scene.fields)

    if (!hasVisibleMesh(scene.scene)) {
      return fail(c, ERROR_CODES.INVALID_STATE, 409, '发布需要至少 1 个可见网格对象', {
        scene: '请先添加并显示至少一个网格对象',
      })
    }

    const published = await store.publishProject(id, ownerId, body.data.visibility)
    if (published.ok === false) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    let shares = (await store.listShares(id, ownerId)) ?? []
    if (shares.length === 0) {
      const created = await store.createShare(id, ownerId, null)
      if (created.ok) shares = [created.share]
    }
    const share = shares[0]
    if (!share) return fail(c, ERROR_CODES.QUOTA_EXCEEDED, 422, '无法创建分享链接')

    return c.json(successResponse({ project: published.project, share, showcaseUrl: share.url }))
  })

  router.post('/projects/:id/unpublish', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const project = await store.unpublishProject(id, c.get('user').id)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse(project))
  })

  router.get('/projects/:id/shares', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const shares = await store.listShares(id, c.get('user').id)
    if (!shares) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse({ items: shares }))
  })

  router.post('/projects/:id/shares', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const body = await readJson(c, createProjectShareBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    const expiresAt = body.data.expiresAt
    if (expiresAt && Number.isNaN(Date.parse(expiresAt))) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '有效期格式不合法', {
        expiresAt: '有效期必须是合法的 ISO 时间',
      })
    }

    const created = await store.createShare(id, c.get('user').id, expiresAt || null)
    if (created.ok === false) {
      if (created.reason === 'quota') {
        return fail(c, ERROR_CODES.QUOTA_EXCEEDED, 422, '每个项目最多 5 个有效分享链接')
      }
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    return c.json(successResponse(created.share), 201)
  })

  router.delete('/projects/:id/shares/:shareId', ...guard, async (c) => {
    const id = readId(c)
    const shareId = c.req.param('shareId') ?? ''
    if (!id || !UUID_PATTERN.test(shareId)) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const revoked = await store.revokeShare(id, shareId, c.get('user').id)
    if (!revoked) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    return c.json(successResponse(null))
  })

  return router
}
