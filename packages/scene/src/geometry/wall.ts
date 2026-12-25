import {
  cylinderWallArcLength,
  cylinderWallSegments,
  wallOpeningHeight,
  type CylinderWallGeometry,
  type WallGeometry,
  type WallOpening,
} from '@snap3d/shared'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * 墙体几何：矩形外轮廓 + 若干矩形/拱形洞口，一次挤出成单个 mesh。
 *
 * 局部坐标：
 * - X = 墙长，范围 [-width/2, width/2]
 * - Y = 墙高，范围 [-height/2, height/2]
 * - Z = 墙厚，范围 [-thickness/2, thickness/2]
 *
 * 洞口 x 存的是“中心距墙左端”，这里再转成局部 X。
 * 落地门洞是外轮廓上的缺口（notch），不是 hole——hole 必须完全在轮廓内部。
 * 窗洞/拱窗仍是 hole；拱顶用半圆采样，避免 Path.absarc 的方向问题。
 */

const EPSILON = 1e-6
const MIN_SIZE = 0.01

type Point = readonly [number, number]

interface LocalOpening {
  left: number
  right: number
  bottom: number
  top: number
  kind: 'window' | 'door'
  shape: 'rect' | 'arch' | 'circle'
  width: number
  height: number
}

function safeSize(value: number, fallback: number): number {
  return Number.isFinite(value) && value > MIN_SIZE ? value : fallback
}

function safeSegments(value: number): number {
  return Number.isFinite(value) ? Math.min(64, Math.max(4, Math.floor(value))) : 16
}

/**
 * 洞口是否可生成：与 shared 校验保持同一套边界规则，非法数据直接跳过，
 * 避免自交轮廓让整面墙消失。
 */
function openingLocal(
  opening: WallOpening,
  wallWidth: number,
  wallHeight: number,
): LocalOpening | null {
  const width = safeSize(opening.width, 0)
  const height = safeSize(wallOpeningHeight(opening), 0)
  if (width <= 0 || height <= 0) return null

  const isDoor = opening.kind === 'door'
  if (isDoor && Math.abs(opening.y) > EPSILON) return null
  if (isDoor && opening.shape === 'circle') return null

  const left = opening.x - width / 2
  const right = opening.x + width / 2
  const bottom = isDoor ? 0 : opening.y
  const top = bottom + height

  if (left <= EPSILON || right >= wallWidth - EPSILON) return null
  if (isDoor) {
    if (top > wallHeight + EPSILON) return null
  } else if (bottom <= EPSILON || top >= wallHeight - EPSILON) {
    return null
  }
  if (opening.shape === 'arch' && height + EPSILON < width / 2) return null

  return {
    left,
    right,
    bottom,
    top,
    kind: isDoor ? 'door' : 'window',
    shape: opening.shape === 'arch' ? 'arch' : opening.shape === 'circle' ? 'circle' : 'rect',
    width,
    height,
  }
}

function appendPoint(points: Point[], x: number, y: number): void {
  const last = points[points.length - 1]
  if (last && Math.abs(last[0] - x) < EPSILON && Math.abs(last[1] - y) < EPSILON) return
  points.push([x, y])
}

/** 半圆拱顶：从左肩到右肩，返回含两端点的采样点。 */
function archSamples(left: number, right: number, spring: number, segments: number): Point[] {
  const center = (left + right) / 2
  const radius = (right - left) / 2
  const points: Point[] = []
  for (let index = 0; index <= segments; index += 1) {
    const angle = Math.PI - (index / segments) * Math.PI
    points.push([center + radius * Math.cos(angle), spring + radius * Math.sin(angle)])
  }
  return points
}

/** 圆形窗洞：整圆采样，顺时针排列（与其它 hole 一致），段数取拱顶的两倍。 */
function circleSamples(cx: number, cy: number, radius: number, segments: number): Point[] {
  const total = Math.max(8, segments * 2)
  const points: Point[] = []
  for (let index = 0; index < total; index += 1) {
    const angle = -(index / total) * Math.PI * 2
    points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)])
  }
  return points
}

function addHole(shape: THREE.Shape, points: Point[]): void {
  if (points.length < 3) return
  const hole = new THREE.Path()
  hole.moveTo(points[0]![0], points[0]![1])
  for (let index = 1; index < points.length; index += 1) {
    hole.lineTo(points[index]![0], points[index]![1])
  }
  hole.closePath()
  shape.holes.push(hole)
}

export function createUvGenerator(
  width: number,
  height: number,
  thickness: number,
): THREE.ExtrudeGeometryOptions['UVGenerator'] {
  const point = (vertices: number[], index: number): THREE.Vector2 => {
    const x = vertices[index * 3] ?? 0
    const y = vertices[index * 3 + 1] ?? 0
    return new THREE.Vector2(x, y).set((x + width / 2) / width, (y + height / 2) / height)
  }

  const sidePoint = (vertices: number[], index: number): THREE.Vector2 => {
    const y = vertices[index * 3 + 1] ?? 0
    const z = vertices[index * 3 + 2] ?? 0
    return new THREE.Vector2((z + thickness / 2) / thickness, (y + height / 2) / height)
  }

  return {
    generateTopUV: (_geometry, vertices, indexA, indexB, indexC) => [
      point(vertices, indexA),
      point(vertices, indexB),
      point(vertices, indexC),
    ],
    generateSideWallUV: (_geometry, vertices, indexA, indexB, indexC, indexD) => [
      sidePoint(vertices, indexA),
      sidePoint(vertices, indexB),
      sidePoint(vertices, indexC),
      sidePoint(vertices, indexD),
    ],
  }
}

function shapeFromPoints(points: Point[]): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(points[0]![0], points[0]![1])
  for (let index = 1; index < points.length; index += 1) {
    shape.lineTo(points[index]![0], points[index]![1])
  }
  shape.closePath()
  return shape
}

/** 墙垛片段内的洞口：落地但不通高的门洞做成底边缺口。 */
function addDoorNotch(
  outline: Point[],
  door: LocalOpening,
  cursor: number,
  halfWidth: number,
  halfHeight: number,
  segments: number,
): number {
  const left = door.left - halfWidth
  const right = door.right - halfWidth
  if (door.left <= cursor + EPSILON) return cursor

  const top = door.top - halfHeight
  appendPoint(outline, left, -halfHeight)
  if (door.shape === 'arch') {
    const spring = top - door.width / 2
    appendPoint(outline, left, spring)
    const arc = archSamples(left, right, spring, segments)
    for (let index = 1; index < arc.length; index += 1) {
      appendPoint(outline, arc[index]![0], arc[index]![1])
    }
  } else {
    appendPoint(outline, left, top)
    appendPoint(outline, right, top)
  }
  appendPoint(outline, right, -halfHeight)
  return door.right
}

export interface ProfileOpeningHole {
  shape: 'rect' | 'arch' | 'circle'
  width: number
  height: number
  /** 洞口左边与底边，位于洞口所属平面的坐标（例如墙体/三角墙的左下角为 0）。 */
  left: number
  bottom: number
}

/**
 * 把洞口写进 2D 轮廓：矩形/拱形/圆形都按逆时针外轮廓 + 顺时针 hole 采样，
 * 墙体与三角墙共用，保证两种几何的洞形完全一致。
 */
export function addOpeningHole(
  shape: THREE.Shape,
  opening: ProfileOpeningHole,
  offsetX: number,
  offsetY: number,
  segments: number,
): void {
  const left = opening.left + offsetX
  const right = opening.left + opening.width + offsetX
  const bottom = opening.bottom + offsetY
  const top = opening.bottom + opening.height + offsetY

  if (opening.shape === 'circle') {
    const radius = opening.width / 2
    addHole(shape, circleSamples((left + right) / 2, bottom + radius, radius, segments))
    return
  }

  const hole: Point[] = [[left, bottom]]
  if (opening.shape === 'arch') {
    const spring = top - opening.width / 2
    appendPoint(hole, left, spring)
    const arc = archSamples(left, right, spring, segments)
    for (let index = 1; index < arc.length; index += 1) {
      appendPoint(hole, arc[index]![0], arc[index]![1])
    }
  } else {
    appendPoint(hole, left, top)
    appendPoint(hole, right, top)
  }
  appendPoint(hole, right, bottom)
  addHole(shape, hole)
}

/** 一个墙垛片段：矩形外轮廓 + 片段内的门洞缺口与窗洞。 */
function createBandShape(
  left: number,
  right: number,
  doors: readonly LocalOpening[],
  windows: readonly LocalOpening[],
  halfWidth: number,
  halfHeight: number,
  segments: number,
): THREE.Shape {
  const outline: Point[] = []
  appendPoint(outline, left - halfWidth, -halfHeight)
  let cursor = left
  for (const door of doors) {
    cursor = addDoorNotch(outline, door, cursor, halfWidth, halfHeight, segments)
  }
  appendPoint(outline, right - halfWidth, -halfHeight)
  appendPoint(outline, right - halfWidth, halfHeight)
  appendPoint(outline, left - halfWidth, halfHeight)

  const shape = shapeFromPoints(outline)
  for (const opening of windows) {
    addOpeningHole(
      shape,
      {
        shape: opening.shape,
        width: opening.width,
        height: opening.height,
        left: opening.left,
        bottom: opening.bottom,
      },
      -halfWidth,
      -halfHeight,
      segments,
    )
  }
  return shape
}

/** 通高拱门上方保留的拱肩：半圆与墙顶之间的材料，补齐左右墙垛之间的顶带。 */
function createArchSpandrelShape(
  door: LocalOpening,
  spring: number,
  halfWidth: number,
  halfHeight: number,
  segments: number,
): THREE.Shape {
  const left = door.left - halfWidth
  const right = door.right - halfWidth
  const points: Point[] = [[left, spring - halfHeight]]
  const arc = archSamples(door.left, door.right, spring, segments)
  for (let index = 1; index < arc.length; index += 1) {
    appendPoint(points, arc[index]![0] - halfWidth, arc[index]![1] - halfHeight)
  }
  appendPoint(points, right, door.top - halfHeight)
  appendPoint(points, left, door.top - halfHeight)
  return shapeFromPoints(points)
}

export function buildWallGeometry(geometry: WallGeometry): THREE.BufferGeometry {
  return buildFlatWall({
    width: geometry.params.width,
    height: geometry.params.height,
    thickness: geometry.params.thickness,
    segments: geometry.params.archSegments ?? 16,
    openings: geometry.openings,
  })
}

/**
 * 圆柱墙：先按展开后的弧长生成同尺寸平面墙，再把顶点弯到圆周上。
 *
 * 局部坐标：
 * - 轴线在 Y 轴（原点为圆心），XZ 半径范围 [radius - thickness/2, radius + thickness/2]
 * - Y 仍以墙体中心为 0，范围 [-height/2, height/2]
 * - 弧段以 +Z 方向为中心，跨角 arcAngle，首尾接缝在 -Z 方向
 *
 * 洞口 x/width 存的是沿中面的弧长，因此展开成平面墙后可直接复用墙体洞口采样；
 * 弯曲前需要沿墙长切片（挤出几何只在墙端有顶点），切片保留 UV，法线在弯曲后重算。
 */
export function buildCylinderWallGeometry(geometry: CylinderWallGeometry): THREE.BufferGeometry {
  const radius = safeSize(geometry.params.radius, 2.5)
  const height = safeSize(geometry.params.height, 2.5)
  const thickness = safeSize(geometry.params.thickness, 0.2)
  const segments = safeSegments(geometry.params.archSegments ?? 16)
  const arcAngle = Math.min(360, Math.max(15, geometry.params.arcAngle))
  const arcLength = cylinderWallArcLength({ radius, arcAngle })

  const flat = buildFlatWall({
    width: arcLength,
    height,
    thickness,
    segments,
    openings: geometry.openings ?? [],
  })
  const sliced = sliceAlongX(flat, cylinderWallSegments(arcAngle), arcLength)
  flat.dispose()
  return bendToCylinder(sliced, radius, arcAngle)
}

interface SliceVertex {
  x: number
  y: number
  z: number
  u: number
  v: number
}

/** 按平面 x = cut 切分多边形，返回两侧（各 ≥3 顶点）的多边形。 */
function splitPolygon(polygon: readonly SliceVertex[], cut: number): SliceVertex[][] {
  const left: SliceVertex[] = []
  const right: SliceVertex[] = []
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index]!
    const next = polygon[(index + 1) % polygon.length]!
    const currentSide = current.x - cut
    const nextSide = next.x - cut
    if (currentSide <= 0) left.push(current)
    if (currentSide >= 0) right.push(current)
    if ((currentSide < 0 && nextSide > 0) || (currentSide > 0 && nextSide < 0)) {
      const ratio = currentSide / (currentSide - nextSide)
      const crossing: SliceVertex = {
        x: current.x + (next.x - current.x) * ratio,
        y: current.y + (next.y - current.y) * ratio,
        z: current.z + (next.z - current.z) * ratio,
        u: current.u + (next.u - current.u) * ratio,
        v: current.v + (next.v - current.v) * ratio,
      }
      left.push(crossing)
      right.push(crossing)
    }
  }
  const parts: SliceVertex[][] = []
  if (left.length >= 3) parts.push(left)
  if (right.length >= 3) parts.push(right)
  return parts
}

/**
 * 沿 X 把三角面切成 slices 段：弯曲需要沿墙长细分，但挤出几何只在墙端有顶点。
 * 切分保留 UV，法线在弯曲后统一重算；端面等常量 x 的三角面保持整片。
 */
function sliceAlongX(
  geometry: THREE.BufferGeometry,
  slices: number,
  width: number,
): THREE.BufferGeometry {
  const count = Math.max(1, Math.floor(slices))
  if (count <= 1) return geometry

  const position = geometry.getAttribute('position')
  const uvAttribute = geometry.getAttribute('uv')
  const index = geometry.index
  const vertexCount = index ? index.count : position.count
  const read = (vertex: number): SliceVertex => ({
    x: position.getX(vertex),
    y: position.getY(vertex),
    z: position.getZ(vertex),
    u: uvAttribute ? uvAttribute.getX(vertex) : 0,
    v: uvAttribute ? uvAttribute.getY(vertex) : 0,
  })

  const halfWidth = width / 2
  const cuts: number[] = []
  for (let index2 = 1; index2 < count; index2 += 1) {
    cuts.push(-halfWidth + (width * index2) / count)
  }

  const positions: number[] = []
  const uvs: number[] = []
  const emit = (polygon: readonly SliceVertex[]): void => {
    for (let index2 = 1; index2 < polygon.length - 1; index2 += 1) {
      for (const vertex of [polygon[0]!, polygon[index2]!, polygon[index2 + 1]!]) {
        positions.push(vertex.x, vertex.y, vertex.z)
        uvs.push(vertex.u, vertex.v)
      }
    }
  }

  for (let cursor = 0; cursor < vertexCount; cursor += 3) {
    const triangle = [
      read(index ? index.getX(cursor) : cursor),
      read(index ? index.getX(cursor + 1) : cursor + 1),
      read(index ? index.getX(cursor + 2) : cursor + 2),
    ]
    const minX = Math.min(triangle[0]!.x, triangle[1]!.x, triangle[2]!.x)
    const maxX = Math.max(triangle[0]!.x, triangle[1]!.x, triangle[2]!.x)
    let parts: SliceVertex[][] = [triangle]
    for (const cut of cuts) {
      if (cut <= minX + EPSILON || cut >= maxX - EPSILON) continue
      const next: SliceVertex[][] = []
      for (const part of parts) next.push(...splitPolygon(part, cut))
      parts = next
    }
    for (const part of parts) emit(part)
  }

  const result = new THREE.BufferGeometry()
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  if (uvAttribute) result.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  return result
}

/** 把展开后的平面墙映射到圆周：x 为弧长，z 为径向偏移。 */
function bendToCylinder(
  geometry: THREE.BufferGeometry,
  radius: number,
  arcAngle: number,
): THREE.BufferGeometry {
  const total = (Math.min(360, Math.max(15, arcAngle)) * Math.PI) / 180
  // 整圆时留一道极窄的缝，避免首尾径向端面完全重合造成 z-fighting。
  const arc = Math.min(total, Math.PI * 2 - 0.0005)
  const position = geometry.getAttribute('position')
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index)
    const y = position.getY(index)
    const z = position.getZ(index)
    const phi = (x / radius) * (arc / total)
    const ring = radius + z
    position.setXYZ(index, ring * Math.sin(phi), y, ring * Math.cos(phi))
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

interface FlatWallInput {
  width: number
  height: number
  thickness: number
  segments: number
  openings: readonly WallOpening[]
}

/** 平面墙核心：给定尺寸与洞口直接挤出，墙体与圆柱墙共用。 */
function buildFlatWall(input: FlatWallInput): THREE.BufferGeometry {
  const width = safeSize(input.width, 4)
  const height = safeSize(input.height, 3)
  const thickness = safeSize(input.thickness, 0.2)
  const segments = safeSegments(input.segments)

  const halfWidth = width / 2
  const halfHeight = height / 2

  const openings = input.openings
    .map((opening) => openingLocal(opening, width, height))
    .filter((opening): opening is LocalOpening => opening !== null)

  const doors = openings
    .filter((opening) => opening.kind === 'door')
    .sort((a, b) => a.left - b.left)
  const windows = openings.filter((opening) => opening.kind === 'window')

  // 通高门洞会把墙切成互不相连的片段，必须分开挤出再合并；
  // 未通高的门洞仍在片段底边做缺口。
  const fullHeightDoors = doors.filter((door) => door.top >= height - EPSILON)
  const partialDoors = doors.filter((door) => door.top < height - EPSILON)

  const bands: { left: number; right: number }[] = []
  let bandStart = 0
  for (const door of fullHeightDoors) {
    if (door.left > bandStart + EPSILON) bands.push({ left: bandStart, right: door.left })
    bandStart = Math.max(bandStart, door.right)
  }
  if (bandStart < width - EPSILON) bands.push({ left: bandStart, right: width })

  const uvGenerator = createUvGenerator(width, height, thickness)
  const extrude = (shape: THREE.Shape): THREE.BufferGeometry =>
    new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      steps: 1,
      bevelEnabled: false,
      curveSegments: 1,
      UVGenerator: uvGenerator,
    })

  const pieces: THREE.BufferGeometry[] = []
  for (const band of bands) {
    if (band.right - band.left <= EPSILON) continue
    const bandDoors = partialDoors.filter(
      (door) => door.left >= band.left - EPSILON && door.right <= band.right + EPSILON,
    )
    const bandWindows = windows.filter(
      (opening) => opening.left >= band.left - EPSILON && opening.right <= band.right + EPSILON,
    )
    pieces.push(
      extrude(
        createBandShape(
          band.left,
          band.right,
          bandDoors,
          bandWindows,
          halfWidth,
          halfHeight,
          segments,
        ),
      ),
    )
  }

  for (const door of fullHeightDoors) {
    if (door.shape !== 'arch') continue
    const spring = door.top - door.width / 2
    pieces.push(extrude(createArchSpandrelShape(door, spring, halfWidth, halfHeight, segments)))
  }

  const merged = pieces.length === 1 ? pieces[0]! : (mergeGeometries(pieces, false) ?? pieces[0]!)
  merged.translate(0, 0, -thickness / 2)
  merged.computeVertexNormals()
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}
