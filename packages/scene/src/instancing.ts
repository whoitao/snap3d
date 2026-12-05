import type { MeshSceneNode } from './schema'

/**
 * D13.3 / D13.4 分享页批处理规划（纯函数）。
 *
 * 分组只依赖几何 key、材质 id 与阴影标志：
 * - 重复的不透明网格优先进入 InstancedMesh；
 * - 剩余不透明网格按材质进入静态合批；
 * - 透明材质、导入模型、缺失模型、未知几何保持独立 mesh，避免排序/法线/贴图出错。
 *
 * 视觉或选择有风险时宁可回退普通路径：这里不处理 scene 树，只给出分组建议。
 */

export interface StaticMeshPlanInput {
  node: MeshSceneNode
  /** geometryCacheKey；null 表示不可批处理（模型缺失等）。 */
  geometryKey: string | null
  transparent: boolean
  /** 模型节点、负缩放等不适合合批的对象传 false。 */
  batchable: boolean
}

export interface InstancedMeshGroup {
  /** geometryKey + materialId + 阴影标志。 */
  key: string
  geometryKey: string
  materialId: string | null
  castShadow: boolean
  receiveShadow: boolean
  items: StaticMeshPlanInput[]
}

export interface StaticBatchGroup {
  key: string
  materialId: string | null
  castShadow: boolean
  receiveShadow: boolean
  items: StaticMeshPlanInput[]
}

export interface StaticRenderPlan {
  instanced: InstancedMeshGroup[]
  batches: StaticBatchGroup[]
  singles: StaticMeshPlanInput[]
}

function materialKey(materialId: string | null | undefined): string {
  return materialId ?? '__default__'
}

function shadowKey(item: StaticMeshPlanInput): string {
  return `${item.node.castShadow ? 1 : 0}${item.node.receiveShadow ? 1 : 0}`
}

export function planStaticRender(items: readonly StaticMeshPlanInput[]): StaticRenderPlan {
  const candidates = items.filter((item) => item.batchable && item.geometryKey)
  const singles = items.filter((item) => !item.batchable || !item.geometryKey)

  const instanceBuckets = new Map<string, InstancedMeshGroup>()
  for (const item of candidates) {
    if (item.transparent) continue
    const key = `${item.geometryKey}|${materialKey(item.node.materialId)}|${shadowKey(item)}`
    const group = instanceBuckets.get(key)
    if (group) {
      group.items.push(item)
    } else {
      instanceBuckets.set(key, {
        key,
        geometryKey: item.geometryKey!,
        materialId: item.node.materialId,
        castShadow: item.node.castShadow,
        receiveShadow: item.node.receiveShadow,
        items: [item],
      })
    }
  }

  const instanced: InstancedMeshGroup[] = []
  const instancedItems = new Set<StaticMeshPlanInput>()
  for (const group of instanceBuckets.values()) {
    if (group.items.length < 2) continue
    instanced.push(group)
    for (const item of group.items) instancedItems.add(item)
  }

  const batchBuckets = new Map<string, StaticBatchGroup>()
  for (const item of candidates) {
    if (instancedItems.has(item) || item.transparent) continue
    const key = `${materialKey(item.node.materialId)}|${shadowKey(item)}`
    const group = batchBuckets.get(key)
    if (group) {
      group.items.push(item)
    } else {
      batchBuckets.set(key, {
        key,
        materialId: item.node.materialId,
        castShadow: item.node.castShadow,
        receiveShadow: item.node.receiveShadow,
        items: [item],
      })
    }
  }

  const batches: StaticBatchGroup[] = []
  for (const group of batchBuckets.values()) {
    if (group.items.length >= 2) batches.push(group)
  }

  // 未进入实例化/合批的对象（含透明材质与单例）都必须回退普通 mesh，
  // 否则分享页会静默丢网格。
  const handled = new Set<StaticMeshPlanInput>(instancedItems)
  for (const group of batches) {
    for (const item of group.items) handled.add(item)
  }
  for (const item of candidates) {
    if (!handled.has(item)) singles.push(item)
  }

  return { instanced, batches, singles }
}
