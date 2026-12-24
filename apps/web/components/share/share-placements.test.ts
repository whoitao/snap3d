import {
  createDefaultScene,
  createIdentityTransform,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import { collectSharePlacements } from './share-placements'

function meshNode(id: string, overrides: Record<string, unknown> = {}): SceneNode {
  return {
    id,
    type: 'mesh',
    name: id,
    parentId: null,
    transform: createIdentityTransform(),
    geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
    materialId: null,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
    ...overrides,
  } as SceneNode
}

function sceneWith(nodes: SceneNode[]): Scene {
  const base = createDefaultScene({ projectType: 'interior' })
  return { ...base, nodes }
}

describe('collectSharePlacements', () => {
  it('裁剪操作数隐藏，目标网格退出静态合批走 ViewerMesh 求值', () => {
    const placements = collectSharePlacements(
      sceneWith([
        meshNode('n_clip_target', {
          modifiers: [
            {
              id: 'mod_clip',
              type: 'clip',
              enabled: true,
              keep: 'inside',
              operandNodeId: 'n_clip_operand',
            },
          ],
        }),
        meshNode('n_clip_operand'),
        meshNode('n_plain'),
      ]),
      false,
    )

    expect(placements.map((placement) => placement.item.node.id).sort()).toEqual([
      'n_clip_target',
      'n_plain',
    ])
    const target = placements.find((placement) => placement.item.node.id === 'n_clip_target')!
    expect(target.item.geometryKey).toBeNull()
    expect(target.item.batchable).toBe(false)
    const plain = placements.find((placement) => placement.item.node.id === 'n_plain')!
    expect(plain.item.geometryKey).not.toBeNull()
    expect(plain.item.batchable).toBe(true)
  })

  it('材质槽网格不进入静态合批，普通排除集合仍然生效', () => {
    const placements = collectSharePlacements(
      sceneWith([meshNode('n_slots', { materialSlots: ['mat_a'] }), meshNode('n_excluded')]),
      false,
      new Set(['n_excluded']),
    )

    expect(placements.map((placement) => placement.item.node.id)).toEqual(['n_slots'])
    expect(placements[0]!.item.geometryKey).toBeNull()
    expect(placements[0]!.item.batchable).toBe(false)
  })
})
