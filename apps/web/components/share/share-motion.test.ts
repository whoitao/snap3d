import { createIdentityTransform, type SceneNode } from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import { planShareMotion } from './share-motion'

function groupNode(
  id: string,
  parentId: string | null,
  motion = false,
  explode = false,
): SceneNode {
  return {
    id,
    type: 'group',
    name: id,
    parentId,
    transform: createIdentityTransform(),
    visible: true,
    locked: false,
    ...(motion ? { motion: { type: 'spin' as const, axis: 'y' as const, rpm: 30 } } : {}),
    ...(explode ? { explode: { mode: 'radial' as const } } : {}),
  } as SceneNode
}

function meshNode(id: string, parentId: string | null, motion = false, explode = false): SceneNode {
  return {
    id,
    type: 'mesh',
    name: id,
    parentId,
    transform: createIdentityTransform(),
    geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
    materialId: null,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
    ...(motion ? { motion: { type: 'spin' as const, axis: 'y' as const, rpm: 30 } } : {}),
    ...(explode ? { explode: { mode: 'radial' as const } } : {}),
  } as SceneNode
}

describe('planShareMotion', () => {
  it('父节点动效覆盖整棵子树，并作为静态合批排除集合', () => {
    const plan = planShareMotion(
      [
        groupNode('n_root', null, true),
        meshNode('n_a', 'n_root'),
        groupNode('n_sub', 'n_root'),
        meshNode('n_b', 'n_sub'),
      ],
      new Set(),
    )
    expect([...plan.rootIds]).toEqual(['n_root'])
    expect([...plan.excludedMeshIds].sort()).toEqual(['n_a', 'n_b'])
    expect([...plan.renderMeshIds].sort()).toEqual(['n_a', 'n_b'])
    expect([...plan.walkExcludeMeshIds].sort()).toEqual(['n_a', 'n_b'])
  })

  it('子节点动效只标记自己这一支', () => {
    const plan = planShareMotion(
      [
        groupNode('n_root', null),
        meshNode('n_static', 'n_root'),
        meshNode('n_spin', 'n_root', true),
      ],
      new Set(),
    )
    expect([...plan.rootIds]).toEqual(['n_spin'])
    expect([...plan.excludedMeshIds]).toEqual(['n_spin'])
  })

  it('自动门优先：门扇不交给动效层渲染，但仍退出静态合批', () => {
    const plan = planShareMotion(
      [groupNode('n_root', null, true), meshNode('n_door', 'n_root'), meshNode('n_gear', 'n_root')],
      new Set(['n_door']),
    )
    expect([...plan.renderMeshIds]).toEqual(['n_gear'])
    expect([...plan.excludedMeshIds].sort()).toEqual(['n_door', 'n_gear'])
  })

  it('拆解子树退出静态合批，但不从漫游碰撞中排除', () => {
    const plan = planShareMotion(
      [
        groupNode('n_root', null, false, true),
        meshNode('n_a', 'n_root'),
        groupNode('n_sub', 'n_root'),
        meshNode('n_b', 'n_sub'),
        meshNode('n_static', null),
      ],
      new Set(),
    )
    expect([...plan.renderMeshIds].sort()).toEqual(['n_a', 'n_b'])
    expect([...plan.excludedMeshIds].sort()).toEqual(['n_a', 'n_b'])
    expect(plan.walkExcludeMeshIds.size).toBe(0)
  })

  it('自动门在拆解子树中仍优先，且不参与漫游碰撞排除', () => {
    const plan = planShareMotion(
      [
        groupNode('n_root', null, false, true),
        meshNode('n_door', 'n_root'),
        meshNode('n_gear', 'n_root'),
      ],
      new Set(['n_door']),
    )
    expect([...plan.renderMeshIds]).toEqual(['n_gear'])
    expect([...plan.excludedMeshIds].sort()).toEqual(['n_door', 'n_gear'])
    expect(plan.walkExcludeMeshIds.size).toBe(0)
  })

  it('无动效场景返回空集合', () => {
    const plan = planShareMotion([groupNode('n_root', null), meshNode('n_a', 'n_root')], new Set())
    expect(plan.rootIds.size).toBe(0)
    expect(plan.renderMeshIds.size).toBe(0)
    expect(plan.excludedMeshIds.size).toBe(0)
    expect(plan.animatedMeshIds.size).toBe(0)
  })

  it('关键帧子树的网格退出静态合批，并交给动画运行时', () => {
    const plan = planShareMotion(
      [groupNode('n_root', null), meshNode('n_door', 'n_root'), meshNode('n_static', 'n_root')],
      new Set(),
      {
        duration: 5,
        loop: true,
        tracks: [
          {
            nodeId: 'n_root',
            property: 'rotation',
            keyframes: [
              { time: 0, value: [0, 0, 0, 1] },
              { time: 2, value: [0, 0.3826834, 0, 0.9238795] },
            ],
          },
        ],
      },
    )
    expect([...plan.animatedMeshIds].sort()).toEqual(['n_door', 'n_static'])
    expect([...plan.excludedMeshIds].sort()).toEqual(['n_door', 'n_static'])
    expect([...plan.renderMeshIds].sort()).toEqual(['n_door', 'n_static'])
    expect([...plan.walkExcludeMeshIds].sort()).toEqual(['n_door', 'n_static'])
    expect(plan.rootIds.size).toBe(0)
  })
})
