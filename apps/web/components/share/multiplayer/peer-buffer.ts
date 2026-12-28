import {
  MULTIPLAYER_EXTRAPOLATE_MAX_MS,
  MULTIPLAYER_INTERPOLATION_DELAY_MS,
  MULTIPLAYER_PEER_TIMEOUT_MS,
  type QuantizedPosition,
} from '@snap3d/shared'

export interface PeerSample {
  position: [number, number, number]
  yaw: number
  moving: boolean
  /** 本地收到该样本的时间（毫秒），避免各端时钟偏差。 */
  at: number
}

export interface PeerPose {
  position: [number, number, number]
  yaw: number
  moving: boolean
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

/** 取最短旋转弧，避免 yaw 在 0/2π 处反向转一圈。 */
export function shortestYawDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2)
  if (delta > Math.PI) delta -= Math.PI * 2
  if (delta < -Math.PI) delta += Math.PI * 2
  return delta
}

/**
 * 每个远端玩家维护 120ms 延迟的双点插值；新包到达即推进，
 * 超过 250ms 不再外推，超过 3s 无包判定离线。
 */
export class PeerBuffer {
  private samples: PeerSample[] = []

  push(sample: PeerSample): void {
    this.samples.push(sample)
    this.samples.sort((a, b) => a.at - b.at)
    // 只保留最近 4 个点，足以覆盖 120ms 延迟与短暂乱序。
    if (this.samples.length > 4) this.samples.splice(0, this.samples.length - 4)
  }

  get lastSeen(): number {
    return this.samples.length === 0 ? 0 : this.samples[this.samples.length - 1]!.at
  }

  isStale(now: number): boolean {
    return this.samples.length === 0 || now - this.lastSeen > MULTIPLAYER_PEER_TIMEOUT_MS
  }

  sample(now: number): PeerPose | null {
    if (this.samples.length === 0) return null
    const newest = this.samples[this.samples.length - 1]!
    const renderAt = now - MULTIPLAYER_INTERPOLATION_DELAY_MS
    const oldest = this.samples[0]!
    if (renderAt <= oldest.at) return poseOf(oldest)
    if (renderAt >= newest.at) {
      return this.extrapolate(
        oldest === newest ? null : this.samples[this.samples.length - 2]!,
        newest,
        renderAt,
      )
    }
    for (let index = 1; index < this.samples.length; index += 1) {
      const next = this.samples[index]!
      const previous = this.samples[index - 1]!
      if (next.at >= renderAt) return interpolate(previous, next, renderAt)
    }
    return poseOf(newest)
  }

  private extrapolate(previous: PeerSample | null, newest: PeerSample, renderAt: number): PeerPose {
    if (!previous) return poseOf(newest)
    const span = newest.at - previous.at
    if (span <= 0) return poseOf(newest)
    const ahead = Math.min(renderAt - newest.at, MULTIPLAYER_EXTRAPOLATE_MAX_MS)
    const ratio = ahead / span
    return {
      position: [
        newest.position[0] + (newest.position[0] - previous.position[0]) * ratio,
        newest.position[1] + (newest.position[1] - previous.position[1]) * ratio,
        newest.position[2] + (newest.position[2] - previous.position[2]) * ratio,
      ],
      yaw: newest.yaw + shortestYawDelta(previous.yaw, newest.yaw) * ratio,
      moving: newest.moving,
    }
  }
}

function poseOf(sample: PeerSample): PeerPose {
  return { position: sample.position, yaw: sample.yaw, moving: sample.moving }
}

function interpolate(previous: PeerSample, next: PeerSample, renderAt: number): PeerPose {
  const span = next.at - previous.at
  const t = span <= 0 ? 1 : (renderAt - previous.at) / span
  return {
    position: [
      lerp(previous.position[0], next.position[0], t),
      lerp(previous.position[1], next.position[1], t),
      lerp(previous.position[2], next.position[2], t),
    ],
    yaw: previous.yaw + shortestYawDelta(previous.yaw, next.yaw) * t,
    moving: t >= 1 ? next.moving : previous.moving,
  }
}

/** 把协议里的量化坐标还原成米，供插值器直接消费。 */
export function sampleFromQuantized(
  position: QuantizedPosition,
  yaw: number,
  moving: boolean,
  at: number,
): PeerSample {
  return {
    position: [position[0] / 100, position[1] / 100, position[2] / 100],
    yaw,
    moving,
    at,
  }
}
