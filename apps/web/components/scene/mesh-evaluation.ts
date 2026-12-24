import { readProjection, type MeshSceneNodeV3, type SceneV3 } from '@snap3d/scene'

/**
 * 网格是否需要进入修改器求值。
 * 编辑器画布、只读场景与分享页共用同一判断，避免分享页把带修改器的网格
 * 退回原始几何或静态合批。
 */
export function meshNeedsEvaluation(
  node: MeshSceneNodeV3,
  scene: Pick<SceneV3, 'materials'>,
): boolean {
  const projection = readProjection(node, scene.materials)
  return (
    node.geometry.kind === 'custom' ||
    (node.modifiers?.length ?? 0) > 0 ||
    (node.materialSlots?.length ?? 0) > 0 ||
    (node.groupSlots?.length ?? 0) > 0 ||
    (node.faceSlots?.length ?? 0) > 0 ||
    projection.projection !== 'uv'
  )
}
