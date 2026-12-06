import {
  BEARING_BALL_HEIGHT_SEGMENTS,
  BEARING_BALL_WIDTH_SEGMENTS,
  BEARING_RING_SEGMENTS,
  GEAR_HOLE_SEGMENTS,
  GEAR_ROOT_SAMPLES,
  GEAR_TIP_SAMPLES,
  SPROCKET_HOLE_SEGMENTS,
  SPROCKET_SAMPLES_PER_TOOTH,
  bearingPlan,
  extrusionProfilePlan,
  gearHalfToothAngle,
  involute,
  involuteGearPlan,
  rackPlan,
  shaftPlan,
  sprocketPlan,
  type BearingGeometry,
  type ExtrusionProfileGeometry,
  type InvoluteGearGeometry,
  type RackGeometry,
  type ShaftGeometry,
  type SprocketGeometry,
} from '@snap3d/shared'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * B3 机械零件几何（C3.1 / C3.3）
 * ==============================
 *
 * 齿轮 / 链轮 / 型材都是「二维轮廓沿轴挤出」，这里统一走 `buildPrism`：
 * - 轮廓在 XZ 平面、沿 +Y 挤出并居中，符合场景轴类零件朝向；
 * - 外轮廓逆时针、内孔顺时针（调用方传入，内部统一反转孔保证法线朝孔心）；
 * - `twist` 让顶面相对底面旋转，用于斜齿轮；
 * - `capStart/capEnd` 控制两端封盖，型材可做开口。
 *
 * 齿条轮廓在 XY 平面、沿 Z 挤出，用 three 的 ExtrudeGeometry。
 * 三角面口径与 shared/mechanical.ts 的计划保守估计一致（估计值略大）。
 */

type Vec2 = [number, number]

const TAU = Math.PI * 2

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function dedupeLoop(points: Vec2[], epsilon = 1e-7): Vec2[] {
  const result: Vec2[] = []
  for (const point of points) {
    const last = result[result.length - 1]
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) <= epsilon) continue
    result.push(point)
  }
  const first = result[0]
  const last = result[result.length - 1]
  if (first && last && result.length > 1) {
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= epsilon) result.pop()
  }
  return result
}

function signedArea(points: Vec2[]): number {
  let area = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    area += a[0] * b[1] - b[0] * a[1]
  }
  return area / 2
}

interface PrismOptions {
  height: number
  heightSegments?: number
  /** 顶面相对底面的总扭转角（弧度）。 */
  twist?: number
  capStart?: boolean
  capEnd?: boolean
  /** UV 归一化尺度（默认取轮廓最大半径）。 */
  uvScale?: number
}

interface LoopBuffers {
  position: number[]
  uv: number[]
  index: number[]
}

/** 二维轮廓沿 Y 挤出；外轮廓需逆时针，孔可任意朝向（内部反转）。 */
function buildPrism(
  outerInput: Vec2[],
  holesInput: Vec2[][],
  options: PrismOptions,
): THREE.BufferGeometry {
  const outer = dedupeLoop(outerInput)
  if (outer.length < 3) throw new Error('挤出轮廓至少需要 3 个点')
  if (signedArea(outer) < 0) outer.reverse()

  const holes = holesInput
    .map((hole) => dedupeLoop(hole))
    .filter((hole) => hole.length >= 3)
    .map((hole) => (signedArea(hole) > 0 ? [...hole].reverse() : hole))

  const height = Math.max(0.0001, options.height)
  const heightSegments = Math.max(1, Math.round(options.heightSegments ?? 1))
  const twist = options.twist ?? 0
  const capStart = options.capStart ?? true
  const capEnd = options.capEnd ?? true
  const maxRadius = outer.reduce((max, point) => Math.max(max, Math.hypot(point[0], point[1])), 0)
  const uvScale = options.uvScale ?? (maxRadius > 0 ? 1 / (maxRadius * 2) : 1)
  const buffers: LoopBuffers = { position: [], uv: [], index: [] }

  const rotate = (point: Vec2, angle: number): Vec2 => {
    if (angle === 0) return point
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    return [point[0] * cos - point[1] * sin, point[0] * sin + point[1] * cos]
  }

  const loops = [outer, ...holes]
  const yBottom = -height / 2

  // —— 侧壁 ——
  for (const loop of loops) {
    const count = loop.length
    const ringBase: number[] = []
    for (let level = 0; level <= heightSegments; level += 1) {
      const t = level / heightSegments
      const y = yBottom + t * height
      const angle = twist * t
      for (let i = 0; i < count; i += 1) {
        const point = rotate(loop[i]!, angle)
        ringBase.push(buffers.position.length / 3)
        buffers.position.push(point[0], y, point[1])
        buffers.uv.push(i / count, t)
      }
    }
    for (let level = 0; level < heightSegments; level += 1) {
      for (let i = 0; i < count; i += 1) {
        const next = (i + 1) % count
        const a = ringBase[level * count + i]!
        const b = ringBase[(level + 1) * count + i]!
        const an = ringBase[level * count + next]!
        const bn = ringBase[(level + 1) * count + next]!
        buffers.index.push(a, b, bn, a, bn, an)
      }
    }
  }

  // —— 封盖（ShapeUtils 同时处理凹轮廓与孔） ——
  const contour = outer.map((point) => new THREE.Vector2(point[0], point[1]))
  const holeContours = holes.map((hole) =>
    hole.map((point) => new THREE.Vector2(point[0], point[1])),
  )
  const capFaces = THREE.ShapeUtils.triangulateShape(contour, holeContours)
  const combined = [...outer, ...holes.flat()]

  const addCap = (y: number, angle: number, flip: boolean) => {
    const base = buffers.position.length / 3
    for (const point of combined) {
      const rotated = rotate(point, angle)
      buffers.position.push(rotated[0], y, rotated[1])
      buffers.uv.push(0.5 + rotated[0] * uvScale, 0.5 + rotated[1] * uvScale)
    }
    for (const face of capFaces) {
      const [a, b, c] = face
      if (flip) buffers.index.push(base + a!, base + c!, base + b!)
      else buffers.index.push(base + a!, base + b!, base + c!)
    }
  }

  if (capStart) addCap(yBottom, 0, false)
  if (capEnd) addCap(yBottom + height, twist, true)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uv, 2))
  geometry.setIndex(buffers.index)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/** 渐开线齿轮外轮廓（逆时针）。 */
function gearContour(plan: ReturnType<typeof involuteGearPlan>): Vec2[] {
  const step = TAU / plan.teeth
  const half = gearHalfToothAngle(plan.teeth)
  const alpha = (plan.pressureAngle * Math.PI) / 180
  const invAlpha = involute(alpha)
  const startRadius = Math.max(plan.rootRadius, plan.baseRadius)
  const psi = (radius: number): number => {
    const clamped = Math.max(radius, plan.baseRadius)
    if (clamped <= 0) return half + invAlpha
    const angle = Math.acos(clamp(plan.baseRadius / clamped, -1, 1))
    return half + invAlpha - involute(angle)
  }
  const psiTip = Math.max(0.0001, psi(plan.tipRadius))
  const psiRoot = psi(plan.rootRadius)
  const points: Vec2[] = []

  for (let tooth = 0; tooth < plan.teeth; tooth += 1) {
    const center = tooth * step
    // 右齿面：齿根 → 齿顶。
    for (let i = 0; i < plan.samplesPerFlank; i += 1) {
      const t = i / (plan.samplesPerFlank - 1)
      const radius = startRadius + (plan.tipRadius - startRadius) * t
      const angle = center - psi(radius)
      points.push([radius * Math.cos(angle), radius * Math.sin(angle)])
    }
    // 齿顶圆弧。
    for (let i = 1; i < GEAR_TIP_SAMPLES; i += 1) {
      const t = i / (GEAR_TIP_SAMPLES - 1)
      const angle = center - psiTip + 2 * psiTip * t
      points.push([plan.tipRadius * Math.cos(angle), plan.tipRadius * Math.sin(angle)])
    }
    // 左齿面：齿顶 → 齿根。
    for (let i = plan.samplesPerFlank - 1; i >= 0; i -= 1) {
      const t = i / (plan.samplesPerFlank - 1)
      const radius = startRadius + (plan.tipRadius - startRadius) * t
      const angle = center + psi(radius)
      points.push([radius * Math.cos(angle), radius * Math.sin(angle)])
    }
    // 齿根圆弧。
    for (let i = 1; i <= GEAR_ROOT_SAMPLES; i += 1) {
      const t = i / GEAR_ROOT_SAMPLES
      const angle = center + psiRoot + (step - 2 * psiRoot) * t
      points.push([plan.rootRadius * Math.cos(angle), plan.rootRadius * Math.sin(angle)])
    }
  }

  return points
}

/** 齿轮孔（含可选键槽，逆时针；buildPrism 会反转成孔朝向）。 */
function gearHole(plan: ReturnType<typeof involuteGearPlan>): Vec2[] {
  const radius = plan.bore
  if (radius <= 0) return []
  const width = plan.keywayWidth
  if (width <= 0 || width >= radius * 1.9) {
    return Array.from({ length: GEAR_HOLE_SEGMENTS }, (_, i) => {
      const angle = (i / GEAR_HOLE_SEGMENTS) * TAU
      return [radius * Math.cos(angle), radius * Math.sin(angle)] as Vec2
    })
  }
  const halfWidth = Math.min(radius * 0.95, width / 2)
  const xInner = Math.sqrt(Math.max(0, radius * radius - halfWidth * halfWidth))
  const xOuter = xInner + plan.keywayDepth
  const start = Math.asin(halfWidth / radius)
  const end = TAU - start
  const arcSegments = GEAR_HOLE_SEGMENTS
  const points: Vec2[] = []
  for (let i = 0; i <= arcSegments; i += 1) {
    const angle = start + ((end - start) * i) / arcSegments
    points.push([radius * Math.cos(angle), radius * Math.sin(angle)])
  }
  // 键槽：从 -halfWidth 侧向外，再沿外沿回到 +halfWidth 侧。
  points.push([xOuter, -halfWidth], [xOuter, halfWidth])
  return points
}

export function buildInvoluteGearGeometry(geometry: InvoluteGearGeometry): THREE.BufferGeometry {
  const plan = involuteGearPlan(geometry.params)
  const twist =
    plan.helixAngle === 0
      ? 0
      : (plan.faceWidth * Math.tan((plan.helixAngle * Math.PI) / 180)) / plan.pitchRadius
  return buildPrism(gearContour(plan), plan.bore > 0 ? [gearHole(plan)] : [], {
    height: plan.faceWidth,
    heightSegments: plan.heightSegments,
    twist,
    capStart: true,
    capEnd: true,
  })
}

/** 齿条：XY 轮廓沿 Z 挤出；齿顶朝 +Y，总长沿 X。 */
export function buildRackGeometry(part: RackGeometry): THREE.BufferGeometry {
  const plan = rackPlan(part.params)
  const addendum = plan.addendum
  const dedendum = plan.dedendum
  const tipY = plan.height / 2
  const rootY = tipY - (addendum + dedendum)
  const bottomY = -plan.height / 2
  const halfPitch = plan.pitch / 2
  const alpha = (plan.pressureAngle * Math.PI) / 180
  const rootHalf = halfPitch / 2 + dedendum * Math.tan(alpha)
  const tipHalf = Math.max(plan.pitch * 0.06, halfPitch / 2 - addendum * Math.tan(alpha))
  const originX = -plan.length / 2

  const top: THREE.Vector2[] = []
  for (let tooth = 0; tooth < plan.teeth; tooth += 1) {
    const center = originX + (tooth + 0.5) * plan.pitch
    top.push(
      new THREE.Vector2(center - rootHalf, rootY),
      new THREE.Vector2(center - tipHalf, tipY),
      new THREE.Vector2(center + tipHalf, tipY),
      new THREE.Vector2(center + rootHalf, rootY),
    )
  }

  const shape = new THREE.Shape()
  shape.moveTo(originX, bottomY)
  shape.lineTo(originX + plan.length, bottomY)
  shape.lineTo(originX + plan.length, rootY)
  for (let i = top.length - 1; i >= 0; i -= 1) shape.lineTo(top[i]!.x, top[i]!.y)
  shape.lineTo(originX, bottomY)

  const mesh = new THREE.ExtrudeGeometry(shape, {
    depth: plan.faceWidth,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  })
  mesh.translate(0, 0, -plan.faceWidth / 2)
  mesh.computeVertexNormals()
  mesh.computeBoundingBox()
  mesh.computeBoundingSphere()
  return mesh
}

/** 链轮：极坐标径向轮廓，沿 Y 挤出。 */
export function buildSprocketGeometry(geometry: SprocketGeometry): THREE.BufferGeometry {
  const plan = sprocketPlan(geometry.params)
  const step = TAU / plan.teeth
  const points: Vec2[] = []
  for (let tooth = 0; tooth < plan.teeth; tooth += 1) {
    for (let i = 0; i < SPROCKET_SAMPLES_PER_TOOTH; i += 1) {
      const t = i / SPROCKET_SAMPLES_PER_TOOTH
      const angle = tooth * step + t * step
      const bump = 0.5 + 0.5 * Math.cos(TAU * (t - 0.5))
      const radius = plan.rootRadius + (plan.tipRadius - plan.rootRadius) * bump
      points.push([radius * Math.cos(angle), radius * Math.sin(angle)])
    }
  }
  const holes: Vec2[][] = []
  if (plan.bore > 0) {
    holes.push(
      Array.from({ length: SPROCKET_HOLE_SEGMENTS }, (_, i) => {
        const angle = (i / SPROCKET_HOLE_SEGMENTS) * TAU
        return [plan.bore * Math.cos(angle), plan.bore * Math.sin(angle)] as Vec2
      }),
    )
  }
  return buildPrism(points, holes, { height: plan.thickness })
}

/** 轴：两端倒角圆柱，沿 Y。 */
export function buildShaftGeometry(geometry: ShaftGeometry): THREE.BufferGeometry {
  const plan = shaftPlan(geometry.params)
  const radius = plan.diameter / 2
  const endRadius = Math.max(0.0001, radius - plan.chamfer)
  const half = plan.length / 2
  const inset = Math.min(plan.chamfer, half * 0.49)
  const levels: Array<{ y: number; radius: number }> = [
    { y: -half, radius: endRadius },
    { y: -half + inset, radius },
    { y: half - inset, radius },
    { y: half, radius: endRadius },
  ]
  const segments = plan.radialSegments
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const ringBase: number[] = []

  for (const level of levels) {
    ringBase.push(position.length / 3)
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * TAU
      position.push(level.radius * Math.cos(angle), level.y, level.radius * Math.sin(angle))
      uv.push(i / segments, (level.y + half) / plan.length)
    }
  }
  for (let level = 0; level < levels.length - 1; level += 1) {
    for (let i = 0; i < segments; i += 1) {
      const next = (i + 1) % segments
      const a = ringBase[level]! + i
      const an = ringBase[level]! + next
      const b = ringBase[level + 1]! + i
      const bn = ringBase[level + 1]! + next
      index.push(a, b, bn, a, bn, an)
    }
  }
  // 端盖：反向三角，法线朝外。
  const bottomCenter = position.length / 3
  position.push(0, -half, 0)
  uv.push(0.5, 0.5)
  for (let i = 0; i < segments; i += 1) {
    const next = (i + 1) % segments
    index.push(bottomCenter, ringBase[0]! + i, ringBase[0]! + next)
  }
  const topCenter = position.length / 3
  position.push(0, half, 0)
  uv.push(0.5, 0.5)
  const topBase = ringBase[levels.length - 1]!
  for (let i = 0; i < segments; i += 1) {
    const next = (i + 1) % segments
    index.push(topCenter, topBase + next, topBase + i)
  }

  const buffer = new THREE.BufferGeometry()
  buffer.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  buffer.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  buffer.setIndex(index)
  buffer.computeVertexNormals()
  buffer.computeBoundingBox()
  buffer.computeBoundingSphere()
  return buffer
}

/** 铝型材截面：四边 T 槽 + 中心孔，沿 Y 挤出。 */
export function buildExtrusionProfileGeometry(
  geometry: ExtrusionProfileGeometry,
): THREE.BufferGeometry {
  const plan = extrusionProfilePlan(geometry.params, geometry.series)
  const spec = plan.spec
  const half = spec.size / 2
  const sw = spec.slot / 2
  const hw = spec.slotHead / 2
  const depth = Math.min(spec.slotDepth, half * 0.6)
  const neck = depth * 0.45

  // 单边局部坐标 (u 沿边 0..size, v 向内 0..depth)。
  const edge: Vec2[] = [
    [0, 0],
    [half - sw, 0],
    [half - sw, neck],
    [half - hw, neck],
    [half - hw, depth],
    [half + hw, depth],
    [half + hw, neck],
    [half + sw, neck],
    [half + sw, 0],
    [spec.size, 0],
  ]
  const transform = (u: number, v: number, side: number): Vec2 => {
    if (side === 0) return [-half + u, -half + v]
    if (side === 1) return [half - v, -half + u]
    if (side === 2) return [half - u, half - v]
    return [-half + v, half - u]
  }
  const outline: Vec2[] = []
  for (let side = 0; side < 4; side += 1) {
    for (const [u, v] of edge) outline.push(transform(u, v, side))
  }

  const bore = Array.from({ length: 48 }, (_, i) => {
    const angle = (i / 48) * TAU
    return [spec.bore * Math.cos(angle), spec.bore * Math.sin(angle)] as Vec2
  })

  return buildPrism(outline, [bore], {
    height: plan.length,
    capStart: plan.capStart,
    capEnd: plan.capEnd,
  })
}

/** 轴承：内外圈环形棱柱 + 均布滚珠，沿 Y 轴、宽度居中。 */
export function buildBearingGeometry(geometry: BearingGeometry): THREE.BufferGeometry {
  const plan = bearingPlan(geometry.params)
  const circle = (radius: number): Vec2[] =>
    Array.from({ length: BEARING_RING_SEGMENTS }, (_, i) => {
      const angle = (i / BEARING_RING_SEGMENTS) * TAU
      return [radius * Math.cos(angle), radius * Math.sin(angle)] as Vec2
    })

  const outerRing = buildPrism(
    circle(plan.outerRadius),
    [circle(Math.max(plan.innerRadius, plan.outerRadius - plan.ringThickness))],
    { height: plan.width },
  )
  const innerRing = buildPrism(
    circle(plan.innerRadius + plan.ringThickness),
    [circle(plan.innerRadius)],
    { height: plan.width },
  )

  const parts: THREE.BufferGeometry[] = [outerRing, innerRing]
  for (let i = 0; i < plan.ballCount; i += 1) {
    const angle = (i / plan.ballCount) * TAU
    const ball = new THREE.SphereGeometry(
      plan.ballRadius,
      BEARING_BALL_WIDTH_SEGMENTS,
      BEARING_BALL_HEIGHT_SEGMENTS,
    )
    ball.translate(plan.pitchRadius * Math.cos(angle), 0, plan.pitchRadius * Math.sin(angle))
    parts.push(ball)
  }

  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  if (!merged) return outerRing
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}
