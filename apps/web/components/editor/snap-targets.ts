import * as THREE from 'three'

import { getNode, type Scene } from '@snap3d/scene'

import { buildWorldMatrices, localBoxOf } from './align-distribute'

export type SnapKind = 'vertex' | 'edge' | 'face' | 'center' | 'midpoint'

export interface SnapCandidate {
  point: [number, number, number]
  kind: SnapKind
  nodeId: string
}

const IDENTITY_CORNERS: Array<[number, number, number]> = [
  [-1, -1, -1],
  [1, -1, -1],
  [-1, 1, -1],
  [1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [-1, 1, 1],
  [1, 1, 1],
]

/** 包围盒的角点、面中心、边中点和中心；用于吸附目标。 */
export function boxSnapPoints(
  box: THREE.Box3,
): Array<{ point: [number, number, number]; kind: SnapKind }> {
  if (box.isEmpty()) return []
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const result: Array<{ point: [number, number, number]; kind: SnapKind }> = [
    { point: [center.x, center.y, center.z], kind: 'center' },
  ]

  for (const corner of IDENTITY_CORNERS) {
    result.push({
      point: [
        corner[0] < 0 ? box.min.x : box.max.x,
        corner[1] < 0 ? box.min.y : box.max.y,
        corner[2] < 0 ? box.min.z : box.max.z,
      ],
      kind: 'vertex',
    })
  }

  // 6 个面中心
  const faces: Array<{ point: [number, number, number]; kind: SnapKind }> = [
    { point: [box.min.x, center.y, center.z], kind: 'face' },
    { point: [box.max.x, center.y, center.z], kind: 'face' },
    { point: [center.x, box.min.y, center.z], kind: 'face' },
    { point: [center.x, box.max.y, center.z], kind: 'face' },
    { point: [center.x, center.y, box.min.z], kind: 'face' },
    { point: [center.x, center.y, box.max.z], kind: 'face' },
  ]
  result.push(...faces)

  // 12 条边的中点
  const xs = [box.min.x, box.max.x]
  const ys = [box.min.y, box.max.y]
  const zs = [box.min.z, box.max.z]
  for (const x of xs) {
    for (const y of ys) {
      result.push({ point: [x, y, center.z], kind: 'midpoint' })
    }
  }
  for (const x of xs) {
    for (const z of zs) {
      result.push({ point: [x, center.y, z], kind: 'midpoint' })
    }
  }
  for (const y of ys) {
    for (const z of zs) {
      result.push({ point: [center.x, y, z], kind: 'midpoint' })
    }
  }

  void size
  return result
}

/** 选中节点及其全部后代不参与吸附（避免吸附到自己）。 */
export function excludedNodeIds(scene: Scene, ids: Iterable<string>): Set<string> {
  const excluded = new Set<string>()
  const queue = [...ids]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (excluded.has(id)) continue
    excluded.add(id)
    for (const node of scene.nodes) {
      if (node.parentId === id) queue.push(node.id)
    }
  }
  return excluded
}

/** 收集场景中可吸附的目标点；隐藏节点与选中节点自身不参与。 */
export function collectSnapCandidates(scene: Scene, excludeIds: Iterable<string>): SnapCandidate[] {
  const excluded = excludedNodeIds(scene, excludeIds)
  const worldMatrices = buildWorldMatrices(scene)
  const candidates: SnapCandidate[] = []

  for (const node of scene.nodes) {
    if (excluded.has(node.id) || !node.visible) continue
    const world = worldMatrices.get(node.id)
    if (!world) continue
    // 只取网格的自身包围盒；组用后代并集作为中心候选。
    if (node.type !== 'mesh' && node.type !== 'group') continue
    const box = localBoxOf(scene, node.id).applyMatrix4(world)
    if (box.isEmpty()) continue
    const points =
      node.type === 'group'
        ? boxSnapPoints(box).filter((item) => item.kind === 'center')
        : boxSnapPoints(box)
    for (const item of points) candidates.push({ ...item, nodeId: node.id })
  }
  return candidates
}

export interface SnapResult {
  candidate: SnapCandidate
  offset: [number, number, number]
}

/**
 * 在候选点与移动中的采样点之间找最近配对；超出阈值的候选忽略。
 * 返回把移动点对齐到候选点所需的位移。
 */
export function findSnap(
  candidates: readonly SnapCandidate[],
  movingPoints: ReadonlyArray<readonly [number, number, number]>,
  maxDistance: number,
): SnapResult | null {
  if (!Number.isFinite(maxDistance) || maxDistance <= 0) return null
  let best: SnapResult | null = null
  let bestDistance = maxDistance

  for (const candidate of candidates) {
    for (const point of movingPoints) {
      const dx = candidate.point[0] - point[0]
      const dy = candidate.point[1] - point[1]
      const dz = candidate.point[2] - point[2]
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (distance <= bestDistance) {
        bestDistance = distance
        best = { candidate, offset: [dx, dy, dz] }
      }
    }
  }
  return best
}

/** 屏幕像素阈值换算成世界距离（透视按到相机距离，正交按缩放）。 */
export function snapThresholdWorld(
  camera: THREE.Camera,
  point: THREE.Vector3,
  pixels: number,
  viewportHeight: number,
): number {
  const height = viewportHeight > 0 ? viewportHeight : 1
  if (camera instanceof THREE.PerspectiveCamera) {
    const distance = camera.position.distanceTo(point)
    const worldHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * Math.max(distance, 0.001)
    return (worldHeight / height) * pixels
  }
  if (camera instanceof THREE.OrthographicCamera) {
    const zoom = camera.zoom > 0 ? camera.zoom : 1
    const worldHeight = (camera.top - camera.bottom) / zoom
    return (worldHeight / height) * pixels
  }
  return 0
}

/** 组合盒子的采样点：角点 + 中心（吸附时移动对象用自己的包围盒）。 */
export function boxSamplePoints(box: THREE.Box3): Array<[number, number, number]> {
  if (box.isEmpty()) return []
  return boxSnapPoints(box)
    .filter((item) => item.kind === 'vertex' || item.kind === 'center')
    .map((item) => item.point)
}

export function worldBoxOfNode(scene: Scene, id: string): THREE.Box3 | null {
  const node = getNode(scene, id)
  if (!node) return null
  const world = buildWorldMatrices(scene).get(id)
  if (!world) return null
  return localBoxOf(scene, id).applyMatrix4(world)
}
