import type { MultiplayerPeerState, MultiplayerRole } from '@snap3d/shared'

/** 房间连接状态；`reconnecting` 由底层实现的重连事件驱动。 */
export type RoomConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'closed'

/** 广播包里的最小身份信息，与 Go 端 room-token 返回的 identity 对齐。 */
export interface RoomIdentity {
  id: string
  displayName: string
  avatarUrl: string | null
  color: string
}

/** presence 只承载身份，不承载位置；位置走 broadcast。 */
export interface RoomPresencePeer {
  id: string
  role: MultiplayerRole
  nickname: string
  avatarUrl: string | null
  color: string
}

export interface RoomHandlers {
  onStatus(status: RoomConnectionStatus): void
  onError(message: string): void
  onPresence(peers: RoomPresencePeer[]): void
  onPeerState(peer: MultiplayerPeerState): void
  onPeerLeave(id: string): void
}

export interface ConnectRoomInput {
  roomId: string
  token: string
  identity: RoomIdentity
  role: MultiplayerRole
  handlers: RoomHandlers
}

export interface RoomTransport {
  /** 仅 walker 调用；spectator 永不发送位置。 */
  sendState(state: MultiplayerPeerState): void
  /** 续签后同步新 JWT，避免 15 分钟 TTL 到期后频道被拒。 */
  setToken(token: string): void
  /** 满员降级或离开漫游时撤销 presence，但保留订阅。 */
  setPresence(active: boolean): void
  close(): void
}

export type RoomConnector = (input: ConnectRoomInput) => RoomTransport
