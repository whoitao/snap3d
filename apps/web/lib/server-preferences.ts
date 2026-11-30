import { cookies, headers } from 'next/headers'

import {
  LOCALE_COOKIE,
  THEME_COOKIE,
  parseLocale,
  parseThemeMode,
  resolveTheme,
  type ResolvedTheme,
  type ThemeMode,
} from './preferences'

export interface WebPreferences {
  locale: string
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
}

/**
 * 服务端读取外观偏好，保证首帧语言与主题正确。
 * “跟随系统”优先使用 Chromium 的 Sec-CH-Prefers-Color-Scheme，客户端挂载后再校正。
 */
export async function getWebPreferences(): Promise<WebPreferences> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])

  const locale = parseLocale(cookieStore.get(LOCALE_COOKIE)?.value)
  const themeMode = parseThemeMode(cookieStore.get(THEME_COOKIE)?.value)
  const prefersDark = headerStore.get('sec-ch-prefers-color-scheme') === 'dark'

  return { locale, themeMode, resolvedTheme: resolveTheme(themeMode, prefersDark) }
}
