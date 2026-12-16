/**
 * V2.1 能力开关骨架（V2.1.0）
 * ==========================
 *
 * 这些开关控制“某个能力批次是否已接入运行时”，不是用户可调的质量设置：
 * - 用户可调的质量（后处理开关/质量档、LOD 实验开关、阴影质量）属于 Scene 数据，
 *   由 schema 与 UI 显式表达，见 `schema-v3.ts` 与 Inspector；
 * - 这里只提供“默认值 + 显式覆盖”的纯函数，避免各批次各自发明环境变量名或
 *   静默打开半成品能力；除 sceneV3 外其余能力默认关闭。
 *
 * `sceneV3` 是 Q1（旧客户端兼容策略）的闸门。V2.1.1 画面能力完成后默认
 * 打开：新保存/创建统一写 v3；显式设置 `SNAP3D_FEATURE_SCENE_V3=false`
 * 可把服务端写入口径退回 v2，但已有 v3 数据仍可读取，不会被删除或改写。
 */

export const FEATURE_FLAG_NAMES = [
  'sceneV3',
  'postProcessing',
  'ibl',
  'proceduralGeometry',
  'modelImport',
  'lodExperimental',
  'modifiers',
  'uvProjection',
  'materialSlots',
  'meshEdit',
  'animation',
  'collections',
] as const

export type FeatureFlagName = (typeof FEATURE_FLAG_NAMES)[number]

export type FeatureFlagState = Readonly<Record<FeatureFlagName, boolean>>

export const DEFAULT_FEATURE_FLAGS: FeatureFlagState = Object.freeze({
  sceneV3: true,
  postProcessing: false,
  ibl: false,
  proceduralGeometry: false,
  modelImport: false,
  lodExperimental: false,
  modifiers: false,
  uvProjection: false,
  materialSlots: false,
  meshEdit: false,
  animation: false,
  collections: false,
})

export type FeatureFlagOverrides = Partial<Record<FeatureFlagName, boolean>>

/** 环境变量名与内部开关名一一对应；未设置时使用默认值（sceneV3 默认开启）。 */
export const FEATURE_FLAG_ENV_KEYS: Readonly<Record<FeatureFlagName, string>> = Object.freeze({
  sceneV3: 'SNAP3D_FEATURE_SCENE_V3',
  postProcessing: 'SNAP3D_FEATURE_POST_PROCESSING',
  ibl: 'SNAP3D_FEATURE_IBL',
  proceduralGeometry: 'SNAP3D_FEATURE_PROCEDURAL_GEOMETRY',
  modelImport: 'SNAP3D_FEATURE_MODEL_IMPORT',
  lodExperimental: 'SNAP3D_FEATURE_LOD_EXPERIMENTAL',
  modifiers: 'SNAP3D_FEATURE_MODIFIERS',
  uvProjection: 'SNAP3D_FEATURE_UV_PROJECTION',
  materialSlots: 'SNAP3D_FEATURE_MATERIAL_SLOTS',
  meshEdit: 'SNAP3D_FEATURE_MESH_EDIT',
  animation: 'SNAP3D_FEATURE_ANIMATION',
  collections: 'SNAP3D_FEATURE_COLLECTIONS',
})

const ENV_TRUE_VALUES = new Set(['1', 'true', 'on', 'yes'])
const ENV_FALSE_VALUES = new Set(['0', 'false', 'off', 'no'])

/**
 * 从环境变量解析开关。只接受明确的 true/false 写法；空值视为未设置，
 * 其他值直接报错，避免“以为打开了、实际静默关闭”的部署事故。
 */
export function resolveFeatureFlagsFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): FeatureFlagState {
  const overrides: FeatureFlagOverrides = {}

  for (const name of FEATURE_FLAG_NAMES) {
    const key = FEATURE_FLAG_ENV_KEYS[name]
    const raw = env[key]?.trim().toLowerCase()
    if (!raw) continue

    if (ENV_TRUE_VALUES.has(raw)) {
      overrides[name] = true
      continue
    }
    if (ENV_FALSE_VALUES.has(raw)) {
      overrides[name] = false
      continue
    }

    throw new Error(`${key} 只能是 true/false、1/0、on/off 或 yes/no，实际收到「${raw}」`)
  }

  return resolveFeatureFlags(overrides)
}

/**
 * 合并覆盖值。未提供的开关保持默认值（当前只有 sceneV3 默认开启）；未知键被忽略
 * （运行时数据可能来自旧配置文件）。返回新对象，不修改默认值。
 */
export function resolveFeatureFlags(overrides: FeatureFlagOverrides = {}): FeatureFlagState {
  const resolved: Record<FeatureFlagName, boolean> = { ...DEFAULT_FEATURE_FLAGS }
  for (const name of FEATURE_FLAG_NAMES) {
    const value = overrides[name]
    if (typeof value === 'boolean') resolved[name] = value
  }
  return Object.freeze(resolved)
}

export function isFeatureEnabled(state: FeatureFlagState, name: FeatureFlagName): boolean {
  return state[name] === true
}
