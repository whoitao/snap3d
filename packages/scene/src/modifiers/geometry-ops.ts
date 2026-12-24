import * as THREE from 'three'
import { mergeBufferGeometries, mergeVertices } from 'three-stdlib'

/**
 * M3-6：Mirror / Array / Solidify / Subdivision 的 BufferGeometry 实现。
 *
 * 这些修改器直接作用于求值管线中的几何，不引入第二套管线；输出仍交给
 * `buildSceneGroup` / GLB 导出。Subdivision 使用三角面 1→4 中点细分，
 * smooth 模式追加边界保持的拉普拉斯平滑。
 */

export const MODIFIER_MAX_TRIANGLES = 300_000

function ensureIndexed(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geometry.index) return geometry.clone()
  return mergeVertices(geometry.clone(), 1e-6)
}

function ensureRenderAttributes(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const result = ensureIndexed(geometry)
  if (!result.getAttribute('normal')) result.computeVertexNormals()
  if (!result.getAttribute('uv')) {
    const count = result.getAttribute('position').count
    result.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
  }
  return result
}

function triangleCount(geometry: THREE.BufferGeometry): number {
  return (geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0) / 3
}

export function mirrorGeometry(
  geometry: THREE.BufferGeometry,
  axis: 'x' | 'y' | 'z',
  merge: boolean,
  mergeThreshold: number,
): THREE.BufferGeometry | null {
  const base = ensureRenderAttributes(geometry)
  const mirrored = base.clone()
  const scale = new THREE.Vector3(1, 1, 1)
  scale[axis] = -1
  mirrored.applyMatrix4(new THREE.Matrix4().makeScale(scale.x, scale.y, scale.z))
  if (mirrored.index) {
    const indices = mirrored.index.array
    for (let index = 0; index < indices.length; index += 3) {
      const b = indices[index + 1]!
      indices[index + 1] = indices[index + 2]!
      indices[index + 2] = b
    }
    mirrored.index.needsUpdate = true
  }
  mirrored.computeVertexNormals()

  const merged = mergeBufferGeometries([base, mirrored], false)
  if (!merged) return null
  const result = merge && mergeThreshold > 0 ? mergeVertices(merged, mergeThreshold) : merged
  result.computeVertexNormals()
  result.computeBoundingBox()
  result.computeBoundingSphere()
  return result
}

export function arrayGeometry(
  geometry: THREE.BufferGeometry,
  count: number,
  offset: readonly [number, number, number],
  relative: boolean,
): THREE.BufferGeometry | null {
  const safeCount = Math.max(2, Math.min(50, Math.round(count)))
  const base = ensureRenderAttributes(geometry)
  base.computeBoundingBox()
  const size = base.boundingBox?.getSize(new THREE.Vector3()) ?? new THREE.Vector3(1, 1, 1)
  const step = new THREE.Vector3(
    relative ? offset[0] * size.x : offset[0],
    relative ? offset[1] * size.y : offset[1],
    relative ? offset[2] * size.z : offset[2],
  )
  const copies: THREE.BufferGeometry[] = [base]
  for (let index = 1; index < safeCount; index += 1) {
    const copy = base.clone()
    copy.translate(step.x * index, step.y * index, step.z * index)
    copies.push(copy)
  }
  const merged = mergeBufferGeometries(copies, false)
  copies.slice(1).forEach((copy) => copy.dispose())
  if (!merged) return null
  merged.computeVertexNormals()
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

interface SolidifyArrays {
  positions: number[]
  uvs: number[]
  indices: number[]
}

/**
 * 薄片加厚：前后两面 + 开放边界侧壁。offset=-1 向内、+1 向外、0 居中。
 * 不保留材质分组（后续仍有 faceSlots 的网格不应对同一节点叠加 solidify）。
 */
export function solidifyGeometry(
  geometry: THREE.BufferGeometry,
  thickness: number,
  offset: number,
): THREE.BufferGeometry | null {
  const base = ensureRenderAttributes(geometry)
  const position = base.getAttribute('position')
  const normal = base.getAttribute('normal')
  const uv = base.getAttribute('uv')
  const indices = base.index
  if (!indices) return null

  const t = Math.max(1e-6, Math.min(1, thickness))
  const frontShift = (t * (Math.max(-1, Math.min(1, offset)) + 1)) / 2
  const backShift = -t + frontShift

  const vertexCount = position.count
  const arrays: SolidifyArrays = { positions: [], uvs: [], indices: [] }
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const x = position.getX(vertex)
    const y = position.getY(vertex)
    const z = position.getZ(vertex)
    const nx = normal.getX(vertex)
    const ny = normal.getY(vertex)
    const nz = normal.getZ(vertex)
    arrays.positions.push(x + nx * frontShift, y + ny * frontShift, z + nz * frontShift)
    arrays.uvs.push(uv.getX(vertex), uv.getY(vertex))
  }
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const x = position.getX(vertex)
    const y = position.getY(vertex)
    const z = position.getZ(vertex)
    const nx = normal.getX(vertex)
    const ny = normal.getY(vertex)
    const nz = normal.getZ(vertex)
    arrays.positions.push(x + nx * backShift, y + ny * backShift, z + nz * backShift)
    arrays.uvs.push(uv.getX(vertex), uv.getY(vertex))
  }

  const indexArray = indices.array
  const edgeUse = new Map<string, { a: number; b: number; count: number; slot: number }>()
  for (let index = 0; index < indexArray.length; index += 3) {
    const a = indexArray[index]!
    const b = indexArray[index + 1]!
    const c = indexArray[index + 2]!
    arrays.indices.push(a, b, c)
    arrays.indices.push(c + vertexCount, b + vertexCount, a + vertexCount)
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = from < to ? `${from}:${to}` : `${to}:${from}`
      const edge = edgeUse.get(key)
      if (edge) edge.count += 1
      else edgeUse.set(key, { a: from, b: to, count: 1, slot: 0 })
    }
  }

  for (const edge of edgeUse.values()) {
    if (edge.count !== 1) continue
    const a = edge.a
    const b = edge.b
    arrays.indices.push(a, b, b + vertexCount, a, b + vertexCount, a + vertexCount)
  }

  const result = new THREE.BufferGeometry()
  result.setAttribute('position', new THREE.Float32BufferAttribute(arrays.positions, 3))
  result.setAttribute('uv', new THREE.Float32BufferAttribute(arrays.uvs, 2))
  result.setIndex(arrays.indices)
  result.computeVertexNormals()
  result.computeBoundingBox()
  result.computeBoundingSphere()
  return result
}

interface SubdivisionArrays {
  positions: number[]
  uvs: number[]
  indices: number[]
}

function subdivideOnce(arrays: SubdivisionArrays): SubdivisionArrays {
  const positions = arrays.positions
  const uvs = arrays.uvs
  const indices = arrays.indices
  const midpoint = new Map<string, number>()
  const nextPositions = positions.slice()
  const nextUvs = uvs.slice()
  const nextIndices: number[] = []

  const mid = (a: number, b: number): number => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`
    const existing = midpoint.get(key)
    if (existing !== undefined) return existing
    const index = nextPositions.length / 3
    nextPositions.push(
      (positions[a * 3]! + positions[b * 3]!) / 2,
      (positions[a * 3 + 1]! + positions[b * 3 + 1]!) / 2,
      (positions[a * 3 + 2]! + positions[b * 3 + 2]!) / 2,
    )
    nextUvs.push((uvs[a * 2]! + uvs[b * 2]!) / 2, (uvs[a * 2 + 1]! + uvs[b * 2 + 1]!) / 2)
    midpoint.set(key, index)
    return index
  }

  for (let index = 0; index < indices.length; index += 3) {
    const a = indices[index]!
    const b = indices[index + 1]!
    const c = indices[index + 2]!
    const ab = mid(a, b)
    const bc = mid(b, c)
    const ca = mid(c, a)
    nextIndices.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
  }
  return { positions: nextPositions, uvs: nextUvs, indices: nextIndices }
}

function smoothArrays(arrays: SubdivisionArrays, iterations: number): void {
  const neighbors = new Map<number, Set<number>>()
  const boundary = new Set<number>()
  const edgeUse = new Map<string, number>()
  const addNeighbor = (a: number, b: number) => {
    const set = neighbors.get(a) ?? new Set<number>()
    set.add(b)
    neighbors.set(a, set)
  }
  for (let index = 0; index < arrays.indices.length; index += 3) {
    const a = arrays.indices[index]!
    const b = arrays.indices[index + 1]!
    const c = arrays.indices[index + 2]!
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      addNeighbor(from, to)
      addNeighbor(to, from)
      const key = from < to ? `${from}:${to}` : `${to}:${from}`
      edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1)
    }
  }
  for (const [key, count] of edgeUse) {
    if (count !== 1) continue
    const [a, b] = key.split(':').map(Number)
    boundary.add(a!)
    boundary.add(b!)
  }

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const snapshot = arrays.positions.slice()
    for (let vertex = 0; vertex < snapshot.length / 3; vertex += 1) {
      if (boundary.has(vertex)) continue
      const set = neighbors.get(vertex)
      if (!set || set.size === 0) continue
      for (let axis = 0; axis < 3; axis += 1) {
        let sum = 0
        for (const neighbor of set) sum += snapshot[neighbor * 3 + axis]!
        arrays.positions[vertex * 3 + axis] = sum / set.size
      }
    }
  }
}

export function subdivideGeometry(
  geometry: THREE.BufferGeometry,
  levels: number,
  smooth: boolean,
): THREE.BufferGeometry | null {
  const base = ensureRenderAttributes(geometry)
  const index = base.index
  if (!index) return null
  const position = base.getAttribute('position')
  const uv = base.getAttribute('uv')
  const levelCount = Math.max(1, Math.min(3, Math.round(levels)))
  if (triangleCount(base) * 4 ** levelCount > MODIFIER_MAX_TRIANGLES) return null

  let arrays: SubdivisionArrays = {
    positions: Array.from(position.array as ArrayLike<number>),
    uvs: Array.from(uv.array as ArrayLike<number>),
    indices: Array.from(index.array as ArrayLike<number>),
  }
  for (let level = 0; level < levelCount; level += 1) {
    arrays = subdivideOnce(arrays)
  }
  if (smooth) smoothArrays(arrays, 2)

  const result = new THREE.BufferGeometry()
  result.setAttribute('position', new THREE.Float32BufferAttribute(arrays.positions, 3))
  result.setAttribute('uv', new THREE.Float32BufferAttribute(arrays.uvs, 2))
  result.setIndex(arrays.indices)
  result.computeVertexNormals()
  result.computeBoundingBox()
  result.computeBoundingSphere()
  return result
}

export interface ClipBounds {
  min: readonly [number, number, number]
  max: readonly [number, number, number]
}

interface ClipVertex {
  position: [number, number, number]
  normal?: [number, number, number]
  uv?: [number, number]
}

interface ClipPlane {
  normal: [number, number, number]
  offset: number
}

const CLIP_EPSILON = 1e-7

function dot3(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function normalize3(value: [number, number, number]): [number, number, number] {
  const length = Math.hypot(value[0], value[1], value[2])
  if (length <= 1e-12) return [0, 0, 0]
  return [value[0] / length, value[1] / length, value[2] / length]
}

/**
 * 用操作数网格的局部包围盒 + 相对矩阵构造裁剪体的 6 个平面。
 * 条件统一为 normal · p <= offset。
 *
 * 直接对相对矩阵求逆：q = relative⁻¹ · p 落在局部盒内等价于
 * row_i(relative⁻¹) · p 落在 [min_i, max_i]，因此对旋转、缩放、负缩放
 * 乃至层级组合产生的错切都成立，不依赖三个轴互相垂直。
 */
function buildClipPlanes(bounds: ClipBounds, relative: THREE.Matrix4): ClipPlane[] | null {
  const min = bounds.min
  const max = bounds.max
  if (
    max[0] <= min[0] ||
    max[1] <= min[1] ||
    max[2] <= min[2] ||
    ![...min, ...max].every((value) => Number.isFinite(value))
  ) {
    return null
  }
  if (!Number.isFinite(relative.determinant()) || Math.abs(relative.determinant()) <= 1e-12) {
    return null
  }

  const inverse = relative.clone().invert()
  const elements = inverse.elements
  const planes: ClipPlane[] = []
  for (let axis = 0; axis < 3; axis += 1) {
    const rowX = elements[axis]!
    const rowY = elements[axis + 4]!
    const rowZ = elements[axis + 8]!
    const scale = Math.hypot(rowX, rowY, rowZ)
    if (!Number.isFinite(scale) || scale <= 1e-12) return null
    const unit = normalize3([rowX / scale, rowY / scale, rowZ / scale])
    const bias = elements[axis + 12]! / scale
    planes.push({ normal: unit, offset: max[axis]! / scale - bias })
    planes.push({
      normal: [-unit[0], -unit[1], -unit[2]],
      offset: bias - min[axis]! / scale,
    })
  }
  return planes
}

function interpolateClipVertex(a: ClipVertex, b: ClipVertex, t: number): ClipVertex {
  const position: [number, number, number] = [
    a.position[0] + (b.position[0] - a.position[0]) * t,
    a.position[1] + (b.position[1] - a.position[1]) * t,
    a.position[2] + (b.position[2] - a.position[2]) * t,
  ]
  let normal: [number, number, number] | undefined
  if (a.normal && b.normal) {
    normal = normalize3([
      a.normal[0] + (b.normal[0] - a.normal[0]) * t,
      a.normal[1] + (b.normal[1] - a.normal[1]) * t,
      a.normal[2] + (b.normal[2] - a.normal[2]) * t,
    ])
  }
  let uv: [number, number] | undefined
  if (a.uv && b.uv) {
    uv = [a.uv[0] + (b.uv[0] - a.uv[0]) * t, a.uv[1] + (b.uv[1] - a.uv[1]) * t]
  }
  return { position, normal, uv }
}

function clipPolygon(polygon: readonly ClipVertex[], plane: ClipPlane): ClipVertex[] {
  if (polygon.length === 0) return []
  const n = plane.normal
  const d = plane.offset
  const output: ClipVertex[] = []
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index]!
    const next = polygon[(index + 1) % polygon.length]!
    const currentDistance = dot3(n, current.position) - d
    const nextDistance = dot3(n, next.position) - d
    const currentInside = currentDistance <= CLIP_EPSILON
    const nextInside = nextDistance <= CLIP_EPSILON
    if (currentInside) output.push(current)
    if (currentInside !== nextInside) {
      const denominator = currentDistance - nextDistance
      if (Math.abs(denominator) > 1e-12) {
        const t = Math.min(1, Math.max(0, currentDistance / denominator))
        output.push(interpolateClipVertex(current, next, t))
      }
    }
  }
  return output
}

interface ClipOutput {
  positions: number[]
  normals: number[] | null
  uvs: number[] | null
}

function pushClippedTriangle(
  output: ClipOutput,
  a: ClipVertex,
  b: ClipVertex,
  c: ClipVertex,
): void {
  const ab: [number, number, number] = [
    b.position[0] - a.position[0],
    b.position[1] - a.position[1],
    b.position[2] - a.position[2],
  ]
  const ac: [number, number, number] = [
    c.position[0] - a.position[0],
    c.position[1] - a.position[1],
    c.position[2] - a.position[2],
  ]
  const cross = [
    ab[1] * ac[2] - ab[2] * ac[1],
    ab[2] * ac[0] - ab[0] * ac[2],
    ab[0] * ac[1] - ab[1] * ac[0],
  ]
  if (cross[0] * cross[0] + cross[1] * cross[1] + cross[2] * cross[2] <= 1e-18) return

  for (const vertex of [a, b, c]) {
    output.positions.push(vertex.position[0], vertex.position[1], vertex.position[2])
    if (output.normals && vertex.normal) {
      output.normals.push(vertex.normal[0], vertex.normal[1], vertex.normal[2])
    }
    if (output.uvs && vertex.uv) output.uvs.push(vertex.uv[0], vertex.uv[1])
  }
}

function emitClippedPolygon(output: ClipOutput, polygon: readonly ClipVertex[]): void {
  if (polygon.length < 3) return
  for (let index = 1; index < polygon.length - 1; index += 1) {
    pushClippedTriangle(output, polygon[0]!, polygon[index]!, polygon[index + 1]!)
  }
}

/**
 * 盒式几何裁剪：按三角面切分，只保留盒内或盒外片段，不生成封盖面。
 * 盒由操作数局部包围盒经 `relative`（操作数局部 → 目标局部）变换成 OBB。
 * 两条保留逻辑都使用“切平面后扇形三角化”，不改变着色法线与 UV 插值。
 */
export function clipGeometry(
  geometry: THREE.BufferGeometry,
  bounds: ClipBounds,
  relative: THREE.Matrix4,
  keep: 'inside' | 'outside',
): THREE.BufferGeometry | null {
  const position = geometry.getAttribute('position')
  if (!position || position.count === 0) return null
  const planes = buildClipPlanes(bounds, relative)
  if (!planes || planes.length !== 6) return null

  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  const hasNormals = Boolean(normal && normal.count >= position.count)
  const hasUvs = Boolean(uv && uv.count >= position.count)
  const output: ClipOutput = {
    positions: [],
    normals: hasNormals ? [] : null,
    uvs: hasUvs ? [] : null,
  }

  const readVertex = (vertexIndex: number): ClipVertex => {
    const vertex: ClipVertex = {
      position: [
        position.getX(vertexIndex),
        position.getY(vertexIndex),
        position.getZ(vertexIndex),
      ],
    }
    if (hasNormals && normal) {
      vertex.normal = normalize3([
        normal.getX(vertexIndex),
        normal.getY(vertexIndex),
        normal.getZ(vertexIndex),
      ])
    }
    if (hasUvs && uv) {
      vertex.uv = [uv.getX(vertexIndex), uv.getY(vertexIndex)]
    }
    return vertex
  }

  const index = geometry.getIndex()
  const available = index ? index.count : position.count
  const triangleCount = Math.floor(available / 3)
  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const offset = triangle * 3
    const a = readVertex(index ? index.getX(offset) : offset)
    const b = readVertex(index ? index.getX(offset + 1) : offset + 1)
    const c = readVertex(index ? index.getX(offset + 2) : offset + 2)
    if (
      !a.position.every(Number.isFinite) ||
      !b.position.every(Number.isFinite) ||
      !c.position.every(Number.isFinite)
    ) {
      continue
    }
    const triangleVertices: ClipVertex[] = [a, b, c]

    if (keep === 'inside') {
      let polygon: ClipVertex[] = triangleVertices
      for (const plane of planes) {
        polygon = clipPolygon(polygon, plane)
        if (polygon.length < 3) break
      }
      emitClippedPolygon(output, polygon)
      continue
    }

    // 盒外是非凸区域：拆成 6 个互不重叠的区域，逐个裁剪避免角部重复。
    // region[i] = 违反平面 i 且满足平面 0..i-1。
    for (let planeIndex = 0; planeIndex < planes.length; planeIndex += 1) {
      let polygon: ClipVertex[] = triangleVertices
      for (let earlier = 0; earlier < planeIndex && polygon.length >= 3; earlier += 1) {
        polygon = clipPolygon(polygon, planes[earlier]!)
      }
      if (polygon.length < 3) continue
      const plane = planes[planeIndex]!
      polygon = clipPolygon(polygon, {
        normal: [-plane.normal[0], -plane.normal[1], -plane.normal[2]],
        offset: -plane.offset,
      })
      emitClippedPolygon(output, polygon)
    }
  }

  const result = new THREE.BufferGeometry()
  if (output.positions.length === 0) return result
  result.setAttribute('position', new THREE.Float32BufferAttribute(output.positions, 3))
  if (output.normals && output.normals.length === output.positions.length) {
    result.setAttribute('normal', new THREE.Float32BufferAttribute(output.normals, 3))
  } else {
    result.computeVertexNormals()
  }
  if (output.uvs && output.uvs.length === (output.positions.length / 3) * 2) {
    result.setAttribute('uv', new THREE.Float32BufferAttribute(output.uvs, 2))
  }
  result.computeBoundingBox()
  result.computeBoundingSphere()
  return result
}
