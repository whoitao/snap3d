import {
  createDefaultScene,
  createIdentityTransform,
  DEFAULT_SCENE_V3_PRESENTATION,
  type MeshSceneNode,
  type Scene,
} from '@snap3d/scene'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { normalizeDraftForRuntime } from './normalize-draft'

const fallback = createDefaultScene({ projectType: 'generic' })

function draftWith(geometry: MeshSceneNode['geometry']): Scene {
  const scene = createDefaultScene({ projectType: 'generic' })
  scene.nodes.push({
    id: 'n_repairprobe01',
    type: 'mesh',
    name: 'repair probe',
    parentId: null,
    transform: createIdentityTransform(),
    geometry,
    materialId: 'mat_default0000',
    castShadow: true,
    receiveShadow: true,
    visible: true,
    locked: false,
  })
  return scene
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('本地 v2 草稿的运行时归一化', () => {
  it('含 v3 程序化几何时先合成 v3，不触发 v2 修复失败', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const draft = draftWith({
      kind: 'procedural',
      shape: 'surfaceOfRevolution',
      profile: 'vase',
      params: { radius: 0.5, height: 1, radialSegments: 32, heightSegments: 16 },
    })

    const runtime = normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    expect(runtime.v3).toBe(true)
    expect(runtime.scene.nodes).toHaveLength(2)
    expect(runtime.scene.nodes.some((node) => node.id === 'n_repairprobe01')).toBe(true)
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('含 v3 model 几何时保留节点而不是回落到默认场景', () => {
    const draft = draftWith({
      kind: 'model',
      modelId: '123e4567-e89b-12d3-a456-426614174000',
      meshKey: 'mesh_0',
    })

    const runtime = normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    expect(runtime.v3).toBe(true)
    expect(runtime.scene.nodes).toHaveLength(2)
    expect(runtime.scene.nodes.some((node) => node.id === 'n_repairprobe01')).toBe(true)
  })

  it('纯 v2 primitive 草稿仍走原 v2 路径', () => {
    const draft = draftWith({
      kind: 'primitive',
      shape: 'box',
      params: { width: 1, height: 1, depth: 1 },
    })

    const runtime = normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    expect(runtime.v3).toBe(false)
    expect(runtime.scene.nodes).toHaveLength(2)
  })
})
