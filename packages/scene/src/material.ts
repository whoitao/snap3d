import {
  MATERIAL_DEFS,
  hasPhysicalMaterialParams,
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
  create: (
    params: MaterialParams,
    textures?: MaterialTextures,
  ) => THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial
}

/** scene 侧材质注册表：shared 元数据 + three 创建函数。 */
export const MATERIAL_REGISTRY = {
  standard: {
    ...MATERIAL_DEFS.standard,
    create: (params, textures = {}) => {
      const transparent =
        params.opacity < 1 || (Boolean(textures.alphaMap) && params.alphaTest <= 0)

      return new THREE.MeshStandardMaterial({
        ...baseMaterialProps(params, textures),
        opacity: params.opacity,
        transparent,
        depthWrite: !transparent,
      })
    },
  },
  physical: {
    ...MATERIAL_DEFS.physical,
    // 注册表保持同步；transmission 由 createPhysicalMaterial 的 options 控制。
    create: (params, textures = {}) => createPhysicalMaterial(params, textures),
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

export interface PhysicalMaterialOptions {
  /**
   * 是否真实启用 transmission（需要额外 render target，只在 high 档开启）。
   * false 时用不透明度近似，并在材质上记录 `userData.transmissionApproximated`
   * 供导出预检/UI 提示。
   */
  transmission?: boolean
}

function baseMaterialProps(params: MaterialParams, textures: MaterialTextures) {
  return {
    color: params.baseColor,
    metalness: params.metalness,
    roughness: params.roughness,
    emissive: params.emissive,
    emissiveIntensity: params.emissiveIntensity,
    side: resolveSide(params.side),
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
  }
}

/**
 * M4-1：MeshPhysicalMaterial 白名单参数 → three 材质。
 * 只读取白名单字段，未知字段不会进入着色器。
 */
export function createPhysicalMaterial(
  params: MaterialParams,
  textures: MaterialTextures = {},
  options: PhysicalMaterialOptions = {},
): THREE.MeshPhysicalMaterial {
  const transmissionEnabled = options.transmission !== false
  const transmission = transmissionEnabled ? (params.transmission ?? 0) : 0
  const hasAlphaMap = Boolean(textures.alphaMap)
  const approximated = (params.transmission ?? 0) > 0 && !transmissionEnabled

  // 低质量档近似：用不透明度表现玻璃，避免额外 render target。
  const approximatedOpacity = approximated
    ? Math.min(params.opacity, 1 - Math.min(0.9, (params.transmission ?? 0) * 0.75))
    : params.opacity
  const transparent =
    approximatedOpacity < 1 || (hasAlphaMap && params.alphaTest <= 0) || transmission > 0

  const material = new THREE.MeshPhysicalMaterial({
    ...baseMaterialProps(params, textures),
    opacity: approximatedOpacity,
    transparent,
    depthWrite: !transparent,
    clearcoat: params.clearcoat ?? 0,
    clearcoatRoughness: params.clearcoatRoughness ?? 0,
    transmission,
    thickness: params.thickness ?? 0,
    ior: params.ior ?? 1.5,
    sheen: params.sheen ?? 0,
    sheenRoughness: params.sheenRoughness ?? 0.5,
    sheenColor: params.sheenColor ?? '#ffffff',
    iridescence: params.iridescence ?? 0,
    iridescenceIOR: params.iridescenceIOR ?? 1.3,
    anisotropy: params.anisotropy ?? 0,
    anisotropyRotation: THREE.MathUtils.degToRad(params.anisotropyRotation ?? 0),
  })
  material.userData.transmissionApproximated = approximated
  return material
}

/** 按参数自动选择 standard / physical；返回类型统一为 three Material。 */
export function createMaterialFromParams(
  params: MaterialParams,
  textures: MaterialTextures = {},
  options: PhysicalMaterialOptions = {},
): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
  return hasPhysicalMaterialParams(params)
    ? createPhysicalMaterial(params, textures, options)
    : createStandardMaterial(params, textures)
}

/**
 * M2：把材质的 UV 投影方式注入 MeshStandardMaterial。
 *
 * - box：几何构建阶段已经生成 box UV，这里无需改 shader；
 * - triplanar：在片元着色器里按世界法线混合三个平面采样，避免接缝。
 *
 * 三平面只影响编辑器/分享页；GLB 导出会降级为 box UV 并给出警告。
 * 同一个函数由 editor-canvas 与 MeshMaterialView 共用，禁止各自复制 shader。
 */
export function applyMaterialProjection(
  material: THREE.MeshStandardMaterial,
  projection: 'uv' | 'box' | 'triplanar' | undefined,
  scale = 1,
): void {
  const mode = projection ?? 'uv'
  const key = `${mode}:${scale}`
  const current = (material.userData.projectionKey as string | undefined) ?? ''
  if (current === key) return
  material.userData.projectionKey = key

  if (mode !== 'triplanar') {
    material.onBeforeCompile = () => {}
    material.needsUpdate = true
    return
  }

  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTriplanarScale = { value: safeScale }
    shader.vertexShader = `
varying vec3 vTriplanarPosition;
varying vec3 vTriplanarNormal;
${shader.vertexShader}
`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vTriplanarPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
vTriplanarNormal = normalize(mat3(modelMatrix) * normal);`,
    )

    shader.fragmentShader = `
varying vec3 vTriplanarPosition;
varying vec3 vTriplanarNormal;
uniform float uTriplanarScale;
${shader.fragmentShader}
`.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
  vec3 triBlend = abs(normalize(vTriplanarNormal));
  triBlend = pow(triBlend, vec3(4.0));
  triBlend /= max(triBlend.x + triBlend.y + triBlend.z, 0.0001);
  vec3 triPos = vTriplanarPosition / max(uTriplanarScale, 0.0001);
  vec4 triX = texture2D(map, triPos.yz) * triBlend.x;
  vec4 triY = texture2D(map, triPos.xz) * triBlend.y;
  vec4 triZ = texture2D(map, triPos.xy) * triBlend.z;
  diffuseColor *= triX + triY + triZ;
#endif`,
    )
  }
  material.needsUpdate = true
}
