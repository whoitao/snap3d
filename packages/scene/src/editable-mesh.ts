import {
  BufferGeometry,
  Float32BufferAttribute,
  Uint32BufferAttribute,
  type BufferAttribute,
  type InterleavedBufferAttribute,
} from 'three'

/**
 * M0-5 原型：可编辑网格的中间表示。
 *
 * 目的不是提前做 M3 的编辑器，而是先验证：
 * - BufferGeometry（编辑器/导入模型）能否无损转成带拓扑索引的 EditableMesh；
 * - UV / 法线 / 面材质槽能否往返；
 * - 20k 三角面上限是否可执行；
 * - 焊接重复点时 UV seam 不被误合并。
 *
 * M3 会在此基础上补半边/邻接与拓扑操作，本文件不包含任何 UI 或场景 Schema。
 */

export const EDITABLE_MESH_MAX_TRIANGLES = 20_000

export class EditableMeshLimitError extends Error {
  readonly code = 'EDITABLE_MESH_TOO_LARGE'

  constructor(triangleCount: number) {
    super(
      `可编辑网格最多 ${EDITABLE_MESH_MAX_TRIANGLES} 个三角面，当前 ${triangleCount} 个；请先简化或拆分模型`,
    )
    this.name = 'EditableMeshLimitError'
  }
}

export interface EditableMesh {
  /** 顶点坐标，长度 = 顶点数 × 3。 */
  positions: Float32Array
  /** 三角面索引，长度 = 三角面数 × 3。 */
  indices: Uint32Array
  /** 每顶点 UV，长度 = 顶点数 × 2；源几何没有 UV 时为 null。 */
  uvs: Float32Array | null
  /** 每顶点法线，长度 = 顶点数 × 3；源几何没有法线时为 null。 */
  normals: Float32Array | null
  /** 每三角面的材质槽索引；源几何没有 groups 时为 null。 */
  faceSlots: Uint16Array | null
}

function readAttribute(
  attribute: BufferAttribute | InterleavedBufferAttribute | undefined,
  itemSize: number,
): Float32Array | null {
  if (!attribute || attribute.itemSize !== itemSize) return null
  const result = new Float32Array(attribute.count * itemSize)
  for (let index = 0; index < attribute.count; index += 1) {
    for (let component = 0; component < itemSize; component += 1) {
      result[index * itemSize + component] = attribute.getComponent(index, component)
    }
  }
  return result
}

function readIndices(geometry: BufferGeometry): Uint32Array {
  const position = geometry.getAttribute('position')
  const count = position.count
  if (geometry.index) {
    const source = geometry.index.array
    const result = new Uint32Array(source.length)
    for (let index = 0; index < source.length; index += 1) result[index] = source[index]!
    return result
  }

  const result = new Uint32Array(count)
  for (let index = 0; index < count; index += 1) result[index] = index
  return result
}

function readFaceSlots(geometry: BufferGeometry): Uint16Array | null {
  if (geometry.groups.length === 0) return null

  const faceCount = (geometry.index?.count ?? geometry.getAttribute('position').count) / 3
  const result = new Uint16Array(faceCount)
  for (const group of geometry.groups) {
    const start = Math.max(0, Math.floor(group.start / 3))
    const end = Math.min(faceCount, Math.ceil((group.start + group.count) / 3))
    for (let face = start; face < end; face += 1) result[face] = group.materialIndex ?? 0
  }
  return result
}

export function assertEditableMeshLimit(triangleCount: number): void {
  if (triangleCount > EDITABLE_MESH_MAX_TRIANGLES) {
    throw new EditableMeshLimitError(triangleCount)
  }
}

/** BufferGeometry → EditableMesh；只接受三角面（three 的几何最终都是三角面）。 */
export function editableMeshFromBufferGeometry(geometry: BufferGeometry): EditableMesh {
  const position = geometry.getAttribute('position')
  if (!position || position.itemSize !== 3) {
    throw new Error('EditableMesh 需要包含 position(vec3) 属性')
  }

  const indices = readIndices(geometry)
  if (indices.length % 3 !== 0) {
    throw new Error('EditableMesh 的索引数量必须是 3 的倍数')
  }

  assertEditableMeshLimit(indices.length / 3)

  return {
    positions: readAttribute(position, 3) as Float32Array,
    indices,
    uvs: readAttribute(geometry.getAttribute('uv'), 2),
    normals: readAttribute(geometry.getAttribute('normal'), 3),
    faceSlots: readFaceSlots(geometry),
  }
}

/** EditableMesh → BufferGeometry；faceSlots 会还原为连续 material groups。 */
export function bufferGeometryFromEditableMesh(mesh: EditableMesh): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(mesh.positions, 3))
  if (mesh.uvs) geometry.setAttribute('uv', new Float32BufferAttribute(mesh.uvs, 2))
  if (mesh.normals) geometry.setAttribute('normal', new Float32BufferAttribute(mesh.normals, 3))
  geometry.setIndex(new Uint32BufferAttribute(mesh.indices, 1))

  if (mesh.faceSlots) {
    let start = 0
    while (start < mesh.faceSlots.length) {
      const slot = mesh.faceSlots[start]!
      let end = start + 1
      while (end < mesh.faceSlots.length && mesh.faceSlots[end] === slot) end += 1
      geometry.addGroup(start * 3, (end - start) * 3, slot)
      start = end
    }
  }

  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function weldKey(
  positions: Float32Array,
  uvs: Float32Array | null,
  vertex: number,
  tolerance: number,
): string {
  const positionKey = [
    Math.round(positions[vertex * 3]! / tolerance),
    Math.round(positions[vertex * 3 + 1]! / tolerance),
    Math.round(positions[vertex * 3 + 2]! / tolerance),
  ].join(',')

  if (!uvs) return positionKey
  return `${positionKey}|${Math.round(uvs[vertex * 2]! / tolerance)},${Math.round(
    uvs[vertex * 2 + 1]! / tolerance,
  )}`
}

/**
 * 焊接重复顶点。
 *
 * 默认以“位置 + UV”为键：UV seam 上位置相同但 UV 不同的顶点不会被合并，
 * 避免贴图错位；需要强制跨 seam 合并时由 M3 显式传入丢弃 UV 的选项。
 */
export function weldEditableMesh(mesh: EditableMesh, tolerance = 1e-5): EditableMesh {
  const vertexCount = mesh.positions.length / 3
  const remap = new Uint32Array(vertexCount)
  const positions: number[] = []
  const uvs: number[] = []
  const normals: number[] = []
  const keyToVertex = new Map<string, number>()

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const key = weldKey(mesh.positions, mesh.uvs, vertex, tolerance)
    const existing = keyToVertex.get(key)
    if (existing !== undefined) {
      remap[vertex] = existing
      continue
    }

    const target = positions.length / 3
    keyToVertex.set(key, target)
    remap[vertex] = target
    positions.push(
      mesh.positions[vertex * 3]!,
      mesh.positions[vertex * 3 + 1]!,
      mesh.positions[vertex * 3 + 2]!,
    )
    if (mesh.uvs) uvs.push(mesh.uvs[vertex * 2]!, mesh.uvs[vertex * 2 + 1]!)
    if (mesh.normals) {
      normals.push(
        mesh.normals[vertex * 3]!,
        mesh.normals[vertex * 3 + 1]!,
        mesh.normals[vertex * 3 + 2]!,
      )
    }
  }

  const indices: number[] = []
  const faceSlots: number[] = []
  for (let face = 0; face < mesh.indices.length / 3; face += 1) {
    const a = remap[mesh.indices[face * 3]!]!
    const b = remap[mesh.indices[face * 3 + 1]!]!
    const c = remap[mesh.indices[face * 3 + 2]!]!
    if (a === b || b === c || a === c) continue
    indices.push(a, b, c)
    if (mesh.faceSlots) faceSlots.push(mesh.faceSlots[face]!)
  }

  assertEditableMeshLimit(indices.length / 3)

  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    uvs: mesh.uvs ? new Float32Array(uvs) : null,
    normals: mesh.normals ? new Float32Array(normals) : null,
    faceSlots: mesh.faceSlots ? new Uint16Array(faceSlots) : null,
  }
}

export function editableMeshTriangleCount(mesh: Pick<EditableMesh, 'indices'>): number {
  return mesh.indices.length / 3
}
