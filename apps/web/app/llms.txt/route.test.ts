import { WEB_LOCALES } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import { SITE_URL } from '../../lib/site'
import { GET } from './route'

describe('llms.txt route', () => {
  it('returns plain text with cache headers', () => {
    const response = GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/plain')
    expect(response.headers.get('cache-control')).toContain('max-age=3600')
  })

  it('lists key pages, full manual link and every locale', async () => {
    const content = await GET().text()
    expect(content).toContain(`[Documentation](${SITE_URL}/docs)`)
    expect(content).toContain(`[FAQ](${SITE_URL}/faq)`)
    expect(content).toContain(`${SITE_URL}/llms-full.txt`)
    expect(content).toContain(WEB_LOCALES.join(', '))
    expect(content).not.toContain('Last updated')
  })
})
