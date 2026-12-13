import type { MetadataRoute } from 'next'

import { SITE_URL } from '@/lib/site'

/**
 * 当前只收录稳定的公开静态页。
 *
 * 公开分享页 / 模板页暂时不进入 sitemap：
 * - 分享 token 是“持有链接即可访问”的未列出链接，批量收录会泄露 unlisted 场景；
 * - 模板库与公开场景的独立页面上线后，再按 visibility=public 的规则追加。
 */
const PAGES: MetadataRoute.Sitemap = [
  {
    url: `${SITE_URL}/`,
    changeFrequency: 'weekly',
    priority: 1,
  },
  {
    url: `${SITE_URL}/docs`,
    changeFrequency: 'weekly',
    priority: 0.8,
  },
  {
    url: `${SITE_URL}/download`,
    changeFrequency: 'monthly',
    priority: 0.6,
  },
  {
    url: `${SITE_URL}/help`,
    changeFrequency: 'monthly',
    priority: 0.4,
  },
]

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES
}
