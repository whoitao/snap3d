import type { MultiplayerPeerState, MultiplayerRole } from '@snap3d/shared'
import { createClient } from '@supabase/supabase-js'

import type { ConnectRoomInput, RoomPresencePeer, RoomTransport } from './transport'

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''

export function isRealtimeConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
}

interface PresenceMeta {
  id: string
  role: MultiplayerRole
  nickname: string
  avatarUrl: string | null
  color: string
}

const missingConfigTransport: RoomTransport = {
  sendState() {},
  setToken() {},
  setPresence() {},
  close() {},
}

/**
 * Supabase Realtime 私有频道实现：
 * - JWT 由 Go 端签发，room claim 对应 `room:<projectId>`，RLS 用 realtime.topic() 校验；
 * - presence 只登记身份，state 走 broadcast；spectator 从不发送位置。
 */
export function connectSupabaseRoom(input: ConnectRoomInput): RoomTransport {
  const { handlers } = input
  if (!isRealtimeConfigured()) {
    queueMicrotask(() => handlers.onError('realtime-not-configured'))
    return missingConfigTransport
  }

  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const channel = client.channel(`room:${input.roomId}`, {
    config: {
      private: true,
      broadcast: { self: false },
      presence: { key: input.identity.id },
    },
  })
  const meta: PresenceMeta = {
    id: input.identity.id,
    role: input.role,
    nickname: input.identity.displayName,
    avatarUrl: input.identity.avatarUrl,
    color: input.identity.color,
  }
  let subscribed = false
  let everSubscribed = false
  let tracked = input.role === 'walker'
  let closed = false
  // 首次订阅看门狗：Supabase 在极端网络下可能既不回调 SUBSCRIBED 也不回调错误，
  // 这里兜底上报超时，让上层退出「正在加入」状态。
  const subscribeTimer = setTimeout(() => {
    if (!closed && !subscribed) handlers.onError('realtime-timeout')
  }, 10_000)
  const clearSubscribeTimer = () => clearTimeout(subscribeTimer)

  const readPresence = (): RoomPresencePeer[] => {
    const state = channel.presenceState<PresenceMeta>()
    const peers: RoomPresencePeer[] = []
    for (const entries of Object.values(state)) {
      for (const entry of entries) {
        const value = entry as unknown as Partial<PresenceMeta>
        if (!value.id || value.id === input.identity.id) continue
        if (value.role !== 'walker' && value.role !== 'spectator') continue
        peers.push({
          id: value.id,
          role: value.role,
          nickname: value.nickname ?? '',
          avatarUrl: value.avatarUrl ?? null,
          color: value.color ?? '#38bdf8',
        })
      }
    }
    return peers
  }

  const track = () => {
    if (closed || !subscribed || !tracked) return
    void channel.track(meta).catch(() => {
      if (!closed) handlers.onError('presence-track-failed')
    })
  }

  channel.on('presence', { event: 'sync' }, () => {
    if (!closed) handlers.onPresence(readPresence())
  })
  channel.on('broadcast', { event: 'state' }, (message) => {
    if (closed) return
    const peer = message.payload as MultiplayerPeerState | undefined
    if (!peer || peer.id === input.identity.id) return
    handlers.onPeerState(peer)
  })

  handlers.onStatus('connecting')
  void client.realtime
    .setAuth(input.token)
    .then(() =>
      channel.subscribe((status) => {
        if (closed) return
        if (status === 'SUBSCRIBED') {
          subscribed = true
          everSubscribed = true
          clearSubscribeTimer()
          track()
          handlers.onStatus('connected')
          return
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          subscribed = false
          // 首次加入失败仍算「连接中」（底层会自动重试）；只有连上过之后才是断线重连。
          handlers.onStatus(everSubscribed ? 'reconnecting' : 'connecting')
          return
        }
        if (status === 'CLOSED') {
          subscribed = false
          clearSubscribeTimer()
          handlers.onStatus('closed')
        }
      }),
    )
    .catch(() => {
      if (!closed) handlers.onError('realtime-auth-failed')
    })

  return {
    sendState(state) {
      if (closed || !subscribed || !tracked) return
      void channel
        .send({ type: 'broadcast', event: 'state', payload: state })
        .catch(() => handlers.onError('broadcast-failed'))
    },
    setToken(token) {
      if (closed) return
      void client.realtime.setAuth(token)
    },
    setPresence(active) {
      if (closed || tracked === active) return
      tracked = active
      if (active) {
        track()
        return
      }
      void channel.untrack().catch(() => {})
    },
    close() {
      if (closed) return
      closed = true
      clearSubscribeTimer()
      void channel.untrack().catch(() => {})
      void client.removeChannel(channel)
    },
  }
}
