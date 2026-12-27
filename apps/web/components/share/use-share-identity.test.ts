import type { SessionUser, SessionView } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import { ApiError } from '../../lib/api'
import { readShareIdentity, resolveShareIdentity } from './use-share-identity'

function sessionUser(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'user@example.com',
    username: 'walker',
    displayName: 'Walker',
    avatarUrl: null,
    roleCode: 'user',
    roleName: 'User',
    permissions: [],
    maxProjects: 50,
    preferredLocale: 'zh-CN',
    isActive: true,
    ...overrides,
  }
}

describe('share identity', () => {
  it('maps only an active web session to walker', () => {
    const user = sessionUser()
    expect(resolveShareIdentity({ user, audience: 'web' })).toEqual({
      identity: user,
      role: 'walker',
    })
    expect(resolveShareIdentity(null)).toEqual({ identity: null, role: 'spectator' })
    expect(resolveShareIdentity({ user, audience: 'admin' })).toEqual({
      identity: null,
      role: 'spectator',
    })
    expect(
      resolveShareIdentity({ user: sessionUser({ isActive: false }), audience: 'web' }),
    ).toEqual({ identity: null, role: 'spectator' })
  })

  it('loads a logged-in identity without blocking the initial spectator state', async () => {
    const session: SessionView = { user: sessionUser(), audience: 'web' }
    await expect(readShareIdentity(async () => session)).resolves.toEqual({
      identity: session.user,
      role: 'walker',
    })
  })

  it.each([
    ['401', new ApiError(40100, 401, 'Unauthorized')],
    ['network failure', new ApiError(50000, 0, 'Offline')],
  ])('silently degrades to spectator on %s', async (_name, error) => {
    await expect(
      readShareIdentity(async () => {
        throw error
      }),
    ).resolves.toEqual({ identity: null, role: 'spectator' })
  })
})
