import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Realtime 总开关在模块加载时从构建期环境变量读取，因此每个用例都要
 * 先 stub 环境、重置模块注册表，再动态 import。
 */
async function loadTransport() {
  vi.resetModules()
  return import('./supabase-transport')
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('Realtime 总开关', () => {
  it('未显式开启时默认关闭，即使配置了 Supabase 凭证也不认为可用', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key')
    vi.stubEnv('NEXT_PUBLIC_ENABLE_REALTIME', '')

    const mod = await loadTransport()
    expect(mod.REALTIME_ENABLED).toBe(false)
    expect(mod.isRealtimeConfigured()).toBe(false)
  })

  it('只有 NEXT_PUBLIC_ENABLE_REALTIME=true 且凭证齐全时才可用', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key')
    vi.stubEnv('NEXT_PUBLIC_ENABLE_REALTIME', 'true')

    const mod = await loadTransport()
    expect(mod.REALTIME_ENABLED).toBe(true)
    expect(mod.isRealtimeConfigured()).toBe(true)
  })

  it('显式开启但缺少凭证时仍不可用', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '')
    vi.stubEnv('NEXT_PUBLIC_ENABLE_REALTIME', 'true')

    const mod = await loadTransport()
    expect(mod.REALTIME_ENABLED).toBe(true)
    expect(mod.isRealtimeConfigured()).toBe(false)
  })
})
