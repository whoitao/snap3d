import type { MetadataRoute } from 'next'

import { SITE_URL } from '@/lib/site'

/**
 * 公开站点允许抓取；编辑器、工作台、账号与内部接口不进入索引。
 * AI / 大模型爬虫显式声明（UA 以各家官方发布为准，`*` 已放行，列名只为意图清晰并便于后续分路径管控）：
 * 海外训练与检索（OpenAI / Anthropic / Perplexity / Google / Apple / Common Crawl），
 * 国内搜索与 AI 引擎（百度、字节-豆包、腾讯-元宝、DeepSeek、Kimi-月之暗面、神马-阿里系、搜狗）。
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
  'Baiduspider',
  'Bytespider',
  'TencentBot',
  'DeepSeekBot',
  'MoonshotAI',
  'KimiBot',
  'YisouSpider',
  'Sogou web spider',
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
