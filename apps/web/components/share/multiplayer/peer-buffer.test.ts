import { describe, expect, it } from 'vitest'

import { PeerBuffer, shortestYawDelta, type PeerSample } from './peer-buffer'

function sample(at: number, x: number, yaw = 0, moving = true): PeerSample {
  return { position: [x, 0, 0], yaw, moving, at }
}

describe('peer buffer', () => {
  it('returns null before any sample arrives', () => {
    expect(new PeerBuffer().sample(1000)).toBeNull()
  })

  it('interpolates between two samples with a 120ms delay', () => {
    const buffer = new PeerBuffer()
    buffer.push(sample(0, 0))
    buffer.push(sample(100, 10))
    // now=160 → 渲染时间 40ms，正好处在两个样本之间。
    expect(buffer.sample(160)?.position[0]).toBeCloseTo(4, 5)
    expect(buffer.sample(160)?.yaw).toBe(0)
  })

  it('keeps samples ordered when packets arrive out of order', () => {
    const buffer = new PeerBuffer()
    buffer.push(sample(100, 10))
    buffer.push(sample(0, 0))
    buffer.push(sample(50, 5))
    expect(buffer.sample(170)?.position[0]).toBeCloseTo(5, 5)
  })

  it('extrapolates at most 250ms past the newest sample', () => {
    const buffer = new PeerBuffer()
    buffer.push(sample(0, 0))
    buffer.push(sample(100, 10))
    // renderAt = 100 + 1000，速度 0.1/m，最多外推 250ms。
    expect(buffer.sample(100 + 120 + 1000)?.position[0]).toBeCloseTo(35, 5)
  })

  it('marks peers offline after 3s without packets', () => {
    const buffer = new PeerBuffer()
    buffer.push(sample(100, 1))
    expect(buffer.isStale(1100)).toBe(false)
    expect(buffer.isStale(100 + 3001)).toBe(true)
    expect(buffer.lastSeen).toBe(100)
  })

  it('interpolates yaw along the shortest arc', () => {
    const buffer = new PeerBuffer()
    buffer.push(sample(0, 0, 3))
    buffer.push(sample(100, 0, -3))
    const yaw = buffer.sample(160)?.yaw ?? 0
    // 3 → -3 的最短弧跨过 π，插值结果应落在 (π, 2π) 区间而不是 0 附近。
    expect(Math.abs(shortestYawDelta(yaw, -3))).toBeLessThan(Math.PI)
    expect(Math.abs(yaw)).toBeGreaterThan(3)
  })
})
