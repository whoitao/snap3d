import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { computeSceneBudget } from './budget'
import { requiredCapabilities } from './capabilities'
import { createDefaultScene, createIdentityTransform } from './defaults'
import {
  canLinkSource,
  collectLinkedInstances,
  countEffectiveSceneNodes,
  expandLinkedInstances,
  isLinkedGroup,
  linkedVirtualNodeId,
  materializeLinkedInstance,
} from './linked-instances'
import { parseSceneV3 } from './migrate-v3'
import type { Scene, SceneNode } from './schema'
import { buildSceneGroup } from './three'

function group(
  id: string,
  parentId: string | null,
  position: [number, number, number] = [0, 0, 0],
  extra: Record<string, unknown> = {},
): SceneNode {
  return {
    id,
    type: 'group',
    name: id,
    parentId,
    transform: createIdentityTransform(position),
    visible: true,
    locked: false,
    ...extra,
  } as SceneNode
}

function mesh(
  id: string,
  parentId: string | null,
  position: [number, number, number] = [0, 0, 0],
  materialId: string | null = 'mat_default0000',
): SceneNode {
  return {
    id,
    type: 'mesh',
    name: id,
    parentId,
    transform: createIdentityTransform(position),
    geometry: {
      kind: 'primitive',
      shape: 'box',
      params: { width: 1, height: 1, depth: 1 },
    },
    materialId,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
  } as unknown as SceneNode
}

function baseScene(nodes: SceneNode[]): Scene {
  const base = createDefaultScene({ projectType: 'interior' })
  return { ...base, nodes: [base.nodes[0]!, ...nodes] }
}

function validScene(nodes: SceneNode[]): Scene {
  const parsed = parseSceneV3(baseScene(nodes))
  if (!parsed.success) throw new Error(parsed.issues[0]?.message ?? 'parse failed')
  return parsed.data as unknown as Scene
}

function sourceAndInstance(): Scene {
  return validScene([
    group('n_source0001', null, [5, 0, 0]),
    mesh('n_wall000001', 'n_source0001', [0, 1, 0]),
    group('n_link0000001', null, [10, 0, 0], { linkedSourceId: 'n_source0001' }),
  ])
}

describe('链接实例 Schema', () => {
  it('接受单层链接实例并通过能力协商声明 linkedInstances', () => {
    const scene = sourceAndInstance()
    expect(requiredCapabilities(scene)).toContain('linkedInstances')
    expect(collectLinkedInstances(scene).get('n_source0001')).toEqual(['n_link0000001'])
    expect(canLinkSource(scene, 'n_source0001')).toBe(true)
  })

  it('拒绝缺失/非组/链式源与实例挂子节点', () => {
    const missing = baseScene([
      group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_missing001' }),
    ])
    expect(parseSceneV3(missing).success).toBe(false)
    expect(() =>
      validScene([group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_link0000001' })]),
    ).toThrow()
    expect(() =>
      validScene([
        group('n_source0001', null),
        group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_source0001' }),
        group('n_link0000002', null, [1, 0, 0], { linkedSourceId: 'n_link0000001' }),
      ]),
    ).toThrow()
    expect(() =>
      validScene([
        group('n_source0001', null),
        group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_source0001' }),
        mesh('n_wall000001', 'n_link0000001'),
      ]),
    ).toThrow(/子节点/)
  })

  it('拒绝源子树内嵌套链接、后代环与外部修改器操作数', () => {
    expect(() =>
      validScene([
        group('n_source0001', null),
        group('n_other00001', null),
        group('n_nested0001', 'n_source0001', [0, 0, 0], { linkedSourceId: 'n_other00001' }),
        group('n_link0000001', null, [2, 0, 0], { linkedSourceId: 'n_source0001' }),
      ]),
    ).toThrow(/嵌套/)

    expect(() =>
      validScene([
        group('n_source0001', null),
        mesh('n_wall000001', 'n_source0001'),
        group('n_link0000001', null, [2, 0, 0], { linkedSourceId: 'n_source0001' }),
      ]).nodes.some(() => false),
    ).not.toThrow()

    const cycle = baseScene([
      group('n_source0001', null),
      group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_source0001' }),
    ])
    ;(cycle.nodes.find((node) => node.id === 'n_source0001') as SceneNode).parentId =
      'n_link0000001'
    expect(parseSceneV3(cycle).success).toBe(false)

    const external = baseScene([
      group('n_source0001', null),
      mesh('n_wall000001', 'n_source0001'),
      mesh('n_operand0001', null),
      group('n_link0000001', null, [2, 0, 0], { linkedSourceId: 'n_source0001' }),
    ])
    const wall = external.nodes.find((node) => node.id === 'n_wall000001') as unknown as Record<
      string,
      unknown
    >
    wall.modifiers = [
      {
        id: 'mod_boolean',
        type: 'boolean',
        enabled: true,
        operation: 'difference',
        operandNodeId: 'n_operand0001',
      },
    ]
    expect(parseSceneV3(external).success).toBe(false)
  })
})

describe('expandLinkedInstances', () => {
  it('按实例变换展开，不复制源根变换，并记录归属', () => {
    const scene = sourceAndInstance()
    const expanded = expandLinkedInstances(scene)
    const virtualId = linkedVirtualNodeId('n_link0000001', 'n_wall000001')
    expect(expanded.scene.nodes).toHaveLength(5)
    expect(expanded.owners.get(virtualId)).toBe('n_link0000001')
    expect(expanded.virtualSource.get(virtualId)).toBe('n_wall000001')
    expect(expanded.instanceSources.get('n_link0000001')).toBe('n_source0001')
    const virtual = expanded.scene.nodes.find((node) => node.id === virtualId)!
    expect(virtual.parentId).toBe('n_link0000001')
    expect(virtual.transform.position).toEqual([0, 1, 0])
    // 有效场景中的实例根去掉链接标记，保证展开幂等。
    expect(isLinkedGroup(expanded.scene.nodes.find((node) => node.id === 'n_link0000001'))).toBe(
      false,
    )
    expect(expandLinkedInstances(expanded.scene).scene.nodes).toHaveLength(5)
    expect(countEffectiveSceneNodes(scene)).toBe(5)
  })

  it('重映射源子树内修改器操作数与动画轨道', () => {
    const scene = validScene([
      group('n_source0001', null),
      mesh('n_wall000001', 'n_source0001'),
      mesh('n_operand0001', 'n_source0001', [1, 0, 0]),
      group('n_link0000001', null, [10, 0, 0], { linkedSourceId: 'n_source0001' }),
    ])
    const target = scene.nodes.find((node) => node.id === 'n_wall000001') as unknown as Record<
      string,
      unknown
    >
    target.modifiers = [
      {
        id: 'mod_boolean',
        type: 'boolean',
        enabled: true,
        operation: 'difference',
        operandNodeId: 'n_operand0001',
      },
    ]
    const animated = {
      ...scene,
      animation: {
        duration: 5,
        loop: true,
        tracks: [
          {
            nodeId: 'n_wall000001',
            property: 'position' as const,
            keyframes: [
              { time: 0, value: [0, 0, 0] as [number, number, number] },
              { time: 1, value: [0, 1, 0] as [number, number, number] },
            ],
          },
        ],
      },
    }
    const expanded = expandLinkedInstances(animated)
    const virtualWall = expanded.scene.nodes.find(
      (node) => node.id === linkedVirtualNodeId('n_link0000001', 'n_wall000001'),
    ) as unknown as { modifiers?: Array<{ operandNodeId?: string }> }
    expect(virtualWall.modifiers?.[0]?.operandNodeId).toBe(
      linkedVirtualNodeId('n_link0000001', 'n_operand0001'),
    )
    const virtualTracks = expanded.scene.animation?.tracks.filter((track) =>
      track.nodeId.startsWith('linked:'),
    )
    expect(virtualTracks).toHaveLength(1)
    expect(virtualTracks?.[0]?.nodeId).toBe(linkedVirtualNodeId('n_link0000001', 'n_wall000001'))
  })
})

describe('materializeLinkedInstance', () => {
  it('保留实例根 ID/变换，生成独立子树，不影响源组件', () => {
    const scene = sourceAndInstance()
    const next = materializeLinkedInstance(scene, 'n_link0000001')
    const root = next.nodes.find((node) => node.id === 'n_link0000001')!
    expect(isLinkedGroup(root)).toBe(false)
    expect(root.type).toBe('group')
    expect(root.transform.position).toEqual([10, 0, 0])
    const clonedChildren = next.nodes.filter((node) => node.parentId === 'n_link0000001')
    expect(clonedChildren).toHaveLength(1)
    expect(clonedChildren[0]!.id).not.toBe('n_wall000001')
    expect(clonedChildren[0]!.name).toBe('n_wall000001')
    // 源组件保留。
    expect(next.nodes.some((node) => node.id === 'n_wall000001')).toBe(true)
    expect(scene.nodes).toHaveLength(4)
  })
})

describe('预算与导出接入', () => {
  it('预算按展开后统计三角面与灯光，但节点数仍按存储口径', () => {
    const scene = sourceAndInstance()
    const budget = computeSceneBudget(scene)
    expect(budget.totals.nodes).toBe(4)
    expect(budget.totals.meshes).toBe(2)
    expect(budget.totals.triangles).toBeGreaterThan(0)
    const sourceOnly = computeSceneBudget({
      ...scene,
      nodes: scene.nodes.filter((node) => node.id !== 'n_link0000001'),
    })
    expect(budget.totals.triangles).toBe(sourceOnly.totals.triangles * 2)
  })

  it('buildSceneGroup 输出虚拟节点对象', async () => {
    const scene = sourceAndInstance()
    const built = await buildSceneGroup(scene)
    const virtualId = linkedVirtualNodeId('n_link0000001', 'n_wall000001')
    expect(built.objects.has('n_link0000001')).toBe(true)
    expect(built.objects.has(virtualId)).toBe(true)
    const virtualObject = built.objects.get(virtualId)!
    expect(virtualObject.parent).toBe(built.objects.get('n_link0000001'))
    let meshes = 0
    built.group.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) meshes += 1
    })
    expect(meshes).toBe(2)
    built.dispose()
  })
})
