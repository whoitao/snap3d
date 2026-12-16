import {
  collectAnimatedMeshIds,
  collectMotionNodeIds,
  type SceneAnimation,
  type SceneNode,
} from '@snap3d/scene'

/**
 * 分享页动效排除计划。
 * - `renderMeshIds`：动效/关键帧子树中的网格，需退出静态合批并按层级渲染；
 * - `excludedMeshIds`：静态合批要跳过的全部网格（动效子树）；
 * - `animatedMeshIds`：关键帧动画影响的网格，由 AnimationDriver 驱动；
 * - 自动门优先：既是门又在动效子树里的网格，仍由 ShareDoors 驱动，
 *   因此从 `renderMeshIds` 中移除，但保留在 `excludedMeshIds` 里避免重复渲染。
 */
export interface ShareMotionPlan {
  rootIds: ReadonlySet<string>
  renderMeshIds: ReadonlySet<string>
  excludedMeshIds: ReadonlySet<string>
  animatedMeshIds: ReadonlySet<string>
}

export function planShareMotion(
  nodes: readonly SceneNode[],
  doorMeshIds: ReadonlySet<string>,
  animation?: SceneAnimation,
): ShareMotionPlan {
  const motion = collectMotionNodeIds(nodes)
  const animated = collectAnimatedMeshIds(nodes, animation)
  const renderMeshIds = new Set(motion.meshIds)
  for (const id of animated) renderMeshIds.add(id)
  for (const id of doorMeshIds) renderMeshIds.delete(id)
  const excludedMeshIds = new Set(motion.meshIds)
  for (const id of animated) excludedMeshIds.add(id)
  return {
    rootIds: motion.rootIds,
    renderMeshIds,
    excludedMeshIds,
    animatedMeshIds: animated,
  }
}
