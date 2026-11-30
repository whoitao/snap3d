import { describe, expect, it } from 'vitest'

import { createCsrfToken, createSessionToken, verifySessionToken } from './session'

const SECRET = 'test-session-secret-0123456789'

const payload = {
  sub: '11111111-1111-4111-8111-111111111111',
  email: 'admin@snap3d.local',
  aud: 'admin' as const,
  exp: Date.now() + 60_000,
}

describe('会话令牌', () => {
  it('签名后可校验并保留受众', () => {
    const token = createSessionToken(payload, SECRET)
    const verified = verifySessionToken(token, SECRET, 'admin')

    expect(verified?.sub).toBe(payload.sub)
    expect(verified?.aud).toBe('admin')
  })

  it('受众不匹配时拒绝', () => {
    const token = createSessionToken(payload, SECRET)
    expect(verifySessionToken(token, SECRET, 'web')).toBeNull()
  })

  it('篡改签名后拒绝', () => {
    const token = createSessionToken(payload, SECRET)
    expect(verifySessionToken(`${token}x`, SECRET, 'admin')).toBeNull()
  })

  it('过期令牌拒绝', () => {
    const token = createSessionToken({ ...payload, exp: Date.now() - 1000 }, SECRET)
    expect(verifySessionToken(token, SECRET, 'admin')).toBeNull()
  })

  it('CSRF token 足够随机且不重复', () => {
    expect(createCsrfToken()).not.toBe(createCsrfToken())
  })
})
