import { WEB_LOCALES } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import sitemap from './sitemap'

describe('sitemap', () => {
  const entries = sitemap()
  const urls = entries.map((entry) => entry.url)

  it('covers all public pages for every locale', () => {
    expect(entries).toHaveLength(WEB_LOCALES.length * 5)
    for (const path of ['/faq', '/docs', '/download', '/help']) {
      expect(urls.filter((url) => url.endsWith(path))).toHaveLength(WEB_LOCALES.length)
    }
  })

  it('declares hreflang alternates including x-default', () => {
    const languages =
      entries.find((entry) => entry.url.endsWith('/faq'))?.alternates?.languages ?? {}
    expect(languages['x-default']).toBeDefined()
    expect(Object.keys(languages)).toHaveLength(WEB_LOCALES.length + 1)
  })
})
