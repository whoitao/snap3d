import { describe, expect, it } from 'vitest'

import { buildBreadcrumbLd } from './breadcrumb'

describe('buildBreadcrumbLd', () => {
  it('builds positioned list items with localized absolute urls', () => {
    const ld = buildBreadcrumbLd('zh-CN', [
      { name: 'Snap3D', path: '/' },
      { name: '文档', path: '/docs' },
    ])
    expect(ld['@type']).toBe('BreadcrumbList')
    expect(ld.itemListElement).toHaveLength(2)
    ld.itemListElement.forEach((element, index) => {
      expect(element.position).toBe(index + 1)
      expect(element.item).toMatch(/^https:\/\//)
    })
  })
})
