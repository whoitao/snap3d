import * as THREE from 'three'
import { GLTFExporter } from 'three-stdlib'

import { resolveTextureTransform, type EditableGeometry, type TextureChannel } from '@snap3d/shared'

import { createDefaultMaterial } from './defaults'
import { createGeometryObject } from './geometry'
import type { ProceduralGeometryOptions } from './procedural'
import { createStandardMaterial } from './material'
import { mapRenderProfileToGltf, type GltfLightExport, type RenderProfile } from './render-profile'
import type { Scene, SceneMaterial, SceneNode } from './schema'

export interface BuildSceneOptions {
  includeLights?: boolean
  includeCameras?: boolean
  /** 材质 id → 环境反射强度（v3 `envMapIntensity` 的渲染态）。 */
  materialEnvMapIntensity?: Record<string, number>
}

export interface BuiltScene {
  group: THREE.Group
  dispose: () => void
}

export function createThreeGeometry(
  geometry: EditableGeometry,
  options: ProceduralGeometryOptions = {},
): THREE.BufferGeometry {
  return createGeometryObject(geometry, options)
}

const textureLoader = new THREE.TextureLoader()

async function loadTexture(
  material: SceneMaterial,
  channel: TextureChannel,
  colorSpace: THREE.ColorSpace,
): Promise<THREE.Texture | null> {
  const url = material[channel]
  if (!url) return null
  try {
    const texture = await textureLoader.loadAsync(url)
    const transform = resolveTextureTransform(material, channel)
    texture.colorSpace = colorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(transform.repeat[0], transform.repeat[1])
    texture.offset.set(transform.offset[0], transform.offset[1])
    texture.center.set(0.5, 0.5)
    texture.rotation = THREE.MathUtils.degToRad(transform.rotation)
    texture.needsUpdate = true
    return texture
  } catch {
    return null
  }
}

async function buildMaterial(material: SceneMaterial): Promise<THREE.MeshStandardMaterial> {
  const [map, normalMap, roughnessMap, aoMap, metalnessMap, emissiveMap, alphaMap] =
    await Promise.all([
      loadTexture(material, 'map', THREE.SRGBColorSpace),
      loadTexture(material, 'normalMap', THREE.NoColorSpace),
      loadTexture(material, 'roughnessMap', THREE.NoColorSpace),
      loadTexture(material, 'aoMap', THREE.NoColorSpace),
      loadTexture(material, 'metalnessMap', THREE.NoColorSpace),
      loadTexture(material, 'emissiveMap', THREE.SRGBColorSpace),
      loadTexture(material, 'alphaMap', THREE.NoColorSpace),
    ])

  const built = createStandardMaterial(material, {
    map,
    normalMap,
    roughnessMap,
    aoMap,
    metalnessMap,
    emissiveMap,
    alphaMap,
  })
  if (map || normalMap || roughnessMap || aoMap || metalnessMap || emissiveMap || alphaMap) {
    built.needsUpdate = true
  }
  return built
}

function createLight(node: Extract<SceneNode, { type: 'light' }>): THREE.Light {
  const light = node.light

  switch (light.kind) {
    case 'ambient':
      return new THREE.AmbientLight(light.color, light.intensity)
    case 'hemisphere':
      return new THREE.HemisphereLight(light.color, '#3d4652', light.intensity)
    case 'point':
      return new THREE.PointLight(light.color, light.intensity, light.distance ?? 0, 2)
    case 'spot':
      return new THREE.SpotLight(
        light.color,
        light.intensity,
        light.distance ?? 0,
        light.angle ?? Math.PI / 6,
        light.penumbra ?? 0.3,
        2,
      )
    case 'directional':
    default:
      return new THREE.DirectionalLight(light.color, light.intensity)
  }
}

/**
 * RenderProfile 灯光 → three 灯光：只使用 glTF 核心可表达的 directional/point/spot。
 * 半球光/环境光在 mapRenderProfileToGltf 里已被拆成多盏方向光（近似降级），
 * 导出后的明暗关系与原场景接近但不完全等价。
 */
function createGltfLight(light: GltfLightExport): THREE.Light {
  switch (light.kind) {
    case 'point':
      return new THREE.PointLight(light.color, light.intensity, light.distance ?? 0, 2)
    case 'spot':
      return new THREE.SpotLight(
        light.color,
        light.intensity,
        light.distance ?? 0,
        light.angle ?? Math.PI / 6,
        light.penumbra ?? 0.3,
        2,
      )
    case 'directional':
    default:
      return new THREE.DirectionalLight(light.color, light.intensity)
  }
}

function createCamera(node: Extract<SceneNode, { type: 'camera' }>): THREE.Camera {
  const camera = node.camera

  if (camera.kind === 'orthographic') {
    const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, camera.near, camera.far)
    orthographic.zoom = camera.zoom ?? 1
    orthographic.updateProjectionMatrix()
    return orthographic
  }

  return new THREE.PerspectiveCamera(camera.fov, 1, camera.near, camera.far)
}

/**
 * 把 Scene Schema v1 转为 three 对象树，供 GLB 导出与测试使用。
 * 渲染层使用 R3F 声明式节点，避免把 gizmo / 网格等编辑器辅助对象带入导出。
 */
export async function buildSceneGroup(
  scene: Scene,
  options: BuildSceneOptions = {},
): Promise<BuiltScene> {
  const includeLights = options.includeLights ?? true
  const includeCameras = options.includeCameras ?? true

  const root = new THREE.Group()
  root.name = 'Snap3D Scene'

  const objects = new Map<string, THREE.Object3D>()
  const materials = new Map<string, THREE.MeshStandardMaterial>()
  const geometries: THREE.BufferGeometry[] = []

  const builtMaterials = await Promise.all(
    Object.entries(scene.materials).map(async ([materialId, material]) => {
      const built = await buildMaterial(material)
      const intensity = options.materialEnvMapIntensity?.[materialId]
      if (typeof intensity === 'number' && Number.isFinite(intensity)) {
        built.envMapIntensity = Math.min(4, Math.max(0, intensity))
      }
      return [materialId, built] as const
    }),
  )
  for (const [materialId, material] of builtMaterials) {
    materials.set(materialId, material)
  }

  for (const node of scene.nodes) {
    if (node.type === 'light' && !includeLights) continue
    if (node.type === 'camera' && !includeCameras) continue

    let object: THREE.Object3D

    if (node.type === 'group') {
      object = new THREE.Group()
    } else if (node.type === 'mesh') {
      const geometry = createGeometryObject(node.geometry)
      geometries.push(geometry)
      const material = node.materialId ? materials.get(node.materialId) : undefined
      if (!material) {
        const defaultMaterial = await buildMaterial(createDefaultMaterial())
        materials.set(`fallback_${node.id}`, defaultMaterial)
        object = new THREE.Mesh(geometry, defaultMaterial)
      } else {
        object = new THREE.Mesh(geometry, material)
      }
      const mesh = object as THREE.Mesh
      mesh.castShadow = node.castShadow
      mesh.receiveShadow = node.receiveShadow
    } else if (node.type === 'light') {
      object = createLight(node)
      ;(object as THREE.Light).castShadow = node.light.castShadow
    } else {
      object = createCamera(node)
    }

    object.name = node.name
    // tuple (vec3Schema inferred) last element inferred as unknown under strict
    // cross-workspace tsc; cast to number[] keeps fromArray signature happy.
    const pos = node.transform.position as number[]
    const rot = node.transform.rotation as number[]
    const scl = node.transform.scale as number[]
    object.position.fromArray(pos)
    object.quaternion.fromArray(rot)
    object.scale.fromArray(scl)
    object.visible = node.visible

    if (
      node.type === 'light' &&
      node.light.kind !== 'ambient' &&
      node.light.kind !== 'hemisphere'
    ) {
      const target = new THREE.Object3D()
      target.name = `${node.name} target`
      target.position.fromArray(node.light.target as number[])
      root.add(target)
      ;(object as THREE.DirectionalLight | THREE.SpotLight).target = target
    }

    if (node.type === 'camera') {
      object.lookAt(new THREE.Vector3().fromArray(node.camera.target as number[]))
    }

    objects.set(node.id, object)
  }

  for (const node of scene.nodes) {
    const object = objects.get(node.id)
    if (!object) continue

    const parent = node.parentId ? objects.get(node.parentId) : null
    if (parent) parent.add(object)
    else root.add(object)
  }

  return {
    group: root,
    dispose: () => {
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials.values()) material.dispose()
    },
  }
}

export interface ExportSceneOptions extends BuildSceneOptions {
  binary?: boolean
  /**
   * 单一灯光来源：传入 RenderProfile 时按 profile 导出灯光，场景灯节点不再单独导出，
   * 避免与预设灯/场景灯合并后的结果重复。profile 已包含环境预设灯 + 场景灯。
   */
  profile?: RenderProfile
}

/** 浏览器与 Node 均可运行的最小 GLB 导出。 */
export async function exportSceneToGlb(
  scene: Scene,
  options: ExportSceneOptions = {},
): Promise<Uint8Array> {
  const includeLights = options.includeLights ?? true
  const profile = options.profile
  const useProfileLights = profile !== undefined && includeLights

  // profile 已合并预设与场景灯：用 includeLights=false 建树，再由 profile 统一补灯。
  const built = await buildSceneGroup(scene, {
    includeLights: useProfileLights ? false : includeLights,
    includeCameras: options.includeCameras,
    materialEnvMapIntensity: options.materialEnvMapIntensity,
  })

  if (useProfileLights && profile) {
    const mapping = mapRenderProfileToGltf(profile)
    for (const group of mapping.lights) {
      group.lights.forEach((light, index) => {
        const object = createGltfLight(light)
        object.name = `${group.sourceId}:${light.kind}:${index}`
        built.group.add(object)

        if (object instanceof THREE.DirectionalLight || object instanceof THREE.SpotLight) {
          // glTF 用节点旋转表达方向光朝向：让本地 -Z 指向 target，
          // 并把 target 作为灯的子节点放在 (0,0,-1)，避免 GLTFExporter 丢失朝向。
          const targetPosition = new THREE.Vector3().fromArray(light.target ?? [0, 0, 0])
          const direction = targetPosition.clone().sub(object.position).normalize()
          if (direction.lengthSq() > 0) {
            object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction)
          }
          const target = new THREE.Object3D()
          target.position.set(0, 0, -1)
          object.add(target)
          object.target = target
        }
      })
    }
  }

  const exporter = new GLTFExporter()

  try {
    const result = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        built.group,
        (output) => {
          if (output instanceof ArrayBuffer) {
            resolve(output)
            return
          }
          reject(new Error('GLTFExporter 未返回二进制 GLB'))
        },
        (error) => reject(error instanceof Error ? error : new Error(String(error))),
        { binary: true, onlyVisible: false, includeCustomExtensions: false },
      )
    })

    return new Uint8Array(result)
  } finally {
    built.dispose()
  }
}
