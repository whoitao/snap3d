import {
  estimateSweepTriangles,
  estimateTriangles,
  geometryEnumFields,
  getGeometryDefinition,
} from '@snap3d/shared'

import { createSceneId } from './defaults'
import { isLinkedGroup } from './linked-instances'
import type { Scene, SceneNode } from './schema'
import { isCustomGeometry, isModelGeometry } from './schema-v3'

export function getNode(scene: Scene, id: string | null): SceneNode | null {
  if (!id) return null
  return scene.nodes.find((node) => node.id === id) ?? null
}

export function getNodeMap(scene: Scene): Map<string, SceneNode> {
  return new Map(scene.nodes.map((node) => [node.id, node]))
}

export function getRootNodes(scene: Scene): SceneNode[] {
  return scene.nodes.filter((node) => node.parentId === null)
}

export function getChildren(scene: Scene, parentId: string | null): SceneNode[] {
  return scene.nodes.filter((node) => node.parentId === parentId)
}

export function getNodeDepth(scene: Scene, id: string): number {
  const map = getNodeMap(scene)
  let depth = 0
  let cursor = map.get(id)?.parentId ?? null
  const visited = new Set<string>()

  while (cursor && !visited.has(cursor)) {
    visited.add(cursor)
    depth += 1
    cursor = map.get(cursor)?.parentId ?? null
  }

  return depth
}

export function getDescendantIds(scene: Scene, rootId: string): string[] {
  const children = new Map<string, string[]>()

  for (const node of scene.nodes) {
    if (!node.parentId) continue
    const list = children.get(node.parentId) ?? []
    list.push(node.id)
    children.set(node.parentId, list)
  }

  const result: string[] = []
  const queue = [...(children.get(rootId) ?? [])]

  while (queue.length > 0) {
    const current = queue.shift()
    if (!current || result.includes(current)) continue
    result.push(current)
    queue.push(...(children.get(current) ?? []))
  }

  return result
}

export function isDescendant(scene: Scene, ancestorId: string, nodeId: string): boolean {
  return getDescendantIds(scene, ancestorId).includes(nodeId)
}

/** 换父级前校验：父节点必须是 group，且不能移入自身或子树。 */
export function canReparent(scene: Scene, nodeId: string, parentId: string | null): boolean {
  if (parentId === null) return true
  if (parentId === nodeId) return false

  const parent = getNode(scene, parentId)
  if (!parent || parent.type !== 'group') return false
  // 链接实例没有规范子节点，不允许把节点挂到实例下。
  if (isLinkedGroup(parent)) return false
  if (isDescendant(scene, nodeId, parentId)) return false
  // 移动后 nodeId 子树会进入 parent 的祖先链；若链上某个链接实例的直接源
  // 就在被移动子树内（含嵌套/链式场景下源是被移动节点的后代），
  // 会形成「源成为链接实例后代」的父级环，保存必被 Schema 拒绝。
  const movedIds = new Set(collectSubtreeIds(scene, nodeId))
  let cursor: SceneNode | null = parent
  let guard = 0
  while (cursor && guard < 256) {
    if (isLinkedGroup(cursor) && movedIds.has(cursor.linkedSourceId)) return false
    cursor = cursor.parentId ? getNode(scene, cursor.parentId) : null
    guard += 1
  }
  return true
}

export function collectSubtreeIds(scene: Scene, rootId: string): string[] {
  return [rootId, ...getDescendantIds(scene, rootId)]
}

type ModifierCarrier = {
  modifiers?: readonly { type?: string; operandNodeId?: string }[]
}

/** 收集节点的布尔/裁剪操作数节点 ID（其他修改器无操作数）。 */
export function collectNodeModifierOperandIds(node: SceneNode): string[] {
  if (node.type !== 'mesh') return []
  const modifiers = (node as unknown as ModifierCarrier).modifiers
  if (!modifiers) return []
  const ids: string[] = []
  for (const modifier of modifiers) {
    if ((modifier.type === 'boolean' || modifier.type === 'clip') && modifier.operandNodeId) {
      ids.push(modifier.operandNodeId)
    }
  }
  return ids
}

/**
 * 按 ID 映射重写节点的布尔/裁剪操作数；复制/粘贴子树时必须调用，
 * 否则克隆体会继续引用原操作数，克隆出的操作数盒会变成可见网格。
 */
export function remapModifierOperands<T extends SceneNode>(
  node: T,
  idMap: ReadonlyMap<string, string>,
  options: { dropUnmapped?: boolean } = {},
): T {
  if (node.type !== 'mesh') return node
  const modifiers = (node as unknown as ModifierCarrier).modifiers
  if (!modifiers || modifiers.length === 0) return node
  let changed = false
  const next: Array<{ type?: string; operandNodeId?: string }> = []
  for (const modifier of modifiers) {
    if (modifier.type === 'boolean' || modifier.type === 'clip') {
      const operand = modifier.operandNodeId
      if (operand && idMap.has(operand)) {
        const mapped = idMap.get(operand)!
        if (mapped !== operand) {
          next.push({ ...modifier, operandNodeId: mapped })
          changed = true
          continue
        }
      } else if (operand && options.dropUnmapped) {
        changed = true
        continue
      }
    }
    next.push(modifier)
  }
  if (!changed) return node
  const copy = { ...node } as T
  ;(copy as unknown as ModifierCarrier).modifiers = next
  return copy
}

export interface CloneSubtreeResult {
  nodes: SceneNode[]
  rootId: string
}

/** 复制节点及子树，全部生成新 ID；根节点位置偏移 0.1 m。 */
export function cloneSubtree(
  scene: Scene,
  rootId: string,
  offset = 0.1,
): CloneSubtreeResult | null {
  const root = getNode(scene, rootId)
  if (!root) return null

  const subtree = collectSubtreeIds(scene, rootId)
  const idMap = new Map<string, string>()

  for (const id of subtree) {
    idMap.set(id, createSceneId(id.startsWith('cam_') ? 'cam' : 'n'))
  }

  const nodes = subtree.map((id) => {
    const node = getNode(scene, id)!
    const clone = structuredClone(node) as SceneNode
    clone.id = idMap.get(id)!
    clone.parentId = id === rootId ? root.parentId : (idMap.get(node.parentId ?? '') ?? null)
    if (id === rootId) {
      clone.name = `${node.name} 副本`.slice(0, 120)
      clone.transform.position = [
        node.transform.position[0] + offset,
        node.transform.position[1],
        node.transform.position[2] + offset,
      ]
    }
    return remapModifierOperands(clone, idMap)
  })

  const clonedRoot = nodes[0]
  if (!clonedRoot) return null

  return { nodes, rootId: clonedRoot.id }
}

/** 依据几何注册表估算三角面数量，用于场景预算提示。 */
export function estimateTriangleCount(scene: Scene): number {
  return scene.nodes.reduce((total, node) => {
    if (node.type !== 'mesh') return total
    if (isModelGeometry(node.geometry)) return total
    const custom = node.geometry as unknown as { indices?: number[] }
    if (isCustomGeometry(custom)) return total + (custom.indices?.length ?? 0) / 3
    if (node.geometry.kind === 'sweep') {
      return total + estimateSweepTriangles(node.geometry)
    }
    return (
      total +
      estimateTriangles(
        node.geometry.shape,
        node.geometry.params as Record<string, unknown>,
        geometryEnumFields(node.geometry),
      ).triangles
    )
  }, 0)
}

/** 网格几何落地时沿 Y 轴的抬升量，避免物体一半埋入地面。 */
export function getGroundOffset(node: SceneNode): number {
  if (node.type !== 'mesh') return 0
  if (isModelGeometry(node.geometry)) return 0
  const customGeometry = node.geometry as unknown as { positions?: number[] }
  if (isCustomGeometry(customGeometry)) {
    let minY = Infinity
    for (let index = 1; index < (customGeometry.positions?.length ?? 0); index += 3) {
      minY = Math.min(minY, customGeometry.positions![index]!)
    }
    return Number.isFinite(minY) ? -minY * node.transform.scale[1] : 0
  }
  if (node.geometry.kind === 'sweep') {
    const { points, radius } = node.geometry
    const minY = points.reduce((min, point) => Math.min(min, point[1]), Infinity)
    const base = Number.isFinite(minY) ? -minY : 0
    return (base + (Number.isFinite(radius) ? radius : 0.01)) * node.transform.scale[1]
  }

  const definition = getGeometryDefinition(node.geometry.shape)
  if (!definition) return 0

  const offset = definition.groundOffset(
    node.geometry.params as Record<string, number>,
    geometryEnumFields(node.geometry),
  )
  return offset * node.transform.scale[1]
}
