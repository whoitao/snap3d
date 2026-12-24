import {
  createDefaultScene,
  createIdentityTransform,
  type MeshSceneNodeV3,
  type SceneMaterial,
  type SceneV3,
} from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import { meshNeedsEvaluation } from './mesh-evaluation'

function meshNode(overrides: Partial<MeshSceneNodeV3> = {}): MeshSceneNodeV3 {
  return {
    id: 'n_mesh',
    type: 'mesh',
    name: 'mesh',
    parentId: null,
    transform: createIdentityTransform(),
    geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
    materialId: null,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
    ...overrides,
  } as MeshSceneNodeV3
}

describe('meshNeedsEvaluation', () => {
  it('普通 uv 网格不需要求值', () => {
    const scene = createDefaultScene({ projectType: 'interior' }) as unknown as SceneV3
    expect(meshNeedsEvaluation(meshNode(), scene)).toBe(false)
  })

  it('修改器、材质槽、面槽与非 uv 投影都需要进入求值', () => {
    const base = createDefaultScene({ projectType: 'interior' })
    const materialId = Object.keys(base.materials)[0]!
    const material = base.materials[materialId] as SceneMaterial
    const scene = {
      ...base,
      materials: {
        ...base.materials,
        [materialId]: { ...material, projection: 'box' as const },
      },
    } as unknown as SceneV3

    expect(
      meshNeedsEvaluation(
        meshNode({
          modifiers: [
            {
              id: 'mod_clip',
              type: 'clip',
              enabled: true,
              keep: 'inside',
              operandNodeId: 'n_operand',
            },
          ],
        }),
        scene,
      ),
    ).toBe(true)
    expect(meshNeedsEvaluation(meshNode({ materialSlots: [materialId] }), scene)).toBe(true)
    expect(meshNeedsEvaluation(meshNode({ faceSlots: [0] }), scene)).toBe(true)
    expect(meshNeedsEvaluation(meshNode({ materialId }), scene)).toBe(true)
  })
})
