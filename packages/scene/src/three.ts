import * as THREE from 'three'
import { GLTFExporter, OBJExporter, STLExporter, USDZExporter } from 'three-stdlib'
import { strToU8, zipSync } from 'fflate'

import {
  resolveTextureTransform,
  hasPhysicalMaterialParams,
  type EditableGeometry,
  type TextureChannel,
} from '@snap3d/shared'

import { createDefaultMaterial } from './defaults'
import { expandLinkedInstances } from './linked-instances'
import { createGeometryObject } from './geometry'
import {
  collectBooleanOperandIds,
  disposeEvaluatedMeshes,
  evaluateSceneMeshes,
  type ModifierIssue,
} from './modifiers'
import type { ProceduralGeometryOptions } from './procedural'
import {
  applyMaterialProjection,
  createMaterialFromParams,
  type MaterialTextures,
} from './material'
import { resolveIesLighting, resolveLightColor } from './lighting'
import { mapRenderProfileToGltf, type GltfLightExport, type RenderProfile } from './render-profile'
import { ANIMATION_LIMITS, type ModelGeometry } from './schema-v3'
import type { Scene, SceneMaterial, SceneNode } from './schema'
import { createAnimationClip, createCameraCutClip, summarizeAnimationExport } from './animation'
import { sceneHasExplode, type ExplodeExportMode } from './explode'
import {
  applyExplodePose,
  createExplodeAnimationClip,
  summarizeExplodeExport,
} from './explode-export'

export interface BuildSceneOptions {
  includeLights?: boolean
  includeCameras?: boolean
  /** 材质 id → 环境反射强度（v3 `envMapIntensity` 的渲染态）。 */
  materialEnvMapIntensity?: Record<string, number>
  /**
   * D12：模型几何解析器。编辑器/分享页/缩略图/GLB 共用同一个缓存实现，
   * 保证四端对同一 modelId + meshKey 得到相同几何；缺失时返回 null。
   */
  resolveModel?: (geometry: ModelGeometry) => Promise<THREE.BufferGeometry | null>
  /** 仅导出/渲染这些节点；祖先会自动补入以保留层级变换。undefined 表示全部。 */
  includeNodeIds?: ReadonlySet<string>
  /** 导出单位缩放：只作用于导出根 group，不改写 Scene。 */
  unitScale?: number
  /** M2：修改器求值失败时的回调；用于编辑器错误徽标与导出预检。 */
  onModifierIssue?: (issue: ModifierIssue) => void
  /** 导出时遇到修改器错误直接失败，禁止静默导出降级几何。 */
  failOnModifierIssue?: boolean
  /**
   * M4：是否真实启用 transmission（默认 true，GLB/缩略图保留物理透射）。
   * 编辑器低质量档传 false，用不透明度近似。
   */
  transmission?: boolean
}

export interface BuiltScene {
  group: THREE.Group
  dispose: () => void
  /** M2：本次构建产出的修改器错误（仍会回退到上一层几何）。 */
  issues: ModifierIssue[]
  /** M5：节点 id → three 对象；动画轨道按此绑定。 */
  objects: Map<string, THREE.Object3D>
}

/** 导出预检使用：带错误的修改器不允许静默导出。 */
export class ModifierEvaluationError extends Error {
  readonly issues: readonly ModifierIssue[]

  constructor(issues: readonly ModifierIssue[]) {
    super(`修改器求值失败（${issues.length} 项），已阻止导出`)
    this.name = 'ModifierEvaluationError'
    this.issues = issues
  }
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

async function buildMaterial(
  material: SceneMaterial,
  options: { transmission?: boolean } = {},
): Promise<THREE.MeshStandardMaterial> {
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

  const textures: MaterialTextures = {
    map,
    normalMap,
    roughnessMap,
    aoMap,
    metalnessMap,
    emissiveMap,
    alphaMap,
  }
  const built = createMaterialFromParams(material, textures, {
    transmission: options.transmission !== false,
  })
  if (map || normalMap || roughnessMap || aoMap || metalnessMap || emissiveMap || alphaMap) {
    built.needsUpdate = true
  }
  return built
}

function createLight(node: Extract<SceneNode, { type: 'light' }>): THREE.Light {
  const light = node.light
  const color = resolveLightColor(light)
  const ies = resolveIesLighting(light)

  switch (light.kind) {
    case 'ambient':
      return new THREE.AmbientLight(color, light.intensity)
    case 'hemisphere':
      return new THREE.HemisphereLight(color, '#3d4652', light.intensity)
    case 'point':
      return new THREE.PointLight(
        color,
        ies?.intensity ?? light.intensity,
        ies?.distance ?? light.distance ?? 0,
        2,
      )
    case 'spot':
      return new THREE.SpotLight(
        color,
        ies?.intensity ?? light.intensity,
        ies?.distance ?? light.distance ?? 0,
        ies?.angle ?? light.angle ?? Math.PI / 6,
        ies?.penumbra ?? light.penumbra ?? 0.3,
        2,
      )
    case 'rectArea':
      // three 的 RectAreaLight 需要 LTC 纹理且不被 glTF 支持；构建阶段（导出/缩略图）
      // 统一降级为同位置点光，强度按面积折算，导出预检会提示面光不可完整保留。
      return new THREE.PointLight(
        color,
        ies?.intensity ??
          Math.min(50, light.intensity * Math.max(0.2, (light.width ?? 1) * (light.height ?? 1))),
        0,
        2,
      )
    case 'directional':
    default:
      return new THREE.DirectionalLight(color, light.intensity)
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
  sourceScene: Scene,
  options: BuildSceneOptions = {},
): Promise<BuiltScene> {
  const scene = expandLinkedInstances(sourceScene).scene
  const includeLights = options.includeLights ?? true
  const includeCameras = options.includeCameras ?? true

  const root = new THREE.Group()
  root.name = 'Snap3D Scene'

  const objects = new Map<string, THREE.Object3D>()
  const materials = new Map<string, THREE.MeshStandardMaterial>()

  const builtMaterials = await Promise.all(
    Object.entries(scene.materials).map(async ([materialId, material]) => {
      const built = await buildMaterial(material, { transmission: options.transmission })
      // 缩略图/离屏渲染与编辑器共用同一投影着色器；GLB 仍使用烘焙后的 box UV。
      applyMaterialProjection(built, material.projection ?? 'uv', material.projectionScale ?? 1)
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

  const evaluateOptions = { resolveModel: options.resolveModel }
  const evaluatedMeshes = await evaluateSceneMeshes(
    scene as unknown as Parameters<typeof evaluateSceneMeshes>[0],
    evaluateOptions,
  )
  const issues = [...evaluatedMeshes.values()].flatMap((entry) => entry.issues)
  for (const issue of issues) options.onModifierIssue?.(issue)
  if (options.failOnModifierIssue && issues.length > 0) {
    throw new ModifierEvaluationError(issues)
  }
  const booleanOperandIds = collectBooleanOperandIds(
    scene as unknown as Parameters<typeof collectBooleanOperandIds>[0],
  )

  let fallbackMaterial: THREE.MeshStandardMaterial | null = null
  const getFallbackMaterial = async (): Promise<THREE.MeshStandardMaterial> => {
    if (!fallbackMaterial) {
      fallbackMaterial = await buildMaterial(createDefaultMaterial(), {
        transmission: options.transmission,
      })
    }
    return fallbackMaterial
  }

  const includeNodeIds = options.includeNodeIds

  for (const node of scene.nodes) {
    if (includeNodeIds && !includeNodeIds.has(node.id)) continue
    if (node.type === 'light' && !includeLights) continue
    if (node.type === 'camera' && !includeCameras) continue
    // 布尔操作数只参与求值，不进入渲染/导出结果。
    if (node.type === 'mesh' && booleanOperandIds.has(node.id)) continue

    let object: THREE.Object3D

    if (node.type === 'group') {
      object = new THREE.Group()
    } else if (node.type === 'mesh') {
      const evaluated = evaluatedMeshes.get(node.id)
      const geometry = evaluated?.geometry ?? null
      if (!geometry || !geometry.getAttribute('position')) {
        // 模型缺失/404 不应白屏或中断整次导出：用空几何占位，节点仍保留层级。
        object = new THREE.Object3D()
        object.name = node.name
        object.position.fromArray(node.transform.position as number[])
        object.quaternion.fromArray(node.transform.rotation as number[])
        object.scale.fromArray(node.transform.scale as number[])
        object.visible = false
        objects.set(node.id, object)
        continue
      }

      const slots = (node as { materialSlots?: readonly string[] }).materialSlots
      let material: THREE.Material | THREE.Material[]
      if (slots && slots.length > 0) {
        const list: THREE.Material[] = []
        for (const slotId of slots) {
          list.push(materials.get(slotId) ?? (await getFallbackMaterial()))
        }
        material = list
      } else {
        const single = node.materialId ? materials.get(node.materialId) : undefined
        material = single ?? (await getFallbackMaterial())
      }
      object = new THREE.Mesh(geometry, material)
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

  if (options.unitScale && Number.isFinite(options.unitScale) && options.unitScale > 0) {
    root.scale.setScalar(options.unitScale)
  }
  root.updateMatrixWorld(true)

  return {
    group: root,
    issues,
    objects,
    dispose: () => {
      disposeEvaluatedMeshes(evaluatedMeshes.values())
      for (const material of materials.values()) material.dispose()
      fallbackMaterial?.dispose()
    },
  }
}

export interface ExportSceneOptions extends BuildSceneOptions {
  binary?: boolean
  /** 仅导出选中节点；空数组等同全部。 */
  selectedIds?: readonly string[]
  /**
   * 单一灯光来源：传入 RenderProfile 时按 profile 导出灯光，场景灯节点不再单独导出，
   * 避免与预设灯/场景灯合并后的结果重复。profile 已包含环境预设灯 + 场景灯。
   */
  profile?: RenderProfile
  /** M5：是否把关键帧动画写入 GLB/glTF（默认 true）。 */
  includeAnimation?: boolean
  /**
   * M3：拆解导出姿态。
   * - assembly：导出装配态（进度 0）；
   * - exploded：导出拆解态（进度 1，静态）；
   * - animation：导出拆解动画（仅 GLB/glTF；视频导出逐帧播放）。
   * 未指定时 GLB/glTF 默认 animation，其余格式默认 assembly。
   */
  explodeMode?: ExplodeExportMode
}

export type SceneExportFormat = 'glb' | 'gltf' | 'obj' | 'stl' | 'usdz'

export type SceneExportWarning =
  | 'obj_mtl_textures_missing'
  | 'obj_pbr_approximated'
  | 'stl_no_materials'
  | 'triplanar_downgraded_to_box'
  | 'modifier_geometry_fallback'
  /** M4：OBJ/STL 无法表达 clearcoat/transmission/sheen 等物性。 */
  | 'physical_material_approximated'
  /** M4：灯光链接是编辑器能力，glTF/OBJ/STL 均不保留。 */
  | 'light_links_not_exported'
  /** M4：IES 预设已折算为聚光灯参数，不再是原始配光曲线。 */
  | 'ies_preset_approximated'
  /** M4：面光降级为点光近似。 */
  | 'rect_area_light_downgraded'
  /** M5：材质颜色/不透明度轨道无法写入 glTF 核心动画。 */
  | 'material_animation_not_exported'
  /** M5：相机切换被烘焙为专用相机轨迹，播放器不会切换“活动相机”。 */
  | 'camera_cuts_baked'
  /** M5：程序化动效预设不进 GLB/glTF，由播放端自行实现。 */
  | 'motion_not_exported'
  /** M5：USDZ 只承诺静态几何 + 材质。 */
  | 'usdz_animation_not_supported'
  /** M3：拆解动画轨道/关键帧超出 ANIMATION_LIMITS，将回退为静态装配姿态。 */
  | 'explode_animation_limits_exceeded'
  /** M3：当前格式不支持拆解动画。 */
  | 'explode_animation_not_supported'

export interface SceneExportOptions extends ExportSceneOptions {
  format: SceneExportFormat
  /** STL 输出二进制（默认 true）还是 ASCII。 */
  stlBinary?: boolean
}

export interface SceneExportResult {
  data: Uint8Array
  mimeType: string
  extension: SceneExportFormat
  warnings: SceneExportWarning[]
}

function selectedNodeIds(
  scene: Scene,
  ids: readonly string[] | undefined,
): Set<string> | undefined {
  if (!ids || ids.length === 0) return undefined
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))
  const selected = new Set(ids.filter((id) => byId.has(id)))
  if (selected.size === 0) return undefined

  const result = new Set<string>(selected)
  // 祖先：保留选中节点的世界变换。
  for (const id of selected) {
    let current = byId.get(id)?.parentId
    while (current) {
      result.add(current)
      current = byId.get(current)?.parentId
    }
  }
  // 后代：选中组时导出整棵子树。
  for (const node of scene.nodes) {
    let current: SceneNode | undefined = node
    while (current) {
      if (selected.has(current.id)) {
        result.add(node.id)
        break
      }
      current = current.parentId ? byId.get(current.parentId) : undefined
    }
  }
  return result
}

/**
 * 导出根 group：与 GLB 共用灯光合并规则与单位缩放。
 * 调用方负责 dispose。
 */
async function createExportGroup(
  scene: Scene,
  options: ExportSceneOptions,
  staticExplodeProgress: number | null = null,
): Promise<BuiltScene> {
  const includeLights = options.includeLights ?? true
  const profile = options.profile
  const useProfileLights = profile !== undefined && includeLights

  // profile 已合并预设与场景灯：用 includeLights=false 建树，再由 profile 统一补灯。
  const built = await buildSceneGroup(scene, {
    includeLights: useProfileLights ? false : includeLights,
    includeCameras: options.includeCameras,
    materialEnvMapIntensity: options.materialEnvMapIntensity,
    includeNodeIds: selectedNodeIds(scene, options.selectedIds),
    unitScale: options.unitScale,
    resolveModel: options.resolveModel,
    onModifierIssue: options.onModifierIssue,
    failOnModifierIssue: options.failOnModifierIssue,
    transmission: options.transmission,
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

  if (staticExplodeProgress !== null) {
    applyExplodePose(scene, built.objects, staticExplodeProgress)
  }
  built.group.updateMatrixWorld(true)
  return built
}

/** GLB/glTF 默认导出拆解动画，其它格式默认装配态。 */
function resolveExplodeExportMode(
  options: ExportSceneOptions,
  supportsAnimation: boolean,
): ExplodeExportMode {
  return options.explodeMode ?? (supportsAnimation ? 'animation' : 'assembly')
}

/** 静态导出需要写入的拆解进度；动画模式或装配态返回 null。 */
function resolveStaticExplodeProgress(
  options: ExportSceneOptions,
  supportsAnimation: boolean,
): number | null {
  const mode = resolveExplodeExportMode(options, supportsAnimation)
  return mode === 'exploded' ? 1 : null
}

/** M5-4：导出用的动画结果；GLB/glTF 共用。 */
export interface ExportAnimationBundle {
  clips: THREE.AnimationClip[]
  /** 无法写入 glTF 的材质轨道数量。 */
  materialTracks: number
  missingObjectIds: string[]
  missingCameraIds: string[]
  explodeTrackCount: number
  explodeKeyframeCount: number
  explodeExceeded: boolean
}

/**
 * 构建 GLB/glTF 的 AnimationClip 列表。
 * - 节点变换轨道按 `${uuid}.position|quaternion|scale` 绑定；
 * - cameraCuts 烘焙成挂在导出根下的专用相机轨迹（glTF 没有切换活动相机）；
 * - M3：拆解动画作为独立 clip（`Snap3D Explode`）写入，超限时回退静态姿态。
 */
export function collectExportAnimationClips(
  scene: Scene,
  built: BuiltScene,
  options: { includeAnimation?: boolean; explodeMode?: ExplodeExportMode } = {},
): ExportAnimationBundle {
  const includeSceneAnimation = options.includeAnimation !== false
  const clips: THREE.AnimationClip[] = []
  let materialTracks = 0
  let missingObjectIds: string[] = []
  let missingCameraIds: string[] = []

  const animation = includeSceneAnimation ? scene.animation : undefined
  if (animation) {
    const transform = createAnimationClip(animation, built.objects)
    if (transform.clip) clips.push(transform.clip)
    materialTracks = transform.materialTrackCount
    missingObjectIds = [...missingObjectIds, ...transform.missingObjectIds]

    const cameraNodes = new Map<string, Extract<SceneNode, { type: 'camera' }>>()
    for (const node of scene.nodes) {
      if (node.type === 'camera') cameraNodes.set(node.id, node)
    }
    const cuts = createCameraCutClip(animation, built.objects, cameraNodes, { root: built.group })
    if (cuts.clip && cuts.camera) {
      built.group.add(cuts.camera)
      built.group.updateMatrixWorld(true)
      clips.push(cuts.clip)
    }
    missingCameraIds = cuts.missingCameraIds
  }

  let explodeTrackCount = 0
  let explodeKeyframeCount = 0
  let explodeExceeded = false
  const explodeMode = options.explodeMode ?? 'animation'
  if (explodeMode === 'animation' && sceneHasExplode(scene)) {
    const explode = createExplodeAnimationClip(scene, built.objects, {
      existingAnimation: animation,
    })
    explodeTrackCount = explode.trackCount
    explodeKeyframeCount = explode.keyframeCount
    explodeExceeded = explode.exceeded
    if (explode.clip) clips.push(explode.clip)
    missingObjectIds = [...missingObjectIds, ...explode.missingObjectIds]
  }

  return {
    clips,
    materialTracks,
    missingObjectIds,
    missingCameraIds,
    explodeTrackCount,
    explodeKeyframeCount,
    explodeExceeded,
  }
}

/** 浏览器与 Node 均可运行的最小 GLB 导出。 */
export async function exportSceneToGlb(
  sourceScene: Scene,
  options: ExportSceneOptions = {},
): Promise<Uint8Array> {
  const scene = expandLinkedInstances(sourceScene).scene
  const built = await createExportGroup(scene, options, resolveStaticExplodeProgress(options, true))
  const bundle = collectExportAnimationClips(scene, built, {
    includeAnimation: options.includeAnimation,
    explodeMode: resolveExplodeExportMode(options, true),
  })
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
        {
          binary: true,
          onlyVisible: false,
          includeCustomExtensions: false,
          animations: bundle.clips,
        },
      )
    })

    return new Uint8Array(result)
  } finally {
    built.dispose()
  }
}

async function exportSceneToGltf(
  sourceScene: Scene,
  options: ExportSceneOptions,
): Promise<Uint8Array> {
  const scene = expandLinkedInstances(sourceScene).scene
  const built = await createExportGroup(scene, options, resolveStaticExplodeProgress(options, true))
  const bundle = collectExportAnimationClips(scene, built, {
    includeAnimation: options.includeAnimation,
    explodeMode: resolveExplodeExportMode(options, true),
  })
  const exporter = new GLTFExporter()
  try {
    const json = await new Promise<Record<string, unknown>>((resolve, reject) => {
      exporter.parse(
        built.group,
        (output) => {
          if (output instanceof ArrayBuffer) {
            reject(new Error('GLTFExporter 意外返回了二进制结果'))
            return
          }
          resolve(output as Record<string, unknown>)
        },
        (error) => reject(error instanceof Error ? error : new Error(String(error))),
        {
          binary: false,
          onlyVisible: false,
          includeCustomExtensions: false,
          embedImages: true,
          animations: bundle.clips,
        },
      )
    })
    return strToU8(JSON.stringify(json))
  } finally {
    built.dispose()
  }
}

function hexFractions(color: THREE.Color): string {
  return `${color.r.toFixed(4)} ${color.g.toFixed(4)} ${color.b.toFixed(4)}`
}

function sanitizeMaterialName(value: string, index: number): string {
  const normalized = value
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^\w\u4e00-\u9fa5.-]/g, '')
    .slice(0, 60)
  return normalized || `material_${index + 1}`
}

function imageSource(texture: THREE.Texture | null): string | null {
  const image = texture?.image as { src?: unknown; currentSrc?: unknown } | undefined
  const value = image?.currentSrc ?? image?.src
  return typeof value === 'string' && /^https?:\/\//i.test(value) ? value : null
}

function textureExtension(url: string, contentType: string | null): string {
  if (contentType?.includes('png')) return 'png'
  if (contentType?.includes('jpeg')) return 'jpg'
  if (contentType?.includes('webp')) return 'webp'
  const match = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url)
  return match?.[1]?.toLowerCase() ?? 'png'
}

interface ObjMaterialEntry {
  id: string
  material: THREE.MeshStandardMaterial
  textures: Array<{ channel: string; url: string; file: string }>
}

async function buildObjBundle(group: THREE.Group): Promise<{
  obj: string
  mtl: string
  textures: Record<string, Uint8Array>
  warnings: SceneExportWarning[]
}> {
  const materials = new Map<string, ObjMaterialEntry>()
  const usedNames = new Set<string>()
  let materialIndex = 0

  group.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const material of list) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue
      if (materials.has(material.uuid)) continue
      let name = sanitizeMaterialName(material.name, materialIndex)
      while (usedNames.has(name)) name = `${name}_${++materialIndex}`
      usedNames.add(name)
      materialIndex += 1
      material.name = name
      materials.set(material.uuid, { id: name, material, textures: [] })
    }
  })

  const textureFiles = new Map<string, string>()
  const textureBytes: Record<string, Uint8Array> = {}
  const warnings = new Set<SceneExportWarning>()
  const channels: Array<[string, THREE.Texture | null, string]> = []
  let textureIndex = 0

  for (const entry of materials.values()) {
    channels.length = 0
    channels.push(
      ['map_Kd', entry.material.map, 'base'],
      ['map_Bump', entry.material.normalMap, 'normal'],
      ['map_Ks', entry.material.metalnessMap, 'metalness'],
      ['map_Ns', entry.material.roughnessMap, 'roughness'],
      ['map_Ke', entry.material.emissiveMap, 'emissive'],
      ['map_d', entry.material.alphaMap, 'alpha'],
    )
    for (const [channel, texture, label] of channels) {
      const url = imageSource(texture)
      if (!texture || !url) continue
      let file = textureFiles.get(url)
      if (!file) {
        try {
          const response = await fetch(url)
          if (!response.ok) throw new Error(String(response.status))
          const bytes = new Uint8Array(await response.arrayBuffer())
          const extension = textureExtension(url, response.headers.get('content-type'))
          file = `textures/${label}_${++textureIndex}.${extension}`
          textureFiles.set(url, file)
          textureBytes[file] = bytes
        } catch {
          warnings.add('obj_mtl_textures_missing')
          continue
        }
      }
      entry.textures.push({ channel, url, file })
    }
  }

  const objText = new OBJExporter().parse(group)
  const obj = `mtllib model.mtl\n${objText}`

  const lines: string[] = []
  for (const entry of materials.values()) {
    const material = entry.material
    lines.push(`newmtl ${entry.id}`)
    lines.push(`Kd ${hexFractions(material.color)}`)
    lines.push(`Ks ${hexFractions(material.metalness ? material.color : new THREE.Color(0, 0, 0))}`)
    lines.push(`Ns ${Math.max(1, (1 - material.roughness) * 1000).toFixed(2)}`)
    lines.push(`d ${material.opacity.toFixed(4)}`)
    if (material.emissiveIntensity > 0) {
      lines.push(`Ke ${hexFractions(material.emissive)}`)
    }
    for (const texture of entry.textures) {
      lines.push(`${texture.channel} ${texture.file}`)
    }
    // OBJ/MTL 没有 metalness/roughness 的完整语义，明确提示用户。
    if (material.metalness > 0 || material.roughness < 1) warnings.add('obj_pbr_approximated')
    lines.push('')
  }

  return { obj, mtl: lines.join('\n'), textures: textureBytes, warnings: [...warnings] }
}

async function exportSceneToObjZip(
  sourceScene: Scene,
  options: ExportSceneOptions,
): Promise<{ data: Uint8Array; warnings: SceneExportWarning[] }> {
  const scene = expandLinkedInstances(sourceScene).scene
  const built = await createExportGroup(
    scene,
    options,
    resolveStaticExplodeProgress(options, false),
  )
  try {
    const bundle = await buildObjBundle(built.group)
    const entries: Record<string, Uint8Array> = {
      'model.obj': strToU8(bundle.obj),
      'model.mtl': strToU8(bundle.mtl),
      ...bundle.textures,
    }
    return { data: zipSync(entries), warnings: bundle.warnings }
  } finally {
    built.dispose()
  }
}

async function exportSceneToStl(
  sourceScene: Scene,
  options: ExportSceneOptions,
  binary: boolean,
): Promise<Uint8Array> {
  const scene = expandLinkedInstances(sourceScene).scene
  const built = await createExportGroup(
    scene,
    options,
    resolveStaticExplodeProgress(options, false),
  )
  try {
    const output = binary
      ? new STLExporter().parse(built.group, { binary: true })
      : new STLExporter().parse(built.group, { binary: false })
    if (typeof output === 'string') return strToU8(output)
    return new Uint8Array(output.buffer, output.byteOffset, output.byteLength)
  } finally {
    built.dispose()
  }
}

async function exportSceneToUsdz(
  sourceScene: Scene,
  options: ExportSceneOptions,
): Promise<Uint8Array> {
  const scene = expandLinkedInstances(sourceScene).scene
  const built = await createExportGroup(
    scene,
    options,
    resolveStaticExplodeProgress(options, false),
  )
  try {
    // USDZ 只承诺静态几何 + 材质；灯光/动画/相机不保证，预检里提示。
    return await new USDZExporter().parse(built.group)
  } finally {
    built.dispose()
  }
}

/**
 * 导出预检：返回本次导出会丢失/降级的能力。
 * - triplanar → box UV；
 * - 面光 → 点光近似；IES 预设 → 聚光灯参数；灯光链接不导出；
 * - OBJ/STL 无法表达 physical 物性；
 * - 动画：材质轨道不写 glTF、相机切换被烘焙、动效预设不导出、USDZ 不支持动画。
 */
export interface SceneExportWarningOptions {
  explodeMode?: ExplodeExportMode
}

export function sceneExportWarnings(
  sourceScene: Scene,
  format: SceneExportFormat = 'glb',
  options: SceneExportWarningOptions = {},
): SceneExportWarning[] {
  const scene = expandLinkedInstances(sourceScene).scene
  const warnings = new Set<SceneExportWarning>()
  for (const material of Object.values(scene.materials)) {
    if (material.projection === 'triplanar') warnings.add('triplanar_downgraded_to_box')
    if (hasPhysicalMaterialParams(material) && (format === 'obj' || format === 'stl')) {
      warnings.add('physical_material_approximated')
    }
  }

  for (const node of scene.nodes) {
    if (node.type !== 'light') continue
    if (node.light.kind === 'rectArea') warnings.add('rect_area_light_downgraded')
    if (node.light.ies && node.light.ies !== 'off') warnings.add('ies_preset_approximated')
    if (
      (node.light.linkNodeIds?.length ?? 0) > 0 ||
      (node.light.linkCollectionIds?.length ?? 0) > 0
    ) {
      warnings.add('light_links_not_exported')
    }
  }

  if (scene.nodes.some((node) => 'motion' in node && node.motion !== undefined)) {
    warnings.add('motion_not_exported')
  }

  const animation = scene.animation
  if (animation) {
    const summary = summarizeAnimationExport(animation)
    if (format === 'usdz') {
      warnings.add('usdz_animation_not_supported')
    } else if (format === 'glb' || format === 'gltf') {
      if (summary.materialTracks > 0) warnings.add('material_animation_not_exported')
    }
    if (summary.cameraCuts > 0) warnings.add('camera_cuts_baked')
  }

  if (sceneHasExplode(scene)) {
    const animatedFormat = format === 'glb' || format === 'gltf'
    const explodeMode = options.explodeMode ?? (animatedFormat ? 'animation' : 'assembly')
    if (explodeMode === 'animation') {
      if (!animatedFormat) {
        warnings.add('explode_animation_not_supported')
      } else {
        const summary = summarizeExplodeExport(scene)
        const existingTracks = animation?.tracks.length ?? 0
        const existingKeyframes =
          animation?.tracks.reduce((total, track) => total + track.keyframes.length, 0) ?? 0
        if (
          existingTracks + summary.tracks > ANIMATION_LIMITS.maxTracks ||
          existingKeyframes + summary.keyframes > ANIMATION_LIMITS.maxKeyframesTotal
        ) {
          warnings.add('explode_animation_limits_exceeded')
        }
      }
    }
  }

  return [...warnings]
}

/** D12.7–D12.9：按格式生成下载数据；编辑器/测试共用同一入口。 */
export async function exportSceneFile(
  scene: Scene,
  options: SceneExportOptions,
): Promise<SceneExportResult> {
  const baseWarnings = sceneExportWarnings(scene, options.format, {
    explodeMode: options.explodeMode,
  })
  if (options.format === 'glb') {
    return {
      data: await exportSceneToGlb(scene, options),
      mimeType: 'model/gltf-binary',
      extension: 'glb',
      warnings: baseWarnings,
    }
  }
  if (options.format === 'gltf') {
    return {
      data: await exportSceneToGltf(scene, options),
      mimeType: 'model/gltf+json',
      extension: 'gltf',
      warnings: baseWarnings,
    }
  }
  if (options.format === 'obj') {
    const result = await exportSceneToObjZip(scene, options)
    return {
      data: result.data,
      mimeType: 'application/zip',
      extension: 'obj',
      warnings: [...baseWarnings, ...result.warnings],
    }
  }
  if (options.format === 'usdz') {
    return {
      data: await exportSceneToUsdz(scene, options),
      mimeType: 'model/vnd.usdz+zip',
      extension: 'usdz',
      warnings: baseWarnings,
    }
  }
  const data = await exportSceneToStl(scene, options, options.stlBinary ?? true)
  return {
    data,
    mimeType: 'model/stl',
    extension: 'stl',
    warnings: [...baseWarnings, 'stl_no_materials'],
  }
}
