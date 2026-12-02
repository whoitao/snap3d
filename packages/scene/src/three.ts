import * as THREE from 'three'
import { GLTFExporter, RoundedBoxGeometry } from 'three-stdlib'

import type { PrimitiveGeometry } from '@snap3d/shared'

import { createDefaultMaterial } from './defaults'
import type { Scene, SceneMaterial, SceneNode } from './schema'

export interface BuildSceneOptions {
  includeLights?: boolean
  includeCameras?: boolean
}

export interface BuiltScene {
  group: THREE.Group
  dispose: () => void
}

export function createThreeGeometry(geometry: PrimitiveGeometry): THREE.BufferGeometry {
  return buildGeometry(geometry)
}

/**
 * 三棱柱（山墙/坡屋顶）：横截面为直角三角形，竖直面在 -X 侧，
 * 斜面从 +X 底部升到 -X 顶部，沿 Z 挤出；几何中心在包围盒中心。
 */
function createWedgeGeometry(
  width: number,
  height: number,
  depth: number,
  uvRotation = 0,
): THREE.BufferGeometry {
  const hw = width / 2
  const hh = height / 2
  const hd = depth / 2

  const positions: number[] = []
  const uvs: number[] = []

  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d)
    uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1)
  }

  const triangle = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c)
    uvs.push(0, 0, 1, 0, 0.5, 1)
  }

  // 底面（法线 -Y）
  quad([hw, -hh, hd], [-hw, -hh, hd], [-hw, -hh, -hd], [hw, -hh, -hd])
  // 左坡面（法线 -X/+Y）
  quad([-hw, -hh, hd], [0, hh, hd], [0, hh, -hd], [-hw, -hh, -hd])
  // 右坡面（法线 +X/+Y）
  quad([hw, -hh, hd], [hw, -hh, -hd], [0, hh, -hd], [0, hh, hd])
  // 后三角端面（-Z）
  triangle([-hw, -hh, -hd], [0, hh, -hd], [hw, -hh, -hd])
  // 前三角端面（+Z）
  triangle([-hw, -hh, hd], [hw, -hh, hd], [0, hh, hd])

  if (uvRotation) {
    const theta = (uvRotation * Math.PI) / 180
    const cos = Math.cos(theta)
    const sin = Math.sin(theta)
    for (let i = 0; i < uvs.length; i += 2) {
      const du = uvs[i] - 0.5
      const dv = uvs[i + 1] - 0.5
      uvs[i] = 0.5 + du * cos - dv * sin
      uvs[i + 1] = 0.5 + du * sin + dv * cos
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  return geometry
}

function buildGeometry(geometry: PrimitiveGeometry): THREE.BufferGeometry {
  switch (geometry.shape) {
    case 'box':
      return new THREE.BoxGeometry(
        geometry.params.width,
        geometry.params.height,
        geometry.params.depth,
      )
    case 'wedge':
      return createWedgeGeometry(
        geometry.params.width,
        geometry.params.height,
        geometry.params.depth,
        geometry.params.uvRotation,
      )
    case 'sphere':
      return new THREE.SphereGeometry(
        geometry.params.radius,
        geometry.params.widthSegments,
        geometry.params.heightSegments,
      )
    case 'cylinder':
      return new THREE.CylinderGeometry(
        geometry.params.radiusTop,
        geometry.params.radiusBottom,
        geometry.params.height,
        geometry.params.radialSegments,
      )
    case 'cone':
      return new THREE.ConeGeometry(
        geometry.params.radius,
        geometry.params.height,
        geometry.params.radialSegments,
      )
    case 'torus':
      return new THREE.TorusGeometry(
        geometry.params.radius,
        geometry.params.tube,
        geometry.params.radialSegments,
        geometry.params.tubularSegments,
      )
    case 'plane':
      return new THREE.PlaneGeometry(geometry.params.width, geometry.params.height)
    case 'capsule':
      return new THREE.CapsuleGeometry(
        geometry.params.radius,
        geometry.params.length,
        geometry.params.capSegments,
        geometry.params.radialSegments,
      )
    case 'roundedBox':
      return new RoundedBoxGeometry(
        geometry.params.width,
        geometry.params.height,
        geometry.params.depth,
        geometry.params.segments,
        geometry.params.radius,
      )
  }
}

const textureLoader = new THREE.TextureLoader()

async function loadTexture(
  url: string | null | undefined,
  colorSpace: THREE.ColorSpace,
): Promise<THREE.Texture | null> {
  if (!url) return null
  try {
    const texture = await textureLoader.loadAsync(url)
    texture.colorSpace = colorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    return texture
  } catch {
    return null
  }
}

async function buildMaterial(material: SceneMaterial): Promise<THREE.MeshStandardMaterial> {
  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTexture(material.map, THREE.SRGBColorSpace),
    loadTexture(material.normalMap, THREE.NoColorSpace),
    loadTexture(material.roughnessMap, THREE.NoColorSpace),
  ])
  const [repeatX, repeatY] = material.mapRepeat
  for (const texture of [map, normalMap, roughnessMap]) {
    if (texture) texture.repeat.set(repeatX, repeatY)
  }

  const built = new THREE.MeshStandardMaterial({
    color: material.baseColor,
    metalness: material.metalness,
    roughness: material.roughness,
    opacity: material.opacity,
    transparent: material.opacity < 1,
    emissive: material.emissive,
    emissiveIntensity: material.emissiveIntensity,
    side: THREE.DoubleSide,
    depthWrite: material.opacity >= 1,
  })
  if (map) built.map = map
  if (normalMap) built.normalMap = normalMap
  if (roughnessMap) built.roughnessMap = roughnessMap
  if (map || normalMap || roughnessMap) built.needsUpdate = true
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
      const geometry = buildGeometry(node.geometry)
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
}

/** 浏览器与 Node 均可运行的最小 GLB 导出。 */
export async function exportSceneToGlb(
  scene: Scene,
  options: ExportSceneOptions = {},
): Promise<Uint8Array> {
  const built = await buildSceneGroup(scene, options)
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
