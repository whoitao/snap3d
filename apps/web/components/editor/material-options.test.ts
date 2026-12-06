import type { Scene, SceneMaterial, SceneNode } from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import {
  buildSceneMaterialOptionSet,
  pinSceneMaterialOptions,
  sceneMaterialFingerprint,
  withMaterialThumbnails,
} from './material-options'

function material(name: string, sourceMaterialId: string | null, baseColor: string): SceneMaterial {
  return { name, sourceMaterialId, baseColor } as unknown as SceneMaterial
}

function mesh(id: string, materialId: string): SceneNode {
  return { id, type: 'mesh', materialId } as unknown as SceneNode
}

function scene(materials: Record<string, SceneMaterial>, nodes: SceneNode[]): Scene {
  return { materials, nodes } as unknown as Scene
}

const COUNT = '{count} 处'

describe('sceneMaterialFingerprint', () => {
  it('目录来源相同且参数相同视为同一指纹，名称变化不影响', () => {
    const left = material('橡木', 'source-1', '#aa0000')
    const right = material('橡木（改）', 'source-1', '#aa0000')
    expect(sceneMaterialFingerprint(left)).toBe(sceneMaterialFingerprint(right))
  })

  it('内嵌材质没有目录来源时名称参与指纹', () => {
    const left = material('深色金属', null, '#111111')
    const right = material('青砖墙', null, '#111111')
    expect(sceneMaterialFingerprint(left)).not.toBe(sceneMaterialFingerprint(right))
  })
})

describe('buildSceneMaterialOptionSet', () => {
  it('只列节点引用材质，并按指纹合并、统计节点引用次数', () => {
    const sceneValue = scene(
      {
        mat_a: material('橡木', 'source-1', '#aa0000'),
        mat_b: material('橡木', 'source-1', '#aa0000'),
        mat_unused: material('未使用', 'source-2', '#00aa00'),
      },
      [mesh('n1', 'mat_a'), mesh('n2', 'mat_a'), mesh('n3', 'mat_b')],
    )

    const result = buildSceneMaterialOptionSet(sceneValue, COUNT)
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({
      id: 'mat_a',
      option: { value: 'mat_a', label: '橡木 · 3 处' },
    })
    expect(result.usageById.get('mat_a')).toBe(3)
    expect(result.usageById.get('mat_b')).toBe(3)
    expect(result.usageById.has('mat_unused')).toBe(false)
  })

  it('隐藏节点仍算引用，保持选中值和恢复显示不丢', () => {
    const sceneValue = scene({ mat_hidden: material('隐藏材质', 'source-hidden', '#123456') }, [
      { ...mesh('n1', 'mat_hidden'), visible: false } as SceneNode,
    ])

    const result = buildSceneMaterialOptionSet(sceneValue, COUNT)
    expect(result.entries.map((entry) => entry.id)).toEqual(['mat_hidden'])
  })

  it('内嵌材质同名同参数合并，不同名保持独立', () => {
    const sceneValue = scene(
      {
        mat_a: material('深色金属', null, '#111111'),
        mat_b: material('深色金属', null, '#111111'),
        mat_c: material('青砖墙', null, '#111111'),
      },
      [mesh('n1', 'mat_a'), mesh('n2', 'mat_b'), mesh('n3', 'mat_c')],
    )

    const result = buildSceneMaterialOptionSet(sceneValue, COUNT)
    expect(result.entries.map((entry) => entry.id)).toEqual(['mat_a', 'mat_c'])
    expect(result.entries.map((entry) => entry.option.label)).toEqual(['深色金属 · 2 处', '青砖墙'])
  })
})

describe('pinSceneMaterialOptions', () => {
  it('当前值被同指纹去重时，用真实 ID 顶到最上方且不重复出现代表项', () => {
    const sceneValue = scene(
      {
        mat_a: material('胡桃木', 'source-1', '#aa0000'),
        mat_b: material('胡桃木', 'source-1', '#aa0000'),
      },
      [mesh('n1', 'mat_a'), mesh('n2', 'mat_b')],
    )
    const set = buildSceneMaterialOptionSet(sceneValue, COUNT)
    const options = pinSceneMaterialOptions(sceneValue, set, ['mat_b'], '默认材质', COUNT)

    expect(options).toHaveLength(2)
    expect(options[0]).toEqual({ value: '', label: '默认材质' })
    expect(options[1]).toEqual({ value: 'mat_b', label: '胡桃木 · 2 处' })
  })

  it('当前材质未被引用时也钉住，撤销后仍能显示选中值', () => {
    const sceneValue = scene(
      {
        mat_a: material('橡木', 'source-1', '#aa0000'),
        mat_orphan: material('透明玻璃', 'source-2', '#aaddff'),
      },
      [mesh('n1', 'mat_a')],
    )
    const set = buildSceneMaterialOptionSet(sceneValue, COUNT)
    const options = pinSceneMaterialOptions(sceneValue, set, ['mat_orphan'], '默认材质', COUNT)

    expect(options.map((option) => option.value)).toEqual(['', 'mat_orphan', 'mat_a'])
    expect(options[1]).toEqual({ value: 'mat_orphan', label: '透明玻璃' })
  })

  it('多选混用时保留“多个值”占位，并钉住各选中材质', () => {
    const sceneValue = scene(
      {
        mat_a: material('橡木', 'source-1', '#aa0000'),
        mat_b: material('大理石', 'source-2', '#cccccc'),
      },
      [mesh('n1', 'mat_a'), mesh('n2', 'mat_b')],
    )
    const set = buildSceneMaterialOptionSet(sceneValue, COUNT)
    const options = pinSceneMaterialOptions(sceneValue, set, ['mat_a', 'mat_b'], '多个值', COUNT)

    expect(options.map((option) => option.label)).toEqual(['多个值', '橡木', '大理石'])
  })
})

describe('withMaterialThumbnails', () => {
  it('按 sourceMaterialId 给选项补缩略图预览，占位项与缺失图保持原样', () => {
    const sceneValue = scene(
      {
        mat_a: material('橡木', 'source-1', '#aa0000'),
        mat_b: material('内嵌', null, '#111111'),
      },
      [mesh('n1', 'mat_a'), mesh('n2', 'mat_b')],
    )
    const options = [
      { value: '', label: '默认材质' },
      { value: 'mat_a', label: '橡木' },
      { value: 'mat_b', label: '内嵌' },
    ]
    const result = withMaterialThumbnails(
      sceneValue,
      new Map([['source-1', 'https://cdn.example/wood.webp']]),
      options,
    )

    expect(result[0]).toEqual({ value: '', label: '默认材质' })
    expect(result[1]).toEqual({
      value: 'mat_a',
      label: '橡木',
      preview: 'url("https://cdn.example/wood.webp") center / cover no-repeat',
    })
    expect(result[2]).toEqual({ value: 'mat_b', label: '内嵌' })
  })
})
