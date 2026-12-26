import { z } from 'zod'

import { assetModelManifestSchema } from './content'
import { paginationQuerySchema } from './pagination'

/**
 * D12 导入模型：格式、配额与服务端元数据。
 *
 * 模型二进制不进入 Scene JSON，也不进入数据库；这里只定义共享契约与
 * 轻量校验逻辑，供 API 上传和浏览器导入共同使用。
 */

export const MODEL_FORMATS = ['glb', 'gltf', 'obj', 'stl'] as const
export type ModelFormat = (typeof MODEL_FORMATS)[number]

export const MODEL_STATUSES = ['ready', 'missing', 'failed'] as const
export type ModelStatus = (typeof MODEL_STATUSES)[number]

/**
 * 服务端上传上限。受托管平台请求体限制约束（Vercel Function 为 4.5 MB），
 * 4 MB 为 multipart 边界与其余表单字段留出余量。
 */
export const MODEL_UPLOAD_MAX_BYTES = 4 * 1024 * 1024
/** 编辑器本地导入（FBX）上限：不经服务端上传，不受平台请求体限制。 */
export const MODEL_IMPORT_MAX_BYTES = 25 * 1024 * 1024
export const MODEL_QUOTA_MAX_FILES = 50
export const MODEL_QUOTA_MAX_BYTES = 100 * 1024 * 1024
export const MODEL_MAX_TRIANGLES = 150_000

/** 存储桶与 MIME：模型单独一个公开桶，避免和图片桶的 MIME 白名单互相拖累。 */
export const MODEL_STORAGE_BUCKET = 'project-models'

export const MODEL_MIME_TYPES: Record<ModelFormat, string> = {
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  obj: 'text/plain',
  stl: 'model/stl',
}

export const MODEL_EXTENSIONS: Record<ModelFormat, string> = {
  glb: 'glb',
  gltf: 'gltf',
  obj: 'obj',
  stl: 'stl',
}

export type ModelErrorCode =
  | 'format'
  | 'damaged'
  | 'draco'
  | 'meshopt'
  | 'ktx2'
  | 'external_resource'
  | 'animations'
  | 'skinning'
  | 'triangles'
  | 'quota'
  | 'too_large'

export class ModelValidationError extends Error {
  constructor(
    readonly code: ModelErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'ModelValidationError'
  }
}

export interface ModelFileInfo {
  triangleCount: number
  vertexCount: number
  meshCount: number
}

export const modelFormatSchema = z.enum(MODEL_FORMATS)

export const modelUsageSchema = z.strictObject({
  count: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  maxFiles: z.number().int().positive(),
  maxBytes: z.number().int().positive(),
})

export type ModelUsage = z.infer<typeof modelUsageSchema>

/** 上传/公开查询返回的模型清单；`path` 是存储相对路径，由客户端拼公开 URL。 */
export const modelManifestSchema = z.strictObject({
  id: z.string().uuid(),
  /** C1.3：公共模型素材没有所属项目；旧项目模型继续返回 projectId。 */
  projectId: z.string().uuid().nullable().default(null),
  scope: z.enum(['project', 'asset']).default('project'),
  name: z.string().trim().min(1),
  format: modelFormatSchema,
  path: z.string().trim().min(1),
  bytes: z.number().int().positive(),
  triangleCount: z.number().int().nonnegative(),
  vertexCount: z.number().int().nonnegative(),
  meshCount: z.number().int().nonnegative(),
  /** 公共模型素材的 mesh 清单；项目模型缺省。 */
  manifest: assetModelManifestSchema.optional(),
  createdAt: z.string().nullable().optional(),
})

export type ModelManifest = z.infer<typeof modelManifestSchema>

export const modelUploadResultSchema = z.strictObject({
  model: modelManifestSchema,
  usage: modelUsageSchema,
})

export type ModelUploadResult = z.infer<typeof modelUploadResultSchema>

/** 后台模型台账查询：`q` 同时匹配项目名、项目 ID、上传者邮箱与文件名。 */
export const adminModelListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  projectId: z.string().uuid().optional(),
  format: z.enum(['all', ...MODEL_FORMATS]).default('all'),
  status: z.enum(['all', ...MODEL_STATUSES]).default('all'),
})

export type AdminModelListQuery = z.infer<typeof adminModelListQuerySchema>

export const adminModelViewSchema = z.strictObject({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  projectName: z.string(),
  /** 项目未被删除时可打开后台项目详情；否则只展示历史名称。 */
  projectLocatable: z.boolean(),
  ownerId: z.string().uuid(),
  ownerEmail: z.string(),
  name: z.string(),
  format: modelFormatSchema,
  status: z.enum(MODEL_STATUSES),
  bytes: z.number().int().nonnegative(),
  triangleCount: z.number().int().nonnegative(),
  vertexCount: z.number().int().nonnegative(),
  meshCount: z.number().int().nonnegative(),
  storagePath: z.string(),
  createdAt: z.string().nullable(),
})

export type AdminModelView = z.infer<typeof adminModelViewSchema>

const EXTENSION_TO_FORMAT: Record<string, ModelFormat> = {
  glb: 'glb',
  gltf: 'gltf',
  obj: 'obj',
  stl: 'stl',
}

/** 扩展名优先；缺失时按 MIME 兜底。 */
export function detectModelFormat(fileName: string, mimeType = ''): ModelFormat | null {
  const extension = fileName.trim().toLowerCase().split('.').pop() ?? ''
  if (Object.hasOwn(EXTENSION_TO_FORMAT, extension)) {
    return EXTENSION_TO_FORMAT[extension]
  }
  const normalized = mimeType.trim().toLowerCase()
  if (normalized === 'model/gltf-binary') return 'glb'
  if (normalized === 'model/gltf+json' || normalized === 'application/json') return 'gltf'
  if (normalized === 'model/stl') return 'stl'
  if (normalized === 'text/plain') return 'obj'
  return null
}

interface GltfAccessor {
  count?: unknown
  type?: unknown
  componentType?: unknown
}

interface GltfPrimitive {
  mode?: unknown
  indices?: unknown
  attributes?: Record<string, unknown>
}

interface GltfNode {
  name?: unknown
  mesh?: unknown
  children?: unknown[]
  translation?: unknown
  rotation?: unknown
  scale?: unknown
  matrix?: unknown
}

interface GltfScene {
  nodes?: unknown[]
}

interface GltfDocument {
  asset?: { version?: unknown }
  accessors?: GltfAccessor[]
  meshes?: Array<{ name?: unknown; primitives?: GltfPrimitive[] }>
  nodes?: GltfNode[]
  scenes?: GltfScene[]
  scene?: unknown
  animations?: unknown[]
  skins?: unknown[]
  buffers?: Array<{ uri?: unknown; byteLength?: unknown }>
  images?: Array<{ uri?: unknown }>
  extensionsRequired?: unknown[]
  extensionsUsed?: unknown[]
}

function accessorCount(document: GltfDocument, index: unknown): number {
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return 0
  const accessor = document.accessors?.[index]
  const count = accessor?.count
  return typeof count === 'number' && Number.isFinite(count) && count > 0 ? count : 0
}

function readGltfDocument(json: unknown): GltfDocument {
  if (!json || typeof json !== 'object') {
    throw new ModelValidationError('damaged', 'glTF 文档不是合法 JSON 对象')
  }
  const document = json as GltfDocument
  if (!document.asset || typeof document.asset.version !== 'string') {
    throw new ModelValidationError('damaged', 'glTF 缺少 asset.version')
  }
  return document
}

const UNSUPPORTED_EXTENSIONS: Record<string, ModelErrorCode> = {
  KHR_draco_mesh_compression: 'draco',
  EXT_meshopt_compression: 'meshopt',
  KHR_texture_basisu: 'ktx2',
}

function validateGltfDocument(document: GltfDocument): ModelFileInfo {
  const required = Array.isArray(document.extensionsRequired)
    ? document.extensionsRequired.filter((value): value is string => typeof value === 'string')
    : []
  for (const extension of required) {
    const code = UNSUPPORTED_EXTENSIONS[extension]
    if (code) {
      throw new ModelValidationError(
        code,
        extension === 'KHR_draco_mesh_compression'
          ? '暂不支持 Draco 压缩模型，请导出未压缩的 GLB/glTF'
          : extension === 'KHR_texture_basisu'
            ? '暂不支持 KTX2 纹理，请改用普通 PNG/JPEG 纹理'
            : '暂不支持 Meshopt 压缩模型，请导出未压缩的 GLB/glTF',
      )
    }
  }

  if (Array.isArray(document.animations) && document.animations.length > 0) {
    throw new ModelValidationError('animations', '暂不支持带动画的模型')
  }
  if (Array.isArray(document.skins) && document.skins.length > 0) {
    throw new ModelValidationError('skinning', '暂不支持带骨骼/蒙皮的模型')
  }

  for (const buffer of document.buffers ?? []) {
    if (typeof buffer.uri === 'string' && buffer.uri.length > 0) {
      if (!buffer.uri.startsWith('data:')) {
        throw new ModelValidationError(
          'external_resource',
          '不支持引用外部 .bin 的 glTF，请使用 GLB 或内嵌资源 glTF',
        )
      }
    }
  }
  for (const image of document.images ?? []) {
    if (typeof image.uri === 'string' && image.uri.length > 0) {
      if (!image.uri.startsWith('data:')) {
        throw new ModelValidationError(
          'external_resource',
          '不支持引用外部贴图的 glTF，请使用 GLB 或内嵌资源 glTF',
        )
      }
    }
  }

  let triangleCount = 0
  let vertexCount = 0
  const meshes = Array.isArray(document.meshes) ? document.meshes : []
  for (const mesh of meshes) {
    for (const primitive of mesh.primitives ?? []) {
      const mode = typeof primitive.mode === 'number' ? primitive.mode : 4
      // 0/1 是点/线，不参与三角面预算。
      if (mode === 0 || mode === 1) continue
      const indices = accessorCount(document, primitive.indices)
      if (indices > 0) {
        triangleCount +=
          mode === 4 ? Math.floor(indices / 3) : mode === 5 ? Math.floor(indices / 3) : 0
      } else if (primitive.attributes && typeof primitive.attributes.POSITION === 'number') {
        const positions = accessorCount(document, primitive.attributes.POSITION)
        if (mode === 4) triangleCount += Math.floor(positions / 3)
        else if (mode === 5) triangleCount += Math.floor(positions / 3)
      }
      if (primitive.attributes && typeof primitive.attributes.POSITION === 'number') {
        vertexCount += accessorCount(document, primitive.attributes.POSITION)
      }
    }
  }

  return { triangleCount, vertexCount, meshCount: meshes.length }
}

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
}

function readGlbJson(bytes: Uint8Array): unknown {
  if (bytes.byteLength < 20) {
    throw new ModelValidationError('damaged', 'GLB 文件过短')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const magic = view.getUint32(0, true)
  if (magic !== 0x46546c67) {
    throw new ModelValidationError('damaged', '不是合法的 GLB 文件')
  }
  const version = view.getUint32(4, true)
  if (version !== 2) {
    throw new ModelValidationError('damaged', '仅支持 glTF 2.0 格式')
  }
  const total = view.getUint32(8, true)
  if (total > bytes.byteLength) {
    throw new ModelValidationError('damaged', 'GLB 长度字段超出文件大小')
  }
  const chunkLength = view.getUint32(12, true)
  const chunkType = view.getUint32(16, true)
  if (chunkType !== 0x4e4f534a || chunkLength <= 0 || 20 + chunkLength > bytes.byteLength) {
    throw new ModelValidationError('damaged', 'GLB 缺少 JSON 数据块')
  }
  try {
    return JSON.parse(decodeText(bytes.subarray(20, 20 + chunkLength)))
  } catch {
    throw new ModelValidationError('damaged', 'GLB JSON 数据块无法解析')
  }
}

function inspectGltf(bytes: Uint8Array): ModelFileInfo {
  let json: unknown
  try {
    json = JSON.parse(decodeText(bytes))
  } catch {
    throw new ModelValidationError('damaged', 'glTF 文件不是合法 JSON')
  }
  return validateGltfDocument(readGltfDocument(json))
}

function inspectGlb(bytes: Uint8Array): ModelFileInfo {
  return validateGltfDocument(readGltfDocument(readGlbJson(bytes)))
}

function inspectObj(bytes: Uint8Array): ModelFileInfo {
  const text = decodeText(bytes)
  if (!/^\s*v\s+/m.test(text)) {
    throw new ModelValidationError('damaged', 'OBJ 中没有顶点数据')
  }
  let triangleCount = 0
  let vertexCount = 0
  let meshCount = 0
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed.startsWith('v ')) vertexCount += 1
    else if (trimmed.startsWith('f ')) {
      const parts = trimmed.split(/\s+/).slice(1)
      if (parts.length >= 3) triangleCount += parts.length - 2
    } else if (trimmed.startsWith('g ') || trimmed.startsWith('o ')) {
      meshCount += 1
    }
  }
  if (triangleCount === 0) {
    throw new ModelValidationError('damaged', 'OBJ 中没有可用的三角面')
  }
  return { triangleCount, vertexCount, meshCount: Math.max(1, meshCount) }
}

function inspectStl(bytes: Uint8Array): ModelFileInfo {
  if (bytes.byteLength < 15) {
    throw new ModelValidationError('damaged', 'STL 文件过短')
  }
  // 二进制 STL：80 字节头 + uint32 三角面数 + 每面 50 字节。
  if (bytes.byteLength >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const count = view.getUint32(80, true)
    if (Number.isInteger(count) && count > 0 && 84 + count * 50 === bytes.byteLength) {
      return { triangleCount: count, vertexCount: count * 3, meshCount: 1 }
    }
  }
  const text = decodeText(bytes)
  if (!/solid\s/i.test(text) && !/facet\s+normal/i.test(text)) {
    throw new ModelValidationError('damaged', '不是合法的二进制或 ASCII STL')
  }
  const count = (text.match(/facet\s+normal/gi) ?? []).length
  if (count === 0) {
    throw new ModelValidationError('damaged', 'STL 中没有三角面')
  }
  return { triangleCount: count, vertexCount: count * 3, meshCount: 1 }
}

export interface ModelMeshNodeInfo {
  meshKey: string
  name: string
  position: [number, number, number]
  rotation: [number, number, number, number]
  scale: [number, number, number]
  triangleCount: number
}

export interface ModelManifestInfo extends ModelFileInfo {
  nodes: ModelMeshNodeInfo[]
}

type Mat4 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
]

const IDENTITY_MATRIX: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

function multiplyMatrix(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0)
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let value = 0
      for (let k = 0; k < 4; k += 1) value += a[k * 4 + row]! * b[col * 4 + k]!
      out[col * 4 + row] = value
    }
  }
  return out as Mat4
}

function nodeMatrix(node: GltfNode): Mat4 {
  const matrix = node.matrix
  if (Array.isArray(matrix) && matrix.length === 16 && matrix.every((v) => typeof v === 'number')) {
    return matrix as Mat4
  }
  const t =
    Array.isArray(node.translation) && node.translation.length === 3 ? node.translation : [0, 0, 0]
  const r =
    Array.isArray(node.rotation) && node.rotation.length === 4 ? node.rotation : [0, 0, 0, 1]
  const s = Array.isArray(node.scale) && node.scale.length === 3 ? node.scale : [1, 1, 1]
  const [x, y, z, w] = r.map((v) => (typeof v === 'number' ? v : 0)) as [
    number,
    number,
    number,
    number,
  ]
  const [sx, sy, sz] = s.map((v) => (typeof v === 'number' ? v : 1)) as [number, number, number]
  const xx = x * x
  const yy = y * y
  const zz = z * z
  const xy = x * y
  const xz = x * z
  const yz = y * z
  const wx = w * x
  const wy = w * y
  const wz = w * z
  return [
    (1 - 2 * (yy + zz)) * sx,
    2 * (xy + wz) * sx,
    2 * (xz - wy) * sx,
    0,
    2 * (xy - wz) * sy,
    (1 - 2 * (xx + zz)) * sy,
    2 * (yz + wx) * sy,
    0,
    2 * (xz + wy) * sz,
    2 * (yz - wx) * sz,
    (1 - 2 * (xx + yy)) * sz,
    0,
    typeof t[0] === 'number' ? t[0] : 0,
    typeof t[1] === 'number' ? t[1] : 0,
    typeof t[2] === 'number' ? t[2] : 0,
    1,
  ]
}

function decomposeMatrix(m: Mat4): Pick<ModelMeshNodeInfo, 'position' | 'rotation' | 'scale'> {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1
  const sy = Math.hypot(m[4], m[5], m[6]) || 1
  const sz = Math.hypot(m[8], m[9], m[10]) || 1
  const det =
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
    m[4] * (m[1] * m[10] - m[2] * m[9]) +
    m[8] * (m[1] * m[6] - m[2] * m[5])
  const sign = det < 0 ? -1 : 1
  const r00 = m[0] / (sx * sign)
  const r01 = m[1] / (sx * sign)
  const r02 = m[2] / (sx * sign)
  const r10 = m[4] / sy
  const r11 = m[5] / sy
  const r12 = m[6] / sy
  const r20 = m[8] / sz
  const r21 = m[9] / sz
  const r22 = m[10] / sz

  const trace = r00 + r11 + r22
  let x = 0
  let y = 0
  let z = 0
  let w = 1
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2
    w = s / 4
    x = (r21 - r12) / s
    y = (r02 - r20) / s
    z = (r10 - r01) / s
  } else if (r00 > r11 && r00 > r22) {
    const s = Math.sqrt(1 + r00 - r11 - r22) * 2
    w = (r21 - r12) / s
    x = s / 4
    y = (r01 + r10) / s
    z = (r02 + r20) / s
  } else if (r11 > r22) {
    const s = Math.sqrt(1 + r11 - r00 - r22) * 2
    w = (r02 - r20) / s
    x = (r01 + r10) / s
    y = s / 4
    z = (r12 + r21) / s
  } else {
    const s = Math.sqrt(1 + r22 - r00 - r11) * 2
    w = (r10 - r01) / s
    x = (r02 + r20) / s
    y = (r12 + r21) / s
    z = s / 4
  }
  const length = Math.hypot(x, y, z, w) || 1
  return {
    position: [m[12], m[13], m[14]],
    rotation: [x / length, y / length, z / length, w / length],
    scale: [sx * sign, sy, sz],
  }
}

function deriveServerMeshKey(base: string, used: Set<string>, index: number): string {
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

function primitiveTriangles(document: GltfDocument, primitive: GltfPrimitive): number {
  const mode = typeof primitive.mode === 'number' ? primitive.mode : 4
  if (mode !== 4 && mode !== 5) return 0
  const indices = accessorCount(document, primitive.indices)
  if (indices > 0) return Math.floor(indices / 3)
  if (primitive.attributes && typeof primitive.attributes.POSITION === 'number') {
    return Math.floor(accessorCount(document, primitive.attributes.POSITION) / 3)
  }
  return 0
}

/** 从 glTF/GLB JSON 中提取 mesh 节点（名称/世界变换/面数），与服务端统计一致。 */
export function extractGltfMeshNodes(document: GltfDocument): ModelMeshNodeInfo[] {
  const nodes = Array.isArray(document.nodes) ? document.nodes : []
  if (nodes.length === 0) return []
  const used = new Set<string>()
  const result: ModelMeshNodeInfo[] = []
  let meshIndex = 0

  const sceneIndex = typeof document.scene === 'number' && document.scene >= 0 ? document.scene : 0
  const sceneNodes = document.scenes?.[sceneIndex]?.nodes
  const rootIndices = Array.isArray(sceneNodes)
    ? sceneNodes.filter((v): v is number => typeof v === 'number')
    : nodes
        .map((_, index) => index)
        .filter(
          (index) =>
            !nodes.some((node) => Array.isArray(node.children) && node.children.includes(index)),
        )

  const visit = (index: number, parent: Mat4, visited: Set<number>): void => {
    if (visited.has(index)) return
    const node = nodes[index]
    if (!node) return
    visited.add(index)
    const world = multiplyMatrix(parent, nodeMatrix(node))
    if (typeof node.mesh === 'number') {
      const mesh = document.meshes?.[node.mesh]
      if (mesh) {
        const primitives = Array.isArray(mesh.primitives) ? mesh.primitives : []
        const baseName =
          (typeof mesh.name === 'string' && mesh.name.trim()) ||
          (typeof node.name === 'string' && node.name.trim()) ||
          `mesh_${meshIndex + 1}`
        primitives.forEach((primitive, primitiveIndex) => {
          const name = primitives.length > 1 ? `${baseName}_${primitiveIndex}` : baseName
          const meshKey = deriveServerMeshKey(name, used, meshIndex)
          const transform = decomposeMatrix(world)
          result.push({
            meshKey,
            name: name.slice(0, 120),
            position: transform.position,
            rotation: transform.rotation,
            scale: transform.scale,
            triangleCount: primitiveTriangles(document, primitive),
          })
          meshIndex += 1
        })
        if (primitives.length === 0) meshIndex += 1
      }
    }
    for (const child of Array.isArray(node.children) ? node.children : []) {
      if (typeof child === 'number') visit(child, world, visited)
    }
  }

  const visited = new Set<number>()
  for (const index of rootIndices) visit(index, IDENTITY_MATRIX, visited)
  // 场景未覆盖的游离节点也按根处理，避免 manifest 漏 mesh。
  nodes.forEach((_, index) => {
    if (!visited.has(index)) visit(index, IDENTITY_MATRIX, visited)
  })

  return result
}

/** 服务端/inspection 的完整 manifest：统计 + mesh 节点。 */
export function inspectModelManifest(bytes: Uint8Array, format: ModelFormat): ModelManifestInfo {
  const info = inspectModelBytes(bytes, format)
  if (format === 'glb' || format === 'gltf') {
    let json: unknown
    try {
      json = format === 'glb' ? readGlbJson(bytes) : JSON.parse(decodeText(bytes))
    } catch {
      json = null
    }
    if (json) {
      const document = readGltfDocument(json)
      const nodes = extractGltfMeshNodes(document)
      if (nodes.length > 0) return { ...info, nodes }
    }
  }

  return {
    ...info,
    nodes: [
      {
        meshKey: 'mesh_1',
        name: format.toUpperCase(),
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
        triangleCount: info.triangleCount,
      },
    ],
  }
}

/**
 * 服务端与客户端共用的轻量校验：识别格式、拒绝压缩/外链/动画/骨骼，
 * 并统计三角面与顶点。真正的网格解析仍由 three 的 loader 完成。
 */
export function inspectModelBytes(bytes: Uint8Array, format: ModelFormat): ModelFileInfo {
  if (bytes.byteLength === 0) {
    throw new ModelValidationError('damaged', '模型文件为空')
  }
  const info =
    format === 'glb'
      ? inspectGlb(bytes)
      : format === 'gltf'
        ? inspectGltf(bytes)
        : format === 'obj'
          ? inspectObj(bytes)
          : inspectStl(bytes)
  if (info.triangleCount > MODEL_MAX_TRIANGLES) {
    throw new ModelValidationError(
      'triangles',
      `模型三角面 ${info.triangleCount} 超过上限 ${MODEL_MAX_TRIANGLES}`,
    )
  }
  return info
}
