import type { MultiplayerRole } from '@snap3d/shared'

import { apiFetch } from '../../../lib/api'

/** Go 端 room-token 响应；token 是可直接交给 realtime.setAuth 的 JWT。 */
export interface RoomTokenResponse {
  roomId: string
  token: string
  expiresAt: string
  identity: {
    id: string
    displayName: string
    avatarUrl: string | null
    color: string
  }
  role: MultiplayerRole
  sceneRevision: number
  limits: { maxPlayers: number }
}

export type RoomTokenRequest = (shareToken: string) => Promise<RoomTokenResponse>

/** 房间凭证包含身份与签名，后端已声明 no-store，这里同样不做缓存。 */
export function requestRoomToken(shareToken: string): Promise<RoomTokenResponse> {
  return apiFetch<RoomTokenResponse>(
    `/v1/showcase/share/${encodeURIComponent(shareToken)}/room-token`,
    { method: 'POST', redirectOnUnauthorized: false },
  )
}
