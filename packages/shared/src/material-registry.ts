import { DEFAULT_MATERIAL_PARAMS, type MaterialParams } from './content'

/**
 * 材质注册表（纯数据，不依赖 three）。
 * 目前只有 standard（MeshStandardMaterial）一种；scene 层为每个类型补创建函数。
 */

export type MaterialType = 'standard'

export type MaterialParamValueType = 'color' | 'number' | 'texture' | 'vec2'

export interface MaterialParamDefinition {
  key: keyof MaterialParams
  /** i18n 键后缀（如 metalness）。 */
  label: string
  valueType: MaterialParamValueType
  min?: number
  max?: number
  step?: number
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

function textureParam(key: 'map' | 'normalMap' | 'roughnessMap'): MaterialParamDefinition {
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
      {
        key: 'mapRepeat',
        label: 'mapRepeat',
        valueType: 'vec2',
        min: 0,
        required: true,
        default: DEFAULT_MATERIAL_PARAMS.mapRepeat,
      },
    ],
    defaults: DEFAULT_MATERIAL_PARAMS,
  },
} satisfies Record<MaterialType, MaterialDefinition>

export function getMaterialDefinition(type: string): MaterialDefinition | null {
  return (MATERIAL_DEFS as Record<string, MaterialDefinition>)[type] ?? null
}

export function describeMaterial(type: string): MaterialDefinition | null {
  return getMaterialDefinition(type)
}
