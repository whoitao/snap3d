import {
  createDefaultScene,
  createIdentityTransform,
  getNode,
  isCollectionVisible,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { beforeEach, describe, expect, it } from 'vitest'

import { useEditorStore } from './editor-store'
import { resolveQualityTier } from './viewport-settings'

function mesh(id: string, materialId: string, name: string): SceneNode {
  return {
    id,
    type: 'mesh',
    name,
    parentId: null,
    transform: createIdentityTransform(),
    geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
    materialId,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
  }
}

function makeScene(): { scene: Scene; a: string; b: string } {
  const base = createDefaultScene({ projectType: 'interior' })
  const materialId = Object.keys(base.materials)[0]!
  const a = 'n_m4colbox001'
  const b = 'n_m4colbox002'
  return {
    scene: {
      ...base,
      nodes: [...base.nodes, mesh(a, materialId, '盒子 A'), mesh(b, materialId, '盒子 B')],
    },
    a,
    b,
  }
}

function state() {
  return useEditorStore.getState()
}

describe('M4-4 集合与批量改名（编辑器 store）', () => {
  beforeEach(() => {
    state().init(makeScene().scene)
  })

  it('新建集合、归类节点，并可按集合隐藏', () => {
    const id = state().addCollection('房间')
    expect(id).toMatch(/^col_/)

    state().assignNodesToCollection(['n_m4colbox001', 'n_m4colbox002'], id!)
    let current = state().scene!
    expect(current.nodes.find((node) => node.id === 'n_m4colbox001')?.collectionId).toBe(id)

    state().setCollectionVisible(id!, false)
    current = state().scene!
    expect(isCollectionVisible(current.collections, id)).toBe(false)

    // 撤销隐藏 → 恢复可见。
    state().undo()
    expect(isCollectionVisible(state().scene!.collections, id)).toBe(true)
  })

  it('集合重名自动去重，删除集合时成员回到未归类', () => {
    const id = state().addCollection('房间')!
    state().assignNodesToCollection(['n_m4colbox001'], id)

    const second = state().addCollection('房间')
    expect(second).toMatch(/^col_/)
    expect(state().scene!.collections?.find((item) => item.id === second)?.name).toBe('房间 2')

    expect(state().renameCollection(id, '客厅')).toBe(true)
    expect(state().renameCollection(id, '客厅')).toBe(true)
    expect(state().renameCollection(second!, '客厅')).toBe(false)

    state().removeCollection(id)
    const current = state().scene!
    expect(current.collections?.some((collection) => collection.id === id) ?? false).toBe(false)
    expect(
      current.nodes.find((node) => node.id === 'n_m4colbox001')?.collectionId ?? null,
    ).toBeNull()

    // 撤销删除：集合与归属一起恢复。
    state().undo()
    expect(state().scene!.collections?.some((collection) => collection.id === id)).toBe(true)
    expect(state().scene!.nodes.find((node) => node.id === 'n_m4colbox001')?.collectionId).toBe(id)
  })

  it('批量改名：前缀 + 序号，单条历史可撤销', () => {
    state().batchRenameNodes(['n_m4colbox001', 'n_m4colbox002'], {
      prefix: '桌腿_',
      startIndex: 1,
      pad: 3,
    })
    let current = state().scene!
    expect(getNode(current, 'n_m4colbox001')?.name).toBe('桌腿_001')
    expect(getNode(current, 'n_m4colbox002')?.name).toBe('桌腿_002')

    state().undo()
    current = state().scene!
    expect(getNode(current, 'n_m4colbox001')?.name).toBe('盒子 A')
  })
})

describe('M4-3 质量档选择', () => {
  it('auto 按设备能力建议，手动档位原样返回', () => {
    expect(resolveQualityTier('auto', { mobile: true })).toBe('medium')
    expect(resolveQualityTier('auto', { softwareRenderer: true })).toBe('low')
    expect(resolveQualityTier('high', { mobile: true })).toBe('high')
  })
})
