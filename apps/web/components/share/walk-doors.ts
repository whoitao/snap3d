import {
  collectBooleanOperandIds,
  readAutoDoorConfig,
  type MeshSceneNode,
  type Scene,
  type SceneNode,
  type SceneV3,
} from '@snap3d/scene'
import * as THREE from 'three'

import { meshLocalBox, type WalkModelBoxes } from './walk-collision'

/**
 * 分享页自动门：两种来源，运行时统一成同一套开合数据。
 *
 * 1. 节点上的 `autoDoor` 组件（推荐）：门板可以是任意 group / mesh，
 *    铰链按门板局部水平较宽方向的 min / max 端确定；
 * 2. 旧名称约定：名称包含「门扇」「自动门」或 `@door` 的组，
 *    同父级相邻两扇自动配对成双开门，仅为兼容老家等历史场景。
 *
 * 识别只发生在运行时，不改场景数据；门板网格全部排除静态合批。
 */

export type DoorAxis = 'x' | 'z'

export interface DoorLeaf {
  groupId: string
  name: string
  /** 随门扇一起转动的网格（门板、把手等）。 */
  meshIds: string[]
  /** 世界坐标铰链点（竖轴）。 */
  hinge: readonly [number, number, number]
  /** 世界坐标中从铰链指向自由边的水平单位方向。 */
  freeDirection: readonly [number, number]
  /** 铰链到自由边的世界水平距离。 */
  width: number
}

export interface DoorMotion {
  /** 玩家进入该距离内开始开门（米）。 */
  openDistance: number
  /** 玩家离开该距离后关门（米）。 */
  closeDistance: number
  /** 开启角度（弧度）。 */
  openAngle: number
  /** 为 false 时开门后保持开启，直到退出漫游。 */
  autoClose: boolean
}

export interface DoorCluster {
  id: string
  /** 门洞中心（水平），用于触发距离。 */
  center: readonly [number, number]
  leaves: DoorLeaf[]
  meshIds: string[]
  motion: DoorMotion
}

export interface SceneDoors {
  clusters: DoorCluster[]
  /** 不参与静态合批的门扇网格。 */
  excludedMeshIds: ReadonlySet<string>
}

export const DEFAULT_DOOR_MOTION: DoorMotion = Object.freeze({
  openDistance: 2.2,
  closeDistance: 3.2,
  openAngle: Math.PI / 2,
  autoClose: true,
})

const DOOR_GROUP_PATTERN = /门扇|自动门|@door/i

function composeMatrix(node: SceneNode): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(node.transform.position as number[]),
    new THREE.Quaternion().fromArray(node.transform.rotation as number[]),
    new THREE.Vector3().fromArray(node.transform.scale as number[]),
  )
}

function otherAxis(axis: DoorAxis): DoorAxis {
  return axis === 'x' ? 'z' : 'x'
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

function motionFromConfig(config: ReturnType<typeof readAutoDoorConfig>): DoorMotion {
  if (!config) return { ...DEFAULT_DOOR_MOTION }
  const openDistance = config.openDistance
  return {
    openDistance,
    // 关闭距离必须晚于触发距离，避免门在阈值附近抖动。
    closeDistance: Math.max(config.closeDistance, openDistance + 0.2),
    openAngle: (config.openAngleDeg * Math.PI) / 180,
    autoClose: config.autoClose,
  }
}

interface SubtreeBoxes {
  meshIds: string[]
  localBox: THREE.Box3
  worldBox: THREE.Box3
}

/**
 * 汇总组件节点自身与后代网格的包围盒：
 * - localBox 相对组件节点（含节点自身变换以外的一切）；
 * - worldBox 为世界坐标，用于触发中心。
 * 嵌套的自动门组件各自独立，不再并入外层。
 */
function collectSubtreeBoxes(
  node: SceneNode,
  nodeWorld: THREE.Matrix4,
  children: ReadonlyMap<string | null, SceneNode[]>,
  modelBoxes: WalkModelBoxes | undefined,
): SubtreeBoxes | null {
  const meshIds: string[] = []
  const localBox = new THREE.Box3()
  const worldBox = new THREE.Box3()

  const includeMesh = (mesh: MeshSceneNode, relative: THREE.Matrix4, world: THREE.Matrix4) => {
    const local = meshLocalBox(mesh, modelBoxes)
    if (!local) return
    localBox.union(local.clone().applyMatrix4(relative))
    worldBox.union(local.clone().applyMatrix4(world))
    meshIds.push(mesh.id)
  }

  if (node.type === 'mesh' && node.visible) {
    includeMesh(node, new THREE.Matrix4(), nodeWorld)
  }

  const path = new Set<string>([node.id])
  const visit = (
    current: SceneNode,
    relative: THREE.Matrix4,
    world: THREE.Matrix4,
    visible: boolean,
  ) => {
    const currentVisible = visible && current.visible
    if (!currentVisible) return
    if (current.type === 'mesh') includeMesh(current, relative, world)
    for (const child of children.get(current.id) ?? []) {
      if (path.has(child.id) || readAutoDoorConfig(child)) continue
      path.add(child.id)
      const transform = composeMatrix(child)
      visit(
        child,
        relative.clone().multiply(transform),
        world.clone().multiply(transform),
        currentVisible,
      )
      path.delete(child.id)
    }
  }

  for (const child of children.get(node.id) ?? []) {
    if (path.has(child.id) || readAutoDoorConfig(child)) continue
    path.add(child.id)
    const transform = composeMatrix(child)
    visit(child, transform.clone(), nodeWorld.clone().multiply(transform), node.visible)
    path.delete(child.id)
  }

  if (meshIds.length === 0 || localBox.isEmpty()) return null
  return { meshIds, localBox, worldBox }
}

/** 组件门板：按较宽水平轴与铰链侧推导世界铰链和自由边方向。 */
function buildComponentCluster(
  node: SceneNode,
  nodeWorld: THREE.Matrix4,
  children: ReadonlyMap<string | null, SceneNode[]>,
  modelBoxes: WalkModelBoxes | undefined,
): DoorCluster | null {
  const config = readAutoDoorConfig(node)
  if (!config) return null
  const boxes = collectSubtreeBoxes(node, nodeWorld, children, modelBoxes)
  if (!boxes) return null

  const { localBox, worldBox } = boxes
  const widthAxis: DoorAxis =
    localBox.max.x - localBox.min.x >= localBox.max.z - localBox.min.z ? 'x' : 'z'
  const hingeAtMin = config.hinge === 'min'

  const hingeLocal = new THREE.Vector3(
    widthAxis === 'x'
      ? hingeAtMin
        ? localBox.min.x
        : localBox.max.x
      : (localBox.min.x + localBox.max.x) / 2,
    localBox.min.y,
    widthAxis === 'z'
      ? hingeAtMin
        ? localBox.min.z
        : localBox.max.z
      : (localBox.min.z + localBox.max.z) / 2,
  )
  const freeLocal = hingeLocal.clone()
  if (widthAxis === 'x') freeLocal.x = hingeAtMin ? localBox.max.x : localBox.min.x
  else freeLocal.z = hingeAtMin ? localBox.max.z : localBox.min.z

  const hingeWorld = hingeLocal.clone().applyMatrix4(nodeWorld)
  const freeWorld = freeLocal.clone().applyMatrix4(nodeWorld)
  const diffX = freeWorld.x - hingeWorld.x
  const diffZ = freeWorld.z - hingeWorld.z
  const length = Math.hypot(diffX, diffZ)
  const sign = hingeAtMin ? 1 : -1
  const freeDirection: [number, number] =
    length > 1e-4 ? [diffX / length, diffZ / length] : widthAxis === 'x' ? [sign, 0] : [0, sign]

  const center: [number, number] = [
    (worldBox.min.x + worldBox.max.x) / 2,
    (worldBox.min.z + worldBox.max.z) / 2,
  ]

  return {
    id: `door:${node.id}`,
    center,
    leaves: [
      {
        groupId: node.id,
        name: node.name,
        meshIds: boxes.meshIds,
        hinge: [hingeWorld.x, hingeWorld.y, hingeWorld.z],
        freeDirection,
        width:
          length > 1e-4
            ? length
            : Math.max(localBox.max[widthAxis] - localBox.min[widthAxis], 0.01),
      },
    ],
    meshIds: boxes.meshIds,
    motion: motionFromConfig(config),
  }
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
  componentRoots: ReadonlySet<string>,
): LeafCandidate | null {
  const box = new THREE.Box3()
  const meshIds: string[] = []
  const path = new Set<string>([node.id])
  let blocked = false

  const visit = (current: SceneNode, parent: THREE.Matrix4, visible: boolean) => {
    if (componentRoots.has(current.id)) {
      // 组内已有显式自动门组件：整扇名称门让位，避免同一网格被两个层驱动。
      blocked = true
      return
    }
    const currentWorld = new THREE.Matrix4().multiplyMatrices(parent, composeMatrix(current))
    const currentVisible = visible && current.visible
    if (current.type === 'mesh' && currentVisible) {
      const local = meshLocalBox(current, modelBoxes)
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

  if (blocked || meshIds.length === 0 || box.isEmpty()) return null
  return {
    groupId: node.id,
    name: node.name,
    parentId: node.parentId,
    meshIds,
    box,
  }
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

function buildPairCluster(
  first: LeafCandidate,
  second: LeafCandidate,
  meetingAxis: DoorAxis,
): DoorCluster {
  const union = first.box.clone().union(second.box)
  const center: [number, number] = [
    (union.min.x + union.max.x) / 2,
    (union.min.z + union.max.z) / 2,
  ]
  const centerOnAxis = meetingAxis === 'x' ? center[0] : center[1]

  const leaves = [first, second].map((candidate): DoorLeaf => {
    const candidateCenter = axisCenter(candidate.box, meetingAxis)
    const hingeAtMin = candidateCenter < centerOnAxis
    const hingeOnAxis = hingeAtMin
      ? axisMin(candidate.box, meetingAxis)
      : axisMax(candidate.box, meetingAxis)
    const direction: 1 | -1 = hingeAtMin ? 1 : -1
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
      freeDirection: meetingAxis === 'x' ? [direction, 0] : [0, direction],
      width: axisMax(candidate.box, meetingAxis) - axisMin(candidate.box, meetingAxis),
    }
  })

  return {
    id: `door:${first.groupId}:${second.groupId}`,
    center,
    leaves,
    meshIds: leaves.flatMap((leaf) => leaf.meshIds),
    motion: { ...DEFAULT_DOOR_MOTION },
  }
}

/**
 * 从场景中收集自动门。
 * - 组件节点优先：节点及其子树不再参与名称约定配对；
 * - 名称约定只识别可见的配对门扇，孤立/隐藏门扇保持原样。
 */
export function collectSceneDoors(scene: Scene, modelBoxes?: WalkModelBoxes): SceneDoors {
  const operandIds = collectBooleanOperandIds(scene as unknown as SceneV3)
  const nodes = scene.nodes.filter((node) => !operandIds.has(node.id))
  const children = new Map<string | null, SceneNode[]>()
  for (const node of nodes) {
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const clusters: DoorCluster[] = []
  const componentRoots = new Set<string>()

  // 1) 节点组件：显式配置优先，子树不再走名称约定。
  const path = new Set<string>()
  const walkComponents = (node: SceneNode, parentWorld: THREE.Matrix4, parentVisible: boolean) => {
    const world = new THREE.Matrix4().multiplyMatrices(parentWorld, composeMatrix(node))
    const visible = parentVisible && node.visible
    if (visible && readAutoDoorConfig(node)) {
      componentRoots.add(node.id)
      const cluster = buildComponentCluster(node, world, children, modelBoxes)
      if (cluster) clusters.push(cluster)
      // 嵌套组件各自收集；名称约定仍会在组件根处跳过整棵子树。
    }
    for (const child of children.get(node.id) ?? []) {
      if (path.has(child.id)) continue
      path.add(child.id)
      walkComponents(child, world, visible)
      path.delete(child.id)
    }
  }
  for (const node of children.get(null) ?? []) {
    path.add(node.id)
    walkComponents(node, new THREE.Matrix4(), true)
    path.delete(node.id)
  }

  // 2) 名称约定：只处理未被组件声明的门扇组。
  const candidates: LeafCandidate[] = []
  const walkNames = (
    node: SceneNode,
    parentWorld: THREE.Matrix4,
    parentVisible: boolean,
    insideDoor: boolean,
  ) => {
    if (componentRoots.has(node.id)) return
    const world = new THREE.Matrix4().multiplyMatrices(parentWorld, composeMatrix(node))
    const visible = parentVisible && node.visible
    const isDoorGroup =
      node.type === 'group' && visible && !insideDoor && DOOR_GROUP_PATTERN.test(node.name)
    if (isDoorGroup) {
      const candidate = collectLeafCandidate(node, world, children, modelBoxes, componentRoots)
      if (candidate) candidates.push(candidate)
    }
    for (const child of children.get(node.id) ?? []) {
      if (path.has(child.id)) continue
      path.add(child.id)
      walkNames(child, world, visible, insideDoor || isDoorGroup)
      path.delete(child.id)
    }
  }
  for (const node of children.get(null) ?? []) {
    path.add(node.id)
    walkNames(node, new THREE.Matrix4(), true, false)
    path.delete(node.id)
  }

  const byParent = new Map<string, LeafCandidate[]>()
  for (const candidate of candidates) {
    const key = candidate.parentId ?? '__root__'
    const list = byParent.get(key) ?? []
    list.push(candidate)
    byParent.set(key, list)
  }

  for (const list of byParent.values()) {
    for (const [first, second] of pairCandidates(list)) {
      const meetingAxis: DoorAxis =
        Math.abs(axisCenter(first.box, 'x') - axisCenter(second.box, 'x')) >=
        Math.abs(axisCenter(first.box, 'z') - axisCenter(second.box, 'z'))
          ? 'x'
          : 'z'
      clusters.push(buildPairCluster(first, second, meetingAxis))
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
 * 取首扇门板的自由边约束；玩家正好落在门洞平面上时使用确定性默认方向。
 */
export function doorSwingDirection(
  cluster: DoorCluster,
  playerX: number,
  playerZ: number,
): readonly [number, number] {
  const leaf = cluster.leaves[0]
  if (!leaf) return [1, 0]
  const direction = leaf.freeDirection
  let nx = -direction[1]
  let nz = direction[0]
  const relativeX = playerX - cluster.center[0]
  const relativeZ = playerZ - cluster.center[1]
  if (nx * relativeX + nz * relativeZ > 0) {
    nx = -nx
    nz = -nz
  }
  // 旋转候选会产生 -0；归一成 0，便于比较与序列化。
  return [Math.abs(nx) < 1e-9 ? 0 : nx, Math.abs(nz) < 1e-9 ? 0 : nz]
}

/** 门板从自由边方向转到目标摆动方向所需的绕 Y 旋转符号。 */
export function doorSwingSign(leaf: DoorLeaf, direction: readonly [number, number]): 1 | -1 {
  const cross = leaf.freeDirection[1] * direction[0] - leaf.freeDirection[0] * direction[1]
  return cross < 0 ? -1 : 1
}

/** 绕竖轴、以门扇世界铰链为轴心的旋转矩阵。 */
export function doorSwingMatrix(
  leaf: DoorLeaf,
  direction: readonly [number, number],
  angle: number,
): THREE.Matrix4 {
  const theta = angle * doorSwingSign(leaf, direction)
  const rotation = new THREE.Matrix4().makeRotationY(theta)
  const toOrigin = new THREE.Matrix4().makeTranslation(
    -leaf.hinge[0],
    -leaf.hinge[1],
    -leaf.hinge[2],
  )
  const back = new THREE.Matrix4().makeTranslation(leaf.hinge[0], leaf.hinge[1], leaf.hinge[2])
  return back.multiply(rotation).multiply(toOrigin)
}
