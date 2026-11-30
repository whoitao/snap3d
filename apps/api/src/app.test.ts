import { describe, expect, it } from 'vitest'

import { createApp } from './app'

type JsonBody = {
  code: number
  message: string
  data: Record<string, unknown>
}

const readBody = async (response: Response): Promise<JsonBody> =>
  (await response.json()) as JsonBody

describe('api foundation', () => {
  const app = createApp({ startedAt: Date.now(), version: '0.1.0' })

  it('提供健康检查', async () => {
    const response = await app.request('/healthz')
    const body = await readBody(response)

    expect(response.status).toBe(200)
    expect(body.code).toBe(0)
    expect(body.data.service).toBe('snap3d-api')
    expect(body.data.status).toBe('ok')
  })

  it('提供元信息', async () => {
    const response = await app.request('/api/v1/meta')
    const body = await readBody(response)

    expect(response.status).toBe(200)
    expect(body.data.apps).toHaveLength(3)
  })

  it('未知路由返回统一错误结构', async () => {
    const response = await app.request('/api/v1/unknown', {
      headers: { 'accept-language': 'en-US' },
    })
    const body = await readBody(response)

    expect(response.status).toBe(404)
    expect(body.code).toBe(40400)
    expect(body.message).toBe('The requested resource was not found')
  })
})
