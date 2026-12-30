import { WEB_LOCALES } from '@snap3d/shared'
import type { MetadataRoute } from 'next'

import { absoluteLocaleUrl, buildLanguageAlternates } from '@/lib/locale-routing'

/**
 * 只收录稳定的公开静态页，并为每种语言输出独立 URL 与 hreflang。
 *
 * 公开分享页 / 模板页暂时不进入 sitemap：
 * - 分享 token 是“持有链接即可访问”的未列出链接，批量收录会泄露 unlisted 场景；
 * - 模板库与公开场景的独立页面上线后，再按 visibility=public 的规则追加。
 */
const PAGES: { path: string; changeFrequency: 'weekly' | 'monthly'; priority: number }[] = [
  { path: '/', changeFrequency: 'weekly', priority: 1 },
  { path: '/docs', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/faq', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/download', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/help', changeFrequency: 'monthly', priority: 0.4 },
]

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.flatMap((page) =>
    WEB_LOCALES.map((locale) => ({
      url: absoluteLocaleUrl(locale, page.path),
      changeFrequency: page.changeFrequency,
      priority: page.priority,
      alternates: { languages: buildLanguageAlternates(page.path) },
    })),
  )
}
