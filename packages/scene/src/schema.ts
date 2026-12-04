import {
  TONE_MAPPINGS,
  hexColorSchema,
  materialParamsSchema,
  primitiveGeometrySchema,
  quaternionSchema,
  vec3Schema,
} from '@snap3d/shared'
import { z } from 'zod'

/** Scene Schema v1：M6 冻结，编辑、保存、导出与后续展示共用。 */
export const SCENE_SCHEMA_VERSION = 1 as const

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

const nodeBaseShape = {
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

export type SceneNode = z.infer<typeof sceneNodeSchema>
export type GroupSceneNode = z.infer<typeof groupNodeSchema>
export type MeshSceneNode = z.infer<typeof meshNodeSchema>
export type LightSceneNode = z.infer<typeof lightNodeSchema>
export type CameraSceneNode = z.infer<typeof cameraNodeSchema>

export interface SceneValidationLimits {
  maxNodes?: number
  maxShadowLights?: number
  maxBytes?: number
}

/** 按项目类型限制创建校验器；默认上限来自 Scene Schema v1。 */
export function createSceneSchema(limits: SceneValidationLimits = {}) {
  const maxNodes = limits.maxNodes ?? DEFAULT_SCENE_LIMITS.maxNodes
  const maxShadowLights = limits.maxShadowLights ?? DEFAULT_SCENE_LIMITS.maxShadowLights
  const maxBytes = limits.maxBytes ?? DEFAULT_SCENE_LIMITS.maxBytes

  return z
    .strictObject({
      schemaVersion: z.literal(SCENE_SCHEMA_VERSION),
      meta: sceneMetaSchema,
      projectType: z.string().trim().min(1).max(40),
      units: z.literal('m'),
      environment: sceneEnvironmentSchema,
      materials: z.record(materialIdSchema, sceneMaterialSchema),
      nodes: z.array(sceneNodeSchema).max(maxNodes, `节点数量不能超过 ${maxNodes}`),
      editor: sceneEditorSchema,
    })
    .superRefine((scene, ctx) => {
      if (JSON.stringify(scene).length > maxBytes) {
        ctx.addIssue({ code: 'custom', message: '场景体积超过 2 MB', path: [] })
        return
      }

      const nodeIds = new Map<string, SceneNode>()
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

        if (node.type === 'mesh' && node.materialId !== null) {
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

        if (node.type === 'camera') {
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
        !scene.nodes.some(
          (node) => node.type === 'camera' && node.id === scene.editor.activeCameraId,
        )
      ) {
        ctx.addIssue({
          code: 'custom',
          message: '活动相机不存在',
          path: ['editor', 'activeCameraId'],
        })
      }

      const shadowLights = scene.nodes.filter(
        (node) => node.type === 'light' && node.light.castShadow,
      )
      if (shadowLights.length > maxShadowLights) {
        ctx.addIssue({
          code: 'custom',
          message: `阴影灯不能超过 ${maxShadowLights} 盏`,
          path: ['nodes'],
        })
      }
    })
}

export const sceneSchema = createSceneSchema()

export type Scene = z.infer<typeof sceneSchema>

/** 统一解析入口：失败时返回 issues，方便 API 映射字段级错误。 */
export function parseScene(
  value: unknown,
  limits: SceneValidationLimits = {},
): { success: true; data: Scene } | { success: false; issues: z.ZodIssue[] } {
  const result = createSceneSchema(limits).safeParse(value)
  return result.success
    ? { success: true, data: result.data }
    : { success: false, issues: result.error.issues }
}

export function sceneByteLength(value: unknown): number {
  try {
    return JSON.stringify(value).length
  } catch {
    return Number.POSITIVE_INFINITY
  }
}
