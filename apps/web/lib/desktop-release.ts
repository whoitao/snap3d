export type DesktopPlatform = 'macos' | 'windows'

export interface DesktopDownload {
  platform: DesktopPlatform
  arch: string
  label: string
  url: string
  size: number
  sha256: string
}

export interface DesktopRelease {
  version: string
  pubDate: string
  notes: string
  downloads: DesktopDownload[]
  releasesUrl: string
}

const RELEASES_URL = 'https://github.com/whoitao/snap3d/releases'
const SHA256_PATTERN = /^[a-f0-9]{64}$/i

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

function parsePlatform(value: unknown): DesktopPlatform | null {
  return value === 'macos' || value === 'windows' ? value : null
}

function parseDownload(value: unknown): DesktopDownload | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const platform = parsePlatform(record.platform)
  const url = record.url
  const sha256 = typeof record.sha256 === 'string' ? record.sha256.trim() : ''
  if (!platform || !isHttpsUrl(url) || !SHA256_PATTERN.test(sha256)) return null

  const arch = typeof record.arch === 'string' ? record.arch.trim() : ''
  if (!arch) return null
  const label = typeof record.label === 'string' ? record.label.trim() : ''
  const size = typeof record.size === 'number' && Number.isFinite(record.size) ? record.size : 0

  return {
    platform,
    arch,
    label: label || `${platform}-${arch}`,
    url,
    size: Math.max(0, size),
    sha256: sha256.toLowerCase(),
  }
}

/** 解析 GitHub Release 上的 desktop.json；脏数据按条目丢弃，整体无效时返回 null。 */
export function parseDesktopRelease(input: unknown): DesktopRelease | null {
  if (!input || typeof input !== 'object') return null
  const record = input as Record<string, unknown>
  const version = typeof record.version === 'string' ? record.version.trim() : ''
  if (!version || !Array.isArray(record.downloads)) return null

  const downloads = record.downloads
    .map(parseDownload)
    .filter((item): item is DesktopDownload => item !== null)
  if (downloads.length === 0) return null

  return {
    version,
    pubDate: typeof record.pubDate === 'string' ? record.pubDate.trim() : '',
    notes: typeof record.notes === 'string' ? record.notes.trim() : '',
    downloads,
    releasesUrl: isHttpsUrl(record.releasesUrl) ? record.releasesUrl : RELEASES_URL,
  }
}

/** 依据 User-Agent 粗略判断桌面平台；移动端与未知平台返回 null。 */
export function detectDesktopPlatform(userAgent: string): DesktopPlatform | null {
  if (/iphone|ipad|ipod|android/i.test(userAgent)) return null
  if (/windows/i.test(userAgent)) return 'windows'
  if (/macintosh|mac os x/i.test(userAgent)) return 'macos'
  return null
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[unit]}`
}

export function shortSha(sha256: string): string {
  return sha256.length > 24 ? `${sha256.slice(0, 24)}…` : sha256
}

export function formatReleaseDate(iso: string, locale: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}
