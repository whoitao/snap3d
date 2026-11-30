import { describe, expect, it } from 'vitest'

import { FixedWindowRateLimiter } from './rate-limit'

describe('固定窗口限流', () => {
  it('达到上限后拒绝，并在窗口结束后恢复', () => {
    let now = 0
    const limiter = new FixedWindowRateLimiter(2, 1000, () => now)

    expect(limiter.consume('ip').allowed).toBe(true)
    expect(limiter.consume('ip').allowed).toBe(true)

    const blocked = limiter.consume('ip')
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBe(1)

    now = 1000
    expect(limiter.consume('ip').allowed).toBe(true)
  })

  it('不同 key 互不影响，reset 立即恢复', () => {
    const limiter = new FixedWindowRateLimiter(1, 60_000)

    expect(limiter.consume('a').allowed).toBe(true)
    expect(limiter.consume('a').allowed).toBe(false)
    expect(limiter.consume('b').allowed).toBe(true)

    limiter.reset('a')
    expect(limiter.consume('a').allowed).toBe(true)
  })
})
