import { WEB_LOCALES, isWebLocale } from '@snap3d/shared'

import { DEFAULT_WEB_LOCALE } from './preferences'
import { SITE_URL } from './site'

/** 默认语言不带前缀；其余语言使用 `/{locale}` 前缀。 */
export const INDEX_LOCALE = DEFAULT_WEB_LOCALE

const PUBLIC_PATHS = ['/', '/docs', '/faq', '/download', '/help']

function normalizeBasePath(pathname: string): string {
  const withoutQuery = pathname.split(/[?#]/)[0] || '/'
  const withLeading = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`
  const trimmed = withLeading.replace(/\/+$/, '')
  return trimmed || '/'
}

/** `/zh-CN/docs` → `{ locale: 'zh-CN', basePath: '/docs' }`。 */
export function splitLocalePath(pathname: string): { locale: string | null; basePath: string } {
  const normalized = normalizeBasePath(pathname)
  const [, first, ...rest] = normalized.split('/')
  if (first && isWebLocale(first)) {
    const tail = rest.length > 0 ? `/${rest.join('/')}` : '/'
    return { locale: first, basePath: normalizeBasePath(tail) }
  }
  return { locale: null, basePath: normalized }
}

export function stripLocalePrefix(pathname: string): string {
  return splitLocalePath(pathname).basePath
}

export function localizedPath(locale: string, pathname: string): string {
  const basePath = normalizeBasePath(pathname)
  if (!isWebLocale(locale) || locale === INDEX_LOCALE) return basePath
  return basePath === '/' ? `/${locale}` : `/${locale}${basePath}`
}

export function absoluteLocaleUrl(locale: string, pathname: string): string {
  return `${SITE_URL}${localizedPath(locale, pathname)}`
}

/** 所有语言 URL + x-default；x-default 指向无前缀的默认语言。 */
export function buildLanguageAlternates(pathname: string): Record<string, string> {
  const basePath = stripLocalePrefix(pathname)
  const alternates: Record<string, string> = {}
  for (const locale of WEB_LOCALES) {
    alternates[locale] = absoluteLocaleUrl(locale, basePath)
  }
  alternates['x-default'] = absoluteLocaleUrl(INDEX_LOCALE, basePath)
  return alternates
}

/**
 * canonical 跟随 URL：显式语言前缀才指向该语言；
 * 无前缀（含 cookie 偏好切换）统一指向默认语言，避免同一内容多 canonical。
 */
export function buildPageAlternates(
  locale: string,
  localeExplicit: boolean,
  pathname: string,
): { canonical: string; languages: Record<string, string> } {
  const canonicalLocale = localeExplicit && isWebLocale(locale) ? locale : INDEX_LOCALE
  return {
    canonical: absoluteLocaleUrl(canonicalLocale, pathname),
    languages: buildLanguageAlternates(pathname),
  }
}

/** Open Graph 使用下划线语言代码，如 zh_CN、pt_BR。 */
export function toOgLocale(locale: string): string {
  return locale.replace('-', '_')
}

/** 需要按语言生成独立 URL 的公开页面；编辑器/工作台等私有页保持无前缀。 */
export function isPublicLocalizedPath(pathname: string): boolean {
  const basePath = stripLocalePrefix(pathname)
  if (PUBLIC_PATHS.includes(basePath)) return true
  return basePath === '/share' || basePath.startsWith('/share/')
}

export const LOCALIZED_PUBLIC_PATHS = PUBLIC_PATHS
