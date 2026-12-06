import type { PublicAssetPreset } from '@snap3d/shared'
import {
  createTemplateScene,
  type DefaultCameraInput,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'

import { instantiateAsset } from '@/components/editor/scene-factory'

/** 室内默认项目里用素材库中的组合家具替换模板自带的简易沙发与茶几。 */
const INTERIOR_ASSET_KEYS = {
  sofa: 'interior.furniture.sofa',
  table: 'interior.furniture.table',
} as const

const TEMPLATE_SOFA_ID = 'n_sofa0000001'
const TEMPLATE_TABLE_ID = 'n_coffeeTbl01'

interface BuildStarterSceneOptions {
  camera?: DefaultCameraInput
  assets?: PublicAssetPreset[]
  unitScale?: number
  /** C1.5：后台模板表返回的 scene；缺省时回退代码内置模板。 */
  templateScene?: Record<string, unknown> | null
}

function collectSubtreeIds(nodes: SceneNode[], rootId: string): Set<string> {
  const ids = new Set<string>([rootId])
  let changed = true
  while (changed) {
    changed = false
    for (const node of nodes) {
      if (node.parentId && ids.has(node.parentId) && !ids.has(node.id)) {
        ids.add(node.id)
        changed = true
      }
    }
  }
  return ids
}

export function buildStarterScene(code: string, options: BuildStarterSceneOptions = {}): Scene {
  // 读表模板优先：后台已按 v2/v3 校验，直接作为起点。
  const scene = options.templateScene
    ? (options.templateScene as unknown as Scene)
    : createTemplateScene(code, { camera: options.camera })

  if (code !== 'interior' || !options.assets?.length) return scene

  // 模板表里的客厅仍带内置简易家具（沙发/茶几节点）时，同样换成素材库组合家具；
  // 后台若已自定义这两件家具（节点被删改），则尊重模板内容不动。
  if (
    !scene.nodes.some((node) => node.id === TEMPLATE_SOFA_ID) ||
    !scene.nodes.some((node) => node.id === TEMPLATE_TABLE_ID)
  ) {
    return scene
  }

  const sofa = options.assets.find((asset) => asset.key === INTERIOR_ASSET_KEYS.sofa)
  const table = options.assets.find((asset) => asset.key === INTERIOR_ASSET_KEYS.table)
  if (!sofa || !table) return scene

  const removed = collectSubtreeIds(scene.nodes, TEMPLATE_SOFA_ID)
  removed.add(TEMPLATE_TABLE_ID)

  const materials = { ...scene.materials }
  const unitScale = options.unitScale ?? 1

  const sofaInstance = instantiateAsset({
    asset: sofa,
    material: undefined,
    drop: [0, 0, -1],
    unitScale,
    ground: true,
  })
  // 素材默认靠背朝 +z，而茶几在沙发 +z 侧，需转身面对茶几、背靠后墙。
  const sofaRoot = sofaInstance.nodes.find((node) => node.id === sofaInstance.rootId)
  if (sofaRoot) {
    sofaRoot.transform = { ...sofaRoot.transform, rotation: [0, 1, 0, 0] }
  }

  const tableInstance = instantiateAsset({
    asset: table,
    material: undefined,
    drop: [0, 0, 0.65],
    unitScale,
    ground: true,
  })

  Object.assign(materials, sofaInstance.materials, tableInstance.materials)

  return {
    ...scene,
    materials,
    nodes: [
      ...scene.nodes.filter((node) => !removed.has(node.id)),
      ...sofaInstance.nodes,
      ...tableInstance.nodes,
    ],
  }
}
