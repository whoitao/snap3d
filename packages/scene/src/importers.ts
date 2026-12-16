import {
  MODEL_MAX_TRIANGLES,
  MODEL_UPLOAD_MAX_BYTES,
  ModelValidationError,
  inspectModelBytes,
  type ModelErrorCode,
  type ModelFormat,
} from '@snap3d/shared'
import * as THREE from 'three'
import { FBXLoader, GLTFLoader, OBJLoader, STLLoader } from 'three-stdlib'

/**
 * D12.2：浏览器与 Node 共用的模型导入器。
 *
 * 本模块只负责“文件 → 几何模板”，不创建 Scene 节点、也不写数据库：
 * - GLB / 内嵌 glTF / OBJ / STL 四种格式；
 * - 共享校验先拒绝 Draco/Meshopt/KTX2、外部 .bin/贴图、动画与骨骼；
 * - 每个 mesh 输出世界变换、稳定 meshKey 与轻量材质摘要；
 * - 加载后的模板由编辑器缓存，按 modelId 只解析一次。
 */

export interface ImportedMaterialSummary {
  key: string
  name: string
  baseColor: string
  metalness: number
  roughness: number
  opacity: number
  emissive: string
  emissiveIntensity: number
  side: 'front' | 'back' | 'double'
}

export interface ImportedMeshTemplate {
  key: string
  name: string
  geometry: THREE.BufferGeometry
  position: [number, number, number]
  rotation: [number, number, number, number]
  scale: [number, number, number]
  materialKey: string | null
}

export type ModelImportWarning =
  | 'obj_mtl_ignored'
  | 'materials_approximated'
  /** M5：FBX 的动画/骨骼不进入 Scene，导入后是静态网格。 */
  | 'fbx_animation_ignored'

export interface ImportedModelTemplate {
  format: ModelFormat
  meshes: ImportedMeshTemplate[]
  materials: ImportedMaterialSummary[]
  triangleCount: number
  vertexCount: number
  warnings: ModelImportWarning[]
}

export type ModelImportErrorCode = ModelErrorCode | 'loader'

export class ModelImportError extends Error {
  constructor(
    readonly code: ModelImportErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'ModelImportError'
  }
}

function hexColor(value: THREE.Color | undefined): string {
  return `#${(value ?? new THREE.Color('#c9ced6')).getHexString()}`
}

function sideOf(material: THREE.Material): ImportedMaterialSummary['side'] {
  if (material.side === THREE.BackSide) return 'back'
  if (material.side === THREE.DoubleSide) return 'double'
  return 'front'
}

function summarizeMaterial(material: THREE.Material, key: string): ImportedMaterialSummary {
  const standard = material as THREE.MeshStandardMaterial
  return {
    key,
    name: material.name?.trim() || key,
    baseColor: hexColor(standard.color),
    metalness:
      typeof standard.metalness === 'number' && Number.isFinite(standard.metalness)
        ? Math.min(1, Math.max(0, standard.metalness))
        : 0.1,
    roughness:
      typeof standard.roughness === 'number' && Number.isFinite(standard.roughness)
        ? Math.min(1, Math.max(0, standard.roughness))
        : 0.6,
    opacity:
      typeof standard.opacity === 'number' && Number.isFinite(standard.opacity)
        ? Math.min(1, Math.max(0, standard.opacity))
        : 1,
    emissive: hexColor(standard.emissive),
    emissiveIntensity:
      typeof standard.emissiveIntensity === 'number' && Number.isFinite(standard.emissiveIntensity)
        ? Math.min(20, Math.max(0, standard.emissiveIntensity))
        : 0,
    side: sideOf(material),
  }
}

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'aoMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
  'envMap',
  'lightMap',
  'bumpMap',
  'displacementMap',
  'specularMap',
] as const

function disposeObjectTextures(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>()
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : []
    for (const material of materials) {
      for (const key of TEXTURE_KEYS) {
        const texture = (material as unknown as Record<string, unknown>)[key]
        if (texture instanceof THREE.Texture) textures.add(texture)
      }
    }
  })
  for (const texture of textures) texture.dispose()
}

function countGeometries(meshes: ImportedMeshTemplate[]): {
  triangleCount: number
  vertexCount: number
} {
  let triangleCount = 0
  let vertexCount = 0
  for (const mesh of meshes) {
    const geometry = mesh.geometry
    const position = geometry.getAttribute('position')
    vertexCount += position?.count ?? 0
    if (geometry.index) triangleCount += Math.floor(geometry.index.count / 3)
    else if (position) triangleCount += Math.floor(position.count / 3)
  }
  return { triangleCount, vertexCount }
}

function deriveMeshKey(base: string, used: Set<string>, index: number): string {
  const normalized = base
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^\w\u4e00-\u9fa5.-]/g, '')
    .slice(0, 100)
  const root = normalized || `mesh_${index + 1}`
  if (!used.has(root)) {
    used.add(root)
    return root
  }
  let suffix = 2
  while (used.has(`${root}#${suffix}`)) suffix += 1
  const key = `${root}#${suffix}`.slice(0, 120)
  used.add(key)
  return key
}

function extractMeshes(root: THREE.Object3D): {
  meshes: ImportedMeshTemplate[]
  materials: ImportedMaterialSummary[]
} {
  root.updateMatrixWorld(true)
  const meshes: ImportedMeshTemplate[] = []
  const materials: ImportedMaterialSummary[] = []
  const materialKeys = new Map<string, string>()
  const usedKeys = new Set<string>()
  let index = 0

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const geometry = object.geometry
    const name = object.name?.trim() || `mesh_${index + 1}`
    const key = deriveMeshKey(name, usedKeys, index)
    index += 1

    const world = object.matrixWorld.clone()
    const position = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    world.decompose(position, quaternion, scale)

    let materialKey: string | null = null
    const material = Array.isArray(object.material) ? object.material[0] : object.material
    if (material) {
      const existing = materialKeys.get(material.uuid)
      if (existing) {
        materialKey = existing
      } else {
        const generatedKey = deriveMeshKey(`mat_${material.name || index}`, usedKeys, index)
        materialKey = generatedKey
        materialKeys.set(material.uuid, generatedKey)
        materials.push(summarizeMaterial(material, generatedKey))
      }
    }

    meshes.push({
      key,
      name: name.slice(0, 120),
      geometry,
      position: [position.x, position.y, position.z],
      rotation: [quaternion.x, quaternion.y, quaternion.z, quaternion.w],
      scale: [scale.x, scale.y, scale.z],
      materialKey,
    })
  })

  return { meshes, materials }
}

function validate(bytes: Uint8Array, format: ModelFormat): void {
  try {
    inspectModelBytes(bytes, format)
  } catch (error) {
    if (error instanceof ModelValidationError) {
      throw new ModelImportError(error.code, error.message)
    }
    throw error
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function parseGltf(bytes: Uint8Array, format: 'glb' | 'gltf'): Promise<THREE.Object3D> {
  const loader = new GLTFLoader()
  const payload = format === 'glb' ? toArrayBuffer(bytes) : new TextDecoder('utf-8').decode(bytes)

  return new Promise((resolve, reject) => {
    loader.parse(
      payload,
      '',
      (gltf) => resolve(gltf.scene),
      (error) =>
        reject(
          new ModelImportError('loader', error instanceof Error ? error.message : 'glTF 解析失败'),
        ),
    )
  })
}

function parseObj(bytes: Uint8Array): THREE.Object3D {
  try {
    return new OBJLoader().parse(new TextDecoder('utf-8').decode(bytes))
  } catch (error) {
    throw new ModelImportError('loader', error instanceof Error ? error.message : 'OBJ 解析失败')
  }
}

function parseStl(bytes: Uint8Array): THREE.Object3D {
  try {
    const geometry = new STLLoader().parse(toArrayBuffer(bytes))
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.1, roughness: 0.6 }),
    )
    mesh.name = 'STL'
    return mesh
  } catch (error) {
    throw new ModelImportError('loader', error instanceof Error ? error.message : 'STL 解析失败')
  }
}

/**
 * 解析模型文件为可插入场景的模板。调用方负责在合适的时机 dispose
 * `template.meshes[*].geometry`；同一文件应只解析一次并缓存。
 */
export async function parseModelFile(
  bytes: Uint8Array,
  format: ModelFormat,
): Promise<ImportedModelTemplate> {
  validate(bytes, format)

  let root: THREE.Object3D
  if (format === 'glb' || format === 'gltf') {
    root = await parseGltf(bytes, format)
  } else if (format === 'obj') {
    root = parseObj(bytes)
  } else {
    root = parseStl(bytes)
  }

  const extracted = extractMeshes(root)
  disposeObjectTextures(root)

  if (extracted.meshes.length === 0) {
    throw new ModelImportError('damaged', '模型中没有可导入的网格')
  }

  const counts = countGeometries(extracted.meshes)
  const warnings: ModelImportWarning[] = []
  if (format === 'obj') warnings.push('obj_mtl_ignored')
  if (extracted.meshes.some((mesh) => mesh.materialKey !== null)) {
    warnings.push('materials_approximated')
  }

  return {
    format,
    meshes: extracted.meshes,
    materials: extracted.materials,
    triangleCount: counts.triangleCount,
    vertexCount: counts.vertexCount,
    warnings,
  }
}

/** 克隆模板中某个 mesh 的几何，供渲染/导出独立 dispose。 */
export function cloneTemplateGeometry(
  template: ImportedModelTemplate,
  meshKey: string,
): THREE.BufferGeometry | null {
  const mesh = template.meshes.find((item) => item.key === meshKey)
  return mesh ? mesh.geometry.clone() : null
}

/**
 * M5-5：FBX 模板。FBX 不进模型库（上传会写库），导入时直接烘成
 * `custom` 几何节点，因此这里不带 ModelFormat 的 `modelId` 语义。
 */
export interface ImportedFbxTemplate extends Omit<ImportedModelTemplate, 'format'> {
  format: 'fbx'
  /** 原文件里的动画条数；导入后丢弃，仅用于提示。 */
  animationCount: number
  skinnedMeshCount: number
}

const FBX_BINARY_MAGIC = 'Kaydara FBX Binary'
const FBX_ASCII_HEADER = /FBX \d+\.\d+\.\d+ project file/

function assertFbxBytes(bytes: Uint8Array): void {
  if (bytes.byteLength === 0) {
    throw new ModelImportError('damaged', '模型文件为空')
  }
  if (bytes.byteLength > MODEL_UPLOAD_MAX_BYTES) {
    throw new ModelImportError(
      'too_large',
      `FBX 文件超过上限 ${Math.round(MODEL_UPLOAD_MAX_BYTES / 1024 / 1024)} MB`,
    )
  }
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 64))
  if (head.startsWith(FBX_BINARY_MAGIC) || FBX_ASCII_HEADER.test(head)) return
  throw new ModelImportError('format', '不是有效的 FBX 文件（缺少 FBX 头）')
}

/**
 * 解析 FBX 为静态网格模板。
 *
 * - 浏览器与 Node 共用 `FBXLoader`（二进制与 ASCII 均可）；
 * - 动画/骨骼不进入 Scene：只取当前姿态的静态网格，并在 warnings 中提示；
 * - 三角面上限与其它导入格式一致；超过上限直接报错，避免撑爆 Scene JSON。
 */
export async function parseFbxFile(bytes: Uint8Array): Promise<ImportedFbxTemplate> {
  assertFbxBytes(bytes)

  let root: THREE.Group
  try {
    root = new FBXLoader().parse(toArrayBuffer(bytes), '')
  } catch (error) {
    throw new ModelImportError('loader', error instanceof Error ? error.message : 'FBX 解析失败')
  }

  let skinnedMeshCount = 0
  root.traverse((object) => {
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshCount += 1
  })
  const animationCount = root.animations?.length ?? 0

  const extracted = extractMeshes(root)
  disposeObjectTextures(root)

  if (extracted.meshes.length === 0) {
    throw new ModelImportError('damaged', '模型中没有可导入的网格')
  }

  const counts = countGeometries(extracted.meshes)
  if (counts.triangleCount > MODEL_MAX_TRIANGLES) {
    throw new ModelImportError(
      'triangles',
      `模型三角面 ${counts.triangleCount} 超过上限 ${MODEL_MAX_TRIANGLES}`,
    )
  }

  const warnings: ModelImportWarning[] = []
  if (extracted.meshes.some((mesh) => mesh.materialKey !== null)) {
    warnings.push('materials_approximated')
  }
  if (animationCount > 0 || skinnedMeshCount > 0) warnings.push('fbx_animation_ignored')

  return {
    format: 'fbx',
    meshes: extracted.meshes,
    materials: extracted.materials,
    triangleCount: counts.triangleCount,
    vertexCount: counts.vertexCount,
    warnings,
    animationCount,
    skinnedMeshCount,
  }
}
