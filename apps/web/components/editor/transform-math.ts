import * as THREE from 'three'

import { getNode, type Scene, type SceneNode, type SceneTransform } from '@snap3d/scene'

import {
  decomposeWorldTransform,
  localBoxOf,
  buildWorldMatrices,
  topLevelSelectionIds,
} from './align-distribute'

export type TransformMode = 'translate' | 'rotate' | 'scale'
export type TransformAxis = 'x' | 'y' | 'z'

export interface TransformBasisItem {
  id: string
  node: SceneNode
  world: THREE.Matrix4
  parentInverse: THREE.Matrix4
}

export interface TransformBasis {
  items: TransformBasisItem[]
  pivot: THREE.Vector3
  box: THREE.Box3
  /** M3-7：individual 模式每个对象使用自己的包围盒中心。 */
  pivotMode: 'median' | 'individual' | 'cursor' | 'active'
  pivotById: Map<string, THREE.Vector3>
  /** local/normal 模式下，世界轴需要乘上该朝向。 */
  orientation: THREE.Quaternion
}

export interface TransformBasisOptions {
  pivotMode?: TransformBasis['pivotMode']
  cursor?: readonly [number, number, number]
  orientation?: 'world' | 'local' | 'normal' | 'view'
  /** view 坐标系：相机世界朝向，由画布控制器传入。 */
  viewQuaternion?: THREE.Quaternion
  activeId?: string | null
}

const AXIS_VECTORS: Record<TransformAxis, THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
}

export function axisVector(axis: TransformAxis): THREE.Vector3 {
  return AXIS_VECTORS[axis].clone()
}

function round(value: number, digits = 6): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function mapScale(
  scale: THREE.Vector3,
  axis: TransformAxis | null,
  factor: number,
  exclude: boolean,
) {
  const next = scale.clone()
  if (!axis) return next.multiplyScalar(factor)
  if (exclude) {
    for (const key of ['x', 'y', 'z'] as const) {
      if (key !== axis) next[key] *= factor
    }
    return next
  }
  next[axis] *= factor
  return next
}

function toTransform(matrix: THREE.Matrix4): SceneTransform {
  const position = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  matrix.decompose(position, rotation, scale)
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

/** 记录选中根节点（自动去掉被选中祖先覆盖的子节点）的起始世界矩阵与枢轴。 */
export function captureTransformBasis(
  scene: Scene,
  ids: Iterable<string>,
  options: TransformBasisOptions = {},
): TransformBasis {
  const worldMatrices = buildWorldMatrices(scene)
  const items: TransformBasisItem[] = []
  const box = new THREE.Box3()
  const pivotById = new Map<string, THREE.Vector3>()
  let hasBox = false

  for (const id of topLevelSelectionIds(scene, ids)) {
    const node = getNode(scene, id)
    const world = worldMatrices.get(id)
    if (!node || node.locked || !world) continue
    const parentWorld = node.parentId ? worldMatrices.get(node.parentId) : null
    items.push({
      id,
      node,
      world: world.clone(),
      parentInverse: parentWorld ? parentWorld.clone().invert() : new THREE.Matrix4(),
    })
    const nodeBox = localBoxOf(scene, id).applyMatrix4(world)
    if (!nodeBox.isEmpty()) {
      box.union(nodeBox)
      hasBox = true
      pivotById.set(id, nodeBox.getCenter(new THREE.Vector3()))
    } else {
      pivotById.set(id, new THREE.Vector3().setFromMatrixPosition(world))
    }
  }

  const pivotMode = options.pivotMode ?? 'median'
  let pivot: THREE.Vector3
  if (pivotMode === 'cursor') {
    pivot = new THREE.Vector3(...(options.cursor ?? [0, 0, 0]))
  } else if (pivotMode === 'active') {
    const active =
      (options.activeId ? items.find((item) => item.id === options.activeId) : null) ?? items[0]
    pivot = active
      ? (pivotById.get(active.id)?.clone() ?? new THREE.Vector3())
      : new THREE.Vector3()
  } else {
    pivot = hasBox
      ? box.getCenter(new THREE.Vector3())
      : items.length > 0
        ? new THREE.Vector3().setFromMatrixPosition(items[0].world)
        : new THREE.Vector3()
  }

  const activeItem =
    (options.activeId ? items.find((item) => item.id === options.activeId) : null) ?? items[0]
  const orientation =
    options.orientation === 'view'
      ? (options.viewQuaternion?.clone() ?? new THREE.Quaternion())
      : options.orientation === 'local' || options.orientation === 'normal'
        ? new THREE.Quaternion().setFromRotationMatrix(activeItem?.world ?? new THREE.Matrix4())
        : new THREE.Quaternion()

  return { items, pivot, box, pivotMode, pivotById, orientation }
}

function orientedAxis(basis: TransformBasis, axis: TransformAxis): THREE.Vector3 {
  return axisVector(axis).applyQuaternion(basis.orientation).normalize()
}

function perItemPivot(basis: TransformBasis, item: TransformBasisItem): THREE.Vector3 {
  return basis.pivotMode === 'individual'
    ? (basis.pivotById.get(item.id)?.clone() ?? basis.pivot.clone())
    : basis.pivot
}

function worldPivotMatrix(
  basis: TransformBasis,
  item: TransformBasisItem,
  operation: THREE.Matrix4,
): THREE.Matrix4 {
  const pivot = perItemPivot(basis, item)
  return new THREE.Matrix4()
    .makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(operation)
    .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z))
}

function worldDeltaMatrix(transform: THREE.Matrix4, basis: TransformBasis) {
  return basis.items.map((item) => {
    const world = new THREE.Matrix4().multiplyMatrices(transform, item.world)
    const local = new THREE.Matrix4().multiplyMatrices(item.parentInverse, world)
    return { id: item.id, transform: toTransform(local) }
  })
}

/** 沿世界轴平移；axis 为 null 时使用自由位移向量。 */
export function translateTransforms(
  basis: TransformBasis,
  axis: TransformAxis | null,
  value: number,
  freeDelta?: readonly [number, number, number],
): Array<{ id: string; transform: SceneTransform }> {
  const delta = freeDelta
    ? new THREE.Vector3(...freeDelta).applyQuaternion(basis.orientation)
    : axis
      ? orientedAxis(basis, axis).multiplyScalar(value)
      : new THREE.Vector3()
  return worldDeltaMatrix(new THREE.Matrix4().makeTranslation(delta.x, delta.y, delta.z), basis)
}

/** 绕穿过枢轴的世界轴旋转（弧度为输入）。 */
export function rotateTransforms(
  basis: TransformBasis,
  axisVec: THREE.Vector3,
  radians: number,
): Array<{ id: string; transform: SceneTransform }> {
  const quaternion = new THREE.Quaternion().setFromAxisAngle(
    axisVec.clone().applyQuaternion(basis.orientation).normalize(),
    radians,
  )
  const operation = new THREE.Matrix4().makeRotationFromQuaternion(quaternion)
  return basis.items.map((item) => {
    const world = new THREE.Matrix4().multiplyMatrices(
      worldPivotMatrix(basis, item, operation),
      item.world,
    )
    const local = new THREE.Matrix4().multiplyMatrices(item.parentInverse, world)
    return { id: item.id, transform: toTransform(local) }
  })
}

/** 以枢轴为中心缩放；axis=null 为整体缩放，exclude=true 时排除该轴。 */
export function scaleTransforms(
  basis: TransformBasis,
  axis: TransformAxis | null,
  factor: number,
  exclude = false,
): Array<{ id: string; transform: SceneTransform }> {
  if (!Number.isFinite(factor) || factor <= 0.0001) return []
  const scale = mapScale(new THREE.Vector3(1, 1, 1), axis, factor, exclude)
  const operation = new THREE.Matrix4().makeScale(scale.x, scale.y, scale.z)
  return basis.items.map((item) => {
    const world = new THREE.Matrix4().multiplyMatrices(
      worldPivotMatrix(basis, item, operation),
      item.world,
    )
    const local = new THREE.Matrix4().multiplyMatrices(item.parentInverse, world)
    return { id: item.id, transform: toTransform(local) }
  })
}

/** 把当前场景中指定节点的世界矩阵复制为独立变换（吸附辅助）。 */
export function worldPositionOf(scene: Scene, id: string): THREE.Vector3 | null {
  const world = buildWorldMatrices(scene).get(id)
  if (!world) return null
  return new THREE.Vector3().setFromMatrixPosition(world)
}

export function transformOfWorld(matrix: THREE.Matrix4): SceneTransform {
  return decomposeWorldTransform(matrix)
}
