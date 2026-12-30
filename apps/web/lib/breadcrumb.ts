import { absoluteLocaleUrl } from './locale-routing'

interface BreadcrumbCrumb {
  name: string
  path: string
}

/**
 * BreadcrumbList JSON-LD；path 传站点根路径（如 '/'、'/docs'），
 * 按当前语言输出绝对 URL，与 sitemap / hreflang 的语言前缀规则一致。
 */
export function buildBreadcrumbLd(locale: string, crumbs: BreadcrumbCrumb[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteLocaleUrl(locale, crumb.path),
    })),
  }
}

export type { BreadcrumbCrumb }
