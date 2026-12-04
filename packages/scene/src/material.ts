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
  aoMap?: THREE.Texture | null
  metalnessMap?: THREE.Texture | null
  emissiveMap?: THREE.Texture | null
  alphaMap?: THREE.Texture | null
}

function resolveSide(side: MaterialParams['side']): THREE.Side {
  if (side === 'front') return THREE.FrontSide
  if (side === 'back') return THREE.BackSide
  return THREE.DoubleSide
}

export interface MaterialRegistryEntry extends MaterialDefinition {
  create: (params: MaterialParams, textures?: MaterialTextures) => THREE.MeshStandardMaterial
}

/** scene 侧材质注册表：shared 元数据 + three 创建函数。 */
export const MATERIAL_REGISTRY = {
  standard: {
    ...MATERIAL_DEFS.standard,
    create: (params, textures = {}) => {
      const transparent =
        params.opacity < 1 || (Boolean(textures.alphaMap) && params.alphaTest <= 0)

      return new THREE.MeshStandardMaterial({
        color: params.baseColor,
        metalness: params.metalness,
        roughness: params.roughness,
        opacity: params.opacity,
        transparent,
        emissive: params.emissive,
        emissiveIntensity: params.emissiveIntensity,
        side: resolveSide(params.side),
        depthWrite: !transparent,
        flatShading: params.flatShading,
        alphaTest: params.alphaTest,
        map: textures.map ?? null,
        normalMap: textures.normalMap ?? null,
        normalScale: new THREE.Vector2(params.normalScale[0], params.normalScale[1]),
        roughnessMap: textures.roughnessMap ?? null,
        aoMap: textures.aoMap ?? null,
        metalnessMap: textures.metalnessMap ?? null,
        emissiveMap: textures.emissiveMap ?? null,
        alphaMap: textures.alphaMap ?? null,
      })
    },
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
