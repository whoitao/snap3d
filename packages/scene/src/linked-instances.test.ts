import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { computeSceneBudget } from './budget'
import { requiredCapabilities } from './capabilities'
import { createDefaultScene, createIdentityTransform } from './defaults'
import {
  canLinkSource,
  collectLinkedInstances,
  countEffectiveSceneNodes,
  countLinkedSourceContent,
  expandLinkedInstances,
  isLinkedGroup,
  linkedVirtualNodeId,
  materializeLinkedInstance,
  resolveLinkedSource,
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

  it('拒绝缺失/非组/自引用与实例挂子节点，但接受链式引用', () => {
    const missing = baseScene([
      group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_missing001' }),
    ])
    expect(parseSceneV3(missing).success).toBe(false)
    expect(() =>
      validScene([group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_link0000001' })]),
    ).toThrow()
    // 链式引用（I2 -> I1 -> 普通源）现在合法。
    expect(() =>
      validScene([
        group('n_source0001', null),
        group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_source0001' }),
        group('n_link0000002', null, [1, 0, 0], { linkedSourceId: 'n_link0000001' }),
      ]),
    ).not.toThrow()
    expect(
      canLinkSource(
        validScene([
          group('n_source0001', null),
          group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_source0001' }),
        ]),
        'n_link0000001',
      ),
    ).toBe(true)
    expect(() =>
      validScene([
        group('n_source0001', null),
        group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_source0001' }),
        mesh('n_wall000001', 'n_link0000001'),
      ]),
    ).toThrow(/子节点/)
  })

  it('接受源子树内嵌套链接，但拒绝引用环、后代父级环与外部修改器操作数', () => {
    // 嵌套：源 G 的子组 N 本身是另一个组件 O 的链接实例；G 再有外层实例 IG。
    expect(() =>
      validScene([
        group('n_source0001', null),
        group('n_other00001', null),
        group('n_nested0001', 'n_source0001', [0, 0, 0], { linkedSourceId: 'n_other00001' }),
        group('n_link0000001', null, [2, 0, 0], { linkedSourceId: 'n_source0001' }),
      ]),
    ).not.toThrow()

    expect(() =>
      validScene([
        group('n_source0001', null),
        mesh('n_wall000001', 'n_source0001'),
        group('n_link0000001', null, [2, 0, 0], { linkedSourceId: 'n_source0001' }),
      ]).nodes.some(() => false),
    ).not.toThrow()

    // 链接指针环：I1 -> I2 -> I1。
    const pointerCycle = baseScene([
      group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_link0000002' }),
      group('n_link0000002', null, [1, 0, 0], { linkedSourceId: 'n_link0000001' }),
    ])
    const pointerResult = parseSceneV3(pointerCycle)
    expect(pointerResult.success).toBe(false)
    if (!pointerResult.success) {
      expect(pointerResult.issues.some((issue) => /引用链/.test(issue.message))).toBe(true)
    }

    // 嵌套展开环：三个普通源组各自规范包含下一个链接实例，交叉引用形成
    // I1 -> G1(含 I2) -> G2(含 I3) -> G3(含 I1) 的包含环；
    // 任何实例都不在自己直接源的子树内，因此不会提前命中「后代」拒绝。
    const containmentCycle = baseScene([
      group('n_group000001', null),
      group('n_group000002', null),
      group('n_group000003', null),
      group('n_link0000001', 'n_group000003', [2, 0, 0], { linkedSourceId: 'n_group000001' }),
      group('n_link0000002', 'n_group000001', [2, 0, 0], { linkedSourceId: 'n_group000002' }),
      group('n_link0000003', 'n_group000002', [2, 0, 0], { linkedSourceId: 'n_group000003' }),
    ])
    const containmentResult = parseSceneV3(containmentCycle)
    expect(containmentResult.success).toBe(false)
    if (!containmentResult.success) {
      expect(containmentResult.issues.some((issue) => /嵌套链接展开/.test(issue.message))).toBe(
        true,
      )
    }

    const parentCycle = baseScene([
      group('n_source0001', null),
      group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_source0001' }),
    ])
    ;(parentCycle.nodes.find((node) => node.id === 'n_source0001') as SceneNode).parentId =
      'n_link0000001'
    expect(parseSceneV3(parentCycle).success).toBe(false)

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

/**
 * 嵌套链接夹具：
 * O(n_other00001) ── M(n_omesh0001)
 * G(n_source0001) ── N(n_nested0001, 链接 -> O)
 * IG(n_link0000001, 链接 -> G)
 * 另外 N 自身作为规范链接实例也会被独立展开一次。
 */
function nestedScene(): Scene {
  return validScene([
    group('n_other00001', null),
    mesh('n_omesh0001', 'n_other00001'),
    group('n_source0001', null),
    group('n_nested0001', 'n_source0001', [0, 0, 0], { linkedSourceId: 'n_other00001' }),
    group('n_link0000001', null, [3, 0, 0], { linkedSourceId: 'n_source0001' }),
  ])
}

describe('嵌套链接展开', () => {
  it('递归展开源子树内的链接实例，虚拟 ID/父级/归属正确且幂等', () => {
    const scene = nestedScene()
    expect(countEffectiveSceneNodes(scene)).toBe(9)
    expect(countLinkedSourceContent(scene, 'n_link0000001')).toBe(2)
    expect(countLinkedSourceContent(scene, 'n_nested0001')).toBe(1)

    const expanded = expandLinkedInstances(scene)
    // 6 个规范节点（含默认根）+ N 自身展开 1 个 + IG 展开 G(N) 与 N 的源 O(M) 共 2 个。
    expect(expanded.scene.nodes).toHaveLength(9)

    // N 作为顶层规范链接实例的展开（归属 N）。
    const outerNestedMeshId = linkedVirtualNodeId('n_nested0001', 'n_omesh0001')
    const outerNestedMesh = expanded.scene.nodes.find((node) => node.id === outerNestedMeshId)!
    expect(outerNestedMesh.parentId).toBe('n_nested0001')
    expect(expanded.owners.get(outerNestedMeshId)).toBe('n_nested0001')

    // IG 展开 G：N 的虚拟克隆是 IG 的直接子节点，且链接标记已移除。
    const virtualNestedRootId = linkedVirtualNodeId('n_link0000001', 'n_nested0001')
    const virtualNestedRoot = expanded.scene.nodes.find((node) => node.id === virtualNestedRootId)!
    expect(virtualNestedRoot.parentId).toBe('n_link0000001')
    expect(isLinkedGroup(virtualNestedRoot)).toBe(false)
    expect(expanded.owners.get(virtualNestedRootId)).toBe('n_link0000001')
    expect(expanded.virtualSource.get(virtualNestedRootId)).toBe('n_nested0001')

    // 嵌套层 O 的 M 挂在虚拟 N 根下；命名空间是内层虚拟根，因此出现 linked: 双前缀。
    const deepMeshId = linkedVirtualNodeId(virtualNestedRootId, 'n_omesh0001')
    expect(deepMeshId.startsWith('linked:linked:n_link0000001:')).toBe(true)
    const deepMesh = expanded.scene.nodes.find((node) => node.id === deepMeshId)!
    expect(deepMesh.parentId).toBe(virtualNestedRootId)
    expect(expanded.owners.get(deepMeshId)).toBe('n_link0000001')
    expect(expanded.virtualSource.get(deepMeshId)).toBe('n_omesh0001')

    // 幂等：对有效场景再次展开，节点数不变。
    expect(expandLinkedInstances(expanded.scene).scene.nodes).toHaveLength(9)
  })

  it('链式引用穿透到最终普通源，每层实例各复制一份源内容', () => {
    const scene = validScene([
      group('n_source0001', null),
      mesh('n_wall000001', 'n_source0001'),
      group('n_link0000001', null, [1, 0, 0], { linkedSourceId: 'n_source0001' }),
      group('n_link0000002', null, [2, 0, 0], { linkedSourceId: 'n_link0000001' }),
    ])
    expect(resolveLinkedSource(scene, 'n_link0000002')?.id).toBe('n_source0001')
    expect(canLinkSource(scene, 'n_link0000002')).toBe(true)

    const expanded = expandLinkedInstances(scene)
    // 5 个规范节点 + I1、I2 各一份 wall 克隆；链式不会产生 linked: 双前缀。
    expect(expanded.scene.nodes).toHaveLength(7)
    const wall1 = expanded.scene.nodes.find(
      (node) => node.id === linkedVirtualNodeId('n_link0000001', 'n_wall000001'),
    )!
    const wall2Id = linkedVirtualNodeId('n_link0000002', 'n_wall000001')
    const wall2 = expanded.scene.nodes.find((node) => node.id === wall2Id)!
    expect(wall1.parentId).toBe('n_link0000001')
    expect(wall2.parentId).toBe('n_link0000002')
    expect(expanded.owners.get(wall2Id)).toBe('n_link0000002')
    expect(expanded.instanceSources.get('n_link0000002')).toBe('n_link0000001')
    expect(wall2Id.includes('linked:linked:')).toBe(false)
  })

  it('canLinkSource 对成环引用返回 false', () => {
    const cycle = baseScene([
      group('n_link0000001', null, [0, 0, 0], { linkedSourceId: 'n_link0000002' }),
      group('n_link0000002', null, [1, 0, 0], { linkedSourceId: 'n_link0000001' }),
    ])
    expect(canLinkSource(cycle, 'n_link0000001')).toBe(false)
    expect(resolveLinkedSource(cycle, 'n_link0000001')).toBeNull()
  })

  it('canLinkSource 对超展开上限的源返回 false', () => {
    const manyChildren = Array.from({ length: 10_001 }, (_, index) =>
      group(`n_child${String(index + 1).padStart(5, '0')}x`, 'n_source0001'),
    )
    const scene = baseScene([group('n_source0001', null), ...manyChildren])
    expect(canLinkSource(scene, 'n_source0001')).toBe(false)
  })
})

describe('materializeLinkedInstance 嵌套', () => {
  it('生成完整普通子树、映射动画轨道且不残留 linkedSourceId', () => {
    const scene = nestedScene()
    const animated: Scene = {
      ...scene,
      animation: {
        duration: 3,
        loop: false,
        tracks: [
          {
            nodeId: 'n_omesh0001',
            property: 'position' as const,
            keyframes: [
              { time: 0, value: [0, 0, 0] as [number, number, number] },
              { time: 1, value: [0, 2, 0] as [number, number, number] },
            ],
          },
        ],
      },
    }
    const next = materializeLinkedInstance(animated, 'n_link0000001')
    // 原 6 个规范节点 + IG 拥有的 2 个虚拟节点物化。
    expect(next.nodes).toHaveLength(8)
    const root = next.nodes.find((node) => node.id === 'n_link0000001')!
    expect(isLinkedGroup(root)).toBe(false)

    const rootChildren = next.nodes.filter((node) => node.parentId === 'n_link0000001')
    expect(rootChildren).toHaveLength(1)
    const materializedNested = rootChildren[0]!
    expect(materializedNested.type).toBe('group')
    expect(isLinkedGroup(materializedNested)).toBe(false)
    const deepChildren = next.nodes.filter((node) => node.parentId === materializedNested.id)
    expect(deepChildren).toHaveLength(1)
    expect(deepChildren[0]!.type).toBe('mesh')
    // 全树无残留链接标记。
    expect(next.nodes.some((node) => isLinkedGroup(node))).toBe(true) // N 与 IG 源场景中的其它实例仍在
    const ownedIds = new Set([root.id, materializedNested.id, deepChildren[0]!.id])
    expect(
      next.nodes.filter((node) => ownedIds.has(node.id)).every((node) => !isLinkedGroup(node)),
    ).toBe(true)

    // 动画：原轨道保留，仅 IG 拥有的嵌套虚拟轨道被映射到新网格 ID。
    const tracks = next.animation?.tracks ?? []
    expect(tracks).toHaveLength(2)
    const mapped = tracks.find((track) => track.nodeId === deepChildren[0]!.id)
    expect(mapped).toBeDefined()
    expect(tracks.some((track) => track.nodeId === 'n_omesh0001')).toBe(true)

    // 不影响源组件。
    expect(next.nodes.some((node) => node.id === 'n_nested0001')).toBe(true)
    expect(next.nodes.some((node) => node.id === 'n_omesh0001')).toBe(true)
    expect(scene.nodes).toHaveLength(6)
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
