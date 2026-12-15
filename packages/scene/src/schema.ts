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

import type { ModelGeometry } from './schema-v3'

/**
 * Scene Schema v2：A1 起为当前版本。v2 相对 v1 只做加法——
 * 新增 `rendering` 渲染配置扩展位（A2 才实现解析），其余结构与语义保持不变。
 * v1 数据读取时由 `migrateScene` 透明升级。
 */
export const SCENE_SCHEMA_VERSION = 2 as const

/** 冻结的 v1 版本号：仅用于降级输出与历史数据兼容校验。 */
export const SCENE_LEGACY_SCHEMA_VERSION = 1 as const

export const DEFAULT_SCENE_LIMITS = {
  maxNodes: 500,
  maxTriangles: 300_000,
  maxShadowLights: 8,
  maxBytes: 2_000_000,
} as const

export interface SceneLimits {
  maxNodes: number
  maxTriangles: number
  maxShadowLights: number
  maxBytes: number
}

const ID_BODY = '[A-Za-z0-9_-]{8,24}'

export const NODE_ID_PATTERN = new RegExp(`^n_${ID_BODY}$`)
export const CAMERA_ID_PATTERN = new RegExp(`^cam_${ID_BODY}$`)
export const MATERIAL_ID_PATTERN = new RegExp(`^mat_${ID_BODY}$`)

export const nodeIdSchema = z.string().regex(NODE_ID_PATTERN, '节点 ID 必须以 n_ 开头')
export const cameraIdSchema = z.string().regex(CAMERA_ID_PATTERN, '相机 ID 必须以 cam_ 开头')
export const materialIdSchema = z.string().regex(MATERIAL_ID_PATTERN, '材质 ID 必须以 mat_ 开头')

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

export const lightNodeConfigSchema = z.strictObject({
  kind: z.enum(['ambient', 'hemisphere', 'directional', 'point', 'spot']),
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

export const nodeBaseShape = {
  name: z.string().trim().min(1, '节点名称不能为空').max(120),
  parentId: nodeIdSchema.nullable(),
  transform: transformSchema,
  visible: z.boolean(),
  locked: z.boolean(),
}

export const groupNodeSchema = z.strictObject({
  id: nodeIdSchema,
  type: z.literal('group'),
  ...nodeBaseShape,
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
}

export interface SceneRefinementInput {
  nodes: SceneRefinementNode[]
  materials: Record<string, unknown>
  editor: { activeCameraId: string | null }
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
  }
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

export type Scene = Omit<ParsedScene, 'nodes'> & { nodes: SceneNode[] }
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
