import { randomUUID } from 'node:crypto'

import {
  MODEL_EXTENSIONS,
  MODEL_MIME_TYPES,
  MODEL_STORAGE_BUCKET,
  MODEL_UPLOAD_MAX_BYTES,
  type ModelFormat,
} from '@snap3d/shared'

import { loadEnv } from './env'

/** 唯一公开桶下的路径分类前缀，用于区分封面 / 缩略图 / 纹理 / 头像。 */
export type StorageCategory = 'covers' | 'thumbnails' | 'textures' | 'avatars'

/** 后台缩略图上传允许的 MIME 与落库扩展名。 */
export const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
}
const TEST_FILE = 'healthcheck/1x1.png'

// 1×1 透明 PNG，用于验证上传与公开读取链路。
const TEST_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

type StorageConfig = {
  url: string
  serviceKey: string
  prefix: string
}

function readStorageConfig(): StorageConfig {
  loadEnv()

  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '')
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

  if (!url) throw new Error('缺少环境变量 SUPABASE_URL')
  if (!serviceKey) throw new Error('缺少环境变量 SUPABASE_SERVICE_ROLE_KEY')

  return {
    url,
    serviceKey,
    prefix: process.env.STORAGE_BUCKET?.trim() || 'snap3d',
  }
}

function authHeaders(config: StorageConfig): Record<string, string> {
  return {
    apikey: config.serviceKey,
    Authorization: `Bearer ${config.serviceKey}`,
  }
}

async function readError(response: Response): Promise<string> {
  const text = await response.text()
  return `${response.status} ${text.slice(0, 300)}`
}

async function listBuckets(
  config: StorageConfig,
): Promise<Array<{ name: string; public: boolean }>> {
  const response = await fetch(`${config.url}/storage/v1/bucket`, {
    headers: authHeaders(config),
  })

  if (!response.ok) {
    throw new Error(`读取 Storage bucket 失败：${await readError(response)}`)
  }

  return (await response.json()) as Array<{ name: string; public: boolean }>
}

async function createBucket(config: StorageConfig, name: string): Promise<void> {
  const response = await fetch(`${config.url}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      ...authHeaders(config),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: name,
      name,
      public: true,
      file_size_limit: 20 * 1024 * 1024,
      allowed_mime_types: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
    }),
  })

  if (!response.ok) {
    throw new Error(`创建 bucket ${name} 失败：${await readError(response)}`)
  }
}

async function makeBucketPublic(config: StorageConfig, name: string): Promise<void> {
  const response = await fetch(`${config.url}/storage/v1/bucket/${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: {
      ...authHeaders(config),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ public: true }),
  })

  if (!response.ok) {
    throw new Error(`更新 bucket ${name} 失败：${await readError(response)}`)
  }
}

/** 确保唯一的公开存储桶存在并为公开读，返回桶名。 */
export async function ensureStorageBuckets(prefix?: string): Promise<string[]> {
  const config = readStorageConfig()
  const name = prefix ?? config.prefix
  const existing = await listBuckets(config)
  const bucket = existing.find((item) => item.name === name)

  if (!bucket) {
    await createBucket(config, name)
  } else if (!bucket.public) {
    await makeBucketPublic(config, name)
  }

  return [name]
}

function extensionFor(contentType: string): string {
  const extension = Object.hasOwn(IMAGE_EXTENSIONS, contentType)
    ? IMAGE_EXTENSIONS[contentType]
    : undefined
  if (!extension) throw new Error(`不支持的图片类型：${contentType}`)
  return extension
}

async function putPublicImage(
  config: StorageConfig,
  bucket: string,
  path: string,
  bytes: ArrayBuffer,
  contentType: string,
): Promise<void> {
  const response = await fetch(
    `${config.url}/storage/v1/object/${encodeURIComponent(bucket)}/${path}`,
    {
      method: 'POST',
      headers: {
        ...authHeaders(config),
        'Content-Type': contentType,
        'Cache-Control': 'max-age=31536000',
        'x-upsert': 'true',
      },
      body: bytes,
    },
  )

  if (!response.ok) {
    throw new Error(`上传图片失败：${await readError(response)}`)
  }
}

/** 模型桶与图片桶分离：MIME、单文件上限和生命周期都不同。 */
function readModelStorageConfig(): StorageConfig & { bucket: string } {
  const config = readStorageConfig()
  return {
    ...config,
    bucket: process.env.MODEL_STORAGE_BUCKET?.trim() || MODEL_STORAGE_BUCKET,
  }
}

const MODEL_ALLOWED_MIME_TYPES = Object.values(MODEL_MIME_TYPES)

async function ensureBucket(
  config: StorageConfig,
  name: string,
  fileSizeLimit: number,
  allowedMimeTypes: string[],
): Promise<void> {
  const existing = await listBuckets(config)
  const bucket = existing.find((item) => item.name === name)
  if (!bucket) {
    const response = await fetch(`${config.url}/storage/v1/bucket`, {
      method: 'POST',
      headers: {
        ...authHeaders(config),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: name,
        name,
        public: true,
        file_size_limit: fileSizeLimit,
        allowed_mime_types: allowedMimeTypes,
      }),
    })
    if (!response.ok) {
      throw new Error(`创建 bucket ${name} 失败：${await readError(response)}`)
    }
    return
  }
  if (!bucket.public) {
    await makeBucketPublic(config, name)
  }
}

/** 确保模型公开桶存在；上传前由 API 调用，失败不阻塞旧图片桶。 */
export async function ensureModelStorageBucket(): Promise<string> {
  const config = readModelStorageConfig()
  await ensureBucket(config, config.bucket, MODEL_UPLOAD_MAX_BYTES, MODEL_ALLOWED_MIME_TYPES)
  return config.bucket
}

/** 上传导入模型到按项目隔离的路径：`models/projects/<projectId>/<uuid>.<ext>`。 */
export async function uploadProjectModel(
  projectId: string,
  bytes: ArrayBuffer,
  format: ModelFormat,
): Promise<{ bucket: string; path: string }> {
  if (!PROJECT_ID_PATTERN.test(projectId)) throw new Error(`非法的项目 ID：${projectId}`)
  const config = readModelStorageConfig()
  await ensureBucket(config, config.bucket, MODEL_UPLOAD_MAX_BYTES, MODEL_ALLOWED_MIME_TYPES)
  const path = `models/projects/${projectId}/${randomUUID()}.${MODEL_EXTENSIONS[format]}`
  const response = await fetch(
    `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}/${path}`,
    {
      method: 'POST',
      headers: {
        ...authHeaders(config),
        'Content-Type': MODEL_MIME_TYPES[format],
        'Cache-Control': 'max-age=31536000',
        'x-upsert': 'true',
      },
      body: bytes,
    },
  )
  if (!response.ok) {
    throw new Error(`上传模型失败：${await readError(response)}`)
  }
  return { bucket: config.bucket, path }
}

/** C1.3：素材模型复用公开模型桶，路径 `models/assets/<uuid>.<ext>` 与项目私有模型隔离。 */
export async function uploadAssetModel(
  bytes: ArrayBuffer,
  format: ModelFormat,
): Promise<{ bucket: string; path: string }> {
  const config = readModelStorageConfig()
  await ensureBucket(config, config.bucket, MODEL_UPLOAD_MAX_BYTES, MODEL_ALLOWED_MIME_TYPES)
  const path = `models/assets/${randomUUID()}.${MODEL_EXTENSIONS[format]}`
  const response = await fetch(
    `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}/${path}`,
    {
      method: 'POST',
      headers: {
        ...authHeaders(config),
        'Content-Type': MODEL_MIME_TYPES[format],
        'Cache-Control': 'max-age=31536000',
        'x-upsert': 'true',
      },
      body: bytes,
    },
  )
  if (!response.ok) {
    throw new Error(`上传材质模型失败：${await readError(response)}`)
  }
  return { bucket: config.bucket, path }
}

/** 删除模型对象；只允许 `models/` 前缀，用于上传落库失败时回滚。 */
export async function removeProjectModel(path: string): Promise<void> {
  const normalized = path.trim()
  if (!normalized.startsWith('models/') || normalized.includes('..')) {
    throw new Error(`非法的模型路径：${path}`)
  }
  const config = readModelStorageConfig()
  await removeObject(config.bucket, normalized)
}

/** 上传图片到唯一公开桶，返回 `{ bucket, 相对路径 }`（相对路径入库，渲染时再解析 URL）。 */
export async function uploadPublicImage(
  bytes: ArrayBuffer,
  contentType: string,
  category: StorageCategory = 'thumbnails',
): Promise<{ bucket: string; path: string }> {
  const extension = extensionFor(contentType)
  const config = readStorageConfig()
  const bucket = config.prefix
  const day = new Date().toISOString().slice(0, 10)
  const path = `${category}/uploads/${day}/${randomUUID()}.${extension}`

  await putPublicImage(config, bucket, path, bytes, contentType)
  return { bucket, path }
}

const PROJECT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * 项目封面上传到按项目隔离的前缀：`covers/projects/<projectId>/uploads/...`。
 * 发布失败补偿时可以凭前缀确认文件属于当前项目，避免误删他人封面。
 */
export async function uploadProjectCover(
  projectId: string,
  bytes: ArrayBuffer,
  contentType: string,
): Promise<{ bucket: string; path: string }> {
  if (!PROJECT_ID_PATTERN.test(projectId)) throw new Error(`非法的项目 ID：${projectId}`)

  const extension = extensionFor(contentType)
  const config = readStorageConfig()
  const bucket = config.prefix
  const day = new Date().toISOString().slice(0, 10)
  const path = `covers/projects/${projectId}/uploads/${day}/${randomUUID()}.${extension}`

  await putPublicImage(config, bucket, path, bytes, contentType)
  return { bucket, path }
}

/**
 * 删除指定分类目录下的公开图片，用于替换上传后清理旧文件。
 * 仅允许删除该分类前缀内的对象，避免误删其他资源。
 */
export async function removePublicImage(path: string, category: StorageCategory): Promise<void> {
  const normalized = path.trim()
  if (!normalized.startsWith(`${category}/`) || normalized.includes('..')) {
    throw new Error(`非法的图片路径：${path}`)
  }

  const config = readStorageConfig()
  await removeObject(config.prefix, normalized)
}

/** Storage 列表接口返回给清理脚本的最小对象信息。 */
export interface StorageObjectInfo {
  path: string
  createdAt: string | null
  updatedAt: string | null
  size: number | null
}

type StorageListEntry = {
  name?: unknown
  id?: unknown
  created_at?: unknown
  updated_at?: unknown
  metadata?: { size?: unknown } | null
}

const LIST_PAGE_SIZE = 100
const MAX_LIST_FOLDERS = 10_000

async function listFolder(
  config: StorageConfig,
  bucket: string,
  prefix: string,
): Promise<StorageListEntry[]> {
  const entries: StorageListEntry[] = []
  let offset = 0

  for (;;) {
    const response = await fetch(
      `${config.url}/storage/v1/object/list/${encodeURIComponent(bucket)}`,
      {
        method: 'POST',
        headers: {
          ...authHeaders(config),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prefix,
          limit: LIST_PAGE_SIZE,
          offset,
          sortBy: { column: 'name', order: 'asc' },
        }),
      },
    )

    if (!response.ok) {
      throw new Error(`读取 Storage 对象列表失败：${await readError(response)}`)
    }

    const page = (await response.json()) as StorageListEntry[]
    entries.push(...page)
    if (page.length < LIST_PAGE_SIZE) break
    offset += page.length
  }

  return entries
}

/**
 * 列出 `covers/` 下所有文件（递归展开目录），用于孤儿封面清理。
 * 只读取公开桶内的封面前缀，不暴露其他分类。
 */
export async function listCoverObjects(): Promise<StorageObjectInfo[]> {
  const config = readStorageConfig()
  const bucket = config.prefix
  const queue = ['covers']
  const files: StorageObjectInfo[] = []
  let visitedFolders = 0

  while (queue.length > 0) {
    const prefix = queue.shift()
    if (!prefix) continue

    visitedFolders += 1
    if (visitedFolders > MAX_LIST_FOLDERS) {
      throw new Error('Storage 目录层级异常，已停止扫描')
    }

    const entries = await listFolder(config, bucket, prefix)
    for (const entry of entries) {
      const name = typeof entry.name === 'string' ? entry.name.trim() : ''
      if (!name || name.includes('/') || name === '.' || name === '..') continue

      const path = `${prefix}/${name}`
      const isFolder = entry.id == null && entry.metadata == null
      if (isFolder) {
        queue.push(path)
        continue
      }

      files.push({
        path,
        createdAt: typeof entry.created_at === 'string' ? entry.created_at : null,
        updatedAt: typeof entry.updated_at === 'string' ? entry.updated_at : null,
        size:
          typeof entry.metadata?.size === 'number' && Number.isFinite(entry.metadata.size)
            ? entry.metadata.size
            : null,
      })
    }
  }

  return files
}

export async function uploadTestObject(): Promise<{ bucket: string; path: string }> {
  const config = readStorageConfig()
  const bucket = config.prefix

  const response = await fetch(
    `${config.url}/storage/v1/object/${encodeURIComponent(bucket)}/${TEST_FILE}`,
    {
      method: 'POST',
      headers: {
        ...authHeaders(config),
        'Content-Type': 'image/png',
        'Cache-Control': 'max-age=60',
        'x-upsert': 'true',
      },
      body: TEST_PNG,
    },
  )

  if (!response.ok) {
    throw new Error(`上传测试图片失败：${await readError(response)}`)
  }

  return { bucket, path: TEST_FILE }
}

export async function readPublicObject(bucket: string, path: string): Promise<Uint8Array> {
  const config = readStorageConfig()
  const response = await fetch(
    `${config.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${path}`,
  )

  if (!response.ok) {
    throw new Error(`公开读取测试图片失败：${await readError(response)}`)
  }

  return new Uint8Array(await response.arrayBuffer())
}

export async function removeObject(bucket: string, path: string): Promise<void> {
  const config = readStorageConfig()
  const response = await fetch(
    `${config.url}/storage/v1/object/${encodeURIComponent(bucket)}/${path}`,
    {
      method: 'DELETE',
      headers: authHeaders(config),
    },
  )

  if (!response.ok) {
    throw new Error(`删除测试图片失败：${await readError(response)}`)
  }
}

if (process.argv[1]?.endsWith('storage.ts')) {
  try {
    const buckets = await ensureStorageBuckets()
    console.log(`Storage bucket 就绪：${buckets.join(', ')}`)

    const { bucket, path } = await uploadTestObject()
    const bytes = await readPublicObject(bucket, path)
    if (bytes.byteLength !== TEST_PNG.byteLength) {
      throw new Error(`读取长度不一致：上传 ${TEST_PNG.byteLength}，读取 ${bytes.byteLength}`)
    }

    await removeObject(bucket, path)
    console.log(`上传 / 公开读取 / 删除验证通过：${bucket}/${path}`)
  } catch (error) {
    console.error('Storage 初始化失败：', error)
    process.exitCode = 1
  }
}
