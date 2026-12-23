import { hasPhysicalMaterialParams, isModelGeometry } from '@snap3d/shared'

import { collectModifierOperandIds } from './budget'
import { isNodeVisibleWithCollections } from './collections'
import { geometryCacheKey } from './geometry-cache'
import { isLodEligible } from './lod'
import {
  readAutoDoorConfig,
  readExplodeConfig,
  readMotionConfig,
  type MeshSceneNodeV3,
} from './schema-v3'
import type { Scene, SceneNode } from './schema'

/**
 * M4-6：编辑器性能规划（纯函数）
 * ==============================
 *
 * 只做“哪些节点可以进入实例化/LOD/降级提示”的决策，不创建 three 对象：
 * - 实例化只针对未选中、未编辑、可见、无修改器/动效、共享几何的静态网格；
 * - 选中对象必须保持普通 Mesh，否则 gizmo/轮廓/编辑叠加层会失效；
 * - 透明材质、physical 材质、导入模型、镜像缩放一律回退普通 Mesh；
 * - 与分享页 `planStaticRender` 分开：编辑器只做实例化，不做静态合批
 *   （合批会破坏按节点选择/高亮）。
 */

export interface EditorInstanceGroup {
  /** geometryKey + materialId + 阴影标志。 */
  key: string
  geometryKey: string
  materialId: string | null
  castShadow: boolean
  receiveShadow: boolean
  nodeIds: string[]
}

export interface EditorInstancingOptions {
  selectedIds?: ReadonlySet<string>
  editingNodeId?: string | null
  /** 至少多少个同组对象才值得实例化，默认 2。 */
  minInstances?: number
  /** 使用预览精度几何；默认 true（与编辑器默认预览一致）。 */
  preview?: boolean
}

export interface EditorInstancingPlan {
  groups: EditorInstanceGroup[]
  /** 实际进入 InstancedMesh 的节点 id。 */
  instancedNodeIds: string[]
  /** 可用但未成组的单例数量。 */
  singleCount: number
  /** 因为选中/编辑/动效/材质等原因被排除的网格数量。 */
  skippedCount: number
}

function hasAncestorMotion(scene: Scene, node: SceneNode): boolean {
  const byId = new Map(scene.nodes.map((item) => [item.id, item]))
  let cursor: string | null = node.parentId
  let guard = 0
  while (cursor && guard < 256) {
    const parent = byId.get(cursor)
    if (!parent) break
    if (readMotionConfig(parent) || readAutoDoorConfig(parent) || readExplodeConfig(parent))
      return true
    cursor = parent.parentId
    guard += 1
  }
  return false
}

function isMirrored(scene: Scene, node: SceneNode): boolean {
  const byId = new Map(scene.nodes.map((item) => [item.id, item]))
  let negative = false
  let cursor: SceneNode | undefined = node
  let guard = 0
  while (cursor && guard < 256) {
    const scale = cursor.transform.scale
    if (scale[0] * scale[1] * scale[2] < 0) negative = !negative
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
    guard += 1
  }
  return negative
}

function materialBlocksInstancing(scene: Scene, materialId: string | null): boolean {
  if (!materialId) return false
  const material = scene.materials[materialId]
  if (!material) return false
  if ((material.opacity ?? 1) < 1) return true
  if (material.alphaMap) return true
  if (hasPhysicalMaterialParams(material)) return true
  return false
}

/**
 * 规划编辑器自动实例化。调用方负责：
 * - 仅在被排除的节点不再渲染普通 Mesh 时才应用（否则会重复绘制）；
 * - 选中集合变化时重新规划，让选中节点回到普通 Mesh。
 */
export function planEditorInstancing(
  scene: Scene,
  options: EditorInstancingOptions = {},
): EditorInstancingPlan {
  const selected = options.selectedIds ?? new Set<string>()
  const editing = options.editingNodeId ?? null
  const minInstances = Math.max(2, options.minInstances ?? 2)
  const preview = options.preview !== false
  const operandIds = collectModifierOperandIds(scene.nodes)

  let skippedCount = 0
  const candidates = new Map<string, EditorInstanceGroup>()

  for (const node of scene.nodes) {
    if (node.type !== 'mesh') continue
    const mesh = node as unknown as MeshSceneNodeV3
    const excluded =
      selected.has(node.id) ||
      editing === node.id ||
      operandIds.has(node.id) ||
      !isNodeVisibleWithCollections(node, scene.collections) ||
      isModelGeometry(node.geometry) ||
      (mesh.modifiers?.length ?? 0) > 0 ||
      readMotionConfig(node) !== null ||
      readAutoDoorConfig(node) !== null ||
      readExplodeConfig(node) !== null ||
      hasAncestorMotion(scene, node) ||
      isMirrored(scene, node) ||
      materialBlocksInstancing(scene, node.materialId)

    if (excluded) {
      skippedCount += 1
      continue
    }

    const geometryKey = geometryCacheKey(node.geometry, { preview })
    const key = `${geometryKey}|${node.materialId ?? '__default__'}|${node.castShadow ? 1 : 0}${node.receiveShadow ? 1 : 0}`
    const group = candidates.get(key)
    if (group) group.nodeIds.push(node.id)
    else {
      candidates.set(key, {
        key,
        geometryKey,
        materialId: node.materialId,
        castShadow: node.castShadow,
        receiveShadow: node.receiveShadow,
        nodeIds: [node.id],
      })
    }
  }

  const groups: EditorInstanceGroup[] = []
  let singleCount = 0
  for (const group of candidates.values()) {
    if (group.nodeIds.length < minInstances) {
      singleCount += group.nodeIds.length
      continue
    }
    groups.push(group)
  }

  return {
    groups,
    instancedNodeIds: groups.flatMap((group) => group.nodeIds),
    singleCount,
    skippedCount,
  }
}

export interface DrawCallEstimate {
  meshes: number
  /** 应用实例化后的 draw call 估算（每个实例组 1 次）。 */
  drawCalls: number
  /** 未应用实例化时的 draw call 估算（每个 mesh 1 次）。 */
  baseline: number
  instancedGroups: number
  instancedMeshes: number
}

export function estimateDrawCalls(scene: Scene, plan: EditorInstancingPlan): DrawCallEstimate {
  const meshes = scene.nodes.filter(
    (node) => node.type === 'mesh' && isNodeVisibleWithCollections(node, scene.collections),
  ).length
  const instancedMeshes = plan.instancedNodeIds.length
  const instancedGroups = plan.groups.length
  return {
    meshes,
    baseline: meshes,
    drawCalls: Math.max(0, meshes - instancedMeshes + instancedGroups),
    instancedGroups,
    instancedMeshes,
  }
}

/** 可参与 LOD 预览的程序化曲面节点 id（与 M3 的 LOD 规则一致）。 */
export function lodEligibleNodeIds(scene: Scene): string[] {
  return scene.nodes
    .filter(
      (node) =>
        node.type === 'mesh' && !isModelGeometry(node.geometry) && isLodEligible(node.geometry),
    )
    .map((node) => node.id)
}
