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
import { connectSupabaseRoom, REALTIME_ENABLED } from './supabase-transport'
import type {
  RoomConnectionStatus,
  RoomConnector,
  RoomHandlers,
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
/** 换取凭证 + 建立频道的最长等待；超时进入 error，避免一直停在「正在加入」。 */
const CONNECT_TIMEOUT_MS = 25 * 1000
/** effect 重跑时延迟关闭旧连接，紧随其后的复用会取消关闭，避免反复重建客户端。 */
const CONNECTION_LINGER_MS = 1500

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
 * 三层关闭口径：构建期总开关 NEXT_PUBLIC_ENABLE_REALTIME（默认关）、分享级 allowMultiplayer、
 * 以及服务端 room-token 的 403；任一关闭都停在 disabled，不创建实时连接。
 */
export function useRoomSession({
  shareToken,
  roomId,
  identity,
  enabled = true,
  connect = connectSupabaseRoom,
  requestToken = requestRoomToken,
}: UseRoomSessionOptions): RoomSessionState {
  // 总开关（构建期 NEXT_PUBLIC_ENABLE_REALTIME，默认关）与分享级开关同时满足才启用。
  const sessionEnabled = enabled && REALTIME_ENABLED
  const [status, setStatus] = useState<RoomStatus>(sessionEnabled ? 'idle' : 'disabled')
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
  /** 当前房间连接：effect 重跑时若 key 未变则复用，避免重复换 token / 重建 Supabase 客户端。 */
  const connRef = useRef<{
    key: string
    transport: RoomTransport
    status: RoomStatus
    closeTimer: number
  } | null>(null)
  /** 传输层回调代理始终指向最近一次 effect 的 handlers。 */
  const handlersRef = useRef<RoomHandlers | null>(null)
  const connectTimerRef = useRef(0)

  const sendState = useCallback((state: MultiplayerPeerState) => {
    if (!seatedRef.current) return
    transportRef.current?.sendState(state)
  }, [])

  useEffect(() => {
    if (!sessionEnabled || !shareToken || !roomId) {
      // Realtime 总开关关闭，或分享未开启多人漫游（或参数缺失）：不发起 room-token 请求，
      // 并释放可能残留的连接。否则父级重渲染导致 effect 重跑时，旧的 connecting 状态会让
      // 「正在加入」一直停留。
      window.clearTimeout(connectTimerRef.current)
      const stale = connRef.current
      if (stale) {
        window.clearTimeout(stale.closeTimer)
        connRef.current = null
      }
      if (transportRef.current) {
        transportRef.current.close()
        transportRef.current = null
      }
      setStatus('disabled')
      return
    }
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
      const conn = connRef.current
      if (conn) {
        window.clearTimeout(conn.closeTimer)
        connRef.current = null
      }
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
      // 建链类失败（未配置 / 鉴权失败 / 握手超时 / 重连熔断）直接进入 error，
      // 不能停留在「正在加入」或继续无限重试。
      if (
        message === 'realtime-not-configured' ||
        message === 'realtime-auth-failed' ||
        message === 'realtime-timeout' ||
        message === 'realtime-retry-limit'
      ) {
        window.clearTimeout(connectTimerRef.current)
        window.clearInterval(refreshTimer)
        window.clearInterval(pollTimer)
        window.clearInterval(pruneTimer)
        console.warn('[multiplayer] 实时连接不可用，切换到单人浏览:', message)
        clearRoom('error', null)
        return
      }
      // 已连上后的抖动由底层自动重连，这里只记录，不打断已有玩家。
      setStatus((current) => (current === 'connected' ? 'reconnecting' : current))
    }

    const handlers: RoomHandlers = {
      onStatus(next: RoomConnectionStatus) {
        if (!active) return
        if (next === 'closed') {
          closeRoom('closed')
          return
        }
        if (connRef.current) connRef.current.status = next
        if (next === 'connecting') {
          // 首次握手看门狗：超时直接失败，避免状态永远停在 connecting。
          window.clearTimeout(connectTimerRef.current)
          connectTimerRef.current = window.setTimeout(() => {
            if (!active) return
            if (connRef.current && connRef.current.status !== 'connected') {
              handleError('realtime-timeout')
            }
          }, CONNECT_TIMEOUT_MS)
        } else {
          window.clearTimeout(connectTimerRef.current)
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
    handlersRef.current = handlers
    // 同一分享 + 同一身份视为同一房间会话；key 不变时复用连接。
    const connKey = `${shareToken}:${roomId}:${identity?.id ?? 'guest'}`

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

    const startTimers = () => {
      window.clearInterval(refreshTimer)
      window.clearInterval(pollTimer)
      window.clearInterval(pruneTimer)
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

      const transport = connect({
        roomId: result.roomId,
        token: result.token,
        identity: roomIdentity,
        role: result.role,
        // 通过代理转发，后续 effect 重跑后仍能调用最新的 handlers。
        handlers: {
          onStatus: (next) => handlersRef.current?.onStatus(next),
          onError: (message) => handlersRef.current?.onError(message),
          onPresence: (list) => handlersRef.current?.onPresence(list),
          onPeerState: (peer) => handlersRef.current?.onPeerState(peer),
          onPeerLeave: (id) => handlersRef.current?.onPeerLeave(id),
        },
      })
      transportRef.current = transport
      connRef.current = { key: connKey, transport, status: 'connecting', closeTimer: 0 }
      recomputeSeat()
      startTimers()
    }

    // 同一房间的 effect 重跑（父级重渲染、依赖抖动）复用已建立的连接，只恢复定时器与状态。
    const existing = connRef.current
    if (existing && existing.key === connKey) {
      window.clearTimeout(existing.closeTimer)
      existing.closeTimer = 0
      transportRef.current = existing.transport
      setStatus(existing.status)
      recomputeSeat()
      syncPeers()
      startTimers()
    } else {
      if (existing) {
        window.clearTimeout(existing.closeTimer)
        existing.transport.close()
        connRef.current = null
      }
      transportRef.current = null
      void start()
    }

    // 只在真正离开页面时退房。切到后台时 requestAnimationFrame 会停，位置广播自然停止；
    // 若此时也撤销 presence，两个窗口来回切换会互相“消失”，在线人数始终只有 1。
    const handlePageHide = () => transportRef.current?.setPresence(false)
    window.addEventListener('pagehide', handlePageHide)

    return () => {
      active = false
      window.removeEventListener('pagehide', handlePageHide)
      window.clearTimeout(connectTimerRef.current)
      window.clearInterval(refreshTimer)
      window.clearInterval(pollTimer)
      window.clearInterval(pruneTimer)
      peersRef.current.clear()
      presenceRef.current.clear()
      seatedRef.current = false
      selfIdRef.current = null
      // 延迟关闭：紧随其后的 effect 重跑若复用同一连接会取消关闭；
      // 真正卸载时定时器到点关闭，不会泄漏 Supabase 客户端。
      const current = connRef.current
      if (current && current.transport === transportRef.current) {
        window.clearTimeout(current.closeTimer)
        current.closeTimer = window.setTimeout(() => {
          current.transport.close()
          if (connRef.current === current) connRef.current = null
          transportRef.current = null
        }, CONNECTION_LINGER_MS)
      }
    }
    // identity 只用于区分游客与满员；用 id 表达依赖，避免对象引用变化重启房间。
  }, [sessionEnabled, shareToken, roomId, identity?.id, connect, requestToken])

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
