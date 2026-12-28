import { describe, expect, it } from 'vitest'

import { broadcastIntervalMs, buildPeerState } from './peer-broadcaster'
import type { RoomIdentity } from './transport'

const identity: RoomIdentity = {
  id: 'user-1',
  displayName: 'Walker',
  avatarUrl: null,
  color: '#38bdf8',
}

describe('peer broadcaster', () => {
  it('sends at 15Hz while moving and 2Hz when idle', () => {
    expect(broadcastIntervalMs(true)).toBeCloseTo(1000 / 15, 5)
    expect(broadcastIntervalMs(false)).toBe(500)
  })

  it('quantizes meters and yaw before broadcasting', () => {
    const state = buildPeerState(
      identity,
      'walker',
      { x: 1.234, y: 0.5, z: -2.345, yaw: Math.PI / 2, moving: true },
      1234,
    )
    expect(state.id).toBe('user-1')
    expect(state.role).toBe('walker')
    expect(state.p).toEqual([123, 50, -235])
    expect(state.yaw).toBe(9000)
    expect(state.move).toBe(1)
    expect(state.at).toBe(1234)
  })

  it('marks idle walkers with move = 0', () => {
    const state = buildPeerState(identity, 'walker', { x: 0, y: 0, z: 0, yaw: 0, moving: false }, 1)
    expect(state.move).toBe(0)
  })
})
