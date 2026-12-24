import {
  getGeometryDefinition,
  estimateSweepTriangles,
  estimateTriangles,
  geometryEnumFields,
  type SceneBudgetAdvice,
  type SceneBudgetFailureDetail,
  type SceneBudgetLimits,
  type SceneBudgetModelStats,
  type SceneBudgetNodeUsage,
  type SceneBudgetTotals,
  type SceneBudgetViolation,
} from '@snap3d/shared'

import { expandLinkedInstances } from './linked-instances'
import { sceneByteLength, type Scene, type SceneMaterial, type SceneNode } from './schema'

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

/** D13.7：项目模型台账（由 API 按 projectId 查询后传入）。 */
export interface SceneBudgetModelInfo {
  triangleCount: number
  bytes?: number
  meshCount?: number
}

export interface SceneBudgetModelCatalog {
  /** modelId → 台账统计；缺失表示数据库未找到该模型。 */
  models?: Readonly<Record<string, SceneBudgetModelInfo>>
  /** 项目模型总文件数/字节数（含未被场景引用的文件）。 */
  files?: number
  bytes?: number
}

export interface SceneBudgetOptions {
  limits?: SceneBudgetLimits
  /** 默认 true；编辑器实时提示可关掉，避免每次变更都 JSON.stringify 大场景。 */
  measureBytes?: boolean
  /** 默认 true；只需要总量时关掉，跳过逐节点明细分配。 */
  collectBreakdown?: boolean
  catalogs?: SceneBudgetCatalogs
  /** D13.7：导入模型的三角面与项目模型卷宗统计。 */
  modelCatalog?: SceneBudgetModelCatalog
  /**
   * M2：求值后的真实三角面（编辑器预检/导出前由求值器统计后传入）。
   * 未提供时对修改器做保守估算，保证服务端不依赖 three 也能拦截明显超限。
   */
  evaluation?: SceneBudgetEvaluation
}

export interface SceneBudgetEvaluation {
  /** nodeId → 求值后三角面。 */
  triangles?: Readonly<Record<string, number>>
  /** 布尔/裁剪操作数节点：只参与求值，不进入渲染/导出，不重复计入三角面。 */
  hiddenNodeIds?: readonly string[]
}

/** 布尔/裁剪操作数不进入渲染；没有求值结果时也要从预算里排除。 */
export function collectModifierOperandIds(
  nodes: readonly Pick<SceneNode, 'id' | 'type'>[],
): Set<string> {
  const ids = new Set<string>()
  for (const node of nodes) {
    if (node.type !== 'mesh') continue
    const modifiers = (node as { modifiers?: readonly { type?: string; operandNodeId?: string }[] })
      .modifiers
    if (!modifiers) continue
    for (const modifier of modifiers) {
      if (
        (modifier.type === 'boolean' || modifier.type === 'clip') &&
        typeof modifier.operandNodeId === 'string'
      ) {
        ids.add(modifier.operandNodeId)
      }
    }
  }
  return ids
}

/**
 * 没有求值结果时的修改器三角面估算：
 * - 盒子倒角：RoundedBoxGeometry 的三角面为 12 × (2·segments + 1)²；
 * - 布尔：差集按目标面数（孔壁少量增加），并集相加，交集取较小值。
 * 只用于服务端预检，客户端发布前应传入 `evaluation.triangles` 精确值。
 */
function estimateWithModifiers(
  baseTriangles: number,
  geometry: { kind?: unknown; shape?: unknown },
  modifiers: readonly {
    type?: string
    enabled?: boolean
    operation?: string
    segments?: number
    count?: number
    levels?: number
  }[],
): { triangles: number; modified: boolean } {
  let triangles = baseTriangles
  let hasBoolean = false
  let modified = false

  for (const modifier of modifiers) {
    if (modifier.enabled === false) continue
    if (modifier.type === 'mirror') {
      triangles *= 2
      modified = true
      continue
    }
    if (modifier.type === 'array') {
      triangles *= Math.max(1, Math.min(50, Math.round(modifier.count ?? 2)))
      modified = true
      continue
    }
    if (modifier.type === 'solidify') {
      // 前后两面 + 边界侧壁；侧壁按开放边估算，上限约 base/2。
      triangles = triangles * 2 + Math.ceil(baseTriangles / 2)
      modified = true
      continue
    }
    if (modifier.type === 'subdivision') {
      const levels = Math.max(1, Math.min(3, Math.round(modifier.levels ?? 1)))
      triangles *= 4 ** levels
      modified = true
      continue
    }
    if (modifier.type === 'boolean') {
      hasBoolean = true
      modified = true
      const operand = Math.max(1, Math.round(baseTriangles * 0.5))
      if (modifier.operation === 'union') triangles = triangles + operand
      else if (modifier.operation === 'intersect')
        triangles = Math.max(1, Math.min(triangles, operand))
      else triangles = triangles + Math.round(operand * 0.15)
      continue
    }
    if (modifier.type === 'clip') {
      // 裁剪只切分原三角面，不生成封盖；保守按最多翻倍估算。
      triangles = Math.ceil(triangles * 1.5)
      modified = true
      continue
    }
    if (modifier.type === 'bevel' && !hasBoolean && geometry.shape === 'box') {
      const segments = Math.max(1, Math.min(16, Math.round(modifier.segments ?? 2)))
      triangles = 12 * (2 * segments + 1) ** 2
      modified = true
    }
  }

  return { triangles, modified }
}

export interface SceneBudgetResult {
  ok: boolean
  totals: SceneBudgetTotals
  breakdown: SceneBudgetNodeUsage[]
  violations: SceneBudgetViolation[]
  missingMaterialNodeIds: string[]
  missingTextures: string[]
}

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'aoMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
] as const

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
      geometry?: { kind?: unknown; shape?: unknown }
    }
    if (node.type !== 'mesh') continue
    if (node.geometry?.kind === 'sweep' || node.geometry?.kind === 'custom') continue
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
 * - textures：材质中 7 个纹理通道出现的唯一路径数
 */
export function computeSceneBudget(
  scene: SceneBudgetScene,
  options: SceneBudgetOptions = {},
): SceneBudgetResult {
  const { limits = {}, measureBytes = true, collectBreakdown = true, catalogs } = options
  const materialMap = scene.materials ?? {}
  const modelInfos = options.modelCatalog?.models ?? {}
  // 链接实例按展开后的有效节点统计几何/灯光；存储节点数仍按原始 scene.nodes。
  const effectiveNodes = expandLinkedInstances(scene as unknown as Scene).scene.nodes

  let meshes = 0
  let triangles = 0
  let lights = 0
  let shadowLights = 0
  let modelTriangles = 0

  const breakdown: SceneBudgetNodeUsage[] = []
  const missingMaterialNodeIds: string[] = []
  const unknownNodeIds: string[] = []
  const shadowLightIds: string[] = []
  const countedModels = new Set<string>()
  const referencedModels = new Set<string>()
  const hiddenNodeIds = new Set([
    ...(options.evaluation?.hiddenNodeIds ?? []),
    ...collectModifierOperandIds(effectiveNodes),
  ])
  const evaluatedTriangles = options.evaluation?.triangles ?? null
  const baseStats = new Map<
    string,
    {
      shape: string
      triangles: number
      source: 'exact' | 'estimate' | 'unknown'
      modified: boolean
    }
  >()

  // 第一遍：统计基础几何与节点/灯光；布尔操作数跳过，避免和结果重复计数。
  for (const node of effectiveNodes) {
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

    const materialMissing = node.materialId !== null && !(node.materialId in materialMap)
    if (materialMissing) missingMaterialNodeIds.push(node.id)

    if (hiddenNodeIds.has(node.id)) continue

    const geometry = node.geometry as
      | {
          kind?: unknown
          shape?: unknown
          params?: unknown
          modelId?: unknown
          points?: unknown
          tubularSegments?: unknown
          radialSegments?: unknown
          closed?: unknown
        }
      | null
      | undefined

    // D13.7：导入模型按项目台账里的三角面计入；同一个模型只计一次，
    // 避免多 mesh 引用同一文件时重复累加文件总量。
    if (geometry?.kind === 'model') {
      const modelId = typeof geometry.modelId === 'string' ? geometry.modelId : ''
      const info = modelId ? modelInfos[modelId] : undefined
      if (modelId) referencedModels.add(modelId)
      let nodeTriangles = 0
      if (info && !countedModels.has(modelId)) {
        countedModels.add(modelId)
        nodeTriangles = Math.max(0, Math.round(info.triangleCount))
        modelTriangles += nodeTriangles
      }
      baseStats.set(node.id, {
        shape: 'model',
        triangles: nodeTriangles,
        source: info ? 'exact' : 'unknown',
        modified: false,
      })
      continue
    }

    // M3：custom 几何直接按索引数统计，不再走形状注册表。
    if (geometry?.kind === 'custom') {
      const custom = geometry as { indices?: unknown }
      const indices = Array.isArray(custom.indices) ? custom.indices.length : 0
      baseStats.set(node.id, {
        shape: 'custom',
        triangles: Math.max(0, Math.floor(indices / 3)),
        source: 'exact',
        modified: false,
      })
      continue
    }

    const shape = geometry?.shape
    // 结构损坏的节点交给 Schema 校验报 400，这里不猜几何类型。
    if (typeof shape !== 'string') continue

    // 曲线管没有 params 表，按 TubeGeometry + 两端封口公式精确估算。
    if (geometry?.kind === 'sweep') {
      baseStats.set(node.id, {
        shape: 'sweep',
        triangles: estimateSweepTriangles(geometry),
        source: 'exact',
        modified: false,
      })
      continue
    }

    const params =
      geometry?.params && typeof geometry.params === 'object'
        ? (geometry.params as Record<string, unknown>)
        : {}

    const enumFields = geometry ? geometryEnumFields(geometry) : {}
    const estimate = estimateTriangles(shape, params, enumFields)
    baseStats.set(node.id, {
      shape,
      triangles: estimate.triangles,
      source: estimate.source,
      modified: false,
    })
  }

  // 第二遍：套用求值后三角面（或修改器估算），再汇总明细。
  for (const node of effectiveNodes) {
    if (node.type !== 'mesh' || hiddenNodeIds.has(node.id)) continue
    const base = baseStats.get(node.id)
    if (!base) continue

    const evaluated = evaluatedTriangles?.[node.id]
    const hasExact = typeof evaluated === 'number' && Number.isFinite(evaluated)
    let nodeTriangles = base.triangles
    let source = base.source

    if (hasExact) {
      nodeTriangles = Math.max(0, Math.round(evaluated))
      source = 'exact'
    } else {
      const modifiers = (node as { modifiers?: readonly { type?: string }[] }).modifiers ?? []
      if (modifiers.length > 0) {
        const result = estimateWithModifiers(base.triangles, node.geometry, modifiers)
        nodeTriangles = result.triangles
        if (result.modified && source !== 'unknown') source = 'estimate'
      }
    }

    if (source === 'unknown') unknownNodeIds.push(node.id)
    triangles += nodeTriangles

    if (collectBreakdown) {
      breakdown.push({
        id: node.id,
        name: node.name,
        shape: base.shape,
        triangles: nodeTriangles,
        source,
      })
    }
  }

  const texturePaths = new Set<string>()
  for (const material of Object.values(materialMap)) {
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
  const modelBytes =
    options.modelCatalog?.bytes ??
    [...countedModels].reduce((sum, id) => sum + (modelInfos[id]?.bytes ?? 0), 0)
  const models: SceneBudgetModelStats = {
    files: options.modelCatalog?.files ?? referencedModels.size,
    bytes: Math.max(0, Math.round(modelBytes)),
    triangles: modelTriangles,
  }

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
      models,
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
