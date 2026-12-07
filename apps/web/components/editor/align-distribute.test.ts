import {
  createDefaultScene,
  createIdentityTransform,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import {
  alignBoxes,
  alignSelectionTransforms,
  buildWorldMatrices,
  distributeBoxes,
  selectionBoxes,
  type BoxEntry,
} from './align-distribute'

const box = (
  id: string,
  min: [number, number, number],
  max: [number, number, number],
): BoxEntry => ({ id, min, max })

function groupNode(
  id: string,
  parentId: string | null,
  position: [number, number, number],
  rotation: [number, number, number, number] = [0, 0, 0, 1],
): SceneNode {
  return {
    id,
    type: 'group',
    name: id,
    parentId,
    transform: { ...createIdentityTransform(position), rotation },
    visible: true,
    locked: false,
  }
}

function meshNode(
  id: string,
  parentId: string | null,
  position: [number, number, number],
  size: [number, number, number],
): SceneNode {
  const [width, height, depth] = size
  return {
    id,
    type: 'mesh',
    name: id,
    parentId,
    transform: createIdentityTransform(position),
    geometry: { kind: 'primitive', shape: 'box', params: { width, height, depth } },
    materialId: null,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
  }
}

function sceneWith(nodes: SceneNode[]): Scene {
  const base = createDefaultScene({ projectType: 'interior' })
  return { ...base, nodes: [...base.nodes, ...nodes] }
}

describe('alignBoxes', () => {
  const entries = [box('a', [0, 0, 0], [2, 2, 2]), box('b', [5, 3, 1], [7, 5, 3])]

  it('left 把最小边对齐到整体最小边', () => {
    const deltas = alignBoxes(entries, 'x', 'min')
    expect(deltas.get('a')).toEqual([0, 0, 0])
    expect(deltas.get('b')).toEqual([-5, 0, 0])
  })

  it('right 把最大边对齐到整体最大边', () => {
    const deltas = alignBoxes(entries, 'x', 'max')
    expect(deltas.get('a')).toEqual([5, 0, 0])
    expect(deltas.get('b')).toEqual([0, 0, 0])
  })

  it('top 按 Y 轴最大边对齐，只改目标轴', () => {
    const deltas = alignBoxes(entries, 'y', 'max')
    expect(deltas.get('a')).toEqual([0, 3, 0])
    expect(deltas.get('b')).toEqual([0, 0, 0])
  })

  it('少于两项时返回空 Map', () => {
    expect(alignBoxes([entries[0]], 'x', 'min').size).toBe(0)
  })
})

describe('distributeBoxes', () => {
  it('首尾不动，中间按中心等距', () => {
    const entries = [
      box('a', [0, 0, 0], [2, 2, 2]), // center 1
      box('b', [4, 0, 0], [8, 2, 2]), // center 6
      box('c', [18, 0, 0], [22, 2, 2]), // center 20
    ]
    const deltas = distributeBoxes(entries, 'x')
    expect(deltas.get('a')).toEqual([0, 0, 0])
    expect(deltas.get('b')).toEqual([4.5, 0, 0])
    expect(deltas.get('c')).toEqual([0, 0, 0])
  })

  it('先按中心排序，输入顺序不影响结果', () => {
    const entries = [
      box('c', [18, 0, 0], [22, 2, 2]),
      box('a', [0, 0, 0], [2, 2, 2]),
      box('b', [4, 0, 0], [8, 2, 2]),
    ]
    expect(distributeBoxes(entries, 'x').get('b')).toEqual([4.5, 0, 0])
  })

  it('少于三项时没有可分布的内容', () => {
    const entries = [box('a', [0, 0, 0], [1, 1, 1]), box('b', [2, 0, 0], [3, 1, 1])]
    expect(distributeBoxes(entries, 'x').size).toBe(0)
  })
})

describe('嵌套节点的世界包围盒', () => {
  const groupId = 'n_testGroup01'
  const childA = 'n_testChildA1'
  const childB = 'n_testChildB1'
  const scene = sceneWith([
    groupNode(groupId, null, [10, 0, 0]),
    meshNode(childA, groupId, [0, 1, 0], [1, 1, 1]),
    meshNode(childB, groupId, [2, 1, 0], [1, 1, 1]),
  ])

  it('父链展开后每个节点都有世界矩阵', () => {
    // 回归：初始访问集合预置节点自身 id 会让所有非根节点被误判成环，
    // 世界矩阵缺失，组内子节点无法参与对齐。
    expect(buildWorldMatrices(scene).size).toBe(scene.nodes.length)
    expect(buildWorldMatrices(scene).has(childA)).toBe(true)
  })

  it('子节点包围盒叠加父级位移', () => {
    const boxes = selectionBoxes(scene, [childA, childB])
    expect(boxes).toHaveLength(2)
    const a = boxes.find((entry) => entry.id === childA)!
    expect(a.min.map((v) => +v.toFixed(3))).toEqual([9.5, 0.5, -0.5])
    expect(a.max.map((v) => +v.toFixed(3))).toEqual([10.5, 1.5, 0.5])
  })

  it('对齐组内子节点时把世界位移换算回本地坐标', () => {
    const out = alignSelectionTransforms(scene, [childA, childB], 'x', 'min')
    expect(out).toHaveLength(1)
    expect(out[0].id).toBe(childB)
    // 世界 x 由 12 移到 10，父级在 x=10，本地位置归零。
    expect(out[0].transform.position).toEqual([0, 1, 0])
  })

  it('父级带旋转时使用包含旋转的世界包围盒', () => {
    const quarterTurn = Math.SQRT1_2
    const rotated = sceneWith([
      groupNode(groupId, null, [0, 0, 0], [0, quarterTurn, 0, quarterTurn]),
      meshNode(childA, groupId, [0, 0, 0], [2, 1, 1]),
    ])
    const [entry] = selectionBoxes(rotated, [childA])
    // 绕 Y 转 90° 后宽度与进深互换。
    expect(entry.min[0]).toBeCloseTo(-0.5)
    expect(entry.max[0]).toBeCloseTo(0.5)
    expect(entry.min[2]).toBeCloseTo(-1)
    expect(entry.max[2]).toBeCloseTo(1)
  })
})
