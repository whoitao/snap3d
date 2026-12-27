import { z } from 'zod'

import { projectStatusSchema, projectVisibilitySchema } from './content'
import { paginationQuerySchema, paginationSchema } from './pagination'

/** M5 Web 项目壳契约：工作台列表与基础 CRUD 共用，Scene Schema 在 M6 冻结。 */
export const projectSummarySchema = z.strictObject({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  projectTypeId: z.string().uuid(),
  projectTypeCode: z.string(),
  projectTypeName: z.string(),
  status: projectStatusSchema,
  visibility: projectVisibilitySchema,
  thumbnailUrl: z.string().nullable(),
  revision: z.number().int(),
  lastSavedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** 已发布项目的最新只读分享链接；未发布或尚无分享时为 null / 缺省。 */
  shareUrl: z.string().nullable().optional(),
})

export type ProjectSummary = z.infer<typeof projectSummarySchema>

export const projectDetailSchema = projectSummarySchema.extend({
  ownerId: z.string().uuid(),
  schemaVersion: z.number().int(),
  scene: z.record(z.string(), z.unknown()),
})

export type ProjectDetail = z.infer<typeof projectDetailSchema>

export const projectQuotaSchema = z.strictObject({
  maxProjects: z.number().int().nonnegative(),
  usedProjects: z.number().int().nonnegative(),
})

export type ProjectQuota = z.infer<typeof projectQuotaSchema>

export const projectListDataSchema = z.strictObject({
  items: z.array(projectSummarySchema),
  pagination: paginationSchema,
  quota: projectQuotaSchema,
})

export type ProjectListData = z.infer<typeof projectListDataSchema>

export const projectListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  projectTypeId: z.string().uuid().optional(),
  status: z.enum(['all', 'draft', 'published', 'archived']).default('all'),
})

export type ProjectListQuery = z.infer<typeof projectListQuerySchema>

export const createProjectBodySchema = z.strictObject({
  name: z.string().trim().min(1, '项目名称不能为空').max(120),
  projectTypeId: z.string().uuid('请选择项目类型'),
  description: z.string().trim().max(2000).nullable().default(null),
  /** 访客认领或另存副本时可携带完整 Scene v1；服务端按项目类型校验。 */
  scene: z.record(z.string(), z.unknown()).optional(),
})

export type CreateProjectBody = z.infer<typeof createProjectBodySchema>

export const updateProjectBodySchema = z
  .strictObject({
    name: z.string().trim().min(1, '项目名称不能为空').max(120).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    scene: z.record(z.string(), z.unknown()).optional(),
    /**
     * 保存会把大场景缩成极少节点时的显式确认。
     * 自动保存不得携带；只有用户确认“大幅删除”后才允许服务端覆盖。
     */
    allowSceneShrink: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.description !== undefined || value.scene !== undefined,
    { message: '至少提供一个可更新字段' },
  )

export type UpdateProjectBody = z.infer<typeof updateProjectBodySchema>

/** 保存场景成功后的最小响应；完整详情按需走 `GET /v1/projects/:id`。 */
export const saveProjectResultSchema = z.strictObject({
  id: z.string().uuid(),
  name: z.string(),
  revision: z.number().int(),
  lastSavedAt: z.string().nullable(),
  updatedAt: z.string(),
})

export type SaveProjectResult = z.infer<typeof saveProjectResultSchema>

/** 空项目场景占位；首次进入编辑器后由客户端写入完整 Scene v2 结构。 */
export const EMPTY_PROJECT_SCENE: Record<string, unknown> = { schemaVersion: 2, nodes: [] }

/**
 * M4-4：项目复制。
 * 只复制可编辑内容（名称/类型/描述/场景）；发布状态、分享链接、封面上传结果
 * 一律不继承，避免复制品意外公开。名称超出上限时截断，保留后缀。
 */
export function projectCopyName(name: string, suffix = ' copy'): string {
  const trimmed = name.trim() || 'Untitled'
  const max = 120
  const room = Math.max(1, max - suffix.length)
  return `${trimmed.slice(0, room)}${suffix}`.slice(0, max)
}

export function buildProjectCopyBody(
  detail: Pick<ProjectDetail, 'name' | 'projectTypeId' | 'description' | 'scene'>,
  options: { suffix?: string } = {},
): CreateProjectBody {
  return {
    name: projectCopyName(detail.name, options.suffix),
    projectTypeId: detail.projectTypeId,
    description: detail.description,
    scene: JSON.parse(JSON.stringify(detail.scene)) as Record<string, unknown>,
  }
}

// —— M7 发布与分享 ——

export const publishProjectBodySchema = z.strictObject({
  /** 发布时默认为未列出，与 PRD 的隐私默认值一致。 */
  visibility: z.enum(['unlisted', 'public']).default('unlisted'),
  /**
   * A7：本次发布快照的封面（先经 `/projects/:id/thumbnail` 上传得到的存储相对路径）。
   * 缺省表示客户端截图失败，服务端不伪造封面；`null` 表示显式清空封面。
   */
  thumbnailUrl: z.string().trim().min(1).max(2048).nullable().optional(),
})

export type PublishProjectBody = z.infer<typeof publishProjectBodySchema>

export const projectShareViewSchema = z.strictObject({
  id: z.string().uuid(),
  token: z.string().min(16).max(64),
  mode: z.literal('view'),
  url: z.string(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
  allowMultiplayer: z.boolean(),
  maxPlayers: z.number().int().min(1).max(20),
})

export type ProjectShareView = z.infer<typeof projectShareViewSchema>

export const projectShareListDataSchema = z.strictObject({
  items: z.array(projectShareViewSchema),
})

export type ProjectShareListData = z.infer<typeof projectShareListDataSchema>

export const createProjectShareBodySchema = z.strictObject({
  /** ISO 时间；null 表示长期有效。最多同时存在 5 个有效分享。 */
  expiresAt: z.string().trim().min(1).nullable().default(null),
})

export type CreateProjectShareBody = z.infer<typeof createProjectShareBodySchema>

export const updateProjectShareBodySchema = z
  .strictObject({
    allowMultiplayer: z.boolean().optional(),
    maxPlayers: z.number().int().min(1).max(20).optional(),
  })
  .refine((value) => value.allowMultiplayer !== undefined || value.maxPlayers !== undefined)

export type UpdateProjectShareBody = z.infer<typeof updateProjectShareBodySchema>

export const publishProjectResultSchema = z.strictObject({
  project: projectSummarySchema,
  share: projectShareViewSchema,
  showcaseUrl: z.string(),
  /** D13.7：本次发布计入的模型卷宗统计。 */
  modelStats: z
    .object({
      files: z.number(),
      bytes: z.number(),
      triangles: z.number(),
    })
    .optional(),
})

export type PublishProjectResult = z.infer<typeof publishProjectResultSchema>

// —— A6 版本历史 ——

export const projectVersionSummarySchema = z.strictObject({
  id: z.string().uuid(),
  version: z.number().int(),
  label: z.string().nullable(),
  createdBy: z.string().uuid().nullable(),
  authorName: z.string().nullable(),
  createdAt: z.string(),
  nodeCount: z.number().int().nonnegative(),
  triangleCount: z.number().int().nonnegative(),
  byteSize: z.number().int().nonnegative(),
  /** A7：该版本发布的封面（存储路径，带 `?v=<version>` 防缓存串图）；旧版本可能为空。 */
  thumbnailUrl: z.string().nullable(),
})

export type ProjectVersionSummary = z.infer<typeof projectVersionSummarySchema>

export const projectVersionDetailSchema = projectVersionSummarySchema.extend({
  schemaVersion: z.number().int(),
  scene: z.record(z.string(), z.unknown()),
})

export type ProjectVersionDetail = z.infer<typeof projectVersionDetailSchema>

export const projectVersionListDataSchema = z.strictObject({
  items: z.array(projectVersionSummarySchema),
  pagination: paginationSchema,
})

export type ProjectVersionListData = z.infer<typeof projectVersionListDataSchema>

export const restoreProjectVersionResultSchema = z.strictObject({
  project: projectDetailSchema,
  version: projectVersionSummarySchema,
})

export type RestoreProjectVersionResult = z.infer<typeof restoreProjectVersionResultSchema>
