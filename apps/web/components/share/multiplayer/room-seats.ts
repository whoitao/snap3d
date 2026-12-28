import { MULTIPLAYER_MAX_WALKERS } from '@snap3d/shared'

/**
 * 房间容量以客户端一致视图裁决：所有端拿到同一份 presence 名单后，
 * 按 id 排序取前 N 名，保证不会出现两端都把自己降级或都留在漫游。
 */
export function resolveWalkerSeat(
  selfId: string,
  walkerIds: readonly string[],
  maxPlayers: number,
): boolean {
  const parsed = Number.isFinite(maxPlayers) ? Math.trunc(maxPlayers) : MULTIPLAYER_MAX_WALKERS
  const limit = Math.max(1, Math.min(MULTIPLAYER_MAX_WALKERS, parsed))
  const sorted = [...new Set([selfId, ...walkerIds])].sort()
  const index = sorted.indexOf(selfId)
  return index >= 0 && index < limit
}
