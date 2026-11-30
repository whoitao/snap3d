/** 登录限流：5 次 / 15 分钟 / IP（PRD 6.7）。 */
export const LOGIN_RATE_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 } as const

/** 普通接口：120 次 / 分钟 / 用户（PRD 6.7）。 */
export const API_RATE_LIMIT = { limit: 120, windowMs: 60 * 1000 } as const

export interface RateLimitDecision {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

interface Bucket {
  count: number
  resetAt: number
}

/**
 * 进程内固定窗口限流。单实例部署足够；M8 多实例时替换为共享存储。
 * now 可注入，测试无需等待真实时间。
 */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>()

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  consume(key: string): RateLimitDecision {
    const current = this.now()
    const bucket = this.buckets.get(key)

    if (!bucket || bucket.resetAt <= current) {
      this.buckets.set(key, { count: 1, resetAt: current + this.windowMs })
      this.sweep(current)
      return { allowed: true, remaining: this.limit - 1, retryAfterSeconds: 0 }
    }

    if (bucket.count >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - current) / 1000)),
      }
    }

    bucket.count += 1
    return { allowed: true, remaining: this.limit - bucket.count, retryAfterSeconds: 0 }
  }

  reset(key: string): void {
    this.buckets.delete(key)
  }

  /** 避免长期运行时过期键无限增长。 */
  private sweep(current: number): void {
    if (this.buckets.size < 5000) return

    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= current) this.buckets.delete(key)
    }
  }
}

export function createLoginRateLimiter(now?: () => number): FixedWindowRateLimiter {
  return new FixedWindowRateLimiter(LOGIN_RATE_LIMIT.limit, LOGIN_RATE_LIMIT.windowMs, now)
}

export function createApiRateLimiter(now?: () => number): FixedWindowRateLimiter {
  return new FixedWindowRateLimiter(API_RATE_LIMIT.limit, API_RATE_LIMIT.windowMs, now)
}
