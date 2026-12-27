'use client'

import type { MultiplayerRole, SessionUser, SessionView } from '@snap3d/shared'
import { useEffect, useState } from 'react'

import { apiFetch } from '../../lib/api'

export interface ShareIdentityState {
  identity: SessionUser | null
  role: MultiplayerRole
}

const spectatorIdentity: ShareIdentityState = { identity: null, role: 'spectator' }

export function resolveShareIdentity(session: SessionView | null): ShareIdentityState {
  if (session?.audience !== 'web' || !session.user.isActive) return spectatorIdentity
  return { identity: session.user, role: 'walker' }
}

type SessionReader = () => Promise<SessionView>

/** 可选会话读取：401、网络异常与非法角色都静默降级为围观，不影响公开快照。 */
export async function readShareIdentity(
  readSession: SessionReader = () =>
    apiFetch<SessionView>('/v1/auth/session?audience=web', {
      redirectOnUnauthorized: false,
    }),
): Promise<ShareIdentityState> {
  try {
    return resolveShareIdentity(await readSession())
  } catch {
    return spectatorIdentity
  }
}

export function useShareIdentity(): ShareIdentityState {
  const [state, setState] = useState<ShareIdentityState>(spectatorIdentity)

  useEffect(() => {
    let active = true
    void readShareIdentity().then((next) => {
      if (active) setState(next)
    })
    return () => {
      active = false
    }
  }, [])

  return state
}
