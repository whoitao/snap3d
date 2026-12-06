import {
  fastenerPlanFromGeometry,
  type FastenerPlan,
  type FastenerRingPiece,
  type FastenerThreadPiece,
  type FastenerWellPiece,
  type ProceduralGeometry,
} from '@snap3d/shared'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * B2 · 程序化紧固件（C2.1/C2.2）
 * ================================
 *
 * 几何由 `fastenerPlanFromGeometry` 给出的「零件计划」驱动，三角面数与
 * `asset-metrics` / 场景预算完全同源。零件沿 +Y，底面在 y=0，最后整体平移
 * -totalHeight/2，与其它程序化形状一致以包围盒中心为原点。
 *
 * - 六角/圆环棱柱：手写环形网格（可带内孔、顶盖开口、倒角），外楔面平直；
 * - 内六角沉孔：顶盖开口 + 下挖井（侧壁 + 底面）；
 * - 螺纹：螺旋线 TubeGeometry + 两端小球封口，收尾不留破面。
 */

const TAU = Math.PI * 2

function hexRadius(apothem: number, angle: number): number {
  const sector = Math.PI / 3
  const mod = ((angle % sector) + sector) % sector
  return apothem / Math.cos(mod - sector / 2)
}

function boundaryRadius(shape: 'circle' | 'hex', radius: number, angle: number): number {
  return shape === 'hex' ? hexRadius(radius, angle) : radius
}

/** 四边形 (a,b,c,d) 拆两三角；调用方保证逆时针（朝外/朝上）。 */
function pushQuad(index: number[], a: number, b: number, c: number, d: number): void {
  index.push(a, b, c, a, c, d)
}

interface RingBuffers {
  position: number[]
  uv: number[]
  index: number[]
}

function buildRing(piece: FastenerRingPiece): THREE.BufferGeometry {
  const buffers: RingBuffers = { position: [], uv: [], index: [] }
  const segments = Math.max(3, piece.segments)
  const levels = piece.levels
  const maxOuter = Math.max(...levels.map((level) => level.radius))
  const uvScale = maxOuter > 0 ? 1 / (maxOuter * 2) : 1

  // —— 外壁（朝外） ——
  const outerBase: number[] = []
  for (let li = 0; li < levels.length; li += 1) {
    const level = levels[li]!
    const y = piece.yStart + level.t * piece.height
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * TAU
      const r = boundaryRadius(piece.outerShape, level.radius, angle)
      outerBase.push(buffers.position.length / 3)
      buffers.position.push(r * Math.cos(angle), y, r * Math.sin(angle))
      buffers.uv.push(i / segments, level.t)
    }
  }
  for (let li = 0; li < levels.length - 1; li += 1) {
    for (let i = 0; i < segments; i += 1) {
      const next = (i + 1) % segments
      const a = outerBase[li * segments + i]!
      const aNext = outerBase[li * segments + next]!
      const b = outerBase[(li + 1) * segments + i]!
      const bNext = outerBase[(li + 1) * segments + next]!
      // (a, bNext, aNext) + (a, b, bNext)
      buffers.index.push(a, bNext, aNext, a, b, bNext)
    }
  }

  // —— 内孔壁（朝内） ——
  if (piece.hole !== undefined) {
    const innerBase: number[] = []
    for (let li = 0; li < levels.length; li += 1) {
      const level = levels[li]!
      const y = piece.yStart + level.t * piece.height
      for (let i = 0; i < segments; i += 1) {
        const angle = (i / segments) * TAU
        innerBase.push(buffers.position.length / 3)
        buffers.position.push(piece.hole * Math.cos(angle), y, piece.hole * Math.sin(angle))
        buffers.uv.push(i / segments, level.t)
      }
    }
    for (let li = 0; li < levels.length - 1; li += 1) {
      for (let i = 0; i < segments; i += 1) {
        const next = (i + 1) % segments
        const a = innerBase[li * segments + i]!
        const aNext = innerBase[li * segments + next]!
        const b = innerBase[(li + 1) * segments + i]!
        const bNext = innerBase[(li + 1) * segments + next]!
        // 反向：法线指向轴心。
        buffers.index.push(a, aNext, bNext, a, bNext, b)
      }
    }
  }

  const outerRing = (levelIndex: number): number[] =>
    Array.from({ length: segments }, (_, i) => outerBase[levelIndex * segments + i]!)

  // —— 底盖 ——
  if (piece.capBottom) {
    const ring = outerRing(0)
    const y = piece.yStart
    if (piece.hole !== undefined) {
      for (let i = 0; i < segments; i += 1) {
        const next = (i + 1) % segments
        const angle = (i / segments) * TAU
        const angleNext = ((i + 1) / segments) * TAU
        const inner = buffers.position.length / 3
        buffers.position.push(piece.hole * Math.cos(angle), y, piece.hole * Math.sin(angle))
        buffers.uv.push(
          0.5 + piece.hole * Math.cos(angle) * uvScale,
          0.5 + piece.hole * Math.sin(angle) * uvScale,
        )
        const innerNext = buffers.position.length / 3
        buffers.position.push(piece.hole * Math.cos(angleNext), y, piece.hole * Math.sin(angleNext))
        buffers.uv.push(
          0.5 + piece.hole * Math.cos(angleNext) * uvScale,
          0.5 + piece.hole * Math.sin(angleNext) * uvScale,
        )
        pushQuad(buffers.index, ring[i]!, ring[next]!, inner, innerNext)
      }
    } else {
      const center = buffers.position.length / 3
      buffers.position.push(0, y, 0)
      buffers.uv.push(0.5, 0.5)
      for (let i = 0; i < segments; i += 1) {
        const next = (i + 1) % segments
        buffers.index.push(center, ring[i]!, ring[next]!)
      }
    }
  }

  // —— 顶盖 ——
  if (piece.capTop) {
    const topIndex = levels.length - 1
    const ring = outerRing(topIndex)
    const y = piece.yStart + piece.height
    const innerShape = piece.hole !== undefined ? 'circle' : piece.capHole?.shape
    const innerRadius = piece.hole ?? piece.capHole?.radius
    if (innerShape !== undefined && innerRadius !== undefined) {
      for (let i = 0; i < segments; i += 1) {
        const next = (i + 1) % segments
        const angle = (i / segments) * TAU
        const angleNext = ((i + 1) / segments) * TAU
        const r = boundaryRadius(innerShape, innerRadius, angle)
        const rNext = boundaryRadius(innerShape, innerRadius, angleNext)
        const inner = buffers.position.length / 3
        buffers.position.push(r * Math.cos(angle), y, r * Math.sin(angle))
        buffers.uv.push(0.5 + r * Math.cos(angle) * uvScale, 0.5 + r * Math.sin(angle) * uvScale)
        const innerNext = buffers.position.length / 3
        buffers.position.push(rNext * Math.cos(angleNext), y, rNext * Math.sin(angleNext))
        buffers.uv.push(
          0.5 + rNext * Math.cos(angleNext) * uvScale,
          0.5 + rNext * Math.sin(angleNext) * uvScale,
        )
        // 朝上：(o_i, inner_i, inner_next) + (o_i, inner_next, o_next)
        buffers.index.push(ring[i]!, inner, innerNext, ring[i]!, innerNext, ring[next]!)
      }
    } else {
      const center = buffers.position.length / 3
      buffers.position.push(0, y, 0)
      buffers.uv.push(0.5, 0.5)
      for (let i = 0; i < segments; i += 1) {
        const next = (i + 1) % segments
        buffers.index.push(center, ring[next]!, ring[i]!)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uv, 2))
  geometry.setIndex(buffers.index)
  return geometry
}

function buildWell(piece: FastenerWellPiece): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  const segments = Math.max(3, piece.segments)
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const yBottom = piece.yStart
  const yTop = piece.yStart + piece.height
  const maxRadius = piece.radius

  const bottomRing: number[] = []
  const topRing: number[] = []
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * TAU
    const r = boundaryRadius(piece.shape, piece.radius, angle)
    bottomRing.push(position.length / 3)
    position.push(r * Math.cos(angle), yBottom, r * Math.sin(angle))
    uv.push(
      0.5 + (r * Math.cos(angle)) / (maxRadius * 2),
      0.5 + (r * Math.sin(angle)) / (maxRadius * 2),
    )
  }
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * TAU
    const r = boundaryRadius(piece.shape, piece.radius, angle)
    topRing.push(position.length / 3)
    position.push(r * Math.cos(angle), yTop, r * Math.sin(angle))
    uv.push(i / segments, 1)
  }
  for (let i = 0; i < segments; i += 1) {
    const next = (i + 1) % segments
    // 内壁朝轴心。
    index.push(
      bottomRing[i]!,
      bottomRing[next]!,
      topRing[next]!,
      bottomRing[i]!,
      topRing[next]!,
      topRing[i]!,
    )
  }
  // 井底朝上。
  const center = position.length / 3
  position.push(0, yBottom, 0)
  uv.push(0.5, 0.5)
  for (let i = 0; i < segments; i += 1) {
    const next = (i + 1) % segments
    index.push(center, bottomRing[next]!, bottomRing[i]!)
  }

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

class HelixCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly radius: number,
    private readonly yStart: number,
    private readonly height: number,
    private readonly turns: number,
  ) {
    super()
  }

  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const angle = t * this.turns * TAU
    return target.set(
      Math.cos(angle) * this.radius,
      this.yStart + t * this.height,
      Math.sin(angle) * this.radius,
    )
  }
}

function buildThread(piece: FastenerThreadPiece): THREE.BufferGeometry[] {
  const result: THREE.BufferGeometry[] = []
  if (piece.height <= 0 || piece.tubularSegments < 2 || piece.turns <= 0) return result

  const yStart = piece.yStart + piece.tubeRadius
  const curve = new HelixCurve(piece.centerRadius, yStart, piece.height, piece.turns)
  result.push(
    new THREE.TubeGeometry(
      curve,
      piece.tubularSegments,
      piece.tubeRadius,
      piece.radialSegments,
      false,
    ),
  )

  if (piece.capWidthSegments > 0 && piece.capHeightSegments > 0) {
    const capGeometry = () =>
      new THREE.SphereGeometry(piece.tubeRadius, piece.capWidthSegments, piece.capHeightSegments)
    const start = capGeometry()
    start.translate(piece.centerRadius, yStart, 0)
    result.push(start)
    const end = capGeometry()
    end.translate(piece.centerRadius, yStart + piece.height, 0)
    result.push(end)
  }
  return result
}

function buildParts(plan: FastenerPlan): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = []
  for (const piece of plan.pieces) {
    if (piece.kind === 'ring') parts.push(buildRing(piece))
    else if (piece.kind === 'well') parts.push(buildWell(piece))
    else parts.push(...buildThread(piece))
  }
  return parts
}

/**
 * 统一入口：输出以包围盒中心为原点的合并几何（非索引，平直着色）。
 * 合并前按计划给出的 yStart 平移每个零件，保证同一份计划可复现。
 */
export function buildThreadedFastenerGeometry(
  geometry: Extract<ProceduralGeometry, { shape: 'threadedFastener' }>,
  paramsOverride?: Readonly<Record<string, number>>,
): THREE.BufferGeometry {
  const plan = fastenerPlanFromGeometry({
    ...geometry,
    params: paramsOverride ?? geometry.params,
  })
  const parts = buildParts(plan)

  const nonIndexed = parts.map((part) => {
    const expanded = part.index ? part.toNonIndexed() : part
    if (expanded !== part) part.dispose()
    // 手写环/井只有 position+uv，Tube/Sphere 还带 normal；合并前统一删掉 normal，
    // 合并后再按平直着色计算一次，避免 mergeGeometries 因属性不一致失败。
    expanded.deleteAttribute('normal')
    return expanded
  })

  const merged = mergeGeometries(nonIndexed, false)
  for (const part of nonIndexed) part.dispose()
  if (!merged) throw new Error('紧固件几何合并失败')

  merged.translate(0, -plan.dimensions.totalHeight / 2, 0)
  merged.computeVertexNormals()
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}
