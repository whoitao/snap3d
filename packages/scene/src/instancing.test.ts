import { describe, expect, it } from 'vitest'

import { planStaticRender, type StaticMeshPlanInput } from './instancing'
import type { MeshSceneNode } from './schema'

function meshNode(
  id: string,
  overrides: Partial<Pick<MeshSceneNode, 'materialId' | 'castShadow' | 'receiveShadow'>> = {},
): MeshSceneNode {
  return {
    id,
    type: 'mesh',
    name: id,
    parentId: null,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
    materialId: null,
    visible: true,
    locked: false,
    castShadow: true,
    receiveShadow: true,
    ...overrides,
  }
}

function item(
  id: string,
  geometryKey: string | null,
  overrides: Partial<StaticMeshPlanInput> = {},
): StaticMeshPlanInput {
  return {
    node: meshNode(id),
    geometryKey,
    transparent: false,
    batchable: true,
    ...overrides,
  }
}

describe('planStaticRender', () => {
  it('重复几何进入 InstancedMesh，单件留作普通 mesh', () => {
    const plan = planStaticRender([
      item('a', 'full:box|mat'),
      item('b', 'full:box|mat'),
      item('c', 'full:sphere|mat'),
    ])

    expect(plan.instanced).toHaveLength(1)
    expect(plan.instanced[0].items.map((entry) => entry.node.id)).toEqual(['a', 'b'])
    expect(plan.singles.map((entry) => entry.node.id)).toEqual(['c'])
    expect(plan.batches).toHaveLength(0)
  })

  it('材质与阴影标志不同则分组不同', () => {
    const plan = planStaticRender([
      item('a', 'full:box', { node: meshNode('a', { materialId: 'm1' }) }),
      item('b', 'full:box', { node: meshNode('b', { materialId: 'm2' }) }),
      item('c', 'full:box', { node: meshNode('c', { materialId: 'm1', castShadow: false }) }),
      item('d', 'full:box', { node: meshNode('d', { materialId: 'm1' }) }),
    ])

    // m1/投影 2 件进实例化；m2 与 m1/不投影只有 1 件 → 进合批（不足 2 → 单件）。
    expect(plan.instanced).toHaveLength(1)
    expect(plan.instanced[0].materialId).toBe('m1')
    expect(plan.instanced[0].items.map((entry) => entry.node.id)).toEqual(['a', 'd'])
    expect(plan.batches).toHaveLength(0)
    expect(plan.singles.map((entry) => entry.node.id).sort()).toEqual(['b', 'c'])
  })

  it('透明、不可批处理、缺几何 key 的对象不进实例化/合批', () => {
    const plan = planStaticRender([
      item('t', 'full:box', { transparent: true }),
      item('t2', 'full:box', { transparent: true }),
      item('x', 'full:box', { batchable: false }),
      item('y', 'full:box', { batchable: false }),
      item('m', null),
      item('m2', null),
    ])

    expect(plan.instanced).toHaveLength(0)
    expect(plan.batches).toHaveLength(0)
    expect(plan.singles).toHaveLength(6)
  })

  it('不同几何但同材质按材质静态合批', () => {
    const plan = planStaticRender([
      item('a', 'full:box', { node: meshNode('a', { materialId: 'm1' }) }),
      item('b', 'full:sphere', { node: meshNode('b', { materialId: 'm1' }) }),
      item('c', 'full:cylinder', { node: meshNode('c', { materialId: 'm1' }) }),
    ])

    expect(plan.instanced).toHaveLength(0)
    expect(plan.batches).toHaveLength(1)
    expect(plan.batches[0].items.map((entry) => entry.node.id)).toEqual(['a', 'b', 'c'])
    expect(plan.batches[0].materialId).toBe('m1')
  })

  it('优先实例化：已进实例化的对象不再进合批', () => {
    const plan = planStaticRender([
      item('a', 'full:box', { node: meshNode('a', { materialId: 'm1' }) }),
      item('b', 'full:box', { node: meshNode('b', { materialId: 'm1' }) }),
      item('c', 'full:sphere', { node: meshNode('c', { materialId: 'm1' }) }),
      item('d', 'full:cylinder', { node: meshNode('d', { materialId: 'm1' }) }),
    ])

    expect(plan.instanced).toHaveLength(1)
    expect(plan.instanced[0].items).toHaveLength(2)
    expect(plan.batches).toHaveLength(1)
    expect(plan.batches[0].items.map((entry) => entry.node.id)).toEqual(['c', 'd'])
  })
})
