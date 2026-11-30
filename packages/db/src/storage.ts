import { randomUUID } from 'node:crypto'

import { loadEnv } from './env'

const BUCKET_SUFFIXES = ['covers', 'thumbnails', 'textures'] as const

/** 后台缩略图上传允许的 MIME 与落库扩展名。 */
export const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
}
const TEST_BUCKET_SUFFIX = 'thumbnails'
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

export function storageBucketNames(prefix: string): string[] {
  return BUCKET_SUFFIXES.map((suffix) => `${prefix}-${suffix}`)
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

/** 创建缺失的封面 / 缩略图 / 纹理桶，并确保为公开读。 */
export async function ensureStorageBuckets(prefix?: string): Promise<string[]> {
  const config = readStorageConfig()
  const names = storageBucketNames(prefix ?? config.prefix)
  const existing = await listBuckets(config)
  const existingMap = new Map(existing.map((bucket) => [bucket.name, bucket]))

  for (const name of names) {
    const bucket = existingMap.get(name)
    if (!bucket) {
      await createBucket(config, name)
      continue
    }

    if (!bucket.public) {
      await makeBucketPublic(config, name)
    }
  }

  return names
}

/** 上传缩略图到公开读的 `${prefix}-thumbnails` 桶，返回可直接入库的公开 URL。 */
export async function uploadPublicImage(
  bytes: ArrayBuffer,
  contentType: string,
): Promise<{ bucket: string; path: string; url: string }> {
  const extension = Object.hasOwn(IMAGE_EXTENSIONS, contentType)
    ? IMAGE_EXTENSIONS[contentType]
    : undefined
  if (!extension) throw new Error(`不支持的图片类型：${contentType}`)

  const config = readStorageConfig()
  const bucket = `${config.prefix}-${TEST_BUCKET_SUFFIX}`
  const day = new Date().toISOString().slice(0, 10)
  const path = `uploads/${day}/${randomUUID()}.${extension}`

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

  return {
    bucket,
    path,
    url: `${config.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${path}`,
  }
}

export async function uploadTestObject(): Promise<{ bucket: string; path: string }> {
  const config = readStorageConfig()
  const bucket = `${config.prefix}-${TEST_BUCKET_SUFFIX}`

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
