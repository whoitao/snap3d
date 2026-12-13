import { WALL_DOOR_LINTEL, type WallGeometry, type WallOpening } from '@snap3d/shared'
import * as THREE from 'three'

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
  shape: 'rect' | 'arch'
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
  const height = safeSize(opening.height, 0)
  if (width <= 0 || height <= 0) return null

  const isDoor = opening.kind === 'door'
  if (isDoor && Math.abs(opening.y) > EPSILON) return null

  const left = opening.x - width / 2
  const right = opening.x + width / 2
  const bottom = isDoor ? 0 : opening.y
  const top = bottom + height

  if (left <= EPSILON || right >= wallWidth - EPSILON) return null
  if (isDoor) {
    if (top > wallHeight - WALL_DOOR_LINTEL + EPSILON) return null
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
    shape: opening.shape === 'arch' ? 'arch' : 'rect',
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

function createUvGenerator(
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

export function buildWallGeometry(geometry: WallGeometry): THREE.BufferGeometry {
  const width = safeSize(geometry.params.width, 4)
  const height = safeSize(geometry.params.height, 3)
  const thickness = safeSize(geometry.params.thickness, 0.2)
  const segments = safeSegments(geometry.params.archSegments ?? 16)

  const halfWidth = width / 2
  const halfHeight = height / 2

  const openings = geometry.openings
    .map((opening) => openingLocal(opening, width, height))
    .filter((opening): opening is LocalOpening => opening !== null)

  const doors = openings
    .filter((opening) => opening.kind === 'door')
    .sort((a, b) => a.left - b.left)

  // 外轮廓：逆时针。底边从左到右，遇到门洞向上绕出门洞再回到墙底。
  const outline: Point[] = []
  appendPoint(outline, -halfWidth, -halfHeight)
  let cursor = -halfWidth
  for (const door of doors) {
    const left = door.left - halfWidth
    const right = door.right - halfWidth
    if (left <= cursor + EPSILON) continue
    if (right >= halfWidth - EPSILON) break

    const top = door.top - halfHeight
    const spring = top - door.width / 2
    appendPoint(outline, left, -halfHeight)
    if (door.shape === 'arch') {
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
    cursor = right
  }
  appendPoint(outline, halfWidth, -halfHeight)
  appendPoint(outline, halfWidth, halfHeight)
  appendPoint(outline, -halfWidth, halfHeight)

  const shape = new THREE.Shape()
  shape.moveTo(outline[0]![0], outline[0]![1])
  for (let index = 1; index < outline.length; index += 1) {
    shape.lineTo(outline[index]![0], outline[index]![1])
  }
  shape.closePath()

  for (const opening of openings) {
    if (opening.kind === 'door') continue

    const left = opening.left - halfWidth
    const right = opening.right - halfWidth
    const bottom = opening.bottom - halfHeight
    const top = opening.top - halfHeight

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

  const extruded = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 1,
    UVGenerator: createUvGenerator(width, height, thickness),
  })
  extruded.translate(0, 0, -thickness / 2)
  extruded.computeVertexNormals()
  extruded.computeBoundingBox()
  extruded.computeBoundingSphere()
  return extruded
}
