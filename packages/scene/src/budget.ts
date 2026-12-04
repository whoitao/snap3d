import {
  getGeometryDefinition,
  estimateTriangles,
  type SceneBudgetAdvice,
  type SceneBudgetFailureDetail,
  type SceneBudgetLimits,
  type SceneBudgetNodeUsage,
  type SceneBudgetTotals,
  type SceneBudgetViolation,
} from '@snap3d/shared'

import { sceneByteLength, type SceneMaterial, type SceneNode } from './schema'

/**
 * 场景预算体检（纯函数，不依赖 three / React）。
 *
 * Scene v2 的节点是扁平数组 + parentId；组合素材在入场景时已经展开为
 * group + mesh 节点，因此这里统计全部 mesh 即包含展开后的组合素材。
 * group 嵌套只影响组织方式，不影响面数。
 */

export interface SceneBudgetScene {
  nodes: readonly SceneNode[]
  materials?: Readonly<Record<string, SceneMaterial>>
}

export interface SceneBudgetCatalogs {
  /** 已知存储中的贴图路径；提供时才能判断「缺失贴图引用」。 */
  texturePaths?: ReadonlySet<string> | readonly string[]
}

export interface SceneBudgetOptions {
  limits?: SceneBudgetLimits
  /** 默认 true；编辑器实时提示可关掉，避免每次变更都 JSON.stringify 大场景。 */
  measureBytes?: boolean
  /** 默认 true；只需要总量时关掉，跳过逐节点明细分配。 */
  collectBreakdown?: boolean
  catalogs?: SceneBudgetCatalogs
}

export interface SceneBudgetResult {
  ok: boolean
  totals: SceneBudgetTotals
  breakdown: SceneBudgetNodeUsage[]
  violations: SceneBudgetViolation[]
  missingMaterialNodeIds: string[]
  missingTextures: string[]
}

const TEXTURE_KEYS = ['map', 'normalMap', 'roughnessMap'] as const

/** 422 响应里的节点明细上限。 */
export const SCENE_BUDGET_DETAIL_NODE_LIMIT = 20

/** 超限项里列出的节点上限。 */
const VIOLATION_NODE_LIMIT = 10

function finiteLimit(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function adviceFor(metric: SceneBudgetViolation['metric']): SceneBudgetAdvice {
  switch (metric) {
    case 'nodes':
      return 'reduce_nodes'
    case 'triangles':
      return 'reduce_triangles'
    case 'shadowLights':
      return 'disable_shadow_lights'
    case 'bytes':
      return 'reduce_scene_bytes'
    case 'unknownGeometry':
      return 'replace_unknown_geometry'
  }
}

function topTriangleNodes(breakdown: readonly SceneBudgetNodeUsage[]): string[] {
  return [...breakdown]
    .sort((a, b) => b.triangles - a.triangles || a.id.localeCompare(b.id))
    .slice(0, VIOLATION_NODE_LIMIT)
    .map((node) => node.id)
}

/**
 * 扫描原始场景 JSON 中的未知几何形状。
 * 用于发布前在 Zod 结构校验之前给出比「场景数据不合法」更明确的阻断提示。
 */
export function findUnknownGeometryNodes(scene: unknown): Array<{
  nodeId: string
  name: string
  shape: string
}> {
  if (!scene || typeof scene !== 'object') return []
  const nodes = (scene as { nodes?: unknown }).nodes
  if (!Array.isArray(nodes)) return []

  const unknown: Array<{ nodeId: string; name: string; shape: string }> = []
  for (const raw of nodes) {
    if (!raw || typeof raw !== 'object') continue
    const node = raw as {
      id?: unknown
      name?: unknown
      type?: unknown
      geometry?: { shape?: unknown }
    }
    if (node.type !== 'mesh') continue
    const shape = node.geometry?.shape
    if (typeof shape !== 'string') continue
    if (getGeometryDefinition(shape)) continue

    unknown.push({
      nodeId: typeof node.id === 'string' ? node.id : '',
      name: typeof node.name === 'string' ? node.name : '',
      shape,
    })
  }
  return unknown
}

/**
 * 计算场景预算。
 *
 * 口径：
 * - nodes：全部节点（group / mesh / light / camera）
 * - meshes：mesh 节点
 * - triangles：每个 mesh 按 A4 注册表估算；未知形状按保守上界计并单独阻断
 * - shadowLights：light.castShadow === true 的节点（含隐藏节点，与 Schema 校验一致）
 * - bytes：measureBytes 时按 UTF-8 实际字节
 * - textures：材质中非空 map / normalMap / roughnessMap 的唯一路径数
 */
export function computeSceneBudget(
  scene: SceneBudgetScene,
  options: SceneBudgetOptions = {},
): SceneBudgetResult {
  const { limits = {}, measureBytes = true, collectBreakdown = true, catalogs } = options
  const materials = scene.materials ?? {}

  let meshes = 0
  let triangles = 0
  let lights = 0
  let shadowLights = 0

  const breakdown: SceneBudgetNodeUsage[] = []
  const missingMaterialNodeIds: string[] = []
  const unknownNodeIds: string[] = []
  const shadowLightIds: string[] = []

  for (const node of scene.nodes) {
    if (!node || typeof node !== 'object') continue

    if (node.type === 'light') {
      lights += 1
      if (node.light?.castShadow) {
        shadowLights += 1
        if (shadowLightIds.length < VIOLATION_NODE_LIMIT) shadowLightIds.push(node.id)
      }
      continue
    }

    if (node.type !== 'mesh') continue
    meshes += 1

    const geometry = node.geometry as { shape?: unknown; params?: unknown } | null | undefined
    const shape = geometry?.shape
    // 结构损坏的节点交给 Schema 校验报 400，这里不猜几何类型。
    if (typeof shape !== 'string') continue
    const params =
      geometry?.params && typeof geometry.params === 'object'
        ? (geometry.params as Record<string, unknown>)
        : {}

    const estimate = estimateTriangles(shape, params)
    triangles += estimate.triangles

    if (estimate.source === 'unknown') unknownNodeIds.push(node.id)

    if (node.materialId !== null && !(node.materialId in materials)) {
      missingMaterialNodeIds.push(node.id)
    }

    if (collectBreakdown) {
      breakdown.push({
        id: node.id,
        name: node.name,
        shape,
        triangles: estimate.triangles,
        source: estimate.source,
      })
    }
  }

  const texturePaths = new Set<string>()
  for (const material of Object.values(materials)) {
    if (!material) continue
    for (const key of TEXTURE_KEYS) {
      const value = material[key]
      if (typeof value === 'string' && value) texturePaths.add(value)
    }
  }

  const catalog = catalogs?.texturePaths
  const catalogSet =
    catalog === undefined ? null : catalog instanceof Set ? catalog : new Set(catalog)
  const missingTextures = catalogSet
    ? [...texturePaths].filter((path) => !catalogSet.has(path)).sort()
    : []

  const bytes = measureBytes ? sceneByteLength(scene) : null

  const violations: SceneBudgetViolation[] = []

  const maxNodes = finiteLimit(limits.maxNodes)
  if (maxNodes !== null && scene.nodes.length > maxNodes) {
    violations.push({
      metric: 'nodes',
      value: scene.nodes.length,
      limit: maxNodes,
      // 超出上限的部分通常就是刚加进来的节点，列出来便于定位。
      nodeIds: scene.nodes.slice(maxNodes, maxNodes + VIOLATION_NODE_LIMIT).map((node) => node.id),
      advice: adviceFor('nodes'),
    })
  }

  const maxTriangles = finiteLimit(limits.maxTriangles)
  if (maxTriangles !== null && triangles > maxTriangles) {
    violations.push({
      metric: 'triangles',
      value: triangles,
      limit: maxTriangles,
      nodeIds: topTriangleNodes(breakdown),
      advice: adviceFor('triangles'),
    })
  }

  const maxShadowLights = finiteLimit(limits.maxShadowLights)
  if (maxShadowLights !== null && shadowLights > maxShadowLights) {
    violations.push({
      metric: 'shadowLights',
      value: shadowLights,
      limit: maxShadowLights,
      nodeIds: shadowLightIds,
      advice: adviceFor('shadowLights'),
    })
  }

  const maxBytes = finiteLimit(limits.maxBytes)
  if (bytes !== null && maxBytes !== null && bytes > maxBytes) {
    violations.push({
      metric: 'bytes',
      value: bytes,
      limit: maxBytes,
      nodeIds: [],
      advice: adviceFor('bytes'),
    })
  }

  if (unknownNodeIds.length > 0) {
    violations.push({
      metric: 'unknownGeometry',
      value: unknownNodeIds.length,
      limit: null,
      nodeIds: unknownNodeIds.slice(0, VIOLATION_NODE_LIMIT),
      advice: adviceFor('unknownGeometry'),
    })
  }

  return {
    ok: violations.length === 0,
    totals: {
      nodes: scene.nodes.length,
      meshes,
      triangles,
      lights,
      shadowLights,
      bytes,
      textures: texturePaths.size,
    },
    breakdown,
    violations,
    missingMaterialNodeIds,
    missingTextures,
  }
}

/** 生成可直接放进 422 响应的结构；节点明细按三角面降序截断。 */
export function toSceneBudgetFailureDetail(
  result: SceneBudgetResult,
  nodeLimit = SCENE_BUDGET_DETAIL_NODE_LIMIT,
): SceneBudgetFailureDetail {
  const nodes = [...result.breakdown]
    .sort((a, b) => b.triangles - a.triangles || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, nodeLimit))

  return {
    totals: result.totals,
    violations: result.violations,
    nodes,
    missingMaterialNodeIds: result.missingMaterialNodeIds,
    missingTextures: result.missingTextures,
  }
}
