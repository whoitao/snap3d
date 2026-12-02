import { createSceneId } from './defaults'
import type { Scene, SceneNode } from './schema'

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

  return !isDescendant(scene, nodeId, parentId)
}

export function collectSubtreeIds(scene: Scene, rootId: string): string[] {
  return [rootId, ...getDescendantIds(scene, rootId)]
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
    return clone
  })

  const clonedRoot = nodes[0]
  if (!clonedRoot) return null

  return { nodes, rootId: clonedRoot.id }
}

/** 依据几何参数估算三角面数量，用于场景预算提示。 */
export function estimateTriangleCount(scene: Scene): number {
  return scene.nodes.reduce((total, node) => {
    if (node.type !== 'mesh') return total

    const { geometry } = node

    switch (geometry.shape) {
      case 'box':
      case 'roundedBox':
        return total + 12
      case 'wedge':
        return total + 8
      case 'plane':
        return total + 2
      case 'sphere':
        return (
          total + Math.max(8, geometry.params.widthSegments * geometry.params.heightSegments * 2)
        )
      case 'cylinder':
        return total + Math.max(8, geometry.params.radialSegments * 4)
      case 'cone':
        return total + Math.max(8, geometry.params.radialSegments * 2)
      case 'torus':
        return (
          total + Math.max(8, geometry.params.radialSegments * geometry.params.tubularSegments * 2)
        )
      case 'capsule':
        return (
          total +
          Math.max(8, geometry.params.radialSegments * (geometry.params.capSegments + 1) * 2)
        )
      default:
        return total
    }
  }, 0)
}

/** 网格几何落地时沿 Y 轴的抬升量，避免物体一半埋入地面。 */
export function getGroundOffset(node: SceneNode): number {
  if (node.type !== 'mesh') return 0

  const { geometry } = node
  let offset = 0

  switch (geometry.shape) {
    case 'box':
    case 'wedge':
    case 'roundedBox':
      offset = geometry.params.height / 2
      break
    case 'sphere':
      offset = geometry.params.radius
      break
    case 'cylinder':
    case 'cone':
      offset = geometry.params.height / 2
      break
    case 'capsule':
      offset = geometry.params.length / 2 + geometry.params.radius
      break
    case 'torus':
      offset = geometry.params.radius + geometry.params.tube
      break
    case 'plane':
      offset = 0
      break
  }

  return offset * node.transform.scale[1]
}
