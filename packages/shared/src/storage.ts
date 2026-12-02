/**
 * 存储路径工具：数据库只存相对路径（如 `textures/uploads/2026-12-02/uuid.webp`），
 * 渲染时再解析为公开 URL，便于后续迁移存储后端。
 */

export const STORAGE_PUBLIC_PATH_PREFIX = '/storage/v1/object/public/'

/**
 * 把存储相对路径解析为可访问的公开 URL。
 * 已是 http(s) 绝对地址的原样返回（兼容历史数据）；空值返回 null。
 */
export function resolveStorageUrl(
  pathOrUrl: string | null | undefined,
  baseUrl: string,
  bucket: string,
): string | null {
  if (!pathOrUrl) return null
  const trimmed = pathOrUrl.trim()
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed

  const base = baseUrl.replace(/\/+$/, '')
  const path = trimmed.replace(/^\/+/, '')
  return `${base}${STORAGE_PUBLIC_PATH_PREFIX}${encodeURIComponent(bucket)}/${path}`
}

/**
 * 把本存储的绝对公开 URL 还原为相对路径；不属于本存储的 URL 原样返回（迁移用）。
 */
export function toStorageRelativePath(url: string, baseUrl: string, bucket: string): string {
  const base = baseUrl.replace(/\/+$/, '')
  const prefix = `${base}${STORAGE_PUBLIC_PATH_PREFIX}${encodeURIComponent(bucket)}/`
  return url.startsWith(prefix) ? url.slice(prefix.length) : url
}
