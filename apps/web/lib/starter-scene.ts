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
  const scene = createTemplateScene(code, { camera: options.camera })

  if (code !== 'interior' || !options.assets?.length) return scene

  const sofa = options.assets.find((asset) => asset.key === INTERIOR_ASSET_KEYS.sofa)
  const table = options.assets.find((asset) => asset.key === INTERIOR_ASSET_KEYS.table)
  if (!sofa || !table) return scene

  const removed = collectSubtreeIds(scene.nodes, TEMPLATE_SOFA_ID)
  removed.add(TEMPLATE_TABLE_ID)

  const materials = { ...scene.materials }
  const additions: SceneNode[] = []
  for (const [asset, drop] of [
    [sofa, [0, 0, -1]],
    [table, [0, 0, 0.65]],
  ] as const) {
    const instantiated = instantiateAsset({
      asset,
      material: undefined,
      drop: [...drop] as [number, number, number],
      unitScale: options.unitScale ?? 1,
      ground: true,
    })
    additions.push(...instantiated.nodes)
    Object.assign(materials, instantiated.materials)
  }

  return {
    ...scene,
    materials,
    nodes: [...scene.nodes.filter((node) => !removed.has(node.id)), ...additions],
  }
}
