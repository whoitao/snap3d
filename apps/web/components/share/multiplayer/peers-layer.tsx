'use client'

import type { RefObject } from 'react'

import { PeerAvatar } from './avatar-billboard'
import type { RoomPeerRuntime, RoomPeerView } from './use-room-session'

/** 远端玩家层：与场景根同级，不参与 LOD、静态合批或碰撞。 */
export function PeersLayer({
  peers,
  peersRef,
}: {
  peers: RoomPeerView[]
  peersRef: RefObject<Map<string, RoomPeerRuntime>>
}) {
  return (
    <>
      {peers.map((peer) => (
        <PeerAvatar key={peer.id} peer={peer} peersRef={peersRef} />
      ))}
    </>
  )
}
