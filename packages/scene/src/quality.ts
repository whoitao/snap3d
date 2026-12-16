import type {
  RenderProfile,
  RenderProfilePostEffect,
  RenderProfilePostProcessing,
} from './render-profile'
import type { ShadowMapSize } from './schema'

/**
 * M4-3：渲染质量档（纯函数）
 * ==========================
 *
 * 质量档只描述“近似效果组合”，不追求路径追踪：
 * - low：SSAO 关闭、PCFSoft 阴影、环境光贡献略降；
 * - medium：SSAO 开启（16 采样）+ VSM 软阴影 + 环境 GI-lite；
 * - high：SSAO 32 采样 + 更柔阴影 + 环境 GI-lite 增强 + 透射材质真实启用。
 *
 * 后处理顺序仍由 `render-profile.ts` 固定（Bloom → SSAO → DOF → Vignette → SMAA），
 * 质量档只改参数与开关，不改变顺序。
 */

export const RENDER_QUALITY_TIERS = ['low', 'medium', 'high'] as const
export type RenderQualityTier = (typeof RENDER_QUALITY_TIERS)[number]

export interface RenderQualityPreset {
  tier: RenderQualityTier
  /** 阴影过滤类型。 */
  shadows: { type: 'pcfsoft' | 'vsm'; radius: number; mapSize: ShadowMapSize }
  /** 没有用户后处理设置时使用的基线。 */
  postProcessing: RenderProfilePostProcessing
  /** GI-lite：环境强度倍率。 */
  environmentMultiplier: number
  /** 是否真实启用 transmission（需要额外 render target）。 */
  transmission: boolean
  /** 各向异性过滤上限（0 表示使用渲染器默认）。 */
  anisotropy: number
  notes: string[]
}

const SSAO_EFFECT: RenderProfilePostEffect = {
  type: 'ssao',
  enabled: true,
  radius: 12,
  intensity: 1.4,
}

const SSAO_EFFECT_STRONG: RenderProfilePostEffect = {
  type: 'ssao',
  enabled: true,
  radius: 20,
  intensity: 1.9,
}

/** high 档的轻微泛光：让面光/金属高光有层次，不改变 base 亮度。 */
const BLOOM_EFFECT: RenderProfilePostEffect = {
  type: 'bloom',
  enabled: true,
  intensity: 0.28,
  luminanceThreshold: 0.85,
  luminanceSmoothing: 0.2,
}

const BLOOM_EFFECT_SOFT: RenderProfilePostEffect = {
  ...BLOOM_EFFECT,
  intensity: 0.16,
  luminanceThreshold: 0.9,
}

function postBaseline(
  quality: RenderQualityTier,
  effects: RenderProfilePostEffect[],
): RenderProfilePostProcessing {
  return { version: 1, enabled: effects.length > 0, quality, effects }
}

export const RENDER_QUALITY_PRESETS: Record<RenderQualityTier, RenderQualityPreset> = {
  low: {
    tier: 'low',
    shadows: { type: 'pcfsoft', radius: 1, mapSize: 1024 },
    postProcessing: postBaseline('low', []),
    environmentMultiplier: 0.85,
    transmission: false,
    anisotropy: 2,
    notes: ['SSAO/软阴影关闭，适合核显与移动端', '透射材质降级为透明度近似'],
  },
  medium: {
    tier: 'medium',
    shadows: { type: 'vsm', radius: 2, mapSize: 2048 },
    postProcessing: postBaseline('medium', [SSAO_EFFECT, BLOOM_EFFECT_SOFT]),
    environmentMultiplier: 1,
    transmission: false,
    anisotropy: 4,
    notes: ['SSAO + VSM 软阴影，接触阴影自然', '透射材质仍用透明度近似'],
  },
  high: {
    tier: 'high',
    shadows: { type: 'vsm', radius: 3, mapSize: 2048 },
    postProcessing: postBaseline('high', [SSAO_EFFECT_STRONG, BLOOM_EFFECT]),
    environmentMultiplier: 1.25,
    transmission: true,
    anisotropy: 8,
    notes: [
      'SSAO 32 采样 + 更柔阴影 + 环境 GI-lite 增强 + 轻微泛光',
      '真实启用透射材质（额外 render target）',
    ],
  },
}

export function resolveRenderQuality(tier: RenderQualityTier): RenderQualityPreset {
  return RENDER_QUALITY_PRESETS[tier] ?? RENDER_QUALITY_PRESETS.medium
}

export function isRenderQualityTier(value: unknown): value is RenderQualityTier {
  return RENDER_QUALITY_TIERS.includes(value as RenderQualityTier)
}

export interface DeviceHints {
  /** 触屏/移动 UA。 */
  mobile?: boolean
  /** navigator.hardwareConcurrency。 */
  cores?: number
  /** navigator.deviceMemory（GB）；Safari 不提供。 */
  memoryGb?: number
  /** navigator.connection.saveData。 */
  saveData?: boolean
  /** 已知低性能 GPU（软件渲染/旧核显）。 */
  softwareRenderer?: boolean
}

/**
 * 按设备能力建议质量档。纯函数，便于测试与分享页复用。
 * 规则保守：任何低配信号都直接降到 low，避免默认卡顿。
 */
export function suggestRenderQualityTier(hints: DeviceHints = {}): RenderQualityTier {
  if (hints.softwareRenderer) return 'low'
  if (hints.saveData) return 'low'
  if (hints.mobile) return 'medium'
  const cores = hints.cores ?? 8
  const memory = hints.memoryGb ?? 8
  if (cores <= 2 || memory <= 2) return 'low'
  if (cores <= 4 || memory <= 4) return 'medium'
  return 'high'
}

export interface ApplyRenderQualityOptions {
  /** 用户显式配置了后处理效果时，保留其效果链，只用质量档调采样档位。 */
  respectUserPostProcessing?: boolean
}

/**
 * 把质量档应用到 RenderProfile。
 * - 阴影类型/半径/贴图尺寸以质量档为准；
 * - 环境强度按倍率放大（GI-lite 近似）；
 * - 无用户后处理时使用质量档基线（medium/high 自动开 SSAO）；
 *   用户已开启效果时只覆盖 `quality` 采样档。
 */
export function applyRenderQuality(
  profile: RenderProfile,
  tier: RenderQualityTier,
  options: ApplyRenderQualityOptions = {},
): RenderProfile {
  const preset = resolveRenderQuality(tier)
  const userHasEffects = profile.postProcessing.enabled && profile.postProcessing.effects.length > 0

  const postProcessing: RenderProfilePostProcessing =
    options.respectUserPostProcessing !== false && userHasEffects
      ? { ...profile.postProcessing, quality: preset.postProcessing.quality }
      : {
          ...preset.postProcessing,
          effects: preset.postProcessing.effects.map((effect) => ({ ...effect })),
        }

  return {
    ...profile,
    lights: profile.lights.map((light) =>
      light.source === 'environment'
        ? {
            ...light,
            intensity: Math.min(50, Math.max(0, light.intensity * preset.environmentMultiplier)),
          }
        : light,
    ),
    shadows: {
      ...profile.shadows,
      type: preset.shadows.type,
      radius: preset.shadows.radius,
      mapSize: preset.shadows.mapSize,
    },
    environment: {
      ...profile.environment,
      environmentIntensity: Math.min(
        4,
        Math.max(0, profile.environment.environmentIntensity * preset.environmentMultiplier),
      ),
    },
    postProcessing,
    warnings: [...profile.warnings],
  }
}
