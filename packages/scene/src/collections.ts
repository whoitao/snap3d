import { createSceneId } from './defaults'
import type { Scene, SceneCollection, SceneNode } from './schema'

/**
 * M4-4：集合（纯函数）
 * =====================
 *
 * 集合只做组织/显隐/锁定/过滤，不是 transform 节点：
 * - 存储在场景顶层 `collections`，节点只记 `collectionId`；
 * - 可见性沿父链继承（父集合隐藏 → 子集合与节点都隐藏）；
 * - 过滤是编辑器瞬态，不写场景；
 * - 批量改名/集合变更由编辑器命令层写入历史。
 */

export const MAX_COLLECTION_DEPTH = 8

export function createCollection(
  name: string,
  parentId: string | null = null,
  id: string = createSceneId('col'),
): SceneCollection {
  return {
    id,
    name: name.trim().slice(0, 120) || 'Collection',
    parentId,
    visible: true,
    locked: false,
  }
}

export function findCollection(
  collections: readonly SceneCollection[] | undefined,
  id: string | null | undefined,
): SceneCollection | null {
  if (!id || !collections) return null
  return collections.find((collection) => collection.id === id) ?? null
}

/** 从根到该集合的链（含自身）；父缺失时提前截断，避免脏数据死循环。 */
export function collectionChain(
  collections: readonly SceneCollection[] | undefined,
  id: string | null | undefined,
): SceneCollection[] {
  if (!id || !collections) return []
  const byId = new Map(collections.map((collection) => [collection.id, collection]))
  const chain: SceneCollection[] = []
  const visited = new Set<string>()
  let cursor: string | null = id
  while (cursor && !visited.has(cursor)) {
    const collection = byId.get(cursor)
    if (!collection) break
    visited.add(cursor)
    chain.unshift(collection)
    cursor = collection.parentId
  }
  return chain
}

/** 自身与全部后代集合 id。 */
export function collectionSubtreeIds(
  collections: readonly SceneCollection[] | undefined,
  id: string,
): string[] {
  if (!collections) return [id]
  const children = new Map<string | null, string[]>()
  for (const collection of collections) {
    const list = children.get(collection.parentId) ?? []
    list.push(collection.id)
    children.set(collection.parentId, list)
  }
  const result: string[] = []
  const queue = [id]
  const seen = new Set<string>()
  while (queue.length > 0) {
    const current = queue.shift()!
    if (seen.has(current)) continue
    seen.add(current)
    result.push(current)
    queue.push(...(children.get(current) ?? []))
  }
  return result
}

export function isCollectionVisible(
  collections: readonly SceneCollection[] | undefined,
  id: string | null | undefined,
): boolean {
  const chain = collectionChain(collections, id)
  return chain.every((collection) => collection.visible)
}

export function isCollectionLocked(
  collections: readonly SceneCollection[] | undefined,
  id: string | null | undefined,
): boolean {
  const chain = collectionChain(collections, id)
  return chain.some((collection) => collection.locked)
}

/** 节点最终可见性 = 自身 visible && 所属集合链全部 visible。 */
export function isNodeVisibleWithCollections(
  node: Pick<SceneNode, 'visible' | 'collectionId'>,
  collections: readonly SceneCollection[] | undefined,
): boolean {
  if (!node.visible) return false
  return isCollectionVisible(collections, node.collectionId)
}

/** 节点最终锁定状态 = 自身 locked || 所属集合链任一 locked。 */
export function isNodeLockedWithCollections(
  node: Pick<SceneNode, 'locked' | 'collectionId'>,
  collections: readonly SceneCollection[] | undefined,
): boolean {
  return node.locked || isCollectionLocked(collections, node.collectionId)
}

/** 当前应渲染的节点 id（沿父链继承隐藏）；集合隐藏优先于节点自身 visible。 */
export function visibleNodeIds(scene: Scene): Set<string> {
  const byParent = new Map<string | null, SceneNode[]>()
  for (const node of scene.nodes) {
    const list = byParent.get(node.parentId) ?? []
    list.push(node)
    byParent.set(node.parentId, list)
  }

  const result = new Set<string>()
  const visit = (node: SceneNode, parentVisible: boolean) => {
    const visible =
      parentVisible && node.visible && isCollectionVisible(scene.collections, node.collectionId)
    if (visible) result.add(node.id)
    for (const child of byParent.get(node.id) ?? []) visit(child, visible)
  }
  for (const node of byParent.get(null) ?? []) visit(node, true)
  return result
}

/** 编辑器过滤：按集合子树 + 名称关键字（大小写不敏感）筛选节点 id。 */
export function filterNodeIds(
  scene: Scene,
  options: { collectionId?: string | null; text?: string } = {},
): Set<string> {
  const collectionIds = options.collectionId
    ? new Set(collectionSubtreeIds(scene.collections, options.collectionId))
    : null
  const keyword = options.text?.trim().toLowerCase() ?? ''

  const result = new Set<string>()
  for (const node of scene.nodes) {
    if (collectionIds && !(node.collectionId && collectionIds.has(node.collectionId))) continue
    if (keyword && !node.name.toLowerCase().includes(keyword)) continue
    result.add(node.id)
  }
  return result
}

/** 集合直接成员（不递归子集合）。 */
export function collectionMemberIds(scene: Scene, collectionId: string): string[] {
  return scene.nodes.filter((node) => node.collectionId === collectionId).map((node) => node.id)
}

/** 集合子树内全部节点 id；用于灯光链接、批量操作与统计。 */
export function collectionSubtreeNodeIds(scene: Scene, collectionId: string): string[] {
  const ids = new Set(collectionSubtreeIds(scene.collections, collectionId))
  return scene.nodes
    .filter((node) => node.collectionId && ids.has(node.collectionId))
    .map((node) => node.id)
}

/** 集合重名校验：同一父集合下不允许同名。 */
export function collectionNameConflict(
  collections: readonly SceneCollection[],
  name: string,
  parentId: string | null,
  ignoreId?: string,
): SceneCollection | null {
  const normalized = name.trim().toLowerCase()
  return (
    collections.find(
      (collection) =>
        collection.id !== ignoreId &&
        collection.parentId === parentId &&
        collection.name.trim().toLowerCase() === normalized,
    ) ?? null
  )
}

/** 删除集合：后代集合一并删除，成员节点回到未归类（null）。 */
export function removeCollectionCascade(
  scene: Pick<Scene, 'collections' | 'nodes'>,
  collectionId: string,
): { collections: SceneCollection[]; nodes: SceneNode[] } {
  const removed = new Set(collectionSubtreeIds(scene.collections, collectionId))
  return {
    collections: (scene.collections ?? []).filter((collection) => !removed.has(collection.id)),
    nodes: scene.nodes.map((node) =>
      node.collectionId && removed.has(node.collectionId) ? { ...node, collectionId: null } : node,
    ),
  }
}

export interface BatchRenameOptions {
  /** 前缀；为空表示沿用原名。 */
  prefix?: string
  /** 后缀；为空表示不追加。 */
  suffix?: string
  /** 起始序号；null/undefined 表示不编号。 */
  startIndex?: number | null
  /** 序号补零位数。 */
  pad?: number
  /** 名称最大长度（与 Schema 一致）。 */
  maxLength?: number
}

/**
 * 批量改名（纯函数）：按传入顺序生成新名称。
 * 序号从 startIndex 开始递增，补齐到 pad 位；截断到 120 字符。
 */
export function batchRename(
  nodes: readonly Pick<SceneNode, 'id' | 'name'>[],
  options: BatchRenameOptions = {},
): Array<{ id: string; name: string }> {
  const prefix = options.prefix ?? ''
  const suffix = options.suffix ?? ''
  const start = options.startIndex
  const pad = Math.max(1, Math.min(6, Math.round(options.pad ?? 2)))
  const maxLength = Math.max(1, Math.min(120, options.maxLength ?? 120))

  return nodes.map((node, index) => {
    const base =
      start === null || start === undefined
        ? `${prefix}${node.name}${suffix}`
        : `${prefix}${String(start + index).padStart(pad, '0')}${suffix}`
    const name = base.trim().slice(0, maxLength)
    return { id: node.id, name: name || node.name }
  })
}
