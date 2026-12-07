import type { PathMotionConfig } from './schema-v3'

/**
 * 沿路径动效计算（V2.2 · path）
 * ============================
 *
 * 纯数学模块：把平面路径点集构建为带弧长表的稠密折线，并提供按弧长采样、
 * 子节点初始相位投影与开放/闭合路径的距离解析。编辑器与分享页必须共用，
 * 保证预览和发布一致；不依赖 React / three。
 */

const SUBDIVISIONS = 16
const MIN_SEGMENT = 1e-6
const CR_ALPHA = 0.5

export interface PathModel {
  plane: PathMotionConfig['plane']
  mode: PathMotionConfig['mode']
  loop: PathMotionConfig['loop']
  /** 稠密采样点对（u, v），长度为 `2 × 采样数`。 */
  points: Float64Array
  /** 每个采样点对应的累积弧长。 */
  cumulative: Float64Array
  totalLength: number
}

export interface PathSample {
  /** 平面内坐标（u, v）。 */
  u: number
  v: number
  /** 切线方向角（弧度，atan2(dv, du)）。 */
  angle: number
}

function dist(a: readonly [number, number], b: readonly [number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1])
}

/** Centripetal Catmull-Rom（Barry–Goldman 形式），alpha = 0.5。 */
function catmullRom(
  p0: readonly [number, number],
  p1: readonly [number, number],
  p2: readonly [number, number],
  p3: readonly [number, number],
  t: number,
): [number, number] {
  const d01 = Math.max(Math.pow(dist(p0, p1), CR_ALPHA), 1e-4)
  const d12 = Math.max(Math.pow(dist(p1, p2), CR_ALPHA), 1e-4)
  const d23 = Math.max(Math.pow(dist(p2, p3), CR_ALPHA), 1e-4)
  const t0 = 0
  const t1 = t0 + d01
  const t2 = t1 + d12
  const t3 = t2 + d23
  const tt = t1 + (t2 - t1) * t

  const mix = (a: number, b: number, ta: number, tb: number): number =>
    ((tb - tt) * a + (tt - ta) * b) / (tb - ta)

  const a1x = mix(p0[0], p1[0], t0, t1)
  const a1y = mix(p0[1], p1[1], t0, t1)
  const a2x = mix(p1[0], p2[0], t1, t2)
  const a2y = mix(p1[1], p2[1], t1, t2)
  const a3x = mix(p2[0], p3[0], t2, t3)
  const a3y = mix(p2[1], p3[1], t2, t3)

  const b1x = mix(a1x, a2x, t0, t2)
  const b1y = mix(a1y, a2y, t0, t2)
  const b2x = mix(a2x, a3x, t1, t3)
  const b2y = mix(a2y, a3y, t1, t3)

  return [mix(b1x, b2x, t1, t2), mix(b1y, b2y, t1, t2)]
}

function pushPoint(out: number[], u: number, v: number): void {
  const n = out.length
  if (n >= 2 && Math.abs(out[n - 2] - u) < 1e-9 && Math.abs(out[n - 1] - v) < 1e-9) return
  out.push(u, v)
}

/** 按配置构建路径模型（弧长表 + 稠密采样）。 */
export function buildPathMotion(config: PathMotionConfig): PathModel {
  const source = config.points
  const closed = config.mode === 'closed'
  const out: number[] = []

  if (config.curve === 'polyline') {
    for (const point of source) pushPoint(out, point[0], point[1])
    if (closed && source.length > 2) pushPoint(out, source[0][0], source[0][1])
  } else {
    const n = source.length
    if (n === 1) {
      pushPoint(out, source[0][0], source[0][1])
    } else if (closed && n > 2) {
      for (let i = 0; i < n; i += 1) {
        const p0 = source[(i - 1 + n) % n]
        const p1 = source[i]
        const p2 = source[(i + 1) % n]
        const p3 = source[(i + 2) % n]
        pushPoint(out, p1[0], p1[1])
        for (let k = 1; k <= SUBDIVISIONS; k += 1) {
          const [u, v] = catmullRom(p0, p1, p2, p3, k / SUBDIVISIONS)
          pushPoint(out, u, v)
        }
      }
      // 闭合：补齐回到首点的最后一段。
      pushPoint(out, source[0][0], source[0][1])
    } else {
      for (let i = 0; i < n - 1; i += 1) {
        const p0 = source[Math.max(0, i - 1)]
        const p1 = source[i]
        const p2 = source[i + 1]
        const p3 = source[Math.min(n - 1, i + 2)]
        pushPoint(out, p1[0], p1[1])
        for (let k = 1; k <= SUBDIVISIONS; k += 1) {
          const [u, v] = catmullRom(p0, p1, p2, p3, k / SUBDIVISIONS)
          pushPoint(out, u, v)
        }
      }
      const last = source[n - 1]
      pushPoint(out, last[0], last[1])
    }
  }

  const count = Math.floor(out.length / 2)
  const points = new Float64Array(out)
  const cumulative = new Float64Array(Math.max(count, 1))
  let total = 0
  for (let i = 1; i < count; i += 1) {
    total += Math.hypot(
      points[i * 2] - points[(i - 1) * 2],
      points[i * 2 + 1] - points[(i - 1) * 2 + 1],
    )
    cumulative[i] = total
  }

  return {
    plane: config.plane,
    mode: config.mode,
    loop: config.loop,
    points,
    cumulative,
    totalLength: total,
  }
}

/** 闭合取模，开放钳制在 [0, L]，pingpong 在端点反射。 */
export function resolvePathDistance(
  model: PathModel,
  startDistance: number,
  speed: number,
  timeSec: number,
  phaseDeg = 0,
): number {
  const total = model.totalLength
  if (!(total > MIN_SEGMENT)) return 0
  const phase = (phaseDeg / 360) * total
  const raw = startDistance + phase + speed * timeSec

  if (model.mode === 'closed') {
    return ((raw % total) + total) % total
  }
  if (model.loop === 'clamp') {
    return Math.min(total, Math.max(0, raw))
  }
  const cycle = total * 2
  const wrapped = ((raw % cycle) + cycle) % cycle
  return wrapped <= total ? wrapped : cycle - wrapped
}

function segmentAt(model: PathModel, distance: number): number {
  const { cumulative } = model
  let low = 0
  let high = cumulative.length - 1
  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2)
    if (cumulative[mid] <= distance) low = mid
    else high = mid - 1
  }
  return low
}

/** 取弧长处的平面坐标；闭合路径自动绕回，开放路径钳制到端点。 */
function pointAtDistance(model: PathModel, distance: number): [number, number] {
  const count = Math.floor(model.points.length / 2)
  if (count === 0) return [0, 0]
  const total = model.totalLength
  if (!(total > MIN_SEGMENT)) return [model.points[0], model.points[1]]

  let d = distance
  if (model.mode === 'closed') d = ((d % total) + total) % total
  else d = Math.min(total, Math.max(0, d))

  const index = Math.min(segmentAt(model, d), count - 2)
  const start = model.cumulative[index]
  const end = model.cumulative[index + 1]
  const span = end - start
  const t = span > MIN_SEGMENT ? Math.min(1, Math.max(0, (d - start) / span)) : 0
  const u0 = model.points[index * 2]
  const v0 = model.points[index * 2 + 1]
  const u1 = model.points[(index + 1) * 2]
  const v1 = model.points[(index + 1) * 2 + 1]
  return [u0 + (u1 - u0) * t, v0 + (v1 - v0) * t]
}

/** 按弧长采样平面位置与切线角。切线用中心差分，保证闭合接缝处连续。 */
export function samplePathMotion(model: PathModel, distance: number): PathSample {
  const count = Math.floor(model.points.length / 2)
  if (count === 0) return { u: 0, v: 0, angle: 0 }
  if (!(model.totalLength > MIN_SEGMENT)) {
    return { u: model.points[0], v: model.points[1], angle: 0 }
  }

  const total = model.totalLength
  const d = Math.min(total, Math.max(0, distance))
  const [u, v] = pointAtDistance(model, d)

  const epsilon = Math.max(total * 1e-5, 1e-5)
  const [bu, bv] = pointAtDistance(model, d - epsilon)
  const [au, av] = pointAtDistance(model, d + epsilon)
  const angle = Math.atan2(av - bv, au - bu)

  return { u, v, angle }
}

/** 把平面内一点投影到路径上，返回弧长与切线角（用于 fromPosition 相位）。 */
export function projectOntoPathMotion(
  model: PathModel,
  u: number,
  v: number,
): { distance: number; angle: number } {
  const count = Math.floor(model.points.length / 2)
  if (count < 2 || !(model.totalLength > MIN_SEGMENT)) {
    return { distance: 0, angle: 0 }
  }

  let bestDistance = Number.POSITIVE_INFINITY
  let bestArc = 0
  let bestAngle = 0

  for (let i = 0; i < count - 1; i += 1) {
    const ax = model.points[i * 2]
    const ay = model.points[i * 2 + 1]
    const bx = model.points[(i + 1) * 2]
    const by = model.points[(i + 1) * 2 + 1]
    const dx = bx - ax
    const dy = by - ay
    const lengthSq = dx * dx + dy * dy
    let t = 0
    if (lengthSq > MIN_SEGMENT) {
      t = ((u - ax) * dx + (v - ay) * dy) / lengthSq
      t = Math.min(1, Math.max(0, t))
    }
    const px = ax + dx * t
    const py = ay + dy * t
    const distanceSq = (u - px) * (u - px) + (v - py) * (v - py)
    if (distanceSq < bestDistance) {
      bestDistance = distanceSq
      bestArc = model.cumulative[i] + Math.sqrt(lengthSq) * t
      bestAngle = Math.atan2(dy, dx)
    }
  }

  return { distance: bestArc, angle: bestAngle }
}
