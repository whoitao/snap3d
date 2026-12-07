import {
  createDefaultScene,
  createIdentityTransform,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import {
  collectSceneDoors,
  DEFAULT_DOOR_MOTION,
  doorSwingDirection,
  doorSwingMatrix,
  doorSwingSign,
  type DoorCluster,
} from './walk-doors'

function groupNode(id: string, name: string, parentId: string | null, visible = true): SceneNode {
  return {
    id,
    type: 'group',
    name,
    parentId,
    transform: createIdentityTransform(),
    visible,
    locked: false,
  }
}

function meshNode(
  id: string,
  name: string,
  parentId: string | null,
  position: [number, number, number],
  size: [number, number, number],
): SceneNode {
  const [width, height, depth] = size
  return {
    id,
    type: 'mesh',
    name,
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

function withAutoDoor(
  node: SceneNode,
  autoDoor: Partial<{
    hinge: 'min' | 'max'
    openAngleDeg: number
    openDistance: number
    closeDistance: number
    autoClose: boolean
  }> = {},
): SceneNode {
  return {
    ...node,
    autoDoor: {
      hinge: 'min',
      openAngleDeg: 90,
      openDistance: 2.2,
      closeDistance: 3.2,
      autoClose: true,
      ...autoDoor,
    },
  } as unknown as SceneNode
}

function sceneWith(nodes: SceneNode[]): Scene {
  const base = createDefaultScene({ projectType: 'interior' })
  return { ...base, nodes }
}

/** 与老家大门同构：两块 0.07×2.5×1.1 的门板 + 把手，组原点在世界原点。 */
function gateScene(options: { hideRight?: boolean } = {}): Scene {
  return sceneWith([
    groupNode('n_gate', '大门（西南角）', null),
    groupNode('g_left', '大门门扇（左）', 'n_gate'),
    groupNode('g_right', '大门门扇（右）', 'n_gate', !options.hideRight),
    meshNode('m_left', '门扇（左）', 'g_left', [-10, 1.37, 6.95], [0.07, 2.5, 1.1]),
    meshNode('h_left', '门把手（左）', 'g_left', [-10.04, 1.3, 7.27], [0.02, 0.05, 0.2]),
    meshNode('m_right', '门扇（右）', 'g_right', [-10, 1.37, 8.06], [0.07, 2.5, 1.1]),
    meshNode('h_right', '门把手（右）', 'g_right', [-10.04, 1.3, 7.74], [0.02, 0.05, 0.2]),
  ])
}

/** 组件门板：1 m 宽 × 2 m 高 × 0.06 m 厚，组位于 (2, 0, 3)。 */
function componentScene(
  options: {
    hinge?: 'min' | 'max'
    rotation?: [number, number, number, number]
    openDistance?: number
    closeDistance?: number
    autoClose?: boolean
  } = {},
): Scene {
  const group = withAutoDoor(
    {
      ...groupNode('g_door', '门板', null),
      transform: {
        ...createIdentityTransform([2, 0, 3]),
        rotation: options.rotation ?? [0, 0, 0, 1],
      },
    } as SceneNode,
    {
      hinge: options.hinge,
      openDistance: options.openDistance,
      closeDistance: options.closeDistance,
      autoClose: options.autoClose,
    },
  )
  return sceneWith([group, meshNode('m_panel', '门板', 'g_door', [0.5, 1, 0], [1, 2, 0.06])])
}

function clusterOf(scene: Scene): DoorCluster {
  const [cluster] = collectSceneDoors(scene).clusters
  expect(cluster).toBeDefined()
  return cluster
}

describe('collectSceneDoors · 名称约定（兼容老家）', () => {
  it('把同父级的两扇门配对成双开门', () => {
    const doors = collectSceneDoors(gateScene())
    expect(doors.clusters).toHaveLength(1)
    const [cluster] = doors.clusters
    expect(cluster.leaves).toHaveLength(2)
    expect(cluster.center[1]).toBeCloseTo(7.505)
    expect(cluster.motion).toEqual(DEFAULT_DOOR_MOTION)
    expect(doors.excludedMeshIds).toEqual(new Set(['m_left', 'h_left', 'm_right', 'h_right']))
  })

  it('铰链取远离合缝的外侧竖边，把手跟随门扇', () => {
    const cluster = clusterOf(gateScene())
    const left = cluster.leaves.find((leaf) => leaf.groupId === 'g_left')!
    const right = cluster.leaves.find((leaf) => leaf.groupId === 'g_right')!

    expect(left.hinge[2]).toBeCloseTo(6.4)
    expect(right.hinge[2]).toBeCloseTo(8.61)
    expect(left.freeDirection).toEqual([0, 1])
    expect(right.freeDirection).toEqual([0, -1])
    expect(left.meshIds).toEqual(['m_left', 'h_left'])
  })

  it('隐藏或孤立门扇不猜铰链', () => {
    expect(collectSceneDoors(gateScene({ hideRight: true })).clusters).toHaveLength(0)
    const single = sceneWith([
      groupNode('n_gate', '大门（西南角）', null),
      groupNode('g_left', '大门门扇（左）', 'n_gate'),
      meshNode('m_left', '门扇（左）', 'g_left', [-10, 1.37, 6.95], [0.07, 2.5, 1.1]),
    ])
    expect(collectSceneDoors(single).clusters).toHaveLength(0)
  })

  it('非门扇组不参与', () => {
    const scene = sceneWith([
      groupNode('g_door', '柜门', null),
      meshNode('m_door', '柜门板', 'g_door', [0, 1, 0], [0.05, 2, 1]),
    ])
    expect(collectSceneDoors(scene).clusters).toHaveLength(0)
  })
})

describe('collectSceneDoors · autoDoor 组件', () => {
  it('按门板较宽水平轴与铰链侧推导世界铰链', () => {
    const cluster = clusterOf(componentScene({ hinge: 'min' }))
    const [leaf] = cluster.leaves

    expect(cluster.id).toBe('door:g_door')
    expect(leaf.hinge[0]).toBeCloseTo(2)
    expect(leaf.hinge[2]).toBeCloseTo(3)
    expect(leaf.freeDirection[0]).toBeCloseTo(1)
    expect(leaf.freeDirection[1]).toBeCloseTo(0)
    expect(leaf.width).toBeCloseTo(1)
    expect(leaf.meshIds).toEqual(['m_panel'])
    expect(cluster.center[0]).toBeCloseTo(2.5)
    expect(cluster.center[1]).toBeCloseTo(3)
    expect(cluster.motion).toEqual(DEFAULT_DOOR_MOTION)
  })

  it('铰链换成另一端后自由边方向反转', () => {
    const cluster = clusterOf(componentScene({ hinge: 'max' }))
    const [leaf] = cluster.leaves
    expect(leaf.hinge[0]).toBeCloseTo(3)
    expect(leaf.freeDirection[0]).toBeCloseTo(-1)
  })

  it('组件节点旋转后世界铰链与自由边方向同步', () => {
    const half = Math.SQRT1_2
    const cluster = clusterOf(componentScene({ rotation: [0, half, 0, half] }))
    const [leaf] = cluster.leaves
    expect(leaf.hinge[0]).toBeCloseTo(2)
    expect(leaf.hinge[2]).toBeCloseTo(3)
    expect(leaf.freeDirection[0]).toBeCloseTo(0)
    expect(leaf.freeDirection[1]).toBeCloseTo(-1)
  })

  it('自定义触发距离、关闭距离与保持开启', () => {
    const cluster = clusterOf(
      componentScene({ openDistance: 1.5, closeDistance: 1.2, autoClose: false }),
    )
    expect(cluster.motion.openDistance).toBeCloseTo(1.5)
    // 关闭距离必须晚于触发距离。
    expect(cluster.motion.closeDistance).toBeCloseTo(1.7)
    expect(cluster.motion.autoClose).toBe(false)
  })

  it('组件直接挂在门板网格上', () => {
    const scene = sceneWith([
      withAutoDoor(meshNode('m_door', '门板', null, [4, 1, 2], [1.2, 2, 0.08]), {
        hinge: 'max',
      }),
    ])
    const cluster = clusterOf(scene)
    expect(cluster.id).toBe('door:m_door')
    expect(cluster.leaves[0].meshIds).toEqual(['m_door'])
    expect(cluster.leaves[0].hinge[0]).toBeCloseTo(4.6)
    expect(cluster.leaves[0].freeDirection[0]).toBeCloseTo(-1)
  })

  it('名称门组内含组件门板时整组让位，避免重复驱动同一网格', () => {
    const scene = sceneWith([
      groupNode('n_gate', '大门（西南角）', null),
      groupNode('g_left', '大门门扇（左）', 'n_gate'),
      groupNode('g_right', '大门门扇（右）', 'n_gate'),
      withAutoDoor(meshNode('m_left', '门扇（左）', 'g_left', [-10, 1.37, 6.95], [0.07, 2.5, 1.1])),
      meshNode('m_right', '门扇（右）', 'g_right', [-10, 1.37, 8.06], [0.07, 2.5, 1.1]),
    ])
    const doors = collectSceneDoors(scene)
    expect(doors.clusters).toHaveLength(1)
    expect(doors.clusters[0].id).toBe('door:m_left')
    expect(doors.excludedMeshIds).toEqual(new Set(['m_left']))
  })

  it('组件声明的门扇不再参与名称配对', () => {
    const scene = sceneWith([
      groupNode('n_gate', '大门（西南角）', null),
      withAutoDoor({
        ...groupNode('g_left', '大门门扇（左）', 'n_gate'),
      } as SceneNode),
      groupNode('g_right', '大门门扇（右）', 'n_gate'),
      meshNode('m_left', '门扇（左）', 'g_left', [-10, 1.37, 6.95], [0.07, 2.5, 1.1]),
      meshNode('m_right', '门扇（右）', 'g_right', [-10, 1.37, 8.06], [0.07, 2.5, 1.1]),
    ])
    const doors = collectSceneDoors(scene)
    expect(doors.clusters).toHaveLength(1)
    expect(doors.clusters[0].id).toBe('door:g_left')
    expect(doors.clusters[0].leaves).toHaveLength(1)
    expect(doors.excludedMeshIds).toEqual(new Set(['m_left']))
  })
})

describe('doorSwingDirection', () => {
  it('朝远离玩家的一侧开', () => {
    const cluster = clusterOf(gateScene())
    expect(doorSwingDirection(cluster, -12, 7.5)).toEqual([1, 0])
    expect(doorSwingDirection(cluster, -8, 7.5)).toEqual([-1, 0])
  })
})

describe('doorSwingMatrix', () => {
  it('绕铰链旋转 90°，自由边摆到门洞法线方向', () => {
    const cluster = clusterOf(gateScene())
    const left = cluster.leaves.find((leaf) => leaf.groupId === 'g_left')!
    const right = cluster.leaves.find((leaf) => leaf.groupId === 'g_right')!
    const direction = [1, 0] as const

    expect(doorSwingSign(left, direction)).toBe(1)
    expect(doorSwingSign(right, direction)).toBe(-1)

    const leftFree = new THREE.Vector3(left.hinge[0], 1, left.hinge[2] + left.width).applyMatrix4(
      doorSwingMatrix(left, direction, Math.PI / 2),
    )
    expect(leftFree.x).toBeCloseTo(left.hinge[0] + left.width)
    expect(leftFree.z).toBeCloseTo(left.hinge[2])

    const rightFree = new THREE.Vector3(
      right.hinge[0],
      1,
      right.hinge[2] - right.width,
    ).applyMatrix4(doorSwingMatrix(right, direction, Math.PI / 2))
    expect(rightFree.x).toBeCloseTo(right.hinge[0] + right.width)
    expect(rightFree.z).toBeCloseTo(right.hinge[2])
  })

  it('铰链点旋转后保持不动', () => {
    const cluster = clusterOf(gateScene())
    for (const leaf of cluster.leaves) {
      const hinge = new THREE.Vector3(...leaf.hinge).applyMatrix4(
        doorSwingMatrix(leaf, [1, 0], Math.PI / 2),
      )
      expect(hinge.x).toBeCloseTo(leaf.hinge[0])
      expect(hinge.y).toBeCloseTo(leaf.hinge[1])
      expect(hinge.z).toBeCloseTo(leaf.hinge[2])
    }
  })

  it('门洞沿 X 轴时同样朝法线方向摆开', () => {
    const scene = sceneWith([
      groupNode('n_gate', '北门', null),
      groupNode('g_left', '门扇（左）', 'n_gate'),
      groupNode('g_right', '门扇（右）', 'n_gate'),
      meshNode('m_left', '门板（左）', 'g_left', [6.95, 1.37, -10], [1.1, 2.5, 0.07]),
      meshNode('m_right', '门板（右）', 'g_right', [8.06, 1.37, -10], [1.1, 2.5, 0.07]),
    ])
    const [cluster] = collectSceneDoors(scene).clusters
    const left = cluster.leaves.find((leaf) => leaf.groupId === 'g_left')!
    expect(left.hinge[0]).toBeCloseTo(6.4)
    expect(left.freeDirection).toEqual([1, 0])
    expect(doorSwingDirection(cluster, 7.5, -12)).toEqual([0, 1])
    expect(doorSwingSign(left, [0, 1])).toBe(-1)

    const free = new THREE.Vector3(left.hinge[0] + left.width, 1, left.hinge[2]).applyMatrix4(
      doorSwingMatrix(left, [0, 1], Math.PI / 2),
    )
    expect(free.x).toBeCloseTo(left.hinge[0])
    expect(free.z).toBeCloseTo(left.hinge[2] + left.width)
  })
})
