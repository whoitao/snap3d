import { describe, expect, it } from 'vitest'

import {
  dequantizePosition,
  dequantizeYaw,
  multiplayerClientMessageSchema,
  multiplayerServerMessageSchema,
  quantizePosition,
  quantizeYaw,
} from './multiplayer'

describe('multiplayer protocol', () => {
  it('量化位置以厘米往返并钳制非法输入', () => {
    expect(quantizePosition([1.234, -2.345, 0])).toEqual([123, -235, 0])
    expect(dequantizePosition([123, -235, 0])).toEqual([1.23, -2.35, 0])
    expect(quantizePosition([1000, -1000, Number.NaN])).toEqual([32767, -32767, 0])
  })

  it('量化朝向支持弧度环绕与负角度', () => {
    expect(quantizeYaw(0)).toBe(0)
    expect(quantizeYaw(Math.PI / 2)).toBe(9000)
    expect(quantizeYaw(-Math.PI / 2)).toBe(27000)
    expect(quantizeYaw(Math.PI * 2)).toBe(0)
    expect(dequantizeYaw(quantizeYaw(Math.PI / 3))).toBeCloseTo(Math.PI / 3, 4)
    expect(quantizeYaw(Number.NaN)).toBe(0)
  })

  it('客户端消息拒绝越界位置与非法聊天', () => {
    expect(
      multiplayerClientMessageSchema.safeParse({
        type: 'state',
        seq: 1,
        p: [100, 200, 300],
        yaw: 9000,
        move: 1,
        at: 1234,
      }).success,
    ).toBe(true)
    expect(
      multiplayerClientMessageSchema.safeParse({
        type: 'state',
        seq: 1,
        p: [40000, 0, 0],
        yaw: 0,
        move: 0,
        at: 0,
      }).success,
    ).toBe(false)
    expect(multiplayerClientMessageSchema.safeParse({ type: 'chat', text: '' }).success).toBe(false)
    expect(
      multiplayerClientMessageSchema.safeParse({ type: 'join', token: 'token', extra: true })
        .success,
    ).toBe(false)
  })

  it('服务端欢迎消息最多携带 20 名漫游者', () => {
    const peer = {
      id: 'user-1',
      role: 'walker',
      nickname: '玩家一',
      avatarUrl: null,
      color: '#38bdf8',
      p: [0, 0, 0],
      yaw: 0,
      move: 0,
      at: 0,
    }
    expect(
      multiplayerServerMessageSchema.safeParse({
        type: 'welcome',
        selfId: 'self',
        serverTime: 1,
        peers: Array.from({ length: 20 }, (_, index) => ({ ...peer, id: `user-${index}` })),
      }).success,
    ).toBe(true)
    expect(
      multiplayerServerMessageSchema.safeParse({
        type: 'welcome',
        selfId: 'self',
        serverTime: 1,
        peers: Array.from({ length: 21 }, (_, index) => ({ ...peer, id: `user-${index}` })),
      }).success,
    ).toBe(false)
    expect(
      multiplayerServerMessageSchema.safeParse({
        type: 'peer-state',
        id: 'user-1',
        p: [0, 160, 0],
        yaw: 100,
        move: 1,
        at: 1000,
      }).success,
    ).toBe(true)
  })
})
