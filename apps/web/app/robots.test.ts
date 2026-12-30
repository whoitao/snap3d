import { describe, expect, it } from 'vitest'

import robots from './robots'

interface RobotsRule {
  userAgent: string | string[]
  allow?: string
  disallow?: string[]
}

describe('robots', () => {
  const rules = robots().rules as RobotsRule[]

  it('keeps private paths out of every rule group', () => {
    for (const rule of rules) {
      expect(rule.disallow).toEqual(
        expect.arrayContaining(['/editor/', '/workspace', '/api/', '/perf']),
      )
    }
  })

  it('explicitly allows search and AI crawlers', () => {
    const mustInclude = [
      'GPTBot',
      'ClaudeBot',
      'PerplexityBot',
      'Baiduspider',
      'Bytespider',
      'TencentBot',
      'DeepSeekBot',
      'MoonshotAI',
      'YisouSpider',
    ]
    for (const userAgent of mustInclude) {
      const rule = rules.find((item) => item.userAgent === userAgent)
      expect(rule, userAgent).toBeDefined()
      expect(rule?.allow).toBe('/')
    }
  })

  it('points to the sitemap', () => {
    expect(robots().sitemap).toContain('/sitemap.xml')
  })
})
