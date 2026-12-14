import { isWebLocale } from '@snap3d/shared'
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
  /** URL 显式携带语言前缀；仅此时 canonical/hreflang 指向该语言。 */
  localeExplicit: boolean
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
}

/**
 * 服务端读取外观偏好，保证首帧语言与主题正确。
 * “跟随系统”优先使用 Chromium 的 Sec-CH-Prefers-Color-Scheme，客户端挂载后再校正。
 */
export async function getWebPreferences(): Promise<WebPreferences> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])

  const headerLocale = headerStore.get('x-s3d-locale')
  const localeExplicit = isWebLocale(headerLocale)
  const locale = localeExplicit ? headerLocale : parseLocale(cookieStore.get(LOCALE_COOKIE)?.value)
  const themeMode = parseThemeMode(cookieStore.get(THEME_COOKIE)?.value)
  const prefersDark = headerStore.get('sec-ch-prefers-color-scheme') === 'dark'

  return {
    locale,
    localeExplicit,
    themeMode,
    resolvedTheme: resolveTheme(themeMode, prefersDark),
  }
}
