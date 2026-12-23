import {
  ERROR_CODES,
  buildPagination,
  paginationQuerySchema,
  resolveLocale,
  successResponse,
  type FeatureFlagState,
} from '@snap3d/shared'
import { detectSceneVersionGate, resolveSceneWritePolicy } from '@snap3d/scene'
import { Hono, type MiddlewareHandler } from 'hono'

import type { ContentStore } from '../content/store'
import { fail, type AppContext } from '../http'
import type { ModelStore } from '../models/store'
import { rejectMissingSceneCapabilities } from '../projects/capabilities'
import { guardSceneForProjectType } from '../projects/scene-guard'
import type { ProjectStore } from '../projects/store'
import type { AppEnv } from '../types'

import { readId, readIfMatch } from './projects'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ProjectVersionRouteOptions {
  store: ProjectStore
  contentStore: ContentStore
  requireSession: MiddlewareHandler<AppEnv>
  requireCsrf: MiddlewareHandler<AppEnv>
  /** Q1：恢复写入与保存共用同一版本策略。 */
  featureFlags: FeatureFlagState
  /** D13.7：恢复预算需要的项目模型台账（测试可省略）。 */
  modelStore?: Pick<ModelStore, 'projectModelCatalog'>
}

function readVersionId(c: AppContext): string | null {
  const id = c.req.param('versionId') ?? ''
  return UUID_PATTERN.test(id) ? id : null
}

/** A6：版本列表 / 详情 / 恢复 / 删除历史快照。 */
export function createProjectVersionRouter(options: ProjectVersionRouteOptions): Hono<AppEnv> {
  const { store, contentStore } = options
  const router = new Hono<AppEnv>()
  const guard = [options.requireSession, options.requireCsrf] as const
  const writePolicy = resolveSceneWritePolicy(options.featureFlags)

  /** 同一项目资源在版本接口上区分：本人 → 放行，他人 → 403，不存在 → 404。 */
  const resolveProject = async (c: AppContext) => {
    const id = readId(c)
    if (!id) return { ok: false as const, status: 404 as const }

    const project = await store.findProjectForOwner(id, c.get('user').id)
    if (project) return { ok: true as const, id, project }

    const exists = await store.projectExists(id)
    return { ok: false as const, status: exists ? (403 as const) : (404 as const) }
  }

  router.get('/projects/:id/versions', ...guard, async (c) => {
    const access = await resolveProject(c)
    if (access.ok === false) {
      return access.status === 403
        ? fail(c, ERROR_CODES.FORBIDDEN, 403, '无权访问该项目版本')
        : fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const parsed = paginationQuerySchema.safeParse(c.req.query())
    if (parsed.success === false) {
      const issue = parsed.error.issues[0]
      return fail(c, ERROR_CODES.VALIDATION_FAILED, 400, issue?.message ?? '查询参数不合法')
    }

    const { items, total } = await store.listVersions(access.id, parsed.data)
    return c.json(
      successResponse({
        items,
        pagination: buildPagination(parsed.data.page, parsed.data.limit, total),
      }),
    )
  })

  router.get('/projects/:id/versions/:versionId', ...guard, async (c) => {
    const access = await resolveProject(c)
    if (access.ok === false) {
      return access.status === 403
        ? fail(c, ERROR_CODES.FORBIDDEN, 403, '无权访问该项目版本')
        : fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const versionId = readVersionId(c)
    if (!versionId) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const version = await store.findVersion(access.id, versionId)
    if (!version) return fail(c, ERROR_CODES.NOT_FOUND, 404, '版本不存在')

    return c.json(successResponse(version))
  })

  router.post('/projects/:id/versions/:versionId/restore', ...guard, async (c) => {
    const access = await resolveProject(c)
    if (access.ok === false) {
      return access.status === 403
        ? fail(c, ERROR_CODES.FORBIDDEN, 403, '无权恢复该项目版本')
        : fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const expectedRevision = readIfMatch(c)
    if (expectedRevision === null || expectedRevision !== access.project.revision) {
      return fail(c, ERROR_CODES.REVISION_MISMATCH, 409, '项目已被更新，请刷新后重试')
    }

    const versionId = readVersionId(c)
    if (!versionId) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const version = await store.findVersion(access.id, versionId)
    if (!version) return fail(c, ERROR_CODES.NOT_FOUND, 404, '版本不存在')

    const capabilityError = rejectMissingSceneCapabilities(c, version.scene)
    if (capabilityError) return capabilityError

    const projectType = await contentStore.findProjectTypeById(access.project.projectTypeId)
    if (!projectType) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const locale = resolveLocale(c.req.header('accept-language'))
    const versionGate = detectSceneVersionGate(version.scene, writePolicy.saveVersion)
    if (versionGate) {
      return fail(
        c,
        ERROR_CODES.INVALID_STATE,
        409,
        `场景版本 v${versionGate.currentVersion} 高于当前支持的 v${versionGate.supportedVersion}，请刷新或升级客户端后重试`,
        { scene: `当前最多支持 v${versionGate.supportedVersion}` },
      )
    }

    const scene = guardSceneForProjectType(
      version.scene,
      projectType,
      locale,
      'restore',
      writePolicy.saveVersion,
      options.modelStore?.projectModelCatalog
        ? await options.modelStore.projectModelCatalog(access.id)
        : undefined,
    )
    if (scene.ok === false) {
      return fail(c, scene.code, scene.status, scene.message, scene.fields, scene.budget)
    }

    const schemaVersion =
      typeof scene.scene.schemaVersion === 'number' ? scene.scene.schemaVersion : 2

    const restored = await store.restoreVersion(access.id, c.get('user').id, versionId, {
      expectedRevision,
      scene: scene.scene,
      schemaVersion,
      authorName: c.get('user').displayName,
    })

    if (restored.ok === false) {
      if (restored.reason === 'revision_mismatch') {
        return fail(c, ERROR_CODES.REVISION_MISMATCH, 409, '项目已被更新，请刷新后重试')
      }
      return fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    return c.json(successResponse({ project: restored.project, version: restored.version }))
  })

  router.delete('/projects/:id/versions/:versionId', ...guard, async (c) => {
    const access = await resolveProject(c)
    if (access.ok === false) {
      return access.status === 403
        ? fail(c, ERROR_CODES.FORBIDDEN, 403, '无权删除该项目版本')
        : fail(c, ERROR_CODES.NOT_FOUND, 404)
    }

    const versionId = readVersionId(c)
    if (!versionId) return fail(c, ERROR_CODES.NOT_FOUND, 404)

    const removed = await store.deleteVersion(access.id, c.get('user').id, versionId)
    if (!removed) return fail(c, ERROR_CODES.NOT_FOUND, 404, '版本不存在')

    return c.json(successResponse({ id: versionId }))
  })

  return router
}
