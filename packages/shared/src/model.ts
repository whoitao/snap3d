import { z } from 'zod'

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

export const MODEL_UPLOAD_MAX_BYTES = 25 * 1024 * 1024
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
  projectId: z.string().uuid(),
  name: z.string().trim().min(1),
  format: modelFormatSchema,
  path: z.string().trim().min(1),
  bytes: z.number().int().positive(),
  triangleCount: z.number().int().nonnegative(),
  vertexCount: z.number().int().nonnegative(),
  meshCount: z.number().int().nonnegative(),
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

interface GltfDocument {
  asset?: { version?: unknown }
  accessors?: GltfAccessor[]
  meshes?: Array<{ primitives?: GltfPrimitive[] }>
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
