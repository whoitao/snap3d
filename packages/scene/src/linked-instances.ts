import { createSceneId } from './defaults'
import { MAX_LINKED_EXPANSION_NODES, type Scene, type SceneNode } from './schema'
import type {
  BooleanModifier,
  ClipModifier,
  SceneAnimation,
  SceneAnimationTrack,
  SceneNodeV3,
} from './schema-v3'

/** 展开节点的运行时 ID 前缀；只存在于有效场景，不写库。 */
export const LINKED_VIRTUAL_ID_PREFIX = 'linked:'

type ModifierCarrier = {
  modifiers?: Array<BooleanModifier | ClipModifier | { type: string; operandNodeId?: string }>
}

type GroupBehaviorCarrier = {
  linkedSourceId?: string
  autoDoor?: unknown
  motion?: unknown
  explode?: unknown
}

export interface ExpandedLinkedScene {
  /** 有效场景：规范节点 + 虚拟节点，动画轨道同步复制。 */
  scene: Scene
  /** 虚拟节点 id -> 链接实例根 id。 */
  owners: Map<string, string>
  /** 链接实例根 id -> 源组件 id（仅链接实例）。 */
  instanceSources: Map<string, string>
  /** 虚拟节点 id -> 源组件中的节点 id。 */
  virtualSource: Map<string, string>
  /** 所有虚拟节点 id。 */
  virtualIds: Set<string>
}

export function linkedVirtualNodeId(instanceId: string, sourceNodeId: string): string {
  return `${LINKED_VIRTUAL_ID_PREFIX}${instanceId}:${sourceNodeId}`
}

export function isLinkedVirtualId(id: string): boolean {
  return id.startsWith(LINKED_VIRTUAL_ID_PREFIX)
}

export function isLinkedGroup(
  node: SceneNode | null | undefined,
): node is Extract<SceneNode, { type: 'group' }> & { linkedSourceId: string } {
  return Boolean(node && node.type === 'group' && (node as GroupBehaviorCarrier).linkedSourceId)
}

function childrenMap(scene: Scene): Map<string | null, SceneNode[]> {
  const map = new Map<string | null, SceneNode[]>()
  for (const node of scene.nodes) {
    const list = map.get(node.parentId) ?? []
    list.push(node)
    map.set(node.parentId, list)
  }
  return map
}

/** 深度优先、按 scene.nodes 顺序收集后代（不含根）。 */
function descendantNodes(scene: Scene, rootId: string): SceneNode[] {
  const map = childrenMap(scene)
  const result: SceneNode[] = []
  const seen = new Set<string>()
  const visit = (parentId: string) => {
    for (const child of map.get(parentId) ?? []) {
      if (seen.has(child.id)) continue
      seen.add(child.id)
      result.push(child)
      if (child.type === 'group') visit(child.id)
    }
  }
  visit(rootId)
  return result
}

function remapModifiers<T extends SceneNode>(
  node: T,
  idMap: ReadonlyMap<string, string>,
  options: { dropExternal?: boolean } = {},
): T {
  const modifiers = (node as unknown as ModifierCarrier).modifiers
  if (!modifiers || modifiers.length === 0) return node
  let changed = false
  const mapped: Array<BooleanModifier | ClipModifier | { type: string; operandNodeId?: string }> =
    []
  for (const modifier of modifiers) {
    const operand = 'operandNodeId' in modifier ? modifier.operandNodeId : undefined
    if (operand && idMap.has(operand)) {
      mapped.push({ ...modifier, operandNodeId: idMap.get(operand) } as typeof modifier)
      changed = true
    } else if (operand && options.dropExternal) {
      changed = true
    } else {
      mapped.push(modifier)
    }
  }
  if (!changed) return node
  const copy = { ...node } as T
  ;(copy as unknown as ModifierCarrier).modifiers = mapped
  return copy
}

function cloneAnimationWithTracks(
  animation: SceneAnimation | undefined,
  additions: readonly SceneAnimationTrack[],
): SceneAnimation | undefined {
  if (!animation) return undefined
  if (additions.length === 0) return animation
  return {
    ...animation,
    tracks: [...animation.tracks, ...additions],
  }
}

/**
 * 展开链接实例：把每个实例的源组件子树按实例根变换克隆为虚拟节点。
 * 纯函数，不改入参；确定性虚拟 ID；单层引用（Schema 已拒绝嵌套）。
 */
export function expandLinkedInstances(scene: Scene): ExpandedLinkedScene {
  const owners = new Map<string, string>()
  const instanceSources = new Map<string, string>()
  const virtualSource = new Map<string, string>()
  const virtualIds = new Set<string>()
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))

  const canonicalNodes: SceneNode[] = []
  const appendedNodes: SceneNode[] = []
  const animationAdditions: SceneAnimationTrack[] = []

  for (const node of scene.nodes) {
    const group = node.type === 'group' ? (node as typeof node & GroupBehaviorCarrier) : null
    const sourceId = group?.linkedSourceId
    if (node.type !== 'group' || !sourceId) {
      canonicalNodes.push(node)
      continue
    }
    const source = byId.get(sourceId)
    if (!source || source.type !== 'group') {
      canonicalNodes.push(node)
      continue
    }
    instanceSources.set(node.id, sourceId)
    const sourceGroup = source as typeof source & GroupBehaviorCarrier

    // 实例根继承源组件的整体行为（实例显式配置优先）；不复制源根变换。
    const effectiveInstance = { ...node } as typeof node & GroupBehaviorCarrier
    if (effectiveInstance.autoDoor === undefined && sourceGroup.autoDoor !== undefined) {
      effectiveInstance.autoDoor = structuredClone(sourceGroup.autoDoor)
    }
    if (effectiveInstance.motion === undefined && sourceGroup.motion !== undefined) {
      effectiveInstance.motion = structuredClone(sourceGroup.motion)
    }
    if (effectiveInstance.explode === undefined && sourceGroup.explode !== undefined) {
      effectiveInstance.explode = structuredClone(sourceGroup.explode)
    }
    // 有效场景中的实例根去掉链接标记，保证展开幂等（二次展开不再复制）。
    delete effectiveInstance.linkedSourceId
    canonicalNodes.push(effectiveInstance as SceneNode)

    const descendants = descendantNodes(scene, sourceId)
    if (descendants.length === 0) continue

    const room = Math.max(
      0,
      MAX_LINKED_EXPANSION_NODES - canonicalNodes.length - appendedNodes.length,
    )
    if (room <= 0) continue

    const idMap = new Map<string, string>([[sourceId, node.id]])
    const sourceById = new Map(descendants.map((item) => [item.id, item]))
    for (const descendant of descendants) {
      idMap.set(descendant.id, linkedVirtualNodeId(node.id, descendant.id))
    }

    let added = 0
    for (const descendant of descendants) {
      if (added >= room) break
      const virtualId = idMap.get(descendant.id)!
      const parentId =
        descendant.parentId === sourceId
          ? node.id
          : (idMap.get(descendant.parentId ?? '') ?? node.id)
      const clone = structuredClone(descendant) as SceneNode
      clone.id = virtualId
      clone.parentId = parentId
      if (clone.type === 'mesh') {
        const remapped = remapModifiers(clone, idMap)
        if (remapped !== clone) Object.assign(clone, remapped)
      }
      const cloneGroup =
        clone.type === 'group' ? (clone as typeof clone & GroupBehaviorCarrier) : null
      if (cloneGroup?.linkedSourceId) {
        cloneGroup.linkedSourceId =
          idMap.get(cloneGroup.linkedSourceId) ?? cloneGroup.linkedSourceId
      }
      if (node.collectionId != null) {
        clone.collectionId = node.collectionId
      }
      owners.set(virtualId, node.id)
      virtualSource.set(virtualId, descendant.id)
      virtualIds.add(virtualId)
      appendedNodes.push(clone)
      added += 1
    }

    // 只为真正展开的虚拟节点复制动画轨道。
    const animation = scene.animation
    if (animation && animation.tracks.length > 0) {
      for (const track of animation.tracks) {
        const sourceNode = sourceById.get(track.nodeId)
        if (!sourceNode) continue
        const virtualId = idMap.get(track.nodeId)
        if (!virtualId || !virtualIds.has(virtualId)) continue
        animationAdditions.push({ ...structuredClone(track), nodeId: virtualId })
      }
    }
  }

  const nodes = [...canonicalNodes, ...appendedNodes]
  const animation = cloneAnimationWithTracks(scene.animation, animationAdditions)

  return {
    scene: {
      ...scene,
      nodes,
      ...(animation ? { animation } : {}),
    },
    owners,
    instanceSources,
    virtualSource,
    virtualIds,
  }
}

function uniqueNodeId(prefix: 'n' | 'cam', used: Set<string>): string {
  let id = createSceneId(prefix)
  while (used.has(id)) id = createSceneId(prefix)
  used.add(id)
  return id
}

/**
 * 独立化：把链接实例替换为普通子树（保留实例根 ID、变换与名称）。
 * 源组件与其它实例不受影响；不修改入参。源缺失或非链接节点时返回原场景。
 */
export function materializeLinkedInstance(scene: Scene, instanceId: string): Scene {
  const instance = scene.nodes.find((node) => node.id === instanceId)
  if (!instance || !isLinkedGroup(instance)) return scene
  const sourceId = instance.linkedSourceId
  const source = scene.nodes.find((node) => node.id === sourceId)
  if (!source || source.type !== 'group') return scene

  const descendants = descendantNodes(scene, sourceId)
  const usedIds = new Set(scene.nodes.map((node) => node.id))
  const idMap = new Map<string, string>([[sourceId, instanceId]])
  for (const descendant of descendants) {
    idMap.set(descendant.id, uniqueNodeId(descendant.id.startsWith('cam_') ? 'cam' : 'n', usedIds))
  }
  const sourceById = new Map(descendants.map((node) => [node.id, node]))

  const root = structuredClone(instance) as typeof instance & GroupBehaviorCarrier
  const rootRecord = root as unknown as { linkedSourceId?: string }
  delete rootRecord.linkedSourceId
  const sourceGroup = source as typeof source & GroupBehaviorCarrier
  if (root.autoDoor === undefined && sourceGroup.autoDoor !== undefined) {
    root.autoDoor = structuredClone(sourceGroup.autoDoor)
  }
  if (root.motion === undefined && sourceGroup.motion !== undefined) {
    root.motion = structuredClone(sourceGroup.motion)
  }
  if (root.explode === undefined && sourceGroup.explode !== undefined) {
    root.explode = structuredClone(sourceGroup.explode)
  }

  const clones = descendants.map((descendant) => {
    const clone = structuredClone(descendant) as SceneNode
    clone.id = idMap.get(descendant.id)!
    clone.parentId =
      descendant.parentId === sourceId
        ? instanceId
        : (idMap.get(descendant.parentId ?? '') ?? instanceId)
    // 独立化后的新增规范节点不应保留任何链接引用。
    if (clone.type === 'group' && (clone as GroupBehaviorCarrier).linkedSourceId) {
      delete (clone as GroupBehaviorCarrier).linkedSourceId
    }
    if (clone.type === 'mesh') {
      const remapped = remapModifiers(clone, idMap, { dropExternal: true })
      if (remapped !== clone) Object.assign(clone, remapped)
    }
    return clone
  })

  const nodes = scene.nodes.map((node) => (node.id === instanceId ? (root as SceneNode) : node))
  nodes.push(...clones)

  const animationAdditions: SceneAnimationTrack[] = []
  if (scene.animation) {
    for (const track of scene.animation.tracks) {
      if (!sourceById.has(track.nodeId)) continue
      const newId = idMap.get(track.nodeId)
      if (!newId) continue
      animationAdditions.push({ ...structuredClone(track), nodeId: newId })
    }
  }
  const animation = cloneAnimationWithTracks(scene.animation, animationAdditions)

  return {
    ...scene,
    nodes,
    ...(animation ? { animation } : {}),
  }
}

/** 源组件被哪些链接实例引用。 */
export function collectLinkedInstances(scene: Scene): Map<string, string[]> {
  const result = new Map<string, string[]>()
  for (const node of scene.nodes) {
    if (!isLinkedGroup(node)) continue
    const list = result.get(node.linkedSourceId) ?? []
    list.push(node.id)
    result.set(node.linkedSourceId, list)
  }
  return result
}

export function collectLinkedSourceIds(scene: Scene): string[] {
  return [...collectLinkedInstances(scene).keys()]
}

export function hasLinkedInstances(scene: Scene): boolean {
  return scene.nodes.some((node) => isLinkedGroup(node))
}

/** 统计展开后有效节点数（用于 UI/预算/上限提示）。 */
export function countEffectiveSceneNodes(scene: Scene): number {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))
  const linkCounts = new Map<string, number>()
  for (const node of scene.nodes) {
    if (!isLinkedGroup(node)) continue
    linkCounts.set(node.linkedSourceId, (linkCounts.get(node.linkedSourceId) ?? 0) + 1)
  }
  let total = scene.nodes.length
  for (const [sourceId, count] of linkCounts) {
    if (!byId.has(sourceId)) continue
    total += descendantNodes(scene, sourceId).length * count
  }
  return total
}

/** 创建链接副本 / 折叠前检查：必须是普通 group，子树不含链接实例且不超展开上限。 */
export function canLinkSource(scene: Scene, sourceId: string): boolean {
  const source = scene.nodes.find((node) => node.id === sourceId)
  if (!source || source.type !== 'group' || isLinkedGroup(source)) return false
  const descendants = descendantNodes(scene, sourceId)
  if (descendants.some((node) => isLinkedGroup(node))) return false
  return countEffectiveSceneNodes(scene) + descendants.length <= MAX_LINKED_EXPANSION_NODES
}

/** 从有效场景/规范场景中把虚拟节点解析为可选中的规范根；规范节点原样返回。 */
export function linkedOwnerOf(owners: ReadonlyMap<string, string>, nodeId: string): string {
  return owners.get(nodeId) ?? nodeId
}

/** 兼容旧调用：v3 节点形状的虚拟化不改变任何数据。 */
export type LinkedSceneNode = SceneNodeV3
