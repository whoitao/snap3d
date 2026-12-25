import {
  customGeometrySchema,
  hexColorSchema,
  modelGeometrySchema,
  primitiveGeometrySchema,
  proceduralGeometrySchema,
  sweepGeometrySchema,
  vec3Schema,
} from '@snap3d/shared'
import { z } from 'zod'

import {
  cameraIdSchema,
  cameraNodeConfigSchema,
  DEFAULT_SCENE_RENDERING,
  DEFAULT_SCENE_LIMITS,
  lightNodeConfigSchema,
  materialIdSchema,
  nodeBaseShape,
  nodeIdSchema,
  refineSceneStructure,
  resolveSceneLimits,
  SCENE_RENDERING_VERSION,
  sceneCollectionSchema,
  sceneEditorSchema,
  sceneEnvironmentSchema,
  sceneMaterialSchema,
  sceneMetaSchema,
  sceneRenderingSchema,
  sceneWalkSchema,
  type SceneValidationLimits,
} from './schema'

/**
 * Scene v3 契约（V2.1.0 · T0.1）
 * ============================
 *
 * 本文件定义当前写入版本（v3）的场景结构：
 * - `SCENE_SCHEMA_VERSION` 仍为 2（编辑器内部底稿/旧客户端支持上限）；
 * - 新保存/创建/恢复/发布统一走 `parseSceneV3` 并写 `schemaVersion: 3`；
 * - v1/v2 数据读取时经迁移升级到 v3；v3 → v2 只保留兼容导出；
 * - `SNAP3D_FEATURE_SCENE_V3=false` 可把写入口径回退到 v2，已存在的 v3
 *   数据仍按 v3 读取，不会被破坏。
 *
 * 字段来源：docs/snap3d-V2.1.html §7.1。几何的 procedural 分支在此只固定
 * 判别字段与包围参数；D8.1 会在同一 v3 版本内把 `params` 收紧为按 shape 的
 * strictObject，D12.5 再接入 model 分支的预算与 Inspector。
 */

export const SCENE_V3_SCHEMA_VERSION = 3 as const

export const SCENE_SHADOW_TYPES = ['pcfsoft', 'vsm'] as const
export type SceneShadowType = (typeof SCENE_SHADOW_TYPES)[number]

export const POST_PROCESSING_QUALITIES = ['low', 'medium', 'high'] as const
export type PostProcessingQuality = (typeof POST_PROCESSING_QUALITIES)[number]

const postBase = { enabled: z.boolean().default(false) }

export const bloomEffectSchema = z.strictObject({
  type: z.literal('bloom'),
  ...postBase,
  intensity: z.number().min(0).max(10).default(1),
  luminanceThreshold: z.number().min(0).max(1).default(0.9),
  luminanceSmoothing: z.number().min(0).max(1).default(0.1),
})

export const ssaoEffectSchema = z.strictObject({
  type: z.literal('ssao'),
  ...postBase,
  radius: z.number().min(0).max(10).default(0.5),
  intensity: z.number().min(0).max(10).default(1),
})

export const dofEffectSchema = z.strictObject({
  type: z.literal('dof'),
  ...postBase,
  focusDistance: z.number().min(0).max(1).default(0.1),
  focalLength: z.number().min(0).max(1).default(0.5),
  bokehScale: z.number().min(0).max(10).default(1),
})

export const vignetteEffectSchema = z.strictObject({
  type: z.literal('vignette'),
  ...postBase,
  offset: z.number().min(0).max(1).default(0.3),
  darkness: z.number().min(0).max(1).default(0.5),
})

export const smaaEffectSchema = z.strictObject({
  type: z.literal('smaa'),
  ...postBase,
})

export const postProcessingEffectSchema = z.discriminatedUnion('type', [
  bloomEffectSchema,
  ssaoEffectSchema,
  dofEffectSchema,
  vignetteEffectSchema,
  smaaEffectSchema,
])

export type PostProcessingEffect = z.infer<typeof postProcessingEffectSchema>

/**
 * 后处理总配置。效果顺序由消费端固定（Bloom → SSAO → DOF → Vignette → SMAA），
 * 这里只拒绝重复类型，防止同一效果被应用两次。
 */
export const scenePostProcessingSchema = z
  .strictObject({
    version: z.literal(1),
    enabled: z.boolean().default(false),
    quality: z.enum(POST_PROCESSING_QUALITIES).default('medium'),
    effects: z.array(postProcessingEffectSchema).max(5).default([]),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>()
    value.effects.forEach((effect, index) => {
      if (seen.has(effect.type)) {
        ctx.addIssue({
          code: 'custom',
          message: `后处理效果 ${effect.type} 不能重复`,
          path: ['effects', index, 'type'],
        })
      }
      seen.add(effect.type)
    })
  })

export type ScenePostProcessing = z.infer<typeof scenePostProcessingSchema>

export const sceneRenderingV3Schema = z.strictObject({
  version: z.literal(SCENE_RENDERING_VERSION),
  shadows: z.strictObject({
    enabled: z.boolean(),
    mapSize: z.union([z.literal(512), z.literal(1024), z.literal(2048), z.literal(4096)]),
    type: z.enum(SCENE_SHADOW_TYPES).default('pcfsoft'),
    radius: z.number().min(0).max(50).default(1),
  }),
  ground: sceneRenderingSchema.shape.ground,
  walk: sceneWalkSchema.default({ mode: 'auto', start: null }),
  postProcessing: scenePostProcessingSchema.default(() => createDefaultPostProcessing()),
})

export type SceneRenderingV3 = z.infer<typeof sceneRenderingV3Schema>

export function createDefaultPostProcessing(): ScenePostProcessing {
  return { version: 1, enabled: false, quality: 'medium', effects: [] }
}

export const DEFAULT_SCENE_RENDERING_V3: SceneRenderingV3 = {
  version: SCENE_RENDERING_VERSION,
  shadows: { enabled: true, mapSize: 1024, type: 'pcfsoft', radius: 1 },
  ground: { ...DEFAULT_SCENE_RENDERING.ground },
  walk: { mode: 'auto', start: null },
  postProcessing: createDefaultPostProcessing(),
}

/** 返回独立副本，避免默认值对象被调用方原地修改。 */
export function createDefaultSceneRenderingV3(): SceneRenderingV3 {
  return {
    version: DEFAULT_SCENE_RENDERING_V3.version,
    shadows: { ...DEFAULT_SCENE_RENDERING_V3.shadows },
    ground: { ...DEFAULT_SCENE_RENDERING_V3.ground },
    walk: { mode: 'auto', start: null },
    postProcessing: createDefaultPostProcessing(),
  }
}

export const sceneEnvironmentV3Schema = sceneEnvironmentSchema.extend({
  /** IBL 强度；1 表示不额外放大环境贴图贡献。 */
  environmentIntensity: z.number().min(0).max(4).default(1),
})

export type SceneEnvironmentV3 = z.infer<typeof sceneEnvironmentV3Schema>

export const sceneMaterialV3Schema = sceneMaterialSchema.extend({
  /** 逐材质环境反射强度；D10 接入 PMREM 后生效。 */
  envMapIntensity: z.number().min(0).max(4).default(1),
})

export type SceneMaterialV3 = z.infer<typeof sceneMaterialV3Schema>

export const lightNodeConfigV3Schema = lightNodeConfigSchema.extend({
  /** 仅 hemisphere 使用；其它类型保留字段也不会生效。 */
  groundColor: hexColorSchema.optional(),
})

export type LightNodeConfigV3 = z.infer<typeof lightNodeConfigV3Schema>

export const cameraBookmarkSchema = z.strictObject({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  position: vec3Schema,
  target: vec3Schema,
  kind: z.enum(['perspective', 'orthographic']),
  fov: z.number().min(10).max(120).optional(),
  zoom: z.number().positive().max(100).optional(),
})

export type CameraBookmark = z.infer<typeof cameraBookmarkSchema>

export const sceneEditorV3Schema = sceneEditorSchema.extend({
  bookmarks: z.array(cameraBookmarkSchema).max(20, '视角书签不能超过 20 条').default([]),
})

export type SceneEditorV3 = z.infer<typeof sceneEditorV3Schema>

// —— 几何分支：primitive 原样保留；procedural / model 为 v3 新增 ——

/**
 * D8.1：曲面契约已按 shape 收紧到 shared 的 strictObject；这里只做转出，
 * 避免 scene 与 shared 出现两套参数定义。
 */
export {
  PROCEDURAL_SHAPES,
  REVOLUTION_PROFILES,
  proceduralGeometrySchema,
  type ProceduralGeometry,
  type ProceduralShape,
  type RevolutionProfile,
} from '@snap3d/shared'

/** C1.2：model geometry 已下沉到 shared；这里保留同名导出作为兼容别名。 */
export { isModelGeometry, modelGeometrySchema, type ModelGeometry } from '@snap3d/shared'

/** M3：编辑后的自定义几何；与 shared 共用同一份校验与上限。 */
export {
  CUSTOM_GEOMETRY_MAX_TRIANGLES,
  customGeometrySchema,
  isCustomGeometry,
  type CustomGeometry,
} from '@snap3d/shared'

export {
  isSweepGeometry,
  sweepGeometrySchema,
  type SweepCurveMode,
  type SweepGeometry,
} from '@snap3d/shared'

export const geometryV3Schema = z.union([
  primitiveGeometrySchema,
  proceduralGeometrySchema,
  sweepGeometrySchema,
  modelGeometrySchema,
  customGeometrySchema,
])

export type GeometryV3 = z.infer<typeof geometryV3Schema>

/**
 * 自动门组件（V2.1.5）
 * =====================
 *
 * 挂在 group / mesh 节点上的可选行为：漫游模式靠近自动打开、离开自动关闭。
 * 组件只描述交互参数，门板几何仍由节点子树提供；铰链按门板水平较宽方向
 * 的 min/max 端确定，运行时不再依赖节点名称。
 */
export const AUTO_DOOR_HINGE_SIDES = ['min', 'max'] as const
export type AutoDoorHingeSide = (typeof AUTO_DOOR_HINGE_SIDES)[number]

export const autoDoorSchema = z.strictObject({
  hinge: z.enum(AUTO_DOOR_HINGE_SIDES).default('min'),
  /** 开启角度（度）。 */
  openAngleDeg: z.number().min(30).max(150).default(90),
  /** 玩家进入该距离内开始开门（米）。 */
  openDistance: z.number().min(0.5).max(10).default(2.2),
  /** 玩家离开该距离后关门（米）。 */
  closeDistance: z.number().min(0.8).max(20).default(3.2),
  autoClose: z.boolean().default(true),
})

export type AutoDoorConfig = z.infer<typeof autoDoorSchema>

/** 读取节点上的自动门配置；未启用或数据非法时返回 null。 */
export function readAutoDoorConfig(node: unknown): AutoDoorConfig | null {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return null
  const parsed = autoDoorSchema.safeParse((node as { autoDoor?: unknown }).autoDoor)
  return parsed.success ? parsed.data : null
}

/**
 * 节点程序化动效（V2.2 · 动效 MVP）
 * ==============================
 *
 * 挂在 group / mesh 上的可选循环动效。只描述“相对基础 transform 的每帧增量”，
 * 不承载时间轴、关键帧或资源引用；运行时由编辑器和分享页用同一套纯函数求值。
 * 动效仅视觉，不参与漫游碰撞，也不进入静态合批。
 */
export const MOTION_TYPES = ['spin', 'oscillate', 'float', 'pulse', 'path'] as const
export type MotionType = (typeof MOTION_TYPES)[number]

export const MOTION_AXES = ['x', 'y', 'z'] as const
export type MotionAxis = (typeof MOTION_AXES)[number]

const motionPhaseSchema = z.number().finite().min(-360).max(360).default(0)

export const spinMotionSchema = z.strictObject({
  type: z.literal('spin'),
  axis: z.enum(MOTION_AXES).default('y'),
  /** 转速（RPM）；负值反向。 */
  rpm: z.number().finite().min(-600).max(600).default(30),
  phaseDeg: motionPhaseSchema,
  /** origin 绕节点原点；center 绕子树局部包围盒中心。 */
  pivot: z.enum(['origin', 'center']).default('origin'),
})

export const oscillateMotionSchema = z.strictObject({
  type: z.literal('oscillate'),
  axis: z.enum(MOTION_AXES).default('x'),
  /** 单侧振幅（米）。 */
  amplitude: z.number().finite().min(0).max(10).default(0.1),
  /** 频率（Hz）。 */
  frequency: z.number().finite().min(0.01).max(20).default(0.5),
  phaseDeg: motionPhaseSchema,
})

export const floatMotionSchema = z.strictObject({
  type: z.literal('float'),
  /** 单侧振幅（米），沿局部 Y 轴。 */
  amplitude: z.number().finite().min(0).max(10).default(0.05),
  frequency: z.number().finite().min(0.01).max(20).default(0.5),
  phaseDeg: motionPhaseSchema,
})

export const pulseMotionSchema = z.strictObject({
  type: z.literal('pulse'),
  /** 缩放增量；最终缩放 = 1 + amplitude × sin(...)。 */
  amplitude: z.number().finite().min(0).max(1).default(0.05),
  frequency: z.number().finite().min(0.01).max(20).default(0.8),
  phaseDeg: motionPhaseSchema,
})

/**
 * 沿路径动效（V2.2 · path）
 * ========================
 *
 * 组级动效：动效节点下的每个直接子节点作为一个“行进单元”，沿平面路径按弧长
 * 前进。链条、同步带、传送带共用这一个类型，编辑器预设只负责生成点集。
 * 路径点是动效节点内的局部二维坐标；第三轴保留子节点自身数值。
 */
export const pathPointSchema = z.tuple([z.number().finite(), z.number().finite()])

export const pathMotionSchema = z.strictObject({
  type: z.literal('path'),
  /** xy：竖直面（链条）；xz：地面（传送带、轨道）。 */
  plane: z.enum(['xy', 'xz']).default('xy'),
  mode: z.enum(['closed', 'open']).default('closed'),
  /** 路径控制点（节点局部坐标）。 */
  points: z.array(pathPointSchema).min(2).max(256),
  /** spline：centripetal Catmull-Rom；polyline：折线。 */
  curve: z.enum(['spline', 'polyline']).default('spline'),
  /** 行进速度（米/秒）；负值反向。 */
  speed: z.number().finite().min(-5).max(5).default(0.3),
  /** 开放路径两端的处理方式。 */
  loop: z.enum(['pingpong', 'clamp']).default('pingpong'),
  /** tangent：贴切线（保留子节点相对切线的初始偏转）；fixed：保持烘焙朝向。 */
  orientation: z.enum(['tangent', 'fixed']).default('tangent'),
  /** 子节点初始相位来源。 */
  offsetMode: z.enum(['fromPosition', 'even']).default('fromPosition'),
  phaseDeg: motionPhaseSchema,
})

export const motionSchema = z.discriminatedUnion('type', [
  spinMotionSchema,
  oscillateMotionSchema,
  floatMotionSchema,
  pulseMotionSchema,
  pathMotionSchema,
])

export type MotionConfig = z.infer<typeof motionSchema>
export type PathMotionConfig = z.infer<typeof pathMotionSchema>

/** 读取节点上的动效配置；未启用或数据非法时返回 null。 */
export function readMotionConfig(node: unknown): MotionConfig | null {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return null
  const parsed = motionSchema.safeParse((node as { motion?: unknown }).motion)
  return parsed.success ? parsed.data : null
}

/**
 * 爆炸 / 拆解（V2.3 · explode）
 * =============================
 *
 * 挂在容器节点（group / mesh）上的可选展示行为：按进度把直接子对象
 * 沿径向或某一轴移开。只描述配置，不保存展示进度；运行时由编辑器和
 * 分享页共用 `evaluateExplodeOffsets` 求值。
 */
export const EXPLODE_MODES = ['radial', 'axis'] as const
export type ExplodeMode = (typeof EXPLODE_MODES)[number]

export const EXPLODE_PLAYBACKS = ['once', 'loop', 'pingpong'] as const
export type ExplodePlayback = (typeof EXPLODE_PLAYBACKS)[number]

export const explodeSchema = z.strictObject({
  mode: z.enum(EXPLODE_MODES).default('radial'),
  /** 仅 mode === 'axis' 时使用。 */
  axis: z.enum(MOTION_AXES).default('y'),
  /** 相对装配最大包围盒边长 1/6 的比例（0.5 = 基准的 50%，约 8.3% 边长）。 */
  spread: z.number().finite().min(0).max(2).default(0.5),
  /** 子件依次启动的重叠比例；0 为同时启动，1 为完全错开。 */
  stagger: z.number().finite().min(0).max(1).default(0),
  /** 分享页进入后自动播放一次（循环/往复模式继续循环直到暂停）。 */
  autoPlay: z.boolean().default(false),
  /** 播放一次拆解动画的时长（秒）。 */
  duration: z.number().finite().min(0.2).max(10).default(1.2),
  /** 分享页自动播放的循环方式。 */
  playback: z.enum(EXPLODE_PLAYBACKS).default('once'),
})

export type ExplodeConfig = z.infer<typeof explodeSchema>

/** 读取节点上的拆解配置；未启用或数据非法时返回 null。 */
export function readExplodeConfig(node: unknown): ExplodeConfig | null {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return null
  const parsed = explodeSchema.safeParse((node as { explode?: unknown }).explode)
  return parsed.success ? parsed.data : null
}

/**
 * M5-1：场景级关键帧动画
 * =====================
 *
 * 只描述“节点属性随时间变化”，不承载骨骼、NLA 或曲线手柄：
 * - tracks 按 nodeId + property 唯一；关键帧时间必须严格递增；
 * - rotation 的 value 是四元数 [x,y,z,w]，其它通道为 3 分量（opacity 1 分量）；
 * - cameraCuts 只负责切换活动相机，导出时尽量烘焙为相机轨迹；
 * - 字段整体可选：旧场景不写，保持逐字节稳定。
 */
export const ANIMATION_PROPERTIES = [
  'position',
  'rotation',
  'scale',
  'material.color',
  'material.opacity',
] as const
export type AnimationProperty = (typeof ANIMATION_PROPERTIES)[number]

export const KEYFRAME_EASINGS = ['linear', 'easeIn', 'easeOut', 'easeInOut'] as const
export type KeyframeEasing = (typeof KEYFRAME_EASINGS)[number]

export const ANIMATION_LIMITS = Object.freeze({
  maxTracks: 200,
  maxKeyframesPerTrack: 500,
  maxKeyframesTotal: 20_000,
  maxCameraCuts: 100,
  minDuration: 0.1,
  maxDuration: 600,
})

/** 每个通道的 value 长度；材质颜色为 sRGB 0–1 三通道。 */
export const ANIMATION_PROPERTY_COMPONENTS: Record<AnimationProperty, number> = {
  position: 3,
  rotation: 4,
  scale: 3,
  'material.color': 3,
  'material.opacity': 1,
}

export const keyframeSchema = z.strictObject({
  time: z.number().finite().min(0).max(ANIMATION_LIMITS.maxDuration),
  value: z.array(z.number().finite()).min(1).max(4),
  easing: z.enum(KEYFRAME_EASINGS).optional(),
})

export type SceneKeyframe = z.infer<typeof keyframeSchema>

export const animationTrackSchema = z
  .strictObject({
    nodeId: nodeIdSchema,
    property: z.enum(ANIMATION_PROPERTIES),
    keyframes: z
      .array(keyframeSchema)
      .min(1, '动画轨道至少需要 1 个关键帧')
      .max(ANIMATION_LIMITS.maxKeyframesPerTrack),
  })
  .superRefine((track, ctx) => {
    const expected = ANIMATION_PROPERTY_COMPONENTS[track.property]
    track.keyframes.forEach((keyframe, index) => {
      if (keyframe.value.length !== expected) {
        ctx.addIssue({
          code: 'custom',
          path: ['keyframes', index, 'value'],
          message: `${track.property} 需要 ${expected} 个分量`,
        })
      }
      const previous = track.keyframes[index - 1]
      if (previous && keyframe.time <= previous.time) {
        ctx.addIssue({
          code: 'custom',
          path: ['keyframes', index, 'time'],
          message: '关键帧时间必须严格递增',
        })
      }
    })
  })

export type SceneAnimationTrack = z.infer<typeof animationTrackSchema>

export const cameraCutSchema = z.strictObject({
  time: z.number().finite().min(0).max(ANIMATION_LIMITS.maxDuration),
  cameraId: cameraIdSchema,
})

export type SceneCameraCut = z.infer<typeof cameraCutSchema>

export const sceneAnimationSchema = z
  .strictObject({
    duration: z
      .number()
      .finite()
      .min(ANIMATION_LIMITS.minDuration)
      .max(ANIMATION_LIMITS.maxDuration),
    loop: z.boolean(),
    tracks: z.array(animationTrackSchema).max(ANIMATION_LIMITS.maxTracks),
    cameraCuts: z.array(cameraCutSchema).max(ANIMATION_LIMITS.maxCameraCuts).optional(),
  })
  .superRefine((animation, ctx) => {
    const seen = new Set<string>()
    let total = 0
    animation.tracks.forEach((track, index) => {
      const key = `${track.nodeId}:${track.property}`
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['tracks', index],
          message: `同一节点的 ${track.property} 只能有一条动画轨道`,
        })
      }
      seen.add(key)
      total += track.keyframes.length
      track.keyframes.forEach((keyframe, keyframeIndex) => {
        if (keyframe.time > animation.duration) {
          ctx.addIssue({
            code: 'custom',
            path: ['tracks', index, 'keyframes', keyframeIndex, 'time'],
            message: `关键帧时间不能超过时长 ${animation.duration}s`,
          })
        }
      })
    })
    if (total > ANIMATION_LIMITS.maxKeyframesTotal) {
      ctx.addIssue({
        code: 'custom',
        path: ['tracks'],
        message: `关键帧总数不能超过 ${ANIMATION_LIMITS.maxKeyframesTotal}`,
      })
    }

    const cuts = animation.cameraCuts ?? []
    cuts.forEach((cut, index) => {
      if (cut.time > animation.duration) {
        ctx.addIssue({
          code: 'custom',
          path: ['cameraCuts', index, 'time'],
          message: `相机切换时间不能超过时长 ${animation.duration}s`,
        })
      }
      const previous = cuts[index - 1]
      if (previous && cut.time <= previous.time) {
        ctx.addIssue({
          code: 'custom',
          path: ['cameraCuts', index, 'time'],
          message: '相机切换时间必须严格递增',
        })
      }
    })
  })

export type SceneAnimation = z.infer<typeof sceneAnimationSchema>

/** 创建默认空动画；空轨道数组也合法，用户逐步添加关键帧。 */
export function createDefaultSceneAnimation(duration = 5): SceneAnimation {
  return { duration, loop: true, tracks: [] }
}

export const groupNodeV3Schema = z.strictObject({
  id: nodeIdSchema,
  type: z.literal('group'),
  ...nodeBaseShape,
  /** 链接实例：只保存引用与自身变换；源组件子树在运行时展开。 */
  linkedSourceId: nodeIdSchema.optional(),
  autoDoor: autoDoorSchema.optional(),
  motion: motionSchema.optional(),
  explode: explodeSchema.optional(),
})

/** M2 修改器/材质槽上限；Schema 与 UI 共用，避免两处写死不同数字。 */
export const MODIFIER_LIMITS = Object.freeze({
  perMesh: 8,
  booleanPerMesh: 4,
  clipPerMesh: 4,
  materialSlots: 8,
  geometryGroups: 64,
  /** M3：面级材质索引与 EditableMesh 的三角面上限一致。 */
  editTriangles: 20_000,
})

export const modifierIdSchema = z
  .string()
  .trim()
  .min(1, '修改器 ID 不能为空')
  .max(40)
  .regex(/^[A-Za-z0-9_-]+$/, '修改器 ID 只能包含字母、数字、下划线与连字符')

export const booleanModifierSchema = z.strictObject({
  id: modifierIdSchema,
  type: z.literal('boolean'),
  enabled: z.boolean().default(true),
  operation: z.enum(['difference', 'union', 'intersect']).default('difference'),
  /** 操作数必须是同场景 mesh；渲染时隐藏，但仍保留在层级中。 */
  operandNodeId: nodeIdSchema,
})

export const clipModifierSchema = z.strictObject({
  id: modifierIdSchema,
  type: z.literal('clip'),
  enabled: z.boolean().default(true),
  /** inside 保留操作数包围盒内的几何；outside 保留盒外几何。 */
  keep: z.enum(['inside', 'outside']).default('inside'),
  /** 用操作数网格的局部包围盒 + 世界变换定义裁剪盒；渲染时隐藏。 */
  operandNodeId: nodeIdSchema,
})

export const bevelModifierSchema = z.strictObject({
  id: modifierIdSchema,
  type: z.literal('bevel'),
  enabled: z.boolean().default(true),
  /** 米；M2 只支持盒子/凸多面体的受控凸边倒角。 */
  amount: z.number().finite().positive().max(1).default(0.002),
  segments: z.number().int().min(1).max(16).default(2),
  angleLimit: z.number().finite().min(0).max(180).default(30),
  clampOverlap: z.boolean().default(true),
})

export const mirrorModifierSchema = z.strictObject({
  id: modifierIdSchema,
  type: z.literal('mirror'),
  enabled: z.boolean().default(true),
  axis: z.enum(['x', 'y', 'z']).default('x'),
  /** 自身镜像：保留原几何并追加镜像副本。 */
  merge: z.boolean().default(true),
  mergeThreshold: z.number().finite().min(0).max(0.1).default(0.001),
})

export const arrayModifierSchema = z.strictObject({
  id: modifierIdSchema,
  type: z.literal('array'),
  enabled: z.boolean().default(true),
  count: z.number().int().min(2).max(50).default(2),
  /** 固定偏移（米）或相对包围盒尺寸的倍数。 */
  offset: vec3Schema.default(() => [0, 0, 0] as [number, number, number]),
  relative: z.boolean().default(false),
})

export const solidifyModifierSchema = z.strictObject({
  id: modifierIdSchema,
  type: z.literal('solidify'),
  enabled: z.boolean().default(true),
  thickness: z.number().finite().positive().max(1).default(0.02),
  /** -1 向内、0 居中、1 向外。 */
  offset: z.number().finite().min(-1).max(1).default(0),
})

export const subdivisionModifierSchema = z.strictObject({
  id: modifierIdSchema,
  type: z.literal('subdivision'),
  enabled: z.boolean().default(true),
  levels: z.number().int().min(1).max(3).default(1),
  /** simple 仅细分；smooth 追加拉普拉斯平滑。 */
  mode: z.enum(['simple', 'smooth']).default('smooth'),
})

export const modifierSchema = z.discriminatedUnion('type', [
  booleanModifierSchema,
  clipModifierSchema,
  bevelModifierSchema,
  mirrorModifierSchema,
  arrayModifierSchema,
  solidifyModifierSchema,
  subdivisionModifierSchema,
])

export type BooleanModifier = z.infer<typeof booleanModifierSchema>
export type ClipModifier = z.infer<typeof clipModifierSchema>
export type BevelModifier = z.infer<typeof bevelModifierSchema>
export type MirrorModifier = z.infer<typeof mirrorModifierSchema>
export type ArrayModifier = z.infer<typeof arrayModifierSchema>
export type SolidifyModifier = z.infer<typeof solidifyModifierSchema>
export type SubdivisionModifier = z.infer<typeof subdivisionModifierSchema>
export type Modifier = z.infer<typeof modifierSchema>

export const meshNodeV3Schema = z.strictObject({
  id: nodeIdSchema,
  type: z.literal('mesh'),
  ...nodeBaseShape,
  geometry: geometryV3Schema,
  materialId: materialIdSchema.nullable(),
  /** 可选增量字段：旧场景不写、不补默认值，保证逐字节稳定。 */
  modifiers: z.array(modifierSchema).max(MODIFIER_LIMITS.perMesh).optional(),
  materialSlots: z.array(materialIdSchema).max(MODIFIER_LIMITS.materialSlots).optional(),
  /** 每个 geometry group 使用的槽索引；不存 start/count，几何变化后仍有效。 */
  groupSlots: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(MODIFIER_LIMITS.materialSlots - 1),
    )
    .max(MODIFIER_LIMITS.geometryGroups)
    .optional(),
  /** M3 面级材质预留；M2 只写入实际使用的 mesh。 */
  faceSlots: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(MODIFIER_LIMITS.materialSlots - 1),
    )
    .max(MODIFIER_LIMITS.editTriangles)
    .optional(),
  castShadow: z.boolean(),
  receiveShadow: z.boolean(),
  autoDoor: autoDoorSchema.optional(),
  motion: motionSchema.optional(),
  explode: explodeSchema.optional(),
})

export const lightNodeV3Schema = z.strictObject({
  id: nodeIdSchema,
  type: z.literal('light'),
  ...nodeBaseShape,
  light: lightNodeConfigV3Schema,
})

export const cameraNodeV3Schema = z.strictObject({
  id: cameraIdSchema,
  type: z.literal('camera'),
  ...nodeBaseShape,
  camera: cameraNodeConfigSchema,
})

export const sceneNodeV3Schema = z.discriminatedUnion('type', [
  groupNodeV3Schema,
  meshNodeV3Schema,
  lightNodeV3Schema,
  cameraNodeV3Schema,
])

export type SceneNodeV3 = z.infer<typeof sceneNodeV3Schema>
export type GroupSceneNodeV3 = z.infer<typeof groupNodeV3Schema>
export type MeshSceneNodeV3 = z.infer<typeof meshNodeV3Schema>
export type LightSceneNodeV3 = z.infer<typeof lightNodeV3Schema>
export type CameraSceneNodeV3 = z.infer<typeof cameraNodeV3Schema>

export function createSceneV3Schema(limits: SceneValidationLimits = {}) {
  const resolved = resolveSceneLimits(limits)
  return z
    .strictObject({
      meta: sceneMetaSchema,
      projectType: z.string().trim().min(1).max(40),
      units: z.literal('m'),
      environment: sceneEnvironmentV3Schema,
      materials: z.record(materialIdSchema, sceneMaterialV3Schema),
      nodes: z
        .array(sceneNodeV3Schema)
        .max(resolved.maxNodes, `节点数量不能超过 ${resolved.maxNodes}`),
      /** M4：可选集合；旧场景不写保持稳定。 */
      collections: z
        .array(sceneCollectionSchema)
        .max(
          DEFAULT_SCENE_LIMITS.maxCollections,
          `集合数量不能超过 ${DEFAULT_SCENE_LIMITS.maxCollections}`,
        )
        .optional(),
      editor: sceneEditorV3Schema,
      schemaVersion: z.literal(SCENE_V3_SCHEMA_VERSION),
      rendering: sceneRenderingV3Schema.default(() => createDefaultSceneRenderingV3()),
      /** M5：可选动画；旧场景不写，保持逐字节稳定。 */
      animation: sceneAnimationSchema.optional(),
    })
    .superRefine((scene, ctx) => {
      refineSceneStructure(resolved)(scene, ctx)
      refineModifierGraph(scene, ctx)
      refineSceneAnimation(scene, ctx)
    })
}

/** M5-1：动画引用与材质通道校验（节点/相机必须存在）。 */
function refineSceneAnimation(
  scene: { nodes: readonly SceneNodeV3[]; animation?: SceneAnimation },
  ctx: z.RefinementCtx,
): void {
  const animation = scene.animation
  if (!animation) return

  const byId = new Map(scene.nodes.map((node) => [node.id, node]))
  animation.tracks.forEach((track, index) => {
    const node = byId.get(track.nodeId)
    if (!node) {
      ctx.addIssue({
        code: 'custom',
        path: ['animation', 'tracks', index, 'nodeId'],
        message: `动画节点不存在：${track.nodeId}`,
      })
      return
    }
    if (track.property.startsWith('material.') && node.type !== 'mesh') {
      ctx.addIssue({
        code: 'custom',
        path: ['animation', 'tracks', index, 'property'],
        message: `${track.property} 只能用于网格节点`,
      })
    }
    if (track.property.startsWith('material.') && node.type === 'mesh' && !node.materialId) {
      ctx.addIssue({
        code: 'custom',
        path: ['animation', 'tracks', index, 'property'],
        message: '材质动画需要网格绑定材质',
      })
    }
  })

  ;(animation.cameraCuts ?? []).forEach((cut, index) => {
    const node = byId.get(cut.cameraId)
    if (!node || node.type !== 'camera') {
      ctx.addIssue({
        code: 'custom',
        path: ['animation', 'cameraCuts', index, 'cameraId'],
        message: `相机切换引用了不存在的相机：${cut.cameraId}`,
      })
    }
  })
}

/**
 * M2：修改器图与材质槽校验。
 *
 * 布尔是“节点引用”而不是内联几何，因此必须在 Schema 层拒绝自引用与循环，
 * 否则求值阶段会无限递归；操作数必须是 mesh，groupSlots 必须落在槽范围内。
 */
function refineModifierGraph(
  scene: {
    nodes: readonly SceneNodeV3[]
  },
  ctx: z.RefinementCtx,
): void {
  const meshes = new Map<string, MeshSceneNodeV3>()
  for (const node of scene.nodes) {
    if (node.type === 'mesh') meshes.set(node.id, node)
  }

  const edges = new Map<string, string[]>()
  const visitState = new Map<string, 'visiting' | 'done'>()

  scene.nodes.forEach((node, nodeIndex) => {
    if (node.type !== 'mesh') return

    if (node.modifiers) {
      const ids = new Set<string>()
      let booleanCount = 0
      let clipCount = 0
      node.modifiers.forEach((modifier, modifierIndex) => {
        if (ids.has(modifier.id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['nodes', nodeIndex, 'modifiers', modifierIndex, 'id'],
            message: `修改器 ID 重复：${modifier.id}`,
          })
        }
        ids.add(modifier.id)

        if (modifier.type !== 'boolean' && modifier.type !== 'clip') return
        const modifierLabel = modifier.type === 'boolean' ? '布尔' : '裁剪'
        if (modifier.type === 'boolean') {
          booleanCount += 1
          if (booleanCount > MODIFIER_LIMITS.booleanPerMesh) {
            ctx.addIssue({
              code: 'custom',
              path: ['nodes', nodeIndex, 'modifiers', modifierIndex],
              message: `每个网格最多 ${MODIFIER_LIMITS.booleanPerMesh} 个布尔修改器`,
            })
          }
        } else {
          clipCount += 1
          if (clipCount > MODIFIER_LIMITS.clipPerMesh) {
            ctx.addIssue({
              code: 'custom',
              path: ['nodes', nodeIndex, 'modifiers', modifierIndex],
              message: `每个网格最多 ${MODIFIER_LIMITS.clipPerMesh} 个裁剪修改器`,
            })
          }
        }
        if (modifier.operandNodeId === node.id) {
          ctx.addIssue({
            code: 'custom',
            path: ['nodes', nodeIndex, 'modifiers', modifierIndex, 'operandNodeId'],
            message: `${modifierLabel}操作数不能是自身`,
          })
          return
        }
        const operand = meshes.get(modifier.operandNodeId)
        if (!operand) {
          ctx.addIssue({
            code: 'custom',
            path: ['nodes', nodeIndex, 'modifiers', modifierIndex, 'operandNodeId'],
            message: `${modifierLabel}操作数不存在或不是网格：${modifier.operandNodeId}`,
          })
          return
        }
        const list = edges.get(node.id) ?? []
        list.push(operand.id)
        edges.set(node.id, list)
      })
    }

    if (node.groupSlots && !node.materialSlots) {
      ctx.addIssue({
        code: 'custom',
        path: ['nodes', nodeIndex, 'groupSlots'],
        message: 'groupSlots 需要同时提供 materialSlots',
      })
    }
    if (node.groupSlots && node.materialSlots) {
      node.groupSlots.forEach((slot, groupIndex) => {
        if (slot >= node.materialSlots!.length) {
          ctx.addIssue({
            code: 'custom',
            path: ['nodes', nodeIndex, 'groupSlots', groupIndex],
            message: `槽索引 ${slot} 超出材质槽数量 ${node.materialSlots!.length}`,
          })
        }
      })
    }
    if (node.faceSlots && !node.materialSlots) {
      ctx.addIssue({
        code: 'custom',
        path: ['nodes', nodeIndex, 'faceSlots'],
        message: 'faceSlots 需要同时提供 materialSlots',
      })
    }
    if (node.faceSlots && node.materialSlots) {
      node.faceSlots.forEach((slot, faceIndex) => {
        if (slot >= node.materialSlots!.length) {
          ctx.addIssue({
            code: 'custom',
            path: ['nodes', nodeIndex, 'faceSlots', faceIndex],
            message: `槽索引 ${slot} 超出材质槽数量 ${node.materialSlots!.length}`,
          })
        }
      })
      if (node.geometry.kind === 'custom') {
        const faceCount = node.geometry.indices.length / 3
        if (node.faceSlots.length !== faceCount) {
          ctx.addIssue({
            code: 'custom',
            path: ['nodes', nodeIndex, 'faceSlots'],
            message: `faceSlots 长度必须等于自定义几何三角面数 ${faceCount}`,
          })
        }
      }
    }
  })

  const visit = (id: string, path: number[]): void => {
    const state = visitState.get(id)
    if (state === 'done') return
    if (state === 'visiting') {
      ctx.addIssue({
        code: 'custom',
        path: ['nodes', path[0] ?? 0, 'modifiers'],
        message: `修改器存在循环引用：${id}`,
      })
      return
    }
    visitState.set(id, 'visiting')
    for (const next of edges.get(id) ?? []) visit(next, path)
    visitState.set(id, 'done')
  }

  scene.nodes.forEach((node, nodeIndex) => {
    if (node.type === 'mesh' && edges.has(node.id)) visit(node.id, [nodeIndex])
  })
}

export const sceneV3Schema = createSceneV3Schema()

export type SceneV3 = z.infer<typeof sceneV3Schema>
