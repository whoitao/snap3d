import { randomUUID } from 'node:crypto'

import { loadEnv } from './env'

/** 唯一公开桶下的路径分类前缀，用于区分封面 / 缩略图 / 纹理。 */
export type StorageCategory = 'covers' | 'thumbnails' | 'textures'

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

/** 上传图片到唯一公开桶，返回 `{ bucket, 相对路径 }`（相对路径入库，渲染时再解析 URL）。 */
export async function uploadPublicImage(
  bytes: ArrayBuffer,
  contentType: string,
  category: StorageCategory = 'thumbnails',
): Promise<{ bucket: string; path: string }> {
  const extension = Object.hasOwn(IMAGE_EXTENSIONS, contentType)
    ? IMAGE_EXTENSIONS[contentType]
    : undefined
  if (!extension) throw new Error(`不支持的图片类型：${contentType}`)

  const config = readStorageConfig()
  const bucket = config.prefix
  const day = new Date().toISOString().slice(0, 10)
  const path = `${category}/uploads/${day}/${randomUUID()}.${extension}`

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
    throw new Error(`上传缩略图失败：${await readError(response)}`)
  }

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
