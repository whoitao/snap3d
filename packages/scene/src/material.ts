import {
  MATERIAL_DEFS,
  type MaterialDefinition,
  type MaterialParams,
  type MaterialType,
} from '@snap3d/shared'
import * as THREE from 'three'

export interface MaterialTextures {
  map?: THREE.Texture | null
  normalMap?: THREE.Texture | null
  roughnessMap?: THREE.Texture | null
}

export interface MaterialRegistryEntry extends MaterialDefinition {
  create: (params: MaterialParams, textures?: MaterialTextures) => THREE.MeshStandardMaterial
}

/** scene 侧材质注册表：shared 元数据 + three 创建函数。 */
export const MATERIAL_REGISTRY = {
  standard: {
    ...MATERIAL_DEFS.standard,
    create: (params, textures = {}) =>
      new THREE.MeshStandardMaterial({
        color: params.baseColor,
        metalness: params.metalness,
        roughness: params.roughness,
        opacity: params.opacity,
        transparent: params.opacity < 1,
        emissive: params.emissive,
        emissiveIntensity: params.emissiveIntensity,
        side: THREE.DoubleSide,
        depthWrite: params.opacity >= 1,
        map: textures.map ?? null,
        normalMap: textures.normalMap ?? null,
        roughnessMap: textures.roughnessMap ?? null,
      }),
  },
} satisfies Record<MaterialType, MaterialRegistryEntry>

/**
 * 材质统一入口。贴图由调用方异步加载后注入（注册表本身保持同步、可纯函数测试）。
 */
export function createStandardMaterial(
  params: MaterialParams,
  textures: MaterialTextures = {},
): THREE.MeshStandardMaterial {
  return MATERIAL_REGISTRY.standard.create(params, textures)
}
