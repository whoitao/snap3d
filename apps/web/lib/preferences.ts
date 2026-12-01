import type { Locale } from '@snap3d/shared'

/** Web 外观偏好 Cookie；与服务端首帧和客户端切换共用。 */
export const LOCALE_COOKIE = 's3d_web_locale'
export const THEME_COOKIE = 's3d_web_theme'
export const DEFAULT_PROJECT_TYPE_COOKIE = 's3d_web_default_type'

export const PREFERENCE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_MODES: ThemeMode[] = ['light', 'dark', 'system']

/** Web 默认英文；仅当用户显式选择中文时展示中文。 */
export const DEFAULT_WEB_LOCALE: Locale = 'en-US'

export function parseLocale(value: string | null | undefined): Locale {
  const tag = value?.split(',')[0]?.split(';')[0]?.trim().toLowerCase()
  if (!tag) return DEFAULT_WEB_LOCALE

  return tag.startsWith('zh') ? 'zh-CN' : 'en-US'
}

export function parseThemeMode(value: string | null | undefined): ThemeMode {
  return THEME_MODES.find((mode) => mode === value) ?? 'system'
}

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === 'system') return prefersDark ? 'dark' : 'light'
  return mode
}

export function readClientCookie(name: string): string | null {
  if (typeof document === 'undefined') return null

  const entry = document.cookie.split('; ').find((item) => item.startsWith(`${name}=`))
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null
}

export function writeClientPreference(name: string, value: string): void {
  if (typeof document === 'undefined') return

  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${PREFERENCE_COOKIE_MAX_AGE}; SameSite=Lax`
}

export function readClientLocale(): string {
  return parseLocale(readClientCookie(LOCALE_COOKIE))
}
