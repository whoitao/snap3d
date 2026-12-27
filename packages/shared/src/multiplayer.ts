import { z } from 'zod'

/** 多人漫游的协议常量；房间人数指漫游者，围观者不占名额。 */
export const MULTIPLAYER_MAX_WALKERS = 20
export const MULTIPLAYER_SEND_HZ = 15
export const MULTIPLAYER_IDLE_HZ = 2
export const MULTIPLAYER_INTERPOLATION_DELAY_MS = 120
export const MULTIPLAYER_EXTRAPOLATE_MAX_MS = 250
export const MULTIPLAYER_PEER_TIMEOUT_MS = 3_000
export const MULTIPLAYER_PEER_CULL_DISTANCE = 30
export const MULTIPLAYER_ROOM_TOKEN_TTL_SECONDS = 15 * 60

export const multiplayerRoleSchema = z.enum(['walker', 'spectator'])
export type MultiplayerRole = z.infer<typeof multiplayerRoleSchema>

const moveStateSchema = z.union([z.literal(0), z.literal(1)])
const quantizedPositionSchema = z.tuple([
  z.number().int().min(-32_767).max(32_767),
  z.number().int().min(-32_767).max(32_767),
  z.number().int().min(-32_767).max(32_767),
])
const quantizedYawSchema = z.number().int().min(0).max(35_999)
const timestampSchema = z.number().int().nonnegative()

export type QuantizedPosition = z.infer<typeof quantizedPositionSchema>

export const multiplayerPeerMotionSchema = z.strictObject({
  p: quantizedPositionSchema,
  yaw: quantizedYawSchema,
  move: moveStateSchema,
  at: timestampSchema,
})
export type MultiplayerPeerMotion = z.infer<typeof multiplayerPeerMotionSchema>

export const multiplayerPeerStateSchema = multiplayerPeerMotionSchema.extend({
  id: z.string().min(1).max(80),
  role: multiplayerRoleSchema,
  nickname: z.string().min(1).max(80),
  avatarUrl: z.string().max(2048).nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
})
export type MultiplayerPeerState = z.infer<typeof multiplayerPeerStateSchema>

export const multiplayerClientMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('join'), token: z.string().min(1).max(4096) }),
  multiplayerPeerMotionSchema.extend({
    type: z.literal('state'),
    seq: z.number().int().nonnegative(),
  }),
  z.strictObject({ type: z.literal('emote'), id: z.string().min(1).max(40) }),
  z.strictObject({ type: z.literal('chat'), text: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal('ping'), at: timestampSchema }),
])
export type MultiplayerClientMessage = z.infer<typeof multiplayerClientMessageSchema>

export const multiplayerServerMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('welcome'),
    selfId: z.string().min(1).max(80),
    serverTime: timestampSchema,
    peers: z.array(multiplayerPeerStateSchema).max(MULTIPLAYER_MAX_WALKERS),
  }),
  z.strictObject({ type: z.literal('peer-join'), peer: multiplayerPeerStateSchema }),
  multiplayerPeerMotionSchema.extend({
    type: z.literal('peer-state'),
    id: z.string().min(1).max(80),
  }),
  z.strictObject({ type: z.literal('peer-leave'), id: z.string().min(1).max(80) }),
  z.strictObject({ type: z.literal('room-closed'), reason: z.string().min(1).max(200) }),
  z.strictObject({ type: z.literal('pong'), at: timestampSchema }),
])
export type MultiplayerServerMessage = z.infer<typeof multiplayerServerMessageSchema>

const POSITION_LIMIT_CM = 32_767

/** 米转厘米整数；超出 int16 安全范围时钳制，而不是产生非法协议包。 */
export function quantizePosition(position: readonly [number, number, number]): QuantizedPosition {
  return position.map((value) => {
    if (!Number.isFinite(value)) return 0
    return Math.max(-POSITION_LIMIT_CM, Math.min(POSITION_LIMIT_CM, Math.round(value * 100)))
  }) as unknown as QuantizedPosition
}

export function dequantizePosition(position: QuantizedPosition): [number, number, number] {
  return [position[0] / 100, position[1] / 100, position[2] / 100]
}

/** 弧度转 1/100 度整数；先归一化到 [0, 360)，避免负角度溢出。 */
export function quantizeYaw(yawRadians: number): number {
  if (!Number.isFinite(yawRadians)) return 0
  const degrees = (yawRadians * 180) / Math.PI
  const normalized = ((degrees % 360) + 360) % 360
  return Math.round(normalized * 100) % 36_000
}

export function dequantizeYaw(yaw: number): number {
  return (yaw / 100) * (Math.PI / 180)
}
