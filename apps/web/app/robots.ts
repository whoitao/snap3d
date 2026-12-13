import type { MetadataRoute } from 'next'

import { SITE_URL } from '@/lib/site'

/**
 * 公开站点允许抓取；编辑器、工作台、账号与内部接口不进入索引。
 * 国内 AI 引擎的抓取标识差异较大，实施时按各家官方文档补充，不猜测 UA。
 */
const PRIVATE_PATHS = ['/editor/', '/workspace', '/user', '/login', '/register', '/api/', '/perf']

const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
]

const rules = [
  { userAgent: '*', allow: '/', disallow: PRIVATE_PATHS },
  ...AI_CRAWLERS.map((userAgent) => ({ userAgent, allow: '/', disallow: PRIVATE_PATHS })),
]

export default function robots(): MetadataRoute.Robots {
  return {
    rules,
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
