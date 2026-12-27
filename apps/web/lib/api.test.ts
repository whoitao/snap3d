import { afterEach, describe, expect, it, vi } from 'vitest'

import { apiFetch } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('apiFetch unauthorized redirect', () => {
  it('can suppress login redirect for optional public-page session reads', async () => {
    const replace = vi.fn()
    vi.stubGlobal('window', {
      location: { pathname: '/share/token', search: '', replace },
    })
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ code: 40100, message: 'Unauthorized', data: null, timestamp: 1 }),
            { status: 401, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
    )

    await expect(
      apiFetch('/v1/auth/session?audience=web', { redirectOnUnauthorized: false }),
    ).rejects.toMatchObject({ status: 401 })
    expect(replace).not.toHaveBeenCalled()
  })
})
