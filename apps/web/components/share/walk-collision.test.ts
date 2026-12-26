import type { CylinderWallGeometry, WallGeometry } from '@snap3d/shared'
import {
  createDefaultScene,
  createIdentityTransform,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import {
  buildWalkWorld,
  cylinderWallCollisionLocalBoxes,
  hasWalkGround,
  modelBoxKey,
  resolveWalkStep,
  walkBlockedAt,
  walkGroundAt,
  walkInitialFeet,
  walkSpawn,
  wallCollisionLocalBoxes,
  type WalkBox,
} from './walk-collision'

function groupNode(
  id: string,
  parentId: string | null,
  position: [number, number, number],
  rotation: [number, number, number, number] = [0, 0, 0, 1],
  visible = true,
): SceneNode {
  return {
    id,
    type: 'group',
    name: id,
    parentId,
    transform: { ...createIdentityTransform(position), rotation },
    visible,
    locked: false,
  }
}

function meshNode(
  id: string,
  parentId: string | null,
  position: [number, number, number],
  size: [number, number, number],
  visible = true,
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
    visible,
    locked: false,
  }
}

function sceneWith(nodes: SceneNode[]): Scene {
  const base = createDefaultScene({ projectType: 'interior' })
  return { ...base, nodes }
}

function wallNode(
  id: string,
  position: [number, number, number],
  openings: Array<{
    id: string
    kind: 'window' | 'door'
    shape: 'rect' | 'arch'
    x: number
    y: number
    width: number
    height: number
  }>,
): Extract<SceneNode, { type: 'mesh' }> {
  return {
    id,
    type: 'mesh',
    name: id,
    parentId: null,
    transform: createIdentityTransform(position),
    geometry: {
      kind: 'procedural',
      shape: 'wall',
      params: { width: 4, height: 3, thickness: 0.2, archSegments: 16 },
      openings,
    },
    materialId: null,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
  }
}

const box = (min: [number, number, number], max: [number, number, number]): WalkBox => ({
  min,
  max,
})

const floor = box([-10, -0.02, -10], [10, 0, 10])

describe('buildWalkWorld', () => {
  it('展开父级位移，网格包围盒进入世界坐标', () => {
    const scene = sceneWith([
      groupNode('n_group', null, [10, 0, 0]),
      meshNode('n_child', 'n_group', [0, 0.5, 0], [1, 1, 1]),
    ])
    const world = buildWalkWorld(scene)
    expect(world.boxes).toHaveLength(1)
    expect(world.boxes[0].min).toEqual([9.5, 0, -0.5])
    expect(world.boxes[0].max).toEqual([10.5, 1, 0.5])
  })

  it('隐藏的组连同子节点一起跳过', () => {
    const scene = sceneWith([
      groupNode('n_group', null, [0, 0, 0], [0, 0, 0, 1], false),
      meshNode('n_child', 'n_group', [0, 0.5, 0], [1, 1, 1]),
    ])
    expect(buildWalkWorld(scene).boxes).toHaveLength(0)
  })

  it('旋转节点使用包含旋转的世界包围盒', () => {
    const quarterTurn = Math.SQRT1_2
    const scene = sceneWith([
      groupNode('n_group', null, [0, 0, 0], [0, quarterTurn, 0, quarterTurn]),
      meshNode('n_child', 'n_group', [0, 0.5, 0], [2, 1, 1]),
    ])
    const [entry] = buildWalkWorld(scene).boxes
    expect(entry.min[0]).toBeCloseTo(-0.5)
    expect(entry.max[0]).toBeCloseTo(0.5)
    expect(entry.min[2]).toBeCloseTo(-1)
    expect(entry.max[2]).toBeCloseTo(1)
  })

  it('模型节点使用提供的 mesh 包围盒，缺失时跳过', () => {
    const modelNode: SceneNode = {
      id: 'n_model',
      type: 'mesh',
      name: 'model',
      parentId: null,
      transform: createIdentityTransform([2, 0.5, 0]),
      geometry: { kind: 'model', modelId: 'm1', meshKey: 'mesh_1' },
      materialId: null,
      castShadow: false,
      receiveShadow: false,
      visible: true,
      locked: false,
    }
    const scene = sceneWith([modelNode])
    const boxes = new Map([
      [
        modelBoxKey('m1', 'mesh_1'),
        new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)),
      ],
    ])
    const world = buildWalkWorld(scene, boxes)
    expect(world.boxes).toHaveLength(1)
    expect(world.boxes[0].min).toEqual([1.5, 0, -0.5])
    expect(world.boxes[0].max).toEqual([2.5, 1, 0.5])
    expect(buildWalkWorld(scene).boxes).toHaveLength(0)
  })

  it('碰撞盒带来源网格 id，供门扇开启后忽略', () => {
    const scene = sceneWith([
      groupNode('n_door', null, [2, 0, 0]),
      meshNode('n_leaf', 'n_door', [0, 1.25, 0], [0.07, 2.5, 1.1]),
    ])
    const [entry] = buildWalkWorld(scene).boxes
    expect(entry.nodeId).toBe('n_leaf')
  })

  it('排除集合中的动效网格不产生碰撞盒，静态兄弟节点仍保留', () => {
    const scene = sceneWith([
      groupNode('n_motion', null, [0, 0, 0]),
      meshNode('n_spin', 'n_motion', [1, 0.5, 0], [1, 1, 1]),
      meshNode('n_wall', 'n_motion', [3, 0.5, 0], [1, 1, 1]),
    ])
    const world = buildWalkWorld(scene, undefined, new Set(['n_spin']))
    expect(world.boxes.map((entry) => entry.nodeId)).toEqual(['n_wall'])
  })

  it('布尔/裁剪操作数不产生碰撞盒', () => {
    const scene = sceneWith([
      meshNode('n_target', null, [1, 0.5, 0], [1, 1, 1]),
      meshNode('n_operand', null, [4, 0.5, 0], [1, 1, 1]),
    ])
    const target = scene.nodes[0] as unknown as Record<string, unknown>
    target.modifiers = [
      {
        id: 'mod_clip',
        type: 'clip',
        enabled: true,
        keep: 'inside',
        operandNodeId: 'n_operand',
      },
    ]
    const world = buildWalkWorld(scene)
    expect(world.boxes.map((entry) => entry.nodeId)).toEqual(['n_target'])
  })
})

describe('墙体门洞碰撞', () => {
  const door = {
    id: 'd1',
    kind: 'door' as const,
    shape: 'rect' as const,
    x: 2,
    y: 0,
    width: 1,
    height: 2.1,
  }

  it('落地门洞切成左右墙垛与门上方过梁', () => {
    const node = wallNode('n_wall', [0, 1.5, 0], [door])
    const boxes = wallCollisionLocalBoxes(node.geometry as WallGeometry)
    expect(boxes).toHaveLength(3)
    const [left, lintel, right] = boxes
    expect(left.min.x).toBeCloseTo(-2)
    expect(left.max.x).toBeCloseTo(-0.5)
    expect(lintel.min.y).toBeCloseTo(0.6)
    expect(lintel.max.y).toBeCloseTo(1.5)
    expect(right.min.x).toBeCloseTo(0.5)
    expect(right.max.x).toBeCloseTo(2)
  })

  it('漫游能从门洞穿过，墙垛与窗洞仍然阻挡', () => {
    const scene = sceneWith([wallNode('n_wall', [0, 1.5, 0], [door])])
    const world = buildWalkWorld(scene)
    const nodeId = world.boxes[0]?.nodeId
    expect(nodeId).toBe('n_wall')

    // 门洞中心：身体带 0.3–1.7 m，过梁从 2.1 m 起，不挡。
    expect(walkBlockedAt(world.boxes, 0, 0, 0)).toBe(false)
    // 左右墙垛仍然阻挡。
    expect(walkBlockedAt(world.boxes, 1.5, 0, 0)).toBe(true)
    expect(walkBlockedAt(world.boxes, -1.5, 0, 0)).toBe(true)

    const windowScene = sceneWith([
      wallNode(
        'n_wall',
        [0, 1.5, 0],
        [{ id: 'w1', kind: 'window', shape: 'rect', x: 2, y: 0.9, width: 1.2, height: 1.2 }],
      ),
    ])
    const windowWorld = buildWalkWorld(windowScene)
    expect(windowWorld.boxes).toHaveLength(1)
    expect(walkBlockedAt(windowWorld.boxes, 0, 0, 0)).toBe(true)
  })

  it('不落地门洞按整面墙阻挡；通高门洞只留左右墙垛', () => {
    const floating = wallCollisionLocalBoxes(
      wallNode('n_wall', [0, 0, 0], [{ ...door, y: 0.1 }]).geometry as WallGeometry,
    )
    expect(floating).toHaveLength(1)
    const fullHeight = wallCollisionLocalBoxes(
      wallNode('n_wall', [0, 0, 0], [{ ...door, height: 3 }]).geometry as WallGeometry,
    )
    expect(fullHeight).toHaveLength(2)
    expect(fullHeight.every((box) => box.max.y - box.min.y === 3)).toBe(true)
  })
})

describe('圆柱墙（弧形墙）碰撞', () => {
  const createCylinderWall = (
    id: string,
    position: [number, number, number],
    openings: Array<{
      id: string
      kind: 'window' | 'door'
      shape: 'rect' | 'arch'
      x: number
      y: number
      width: number
      height: number
    }> = [],
    arcAngle = 360,
  ): Extract<SceneNode, { type: 'mesh' }> => ({
    id,
    type: 'mesh',
    name: id,
    parentId: null,
    transform: createIdentityTransform(position),
    geometry: {
      kind: 'primitive',
      shape: 'cylinderWall',
      params: { radius: 2.5, height: 3, thickness: 0.2, arcAngle, archSegments: 16 },
      openings,
    },
    materialId: null,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
  })

  it('整圈弧形墙只留厚度环带，内部空间可以进入', () => {
    const node = createCylinderWall('n_cyl', [0, 1.5, 0])
    const boxes = cylinderWallCollisionLocalBoxes(node.geometry as CylinderWallGeometry)
    expect(boxes.length).toBeGreaterThan(1)

    const world = buildWalkWorld(sceneWith([node]))
    // 圆心与内部（半径 1.5 m）可站立。
    expect(walkBlockedAt(world.boxes, 0, 0, 0)).toBe(false)
    expect(walkBlockedAt(world.boxes, 0, 1.5, 0)).toBe(false)
    // 墙体所在半径仍阻挡。
    expect(walkBlockedAt(world.boxes, 0, 2.5, 0)).toBe(true)
    expect(walkBlockedAt(world.boxes, 2.5, 0, 0)).toBe(true)
  })

  it('落地门洞可以穿过，其它角度仍被弧形墙挡住', () => {
    // 门洞 x 为中面弧长中点；半径 2.5、整圆时中点对应 +Z 方向。
    const arcLength = 2.5 * Math.PI * 2
    const node = createCylinderWall(
      'n_cyl',
      [0, 1.5, 0],
      [
        {
          id: 'd1',
          kind: 'door',
          shape: 'rect',
          x: arcLength / 2,
          y: 0,
          width: 1.2,
          height: 2.1,
        },
      ],
    )
    const world = buildWalkWorld(sceneWith([node]))
    // 门洞中心（+Z 方向）：过梁在 2.1 m 以上，不挡身体。
    expect(walkBlockedAt(world.boxes, 0, 2.5, 0)).toBe(false)
    // 离开门洞角度后仍阻挡。
    expect(walkBlockedAt(world.boxes, 2.5, 0, 0)).toBe(true)
  })
})

describe('walkBlockedAt', () => {
  const wall = box([2, 0, -1], [2.2, 3, 1])

  it('半径范围内挡人，距离足够时放行', () => {
    expect(walkBlockedAt([wall], 1.8, 0, 0)).toBe(true)
    expect(walkBlockedAt([wall], 1.7, 0, 0)).toBe(false)
  })

  it('窗台（0.9 m）挡住，门洞过梁（2.2 m 起）不挡', () => {
    const sill = box([2, 0, -1], [2.2, 0.9, 1])
    expect(walkBlockedAt([sill], 1.9, 0, 0)).toBe(true)
    expect(walkBlockedAt([sill], 1.9, 0, 1)).toBe(false)

    const lintel = box([2, 2.2, -1], [2.2, 2.6, 1])
    expect(walkBlockedAt([lintel], 1.9, 0, 0)).toBe(false)
  })

  it('低于台阶高的地毯/矮坎不挡人', () => {
    const rug = box([0, 0, 0], [1, 0.2, 1])
    expect(walkBlockedAt([rug], 0.5, 0.5, 0)).toBe(false)
    expect(walkGroundAt([rug], 0.5, 0.5, 0)).toBeCloseTo(0.2)
  })

  it('门扇开启后按节点 id 忽略碰撞，关闭时恢复', () => {
    const door = { ...box([2, 0, -1], [2.07, 2.5, 1]), nodeId: 'n_leaf' }
    expect(walkBlockedAt([door], 1.9, 0, 0)).toBe(true)
    expect(walkBlockedAt([door], 1.9, 0, 0, undefined, undefined, new Set(['n_leaf']))).toBe(false)
  })
})

describe('resolveWalkStep', () => {
  it('子步切分后不会穿过薄墙', () => {
    const world = {
      boxes: [box([1, 0, -2], [1.05, 2, 2])],
      bounds: null,
    }
    const moved = resolveWalkStep(world, 0.5, 0, 0, 1.5, 0)
    expect(moved.x).toBeGreaterThan(0.5)
    expect(moved.x).toBeLessThan(0.8)
    expect(moved.z).toBe(0)
  })

  it('撞墙时沿另一轴滑动', () => {
    const world = {
      boxes: [box([1, 0, -5], [1.1, 3, 5])],
      bounds: null,
    }
    const moved = resolveWalkStep(world, 0.5, 0, 0, 0.3, 0.3)
    expect(moved.x).toBeLessThan(0.8)
    expect(moved.z).toBeCloseTo(0.3)
  })

  it('起点与碰撞体重叠时放行，避免出生卡死', () => {
    const world = {
      boxes: [box([0, 0, 0], [2, 2, 2])],
      bounds: null,
    }
    const moved = resolveWalkStep(world, 1, 1, 0, 0.5, 0)
    expect(moved.x).toBeCloseTo(1.5)
  })

  it('限制在场景包围盒内', () => {
    const world = {
      boxes: [floor],
      bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
    }
    const moved = resolveWalkStep(world, 9.9, 0, 0, 5, 0)
    expect(moved.x).toBe(10)
  })

  it('忽略已开启的门扇后可以穿过门洞', () => {
    const world = {
      boxes: [{ ...box([1, 0, -1], [1.07, 2.5, 1]), nodeId: 'n_leaf' }],
      bounds: null,
    }
    const closed = resolveWalkStep(world, 0.5, 0, 0, 0.8, 0)
    expect(closed.x).toBeLessThan(0.8)

    const open = resolveWalkStep(
      world,
      0.5,
      0,
      0,
      0.8,
      0,
      undefined,
      undefined,
      new Set(['n_leaf']),
    )
    expect(open.x).toBeCloseTo(1.3)
  })
})

describe('地面高度', () => {
  it('平地返回地面顶面', () => {
    expect(walkGroundAt([floor], 0, 0, 0)).toBe(0)
  })

  it('0.4 m 台基只靠台阶链才能上去', () => {
    const platform = box([-1, 0, -1], [1, 0.4, 1])
    expect(walkInitialFeet([floor, platform], 0, 0)).toBe(0)
    expect(walkBlockedAt([platform], 0, 0, 0)).toBe(true)

    const stepped = [
      floor,
      box([-1, 0, -1], [1, 0.12, 1]),
      box([-1, 0, -1], [1, 0.25, 1]),
      platform,
    ]
    expect(walkInitialFeet(stepped, 0, 0)).toBeCloseTo(0.4)
  })

  it('没有支撑面时返回 null', () => {
    expect(walkGroundAt([], 0, 0, 0)).toBeNull()
  })
})

describe('walkSpawn', () => {
  const world = {
    boxes: [floor, box([-1, 0, -1], [1, 1, 1])],
    bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
  }

  it('相机在可行走地面上时原地出生', () => {
    const spawn = walkSpawn(world, 5, 5)
    expect(spawn).toMatchObject({ x: 5, z: 5, feet: 0, fallback: false })
  })

  it('相机在场景外时退回主地面中心', () => {
    const spawn = walkSpawn(world, 18, -6)
    expect(spawn.fallback).toBe(true)
    expect(spawn.feet).toBe(0)
    expect(walkBlockedAt(world.boxes, spawn.x, spawn.z, spawn.feet)).toBe(false)
  })

  it('从 0.3 m 地板外进入时回到地板并站到板面', () => {
    const elevated = {
      boxes: [box([-10, 0, -10], [10, 0.3, 10])],
      bounds: { minX: -10.5, maxX: 10.5, minZ: -10.5, maxZ: 10.5 },
    }
    const spawn = walkSpawn(elevated, 18, -6)
    expect(spawn.fallback).toBe(true)
    expect(spawn.feet).toBeCloseTo(0.3)
    expect(walkGroundAt(elevated.boxes, spawn.x, spawn.z, spawn.feet)).toBeCloseTo(0.3)
  })

  it('0.3 m 厚地板整体抬高到 0.65 m 时仍能找到站立点', () => {
    const raised = {
      boxes: [box([-25, 0.35, -61], [25, 0.65, 19])],
      bounds: { minX: -25.5, maxX: 25.5, minZ: -61.5, maxZ: 19.5 },
    }
    const spawn = walkSpawn(raised, 54.78, 70.36)
    expect(spawn.fallback).toBe(true)
    expect(spawn.feet).toBeCloseTo(0.65)
    expect(walkGroundAt(raised.boxes, spawn.x, spawn.z, spawn.feet)).toBeCloseTo(0.65)
  })

  it('场景中心被家具占住时螺旋找到空地', () => {
    const blockedCenter = {
      boxes: [floor, box([-3, 0, -3], [3, 1, 3])],
      bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
    }
    const spawn = walkSpawn(blockedCenter, 18, 18)
    expect(spawn.fallback).toBe(true)
    expect(walkBlockedAt(blockedCenter.boxes, spawn.x, spawn.z, spawn.feet)).toBe(false)
    expect(Math.hypot(spawn.x, spawn.z)).toBeGreaterThan(3)
  })
})

describe('hasWalkGround', () => {
  it('室内场景的大地板视为可漫游地面', () => {
    const world = {
      boxes: [floor, box([-5, 0, -0.1], [5, 2.6, 0.1]), box([-0.6, 0, -0.6], [0.6, 0.75, 0.6])],
      bounds: null,
    }
    expect(hasWalkGround(world)).toBe(true)
  })

  it('悬浮展示模型（只有小构件）没有地面', () => {
    // 类似自行车：轮胎、车架管件都是细长小盒，没有任何大面积水平面。
    const world = {
      boxes: [
        box([-0.6, -0.03, -0.03], [0.2, 0.7, 0.03]),
        box([0.2, -0.03, -0.03], [0.6, 0.7, 0.03]),
        box([-0.03, 0.3, -0.02], [0.5, 0.9, 0.02]),
      ],
      bounds: null,
    }
    expect(hasWalkGround(world)).toBe(false)
  })

  it('摆件放在展示台座上时没有可漫游空间', () => {
    // 类似自行车：有 2.2 m 见方的台座台面，但整个模型都不足 1 m 高。
    const world = {
      boxes: [
        box([-1.12, -0.1, -1.12], [1.12, 0, 1.12]), // 台座底板
        box([-1.06, 0, -1.06], [1.06, 0.014, 1.06]), // 台面
        box([-0.6, 0, -0.05], [0.2, 0.7, 0.05]), // 车轮
        box([-0.05, 0.3, -0.02], [0.5, 0.99, 0.02]), // 车架/鞍座
      ],
      bounds: null,
    }
    expect(hasWalkGround(world)).toBe(false)
  })

  it('室内地面但有家具把头顶空间抬过视高时仍算可漫游', () => {
    const world = {
      boxes: [floor, box([-0.8, 0, -0.4], [0.8, 1.9, 0.4])], // 高柜，超过 1.6 m
      bounds: null,
    }
    expect(hasWalkGround(world)).toBe(true)
  })

  it('桌面、墙顶、天花板不算地面', () => {
    const world = {
      boxes: [
        box([-0.8, 0.73, -0.4], [0.8, 0.76, 0.4]), // 1.28 m² 桌面，但面积/高度不够
        box([-5, 2.5, -2], [5, 2.6, 2]), // 天花板，高于场景底部 0.5 m 以上
        box([-0.1, -1, -5], [0.1, 2, 5]), // 墙：薄但不水平
      ],
      bounds: null,
    }
    // 场景底部取墙底 -1，天花板 2.6 超限；桌面 1.28 m² 低于面积阈值。
    expect(hasWalkGround(world)).toBe(false)
  })

  it('空场景没有地面', () => {
    expect(hasWalkGround({ boxes: [], bounds: null })).toBe(false)
  })
})
