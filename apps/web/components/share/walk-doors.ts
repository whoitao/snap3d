import type { MeshSceneNode, Scene, SceneNode } from '@snap3d/scene'
import * as THREE from 'three'

import { meshLocalBox, type WalkModelBoxes } from './walk-collision'

/**
 * 分享页自动门：从已发布场景里识别门扇组，推导铰链与开向。
 *
 * 约定：名称包含「门扇」「自动门」或「@door」的 **组** 视为一扇门；
 * 同一父节点下相邻的两扇自动配对成一樘双开门。识别只发生在运行时，
 * 不改场景数据；没有编辑器组件之前作为轻量约定。
 */

export type DoorAxis = 'x' | 'z'

export interface DoorLeaf {
  groupId: string
  name: string
  /** 随门扇一起转动的网格（门板、把手等）。 */
  meshIds: string[]
  /** 世界坐标铰链点（竖轴）。 */
  hinge: readonly [number, number, number]
  /** 从铰链指向自由边，沿合缝轴的单位方向。 */
  direction: 1 | -1
  /** 门扇沿合缝轴的宽度。 */
  width: number
  /** 绕 Y 轴旋转符号系数：θ = openAngle * swingSign * side。 */
  swingSign: 1 | -1
}

export interface DoorCluster {
  id: string
  /** 门洞中心（水平），用于触发距离。 */
  center: readonly [number, number]
  /** 门洞法线轴：门扇朝这条轴的正负方向摆开。 */
  normalAxis: DoorAxis
  meetingAxis: DoorAxis
  leaves: DoorLeaf[]
  meshIds: string[]
}

export interface SceneDoors {
  clusters: DoorCluster[]
  /** 不参与静态合批的门扇网格。 */
  excludedMeshIds: ReadonlySet<string>
}

const DOOR_GROUP_PATTERN = /门扇|自动门|@door/i

function composeMatrix(node: SceneNode): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(node.transform.position as number[]),
    new THREE.Quaternion().fromArray(node.transform.rotation as number[]),
    new THREE.Vector3().fromArray(node.transform.scale as number[]),
  )
}

interface LeafCandidate {
  groupId: string
  name: string
  parentId: string | null
  meshIds: string[]
  box: THREE.Box3
}

function collectLeafCandidate(
  node: SceneNode,
  world: THREE.Matrix4,
  children: ReadonlyMap<string | null, SceneNode[]>,
  modelBoxes: WalkModelBoxes | undefined,
): LeafCandidate | null {
  const box = new THREE.Box3()
  const meshIds: string[] = []
  const path = new Set<string>([node.id])

  const visit = (current: SceneNode, parent: THREE.Matrix4, visible: boolean) => {
    const currentWorld = new THREE.Matrix4().multiplyMatrices(parent, composeMatrix(current))
    const currentVisible = visible && current.visible
    if (current.type === 'mesh' && currentVisible) {
      const local = meshLocalBox(current as MeshSceneNode, modelBoxes)
      if (local) {
        box.union(local.applyMatrix4(currentWorld))
        meshIds.push(current.id)
      }
    }
    for (const child of children.get(current.id) ?? []) {
      if (path.has(child.id)) continue
      path.add(child.id)
      visit(child, currentWorld, currentVisible)
      path.delete(child.id)
    }
  }

  for (const child of children.get(node.id) ?? []) {
    if (path.has(child.id)) continue
    path.add(child.id)
    visit(child, world, node.visible)
    path.delete(child.id)
  }

  if (meshIds.length === 0 || box.isEmpty()) return null
  return {
    groupId: node.id,
    name: node.name,
    parentId: node.parentId,
    meshIds,
    box,
  }
}

function axisCenter(box: THREE.Box3, axis: DoorAxis): number {
  return axis === 'x' ? (box.min.x + box.max.x) / 2 : (box.min.z + box.max.z) / 2
}

function axisMin(box: THREE.Box3, axis: DoorAxis): number {
  return axis === 'x' ? box.min.x : box.min.z
}

function axisMax(box: THREE.Box3, axis: DoorAxis): number {
  return axis === 'x' ? box.max.x : box.max.z
}

function otherAxis(axis: DoorAxis): DoorAxis {
  return axis === 'x' ? 'z' : 'x'
}

function pairCandidates(list: LeafCandidate[]): Array<[LeafCandidate, LeafCandidate]> {
  if (list.length < 2) return []

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const item of list) {
    minX = Math.min(minX, item.box.min.x)
    maxX = Math.max(maxX, item.box.max.x)
    minZ = Math.min(minZ, item.box.min.z)
    maxZ = Math.max(maxZ, item.box.max.z)
  }
  const axis: DoorAxis = maxX - minX >= maxZ - minZ ? 'x' : 'z'
  const other = otherAxis(axis)

  const sorted = [...list].sort(
    (left, right) => axisCenter(left.box, axis) - axisCenter(right.box, axis),
  )

  const pairs: Array<[LeafCandidate, LeafCandidate]> = []
  for (let index = 0; index + 1 < sorted.length;) {
    const first = sorted[index]
    const second = sorted[index + 1]
    const gap = axisMin(second.box, axis) - axisMax(first.box, axis)
    const offset = Math.abs(axisCenter(first.box, other) - axisCenter(second.box, other))
    if (gap <= 0.3 && gap >= -0.2 && offset <= 0.5) {
      pairs.push([first, second])
      index += 2
    } else {
      index += 1
    }
  }
  return pairs
}

function buildCluster(
  first: LeafCandidate,
  second: LeafCandidate,
  meetingAxis: DoorAxis,
): DoorCluster {
  const union = first.box.clone().union(second.box)
  const center: [number, number] = [
    (union.min.x + union.max.x) / 2,
    (union.min.z + union.max.z) / 2,
  ]
  const normalAxis = otherAxis(meetingAxis)
  const centerOnAxis = meetingAxis === 'x' ? center[0] : center[1]

  const leaves = [first, second].map((candidate): DoorLeaf => {
    const candidateCenter = axisCenter(candidate.box, meetingAxis)
    const hingeOnAxis =
      candidateCenter < centerOnAxis
        ? axisMin(candidate.box, meetingAxis)
        : axisMax(candidate.box, meetingAxis)
    const direction: 1 | -1 = candidateCenter < centerOnAxis ? 1 : -1
    const centerX = (candidate.box.min.x + candidate.box.max.x) / 2
    const centerZ = (candidate.box.min.z + candidate.box.max.z) / 2
    return {
      groupId: candidate.groupId,
      name: candidate.name,
      meshIds: candidate.meshIds,
      hinge: [
        meetingAxis === 'x' ? hingeOnAxis : centerX,
        candidate.box.min.y,
        meetingAxis === 'z' ? hingeOnAxis : centerZ,
      ],
      direction,
      width: axisMax(candidate.box, meetingAxis) - axisMin(candidate.box, meetingAxis),
      swingSign: meetingAxis === 'z' ? direction : (-direction as 1 | -1),
    }
  })

  return {
    id: `door:${first.groupId}:${second.groupId}`,
    center,
    normalAxis,
    meetingAxis,
    leaves,
    meshIds: leaves.flatMap((leaf) => leaf.meshIds),
  }
}

/** 从场景中收集自动门；隐藏门扇、孤立单扇门不参与（避免猜错铰链）。 */
export function collectSceneDoors(scene: Scene, modelBoxes?: WalkModelBoxes): SceneDoors {
  const children = new Map<string | null, SceneNode[]>()
  for (const node of scene.nodes) {
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const candidates: LeafCandidate[] = []
  const path = new Set<string>()

  const walk = (
    node: SceneNode,
    parentWorld: THREE.Matrix4,
    parentVisible: boolean,
    insideDoor: boolean,
  ) => {
    const world = new THREE.Matrix4().multiplyMatrices(parentWorld, composeMatrix(node))
    const visible = parentVisible && node.visible
    const isDoorGroup =
      node.type === 'group' && visible && !insideDoor && DOOR_GROUP_PATTERN.test(node.name)
    if (isDoorGroup) {
      const candidate = collectLeafCandidate(node, world, children, modelBoxes)
      if (candidate) candidates.push(candidate)
    }
    for (const child of children.get(node.id) ?? []) {
      if (path.has(child.id)) continue
      path.add(child.id)
      walk(child, world, visible, insideDoor || isDoorGroup)
      path.delete(child.id)
    }
  }

  for (const node of children.get(null) ?? []) {
    path.add(node.id)
    walk(node, new THREE.Matrix4(), true, false)
    path.delete(node.id)
  }

  const byParent = new Map<string, LeafCandidate[]>()
  for (const candidate of candidates) {
    const key = candidate.parentId ?? '__root__'
    const list = byParent.get(key) ?? []
    list.push(candidate)
    byParent.set(key, list)
  }

  const clusters: DoorCluster[] = []
  for (const list of byParent.values()) {
    for (const [first, second] of pairCandidates(list)) {
      const meetingAxis: DoorAxis =
        Math.abs(axisCenter(first.box, 'x') - axisCenter(second.box, 'x')) >=
        Math.abs(axisCenter(first.box, 'z') - axisCenter(second.box, 'z'))
          ? 'x'
          : 'z'
      clusters.push(buildCluster(first, second, meetingAxis))
    }
  }

  const excludedMeshIds = new Set<string>()
  for (const cluster of clusters) {
    for (const id of cluster.meshIds) excludedMeshIds.add(id)
  }

  return { clusters, excludedMeshIds }
}

/**
 * 开门方向：朝远离玩家的一侧摆开（推门）。
 * 玩家正好落在门洞平面上时默认朝法线正方向开。
 */
export function doorSideForPlayer(cluster: DoorCluster, playerX: number, playerZ: number): 1 | -1 {
  const delta =
    cluster.normalAxis === 'x' ? playerX - cluster.center[0] : playerZ - cluster.center[1]
  if (Math.abs(delta) < 1e-6) return 1
  return delta > 0 ? -1 : 1
}

/** 绕竖轴、以门扇世界铰链为轴心的旋转矩阵。 */
export function doorSwingMatrix(leaf: DoorLeaf, side: 1 | -1, angle: number): THREE.Matrix4 {
  const theta = angle * leaf.swingSign * side
  const rotation = new THREE.Matrix4().makeRotationY(theta)
  const toOrigin = new THREE.Matrix4().makeTranslation(
    -leaf.hinge[0],
    -leaf.hinge[1],
    -leaf.hinge[2],
  )
  const back = new THREE.Matrix4().makeTranslation(leaf.hinge[0], leaf.hinge[1], leaf.hinge[2])
  return back.multiply(rotation).multiply(toOrigin)
}
