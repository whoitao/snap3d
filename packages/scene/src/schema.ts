import {
  TONE_MAPPINGS,
  hexColorSchema,
  materialParamsSchema,
  primitiveGeometrySchema,
  quaternionSchema,
  vec3Schema,
  type EditableGeometry,
} from '@snap3d/shared'
import { z } from 'zod'

import type { ModelGeometry, SceneAnimation } from './schema-v3'

/**
 * Scene Schema v2：A1 起为当前版本。v2 相对 v1 只做加法——
 * 新增 `rendering` 渲染配置扩展位（A2 才实现解析），其余结构与语义保持不变。
 * v1 数据读取时由 `migrateScene` 透明升级。
 */
export const SCENE_SCHEMA_VERSION = 2 as const

/** 冻结的 v1 版本号：仅用于降级输出与历史数据兼容校验。 */
export const SCENE_LEGACY_SCHEMA_VERSION = 1 as const

export const DEFAULT_SCENE_LIMITS = {
  maxNodes: 1000,
  maxTriangles: 300_000,
  maxShadowLights: 8,
  maxBytes: 2_000_000,
  /** M4：集合数量上限；集合不是变换节点，不占 maxNodes。 */
  maxCollections: 100,
} as const

/** 链接实例展开后的有效节点上限（防运行时膨胀；存储节点仍按 maxNodes）。 */
export const MAX_LINKED_EXPANSION_NODES = 10_000

export interface SceneLimits {
  maxNodes: number
  maxTriangles: number
  maxShadowLights: number
  maxBytes: number
  maxCollections: number
}

const ID_BODY = '[A-Za-z0-9_-]{8,24}'

export const NODE_ID_PATTERN = new RegExp(`^n_${ID_BODY}$`)
export const CAMERA_ID_PATTERN = new RegExp(`^cam_${ID_BODY}$`)
export const MATERIAL_ID_PATTERN = new RegExp(`^mat_${ID_BODY}$`)
export const COLLECTION_ID_PATTERN = new RegExp(`^col_${ID_BODY}$`)

export const nodeIdSchema = z.string().regex(NODE_ID_PATTERN, '节点 ID 必须以 n_ 开头')
export const cameraIdSchema = z.string().regex(CAMERA_ID_PATTERN, '相机 ID 必须以 cam_ 开头')
export const materialIdSchema = z.string().regex(MATERIAL_ID_PATTERN, '材质 ID 必须以 mat_ 开头')
export const collectionIdSchema = z
  .string()
  .regex(COLLECTION_ID_PATTERN, '集合 ID 必须以 col_ 开头')

export const transformSchema = z.strictObject({
  position: vec3Schema,
  rotation: quaternionSchema,
  scale: vec3Schema.refine(
    (value) => {
      const [sx, sy, sz] = value
      return sx > 0 && sy > 0 && sz > 0
    },
    { message: '缩放分量必须大于 0' },
  ),
})

export type SceneTransform = z.infer<typeof transformSchema>

export const sceneMaterialSchema = z.strictObject({
  name: z.string().trim().min(1, '材质名称不能为空').max(80),
  sourceMaterialId: z.string().uuid().nullable().default(null),
  ...materialParamsSchema.shape,
  /** M2：UV 投影；缺省保持原始 UV，旧场景不写默认值。 */
  projection: z.enum(['uv', 'box', 'triplanar']).optional(),
  projectionScale: z.number().finite().positive().max(100).optional(),
})

export type SceneMaterial = z.infer<typeof sceneMaterialSchema>

/**
 * M4-2：灯光进阶字段（全部可选，旧场景不写默认值）。
 * - rectArea：面光，需要 RectAreaLightUniformsLib；不支持阴影；
 * - colorTemperature：色温（K），设置后优先于 color；
 * - ies：IES 预设（不做任意文件解析），运行时降级为聚光灯参数；
 * - linkNodeIds / linkCollectionIds：灯光链接，用 Object3D.layers 实现；
 *   glTF 不支持，导出时明确提示。
 */
export const LIGHT_IES_PRESETS = ['off', 'downlight', 'wallwash', 'spot'] as const
export type LightIesPreset = (typeof LIGHT_IES_PRESETS)[number]

export const lightNodeConfigSchema = z.strictObject({
  kind: z.enum(['ambient', 'hemisphere', 'directional', 'point', 'spot', 'rectArea']),
  color: hexColorSchema,
  intensity: z.number().min(0).max(50),
  target: vec3Schema,
  castShadow: z.boolean(),
  distance: z.number().positive().max(1000).optional(),
  angle: z
    .number()
    .min(0.01)
    .max(Math.PI / 2)
    .optional(),
  penumbra: z.number().min(0).max(1).optional(),
  /** 面光尺寸（米）；rectArea 专用。 */
  width: z.number().positive().max(20).optional(),
  height: z.number().positive().max(20).optional(),
  /** 色温 1000–20000 K；存在时忽略 color。 */
  colorTemperature: z.number().int().min(1000).max(20000).optional(),
  ies: z.enum(LIGHT_IES_PRESETS).optional(),
  /** 灯光链接：只照亮这些节点（含其子树）。 */
  linkNodeIds: z.array(nodeIdSchema).max(100).optional(),
  /** 灯光链接：只照亮这些集合内的节点。 */
  linkCollectionIds: z.array(collectionIdSchema).max(50).optional(),
})

export type LightNodeConfig = z.infer<typeof lightNodeConfigSchema>

export const cameraNodeConfigSchema = z.strictObject({
  kind: z.enum(['perspective', 'orthographic']),
  fov: z.number().min(10, 'FOV 不能小于 10').max(120, 'FOV 不能大于 120'),
  near: z.number().positive(),
  far: z.number().positive(),
  target: vec3Schema,
  zoom: z.number().positive().max(100).optional(),
})

export type CameraNodeConfig = z.infer<typeof cameraNodeConfigSchema>

export const sceneBackgroundSchema = z.strictObject({
  type: z.enum(['color', 'gradient']),
  color: hexColorSchema,
  from: hexColorSchema,
  to: hexColorSchema,
})

export type SceneBackground = z.infer<typeof sceneBackgroundSchema>

export const sceneEnvironmentSchema = z.strictObject({
  environmentId: z.string().trim().min(1).max(120),
  background: sceneBackgroundSchema,
  exposure: z.number().min(0.1).max(5),
  toneMapping: z.enum(TONE_MAPPINGS),
})

export type SceneEnvironment = z.infer<typeof sceneEnvironmentSchema>

/**
 * v2 新增：场景级渲染配置扩展位。
 * A1 只定义结构与默认值，不实现 RenderProfile 解析（A2 负责把三者合并为渲染参数）。
 * 默认值刻意对齐当前分享页的写死行为：1024 阴影贴图、#111a23 的 200m 地面，
 * 这样 A2 接管前，三端行为不会因为本字段出现而变化。
 */
export const SCENE_RENDERING_VERSION = 1 as const

export const SHADOW_MAP_SIZES = [512, 1024, 2048, 4096] as const

export type ShadowMapSize = (typeof SHADOW_MAP_SIZES)[number]

export const SCENE_WALK_MODES = ['auto', 'enabled', 'disabled'] as const
export type SceneWalkMode = (typeof SCENE_WALK_MODES)[number]

/** 分享页漫游：默认自动检测；手动起点记录水平位置与朝向，视高仍由碰撞地面决定。 */
export const sceneWalkSchema = z.strictObject({
  mode: z.enum(SCENE_WALK_MODES).default('auto'),
  start: z
    .strictObject({
      position: vec3Schema,
      target: vec3Schema,
    })
    .nullable()
    .default(null),
})

export type SceneWalk = z.infer<typeof sceneWalkSchema>

export const sceneRenderingSchema = z.strictObject({
  /** 渲染配置自身的结构版本，便于 A2 之后继续演进而不动场景版本号。 */
  version: z.literal(SCENE_RENDERING_VERSION),
  shadows: z.strictObject({
    enabled: z.boolean(),
    mapSize: z.union([z.literal(512), z.literal(1024), z.literal(2048), z.literal(4096)]),
  }),
  ground: z.strictObject({
    enabled: z.boolean(),
    color: hexColorSchema,
    /** 地面边长（米），正方形。默认 200 与当前分享页平面一致。 */
    size: z.number().positive().max(10_000),
  }),
  /** 可选以保持旧 v2 底稿稳定；保存为 v3 时补默认值。 */
  walk: sceneWalkSchema.optional(),
})

export type SceneRendering = z.infer<typeof sceneRenderingSchema>

export const DEFAULT_SCENE_RENDERING: SceneRendering = {
  version: SCENE_RENDERING_VERSION,
  shadows: { enabled: true, mapSize: 1024 },
  ground: { enabled: true, color: '#111a23', size: 200 },
}

/** 返回独立副本，避免默认值对象被调用方原地修改。 */
export function createDefaultSceneRendering(): SceneRendering {
  return {
    version: DEFAULT_SCENE_RENDERING.version,
    shadows: { ...DEFAULT_SCENE_RENDERING.shadows },
    ground: { ...DEFAULT_SCENE_RENDERING.ground },
  }
}

export const sceneMetaSchema = z.strictObject({
  appVersion: z.string().trim().min(1).max(40),
  createdAt: z.string().trim().min(1),
  updatedAt: z.string().trim().min(1),
})

export const sceneEditorSchema = z.strictObject({
  activeCameraId: cameraIdSchema.nullable(),
  activeTool: z.enum(['translate', 'rotate', 'scale']),
  space: z.enum(['world', 'local']),
  grid: z.boolean(),
  snap: z.strictObject({
    translate: z.number().positive().max(1000),
    rotate: z.number().positive().max(360),
    scale: z.number().positive().max(100),
  }),
})

export type SceneEditorState = z.infer<typeof sceneEditorSchema>

/**
 * M4-4：集合不是 transform 节点，只做组织/显隐/锁定/过滤。
 * 采用扁平数组 + parentId，避免与 group 的变换语义混淆；
 * 节点的归属写在 `node.collectionId?`。
 */
export const sceneCollectionSchema = z.strictObject({
  id: collectionIdSchema,
  name: z.string().trim().min(1, '集合名称不能为空').max(120),
  parentId: collectionIdSchema.nullable(),
  visible: z.boolean(),
  locked: z.boolean(),
})

export type SceneCollection = z.infer<typeof sceneCollectionSchema>

export const nodeBaseShape = {
  name: z.string().trim().min(1, '节点名称不能为空').max(120),
  parentId: nodeIdSchema.nullable(),
  transform: transformSchema,
  visible: z.boolean(),
  locked: z.boolean(),
  /** M4：所属集合；null/缺省表示未归类。 */
  collectionId: collectionIdSchema.nullable().optional(),
}

export const groupNodeSchema = z.strictObject({
  id: nodeIdSchema,
  type: z.literal('group'),
  ...nodeBaseShape,
  /** 链接实例：只保存引用与自身变换；源组件子树在运行时展开。 */
  linkedSourceId: nodeIdSchema.optional(),
})

export const meshNodeSchema = z.strictObject({
  id: nodeIdSchema,
  type: z.literal('mesh'),
  ...nodeBaseShape,
  geometry: primitiveGeometrySchema,
  materialId: materialIdSchema.nullable(),
  castShadow: z.boolean(),
  receiveShadow: z.boolean(),
})

export const lightNodeSchema = z.strictObject({
  id: nodeIdSchema,
  type: z.literal('light'),
  ...nodeBaseShape,
  light: lightNodeConfigSchema,
})

export const cameraNodeSchema = z.strictObject({
  id: cameraIdSchema,
  type: z.literal('camera'),
  ...nodeBaseShape,
  camera: cameraNodeConfigSchema,
})

export const sceneNodeSchema = z.discriminatedUnion('type', [
  groupNodeSchema,
  meshNodeSchema,
  lightNodeSchema,
  cameraNodeSchema,
])

export type GroupSceneNode = z.infer<typeof groupNodeSchema>
type ParsedMeshSceneNode = z.infer<typeof meshNodeSchema>
export type LightSceneNode = z.infer<typeof lightNodeSchema>
export type CameraSceneNode = z.infer<typeof cameraNodeSchema>

/**
 * 编辑器底稿仍是 v2，但几何类型允许 v3 procedural：
 * - 运行时 v2 校验器 `meshNodeSchema` 仍只接受 9 种 primitive；
 * - v3 数据经 `toEditorBase` 原样保留 procedural，不能强行 cast 成 primitive；
 * - 保存/发布由 `parseSceneV3` 做最终结构校验。
 */
export type MeshSceneNode = Omit<ParsedMeshSceneNode, 'geometry'> & {
  geometry: EditableGeometry | ModelGeometry
}

export type SceneNode = GroupSceneNode | MeshSceneNode | LightSceneNode | CameraSceneNode

export interface SceneValidationLimits {
  maxNodes?: number
  maxShadowLights?: number
  maxBytes?: number
}

export interface ResolvedSceneLimits {
  maxNodes: number
  maxShadowLights: number
  maxBytes: number
}

export function resolveSceneLimits(limits: SceneValidationLimits): ResolvedSceneLimits {
  return {
    maxNodes: limits.maxNodes ?? DEFAULT_SCENE_LIMITS.maxNodes,
    maxShadowLights: limits.maxShadowLights ?? DEFAULT_SCENE_LIMITS.maxShadowLights,
    maxBytes: limits.maxBytes ?? DEFAULT_SCENE_LIMITS.maxBytes,
  }
}

/** v1 / v2 共用的顶层字段（不含 schemaVersion 与 v2 专有字段）。 */
function sceneTopShape(limits: ResolvedSceneLimits) {
  return {
    meta: sceneMetaSchema,
    projectType: z.string().trim().min(1).max(40),
    units: z.literal('m'),
    environment: sceneEnvironmentSchema,
    materials: z.record(materialIdSchema, sceneMaterialSchema),
    nodes: z.array(sceneNodeSchema).max(limits.maxNodes, `节点数量不能超过 ${limits.maxNodes}`),
    /** M4：可选集合数组；旧场景不写，保持逐字节稳定。 */
    collections: z
      .array(sceneCollectionSchema)
      .max(
        DEFAULT_SCENE_LIMITS.maxCollections,
        `集合数量不能超过 ${DEFAULT_SCENE_LIMITS.maxCollections}`,
      )
      .optional(),
    editor: sceneEditorSchema,
  }
}

/**
 * 结构校验所需的最小节点形状。v2 / v3 节点都满足：
 * 版本差异只体现在 geometry / light / editor 的附加字段，不影响这些公共关系。
 */
export interface SceneRefinementNode {
  id: string
  type: 'group' | 'mesh' | 'light' | 'camera'
  parentId: string | null
  materialId?: string | null
  camera?: { near: number; far: number }
  light?: { castShadow: boolean }
  /** M4：所属集合；用于集合引用与可见性校验。 */
  collectionId?: string | null
  /** 链接实例的源组件 id（仅 group 使用）。 */
  linkedSourceId?: string | null
  /** 仅用于校验链接源子树的修改器操作数闭合。 */
  modifiers?: readonly object[]
}

export interface SceneRefinementCollection {
  id: string
  parentId: string | null
}

export interface SceneRefinementInput {
  nodes: SceneRefinementNode[]
  materials: Record<string, unknown>
  editor: { activeCameraId: string | null }
  collections?: SceneRefinementCollection[]
}

/** v1 / v2 / v3 共用的结构校验：ID、父子关系、材质引用、相机与阴影灯上限。 */
export function refineSceneStructure(limits: ResolvedSceneLimits) {
  return (scene: SceneRefinementInput, ctx: z.RefinementCtx) => {
    if (JSON.stringify(scene).length > limits.maxBytes) {
      ctx.addIssue({ code: 'custom', message: '场景体积超过 2 MB', path: [] })
      return
    }

    const nodeIds = new Map<string, SceneRefinementNode>()
    scene.nodes.forEach((node, index) => {
      if (nodeIds.has(node.id)) {
        ctx.addIssue({
          code: 'custom',
          message: '节点 ID 重复',
          path: ['nodes', index, 'id'],
        })
      }
      nodeIds.set(node.id, node)

      if (node.type === 'camera' && !CAMERA_ID_PATTERN.test(node.id)) {
        ctx.addIssue({
          code: 'custom',
          message: '相机节点 ID 必须以 cam_ 开头',
          path: ['nodes', index, 'id'],
        })
      }
      if (node.type !== 'camera' && !NODE_ID_PATTERN.test(node.id)) {
        ctx.addIssue({
          code: 'custom',
          message: '节点 ID 必须以 n_ 开头',
          path: ['nodes', index, 'id'],
        })
      }
    })

    scene.nodes.forEach((node, index) => {
      if (node.parentId !== null) {
        const parent = nodeIds.get(node.parentId)
        if (!parent) {
          ctx.addIssue({
            code: 'custom',
            message: '父节点不存在',
            path: ['nodes', index, 'parentId'],
          })
        } else if (parent.type !== 'group') {
          ctx.addIssue({
            code: 'custom',
            message: '父节点必须是 group',
            path: ['nodes', index, 'parentId'],
          })
        }
      }

      if (node.type === 'mesh' && node.materialId != null) {
        if (!(node.materialId in scene.materials)) {
          ctx.addIssue({
            code: 'custom',
            message: '材质引用不存在',
            path: ['nodes', index, 'materialId'],
          })
        }
      }

      const visited = new Set<string>([node.id])
      let cursor = node.parentId
      while (cursor) {
        if (visited.has(cursor)) {
          ctx.addIssue({
            code: 'custom',
            message: '父子关系不能形成环',
            path: ['nodes', index, 'parentId'],
          })
          break
        }
        visited.add(cursor)
        cursor = nodeIds.get(cursor)?.parentId ?? null
      }

      if (node.type === 'camera' && node.camera) {
        if (node.camera.far <= node.camera.near) {
          ctx.addIssue({
            code: 'custom',
            message: '相机远裁剪面必须大于近裁剪面',
            path: ['nodes', index, 'camera', 'far'],
          })
        }
      }
    })

    if (
      scene.editor.activeCameraId !== null &&
      !scene.nodes.some((node) => node.type === 'camera' && node.id === scene.editor.activeCameraId)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: '活动相机不存在',
        path: ['editor', 'activeCameraId'],
      })
    }

    const shadowLights = scene.nodes.filter(
      (node) => node.type === 'light' && node.light?.castShadow,
    )
    if (shadowLights.length > limits.maxShadowLights) {
      ctx.addIssue({
        code: 'custom',
        message: `阴影灯不能超过 ${limits.maxShadowLights} 盏`,
        path: ['nodes'],
      })
    }

    refineCollections(scene, ctx)
    refineLinkedInstances(scene, nodeIds, ctx)
  }
}

/**
 * 链接实例结构校验（支持链式与嵌套链接）：
 * - 直接源必须存在、是 group、不是自身；实例没有规范子节点；
 * - 源不能是实例的后代（防止组树与引用形成父级环）；
 * - 链接指针链（实例 -> 源实例 -> ...）不能成环；
 * - 嵌套展开图（实例 -> 其源子树内的内层实例 -> ...）不能成环；
 * - 源子树内修改器操作数必须留在直接源子树内（否则各实例世界矩阵不一致）；
 * - 递归展开后的有效节点总数不超过 MAX_LINKED_EXPANSION_NODES。
 */
function refineLinkedInstances(
  scene: SceneRefinementInput,
  nodeIds: Map<string, SceneRefinementNode>,
  ctx: z.RefinementCtx,
): void {
  const childrenByParent = new Map<string | null, string[]>()
  const indexById = new Map<string, number>()
  scene.nodes.forEach((node, index) => {
    indexById.set(node.id, index)
    const list = childrenByParent.get(node.parentId) ?? []
    list.push(node.id)
    childrenByParent.set(node.parentId, list)
  })

  const collectSubtree = (rootId: string): string[] => {
    const result: string[] = []
    const stack = [rootId]
    const seen = new Set<string>()
    while (stack.length > 0) {
      const current = stack.pop()!
      if (seen.has(current)) continue
      seen.add(current)
      result.push(current)
      const children = childrenByParent.get(current)
      if (children) for (const child of children) stack.push(child)
    }
    return result
  }

  /** 沿 linkedSourceId 穿透链式引用到最终普通 group；缺失/非组/成环返回 null。 */
  const terminalOf = (startId: string): string | null => {
    let current = startId
    const seen = new Set<string>()
    while (true) {
      if (seen.has(current)) return null
      seen.add(current)
      const node = nodeIds.get(current)
      if (!node || node.type !== 'group') return null
      const next = node.linkedSourceId
      if (!next) return current
      current = next
    }
  }

  scene.nodes.forEach((node, index) => {
    if (node.type !== 'group' || !node.linkedSourceId) return
    const sourceId = node.linkedSourceId
    const source = nodeIds.get(sourceId)
    const path = ['nodes', index, 'linkedSourceId'] as const

    if (!source) {
      ctx.addIssue({ code: 'custom', message: '链接源组件不存在', path: [...path] })
      return
    }
    if (source.type !== 'group') {
      ctx.addIssue({ code: 'custom', message: '链接源必须是 group', path: [...path] })
      return
    }
    if (source.id === node.id) {
      ctx.addIssue({ code: 'custom', message: '链接实例不能引用自身', path: [...path] })
      return
    }
    if ((childrenByParent.get(node.id) ?? []).length > 0) {
      ctx.addIssue({
        code: 'custom',
        message: '链接实例不能有子节点；请编辑源组件',
        path: ['nodes', index],
      })
    }

    // 源不能是实例的后代（防止组树与引用形成父级环）。
    const sourceAncestors = new Set<string>()
    let cursor: string | null = sourceId
    while (cursor && !sourceAncestors.has(cursor)) {
      sourceAncestors.add(cursor)
      cursor = nodeIds.get(cursor)?.parentId ?? null
    }
    if (sourceAncestors.has(node.id)) {
      ctx.addIssue({
        code: 'custom',
        message: '链接源不能是链接实例的后代',
        path: [...path],
      })
      return
    }

    // 修改器操作数闭合校验仍按「直接源子树」：链式引用时由被引用的实例节点各自校验。
    const subtree = collectSubtree(sourceId)
    const subtreeSet = new Set(subtree)
    for (const sourceNodeId of subtree) {
      const sourceNode = nodeIds.get(sourceNodeId)
      if (!sourceNode || sourceNode.type !== 'mesh' || !sourceNode.modifiers) continue
      const modifiers = sourceNode.modifiers as readonly { operandNodeId?: string }[]
      const external = modifiers.find(
        (modifier) => modifier.operandNodeId && !subtreeSet.has(modifier.operandNodeId),
      )
      if (external) {
        ctx.addIssue({
          code: 'custom',
          message: '链接源组件内的修改器操作数必须位于同一组件内',
          path: ['nodes', indexById.get(sourceNodeId) ?? index, 'modifiers'],
        })
      }
    }
  })

  // 环检测通用 DFS：对有向图中仍在当前递归栈上的回边各报告一次（按环签名去重）。
  const detectCycles = (edges: ReadonlyMap<string, readonly string[]>, message: string): void => {
    const state = new Map<string, 0 | 1 | 2>()
    const stack: string[] = []
    const reported = new Set<string>()
    const visit = (id: string): void => {
      state.set(id, 1)
      stack.push(id)
      for (const target of edges.get(id) ?? []) {
        const targetState = state.get(target) ?? 0
        if (targetState === 0) {
          visit(target)
        } else if (targetState === 1) {
          const start = stack.indexOf(target)
          const cycle = stack.slice(start)
          const signature = [...cycle].sort().join('>')
          if (reported.has(signature)) continue
          reported.add(signature)
          ctx.addIssue({
            code: 'custom',
            message,
            path: ['nodes', indexById.get(cycle[0] ?? id) ?? 0, 'linkedSourceId'],
          })
        }
      }
      stack.pop()
      state.set(id, 2)
    }
    for (const id of edges.keys()) {
      if ((state.get(id) ?? 0) === 0) visit(id)
    }
  }

  // 1) 链接指针环：只在目标本身也是链接节点时有边（普通 group 是链终点）。
  const pointerEdges = new Map<string, string[]>()
  for (const node of scene.nodes) {
    if (node.type !== 'group' || !node.linkedSourceId) continue
    if (nodeIds.get(node.linkedSourceId)?.linkedSourceId) {
      pointerEdges.set(node.id, [node.linkedSourceId])
    }
  }
  detectCycles(pointerEdges, '链接实例的引用链不能形成循环')

  // 2) 嵌套展开环：实例 -> 其最终源规范子树内包含的内层链接实例。
  const containmentEdges = new Map<string, string[]>()
  for (const node of scene.nodes) {
    if (node.type !== 'group' || !node.linkedSourceId) continue
    const terminal = terminalOf(node.linkedSourceId)
    if (!terminal) continue
    const nested = collectSubtree(terminal).filter(
      (id) => id !== terminal && Boolean(nodeIds.get(id)?.linkedSourceId),
    )
    if (nested.length > 0) containmentEdges.set(node.id, nested)
  }
  detectCycles(containmentEdges, '嵌套链接展开不能形成循环（链接实例不能位于自己引用的源组件内部）')

  // 3) 递归展开预算：口径与 expandLinkedInstances 一致（含嵌套层复制的后代节点）。
  const contentMemo = new Map<string, number>()
  const countContent = (groupId: string, stack: Set<string>): number => {
    const cached = contentMemo.get(groupId)
    if (cached !== undefined) return cached
    if (stack.has(groupId)) return 0
    stack.add(groupId)
    let total = 0
    for (const childId of childrenByParent.get(groupId) ?? []) {
      total += 1
      const child = nodeIds.get(childId)
      if (child?.type === 'group' && child.linkedSourceId) {
        const terminal = terminalOf(child.linkedSourceId)
        if (terminal) total += countContent(terminal, stack)
      } else if (child?.type === 'group') {
        total += countContent(childId, stack)
      }
    }
    stack.delete(groupId)
    contentMemo.set(groupId, total)
    return total
  }

  let expandedCount = scene.nodes.length
  for (const node of scene.nodes) {
    if (node.type !== 'group' || !node.linkedSourceId) continue
    const terminal = terminalOf(node.linkedSourceId)
    if (terminal) expandedCount += countContent(terminal, new Set())
  }
  if (expandedCount > MAX_LINKED_EXPANSION_NODES) {
    ctx.addIssue({
      code: 'custom',
      message: `链接实例展开后的节点数量不能超过 ${MAX_LINKED_EXPANSION_NODES}`,
      path: ['nodes'],
    })
  }
}

/** M4：集合 ID、父子关系与节点归属校验。 */
function refineCollections(scene: SceneRefinementInput, ctx: z.RefinementCtx): void {
  const collections = scene.collections
  if (!collections || collections.length === 0) {
    // 没有集合时不允许节点带归属（避免悬空引用）。
    scene.nodes.forEach((node, index) => {
      if (node.collectionId) {
        ctx.addIssue({
          code: 'custom',
          message: '节点引用了不存在的集合',
          path: ['nodes', index, 'collectionId'],
        })
      }
    })
    return
  }

  const byId = new Map<string, SceneRefinementCollection>()
  collections.forEach((collection, index) => {
    if (byId.has(collection.id)) {
      ctx.addIssue({
        code: 'custom',
        message: '集合 ID 重复',
        path: ['collections', index, 'id'],
      })
    }
    byId.set(collection.id, collection)
  })

  collections.forEach((collection, index) => {
    if (collection.parentId === null) return
    if (!byId.has(collection.parentId)) {
      ctx.addIssue({
        code: 'custom',
        message: '父集合不存在',
        path: ['collections', index, 'parentId'],
      })
      return
    }
    const visited = new Set<string>([collection.id])
    let cursor: string | null = collection.parentId
    while (cursor) {
      if (visited.has(cursor)) {
        ctx.addIssue({
          code: 'custom',
          message: '集合父子关系不能形成环',
          path: ['collections', index, 'parentId'],
        })
        break
      }
      visited.add(cursor)
      cursor = byId.get(cursor)?.parentId ?? null
    }
  })

  scene.nodes.forEach((node, index) => {
    if (node.collectionId && !byId.has(node.collectionId)) {
      ctx.addIssue({
        code: 'custom',
        message: '节点引用了不存在的集合',
        path: ['nodes', index, 'collectionId'],
      })
    }
  })
}

/** 当前版本（v2）校验器；按项目类型替换节点与阴影灯上限。 */
export function createSceneSchema(limits: SceneValidationLimits = {}) {
  const resolved = resolveSceneLimits(limits)
  return z
    .strictObject({
      ...sceneTopShape(resolved),
      schemaVersion: z.literal(SCENE_SCHEMA_VERSION),
      rendering: sceneRenderingSchema.default(() => createDefaultSceneRendering()),
    })
    .superRefine(refineSceneStructure(resolved))
}

/** 冻结的 v1 校验器：仅用于降级输出与历史数据对照测试，不参与运行时写入。 */
export function createLegacySceneSchema(limits: SceneValidationLimits = {}) {
  const resolved = resolveSceneLimits(limits)
  return z
    .strictObject({
      ...sceneTopShape(resolved),
      schemaVersion: z.literal(SCENE_LEGACY_SCHEMA_VERSION),
    })
    .superRefine(refineSceneStructure(resolved))
}

export const sceneSchema = createSceneSchema()
export const sceneLegacySchema = createLegacySceneSchema()

type ParsedScene = z.infer<typeof sceneSchema>
type ParsedLegacyScene = z.infer<typeof sceneLegacySchema>

/**
 * 编辑器底稿仍是 v2 形状，但 M5 的动画是场景级可选字段：
 * 它不参与 v2 Zod 校验，只在保存/发布时由 `parseSceneV3` 校验。
 */
export type Scene = Omit<ParsedScene, 'nodes'> & {
  nodes: SceneNode[]
  animation?: SceneAnimation
}
export type LegacyScene = Omit<ParsedLegacyScene, 'nodes'> & { nodes: SceneNode[] }

const utf8Encoder = new TextEncoder()

/**
 * 场景字节数按 UTF-8 实际字节计算（与 HTTP / 存储口径一致）。
 * 旧实现用 `JSON.stringify(...).length`（UTF-16 code unit），中文名等
 * 非 ASCII 字符会被低估约 1/3；A5 起统一改用本函数。
 */
export function sceneByteLength(value: unknown): number {
  try {
    return utf8Encoder.encode(JSON.stringify(value)).byteLength
  } catch {
    return Number.POSITIVE_INFINITY
  }
}
