import { z } from 'zod'

import type { TriangleEstimateSource } from './geometry-registry'

/**
 * 场景预算的公共契约。
 *
 * 计算实现放在 `@snap3d/scene`（需要 Scene 类型与 sceneByteLength），
 * 这里只保留可序列化的结果结构与建议码：
 * - API 422 响应使用 `SceneBudgetFailureDetail`
 * - Web 编辑器只消费 totals / ok，无需依赖 scene 的深层类型
 */

export const SCENE_BUDGET_METRICS = [
  'nodes',
  'triangles',
  'shadowLights',
  'bytes',
  'unknownGeometry',
] as const

export type SceneBudgetMetric = (typeof SCENE_BUDGET_METRICS)[number]

export const SCENE_BUDGET_ADVICES = [
  'reduce_nodes',
  'reduce_triangles',
  'disable_shadow_lights',
  'reduce_scene_bytes',
  'replace_unknown_geometry',
] as const

export type SceneBudgetAdvice = (typeof SCENE_BUDGET_ADVICES)[number]

export interface SceneBudgetLimits {
  /** 未设置 / null 时不检查该项。 */
  maxNodes?: number | null
  maxTriangles?: number | null
  maxShadowLights?: number | null
  maxBytes?: number | null
}

/** D13.7：项目模型台账的卷宗统计（与场景内实际引用分开）。 */
export interface SceneBudgetModelStats {
  /** 项目内模型文件数。 */
  files: number
  /** 项目内模型文件总字节数。 */
  bytes: number
  /** 场景实际引用到的模型三角面（已计入 totals.triangles）。 */
  triangles: number
}

export interface SceneBudgetTotals {
  nodes: number
  meshes: number
  triangles: number
  lights: number
  shadowLights: number
  /** 未测量时为 null（编辑器实时提示跳过字节统计）。 */
  bytes: number | null
  /** 材质里出现的唯一贴图路径数量（7 个纹理通道去重）。 */
  textures: number
  /** D13.7：模型文件引用统计；旧场景为 0。 */
  models: SceneBudgetModelStats
}

export interface SceneBudgetNodeUsage {
  id: string
  name: string
  shape: string
  triangles: number
  source: TriangleEstimateSource
}

export interface SceneBudgetViolation {
  metric: SceneBudgetMetric
  /** 当前值；unknownGeometry 为未知形状节点数量。 */
  value: number | string
  limit: number | null
  /** 相关节点（三角面取贡献最大的若干网格；未知几何取全部未知节点）。 */
  nodeIds: string[]
  advice: SceneBudgetAdvice
  /** 人读建议；核心计算不写文案，由 API 按语言补充。 */
  suggestion?: string
}

export interface SceneBudgetFailureDetail {
  totals: SceneBudgetTotals
  violations: SceneBudgetViolation[]
  /** 按三角面降序的节点明细（有上限，避免 422 响应过大）。 */
  nodes: SceneBudgetNodeUsage[]
  missingMaterialNodeIds: string[]
  missingTextures: string[]
}

export const sceneBudgetNodeUsageSchema = z.object({
  id: z.string(),
  name: z.string(),
  shape: z.string(),
  triangles: z.number(),
  source: z.enum(['exact', 'estimate', 'unknown']),
})

export const sceneBudgetViolationSchema = z.object({
  metric: z.enum(SCENE_BUDGET_METRICS),
  value: z.union([z.number(), z.string()]),
  limit: z.number().nullable(),
  nodeIds: z.array(z.string()),
  advice: z.enum(SCENE_BUDGET_ADVICES),
  suggestion: z.string().optional(),
})

export const sceneBudgetFailureDetailSchema = z.object({
  totals: z.object({
    nodes: z.number(),
    meshes: z.number(),
    triangles: z.number(),
    lights: z.number(),
    shadowLights: z.number(),
    bytes: z.number().nullable(),
    textures: z.number(),
    models: z.object({
      files: z.number(),
      bytes: z.number(),
      triangles: z.number(),
    }),
  }),
  violations: z.array(sceneBudgetViolationSchema),
  nodes: z.array(sceneBudgetNodeUsageSchema),
  missingMaterialNodeIds: z.array(z.string()),
  missingTextures: z.array(z.string()),
})
