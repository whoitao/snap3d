import { cache } from 'react'

const SERVER_API_BASE = (
  process.env.S3D_SERVER_API_BASE_URL ||
  process.env.NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL ||
  'http://localhost:6037'
).replace(/\/+$/, '')

export interface SiteSettings {
  maintenanceEnabled: boolean
  maintenanceMessageZh: string | null
  maintenanceMessageEn: string | null
}

const DEFAULT_SETTINGS: SiteSettings = {
  maintenanceEnabled: false,
  maintenanceMessageZh: null,
  maintenanceMessageEn: null,
}

function normalizeMessage(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function normalizeSettings(value: unknown): SiteSettings {
  if (!value || typeof value !== 'object') return DEFAULT_SETTINGS
  const record = value as Record<string, unknown>
  return {
    maintenanceEnabled: record.maintenanceEnabled === true,
    maintenanceMessageZh: normalizeMessage(record.maintenanceMessageZh),
    maintenanceMessageEn: normalizeMessage(record.maintenanceMessageEn),
  }
}

/** 服务端读取公开站点配置；失败时按关闭维护处理，避免站点不可用。 */
export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  try {
    const response = await fetch(`${SERVER_API_BASE}/v1/site-settings`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return DEFAULT_SETTINGS
    const body = (await response.json()) as { code?: number; data?: unknown }
    if (body.code !== 0) return DEFAULT_SETTINGS
    return normalizeSettings(body.data)
  } catch {
    return DEFAULT_SETTINGS
  }
})

/** 仅正式环境生效；开发 / 预览环境不展示维护页（与 sharp 保持一致）。 */
export function isMaintenanceActive(settings: SiteSettings): boolean {
  if (!settings.maintenanceEnabled) return false
  if (process.env.NODE_ENV !== 'production') return false
  const vercelEnv = process.env.VERCEL_ENV
  return vercelEnv !== 'preview' && vercelEnv !== 'development'
}

/** 中文环境优先中文通知，其余语言优先英文；缺失时回退另一语言，再回退默认文案。 */
export function maintenanceMessageFor(
  settings: SiteSettings,
  locale: string,
  defaultMessage: string,
): string {
  const isZh = locale.toLowerCase().startsWith('zh')
  const preferred = isZh ? settings.maintenanceMessageZh : settings.maintenanceMessageEn
  const fallback = isZh ? settings.maintenanceMessageEn : settings.maintenanceMessageZh
  return preferred || fallback || defaultMessage
}
