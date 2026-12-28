'use client'

import {
  MULTIPLAYER_MAX_WALKERS,
  dequantizeYaw,
  type MultiplayerPeerState,
  type SessionUser,
} from '@snap3d/shared'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { ApiError, apiUrl } from '../../../lib/api'
import { PeerBuffer, sampleFromQuantized } from './peer-buffer'
import { requestRoomToken, type RoomTokenRequest, type RoomTokenResponse } from './room-token'
import { resolveWalkerSeat } from './room-seats'
import { connectSupabaseRoom } from './supabase-transport'
import type {
  RoomConnectionStatus,
  RoomConnector,
  RoomIdentity,
  RoomPresencePeer,
  RoomTransport,
} from './transport'

export type RoomStatus =
  'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disabled' | 'closed' | 'error'

export type SpectatorReason = 'guest' | 'full' | 'closed' | null

export interface RoomPeerView {
  id: string
  nickname: string
  avatarUrl: string | null
  color: string
}

export interface RoomPeerRuntime {
  view: RoomPeerView
  buffer: PeerBuffer
}

export interface RoomSessionState {
  status: RoomStatus
  reason: SpectatorReason
  isWalker: boolean
  selfId: string | null
  selfIdentity: RoomIdentity | null
  peers: RoomPeerView[]
  peersRef: RefObject<Map<string, RoomPeerRuntime>>
  onlineCount: number
  sendState(state: MultiplayerPeerState): void
}

export interface UseRoomSessionOptions {
  shareToken: string
  roomId: string
  /** null 表示游客；服务端只会给游客签 spectator。 */
  identity: SessionUser | null
  enabled?: boolean
  connect?: RoomConnector
  requestToken?: RoomTokenRequest
}

/** 15 分钟 TTL，提前到 5 分钟续签；续签同时校验分享是否仍可漫游。 */
const TOKEN_REFRESH_MS = 5 * 60 * 1000
const SHARE_STATUS_POLL_MS = 30 * 1000
const PRUNE_INTERVAL_MS = 1000

function nowMs(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now()
}

function viewOf(peer: RoomPresencePeer): RoomPeerView {
  return {
    id: peer.id,
    nickname: peer.nickname,
    avatarUrl: peer.avatarUrl,
    color: peer.color,
  }
}

/**
 * 房间会话：换取 JWT → 建立私有频道 → 维护 presence/远端状态 → 到期续签与撤销检测。
 * 多人开关关闭时服务端返回 403，这里直接停在 disabled，不创建任何实时连接。
 */
export function useRoomSession({
  shareToken,
  roomId,
  identity,
  enabled = true,
  connect = connectSupabaseRoom,
  requestToken = requestRoomToken,
}: UseRoomSessionOptions): RoomSessionState {
  const [status, setStatus] = useState<RoomStatus>('idle')
  const [reason, setReason] = useState<SpectatorReason>(null)
  const [isWalker, setIsWalker] = useState(false)
  const [selfId, setSelfId] = useState<string | null>(null)
  const [selfIdentity, setSelfIdentity] = useState<RoomIdentity | null>(null)
  const [peers, setPeers] = useState<RoomPeerView[]>([])
  const [onlineCount, setOnlineCount] = useState(0)

  const peersRef = useRef<Map<string, RoomPeerRuntime>>(new Map())
  const presenceRef = useRef<Map<string, RoomPresencePeer>>(new Map())
  const transportRef = useRef<RoomTransport | null>(null)
  const roleRef = useRef<'walker' | 'spectator'>('spectator')
  const seatedRef = useRef(false)
  const selfIdRef = useRef<string | null>(null)
  const maxPlayersRef = useRef(MULTIPLAYER_MAX_WALKERS)
  const revisionRef = useRef(0)
  const tokenRef = useRef('')

  const sendState = useCallback((state: MultiplayerPeerState) => {
    if (!seatedRef.current) return
    transportRef.current?.sendState(state)
  }, [])

  useEffect(() => {
    if (!enabled || !shareToken || !roomId) return
    let active = true
    let refreshTimer = 0
    let pollTimer = 0
    let pruneTimer = 0

    const syncPeers = () => {
      const next = [...peersRef.current.values()].map((runtime) => runtime.view)
      setPeers(next)
      setOnlineCount(next.length + (seatedRef.current ? 1 : 0))
    }

    const recomputeSeat = () => {
      if (!active) return
      const currentSelfId = selfIdRef.current
      if (!currentSelfId) return
      if (roleRef.current !== 'walker') {
        seatedRef.current = false
        setIsWalker(false)
        setReason(identity ? 'full' : 'guest')
        syncPeers()
        return
      }
      const walkerIds: string[] = []
      for (const peer of presenceRef.current.values()) {
        if (peer.role === 'walker') walkerIds.push(peer.id)
      }
      const seated = resolveWalkerSeat(currentSelfId, walkerIds, maxPlayersRef.current)
      const changed = seated !== seatedRef.current
      seatedRef.current = seated
      setIsWalker(seated)
      setReason(seated ? null : 'full')
      if (changed) transportRef.current?.setPresence(seated)
      syncPeers()
    }

    const clearRoom = (nextStatus: RoomStatus, nextReason: SpectatorReason) => {
      const transport = transportRef.current
      transportRef.current = null
      transport?.close()
      peersRef.current.clear()
      presenceRef.current.clear()
      seatedRef.current = false
      selfIdRef.current = null
      setPeers([])
      setOnlineCount(0)
      setIsWalker(false)
      setSelfId(null)
      setSelfIdentity(null)
      setStatus(nextStatus)
      setReason(nextReason)
    }

    const closeRoom = (nextReason: SpectatorReason) => {
      if (!active) return
      window.clearInterval(refreshTimer)
      window.clearInterval(pollTimer)
      window.clearInterval(pruneTimer)
      clearRoom('closed', nextReason)
    }

    const handleError = (message: string) => {
      if (!active) return
      if (message === 'realtime-not-configured') {
        setStatus('error')
        return
      }
      // 断线由底层自动重连，这里只记录，不打断已有玩家。
      setStatus((current) => (current === 'connected' ? 'reconnecting' : current))
    }

    const handlers = {
      onStatus(next: RoomConnectionStatus) {
        if (!active) return
        if (next === 'closed') {
          closeRoom('closed')
          return
        }
        setStatus(next)
        if (next === 'connected') {
          recomputeSeat()
          syncPeers()
        }
      },
      onError: handleError,
      onPresence(list: RoomPresencePeer[]) {
        if (!active) return
        const next = new Map<string, RoomPresencePeer>()
        for (const peer of list) {
          if (peer.role !== 'walker') continue
          next.set(peer.id, peer)
          const existing = peersRef.current.get(peer.id)
          if (existing) {
            existing.view = viewOf(peer)
            continue
          }
          peersRef.current.set(peer.id, { view: viewOf(peer), buffer: new PeerBuffer() })
        }
        let removed = false
        for (const id of peersRef.current.keys()) {
          if (!next.has(id)) {
            peersRef.current.delete(id)
            removed = true
          }
        }
        presenceRef.current = next
        recomputeSeat()
        if (removed) syncPeers()
      },
      onPeerState(peer: MultiplayerPeerState) {
        if (!active || peer.id === selfIdRef.current) return
        if (peer.role !== 'walker') return
        let runtime = peersRef.current.get(peer.id)
        if (!runtime) {
          runtime = {
            view: {
              id: peer.id,
              nickname: peer.nickname,
              avatarUrl: peer.avatarUrl,
              color: peer.color,
            },
            buffer: new PeerBuffer(),
          }
          peersRef.current.set(peer.id, runtime)
          syncPeers()
        }
        runtime.buffer.push(
          sampleFromQuantized(peer.p, dequantizeYaw(peer.yaw), peer.move === 1, nowMs()),
        )
      },
      onPeerLeave(id: string) {
        if (!active) return
        if (peersRef.current.delete(id)) syncPeers()
      },
    }

    const refreshToken = async () => {
      try {
        const next = await requestToken(shareToken)
        if (!active) return
        if (next.sceneRevision !== revisionRef.current) {
          closeRoom('closed')
          return
        }
        if (next.token !== tokenRef.current) {
          tokenRef.current = next.token
          transportRef.current?.setToken(next.token)
        }
        maxPlayersRef.current = next.limits.maxPlayers
        recomputeSeat()
      } catch (error) {
        if (!active) return
        const code = error instanceof ApiError ? error.status : 0
        if (code === 403 || code === 404 || code === 410) closeRoom('closed')
      }
    }

    const pollShareStatus = async () => {
      try {
        await fetch(apiUrl(`/v1/showcase/share/${encodeURIComponent(shareToken)}/status`), {
          credentials: 'include',
          cache: 'no-store',
        }).then((response) => {
          if (response.status === 404 || response.status === 410) closeRoom('closed')
        })
      } catch {
        // 轮询失败按网络抖动处理，等待下一轮。
      }
    }

    const start = async () => {
      setStatus('connecting')
      let result: RoomTokenResponse
      try {
        result = await requestToken(shareToken)
      } catch (error) {
        if (!active) return
        const code = error instanceof ApiError ? error.status : 0
        if (code === 403) {
          // 分享未开启多人漫游：保持单人体验，不建立连接。
          setStatus('disabled')
          setReason(null)
          return
        }
        if (code === 404 || code === 410) {
          setStatus('closed')
          setReason('closed')
          return
        }
        setStatus('error')
        return
      }
      if (!active) return

      roleRef.current = result.role
      selfIdRef.current = result.identity.id
      maxPlayersRef.current = result.limits.maxPlayers
      revisionRef.current = result.sceneRevision
      tokenRef.current = result.token
      setSelfId(result.identity.id)
      const roomIdentity: RoomIdentity = {
        id: result.identity.id,
        displayName: result.identity.displayName,
        avatarUrl: result.identity.avatarUrl,
        color: result.identity.color,
      }
      setSelfIdentity(roomIdentity)

      transportRef.current = connect({
        roomId: result.roomId,
        token: result.token,
        identity: roomIdentity,
        role: result.role,
        handlers,
      })
      recomputeSeat()

      refreshTimer = window.setInterval(() => void refreshToken(), TOKEN_REFRESH_MS)
      pollTimer = window.setInterval(() => void pollShareStatus(), SHARE_STATUS_POLL_MS)
      pruneTimer = window.setInterval(() => {
        if (!active) return
        const now = nowMs()
        let removed = false
        for (const [id, runtime] of peersRef.current) {
          if (runtime.buffer.lastSeen > 0 && runtime.buffer.isStale(now)) {
            peersRef.current.delete(id)
            removed = true
          }
        }
        if (removed) syncPeers()
      }, PRUNE_INTERVAL_MS)
    }

    void start()

    // 切到后台或离开页面时撤销 presence，避免别人看到一个永远站着的自己。
    const handlePageHide = () => transportRef.current?.setPresence(false)
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        transportRef.current?.setPresence(false)
        return
      }
      if (seatedRef.current) transportRef.current?.setPresence(true)
    }
    window.addEventListener('pagehide', handlePageHide)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      active = false
      window.removeEventListener('pagehide', handlePageHide)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.clearInterval(refreshTimer)
      window.clearInterval(pollTimer)
      window.clearInterval(pruneTimer)
      transportRef.current?.close()
      transportRef.current = null
      peersRef.current.clear()
      presenceRef.current.clear()
      seatedRef.current = false
      selfIdRef.current = null
    }
    // identity 只用于区分游客与满员；用 id 表达依赖，避免对象引用变化重启房间。
  }, [enabled, shareToken, roomId, identity?.id, connect, requestToken])

  return {
    status,
    reason,
    isWalker,
    selfId,
    selfIdentity,
    peers,
    peersRef,
    onlineCount,
    sendState,
  }
}
