import { describe, expect, it } from 'vitest'

import {
  buildLanguageAlternates,
  buildPageAlternates,
  localizedPath,
  splitLocalePath,
  stripLocalePrefix,
} from './locale-routing'
import { SITE_URL } from './site'

describe('locale routing', () => {
  it('拆分语言前缀与基础路径', () => {
    expect(splitLocalePath('/zh-CN/docs')).toEqual({ locale: 'zh-CN', basePath: '/docs' })
    expect(splitLocalePath('/zh-CN')).toEqual({ locale: 'zh-CN', basePath: '/' })
    expect(splitLocalePath('/docs')).toEqual({ locale: null, basePath: '/docs' })
    expect(stripLocalePrefix('/ja-JP/share/abc/')).toBe('/share/abc')
  })

  it('默认语言不带前缀，其他语言加前缀', () => {
    expect(localizedPath('en-US', '/docs')).toBe('/docs')
    expect(localizedPath('zh-CN', '/docs')).toBe('/zh-CN/docs')
    expect(localizedPath('zh-CN', '/')).toBe('/zh-CN')
  })

  it('hreflang 覆盖全部语言并带 x-default', () => {
    const alternates = buildLanguageAlternates('/docs')
    expect(alternates['zh-CN']).toBe(`${SITE_URL}/zh-CN/docs`)
    expect(alternates['en-US']).toBe(`${SITE_URL}/docs`)
    expect(alternates['x-default']).toBe(`${SITE_URL}/docs`)
    expect(Object.keys(alternates)).toHaveLength(15)
  })

  it('canonical 只在 URL 显式带语言前缀时指向该语言', () => {
    expect(buildPageAlternates('zh-CN', true, '/docs').canonical).toBe(`${SITE_URL}/zh-CN/docs`)
    expect(buildPageAlternates('zh-CN', false, '/docs').canonical).toBe(`${SITE_URL}/docs`)
  })
})
