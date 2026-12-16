import { getNode, type Scene, type SceneNode } from '@snap3d/scene'

import { useEditorStore, type SelectionFilter, type SelectionMode } from './editor-store'

/** 孤立模式下可见的节点：选中节点、其后代与祖先链。 */
export function isolationVisibleIds(
  scene: Scene,
  isolated: ReadonlySet<string> | null,
): Set<string> | null {
  if (!isolated || isolated.size === 0) return null
  const visible = new Set<string>()
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))

  for (const id of isolated) {
    if (!byId.has(id)) continue
    visible.add(id)
    // 祖先链
    let cursor = byId.get(id)?.parentId ?? null
    while (cursor && !visible.has(cursor)) {
      visible.add(cursor)
      cursor = byId.get(cursor)?.parentId ?? null
    }
    // 后代
    const queue = [id]
    while (queue.length > 0) {
      const current = queue.shift()!
      for (const node of scene.nodes) {
        if (node.parentId === current && !visible.has(node.id)) {
          visible.add(node.id)
          queue.push(node.id)
        }
      }
    }
  }
  return visible
}

/** 节点自身与所有祖先都 visible 才算可见。 */
export function isNodeVisible(scene: Scene, node: SceneNode): boolean {
  if (!node.visible) return false
  let cursor = node.parentId
  const visited = new Set<string>()
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor)
    const parent = getNode(scene, cursor)
    if (!parent) return true
    if (!parent.visible) return false
    cursor = parent.parentId
  }
  return true
}

/** 按选择过滤器筛出可参与框选/全选的节点（默认包含锁定对象）。 */
export function eligibleSelectionIds(
  scene: Scene,
  filter: SelectionFilter,
  isolated: ReadonlySet<string> | null,
): string[] {
  const isolation = isolationVisibleIds(scene, isolated)
  return scene.nodes
    .filter((node) => filter.types[node.type])
    .filter((node) => !filter.skipLocked || !node.locked)
    .filter((node) => !filter.skipHidden || isNodeVisible(scene, node))
    .filter((node) => isolation === null || isolation.has(node.id))
    .map((node) => node.id)
}

export function selectAllEligible(): void {
  const state = useEditorStore.getState()
  if (!state.scene) return
  const ids = eligibleSelectionIds(state.scene, state.selectionFilter, state.isolatedIds)
  state.selectSet(ids, 'replace', ids[0] ?? null)
}

export function invertSelection(): void {
  const state = useEditorStore.getState()
  if (!state.scene) return
  const eligible = eligibleSelectionIds(state.scene, state.selectionFilter, state.isolatedIds)
  const next = eligible.filter((id) => !state.selectedIds.has(id))
  state.selectSet(next, 'replace', next[0] ?? null)
}

export function applyMarqueeSelection(ids: readonly string[], mode: SelectionMode): void {
  const state = useEditorStore.getState()
  if (!state.scene) return
  const eligible = new Set(
    eligibleSelectionIds(state.scene, state.selectionFilter, state.isolatedIds),
  )
  const filtered = ids.filter((id) => eligible.has(id))
  state.selectSet(filtered, mode, filtered[0] ?? null)
}

/** `/` 孤立：有选中项时进入孤立，再次执行退出。 */
export function toggleIsolationFromSelection(): void {
  const state = useEditorStore.getState()
  if (state.isolatedIds) {
    state.setIsolation(null)
    return
  }
  if (state.selectedIds.size === 0) return
  state.setIsolation(state.selectedIds)
}

export function hideSelectedNodes(): void {
  const state = useEditorStore.getState()
  if (state.selectedIds.size === 0) return
  state.setVisibleMany([...state.selectedIds], false)
  state.clearSelection()
}
