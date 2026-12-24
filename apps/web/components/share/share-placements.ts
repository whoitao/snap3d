import type {
  MeshSceneNodeV3,
  Scene,
  SceneMaterial,
  SceneNode,
  SceneV3,
  StaticMeshPlanInput,
} from '@snap3d/scene'
import { collectBooleanOperandIds, geometryCacheKey, isModelGeometry } from '@snap3d/scene'
import * as THREE from 'three'

import { meshNeedsEvaluation } from '../scene/mesh-evaluation'

export interface MeshPlacement {
  item: StaticMeshPlanInput
  matrix: THREE.Matrix4
}

function materialPotentiallyTransparent(material: SceneMaterial | undefined): boolean {
  if ((material?.opacity ?? 1) < 1) return true
  return Boolean(material?.alphaMap) && (material?.alphaTest ?? 0) <= 0
}

/**
 * 把场景树展开成世界矩阵下的 mesh 列表。
 * group/mesh 的层级变换都在这里烘焙；模型、透明材质、需要修改器求值的网格
 * 与布尔/裁剪操作数不参与批处理。
 * `excludeNodeIds` 用于把自动门等需要单独驱动的网格留给专属渲染层。
 */
export function collectSharePlacements(
  scene: Scene,
  lodEnabled: boolean,
  excludeNodeIds?: ReadonlySet<string>,
): MeshPlacement[] {
  const sceneV3 = scene as unknown as SceneV3
  const operandIds = collectBooleanOperandIds(sceneV3)
  const nodes = scene.nodes.filter((node) => !operandIds.has(node.id))

  const children = new Map<string | null, SceneNode[]>()
  for (const node of nodes) {
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const result: MeshPlacement[] = []
  const root = new THREE.Matrix4()

  const visit = (node: SceneNode, parent: THREE.Matrix4, visible: boolean) => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3().fromArray(node.transform.position as number[]),
      new THREE.Quaternion().fromArray(node.transform.rotation as number[]),
      new THREE.Vector3().fromArray(node.transform.scale as number[]),
    )
    const world = new THREE.Matrix4().multiplyMatrices(parent, local)
    const nodeVisible = visible && node.visible

    if (node.type === 'mesh' && nodeVisible) {
      const excluded = excludeNodeIds !== undefined && excludeNodeIds.has(node.id)
      if (!excluded) {
        const geometry = node.geometry
        const model = isModelGeometry(geometry)
        const needsEvaluation = meshNeedsEvaluation(node as unknown as MeshSceneNodeV3, sceneV3)
        const material = node.materialId ? scene.materials[node.materialId] : undefined
        const geometryKey =
          model || needsEvaluation ? null : geometryCacheKey(geometry, { preview: false })
        const mirrored = world.determinant() < 0
        const lodConflict = lodEnabled && !model && geometry.kind === 'procedural'
        result.push({
          matrix: world,
          item: {
            node,
            geometryKey,
            transparent: materialPotentiallyTransparent(material),
            batchable: !model && !needsEvaluation && !mirrored && !lodConflict,
          },
        })
      }
    }

    for (const child of children.get(node.id) ?? []) {
      visit(child, world, nodeVisible)
    }
  }

  for (const node of children.get(null) ?? []) visit(node, root, true)
  return result
}
