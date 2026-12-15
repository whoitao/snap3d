import {
  assertEditableMeshLimit,
  buildEditableTopology,
  editableEdgeIndexKey,
  editableEdgeKey,
  editableMeshTriangleCount,
  weldEditableMesh,
  type EditableEdge,
  type EditableMesh,
  type EditableTopology,
} from './editable-mesh'

/**
 * M3：三角网格修补子集。
 *
 * 只实现“分钟级修补”需要的拓扑操作，不做通用建模器：
 * - 面挤出/内插/细分、单边倒角、按距离合并、分离选中面；
 * - 所有操作保持 UV / 面材质槽（新面用平面 UV 兜底）；
 * - 操作后统一重算法线，不保留平滑组/硬边。
 *
 * 输入输出都是纯数据（EditableMesh），不依赖 React / three 场景，
 * 便于单测与后续 Worker 化。
 */

export interface MeshEditResult {
  mesh: EditableMesh
  /** 因拓扑不支持（非流形/边界/相邻边）被跳过的边。 */
  skippedEdges: number[]
}

interface WorkingMesh {
  positions: number[]
  uvs: number[] | null
  indices: number[]
  faceSlots: number[] | null
}

function toWorking(mesh: EditableMesh): WorkingMesh {
  return {
    positions: Array.from(mesh.positions),
    uvs: mesh.uvs ? Array.from(mesh.uvs) : null,
    indices: Array.from(mesh.indices),
    faceSlots: mesh.faceSlots ? Array.from(mesh.faceSlots) : null,
  }
}

function addVertex(work: WorkingMesh, source: number): number {
  const target = work.positions.length / 3
  work.positions.push(
    work.positions[source * 3]!,
    work.positions[source * 3 + 1]!,
    work.positions[source * 3 + 2]!,
  )
  if (work.uvs) {
    work.uvs.push(work.uvs[source * 2]!, work.uvs[source * 2 + 1]!)
  }
  return target
}

function addVertexAt(
  work: WorkingMesh,
  position: readonly [number, number, number],
  uv?: readonly [number, number],
): number {
  const target = work.positions.length / 3
  work.positions.push(position[0], position[1], position[2])
  if (work.uvs) work.uvs.push(uv?.[0] ?? 0, uv?.[1] ?? 0)
  return target
}

function slotOf(mesh: EditableMesh, face: number): number {
  return mesh.faceSlots?.[face] ?? 0
}

function finalize(work: WorkingMesh): EditableMesh {
  assertEditableMeshLimit(work.indices.length / 3)
  const mesh: EditableMesh = {
    positions: new Float32Array(work.positions),
    indices: new Uint32Array(work.indices),
    uvs: work.uvs ? new Float32Array(work.uvs) : null,
    normals: null,
    faceSlots: work.faceSlots ? new Uint16Array(work.faceSlots) : null,
  }
  return { ...mesh, normals: computeEditableNormals(mesh) }
}

/** 面积加权顶点法线；拓扑操作后统一调用。 */
export function computeEditableNormals(mesh: EditableMesh): Float32Array {
  const positionCount = mesh.positions.length / 3
  const normals = new Float32Array(positionCount * 3)
  for (let face = 0; face < editableMeshTriangleCount(mesh); face += 1) {
    const a = mesh.indices[face * 3]!
    const b = mesh.indices[face * 3 + 1]!
    const c = mesh.indices[face * 3 + 2]!
    const abx = mesh.positions[b * 3]! - mesh.positions[a * 3]!
    const aby = mesh.positions[b * 3 + 1]! - mesh.positions[a * 3 + 1]!
    const abz = mesh.positions[b * 3 + 2]! - mesh.positions[a * 3 + 2]!
    const acx = mesh.positions[c * 3]! - mesh.positions[a * 3]!
    const acy = mesh.positions[c * 3 + 1]! - mesh.positions[a * 3 + 1]!
    const acz = mesh.positions[c * 3 + 2]! - mesh.positions[a * 3 + 2]!
    const nx = aby * acz - abz * acy
    const ny = abz * acx - abx * acz
    const nz = abx * acy - aby * acx
    const a3 = a * 3
    const b3 = b * 3
    const c3 = c * 3
    normals[a3] += nx
    normals[a3 + 1] += ny
    normals[a3 + 2] += nz
    normals[b3] += nx
    normals[b3 + 1] += ny
    normals[b3 + 2] += nz
    normals[c3] += nx
    normals[c3 + 1] += ny
    normals[c3 + 2] += nz
  }
  for (let vertex = 0; vertex < positionCount; vertex += 1) {
    const length = Math.hypot(
      normals[vertex * 3]!,
      normals[vertex * 3 + 1]!,
      normals[vertex * 3 + 2]!,
    )
    if (length > 1e-12) {
      normals[vertex * 3] /= length
      normals[vertex * 3 + 1] /= length
      normals[vertex * 3 + 2] /= length
    } else {
      normals[vertex * 3 + 1] = 1
    }
  }
  return normals
}

function faceVertices(mesh: Pick<EditableMesh, 'indices'>, face: number): [number, number, number] {
  return [mesh.indices[face * 3]!, mesh.indices[face * 3 + 1]!, mesh.indices[face * 3 + 2]!]
}

function faceNormal(
  mesh: Pick<EditableMesh, 'positions' | 'indices'>,
  face: number,
): [number, number, number] {
  const [a, b, c] = faceVertices(mesh, face)
  const ab = [0, 1, 2].map((axis) => mesh.positions[b * 3 + axis]! - mesh.positions[a * 3 + axis]!)
  const ac = [0, 1, 2].map((axis) => mesh.positions[c * 3 + axis]! - mesh.positions[a * 3 + axis]!)
  const nx = ab[1]! * ac[2]! - ab[2]! * ac[1]!
  const ny = ab[2]! * ac[0]! - ab[0]! * ac[2]!
  const nz = ab[0]! * ac[1]! - ab[1]! * ac[0]!
  const length = Math.hypot(nx, ny, nz)
  return length > 1e-12 ? [nx / length, ny / length, nz / length] : [0, 1, 0]
}

function faceCenter(
  mesh: Pick<EditableMesh, 'positions' | 'indices'>,
  face: number,
): [number, number, number] {
  const [a, b, c] = faceVertices(mesh, face)
  return [0, 1, 2].map((axis) => {
    return (
      (mesh.positions[a * 3 + axis]! +
        mesh.positions[b * 3 + axis]! +
        mesh.positions[c * 3 + axis]!) /
      3
    )
  }) as [number, number, number]
}

function selectedSet(faces: Iterable<number>, faceCount: number): Set<number> {
  const result = new Set<number>()
  for (const face of faces) {
    if (Number.isInteger(face) && face >= 0 && face < faceCount) result.add(face)
  }
  return result
}

/**
 * 面挤出：选区边界生成侧壁，顶面沿平均法线移动。
 * 选区内部共享边不生成侧壁，和 Blender 的区域挤出语义一致。
 */
export function extrudeEditableFaces(
  mesh: EditableMesh,
  faces: Iterable<number>,
  distance: number,
): EditableMesh {
  const faceCount = editableMeshTriangleCount(mesh)
  const selected = selectedSet(faces, faceCount)
  if (selected.size === 0 || !Number.isFinite(distance)) return mesh

  const work = toWorking(mesh)
  const average = [0, 0, 0]
  for (const face of selected) {
    const normal = faceNormal(mesh, face)
    average[0] += normal[0]
    average[1] += normal[1]
    average[2] += normal[2]
  }
  const length = Math.hypot(average[0]!, average[1]!, average[2]!)
  const direction: [number, number, number] =
    length > 1e-12 ? [average[0]! / length, average[1]! / length, average[2]! / length] : [0, 1, 0]
  const delta: [number, number, number] = [
    direction[0] * distance,
    direction[1] * distance,
    direction[2] * distance,
  ]

  const selectedVertices = new Set<number>()
  for (const face of selected) {
    for (const vertex of faceVertices(mesh, face)) selectedVertices.add(vertex)
  }
  const topVertex = new Map<number, number>()
  for (const vertex of selectedVertices) {
    const index = addVertex(work, vertex)
    work.positions[index * 3] += delta[0]
    work.positions[index * 3 + 1] += delta[1]
    work.positions[index * 3 + 2] += delta[2]
    topVertex.set(vertex, index)
  }

  // 选区边界：只在被一个选中面使用的边上生成侧壁。
  const edgeUse = new Map<string, { count: number; a: number; b: number; slot: number }>()
  for (const face of selected) {
    const [a, b, c] = faceVertices(mesh, face)
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = editableEdgeKey(from, to)
      const entry = edgeUse.get(key)
      if (entry) entry.count += 1
      else edgeUse.set(key, { count: 1, a: from, b: to, slot: slotOf(mesh, face) })
    }
  }

  const indices: number[] = []
  const slots: number[] = []
  const pushFace = (a: number, b: number, c: number, slot: number) => {
    indices.push(a, b, c)
    slots.push(slot)
  }

  for (let face = 0; face < faceCount; face += 1) {
    if (selected.has(face)) continue
    const [a, b, c] = faceVertices(mesh, face)
    pushFace(a, b, c, slotOf(mesh, face))
  }

  for (const edge of edgeUse.values()) {
    if (edge.count !== 1) continue
    const aTop = topVertex.get(edge.a)!
    const bTop = topVertex.get(edge.b)!
    pushFace(edge.a, edge.b, bTop, edge.slot)
    pushFace(edge.a, bTop, aTop, edge.slot)
  }

  for (const face of selected) {
    const [a, b, c] = faceVertices(mesh, face)
    pushFace(topVertex.get(a)!, topVertex.get(b)!, topVertex.get(c)!, slotOf(mesh, face))
  }

  work.indices = indices
  work.faceSlots = mesh.faceSlots ? slots : null
  return finalize(work)
}

/** 每个选中三角面向重心内插；新面用平面 UV 兜底。 */
export function insetEditableFaces(
  mesh: EditableMesh,
  faces: Iterable<number>,
  amount: number,
): EditableMesh {
  const faceCount = editableMeshTriangleCount(mesh)
  const selected = selectedSet(faces, faceCount)
  if (selected.size === 0 || !Number.isFinite(amount) || amount <= 0) return mesh

  const work = toWorking(mesh)
  const indices: number[] = []
  const slots: number[] = []
  const pushFace = (a: number, b: number, c: number, slot: number) => {
    indices.push(a, b, c)
    slots.push(slot)
  }
  const insetVertex = new Map<string, number>()

  for (let face = 0; face < faceCount; face += 1) {
    if (!selected.has(face)) {
      const [a, b, c] = faceVertices(mesh, face)
      pushFace(a, b, c, slotOf(mesh, face))
      continue
    }

    const [a, b, c] = faceVertices(mesh, face)
    const center = faceCenter(mesh, face)
    const slot = slotOf(mesh, face)
    const inner: number[] = []
    for (const vertex of [a, b, c]) {
      const key = `${face}:${vertex}`
      let index = insetVertex.get(key)
      if (index === undefined) {
        const position = [0, 1, 2].map((axis) => mesh.positions[vertex * 3 + axis]!)
        const distance = Math.hypot(
          center[0] - position[0]!,
          center[1] - position[1]!,
          center[2] - position[2]!,
        )
        const t = distance > 1e-9 ? Math.min(0.45, amount / distance) : 0
        const u = mesh.uvs
          ? ([
              mesh.uvs[vertex * 2]! + (0.5 - mesh.uvs[vertex * 2]!) * t,
              mesh.uvs[vertex * 2 + 1]! + (0.5 - mesh.uvs[vertex * 2 + 1]!) * t,
            ] as [number, number])
          : undefined
        index = addVertexAt(
          work,
          [
            position[0]! + (center[0] - position[0]!) * t,
            position[1]! + (center[1] - position[1]!) * t,
            position[2]! + (center[2] - position[2]!) * t,
          ],
          u,
        )
        insetVertex.set(key, index)
      }
      inner.push(index)
    }

    // 3 条边各补一个四边形（2 三角面），再加内层面。
    for (let corner = 0; corner < 3; corner += 1) {
      const from = [a, b, c][corner]!
      const to = [a, b, c][(corner + 1) % 3]!
      const fromInner = inner[corner]!
      const toInner = inner[(corner + 1) % 3]!
      pushFace(from, to, toInner, slot)
      pushFace(from, toInner, fromInner, slot)
    }
    pushFace(inner[0]!, inner[1]!, inner[2]!, slot)
  }

  work.indices = indices
  work.faceSlots = mesh.faceSlots ? slots : null
  return finalize(work)
}

function thirdVertex(mesh: EditableMesh, face: number, a: number, b: number): number | null {
  for (const vertex of faceVertices(mesh, face)) {
    if (vertex !== a && vertex !== b) return vertex
  }
  return null
}

function positionOf(mesh: EditableMesh, vertex: number): [number, number, number] {
  return [
    mesh.positions[vertex * 3]!,
    mesh.positions[vertex * 3 + 1]!,
    mesh.positions[vertex * 3 + 2]!,
  ]
}

function lerp(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  t: number,
): [number, number, number] {
  return [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
    from[2] + (to[2] - from[2]) * t,
  ]
}

function sameWinding(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  reference: readonly [number, number, number],
): boolean {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const nx = ab[1]! * ac[2]! - ab[2]! * ac[1]!
  const ny = ab[2]! * ac[0]! - ab[0]! * ac[2]!
  const nz = ab[0]! * ac[1]! - ab[1]! * ac[0]!
  return nx * reference[0] + ny * reference[1] + nz * reference[2] >= 0
}

/**
 * 单边倒角（受控子集）。
 *
 * 只处理恰好共享两个面的内部边；边界边、非流形边和相邻边会跳过。
 * 倒角带沿边方向生成 segments 段，并补两个角三角形封闭。
 */
export function bevelEditableEdges(
  mesh: EditableMesh,
  edgeIndices: Iterable<number>,
  amount: number,
  segments = 1,
): MeshEditResult {
  const topology = buildEditableTopology(mesh)
  const requested = [...new Set(edgeIndices)].filter(
    (index) => Number.isInteger(index) && index >= 0 && index < topology.edges.length,
  )
  const skippedEdges: number[] = []
  let current = mesh

  for (const edgeIndex of requested) {
    const edge = buildEditableTopology(current).edges[edgeIndex]
    if (!edge || edge.faces.length !== 2) {
      skippedEdges.push(edgeIndex)
      continue
    }
    const next = bevelSingleEdge(current, edge, amount, segments)
    if (!next) {
      skippedEdges.push(edgeIndex)
      continue
    }
    current = next
  }

  return { mesh: current, skippedEdges }
}

function bevelSingleEdge(
  mesh: EditableMesh,
  edge: EditableEdge,
  amount: number,
  segments: number,
): EditableMesh | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  const [faceA, faceB] = edge.faces as [number, number]
  const c1 = thirdVertex(mesh, faceA, edge.a, edge.b)
  const c2 = thirdVertex(mesh, faceB, edge.a, edge.b)
  if (c1 === null || c2 === null) return null

  const a = positionOf(mesh, edge.a)
  const b = positionOf(mesh, edge.b)
  const ca = positionOf(mesh, c1)
  const cb = positionOf(mesh, c2)
  const distanceA1 = Math.hypot(ca[0] - a[0], ca[1] - a[1], ca[2] - a[2])
  const distanceB1 = Math.hypot(ca[0] - b[0], ca[1] - b[1], ca[2] - b[2])
  const distanceA2 = Math.hypot(cb[0] - a[0], cb[1] - a[1], cb[2] - a[2])
  const distanceB2 = Math.hypot(cb[0] - b[0], cb[1] - b[1], cb[2] - b[2])
  const limit = Math.min(distanceA1, distanceB1, distanceA2, distanceB2) * 0.45
  const safeAmount = Math.min(amount, limit)
  if (safeAmount <= 1e-7) return null

  const work = toWorking(mesh)
  const uvOf = (vertex: number): [number, number] | undefined =>
    mesh.uvs ? [mesh.uvs[vertex * 2]!, mesh.uvs[vertex * 2 + 1]!] : undefined
  const a1 = addVertexAt(work, lerp(a, ca, safeAmount / Math.max(distanceA1, 1e-9)), uvOf(edge.a))
  const b1 = addVertexAt(work, lerp(b, ca, safeAmount / Math.max(distanceB1, 1e-9)), uvOf(edge.b))
  const a2 = addVertexAt(work, lerp(a, cb, safeAmount / Math.max(distanceA2, 1e-9)), uvOf(edge.a))
  const b2 = addVertexAt(work, lerp(b, cb, safeAmount / Math.max(distanceB2, 1e-9)), uvOf(edge.b))

  const slot = slotOf(mesh, faceA)
  const reference = faceNormal(mesh, faceA)
  const indices: number[] = []
  const slots: number[] = []
  const push = (aIndex: number, bIndex: number, cIndex: number) => {
    indices.push(aIndex, bIndex, cIndex)
    slots.push(slot)
  }
  const pushOriented = (
    pa: readonly [number, number, number],
    pb: readonly [number, number, number],
    pc: readonly [number, number, number],
    va: number,
    vb: number,
    vc: number,
    ref: readonly [number, number, number],
  ) => {
    if (sameWinding(pa, pb, pc, ref)) push(va, vb, vc)
    else push(va, vc, vb)
  }

  const faceCount = editableMeshTriangleCount(mesh)
  for (let face = 0; face < faceCount; face += 1) {
    if (face === faceA || face === faceB) continue
    const offset = face * 3
    push(mesh.indices[offset]!, mesh.indices[offset + 1]!, mesh.indices[offset + 2]!)
  }

  const replace = (face: number, fromA: number, fromB: number, toA: number, toB: number) => {
    const [va, vb, vc] = faceVertices(mesh, face)
    const mapped = [va, vb, vc].map((vertex) =>
      vertex === fromA ? toA : vertex === fromB ? toB : vertex,
    )
    push(mapped[0]!, mapped[1]!, mapped[2]!)
  }
  replace(faceA, edge.a, edge.b, a1, b1)
  replace(faceB, edge.a, edge.b, a2, b2)

  const segmentCount = Math.max(1, Math.min(8, Math.round(segments)))
  const edgeA1 = lerp(a, ca, safeAmount / Math.max(distanceA1, 1e-9))
  const edgeB1 = lerp(b, ca, safeAmount / Math.max(distanceB1, 1e-9))
  const edgeA2 = lerp(a, cb, safeAmount / Math.max(distanceA2, 1e-9))
  const edgeB2 = lerp(b, cb, safeAmount / Math.max(distanceB2, 1e-9))
  const left: number[] = [a1]
  const right: number[] = [b1]
  const aPositions: Array<[number, number, number]> = [edgeA1]
  const bPositions: Array<[number, number, number]> = [edgeB1]
  for (let segment = 1; segment < segmentCount; segment += 1) {
    const t = segment / segmentCount
    const positionA = lerp(edgeA1, edgeA2, t)
    const positionB = lerp(edgeB1, edgeB2, t)
    left.push(addVertexAt(work, positionA, uvOf(edge.a)))
    right.push(addVertexAt(work, positionB, uvOf(edge.b)))
    aPositions.push(positionA)
    bPositions.push(positionB)
  }
  left.push(a2)
  right.push(b2)
  aPositions.push(edgeA2)
  bPositions.push(edgeB2)

  for (let segment = 0; segment < segmentCount; segment += 1) {
    const aLeft = aPositions[segment]!
    const bLeft = bPositions[segment]!
    const aRight = aPositions[segment + 1]!
    const bRight = bPositions[segment + 1]!
    pushOriented(
      aLeft,
      bLeft,
      bRight,
      left[segment]!,
      right[segment]!,
      right[segment + 1]!,
      reference,
    )
    pushOriented(
      aLeft,
      bRight,
      aRight,
      left[segment]!,
      right[segment + 1]!,
      left[segment + 1]!,
      reference,
    )
  }

  // 角三角形把倒角带与原始顶点连起来；否则边两端会破洞。
  pushOriented(a, aPositions[0]!, aPositions.at(-1)!, edge.a, left[0]!, left.at(-1)!, reference)
  pushOriented(b, bPositions.at(-1)!, bPositions[0]!, edge.b, right.at(-1)!, right[0]!, reference)

  // 保留原始顶点，避免相邻面索引失效；新几何只替换两个相邻面。
  work.indices = indices
  work.faceSlots = mesh.faceSlots ? slots : null
  return finalize(work)
}

/** 按距离合并重复顶点；默认位置 + UV 都相同才合并。 */
export function mergeEditableVertices(
  mesh: EditableMesh,
  tolerance = 1e-4,
  mergeAcrossUv = false,
): EditableMesh {
  if (mergeAcrossUv && mesh.uvs) {
    return weldEditableMesh({ ...mesh, uvs: null }, tolerance)
  }
  return weldEditableMesh(mesh, tolerance)
}

export interface SeparatedEditableMesh {
  kept: EditableMesh
  separated: EditableMesh
}

function compactMesh(mesh: EditableMesh, faces: ReadonlySet<number>): EditableMesh {
  const remap = new Map<number, number>()
  const positions: number[] = []
  const uvs: number[] | null = mesh.uvs ? [] : null
  const indices: number[] = []
  const slots: number[] | null = mesh.faceSlots ? [] : null

  for (const face of faces) {
    const [a, b, c] = faceVertices(mesh, face)
    for (const vertex of [a, b, c]) {
      if (remap.has(vertex)) continue
      const target = positions.length / 3
      remap.set(vertex, target)
      positions.push(
        mesh.positions[vertex * 3]!,
        mesh.positions[vertex * 3 + 1]!,
        mesh.positions[vertex * 3 + 2]!,
      )
      if (uvs && mesh.uvs) uvs.push(mesh.uvs[vertex * 2]!, mesh.uvs[vertex * 2 + 1]!)
    }
    indices.push(remap.get(a)!, remap.get(b)!, remap.get(c)!)
    if (slots && mesh.faceSlots) slots.push(mesh.faceSlots[face]!)
  }

  return finalize({ positions, uvs, indices, faceSlots: slots })
}

/** 分离选中面：保留与分离部分各自成为独立 EditableMesh。 */
export function separateEditableFaces(
  mesh: EditableMesh,
  faces: Iterable<number>,
): SeparatedEditableMesh {
  const faceCount = editableMeshTriangleCount(mesh)
  const selected = selectedSet(faces, faceCount)
  const kept = new Set<number>()
  for (let face = 0; face < faceCount; face += 1) {
    if (!selected.has(face)) kept.add(face)
  }
  return { kept: compactMesh(mesh, kept), separated: compactMesh(mesh, selected) }
}

function subdivideOnce(
  mesh: EditableMesh,
  selected: ReadonlySet<number>,
): { mesh: EditableMesh; children: Map<number, number[]> } {
  const work = toWorking(mesh)
  const indices: number[] = []
  const slots: number[] = []
  const midpoint = new Map<string, number>()
  const children = new Map<number, number[]>()

  const push = (a: number, b: number, c: number, slot: number) => {
    indices.push(a, b, c)
    slots.push(slot)
  }
  const mid = (a: number, b: number): number => {
    const key = editableEdgeKey(a, b)
    const existing = midpoint.get(key)
    if (existing !== undefined) return existing
    const uv = mesh.uvs
      ? ([
          (mesh.uvs[a * 2]! + mesh.uvs[b * 2]!) / 2,
          (mesh.uvs[a * 2 + 1]! + mesh.uvs[b * 2 + 1]!) / 2,
        ] as [number, number])
      : undefined
    const index = addVertexAt(work, lerp(positionOf(mesh, a), positionOf(mesh, b), 0.5), uv)
    midpoint.set(key, index)
    return index
  }

  const faceCount = editableMeshTriangleCount(mesh)
  for (let face = 0; face < faceCount; face += 1) {
    const [a, b, c] = faceVertices(mesh, face)
    if (!selected.has(face)) {
      push(a, b, c, slotOf(mesh, face))
      continue
    }
    const ab = mid(a, b)
    const bc = mid(b, c)
    const ca = mid(c, a)
    const slot = slotOf(mesh, face)
    const start = indices.length / 3
    push(a, ab, ca, slot)
    push(ab, b, bc, slot)
    push(ca, bc, c, slot)
    push(ab, bc, ca, slot)
    children.set(face, [start, start + 1, start + 2, start + 3])
  }

  work.indices = indices
  work.faceSlots = mesh.faceSlots ? slots : null
  return { mesh: finalize(work), children }
}

/** 拉普拉斯平滑；边界顶点保持不动，避免薄片边缘收缩。 */
export function smoothEditableMesh(mesh: EditableMesh, iterations = 1): EditableMesh {
  const topology = buildEditableTopology(mesh)
  const boundary = new Set<number>()
  for (const edge of topology.edges) {
    if (edge.faces.length === 1) {
      boundary.add(edge.a)
      boundary.add(edge.b)
    }
  }
  let positions = Array.from(mesh.positions)
  for (let iteration = 0; iteration < Math.max(0, Math.min(4, iterations)); iteration += 1) {
    const next = positions.slice()
    for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
      if (boundary.has(vertex)) continue
      const neighbors = topology.vertexNeighbors.get(vertex)
      if (!neighbors || neighbors.size === 0) continue
      const average = [0, 0, 0]
      for (const neighbor of neighbors) {
        average[0] += positions[neighbor * 3]!
        average[1] += positions[neighbor * 3 + 1]!
        average[2] += positions[neighbor * 3 + 2]!
      }
      for (let axis = 0; axis < 3; axis += 1) {
        next[vertex * 3 + axis] = average[axis]! / neighbors.size
      }
    }
    positions = next
  }
  const result: EditableMesh = {
    ...mesh,
    positions: new Float32Array(positions),
    normals: null,
  }
  return { ...result, normals: computeEditableNormals(result) }
}

/** 细分选中面，层级 1–3；smooth 在细分后做拉普拉斯平滑。 */
export function subdivideEditableFaces(
  mesh: EditableMesh,
  faces: Iterable<number>,
  levels = 1,
  smooth = false,
): EditableMesh {
  const faceCount = editableMeshTriangleCount(mesh)
  let selected = selectedSet(faces, faceCount)
  if (selected.size === 0) return mesh
  let current = mesh
  const levelCount = Math.max(1, Math.min(3, Math.round(levels)))
  for (let level = 0; level < levelCount; level += 1) {
    const result = subdivideOnce(current, selected)
    current = result.mesh
    const next = new Set<number>()
    for (const face of selected) {
      for (const child of result.children.get(face) ?? []) next.add(child)
    }
    selected = next
  }
  return smooth ? smoothEditableMesh(current, 2) : current
}

/** 把面选择转换为去重顶点集合。 */
export function verticesOfFaces(
  mesh: Pick<EditableMesh, 'indices'>,
  faces: Iterable<number>,
): Set<number> {
  const result = new Set<number>()
  for (const face of faces) {
    for (const vertex of faceVertices({ indices: mesh.indices }, face)) result.add(vertex)
  }
  return result
}

/**
 * 元素变换：矩阵作用于选中顶点；proportional 半径内按平滑衰减带动邻域。
 * 这是 M3-7 比例编辑的核心，编辑器 UI 只负责提供矩阵与半径。
 */
export function transformEditableVertices(
  mesh: EditableMesh,
  vertices: Iterable<number>,
  matrix: {
    apply: (position: [number, number, number]) => [number, number, number]
  },
  proportional?: { radius: number },
): EditableMesh {
  const selected = new Set<number>()
  for (const vertex of vertices) {
    if (Number.isInteger(vertex) && vertex >= 0 && vertex < mesh.positions.length / 3) {
      selected.add(vertex)
    }
  }
  if (selected.size === 0) return mesh

  const weights = new Map<number, number>()
  for (const vertex of selected) weights.set(vertex, 1)

  if (proportional && proportional.radius > 0) {
    const radius = proportional.radius
    for (let vertex = 0; vertex < mesh.positions.length / 3; vertex += 1) {
      if (selected.has(vertex)) continue
      let nearest = Infinity
      for (const source of selected) {
        const distance = Math.hypot(
          mesh.positions[vertex * 3]! - mesh.positions[source * 3]!,
          mesh.positions[vertex * 3 + 1]! - mesh.positions[source * 3 + 1]!,
          mesh.positions[vertex * 3 + 2]! - mesh.positions[source * 3 + 2]!,
        )
        if (distance < nearest) nearest = distance
      }
      if (nearest < radius) {
        const t = 1 - nearest / radius
        weights.set(vertex, t * t * (3 - 2 * t))
      }
    }
  }

  const positions = Array.from(mesh.positions)
  for (const [vertex, weight] of weights) {
    const from: [number, number, number] = [
      positions[vertex * 3]!,
      positions[vertex * 3 + 1]!,
      positions[vertex * 3 + 2]!,
    ]
    const to = matrix.apply(from)
    positions[vertex * 3] = from[0] + (to[0] - from[0]) * weight
    positions[vertex * 3 + 1] = from[1] + (to[1] - from[1]) * weight
    positions[vertex * 3 + 2] = from[2] + (to[2] - from[2]) * weight
  }

  const result: EditableMesh = {
    ...mesh,
    positions: new Float32Array(positions),
    normals: null,
  }
  return { ...result, normals: computeEditableNormals(result) }
}

/**
 * 从起始边沿“最直”的相邻边扩展出边环；三角网格上为近似环选。
 * 在每个端点选择与入边夹角最大（方向最接近直线）的候选边。
 */
export function selectEdgeLoop(
  mesh: Pick<EditableMesh, 'positions'>,
  topology: EditableTopology,
  startEdge: number,
): number[] {
  if (startEdge < 0 || startEdge >= topology.edges.length) return []
  const visited = new Set<number>()
  const stack = [startEdge]

  const direction = (from: number, to: number): [number, number, number] => {
    const dx = mesh.positions[to * 3]! - mesh.positions[from * 3]!
    const dy = mesh.positions[to * 3 + 1]! - mesh.positions[from * 3 + 1]!
    const dz = mesh.positions[to * 3 + 2]! - mesh.positions[from * 3 + 2]!
    const length = Math.hypot(dx, dy, dz) || 1
    return [dx / length, dy / length, dz / length]
  }

  while (stack.length > 0) {
    const edgeIndex = stack.pop()!
    if (visited.has(edgeIndex)) continue
    visited.add(edgeIndex)
    const edge = topology.edges[edgeIndex]!

    for (const endpoint of [edge.a, edge.b]) {
      const other = endpoint === edge.a ? edge.b : edge.a
      const incoming = direction(other, endpoint)
      let best = -1
      let bestDot = 0.5
      for (const candidateVertex of topology.vertexNeighbors.get(endpoint) ?? []) {
        if (candidateVertex === other) continue
        const nextIndex = topology.edgeIndex.get(editableEdgeIndexKey(endpoint, candidateVertex))
        if (nextIndex === undefined || visited.has(nextIndex)) continue
        const outgoing = direction(endpoint, candidateVertex)
        const dot =
          incoming[0] * outgoing[0] + incoming[1] * outgoing[1] + incoming[2] * outgoing[2]
        if (dot > bestDot) {
          bestDot = dot
          best = nextIndex
        }
      }
      if (best >= 0) stack.push(best)
    }
  }
  return [...visited]
}
