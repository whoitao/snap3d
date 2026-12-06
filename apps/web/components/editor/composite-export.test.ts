import { describe, expect, it } from 'vitest'
import { createDefaultScene, createSceneId, type Scene, type SceneNode } from '@snap3d/scene'
import { buildCompositeAsset } from './composite-export'

const MODEL_ID = '0f9c2b8e-3a51-4d7e-9b62-1c4d8e5f7a90'

function sceneWithModelNode(): { scene: Scene; rootId: string } {
  const scene = createDefaultScene({ projectType: 'industrial' })
  const rootId = createSceneId('n')
  const node = {
    id: rootId,
    type: 'mesh',
    name: 'model',
    parentId: null,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
    geometry: { kind: 'model', modelId: MODEL_ID, meshKey: 'body' },
    materialId: null,
    castShadow: true,
    receiveShadow: true,
  } satisfies SceneNode
  scene.nodes.push(node)
  return { scene, rootId }
}

describe('buildCompositeAsset model scope', () => {
  it('rejects nodes that reference project-private models', () => {
    const { scene, rootId } = sceneWithModelNode()
    const result = buildCompositeAsset(scene, rootId, {
      resolveModelScope: () => 'project',
    })
    expect(result).toEqual({ ok: false, reason: 'project-model' })
  })

  it('allows asset-scoped models', () => {
    const { scene, rootId } = sceneWithModelNode()
    const result = buildCompositeAsset(scene, rootId, {
      resolveModelScope: () => 'asset',
    })
    expect(result.ok).toBe(true)
  })
})
