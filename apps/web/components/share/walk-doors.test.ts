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
  doorSideForPlayer,
  doorSwingMatrix,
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

function clusterOf(scene: Scene): DoorCluster {
  const [cluster] = collectSceneDoors(scene).clusters
  expect(cluster).toBeDefined()
  return cluster
}

describe('collectSceneDoors', () => {
  it('把同父级的两扇门配对成双开门', () => {
    const doors = collectSceneDoors(gateScene())
    expect(doors.clusters).toHaveLength(1)
    const [cluster] = doors.clusters
    expect(cluster.leaves).toHaveLength(2)
    expect(cluster.meetingAxis).toBe('z')
    expect(cluster.normalAxis).toBe('x')
    expect(cluster.center[1]).toBeCloseTo(7.505)
    expect(doors.excludedMeshIds).toEqual(new Set(['m_left', 'h_left', 'm_right', 'h_right']))
  })

  it('铰链取远离合缝的外侧竖边，把手跟随门扇', () => {
    const cluster = clusterOf(gateScene())
    const left = cluster.leaves.find((leaf) => leaf.groupId === 'g_left')!
    const right = cluster.leaves.find((leaf) => leaf.groupId === 'g_right')!

    expect(left.hinge[2]).toBeCloseTo(6.4)
    expect(right.hinge[2]).toBeCloseTo(8.61)
    expect(left.direction).toBe(1)
    expect(right.direction).toBe(-1)
    expect(left.swingSign).toBe(1)
    expect(right.swingSign).toBe(-1)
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

describe('doorSideForPlayer', () => {
  it('朝远离玩家的一侧开', () => {
    const cluster = clusterOf(gateScene())
    expect(doorSideForPlayer(cluster, -12, 7.5)).toBe(1)
    expect(doorSideForPlayer(cluster, -8, 7.5)).toBe(-1)
  })
})

describe('doorSwingMatrix', () => {
  it('绕铰链旋转 90°，自由边摆到门洞法线方向', () => {
    const cluster = clusterOf(gateScene())
    const left = cluster.leaves.find((leaf) => leaf.groupId === 'g_left')!
    const right = cluster.leaves.find((leaf) => leaf.groupId === 'g_right')!

    const leftFree = new THREE.Vector3(left.hinge[0], 1, left.hinge[2] + left.width).applyMatrix4(
      doorSwingMatrix(left, 1, Math.PI / 2),
    )
    expect(leftFree.x).toBeCloseTo(left.hinge[0] + left.width)
    expect(leftFree.z).toBeCloseTo(left.hinge[2])

    const rightFree = new THREE.Vector3(
      right.hinge[0],
      1,
      right.hinge[2] - right.width,
    ).applyMatrix4(doorSwingMatrix(right, 1, Math.PI / 2))
    expect(rightFree.x).toBeCloseTo(right.hinge[0] + right.width)
    expect(rightFree.z).toBeCloseTo(right.hinge[2])
  })

  it('铰链点旋转后保持不动', () => {
    const cluster = clusterOf(gateScene())
    for (const leaf of cluster.leaves) {
      const hinge = new THREE.Vector3(...leaf.hinge).applyMatrix4(
        doorSwingMatrix(leaf, -1, Math.PI / 2),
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
    expect(cluster.meetingAxis).toBe('x')
    expect(cluster.normalAxis).toBe('z')
    const left = cluster.leaves.find((leaf) => leaf.groupId === 'g_left')!
    expect(left.hinge[0]).toBeCloseTo(6.4)
    expect(left.swingSign).toBe(-1)

    const free = new THREE.Vector3(left.hinge[0] + left.width, 1, left.hinge[2]).applyMatrix4(
      doorSwingMatrix(left, 1, Math.PI / 2),
    )
    expect(free.x).toBeCloseTo(left.hinge[0])
    expect(free.z).toBeCloseTo(left.hinge[2] + left.width)
  })
})
