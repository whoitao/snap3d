import { describe, expect, it } from 'vitest'

import { GET } from './route'

describe('llms-full.txt route', () => {
  it('serves the english manual as plain text', async () => {
    const response = await GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/plain')
    const content = await response.text()
    expect(content.length).toBeGreaterThan(1000)
    expect(content).toContain('## 1 Getting started')
  })
})
