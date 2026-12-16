import { validateBytes } from 'gltf-validator'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  createBooleanSceneFixture,
  createMaterialSlotsSceneFixture,
  createSceneV3Fixture,
} from './__fixtures__/scenes'
import { computeSceneBudget } from './budget'
import {
  applyGroupSlots,
  collectBooleanOperandIds,
  evaluateSceneMeshes,
  evaluateSceneTriangleStats,
  modifierCacheKey,
  type EvaluatedMesh,
} from './modifiers'
import { sceneV3Schema, type MeshSceneNodeV3, type SceneV3 } from './schema-v3'
import { buildSceneGroup, exportSceneFile } from './three'

function booleanScene(): SceneV3 {
  return sceneV3Schema.parse(createBooleanSceneFixture())
}

function slotsScene(): SceneV3 {
  return sceneV3Schema.parse(createMaterialSlotsSceneFixture())
}

function meshScene(scene: SceneV3, id: string): MeshSceneNodeV3 {
  const node = scene.nodes.find((item) => item.id === id)
  if (!node || node.type !== 'mesh') throw new Error(`mesh not found: ${id}`)
  return node
}

function positionCount(result: EvaluatedMesh | undefined): number {
  return result?.geometry.getAttribute('position')?.count ?? 0
}

function readGlbJson(data: Uint8Array): Record<string, unknown> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const jsonLength = view.getUint32(12, true)
  const json = new TextDecoder().decode(data.subarray(20, 20 + jsonLength))
  return JSON.parse(json) as Record<string, unknown>
}

describe('M2-1 · 修改器/材质槽 Schema', () => {
  it('布尔/倒角与材质槽夹具通过 v3 Schema', () => {
    expect(booleanScene().schemaVersion).toBe(3)
    expect(slotsScene().schemaVersion).toBe(3)
  })

  it('旧 v3 场景不写新字段，二次解析逐字节稳定', () => {
    const scene = createSceneV3Fixture()
    const first = sceneV3Schema.parse(scene)
    const second = sceneV3Schema.parse(JSON.parse(JSON.stringify(first)))
    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
    expect(
      first.nodes.some(
        (node) =>
          node.type === 'mesh' &&
          (node.modifiers !== undefined ||
            node.materialSlots !== undefined ||
            node.groupSlots !== undefined),
      ),
    ).toBe(false)
    expect(JSON.stringify(first)).not.toContain('modifiers')
    expect(JSON.stringify(first)).not.toContain('materialSlots')
  })

  it('拒绝自引用、循环引用、重复 ID 与超上限', () => {
    const self = createBooleanSceneFixture()
    const selfTarget = (self.nodes as Record<string, unknown>[]).find(
      (node) => node.id === 'n_boolean_target',
    )!
    ;(selfTarget.modifiers as Record<string, unknown>[])[0] = {
      id: 'mod_self',
      type: 'boolean',
      enabled: true,
      operation: 'difference',
      operandNodeId: 'n_boolean_target',
    }
    expect(() => sceneV3Schema.parse(self)).toThrow(/自身/)

    const cycle = createBooleanSceneFixture()
    const cycleNodes = cycle.nodes as Record<string, unknown>[]
    const target = cycleNodes.find((node) => node.id === 'n_boolean_target')!
    const operand = cycleNodes.find((node) => node.id === 'n_boolean_operand')!
    operand.modifiers = [
      {
        id: 'mod_back',
        type: 'boolean',
        enabled: true,
        operation: 'difference',
        operandNodeId: 'n_boolean_target',
      },
    ]
    expect(() => sceneV3Schema.parse(cycle)).toThrow(/循环/)
    expect(target).toBeTruthy()

    const duplicate = createBooleanSceneFixture()
    const duplicateTarget = (duplicate.nodes as Record<string, unknown>[]).find(
      (node) => node.id === 'n_boolean_target',
    )!
    const modifiers = duplicateTarget.modifiers as Record<string, unknown>[]
    modifiers[1] = { ...modifiers[0]! }
    expect(() => sceneV3Schema.parse(duplicate)).toThrow(/重复/)

    const tooMany = createBooleanSceneFixture()
    const tooManyTarget = (tooMany.nodes as Record<string, unknown>[]).find(
      (node) => node.id === 'n_boolean_target',
    )!
    tooManyTarget.modifiers = Array.from({ length: 9 }, (_, index) => ({
      id: `mod_${index}`,
      type: 'bevel',
      enabled: true,
      amount: 0.001,
      segments: 1,
      angleLimit: 30,
      clampOverlap: true,
    }))
    expect(() => sceneV3Schema.parse(tooMany)).toThrow()
  })

  it('groupSlots 必须落在材质槽范围内', () => {
    const scene = createMaterialSlotsSceneFixture()
    const box = (scene.nodes as Record<string, unknown>[]).find(
      (node) => node.id === 'n_slots_box',
    )!
    box.groupSlots = [0, 1, 2, 0, 1, 0]
    expect(() => sceneV3Schema.parse(scene)).toThrow(/超出材质槽数量/)
  })
})

describe('M2-2/M2-3/M2-4 · 求值', () => {
  it('盒子倒角后开孔：无错误、操作数隐藏、缓存键稳定', async () => {
    const scene = booleanScene()
    const results = await evaluateSceneMeshes(scene)
    const target = results.get('n_boolean_target')
    expect(target?.issues).toEqual([])
    expect(target?.hasBoolean).toBe(true)
    expect(target?.operandIds).toEqual(['n_boolean_operand'])
    expect(positionCount(target)).toBeGreaterThan(24)
    expect(collectBooleanOperandIds(scene).has('n_boolean_operand')).toBe(true)

    const node = meshScene(scene, 'n_boolean_target')
    const world = new THREE.Matrix4()
    expect(modifierCacheKey(node, ['operand-a'], world)).toBe(
      modifierCacheKey(node, ['operand-a'], world),
    )
    expect(modifierCacheKey(node, ['operand-a'], world)).not.toBe(
      modifierCacheKey(node, ['operand-b'], world),
    )
  })

  it('非盒子/布尔之后的倒角回退并给出可读错误', async () => {
    const scene = booleanScene()
    const target = meshScene(scene, 'n_boolean_target')
    target.modifiers = [
      {
        id: 'mod_cut',
        type: 'boolean',
        enabled: true,
        operation: 'difference',
        operandNodeId: 'n_boolean_operand',
      },
      {
        id: 'mod_bevel',
        type: 'bevel',
        enabled: true,
        amount: 0.002,
        segments: 2,
        angleLimit: 30,
        clampOverlap: true,
      },
    ]
    const results = await evaluateSceneMeshes(scene)
    expect(results.get('n_boolean_target')?.issues.map((issue) => issue.code)).toContain(
      'bevel_unsupported',
    )
  })

  it('操作数缺失时保留基础几何并记录错误', async () => {
    const scene = booleanScene()
    const target = meshScene(scene, 'n_boolean_target')
    target.modifiers = [
      {
        id: 'mod_missing',
        type: 'boolean',
        enabled: true,
        operation: 'union',
        operandNodeId: 'n_not_exists',
      },
    ]
    const results = await evaluateSceneMeshes(scene)
    const evaluated = results.get('n_boolean_target')
    expect(evaluated?.issues[0]?.code).toBe('missing_operand')
    expect(positionCount(evaluated)).toBeGreaterThan(0)
  })

  it('布尔三种运算都能求值', async () => {
    for (const operation of ['difference', 'union', 'intersect'] as const) {
      const scene = booleanScene()
      const target = meshScene(scene, 'n_boolean_target')
      target.modifiers = [
        {
          id: `mod_${operation}`,
          type: 'boolean',
          enabled: true,
          operation,
          operandNodeId: 'n_boolean_operand',
        },
      ]
      const results = await evaluateSceneMeshes(scene)
      expect(results.get('n_boolean_target')?.issues).toEqual([])
      expect(positionCount(results.get('n_boolean_target'))).toBeGreaterThan(0)
    }
  })
})

describe('M2-5/M2-6 · UV 与材质槽', () => {
  it('box/triplanar 投影生成有限 UV', async () => {
    const scene = slotsScene()
    const results = await evaluateSceneMeshes(scene)
    const geometry = results.get('n_slots_box')!.geometry
    const uv = geometry.getAttribute('uv')
    expect(uv).toBeDefined()
    for (let index = 0; index < uv.count; index += 1) {
      expect(Number.isFinite(uv.getX(index))).toBe(true)
      expect(Number.isFinite(uv.getY(index))).toBe(true)
    }
  })

  it('导入模型缺少 UV 时自动回退 box 投影', async () => {
    const scene = booleanScene()
    const target = meshScene(scene, 'n_boolean_target')
    target.geometry = {
      kind: 'model',
      modelId: '0b7a5f0e-4c4f-4f7a-9d0e-6a1f2b3c4d5e',
      meshKey: 'mesh_0',
    }
    target.modifiers = []
    const uvless = new THREE.BoxGeometry(1, 1, 1)
    uvless.deleteAttribute('uv')
    const results = await evaluateSceneMeshes(scene, {
      resolveModel: async () => uvless,
    })
    const geometry = results.get('n_boolean_target')!.geometry
    expect(geometry.getAttribute('uv')).toBeDefined()
    expect(geometry.getAttribute('uv')!.count).toBeGreaterThan(0)
  })

  it('triplanar 主材质同样生成 box UV 兜底', async () => {
    const scene = slotsScene()
    const box = meshScene(scene, 'n_slots_box')
    box.materialSlots = ['mat_metal0000001', 'mat_wood00000001']
    const results = await evaluateSceneMeshes(scene)
    const uv = results.get('n_slots_box')!.geometry.getAttribute('uv')
    expect(uv).toBeDefined()
    expect(uv.count).toBeGreaterThan(0)
  })

  it('groupSlots 写入 materialIndex，且槽数量不足时回退 0', () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    applyGroupSlots(geometry, [1, 1, 0, 0, 1, 1], 2)
    expect(geometry.groups.map((group) => group.materialIndex)).toEqual([1, 1, 0, 0, 1, 1])

    applyGroupSlots(geometry, [5], 2)
    expect(geometry.groups[0]?.materialIndex).toBe(0)
    geometry.dispose()
  })

  it('buildSceneGroup 隐藏操作数并按槽生成材质数组', async () => {
    const booleanGroup = await buildSceneGroup(
      booleanScene() as unknown as Parameters<typeof buildSceneGroup>[0],
    )
    let booleanMeshes = 0
    booleanGroup.group.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) booleanMeshes += 1
    })
    expect(booleanMeshes).toBe(1)
    booleanGroup.dispose()

    const slotsGroup = await buildSceneGroup(
      slotsScene() as unknown as Parameters<typeof buildSceneGroup>[0],
    )
    let slotMesh: THREE.Mesh | null = null
    slotsGroup.group.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) slotMesh = object as THREE.Mesh
    })
    expect(Array.isArray(slotMesh!.material)).toBe(true)
    expect((slotMesh!.material as THREE.Material[]).length).toBe(2)
    slotsGroup.dispose()
  })
})

describe('M2-7 · 导出与预算', () => {
  it('布尔/倒角 GLB 通过 gltf-validator', async () => {
    const result = await exportSceneFile(
      booleanScene() as unknown as Parameters<typeof exportSceneFile>[0],
      { format: 'glb', failOnModifierIssue: true },
    )
    const report = await validateBytes(result.data, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors, JSON.stringify(report.issues.messages)).toBe(0)
  })

  it('材质槽 GLB 生成多 primitive 与多材质', async () => {
    const result = await exportSceneFile(
      slotsScene() as unknown as Parameters<typeof exportSceneFile>[0],
      { format: 'glb', failOnModifierIssue: true },
    )
    const report = await validateBytes(result.data, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors, JSON.stringify(report.issues.messages)).toBe(0)

    const json = readGlbJson(result.data)
    const meshes = json.meshes as Array<{ primitives?: unknown[] }>
    expect(meshes[0]?.primitives?.length).toBeGreaterThan(1)
    expect((json.materials as unknown[]).length).toBe(2)
  })

  it('求值三角面统计可直接作为预算输入', async () => {
    const stats = await evaluateSceneTriangleStats(booleanScene())
    expect(stats.hiddenNodeIds).toContain('n_boolean_operand')
    expect(stats.triangles.n_boolean_target ?? 0).toBeGreaterThan(12)
    const budget = computeSceneBudget(booleanScene() as never, {
      measureBytes: false,
      collectBreakdown: false,
      evaluation: stats,
    })
    expect(budget.totals.triangles).toBe(stats.triangles.n_boolean_target)
  })

  it('预算排除布尔操作数，并可使用求值后三角面', () => {
    const scene = booleanScene()
    const estimated = computeSceneBudget(scene as never, {
      measureBytes: false,
      evaluation: { hiddenNodeIds: ['n_boolean_operand'] },
    })
    expect(estimated.breakdown.some((node) => node.id === 'n_boolean_operand')).toBe(false)

    const exact = computeSceneBudget(scene as never, {
      measureBytes: false,
      collectBreakdown: false,
      evaluation: { triangles: { n_boolean_target: 1234 }, hiddenNodeIds: ['n_boolean_operand'] },
    })
    expect(exact.totals.triangles).toBe(1234)
  })
})
