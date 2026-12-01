import { DEFAULT_LOCALE } from '@snap3d/shared'

/** 外观偏好的 Cookie 名；服务端首帧与客户端切换共用。 */
export const LOCALE_COOKIE = 's3d_admin_locale'
export const THEME_COOKIE = 's3d_admin_theme'

export const PREFERENCE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_MODES: ThemeMode[] = ['light', 'dark', 'system']

/** 允许保存语言表中的任意语言代码；界面文案由消息表回退。 */
export function parseLocale(value: string | null | undefined): string {
  const tag = value?.trim()
  return tag || DEFAULT_LOCALE
}

export function parseThemeMode(value: string | null | undefined): ThemeMode {
  return THEME_MODES.find((mode) => mode === value) ?? 'system'
}

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === 'system') return prefersDark ? 'dark' : 'light'
  return mode
}

/** 浏览器侧读取 Cookie（服务端读取见 lib/server-preferences.ts）。 */
export function readClientCookie(name: string): string | null {
  if (typeof document === 'undefined') return null

  const entry = document.cookie.split('; ').find((item) => item.startsWith(`${name}=`))
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null
}

export function writeClientPreference(name: string, value: string): void {
  if (typeof document === 'undefined') return

  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${PREFERENCE_COOKIE_MAX_AGE}; SameSite=Lax`
}

export function clearClientPreference(name: string): void {
  if (typeof document === 'undefined') return

  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`
}

export function readClientLocale(): string {
  return parseLocale(readClientCookie(LOCALE_COOKIE))
}
