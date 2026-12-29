import type { MultiplayerPeerState, MultiplayerRole } from '@snap3d/shared'
import { createClient } from '@supabase/supabase-js'

import type { ConnectRoomInput, RoomPresencePeer, RoomTransport } from './transport'

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
/**
 * 多人漫游 Realtime 总开关（构建期内联）。
 * 线上跨国网络下 Supabase Realtime 的 channel join 长期无回调（握手 101 成功但订阅不成功），
 * 并引发 room-token 重试风暴，因此默认全局关闭：不创建 Realtime 客户端、不发 room-token。
 * 恢复方式：在 Vercel/构建环境设置 NEXT_PUBLIC_ENABLE_REALTIME=true 后重新构建发布；
 * 另外仍受每个分享自己的 allowMultiplayer 开关约束。
 * 注意：@supabase/realtime-js 2.121 的 RealtimeClientOptions 不支持 `realtime.enabled=false`，
 * 该写法会被静默忽略，只有不实例化客户端才能真正断开 /realtime/v1/websocket。
 */
export const REALTIME_ENABLED = process.env.NEXT_PUBLIC_ENABLE_REALTIME === 'true'
/** 30 秒内连续失败 3 次就熔断，避免底层无限重连刷 /realtime/v1/websocket 日志。 */
const RETRY_WINDOW_MS = 30_000
const MAX_RETRIES = 3
/** socket close 与 channel error 往往同时触发，短时间去重避免一次故障算两次。 */
const FAILURE_DEDUPE_MS = 500

export function isRealtimeConfigured(): boolean {
  return REALTIME_ENABLED && Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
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
    // 只有这一个频道；移除后立刻断开 socket，不留空连接。
    realtime: { disconnectOnEmptyChannelsAfterMs: 0 },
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
  let failureWindow: number[] = []
  let lastFailureAt = 0
  const subscribeTimer = setTimeout(() => {
    if (!closed && !subscribed) {
      console.warn('[multiplayer] channel join timed out without callback')
      trip('realtime-timeout')
    }
  }, 25_000)
  const clearSubscribeTimer = () => clearTimeout(subscribeTimer)

  const dispose = () => {
    clearSubscribeTimer()
    void channel.untrack().catch(() => {})
    void client.removeChannel(channel).finally(() => {
      void client.realtime.disconnect()
    })
  }

  /** 主动熔断：立即上报错误并断开连接，避免无限重连刷日志。 */
  const trip = (message: string) => {
    if (closed) return
    closed = true
    handlers.onError(message)
    dispose()
  }

  const noteFailure = () => {
    if (closed) return
    const now = Date.now()
    if (now - lastFailureAt < FAILURE_DEDUPE_MS) return
    lastFailureAt = now
    failureWindow.push(now)
    failureWindow = failureWindow.filter((at) => now - at <= RETRY_WINDOW_MS)
    if (failureWindow.length >= MAX_RETRIES) {
      console.warn('[multiplayer] realtime failed repeatedly, falling back to single player')
      trip('realtime-retry-limit')
    }
  }

  // 底层 socket 断开会自动重连；这里监听 close 事件，把每次重连计入熔断窗口。
  const socketCloseWatchdog = () => noteFailure()
  client.realtime.stateChangeCallbacks.close.push(['snap3d-room-watchdog', socketCloseWatchdog])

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
      // 显式放宽 join 超时：国内网络首次 join 常需要重试，默认 10s 容易在成功前被判超时。
      channel.subscribe((status, error) => {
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
          if (!everSubscribed) {
            console.warn('[multiplayer] channel join failed:', status, error?.message ?? '')
          }
          noteFailure()
          if (closed) return
          handlers.onStatus(everSubscribed ? 'reconnecting' : 'connecting')
          return
        }
        if (status === 'CLOSED') {
          subscribed = false
          clearSubscribeTimer()
          handlers.onStatus('closed')
        }
      }, 20_000),
    )
    .catch((error) => {
      if (!closed) {
        console.warn('[multiplayer] realtime auth failed:', error?.message ?? error)
        trip('realtime-auth-failed')
      }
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
      void client.removeChannel(channel).finally(() => {
        void client.realtime.disconnect()
      })
    },
  }
}
