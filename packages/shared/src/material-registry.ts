import { DEFAULT_MATERIAL_PARAMS, type MaterialParams } from './content'

/**
 * 材质注册表（纯数据，不依赖 three）。
 * standard = MeshStandardMaterial；physical = MeshPhysicalMaterial 参数白名单。
 * scene 层为每个类型补创建函数。
 */

export type MaterialType = 'standard' | 'physical'

export type MaterialParamValueType = 'color' | 'number' | 'texture' | 'vec2' | 'boolean' | 'enum'

export interface MaterialParamDefinition {
  key: keyof MaterialParams
  /** i18n 键后缀（如 metalness）。 */
  label: string
  valueType: MaterialParamValueType
  min?: number
  max?: number
  step?: number
  /** enum 类型可选项；side 使用 front / back / double。 */
  options?: readonly string[]
  required: boolean
  default: MaterialParams[keyof MaterialParams]
}

export interface MaterialDefinition {
  type: MaterialType
  label: string
  params: readonly MaterialParamDefinition[]
  defaults: Readonly<MaterialParams>
}

function numberParam(
  key: keyof MaterialParams,
  min: number,
  max: number,
  step: number,
  fallback: number,
): MaterialParamDefinition {
  return {
    key,
    label: key,
    valueType: 'number',
    min,
    max,
    step,
    required: true,
    default: fallback,
  }
}

function colorParam(key: keyof MaterialParams, fallback: string): MaterialParamDefinition {
  return { key, label: key, valueType: 'color', required: true, default: fallback }
}

function textureParam(
  key: 'map' | 'normalMap' | 'roughnessMap' | 'aoMap' | 'metalnessMap' | 'emissiveMap' | 'alphaMap',
): MaterialParamDefinition {
  return { key, label: key, valueType: 'texture', required: false, default: null }
}

export const MATERIAL_DEFS = {
  standard: {
    type: 'standard',
    label: 'standard',
    params: [
      colorParam('baseColor', DEFAULT_MATERIAL_PARAMS.baseColor),
      numberParam('metalness', 0, 1, 0.01, DEFAULT_MATERIAL_PARAMS.metalness),
      numberParam('roughness', 0, 1, 0.01, DEFAULT_MATERIAL_PARAMS.roughness),
      numberParam('opacity', 0, 1, 0.01, DEFAULT_MATERIAL_PARAMS.opacity),
      colorParam('emissive', DEFAULT_MATERIAL_PARAMS.emissive),
      numberParam('emissiveIntensity', 0, 20, 0.01, DEFAULT_MATERIAL_PARAMS.emissiveIntensity),
      textureParam('map'),
      textureParam('normalMap'),
      textureParam('roughnessMap'),
      textureParam('aoMap'),
      textureParam('metalnessMap'),
      textureParam('emissiveMap'),
      textureParam('alphaMap'),
      {
        key: 'mapRepeat',
        label: 'mapRepeat',
        valueType: 'vec2',
        min: 0,
        required: true,
        default: DEFAULT_MATERIAL_PARAMS.mapRepeat,
      },
      {
        key: 'normalScale',
        label: 'normalScale',
        valueType: 'vec2',
        min: -10,
        max: 10,
        step: 0.1,
        required: true,
        default: DEFAULT_MATERIAL_PARAMS.normalScale,
      },
      {
        key: 'flatShading',
        label: 'flatShading',
        valueType: 'boolean',
        required: true,
        default: DEFAULT_MATERIAL_PARAMS.flatShading,
      },
      {
        key: 'side',
        label: 'side',
        valueType: 'enum',
        options: ['front', 'back', 'double'],
        required: true,
        default: DEFAULT_MATERIAL_PARAMS.side,
      },
      numberParam('alphaTest', 0, 1, 0.01, DEFAULT_MATERIAL_PARAMS.alphaTest),
    ],
    defaults: DEFAULT_MATERIAL_PARAMS,
  },
  physical: {
    type: 'physical',
    label: 'physical',
    params: [
      colorParam('baseColor', DEFAULT_MATERIAL_PARAMS.baseColor),
      numberParam('metalness', 0, 1, 0.01, DEFAULT_MATERIAL_PARAMS.metalness),
      numberParam('roughness', 0, 1, 0.01, DEFAULT_MATERIAL_PARAMS.roughness),
      numberParam('opacity', 0, 1, 0.01, DEFAULT_MATERIAL_PARAMS.opacity),
      numberParam('clearcoat', 0, 1, 0.02, 0),
      numberParam('clearcoatRoughness', 0, 1, 0.02, 0.1),
      numberParam('transmission', 0, 1, 0.02, 0),
      numberParam('thickness', 0, 10, 0.05, 0.5),
      numberParam('ior', 1, 2.333, 0.01, 1.5),
      numberParam('sheen', 0, 1, 0.02, 0),
      numberParam('sheenRoughness', 0, 1, 0.02, 0.5),
      colorParam('sheenColor', '#ffffff'),
      numberParam('iridescence', 0, 1, 0.02, 0),
      numberParam('iridescenceIOR', 1, 2.333, 0.01, 1.3),
      numberParam('anisotropy', 0, 1, 0.02, 0),
      numberParam('anisotropyRotation', -180, 180, 5, 0),
    ],
    defaults: DEFAULT_MATERIAL_PARAMS,
  },
} satisfies Record<MaterialType, MaterialDefinition>

/**
 * M4：PC 物性参数键。渲染端据此决定 MeshPhysicalMaterial，
 * GLB 导出映射到 KHR_materials_*；不在白名单内的字段一律不生效。
 */
export const PHYSICAL_MATERIAL_KEYS = [
  'clearcoat',
  'clearcoatRoughness',
  'transmission',
  'thickness',
  'ior',
  'sheen',
  'sheenRoughness',
  'sheenColor',
  'iridescence',
  'iridescenceIOR',
  'anisotropy',
  'anisotropyRotation',
] as const

export type PhysicalMaterialKey = (typeof PHYSICAL_MATERIAL_KEYS)[number]

/** 是否声明了任一 physical 物性；用于渲染/导出选择材质类型。 */
export function hasPhysicalMaterialParams(
  params: Partial<MaterialParams> | null | undefined,
): boolean {
  if (!params) return false
  return PHYSICAL_MATERIAL_KEYS.some((key) => {
    const value = params[key]
    return typeof value === 'number' ? Number.isFinite(value) && value !== 0 : value !== undefined
  })
}

/** 实际启用的 physical 特性（按固定顺序）；UI 与导出提示共用。 */
export function activePhysicalFeatures(
  params: Partial<MaterialParams> | null | undefined,
): PhysicalMaterialKey[] {
  if (!params) return []
  return PHYSICAL_MATERIAL_KEYS.filter((key) => {
    const value = params[key]
    if (typeof value === 'number') return Number.isFinite(value) && value > 0
    return value !== undefined
  })
}

/** M4 表面预设：玻璃 / 清漆 / 织物 / 拉丝金属。 */
export interface MaterialSurfacePreset {
  key: 'glass' | 'clearcoat' | 'fabric' | 'brushed'
  label: string
  /** 覆盖到材质参数上的差量；未列出的字段保持原值。 */
  params: Partial<MaterialParams>
}

export const MATERIAL_SURFACE_PRESETS: readonly MaterialSurfacePreset[] = [
  {
    key: 'glass',
    label: 'glass',
    params: {
      baseColor: '#dbeafe',
      metalness: 0,
      roughness: 0.05,
      opacity: 1,
      transmission: 0.95,
      thickness: 0.4,
      ior: 1.5,
      clearcoat: 0.6,
      clearcoatRoughness: 0.05,
    },
  },
  {
    key: 'clearcoat',
    label: 'clearcoat',
    params: {
      baseColor: '#7f1d1d',
      metalness: 0.1,
      roughness: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    },
  },
  {
    key: 'fabric',
    label: 'fabric',
    params: {
      baseColor: '#78866b',
      metalness: 0,
      roughness: 0.92,
      sheen: 0.85,
      sheenRoughness: 0.7,
      sheenColor: '#d8e2c8',
    },
  },
  {
    key: 'brushed',
    label: 'brushed',
    params: {
      baseColor: '#b8bec6',
      metalness: 1,
      roughness: 0.32,
      anisotropy: 0.65,
      anisotropyRotation: 0,
    },
  },
]

export function getMaterialSurfacePreset(key: string): MaterialSurfacePreset | null {
  return MATERIAL_SURFACE_PRESETS.find((preset) => preset.key === key) ?? null
}

/** 把预设差量合并到参数上（纯函数）；用于 Inspector 一键应用。 */
export function applyMaterialSurfacePreset(params: MaterialParams, key: string): MaterialParams {
  const preset = getMaterialSurfacePreset(key)
  if (!preset) return { ...params }
  return { ...params, ...preset.params }
}

export function getMaterialDefinition(type: string): MaterialDefinition | null {
  return (MATERIAL_DEFS as Record<string, MaterialDefinition>)[type] ?? null
}

export function describeMaterial(type: string): MaterialDefinition | null {
  return getMaterialDefinition(type)
}
