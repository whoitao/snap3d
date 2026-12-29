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
  /** 虚拟节点 id -> 顶层链接实例根 id（嵌套实例也归属最外层可选中实例）。 */
  owners: Map<string, string>
  /** 链接实例根 id -> 直接引用的源组件 id（仅链接实例）。 */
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

/**
 * 沿 linkedSourceId 穿透链式引用（实例的源本身也是链接实例），
 * 解析到最终的普通 group。引用缺失/类型错误/成环时返回 null。
 */
function resolveTerminalId(byId: ReadonlyMap<string, SceneNode>, startId: string): string | null {
  let current = startId
  const seen = new Set<string>()
  while (true) {
    if (seen.has(current)) return null
    seen.add(current)
    const node = byId.get(current)
    if (!node || node.type !== 'group') return null
    const next = (node as GroupBehaviorCarrier).linkedSourceId
    if (!next) return current
    current = next
  }
}

/** 场景级便捷封装：把任意（可能是链式链接的）源 id 解析为最终源节点。 */
export function resolveLinkedSource(
  scene: Scene,
  sourceId: string,
): Extract<SceneNode, { type: 'group' }> | null {
  const terminalId = resolveTerminalId(
    new Map(scene.nodes.map((node) => [node.id, node])),
    sourceId,
  )
  if (!terminalId) return null
  const node = scene.nodes.find((item) => item.id === terminalId)
  return node && node.type === 'group' ? node : null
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
 * 递归展开链接实例：把每个实例的源组件子树按实例根变换克隆为虚拟节点。
 * 支持嵌套链接（源子树内的链接实例继续展开）与链式引用（源本身是链接实例，
 * 穿透到最终源）。纯函数，不改入参；确定性虚拟 ID；环/坏数据安全跳过。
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

  const budgetRemaining = () =>
    Math.max(0, MAX_LINKED_EXPANSION_NODES - canonicalNodes.length - appendedNodes.length)

  /**
   * 把源组 sourceId 的规范子树克隆到命名空间 namespaceId 下（父节点 parentId）。
   * 命名空间通常是顶层实例 id；嵌套展开时是内层虚拟实例 id，保证虚拟 ID 全局唯一。
   */
  const emitSource = (
    sourceId: string,
    namespaceId: string,
    parentId: string,
    ownerId: string,
    collectionId: string | null | undefined,
    stack: Set<string>,
  ): void => {
    if (stack.has(sourceId)) return
    stack.add(sourceId)

    const descendants = descendantNodes(scene, sourceId)
    if (descendants.length > 0 && budgetRemaining() > 0) {
      const idMap = new Map<string, string>([[sourceId, parentId]])
      const sourceById = new Map(descendants.map((item) => [item.id, item]))
      for (const descendant of descendants) {
        idMap.set(descendant.id, linkedVirtualNodeId(namespaceId, descendant.id))
      }

      const linkedDescendants: Array<{ descendant: SceneNode; sourceId: string }> = []

      for (const descendant of descendants) {
        if (budgetRemaining() <= 0) break
        const virtualId = idMap.get(descendant.id)!
        const mappedParent =
          descendant.parentId === sourceId
            ? parentId
            : (idMap.get(descendant.parentId ?? '') ?? parentId)
        const clone = structuredClone(descendant) as SceneNode
        clone.id = virtualId
        clone.parentId = mappedParent
        if (clone.type === 'mesh') {
          const remapped = remapModifiers(clone, idMap)
          if (remapped !== clone) Object.assign(clone, remapped)
        }
        const cloneGroup =
          clone.type === 'group' ? (clone as typeof clone & GroupBehaviorCarrier) : null
        if (cloneGroup?.linkedSourceId) {
          // 有效场景中的虚拟组一律去掉链接标记（展开幂等）；
          // 其源内容在下方递归发射，而不是保留一个不会被二次处理的标记。
          const nestedSourceId = cloneGroup.linkedSourceId
          delete cloneGroup.linkedSourceId
          linkedDescendants.push({ descendant, sourceId: nestedSourceId })
        }
        if (collectionId != null) {
          clone.collectionId = collectionId
        }
        owners.set(virtualId, ownerId)
        virtualSource.set(virtualId, descendant.id)
        virtualIds.add(virtualId)
        appendedNodes.push(clone)
      }

      // 只为真正展开的本层虚拟节点复制动画轨道（嵌套层在递归中各自复制）。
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

      // 嵌套链接：在本层克隆完成后，把内层实例的源子树递归挂到其虚拟根下。
      for (const { descendant, sourceId: nestedSourceId } of linkedDescendants) {
        const nestedVirtualRootId = idMap.get(descendant.id)!
        if (!virtualIds.has(nestedVirtualRootId)) continue
        const terminalId = resolveTerminalId(byId, nestedSourceId)
        if (!terminalId || stack.has(terminalId)) continue
        emitSource(
          terminalId,
          nestedVirtualRootId,
          nestedVirtualRootId,
          ownerId,
          collectionId,
          stack,
        )
      }
    }

    stack.delete(sourceId)
  }

  for (const node of scene.nodes) {
    const group = node.type === 'group' ? (node as typeof node & GroupBehaviorCarrier) : null
    const directSourceId = group?.linkedSourceId
    if (node.type !== 'group' || !directSourceId) {
      canonicalNodes.push(node)
      continue
    }
    const source = byId.get(directSourceId)
    if (!source || source.type !== 'group') {
      canonicalNodes.push(node)
      continue
    }
    instanceSources.set(node.id, directSourceId)
    const sourceGroup = source as typeof source & GroupBehaviorCarrier

    // 实例根继承「直接源」的整体行为（实例显式配置优先）；不复制源根变换。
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

    // 链式引用：穿透到最终普通源；成环/缺失时只保留空实例根。
    const terminalId = resolveTerminalId(byId, directSourceId)
    if (!terminalId) continue
    emitSource(terminalId, node.id, node.id, node.id, node.collectionId, new Set())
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
 * 独立化：把链接实例（含嵌套展开的全部内容）替换为普通子树，
 * 保留实例根 ID、变换与名称。源组件与其它实例不受影响；不修改入参。
 * 源缺失或非链接节点时返回原场景。
 */
export function materializeLinkedInstance(scene: Scene, instanceId: string): Scene {
  const instance = scene.nodes.find((node) => node.id === instanceId)
  if (!instance || !isLinkedGroup(instance)) return scene
  if (
    !resolveTerminalId(new Map(scene.nodes.map((node) => [node.id, node])), instance.linkedSourceId)
  ) {
    return scene
  }

  // 复用展开器：该实例拥有的全部虚拟节点（含嵌套层）即其完整有效子树。
  const expanded = expandLinkedInstances(scene)
  const ownedVirtualNodes = expanded.scene.nodes.filter(
    (node) => expanded.owners.get(node.id) === instanceId,
  )
  if (ownedVirtualNodes.length === 0) return scene

  const usedIds = new Set(scene.nodes.map((node) => node.id))
  const idMap = new Map<string, string>([[instanceId, instanceId]])
  for (const virtualNode of ownedVirtualNodes) {
    const originalId = expanded.virtualSource.get(virtualNode.id) ?? ''
    idMap.set(virtualNode.id, uniqueNodeId(originalId.startsWith('cam_') ? 'cam' : 'n', usedIds))
  }

  const root = structuredClone(instance) as typeof instance & GroupBehaviorCarrier
  const rootRecord = root as unknown as { linkedSourceId?: string }
  delete rootRecord.linkedSourceId
  const directSource = scene.nodes.find((node) => node.id === instance.linkedSourceId)
  const sourceGroup =
    directSource && directSource.type === 'group'
      ? (directSource as typeof directSource & GroupBehaviorCarrier)
      : undefined
  if (sourceGroup) {
    if (root.autoDoor === undefined && sourceGroup.autoDoor !== undefined) {
      root.autoDoor = structuredClone(sourceGroup.autoDoor)
    }
    if (root.motion === undefined && sourceGroup.motion !== undefined) {
      root.motion = structuredClone(sourceGroup.motion)
    }
    if (root.explode === undefined && sourceGroup.explode !== undefined) {
      root.explode = structuredClone(sourceGroup.explode)
    }
  }

  const clones = ownedVirtualNodes.map((virtualNode) => {
    const clone = structuredClone(virtualNode) as SceneNode
    clone.id = idMap.get(virtualNode.id)!
    clone.parentId = idMap.get(virtualNode.parentId ?? '') ?? instanceId
    // 展开器输出已无 linkedSourceId；这里再兜底一次，独立化产物必须是普通节点。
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

  // 展开器已为每个虚拟节点复制轨道；这里只保留归属本实例且能映射到新 ID 的轨道。
  const animationAdditions: SceneAnimationTrack[] = []
  if (expanded.scene.animation) {
    for (const track of expanded.scene.animation.tracks) {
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

/** 源组件被哪些链接实例引用（按直接引用关系；链式引用只记直接源）。 */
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

/**
 * 递归统计一个普通源组展开后的节点数（不含源根本身，含源子树内嵌套链接的展开内容）。
 * 结果按组记忆；引用环上的组按 0 兜底（Schema 会拒绝环数据，这里仅保证不崩）。
 */
function createContentCounter(scene: Scene): (rootId: string) => number {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))
  const children = childrenMap(scene)
  const memo = new Map<string, number>()
  const countRoot = (groupId: string, stack: Set<string>): number => {
    const cached = memo.get(groupId)
    if (cached !== undefined) return cached
    if (stack.has(groupId)) return 0
    stack.add(groupId)
    let total = 0
    for (const child of children.get(groupId) ?? []) {
      total += 1
      const linkId =
        child.type === 'group' ? (child as GroupBehaviorCarrier).linkedSourceId : undefined
      if (linkId) {
        const terminalId = resolveTerminalId(byId, linkId)
        if (terminalId) total += countRoot(terminalId, stack)
      } else if (child.type === 'group') {
        total += countRoot(child.id, stack)
      }
    }
    stack.delete(groupId)
    memo.set(groupId, total)
    return total
  }
  return (rootId: string) => countRoot(rootId, new Set())
}

/** 源组（穿透链式引用到最终源）完整展开后的后代节点数。 */
export function countLinkedSourceContent(scene: Scene, sourceId: string): number {
  const terminalId = resolveTerminalId(
    new Map(scene.nodes.map((node) => [node.id, node])),
    sourceId,
  )
  if (!terminalId) return 0
  return createContentCounter(scene)(terminalId)
}

/** 统计展开后有效节点数（用于 UI/预算/上限提示）。 */
export function countEffectiveSceneNodes(scene: Scene): number {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))
  const countContent = createContentCounter(scene)
  let total = scene.nodes.length
  for (const node of scene.nodes) {
    if (!isLinkedGroup(node)) continue
    const terminalId = resolveTerminalId(byId, node.linkedSourceId)
    if (!terminalId) continue
    total += countContent(terminalId)
  }
  return total
}

/**
 * 创建链接副本 / 折叠前检查：必须是 group（允许本身是链接实例，形成链式引用），
 * 引用可解析、无环，且新建实例（根 + 展开内容）后不超展开上限。
 */
export function canLinkSource(scene: Scene, sourceId: string): boolean {
  const source = scene.nodes.find((node) => node.id === sourceId)
  if (!source || source.type !== 'group') return false
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))
  const terminalId = resolveTerminalId(byId, sourceId)
  if (!terminalId) return false
  const addedContent = createContentCounter(scene)(terminalId)
  // +1：新实例根节点本身（尚不在 scene.nodes 中）。
  return countEffectiveSceneNodes(scene) + 1 + addedContent <= MAX_LINKED_EXPANSION_NODES
}

/** 从有效场景/规范场景中把虚拟节点解析为可选中的规范根；规范节点原样返回。 */
export function linkedOwnerOf(owners: ReadonlyMap<string, string>, nodeId: string): string {
  return owners.get(nodeId) ?? nodeId
}

/** 兼容旧调用：v3 节点形状的虚拟化不改变任何数据。 */
export type LinkedSceneNode = SceneNodeV3
