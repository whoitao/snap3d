import {
  createThreeGeometry,
  getNode,
  isLinkedGroup,
  isModelGeometry,
  resolveLinkedSource,
  type Scene,
  type SceneNode,
  type SceneTransform,
} from '@snap3d/scene'
import * as THREE from 'three'

export type AlignAxis = 'x' | 'y' | 'z'
export type AlignEdge = 'min' | 'max'

export interface BoxEntry {
  id: string
  min: readonly [number, number, number]
  max: readonly [number, number, number]
}

export type VectorDelta = [number, number, number]

const AXIS_INDEX: Record<AlignAxis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 }

function round(value: number, digits = 6): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function emptyDelta(): VectorDelta {
  return [0, 0, 0]
}

/** 选中项若有祖先也被选中，只让祖先参与，避免子节点被移动两次。 */
export function topLevelSelectionIds(scene: Scene, ids: Iterable<string>): string[] {
  const selected = new Set(ids)
  const lookup = new Map(scene.nodes.map((node) => [node.id, node]))
  return scene.nodes
    .filter((node) => selected.has(node.id))
    .filter((node) => {
      let cursor = node.parentId
      const visited = new Set<string>()
      while (cursor && !visited.has(cursor)) {
        if (selected.has(cursor)) return false
        visited.add(cursor)
        cursor = lookup.get(cursor)?.parentId ?? null
      }
      return true
    })
    .map((node) => node.id)
}

/**
 * 按包围盒边缘对齐。返回每个 id 需要施加的世界位移（只作用于目标轴）。
 * 纯函数：不读全局状态、不修改入参。
 */
export function alignBoxes(
  entries: readonly BoxEntry[],
  axis: AlignAxis,
  edge: AlignEdge,
): Map<string, VectorDelta> {
  const result = new Map<string, VectorDelta>()
  if (entries.length < 2) return result

  const index = AXIS_INDEX[axis]
  const target =
    edge === 'min'
      ? Math.min(...entries.map((entry) => entry.min[index]))
      : Math.max(...entries.map((entry) => entry.max[index]))

  for (const entry of entries) {
    const current = edge === 'min' ? entry.min[index] : entry.max[index]
    const delta = emptyDelta()
    delta[index] = round(target - current)
    result.set(entry.id, delta)
  }
  return result
}

/**
 * 沿轴等距分布：首尾包围盒中心不动，其余中心等间距。
 * 少于 3 项时没有可分布的内容，返回空 Map。
 */
export function distributeBoxes(
  entries: readonly BoxEntry[],
  axis: AlignAxis,
): Map<string, VectorDelta> {
  const result = new Map<string, VectorDelta>()
  if (entries.length < 3) return result

  const index = AXIS_INDEX[axis]
  const sorted = [...entries].sort((a, b) => {
    const diff = (a.min[index] + a.max[index]) / 2 - (b.min[index] + b.max[index]) / 2
    return diff !== 0 ? diff : a.id.localeCompare(b.id)
  })

  const first = (sorted[0].min[index] + sorted[0].max[index]) / 2
  const last = (sorted[sorted.length - 1].min[index] + sorted[sorted.length - 1].max[index]) / 2
  const step = (last - first) / (sorted.length - 1)

  sorted.forEach((entry, order) => {
    const current = (entry.min[index] + entry.max[index]) / 2
    const target = first + step * order
    const delta = emptyDelta()
    delta[index] = round(target - current)
    result.set(entry.id, delta)
  })
  return result
}

export function composeTransformMatrix(transform: SceneTransform): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...transform.position),
    new THREE.Quaternion(...transform.rotation),
    new THREE.Vector3(...transform.scale),
  )
}

/** 计算场景中每个节点的世界矩阵；父子成环时回退为单位矩阵。 */
export function buildWorldMatrices(scene: Scene): Map<string, THREE.Matrix4> {
  const lookup = new Map(scene.nodes.map((node) => [node.id, node]))
  const cache = new Map<string, THREE.Matrix4>()

  const compute = (id: string, visiting: Set<string>): THREE.Matrix4 => {
    const cached = cache.get(id)
    if (cached) return cached
    const node = lookup.get(id)
    if (!node) return new THREE.Matrix4()

    const local = composeTransformMatrix(node.transform)
    if (!node.parentId) {
      cache.set(id, local)
      return local
    }
    if (visiting.has(id)) return local

    visiting.add(id)
    const parent = compute(node.parentId, visiting)
    visiting.delete(id)
    const world = new THREE.Matrix4().multiplyMatrices(parent, local)
    cache.set(id, world)
    return world
  }

  // 初始访问集合必须为空：若预置自身 id，环检测会把所有非根节点直接判成环，
  // 导致父链不展开、世界矩阵缺失，对齐/分布对组内子节点全部失效。
  for (const node of scene.nodes) compute(node.id, new Set())
  return cache
}

function ownLocalBox(node: SceneNode): THREE.Box3 {
  if (node.type === 'mesh') {
    if (isModelGeometry(node.geometry)) return new THREE.Box3()
    const geometry = createThreeGeometry(node.geometry)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox?.clone() ?? new THREE.Box3()
    geometry.dispose()
    return box
  }
  // 灯光/相机/空组用原点处极小的盒参与对齐，避免退化成无穷大。
  return new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(),
    new THREE.Vector3(0.01, 0.01, 0.01),
  )
}

/** 节点在其父空间内的包围盒：基础几何 + 子节点递归并集。 */
export function localBoxOf(scene: Scene, nodeId: string): THREE.Box3 {
  const node = getNode(scene, nodeId)
  if (!node) return new THREE.Box3()
  // 链接实例：使用源组件子树在源根空间内的本地包围盒；不复制源根变换，
  // 实例自身变换由调用方（selectionBoxes / 父级递归）乘一次。
  if (isLinkedGroup(node)) {
    // 链式引用穿透到最终源；嵌套链接的子组在下方递归 localBoxOf 时各自展开。
    const source = resolveLinkedSource(scene, node.linkedSourceId)
    if (!source || source.id === nodeId) {
      return new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(),
        new THREE.Vector3(0.01, 0.01, 0.01),
      )
    }
    // 跳过源根自身 transform，直接并集其规范子节点。
    const sourceBox = new THREE.Box3()
    for (const child of scene.nodes.filter((item) => item.parentId === source.id)) {
      const childBox = localBoxOf(scene, child.id)
      if (childBox.isEmpty()) continue
      childBox.applyMatrix4(composeTransformMatrix(child.transform))
      sourceBox.union(childBox)
    }
    if (sourceBox.isEmpty()) {
      sourceBox.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(0.01, 0.01, 0.01))
    }
    return sourceBox
  }
  const children = scene.nodes.filter((child) => child.parentId === nodeId)
  const box = node.type === 'group' ? new THREE.Box3() : ownLocalBox(node)
  for (const child of children) {
    const childBox = localBoxOf(scene, child.id)
    if (childBox.isEmpty()) continue
    childBox.applyMatrix4(composeTransformMatrix(child.transform))
    box.union(childBox)
  }
  if (box.isEmpty()) {
    box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(0.01, 0.01, 0.01))
  }
  return box
}

/** 选中集合（自动去掉被选中祖先覆盖的子节点）的世界包围盒。 */
export function selectionBoxes(scene: Scene, ids: Iterable<string>): BoxEntry[] {
  const worldMatrices = buildWorldMatrices(scene)
  const result: BoxEntry[] = []
  for (const id of topLevelSelectionIds(scene, ids)) {
    const world = worldMatrices.get(id)
    if (!world) continue
    const box = localBoxOf(scene, id).applyMatrix4(world)
    if (box.isEmpty()) continue
    result.push({
      id,
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    })
  }
  return result
}

/** 把世界位移换算成各节点的本地 transform（只改 position，旋转/缩放保持）。 */
export function transformsFromWorldDeltas(
  scene: Scene,
  deltas: ReadonlyMap<string, VectorDelta>,
): Array<{ id: string; transform: SceneTransform }> {
  const worldMatrices = buildWorldMatrices(scene)
  const result: Array<{ id: string; transform: SceneTransform }> = []

  for (const [id, delta] of deltas) {
    const node = getNode(scene, id)
    const world = worldMatrices.get(id)
    if (!node || !world || (delta[0] === 0 && delta[1] === 0 && delta[2] === 0)) continue

    const target = new THREE.Vector3().setFromMatrixPosition(world).add(new THREE.Vector3(...delta))
    let local = target
    if (node.parentId) {
      const parentWorld = worldMatrices.get(node.parentId)
      if (parentWorld) local = target.applyMatrix4(parentWorld.clone().invert())
    }

    result.push({
      id,
      transform: {
        ...node.transform,
        position: [round(local.x), round(local.y), round(local.z)],
      },
    })
  }
  return result
}

export function alignSelectionTransforms(
  scene: Scene,
  ids: Iterable<string>,
  axis: AlignAxis,
  edge: AlignEdge,
): Array<{ id: string; transform: SceneTransform }> {
  return transformsFromWorldDeltas(scene, alignBoxes(selectionBoxes(scene, ids), axis, edge))
}

export function distributeSelectionTransforms(
  scene: Scene,
  ids: Iterable<string>,
  axis: AlignAxis,
): Array<{ id: string; transform: SceneTransform }> {
  return transformsFromWorldDeltas(scene, distributeBoxes(selectionBoxes(scene, ids), axis))
}

/**
 * 对齐到活动对象（主选中项）：其余选中项按边缘对齐到活动对象的包围盒。
 * 活动对象自身不移动；锁定节点不参与。
 */
export function alignToActiveTransforms(
  scene: Scene,
  ids: Iterable<string>,
  activeId: string | null,
  axis: AlignAxis,
  edge: AlignEdge,
): Array<{ id: string; transform: SceneTransform }> {
  if (!activeId) return []
  const entries = selectionBoxes(scene, ids).filter((entry) => {
    const node = getNode(scene, entry.id)
    return node !== null && !node.locked
  })
  const active = selectionBoxes(scene, [activeId])[0]
  if (!active || entries.length < 2 || !entries.some((entry) => entry.id === activeId)) return []

  const index = AXIS_INDEX[axis]
  const target = edge === 'min' ? active.min[index] : active.max[index]
  const deltas = new Map<string, VectorDelta>()

  for (const entry of entries) {
    if (entry.id === activeId) continue
    const current = edge === 'min' ? entry.min[index] : entry.max[index]
    const delta = emptyDelta()
    delta[index] = round(target - current)
    deltas.set(entry.id, delta)
  }
  return transformsFromWorldDeltas(scene, deltas)
}

/**
 * 按间隙等距：固定第一个（沿轴最靠前）对象，其余对象保持自身宽度、
 * 以相同间隙依次排开。少于 3 项返回空。
 */
export function distributeGapTransforms(
  scene: Scene,
  ids: Iterable<string>,
  axis: AlignAxis,
): Array<{ id: string; transform: SceneTransform }> {
  const entries = selectionBoxes(scene, ids).filter((entry) => {
    const node = getNode(scene, entry.id)
    return node !== null && !node.locked
  })
  if (entries.length < 3) return []

  const index = AXIS_INDEX[axis]
  const sorted = [...entries].sort((a, b) => a.min[index] - b.min[index])
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  const totalWidth = sorted.reduce((sum, entry) => sum + (entry.max[index] - entry.min[index]), 0)
  const gap = (last.max[index] - first.min[index] - totalWidth) / (sorted.length - 1)

  const deltas = new Map<string, VectorDelta>()
  let cursor = first.max[index] + gap
  for (let order = 1; order < sorted.length; order += 1) {
    const entry = sorted[order]
    const delta = emptyDelta()
    delta[index] = round(cursor - entry.min[index])
    deltas.set(entry.id, delta)
    cursor += entry.max[index] - entry.min[index] + gap
  }
  return transformsFromWorldDeltas(scene, deltas)
}

/** 世界矩阵直接分解为 transform（父级为单位矩阵时使用，如分组/粘贴根节点）。 */
export function decomposeWorldTransform(worldMatrix: THREE.Matrix4): SceneTransform {
  const position = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  worldMatrix.decompose(position, rotation, scale)
  return {
    position: [round(position.x), round(position.y), round(position.z)],
    rotation: [rotation.x, rotation.y, rotation.z, rotation.w],
    scale: [
      Math.max(0.001, round(scale.x)),
      Math.max(0.001, round(scale.y)),
      Math.max(0.001, round(scale.z)),
    ],
  }
}

/** 世界矩阵拆成节点在指定父空间下的 transform，用于分组/粘贴时保持世界位置。 */
export function transformFromWorld(
  scene: Scene,
  nodeId: string,
  worldMatrix: THREE.Matrix4,
): SceneTransform | null {
  const node = getNode(scene, nodeId)
  if (!node) return null
  let local = worldMatrix
  if (node.parentId) {
    const parentWorld = buildWorldMatrices(scene).get(node.parentId)
    if (parentWorld)
      local = new THREE.Matrix4().multiplyMatrices(parentWorld.clone().invert(), worldMatrix)
  }
  const position = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  local.decompose(position, rotation, scale)
  return {
    position: [round(position.x), round(position.y), round(position.z)],
    rotation: [rotation.x, rotation.y, rotation.z, rotation.w],
    scale: [
      Math.max(0.001, round(scale.x)),
      Math.max(0.001, round(scale.y)),
      Math.max(0.001, round(scale.z)),
    ],
  }
}
