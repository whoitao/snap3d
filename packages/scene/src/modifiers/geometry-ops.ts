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
