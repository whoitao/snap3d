import {
  collectAnimatedMeshIds,
  collectExplodeNodeIds,
  collectMotionNodeIds,
  type SceneAnimation,
  type SceneNode,
} from '@snap3d/scene'

/**
 * 分享页动态子树排除计划。
 * - `renderMeshIds`：动效/关键帧/拆解子树中的网格，需退出静态合批并按层级渲染；
 * - `excludedMeshIds`：静态合批要跳过的全部网格；
 * - `animatedMeshIds`：关键帧动画影响的网格，由 AnimationDriver 驱动；
 * - `walkExcludeMeshIds`：漫游碰撞排除集合，只含动效/关键帧、不含拆解
 *   （拆解在漫游时固定为 0，需要保留基础碰撞）；
 * - 自动门优先：既是门又在动态子树里的网格，仍由 ShareDoors 驱动，
 *   因此从 `renderMeshIds` 中移除，但保留在 `excludedMeshIds` 里避免重复渲染。
 */
export interface ShareMotionPlan {
  rootIds: ReadonlySet<string>
  renderMeshIds: ReadonlySet<string>
  excludedMeshIds: ReadonlySet<string>
  animatedMeshIds: ReadonlySet<string>
  walkExcludeMeshIds: ReadonlySet<string>
}

export function planShareMotion(
  nodes: readonly SceneNode[],
  doorMeshIds: ReadonlySet<string>,
  animation?: SceneAnimation,
): ShareMotionPlan {
  const motion = collectMotionNodeIds(nodes)
  const animated = collectAnimatedMeshIds(nodes, animation)
  const explode = collectExplodeNodeIds(nodes)
  const renderMeshIds = new Set(motion.meshIds)
  const walkExcludeMeshIds = new Set(motion.meshIds)
  for (const id of animated) {
    renderMeshIds.add(id)
    walkExcludeMeshIds.add(id)
  }
  for (const id of explode.meshIds) renderMeshIds.add(id)
  for (const id of doorMeshIds) {
    renderMeshIds.delete(id)
    walkExcludeMeshIds.delete(id)
  }
  const excludedMeshIds = new Set(motion.meshIds)
  for (const id of animated) excludedMeshIds.add(id)
  for (const id of explode.meshIds) excludedMeshIds.add(id)
  return {
    rootIds: motion.rootIds,
    renderMeshIds,
    excludedMeshIds,
    animatedMeshIds: animated,
    walkExcludeMeshIds,
  }
}
