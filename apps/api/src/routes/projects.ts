import {
  AUDIT_ACTIONS,
  ERROR_CODES,
  buildPagination,
  buildProjectCopyBody,
  createProjectBodySchema,
  createProjectShareBodySchema,
  projectListQuerySchema,
  publishProjectBodySchema,
  resolveLocale,
  successResponse,
  updateProjectBodySchema,
  type FeatureFlagState,
} from '@snap3d/shared'
import { IMAGE_EXTENSIONS, removePublicImage, uploadProjectCover } from '@snap3d/db'
import {
  SCENE_V3_SCHEMA_VERSION,
  detectSceneVersionGate,
  readSceneSchemaVersion,
  resolveSceneWritePolicy,
  type SceneVersionGate,
} from '@snap3d/scene'
import { Hono, type MiddlewareHandler } from 'hono'

import type { ContentStore } from '../content/store'
import { recordAudit } from '../audit'
import type { AuthStore } from '../auth/store'
import { fail, readJson, type AppContext } from '../http'
import { readRawScene, rejectMissingSceneCapabilities } from '../projects/capabilities'
import { createInitialProjectScene, EDUCATION_PROJECT_TYPE_CODE } from '../projects/initial-scene'
import type { ModelStore } from '../models/store'
import { guardSceneForProjectType, validateSceneForType } from '../projects/scene-guard'
import { sceneNodeCount, type ProjectStore } from '../projects/store'
import type { AppEnv } from '../types'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A7：项目封面只允许本存储 `covers/` 前缀下的相对路径，避免把任意 URL 写进快照。 */
function normalizeProjectThumbnailPath(value: string): string | null {
  const path = value.trim().split('?')[0] ?? ''
  return path.startsWith('covers/') && !path.includes('..') ? path : null
}

const MAX_THUMBNAIL_BYTES = 4 * 1024 * 1024

export interface ProjectRouteOptions {
  store: ProjectStore
  contentStore: ContentStore
  requireSession: MiddlewareHandler<AppEnv>
  requireCsrf: MiddlewareHandler<AppEnv>
  maxProjects: number
  /** Q1：保存/发布共用同一份能力开关。 */
  featureFlags: FeatureFlagState
  /** D13.7：发布预算需要的项目模型台账（测试可省略）。 */
  modelStore?: Pick<ModelStore, 'projectModelCatalog'>
  /** 测试注入；默认删除公开桶 `covers/` 下的文件。 */
  removeCover?: (path: string) => Promise<void>
  /** M3：保存成功后的 `project.save` 审计；测试可省略。 */
  auditStore?: Pick<AuthStore, 'writeAudit'>
}

export function readId(c: AppContext): string | null {
  const id = c.req.param('id') ?? ''
  return UUID_PATTERN.test(id) ? id : null
}

/** If-Match: {revision}；缺失或非正整数按版本冲突处理。 */
export function readIfMatch(c: AppContext): number | null {
  const raw = c.req.header('if-match')?.replace(/^W\//, '').replace(/"/g, '').trim()
  if (!raw) return null

  const value = Number(raw)
  return Number.isInteger(value) && value > 0 ? value : null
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
  const { store, contentStore, auditStore } = options
  const removeCover = options.removeCover ?? ((path) => removePublicImage(path, 'covers'))
  const router = new Hono<AppEnv>()
  const guard = [options.requireSession, options.requireCsrf] as const
  // Q1：保存写什么版本由策略统一决定；发布跟随保存，不单独分叉。
  const writePolicy = resolveSceneWritePolicy(options.featureFlags)

  /** 场景版本高于当前写入目标：硬失败，保留原数据，提示刷新或升级。 */
  const rejectSceneVersionGate = (c: AppContext, gate: SceneVersionGate) =>
    fail(
      c,
      ERROR_CODES.INVALID_STATE,
      409,
      `场景版本 v${gate.currentVersion} 高于当前支持的 v${gate.supportedVersion}，请刷新或升级客户端后重试`,
      { scene: `当前最多支持 v${gate.supportedVersion}` },
    )

  /**
   * 发布失败补偿：只处理本次项目前缀下的封面，且仍未被任何版本/项目引用时才删。
   * 删除失败仅记录日志，不覆盖原始发布错误。
   */
  const compensateUploadedCover = async (projectId: string, thumbnailUrl?: string | null) => {
    const path = normalizeProjectThumbnailPath(thumbnailUrl ?? '')
    if (!path || !path.startsWith(`covers/projects/${projectId}/`)) return

    try {
      if (await store.isThumbnailReferenced(path)) return
      await removeCover(path)
    } catch (error) {
      console.error('[snap3d-api] compensate uploaded cover failed', error)
    }
  }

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

    const capabilityError = rejectMissingSceneCapabilities(c, readRawScene(body.raw))
    if (capabilityError) return capabilityError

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
      const versionGate = detectSceneVersionGate(body.data.scene, writePolicy.saveVersion)
      if (versionGate) return rejectSceneVersionGate(c, versionGate)

      const scene = validateSceneForType(body.data.scene, projectType, writePolicy.saveVersion)
      if (scene.ok === false) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, scene.message, scene.fields)
      }
      payload = { ...body.data, scene: scene.scene }
    } else if (writePolicy.saveVersion >= 3) {
      // 新项目创建默认写 v3；客户端未带场景时按项目类型生成完整 v3 场景。
      // 教育类型优先用该类型的默认模板（scene_templates，v3），其它类型仍是空场景。
      const templateScene =
        projectType.code === EDUCATION_PROJECT_TYPE_CODE
          ? ((await contentStore.findDefaultSceneTemplate(projectType.id))?.scene ?? null)
          : null
      const defaultScene = createInitialProjectScene(projectType, { templateScene })
      const scene = validateSceneForType(defaultScene, projectType, writePolicy.saveVersion)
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

  /**
   * M4-4：项目复制。复制可编辑内容，不继承发布状态/分享/封面。
   * 场景已经是服务端校验过的存量数据，这里按原样复制，不做二次缩放校验，
   * 避免旧版本项目（v2）因写入策略升级而被拒绝复制。
   */
  router.post('/projects/:id/copy', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const ownerId = c.get('user').id
    const project = await store.findProjectForOwner(id, ownerId)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const used = await store.countProjects(ownerId)
    if (used >= resolveQuota(c)) {
      return fail(c, ERROR_CODES.QUOTA_EXCEEDED, 422, '项目数量已达上限')
    }

    const projectType = await contentStore.findProjectTypeById(project.projectTypeId)
    if (!projectType || !projectType.isActive) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '项目类型不存在或已停用', {
        projectTypeId: '项目类型不存在或已停用',
      })
    }

    try {
      const created = await store.createProject(
        ownerId,
        buildProjectCopyBody(project, { suffix: ' copy' }),
      )
      return c.json(successResponse(created), 201)
    } catch (error) {
      console.error('[snap3d-api] copy project failed', error)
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

    const capabilityError = rejectMissingSceneCapabilities(c, readRawScene(body.raw))
    if (capabilityError) return capabilityError

    let payload = body.data
    if (body.data.scene) {
      // 关闭 sceneV3 只回退“新写入版本”，不允许把已有 v3 项目静默覆盖成 v2：
      // 否则 postProcessing/bookmarks 等 v3 字段会在一次普通保存中丢失。
      if (
        writePolicy.saveVersion < SCENE_V3_SCHEMA_VERSION &&
        (readSceneSchemaVersion(existing.scene) ?? 0) >= SCENE_V3_SCHEMA_VERSION
      ) {
        return fail(
          c,
          ERROR_CODES.INVALID_STATE,
          409,
          '项目已包含 v3 场景，关闭 sceneV3 时不能覆盖保存；请开启开关或按回滚预案处理',
        )
      }

      const projectType = await contentStore.findProjectTypeById(existing.projectTypeId)
      if (!projectType) return fail(c, ERROR_CODES.NOT_FOUND, 404)

      const versionGate = detectSceneVersionGate(body.data.scene, writePolicy.saveVersion)
      if (versionGate) return rejectSceneVersionGate(c, versionGate)

      const scene = validateSceneForType(body.data.scene, projectType, writePolicy.saveVersion)
      if (scene.ok === false) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, scene.message, scene.fields)
      }
      payload = { ...body.data, scene: scene.scene }
    }

    // 规模在保存前取快照：内存实现会原地替换 scene，保存后再读 existing 已不是旧场景。
    const existingNodes = payload.scene ? sceneNodeCount(existing.scene) : 0
    const incomingNodes = payload.scene ? sceneNodeCount(payload.scene) : 0

    const updated = await (async () => {
      if (payload.scene) {
        return store.saveProjectScene(
          id,
          ownerId,
          payload as typeof payload & { scene: Record<string, unknown> },
          {
            expectedRevision,
            allowSceneShrink: body.data.allowSceneShrink === true,
          },
        )
      }
      const project = await store.updateProject(id, ownerId, payload)
      return project
        ? ({ ok: true, project, backupVersion: null } as const)
        : ({ ok: false, reason: 'not_found' } as const)
    })()

    if (updated.ok === false) {
      if (updated.reason === 'scene_shrink') {
        return fail(
          c,
          ERROR_CODES.SCENE_SHRINK_BLOCKED,
          409,
          `场景规模从 ${updated.existingNodes} 个节点降到 ${updated.incomingNodes} 个节点，已阻止自动覆盖；确认要大幅删除请允许后重新保存`,
          {
            scene: '场景规模大幅缩小，已阻止覆盖',
            existingNodes: String(updated.existingNodes),
            incomingNodes: String(updated.incomingNodes),
          },
        )
      }
      if (updated.reason === 'revision_mismatch') {
        return fail(c, ERROR_CODES.REVISION_MISMATCH, 409, '项目已被更新，请刷新后重试')
      }
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    if (updated.backupVersion !== null) {
      c.header('x-snap3d-backup-version', String(updated.backupVersion))
    }

    // M3：只记录成功落库的场景保存；拦截/冲突不写审计，避免把未发生的覆盖记混。
    if (payload.scene && auditStore) {
      await recordAudit(auditStore, {
        actorId: ownerId,
        actorEmail: c.get('user').email,
        action: AUDIT_ACTIONS.PROJECT_SAVE,
        targetType: 'project',
        targetId: id,
        ip: c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
        userAgent: c.req.header('user-agent') ?? null,
        requestId: c.get('requestId'),
        metadata: {
          revision: updated.project.revision,
          existingNodes,
          incomingNodes,
          allowedShrink: body.data.allowSceneShrink === true,
          backupVersion: updated.backupVersion,
        },
      })
    }

    return c.json(successResponse(updated.project))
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

  /**
   * A7：用户级项目封面上传（编辑器离屏截图 → 公开桶 `covers/`）。
   * 只校验归属与图片类型，不改项目行；发布接口再把路径写入版本快照与项目封面。
   */
  router.post('/projects/:id/thumbnail', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const project = await store.findProjectForOwner(id, c.get('user').id)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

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
    // 封面由 canvas.toBlob 生成，只接受位图；SVG 不参与。
    if (!Object.hasOwn(IMAGE_EXTENSIONS, file.type) || file.type === 'image/svg+xml') {
      return fail(c, ERROR_CODES.UNSUPPORTED_FORMAT, 415, '仅支持 PNG / JPEG / WebP', {
        file: '仅支持 PNG / JPEG / WebP',
      })
    }
    if (file.size > MAX_THUMBNAIL_BYTES) {
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '封面不能超过 4 MB', {
        file: '封面不能超过 4 MB',
      })
    }

    try {
      const uploaded = await uploadProjectCover(id, await file.arrayBuffer(), file.type)
      return c.json(successResponse({ path: uploaded.path }), 201)
    } catch (error) {
      console.error('[snap3d-api] upload project thumbnail failed', error)
      return fail(c, ERROR_CODES.INTERNAL_ERROR, 500, '封面上传失败')
    }
  })

  router.post('/projects/:id/publish', ...guard, async (c) => {
    const id = readId(c)
    if (!id) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const ownerId = c.get('user').id
    const project = await store.findProjectForOwner(id, ownerId)
    if (!project) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const body = await readJson(c, publishProjectBodySchema)
    if (body.ok === false)
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, body.message, body.fields)

    const capabilityError = rejectMissingSceneCapabilities(c, project.scene)
    if (capabilityError) return capabilityError

    let thumbnailUrl = body.data.thumbnailUrl
    if (typeof thumbnailUrl === 'string') {
      const normalized = normalizeProjectThumbnailPath(thumbnailUrl)
      if (!normalized) {
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '封面路径不合法', {
          thumbnailUrl: '封面路径不合法',
        })
      }
      thumbnailUrl = normalized
    }

    try {
      // Q1：发布快照跟随保存策略；快照版本高于策略时硬失败，避免旧端发布新格式。
      const publishGate = detectSceneVersionGate(project.scene, writePolicy.publishVersion)
      if (publishGate) {
        await compensateUploadedCover(id, thumbnailUrl)
        return fail(
          c,
          ERROR_CODES.INVALID_STATE,
          409,
          `场景版本 v${publishGate.currentVersion} 高于当前发布支持的 v${publishGate.supportedVersion}，请刷新或升级后重试`,
          { scene: '发布快照版本过新' },
        )
      }

      if (!project.name.trim()) {
        await compensateUploadedCover(id, thumbnailUrl)
        return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, '发布前请填写项目名称', {
          name: '项目名称不能为空',
        })
      }

      const projectType = await contentStore.findProjectTypeById(project.projectTypeId)
      if (!projectType) {
        await compensateUploadedCover(id, thumbnailUrl)
        return fail(c, ERROR_CODES.NOT_FOUND, 404)
      }

      const locale = resolveLocale(c.req.header('accept-language'))
      const modelCatalog = options.modelStore?.projectModelCatalog
        ? await options.modelStore.projectModelCatalog(project.id)
        : undefined
      const result = guardSceneForProjectType(
        project.scene,
        projectType,
        locale,
        'publish',
        writePolicy.publishVersion,
        modelCatalog,
      )
      if (result.ok === false) {
        await compensateUploadedCover(id, thumbnailUrl)
        return fail(c, result.code, result.status, result.message, result.fields, result.budget)
      }

      if (!hasVisibleMesh(result.scene)) {
        await compensateUploadedCover(id, thumbnailUrl)
        return fail(c, ERROR_CODES.INVALID_STATE, 409, '发布需要至少 1 个可见网格对象', {
          scene: '请先添加并显示至少一个网格对象',
        })
      }

      const published = await store.publishProject(id, ownerId, body.data.visibility, thumbnailUrl)
      if (published.ok === false) {
        await compensateUploadedCover(id, thumbnailUrl)
        return fail(c, ERROR_CODES.NOT_FOUND, 404)
      }

      let shares = (await store.listShares(id, ownerId)) ?? []
      if (shares.length === 0) {
        const created = await store.createShare(id, ownerId, null)
        if (created.ok) shares = [created.share]
      }
      const share = shares[0]
      if (!share) {
        await compensateUploadedCover(id, thumbnailUrl)
        return fail(c, ERROR_CODES.QUOTA_EXCEEDED, 422, '无法创建分享链接')
      }

      return c.json(
        successResponse({
          project: published.project,
          share,
          showcaseUrl: share.url,
          modelStats: result.budget.totals.models,
        }),
      )
    } catch (error) {
      await compensateUploadedCover(id, thumbnailUrl)
      throw error
    }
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
