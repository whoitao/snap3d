import {
  DEFAULT_ENVIRONMENT_CONFIG,
  resolveHdriUrl,
  TONE_MAPPINGS,
  type EnvironmentConfig,
  type EnvironmentFogConfig,
  type EnvironmentShadowConfig,
} from '@snap3d/shared'

import { getNode } from './helpers'
import { normalizeSceneBackground } from './defaults'
import { resolveIesLighting, resolveLightColor } from './lighting'
import {
  DEFAULT_SCENE_RENDERING,
  SCENE_RENDERING_VERSION,
  SHADOW_MAP_SIZES,
  type LightSceneNode,
  type Scene,
  type SceneBackground,
  type SceneRendering,
  type ShadowMapSize,
} from './schema'

/**
 * RenderProfile 契约（A2，版本 1）
 * =================================
 *
 * 定位：纯数据、零 three 依赖的“渲染参数唯一真相”，由
 * `resolveRenderProfile(scene, catalogs)` 从三源合并得出，供编辑器画布、
 * 分享页、GLB 导出/离屏缩略图共同消费（A3 才接入）。
 *
 * 合并优先级（固定）：
 *   场景 environment / rendering 显式值
 *     > 项目类型选中的环境预设（catalogs.environments）
 *     > DEFAULT_RENDER_PROFILE
 *
 * 三端语义约定：
 * - 曝光：`exposure` 是线性倍率，作用于色调映射之后（three 的
 *   `renderer.toneMappingExposure`），三端必须使用同一常量。
 * - 色调映射：只允许 TONE_MAPPINGS 枚举；非法值回退 ACESFilmic 并告警。
 *   分享页与 GLB 不携带该参数时由查看器自定，本契约不承诺像素一致。
 * - 背景：`background.intensity` 只调制背景亮度，不改变 color/from/to；
 *   GLB 不导出背景。
 * - 雾：v1 只支持 linear / exponential 两种；GLB 不导出，由查看器决定。
 * - 地面：`ground.size` 为正方形边长（米），与 A1 `rendering.ground.size`
 *   一一对应；`ground.enabled=false` 时消费端必须不画地面。GLB 不导出地面。
 * - 阴影：`mapSize` 只允许 512/1024/2048/4096；bias/normalBias 为渲染端常量，
 *   glTF 没有阴影概念，导出时整体忽略。
 * - 灯光：按 `id` 字典序稳定排序，最多 12 盏；超出截断并告警。
 *   `env:*` 为环境预设灯，`n_*` 为场景灯光节点。
 *   未传 `catalogs.environments` 时无法得知预设灯光，按 DEFAULT_ENVIRONMENT_CONFIG
 *   补齐；分享页/缩略图（A3/A7）必须传入同一份预设目录才能与编辑器一致。
 * - 相机：`projection='orthographic'` 时 `zoom` 有效、`fov` 忽略；
 *   正交相机在 GLB 中降级为“target 处垂直视野等价”的透视相机。
 * - 后处理：默认关闭；`resolveRenderProfile` 的第三参可传本地/v3 覆盖，
 *   效果顺序固定为 Bloom → SSAO → DOF → Vignette → SMAA（D11）。
 * - IBL：`environmentMapUrl` 只接受白名单 HDRI（D10），非法值回退 null。
 * - 阴影类型/半径：v2 场景没有持久化字段，由覆盖项提供，默认 PCFSoft / 1。
 *
 * GLB 映射表（`mapRenderProfileToGltf`）：
 *   directional/point/spot → KHR_lights_punctual 原样映射；
 *   hemisphere → 两盏方向光（天空色朝下 + 地面色朝上，各 50% 强度）；
 *   ambient → 六盏方向光沿 ±X/±Y/±Z，各 1/6 强度；
 *   background/fog/toneMapping/exposure/shadows/ground/postProcessing → 不导出。
 *   上述降级只是“可导出的近似”，不代表像素一致；A3 接入 GLB 时必须在报告中
 *   单列“环境光/半球光近似”的亮度差异。
 */

export const RENDER_PROFILE_VERSION = 1 as const

export const RENDER_PROFILE_MAX_LIGHTS = 12

export const RENDER_PROFILE_SHADOW_BIAS = -0.0005
export const RENDER_PROFILE_SHADOW_NORMAL_BIAS = 0.02

/** 半球光的地面颜色：三端统一，避免再出现 #2b333d / #3d4652 两套写死值。 */
export const RENDER_PROFILE_HEMISPHERE_GROUND_COLOR = '#2b333d'

export const RENDER_PROFILE_GROUND_COLOR = '#111a23'
export const RENDER_PROFILE_GROUND_SIZE = 200
export const RENDER_PROFILE_GROUND_ROUGHNESS = 1
export const RENDER_PROFILE_GROUND_METALNESS = 0

export const RENDER_PROFILE_EXPOSURE_MIN = 0.1
export const RENDER_PROFILE_EXPOSURE_MAX = 5
export const RENDER_PROFILE_BACKGROUND_INTENSITY_MIN = 0.1
export const RENDER_PROFILE_BACKGROUND_INTENSITY_MAX = 4

export type RenderProfileWarningCode =
  | 'preset_missing'
  | 'rendering_defaulted'
  | 'exposure_clamped'
  | 'tone_mapping_invalid'
  | 'ground_size_invalid'
  | 'fog_invalid'
  | 'camera_invalid'
  | 'lights_empty'
  | 'lights_truncated'
  | 'environment_map_invalid'
  | 'environment_intensity_clamped'
  | 'post_processing_invalid'

export interface RenderProfileWarning {
  code: RenderProfileWarningCode
  message: string
  path?: string
}

export type RenderProfileLightKind =
  'ambient' | 'hemisphere' | 'directional' | 'point' | 'spot' | 'rectArea'

export interface RenderProfileLight {
  /** 稳定 id：环境预设灯为 `env:<index>`，场景灯为节点 id。 */
  id: string
  source: 'environment' | 'scene'
  kind: RenderProfileLightKind
  color: string
  intensity: number
  /** 仅 hemisphere 使用；其他类型忽略。 */
  groundColor: string
  position: [number, number, number]
  target: [number, number, number]
  castShadow: boolean
  distance?: number
  angle?: number
  penumbra?: number
  /** 面光尺寸（米）；仅 rectArea 使用。 */
  width?: number
  height?: number
}

export type RenderProfileCameraProjection = 'perspective' | 'orthographic'

export interface RenderProfileCamera {
  projection: RenderProfileCameraProjection
  /** 透视相机垂直视野（度）；正交相机忽略。 */
  fov: number
  near: number
  far: number
  /** 正交相机缩放；透视相机恒为 1。 */
  zoom: number
  position: [number, number, number]
  target: [number, number, number]
}

export interface RenderProfileBackground extends SceneBackground {
  /** 背景亮度倍率，1 = 原色。 */
  intensity: number
}

export type RenderProfileToneMapping = Scene['environment']['toneMapping']

export interface RenderProfileEnvironment {
  presetKey: string | null
  presetFound: boolean
  /** 预设里保存的原始键/路径；用于后台回显，不保证可加载。 */
  environmentMap: string | null
  /** 解析后的可加载 URL；null 表示无 IBL 或配置非法。 */
  environmentMapUrl: string | null
  /** IBL 强度，0–4，1 为原值。 */
  environmentIntensity: number
  exposure: number
  toneMapping: RenderProfileToneMapping
}

export interface RenderProfileFog {
  enabled: boolean
  type: 'linear' | 'exponential'
  color: string
  near: number
  far: number
  density: number
}

export type RenderProfileShadowType = 'pcfsoft' | 'vsm'

export interface RenderProfileShadows {
  enabled: boolean
  mapSize: ShadowMapSize
  /** 阴影贴图过滤类型：PCFSoft 为默认，VSM 用于更软的阴影（可能出光渗）。 */
  type: RenderProfileShadowType
  /** 阴影模糊半径（世界单位），仅部分过滤类型有意义。 */
  radius: number
  bias: number
  normalBias: number
}

export interface RenderProfileGround {
  enabled: boolean
  color: string
  /** 正方形地面边长（米）。 */
  size: number
  roughness: number
  metalness: number
}

export const RENDER_POST_QUALITIES = ['low', 'medium', 'high'] as const
export type RenderProfilePostQuality = (typeof RENDER_POST_QUALITIES)[number]

export type RenderProfilePostEffect =
  | {
      type: 'bloom'
      enabled: boolean
      intensity: number
      luminanceThreshold: number
      luminanceSmoothing: number
    }
  | { type: 'ssao'; enabled: boolean; radius: number; intensity: number }
  | {
      type: 'dof'
      enabled: boolean
      focusDistance: number
      focalLength: number
      bokehScale: number
    }
  | { type: 'vignette'; enabled: boolean; offset: number; darkness: number }
  | { type: 'smaa'; enabled: boolean }

/** 效果顺序固定，避免用户任意排列导致画面异常。 */
export const RENDER_POST_EFFECT_ORDER = ['bloom', 'ssao', 'dof', 'vignette', 'smaa'] as const

export interface RenderProfilePostProcessing {
  version: 1
  enabled: boolean
  quality: RenderProfilePostQuality
  effects: RenderProfilePostEffect[]
}

/** 本地/v3 渲染覆盖项；v3 的展示字段在读取时转成这里的结构。 */
export interface RenderProfileOverrides {
  postProcessing?: unknown
  shadows?: { type?: unknown; radius?: unknown }
  environmentIntensity?: unknown
  /** 场景灯光节点 id → 半球地色；v3 `light.groundColor` 的渲染态。 */
  hemisphereGroundColors?: Record<string, string>
}

export interface RenderProfile {
  version: typeof RENDER_PROFILE_VERSION
  camera: RenderProfileCamera
  background: RenderProfileBackground
  environment: RenderProfileEnvironment
  fog: RenderProfileFog
  lights: RenderProfileLight[]
  shadows: RenderProfileShadows
  ground: RenderProfileGround
  postProcessing: RenderProfilePostProcessing
  warnings: RenderProfileWarning[]
}

/** `PublicEnvironment` 的最小结构要求，避免 scene 包依赖 API 契约。 */
export interface RenderProfileEnvironmentPreset {
  key: string
  config: EnvironmentConfig
}

export interface RenderProfileCatalogs {
  environments?: readonly RenderProfileEnvironmentPreset[]
}

const DEFAULT_BACKGROUND: SceneBackground = {
  type: 'color',
  color: '#0d1420',
  from: '#0d1420',
  to: '#1c2a3a',
}

const DEFAULT_CAMERA: RenderProfileCamera = {
  projection: 'perspective',
  fov: 35,
  near: 0.1,
  far: 200,
  zoom: 1,
  position: [2.4, 1.6, 3.2],
  target: [0, 0.9, 0],
}

const DEFAULT_FOG: RenderProfileFog = {
  enabled: false,
  type: 'linear',
  color: '#0d1420',
  near: 10,
  far: 100,
  density: 0.02,
}

export const DEFAULT_RENDER_PROFILE: RenderProfile = {
  version: RENDER_PROFILE_VERSION,
  camera: DEFAULT_CAMERA,
  background: { ...DEFAULT_BACKGROUND, intensity: 1 },
  environment: {
    presetKey: null,
    presetFound: false,
    environmentMap: null,
    environmentMapUrl: null,
    environmentIntensity: 1,
    exposure: 1,
    toneMapping: 'ACESFilmic',
  },
  fog: DEFAULT_FOG,
  lights: lightsFromEnvironment(DEFAULT_ENVIRONMENT_CONFIG),
  shadows: {
    enabled: DEFAULT_SCENE_RENDERING.shadows.enabled,
    mapSize: DEFAULT_SCENE_RENDERING.shadows.mapSize,
    type: 'pcfsoft',
    radius: 1,
    bias: RENDER_PROFILE_SHADOW_BIAS,
    normalBias: RENDER_PROFILE_SHADOW_NORMAL_BIAS,
  },
  ground: {
    enabled: DEFAULT_SCENE_RENDERING.ground.enabled,
    color: RENDER_PROFILE_GROUND_COLOR,
    size: RENDER_PROFILE_GROUND_SIZE,
    roughness: RENDER_PROFILE_GROUND_ROUGHNESS,
    metalness: RENDER_PROFILE_GROUND_METALNESS,
  },
  postProcessing: {
    version: 1,
    enabled: false,
    quality: 'medium',
    effects: [],
  },
  warnings: [],
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

function isShadowMapSize(value: unknown): value is ShadowMapSize {
  return SHADOW_MAP_SIZES.includes(value as ShadowMapSize)
}

function clamp01(value: unknown, fallback: number): number {
  return finiteNumber(value) ? clamp(value, 0, 1) : fallback
}

function clampRange(value: unknown, min: number, max: number, fallback: number): number {
  return finiteNumber(value) ? clamp(value, min, max) : fallback
}

/**
 * 归一化后处理配置（D11.2）。
 * - 未知效果类型与重复类型会被丢弃；
 * - 参数越界会被夹到合法范围，不静默关闭用户开启的效果；
 * - 效果顺序固定为 Bloom → SSAO → DOF → Vignette → SMAA。
 */
export function normalizePostProcessing(value: unknown): RenderProfilePostProcessing {
  const source = isRecord(value) ? value : {}
  const rawEffects = Array.isArray(source.effects) ? source.effects : []
  const byType = new Map<string, Record<string, unknown>>()
  for (const item of rawEffects) {
    if (!isRecord(item) || typeof item.type !== 'string') continue
    if (!byType.has(item.type)) byType.set(item.type, item)
  }

  const effects: RenderProfilePostEffect[] = []
  for (const type of RENDER_POST_EFFECT_ORDER) {
    const effect = byType.get(type)
    if (!effect) continue
    const enabled = effect.enabled === true
    if (type === 'bloom') {
      effects.push({
        type,
        enabled,
        intensity: clampRange(effect.intensity, 0, 10, 1),
        luminanceThreshold: clamp01(effect.luminanceThreshold, 0.9),
        luminanceSmoothing: clamp01(effect.luminanceSmoothing, 0.1),
      })
    } else if (type === 'ssao') {
      effects.push({
        type,
        enabled,
        radius: clampRange(effect.radius, 0, 10, 0.5),
        intensity: clampRange(effect.intensity, 0, 10, 1),
      })
    } else if (type === 'dof') {
      effects.push({
        type,
        enabled,
        focusDistance: clamp01(effect.focusDistance, 0.1),
        focalLength: clamp01(effect.focalLength, 0.5),
        bokehScale: clampRange(effect.bokehScale, 0, 10, 1),
      })
    } else if (type === 'vignette') {
      effects.push({
        type,
        enabled,
        offset: clamp01(effect.offset, 0.3),
        darkness: clamp01(effect.darkness, 0.5),
      })
    } else {
      effects.push({ type: 'smaa', enabled })
    }
  }

  return {
    version: 1,
    enabled: source.enabled === true,
    quality: RENDER_POST_QUALITIES.includes(source.quality as RenderProfilePostQuality)
      ? (source.quality as RenderProfilePostQuality)
      : 'medium',
    effects,
  }
}

function lightsFromEnvironment(config: EnvironmentConfig): RenderProfileLight[] {
  return config.lights.map((light, index) => ({
    id: `env:${index}`,
    source: 'environment' as const,
    kind: light.kind,
    color: light.color,
    intensity: light.intensity,
    groundColor: RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
    position: [...light.position] as [number, number, number],
    target: [0, 0, 0],
    castShadow: light.castShadow,
  }))
}

function lightFromNode(
  node: LightSceneNode,
  hemisphereGroundColors?: Record<string, string>,
): RenderProfileLight {
  const light = node.light
  const explicitGround = (light as { groundColor?: unknown }).groundColor
  const groundColor =
    light.kind === 'hemisphere'
      ? (hemisphereGroundColors?.[node.id] ??
        (typeof explicitGround === 'string' ? explicitGround : undefined) ??
        RENDER_PROFILE_HEMISPHERE_GROUND_COLOR)
      : RENDER_PROFILE_HEMISPHERE_GROUND_COLOR
  // M4：色温优先于 color；IES 预设折算成聚光灯参数（角度/柔边/强度）。
  const ies = resolveIesLighting(light)
  return {
    id: node.id,
    source: 'scene',
    kind: light.kind,
    color: resolveLightColor(light),
    intensity: ies?.intensity ?? light.intensity,
    groundColor,
    position: [...node.transform.position] as [number, number, number],
    target: [...light.target] as [number, number, number],
    castShadow: light.castShadow,
    ...(ies?.distance !== undefined
      ? { distance: ies.distance }
      : light.distance !== undefined
        ? { distance: light.distance }
        : {}),
    ...(light.kind === 'spot'
      ? {
          angle: ies?.angle ?? light.angle ?? Math.PI / 6,
          penumbra: ies?.penumbra ?? light.penumbra ?? 0.3,
        }
      : {}),
    ...(light.kind === 'rectArea' ? { width: light.width ?? 1, height: light.height ?? 1 } : {}),
  }
}

function compareLights(a: RenderProfileLight, b: RenderProfileLight): number {
  if (a.id === b.id) return 0
  return a.id < b.id ? -1 : 1
}

function resolveCamera(scene: Scene): {
  camera: RenderProfileCamera
  warning?: RenderProfileWarning
} {
  const active = getNode(scene, scene.editor.activeCameraId)
  const node =
    active?.type === 'camera' ? active : scene.nodes.find((item) => item.type === 'camera')

  if (!node || node.type !== 'camera') {
    return {
      camera: {
        ...DEFAULT_CAMERA,
        position: [...DEFAULT_CAMERA.position] as [number, number, number],
        target: [...DEFAULT_CAMERA.target] as [number, number, number],
      },
      warning: {
        code: 'camera_invalid',
        message: '场景缺少可用相机，RenderProfile 使用默认透视相机',
        path: 'editor.activeCameraId',
      },
    }
  }

  const fov = finiteNumber(node.camera.fov) ? node.camera.fov : DEFAULT_CAMERA.fov
  const near = finiteNumber(node.camera.near) && node.camera.near > 0 ? node.camera.near : 0.1
  const far = finiteNumber(node.camera.far) && node.camera.far > near ? node.camera.far : 200
  const zoom =
    node.camera.kind === 'orthographic' && finiteNumber(node.camera.zoom) && node.camera.zoom > 0
      ? clamp(node.camera.zoom, 0.01, 100)
      : 1

  return {
    camera: {
      projection: node.camera.kind,
      fov: clamp(fov, 10, 120),
      near,
      far,
      zoom,
      position: [...node.transform.position] as [number, number, number],
      target: [...node.camera.target] as [number, number, number],
    },
  }
}

/** 场景 rendering 缺失（A1 之前的半升级数据）时按预设/默认补齐。 */
function resolveShadows(
  rendering: Record<string, unknown> | null,
  preset: EnvironmentShadowConfig | undefined,
  overrides: RenderProfileOverrides,
): RenderProfileShadows {
  const source = rendering && isRecord(rendering.shadows) ? rendering.shadows : null
  const enabled =
    source && typeof source.enabled === 'boolean'
      ? source.enabled
      : (preset?.enabled ?? DEFAULT_SCENE_RENDERING.shadows.enabled)
  const rawMapSize = source?.mapSize ?? preset?.mapSize
  const mapSize = isShadowMapSize(rawMapSize) ? rawMapSize : DEFAULT_SCENE_RENDERING.shadows.mapSize

  const rawType = overrides.shadows?.type ?? source?.type
  const type: RenderProfileShadowType = rawType === 'vsm' ? 'vsm' : 'pcfsoft'
  const radius = clampRange(overrides.shadows?.radius ?? source?.radius, 0, 50, 1)

  return {
    enabled,
    mapSize,
    type,
    radius,
    bias: RENDER_PROFILE_SHADOW_BIAS,
    normalBias: RENDER_PROFILE_SHADOW_NORMAL_BIAS,
  }
}

function resolveGround(
  rendering: Record<string, unknown> | null,
  preset: {
    ground: boolean
    groundSize: number | undefined
  } | null,
  warnings: RenderProfileWarning[],
): RenderProfileGround {
  const source = rendering && isRecord(rendering.ground) ? rendering.ground : null
  const enabled =
    source && typeof source.enabled === 'boolean'
      ? source.enabled
      : (preset?.ground ?? DEFAULT_SCENE_RENDERING.ground.enabled)
  const color =
    source && isHexColor(source.color) ? source.color : DEFAULT_SCENE_RENDERING.ground.color

  let size = DEFAULT_SCENE_RENDERING.ground.size
  const candidate = source?.size ?? preset?.groundSize
  if (finiteNumber(candidate) && candidate > 0 && candidate <= 10_000) {
    size = candidate
  } else if (candidate !== undefined) {
    warnings.push({
      code: 'ground_size_invalid',
      message: `地面尺寸 ${String(candidate)} 非法，已回退 ${size} m`,
      path: 'rendering.ground.size',
    })
  }

  return {
    enabled,
    color,
    size,
    roughness: RENDER_PROFILE_GROUND_ROUGHNESS,
    metalness: RENDER_PROFILE_GROUND_METALNESS,
  }
}

function resolveFog(
  config: EnvironmentFogConfig | undefined,
  warnings: RenderProfileWarning[],
): RenderProfileFog {
  if (!config) return { ...DEFAULT_FOG }

  const near = finiteNumber(config.near) && config.near >= 0 ? config.near : DEFAULT_FOG.near
  let far = finiteNumber(config.far) && config.far > 0 ? config.far : DEFAULT_FOG.far
  if (config.enabled && config.type === 'linear' && far <= near) {
    warnings.push({
      code: 'fog_invalid',
      message: `雾的 far(${far}) 必须大于 near(${near})，已回退为 near + 1`,
      path: 'fog.far',
    })
    far = near + 1
  }

  return {
    enabled: config.enabled,
    type: config.type,
    color: isHexColor(config.color) ? config.color : DEFAULT_FOG.color,
    near,
    far,
    density: clamp(config.density, 0, 1),
  }
}

/**
 * 由 Scene 解析出规范化 RenderProfile。
 * 纯函数：不修改 scene / catalogs，同一输入两次序列化结果一致。
 */
export function resolveRenderProfile(
  scene: Scene,
  catalogs: RenderProfileCatalogs = {},
  overrides: RenderProfileOverrides = {},
): RenderProfile {
  const warnings: RenderProfileWarning[] = []

  const presetKey =
    typeof scene.environment?.environmentId === 'string' ? scene.environment.environmentId : null
  const preset =
    presetKey && catalogs.environments
      ? catalogs.environments.find((item) => item.key === presetKey)
      : undefined

  if (presetKey && catalogs.environments && !preset) {
    warnings.push({
      code: 'preset_missing',
      message: `环境预设 ${presetKey} 不存在，已回退默认灯光`,
      path: 'environment.environmentId',
    })
  }

  const rendering = isRecord(scene.rendering) ? scene.rendering : null
  if (!rendering) {
    warnings.push({
      code: 'rendering_defaulted',
      message: '场景缺少 rendering 字段（A1 之前的旧数据），已使用默认阴影与地面',
      path: 'rendering',
    })
  }

  const presetConfig = preset?.config ?? null

  // 背景：场景显式值 > 预设 > 默认。intensity 只存在于预设层。
  const backgroundBase = normalizeSceneBackground(
    scene.environment?.background,
    normalizeSceneBackground(presetConfig?.background, DEFAULT_BACKGROUND),
  )
  const rawIntensity = presetConfig?.background.intensity
  const intensity =
    finiteNumber(rawIntensity) && rawIntensity >= RENDER_PROFILE_BACKGROUND_INTENSITY_MIN
      ? clamp(
          rawIntensity,
          RENDER_PROFILE_BACKGROUND_INTENSITY_MIN,
          RENDER_PROFILE_BACKGROUND_INTENSITY_MAX,
        )
      : 1

  // 曝光 / 色调映射：场景显式值 > 预设 > 默认。
  const rawExposure = scene.environment?.exposure
  let exposure: number
  if (finiteNumber(rawExposure)) {
    exposure = clamp(rawExposure, RENDER_PROFILE_EXPOSURE_MIN, RENDER_PROFILE_EXPOSURE_MAX)
    if (exposure !== rawExposure) {
      warnings.push({
        code: 'exposure_clamped',
        message: `曝光 ${rawExposure} 越界，已收敛到 ${exposure}`,
        path: 'environment.exposure',
      })
    }
  } else if (finiteNumber(presetConfig?.exposure)) {
    exposure = clamp(
      presetConfig.exposure,
      RENDER_PROFILE_EXPOSURE_MIN,
      RENDER_PROFILE_EXPOSURE_MAX,
    )
  } else {
    exposure = DEFAULT_RENDER_PROFILE.environment.exposure
  }

  const rawToneMapping = scene.environment?.toneMapping
  let toneMapping: RenderProfileToneMapping
  if (TONE_MAPPINGS.includes(rawToneMapping as RenderProfileToneMapping)) {
    toneMapping = rawToneMapping as RenderProfileToneMapping
  } else {
    toneMapping = DEFAULT_RENDER_PROFILE.environment.toneMapping
    warnings.push({
      code: 'tone_mapping_invalid',
      message: `色调映射 ${String(rawToneMapping)} 不合法，已回退 ACESFilmic`,
      path: 'environment.toneMapping',
    })
  }

  const cameraResult = resolveCamera(scene)
  if (cameraResult.warning) warnings.push(cameraResult.warning)

  const shadows = resolveShadows(rendering, presetConfig?.shadows, overrides)
  const ground = resolveGround(
    rendering,
    presetConfig ? { ground: presetConfig.ground, groundSize: presetConfig.groundSize } : null,
    warnings,
  )
  const fog = resolveFog(presetConfig?.fog, warnings)

  // 灯光：预设灯 + 场景灯节点，按 id 稳定排序后截断到 12 盏。
  const environmentLights =
    presetConfig !== null
      ? lightsFromEnvironment(presetConfig)
      : lightsFromEnvironment(DEFAULT_ENVIRONMENT_CONFIG)
  const sceneLights = scene.nodes
    .filter((node): node is LightSceneNode => node.type === 'light')
    .map((node) => lightFromNode(node, overrides.hemisphereGroundColors))
  const merged = [...environmentLights, ...sceneLights].sort(compareLights)

  let lights = merged
  if (merged.length === 0) {
    warnings.push({
      code: 'lights_empty',
      message: 'RenderProfile 没有任何灯光，渲染端应保持无灯状态',
      path: 'lights',
    })
  } else if (merged.length > RENDER_PROFILE_MAX_LIGHTS) {
    lights = merged.slice(0, RENDER_PROFILE_MAX_LIGHTS)
    warnings.push({
      code: 'lights_truncated',
      message: `灯光 ${merged.length} 盏超过上限 ${RENDER_PROFILE_MAX_LIGHTS}，已截断`,
      path: 'lights',
    })
  }

  // IBL：预设保存键/路径，解析成可加载 URL；无效值回退 null 并告警。
  const environmentMap = presetConfig?.environmentMap ?? null
  const environmentMapUrl = resolveHdriUrl(environmentMap)
  if (environmentMap && !environmentMapUrl) {
    warnings.push({
      code: 'environment_map_invalid',
      message: `环境贴图 ${environmentMap} 不在白名单内，已回退无环境反射`,
      path: 'environment.environmentMap',
    })
  }

  const sceneEnvironment = isRecord(scene.environment)
    ? (scene.environment as Record<string, unknown>)
    : {}
  const rawEnvironmentIntensity =
    overrides.environmentIntensity ??
    sceneEnvironment.environmentIntensity ??
    presetConfig?.environmentIntensity ??
    1
  const environmentIntensity = finiteNumber(rawEnvironmentIntensity)
    ? clamp(rawEnvironmentIntensity, 0, 4)
    : 1
  if (!finiteNumber(rawEnvironmentIntensity) || environmentIntensity !== rawEnvironmentIntensity) {
    warnings.push({
      code: 'environment_intensity_clamped',
      message: `环境强度 ${String(rawEnvironmentIntensity)} 越界，已收敛到 ${environmentIntensity}`,
      path: 'environment.environmentIntensity',
    })
  }

  // 后处理：本地覆盖 > v3 rendering.postProcessing > 默认关闭。
  const rawPostProcessing =
    overrides.postProcessing ?? (rendering as Record<string, unknown> | undefined)?.postProcessing
  if (rawPostProcessing !== undefined && !isRecord(rawPostProcessing)) {
    warnings.push({
      code: 'post_processing_invalid',
      message: '后处理配置不是对象，已回退为关闭',
      path: 'rendering.postProcessing',
    })
  }
  const postProcessing = normalizePostProcessing(rawPostProcessing)

  return {
    version: RENDER_PROFILE_VERSION,
    camera: cameraResult.camera,
    background: { ...backgroundBase, intensity },
    environment: {
      presetKey,
      presetFound: preset !== undefined,
      environmentMap,
      environmentMapUrl,
      environmentIntensity,
      exposure,
      toneMapping,
    },
    fog,
    lights,
    shadows,
    ground,
    postProcessing,
    warnings,
  }
}

/**
 * 背景亮度实现（A3 选型：调色，不走着色器）。
 * 对 color/from/to 的 RGB 逐通道乘 intensity 后四舍五入并夹到 0–255；
 * intensity=1 时原样返回，保证默认场景与 A1/A2 的观感完全一致。
 * 选择调色的原因：背景没有光照信息，乘色即可得到“更亮/更暗”的稳定结果，
 * 且编辑器截图、分享页、离屏缩略图共用同一纯函数，无需三份 shader。
 */
export function applyBackgroundIntensity(
  background: SceneBackground,
  intensity: number,
): SceneBackground {
  const factor = finiteNumber(intensity)
    ? clamp(
        intensity,
        RENDER_PROFILE_BACKGROUND_INTENSITY_MIN,
        RENDER_PROFILE_BACKGROUND_INTENSITY_MAX,
      )
    : 1

  if (factor === 1) return { ...background }

  return {
    ...background,
    color: scaleHexColor(background.color, factor),
    from: scaleHexColor(background.from, factor),
    to: scaleHexColor(background.to, factor),
  }
}

function scaleHexColor(color: string, factor: number): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)
  if (!match) return color

  const channels = match
    .slice(1)
    .map((hex) => clamp(Math.round(parseInt(hex, 16) * factor), 0, 255))
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

/**
 * 反向映射：只取 A1 `rendering` 能表达的四个字段。
 * 用于「从 profile 写回场景」或校验双向一致性；bias/normalBias 属渲染常量，不写回。
 */
export function sceneRenderingFromProfile(profile: RenderProfile): SceneRendering {
  return {
    version: SCENE_RENDERING_VERSION,
    shadows: {
      enabled: profile.shadows.enabled,
      mapSize: profile.shadows.mapSize,
    },
    ground: {
      enabled: profile.ground.enabled,
      color: profile.ground.color,
      size: profile.ground.size,
    },
  }
}

// —— GLB 降级映射（纯函数，不依赖 three） ——

export type GltfLightKind = 'directional' | 'point' | 'spot'

export interface GltfLightExport {
  kind: GltfLightKind
  color: string
  intensity: number
  position: [number, number, number]
  target?: [number, number, number]
  distance?: number
  angle?: number
  penumbra?: number
}

export interface GltfLightMapping {
  sourceId: string
  sourceKind: RenderProfileLightKind
  strategy: 'direct' | 'split-directional'
  lights: GltfLightExport[]
  note?: string
}

export interface GltfCameraMapping {
  projection: 'perspective'
  sourceProjection: RenderProfileCameraProjection
  fov: number
  near: number
  far: number
  zoom: 1
  note?: string
}

export type GltfOmittedFeature =
  | 'background'
  | 'fog'
  | 'toneMapping'
  | 'exposure'
  | 'shadows'
  | 'ground'
  | 'postProcessing'
  | 'environmentMap'
  | 'environmentIntensity'
  /** M4：灯光链接是编辑器能力，glTF 不保留。 */
  | 'lightLinks'

export interface GltfRenderProfileMapping {
  camera: GltfCameraMapping
  lights: GltfLightMapping[]
  omitted: GltfOmittedFeature[]
  notes: string[]
}

const GLTF_OMITTED: GltfOmittedFeature[] = [
  'background',
  'fog',
  'toneMapping',
  'exposure',
  'shadows',
  'ground',
  'postProcessing',
  'environmentMap',
  'environmentIntensity',
  'lightLinks',
]

const AXES: Array<[number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]

function round(value: number): number {
  return Number(value.toFixed(6))
}

function mapGltfLight(light: RenderProfileLight): GltfLightMapping {
  if (light.kind === 'directional') {
    return {
      sourceId: light.id,
      sourceKind: light.kind,
      strategy: 'direct',
      lights: [
        {
          kind: 'directional',
          color: light.color,
          intensity: light.intensity,
          position: light.position,
          target: light.target,
        },
      ],
    }
  }

  if (light.kind === 'point') {
    return {
      sourceId: light.id,
      sourceKind: light.kind,
      strategy: 'direct',
      lights: [
        {
          kind: 'point',
          color: light.color,
          intensity: light.intensity,
          position: light.position,
          ...(light.distance !== undefined ? { distance: light.distance } : {}),
        },
      ],
    }
  }

  if (light.kind === 'spot') {
    return {
      sourceId: light.id,
      sourceKind: light.kind,
      strategy: 'direct',
      lights: [
        {
          kind: 'spot',
          color: light.color,
          intensity: light.intensity,
          position: light.position,
          target: light.target,
          ...(light.distance !== undefined ? { distance: light.distance } : {}),
          ...(light.angle !== undefined ? { angle: light.angle } : {}),
          ...(light.penumbra !== undefined ? { penumbra: light.penumbra } : {}),
        },
      ],
    }
  }

  if (light.kind === 'rectArea') {
    // glTF 无面光：按面积折算强度后降级为同位置点光。
    const area = Math.max(0.05, (light.width ?? 1) * (light.height ?? 1))
    return {
      sourceId: light.id,
      sourceKind: light.kind,
      strategy: 'split-directional',
      note: 'glTF 无面光，降级为同位置点光（强度按面积折算）',
      lights: [
        {
          kind: 'point',
          color: light.color,
          intensity: round(Math.min(50, light.intensity * area)),
          position: light.position,
        },
      ],
    }
  }

  if (light.kind === 'hemisphere') {
    const half = round(light.intensity / 2)
    return {
      sourceId: light.id,
      sourceKind: light.kind,
      strategy: 'split-directional',
      note: 'glTF 无半球光，降级为天空色朝下 + 地面色朝上两盏方向光，各 50% 强度',
      lights: [
        {
          kind: 'directional',
          color: light.color,
          intensity: half,
          position: [0, 1, 0],
          target: [0, 0, 0],
        },
        {
          kind: 'directional',
          color: light.groundColor,
          intensity: half,
          position: [0, -1, 0],
          target: [0, 0, 0],
        },
      ],
    }
  }

  const sixth = round(light.intensity / 6)
  return {
    sourceId: light.id,
    sourceKind: light.kind,
    strategy: 'split-directional',
    note: 'glTF 无环境光，降级为沿 ±X/±Y/±Z 的六盏方向光，各 1/6 强度',
    lights: AXES.map((axis) => ({
      kind: 'directional' as const,
      color: light.color,
      intensity: sixth,
      position: [...axis] as [number, number, number],
      target: [0, 0, 0] as [number, number, number],
    })),
  }
}

/**
 * 正交相机在 glTF 核心中无对应表达：按「target 平面垂直视野相等」换算透视 FOV。
 * distance = |position - target|，fov = 2 * atan((1 / zoom) / distance)。
 */
function mapGltfCamera(camera: RenderProfileCamera): GltfCameraMapping {
  if (camera.projection === 'perspective') {
    return {
      projection: 'perspective',
      sourceProjection: 'perspective',
      fov: camera.fov,
      near: camera.near,
      far: camera.far,
      zoom: 1,
    }
  }

  const dx = camera.position[0] - camera.target[0]
  const dy = camera.position[1] - camera.target[1]
  const dz = camera.position[2] - camera.target[2]
  const distance = Math.max(Math.hypot(dx, dy, dz), 1e-3)
  const fov = clamp(
    (2 * Math.atan(1 / Math.max(camera.zoom, 1e-3) / distance) * 180) / Math.PI,
    1,
    120,
  )

  return {
    projection: 'perspective',
    sourceProjection: 'orthographic',
    fov: round(fov),
    near: camera.near,
    far: camera.far,
    zoom: 1,
    note: '正交相机降级为 target 处垂直视野等价的透视相机',
  }
}

/** 把 RenderProfile 映射为 GLB 可表达的部分；A3 接入真实导出时复用。 */
export function mapRenderProfileToGltf(profile: RenderProfile): GltfRenderProfileMapping {
  return {
    camera: mapGltfCamera(profile.camera),
    lights: profile.lights.map(mapGltfLight),
    omitted: [...GLTF_OMITTED],
    notes: [
      'glTF 核心不包含背景、雾、色调映射、曝光、阴影与地面，查看器需自行决定',
      '环境光/半球光使用方向光近似，亮度和方向与原场景不完全一致',
      '面光降级为点光；IES 预设已折算为聚光灯参数；灯光链接不导出',
    ],
  }
}
