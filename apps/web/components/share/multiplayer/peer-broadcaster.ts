'use client'

import {
  MULTIPLAYER_IDLE_HZ,
  MULTIPLAYER_SEND_HZ,
  quantizePosition,
  quantizeYaw,
  type MultiplayerPeerState,
  type MultiplayerRole,
} from '@snap3d/shared'
import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'

import type { RoomIdentity } from './transport'

/** WalkRig 每帧写入的本地漫游状态；坐标为米，yaw 为弧度。 */
export interface LocalWalkState {
  x: number
  y: number
  z: number
  yaw: number
  moving: boolean
}

/** 移动/静止两种发送频率；节流按固定间隔而非渲染帧率。 */
export function broadcastIntervalMs(moving: boolean): number {
  return 1000 / (moving ? MULTIPLAYER_SEND_HZ : MULTIPLAYER_IDLE_HZ)
}

export function buildPeerState(
  identity: RoomIdentity,
  role: MultiplayerRole,
  local: LocalWalkState,
  at: number,
): MultiplayerPeerState {
  return {
    id: identity.id,
    role,
    nickname: identity.displayName,
    avatarUrl: identity.avatarUrl,
    color: identity.color,
    p: quantizePosition([local.x, local.y, local.z]),
    yaw: quantizeYaw(local.yaw),
    move: local.moving ? 1 : 0,
    at,
  }
}

/**
 * 固定频率采样发送：移动中 15Hz、静止 2Hz，与渲染帧率解耦。
 * 只有坐稳座位的 walker 才发送；spectator 永不调用。
 */
export function PeerBroadcaster({
  active,
  identity,
  role,
  localStateRef,
  sendState,
}: {
  active: boolean
  identity: RoomIdentity | null
  role: MultiplayerRole
  localStateRef: RefObject<LocalWalkState>
  sendState(state: MultiplayerPeerState): void
}) {
  const elapsed = useRef(0)

  useFrame((_, delta) => {
    if (!active || !identity) return
    const local = localStateRef.current
    if (!local) return
    elapsed.current += delta * 1000
    const interval = broadcastIntervalMs(local.moving)
    if (elapsed.current < interval) return
    elapsed.current %= interval
    sendState(buildPeerState(identity, role, local, Date.now()))
  })

  return null
}
