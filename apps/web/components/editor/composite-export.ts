import {
  compositeGeometrySchema,
  type CompositeGeometry,
  type CompositeNode,
  type CompositeNodeMaterial,
  type ModelGeometry,
  type PrimitiveGeometry,
  type ProceduralGeometry,
} from '@snap3d/shared'
import { createSceneId, type Scene, type SceneMaterial, type SceneNode } from '@snap3d/scene'

export type CompositeExportResult =
  | { ok: true; json: string }
  | { ok: false; reason: 'unsupported' | 'too-large' | 'invalid' | 'project-model' }

export interface CompositeExportOptions {
  /** 查询模型归属；项目私有模型（project_models）不能写进公共素材。 */
  resolveModelScope?: (modelId: string) => 'project' | 'asset' | null
}

const MAX_NODES = 200

const round = (value: number, digits = 4) => Number(value.toFixed(digits))

/** 材质快照内嵌进素材，去掉了只在本项目有意义的 sourceMaterialId。 */
function toMaterialSnapshot(
  material: SceneMaterial | undefined,
): CompositeNodeMaterial | undefined {
  if (!material) return undefined
  const snapshot = { ...material }
  delete (snapshot as { sourceMaterialId?: unknown }).sourceMaterialId
  return snapshot
}

/** 先序收集 rootId 及其全部后代，保持场景节点原顺序。 */
function collectSubtree(scene: Scene, rootId: string): SceneNode[] | null {
  const root = scene.nodes.find((node) => node.id === rootId)
  if (!root) return null

  const ordered: SceneNode[] = [root]
  const queue: string[] = [root.id]
  while (queue.length > 0) {
    const parentId = queue.shift()!
    for (const node of scene.nodes) {
      if (node.parentId === parentId) {
        ordered.push(node)
        queue.push(node.id)
      }
    }
  }
  return ordered
}

/**
 * 把场景中的一棵子树转换为后台「组合节点 JSON」。
 * 组合素材统一按米存储，跨项目类型复用无需换算；根节点位置归零，其余保留局部变换。
 */
export function buildCompositeAsset(
  scene: Scene,
  rootId: string,
  options: CompositeExportOptions = {},
): CompositeExportResult {
  const subtree = collectSubtree(scene, rootId)
  if (!subtree) return { ok: false, reason: 'invalid' }
  if (subtree.length > MAX_NODES) return { ok: false, reason: 'too-large' }
  if (
    subtree.some(
      (node) =>
        node.type === 'mesh' &&
        node.geometry.kind === 'model' &&
        options.resolveModelScope?.(node.geometry.modelId) === 'project',
    )
  ) {
    return { ok: false, reason: 'project-model' }
  }
  if (
    subtree.some(
      (node) =>
        node.type === 'light' ||
        node.type === 'camera' ||
        (node.type === 'mesh' &&
          node.geometry.kind !== 'primitive' &&
          node.geometry.kind !== 'procedural' &&
          node.geometry.kind !== 'model'),
    )
  ) {
    return { ok: false, reason: 'unsupported' }
  }

  const idMap = new Map(subtree.map((node) => [node.id, createSceneId('n')]))

  const nodes: CompositeNode[] = subtree.map((node) => {
    const isRoot = node.id === rootId
    const position = (
      isRoot ? [0, 0, 0] : node.transform.position.map((value) => round(value))
    ) as [number, number, number]

    const base = {
      id: idMap.get(node.id)!,
      name: node.name.trim().slice(0, 120) || 'node',
      parentId: isRoot ? null : (idMap.get(node.parentId ?? '') ?? null),
      transform: {
        position,
        rotation: node.transform.rotation.map((value) => round(value, 6)) as [
          number,
          number,
          number,
          number,
        ],
        scale: node.transform.scale.map((value) => round(value)) as [number, number, number],
      },
      visible: node.visible,
    }

    if (node.type === 'mesh') {
      const geometry = node.geometry
      const material = toMaterialSnapshot(
        node.materialId ? scene.materials[node.materialId] : undefined,
      )

      if (geometry.kind === 'primitive' || geometry.kind === 'procedural') {
        const params = Object.fromEntries(
          Object.entries(geometry.params).map(([key, value]) => [
            key,
            typeof value === 'number' ? round(value) : value,
          ]),
        )
        const serialized =
          geometry.kind === 'primitive'
            ? ({ ...geometry, params } as PrimitiveGeometry)
            : ({ ...geometry, params } as ProceduralGeometry)
        return {
          ...base,
          type: 'mesh',
          geometry: serialized,
          material,
          castShadow: node.castShadow,
          receiveShadow: node.receiveShadow,
        }
      }

      return {
        ...base,
        type: 'mesh',
        geometry: geometry as ModelGeometry,
        material,
        castShadow: node.castShadow,
        receiveShadow: node.receiveShadow,
      }
    }

    return { ...base, type: 'group', castShadow: true, receiveShadow: true }
  })

  const geometry: CompositeGeometry = { kind: 'composite', nodes }
  const parsed = compositeGeometrySchema.safeParse(geometry)
  if (!parsed.success) return { ok: false, reason: 'invalid' }

  return { ok: true, json: JSON.stringify(parsed.data, null, 2) }
}

/** 写剪贴板；非安全上下文回退到 execCommand。 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 继续尝试回退方案
    }
  }

  if (typeof document === 'undefined') return false

  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '0'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(area)
    return copied
  } catch {
    return false
  }
}
