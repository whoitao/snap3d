import { collectMotionNodeIds, type SceneNode } from '@snap3d/scene'

/**
 * 分享页动效排除计划。
 * - `renderMeshIds`：动效子树中的网格，需退出静态合批并按层级渲染；
 * - `excludedMeshIds`：静态合批要跳过的全部网格（动效子树）；
 * - 自动门优先：既是门又在动效子树里的网格，仍由 ShareDoors 驱动，
 *   因此从 `renderMeshIds` 中移除，但保留在 `excludedMeshIds` 里避免重复渲染。
 */
export interface ShareMotionPlan {
  rootIds: ReadonlySet<string>
  renderMeshIds: ReadonlySet<string>
  excludedMeshIds: ReadonlySet<string>
}

export function planShareMotion(
  nodes: readonly SceneNode[],
  doorMeshIds: ReadonlySet<string>,
): ShareMotionPlan {
  const motion = collectMotionNodeIds(nodes)
  const renderMeshIds = new Set(motion.meshIds)
  for (const id of doorMeshIds) renderMeshIds.delete(id)
  return {
    rootIds: motion.rootIds,
    renderMeshIds,
    excludedMeshIds: motion.meshIds,
  }
}
