import { DEFAULT_MATERIAL_PARAMS } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import {
  SCENE_BUDGET_DETAIL_NODE_LIMIT,
  computeSceneBudget,
  findUnknownGeometryNodes,
  toSceneBudgetFailureDetail,
} from './budget'
import type { SceneMaterial, SceneNode } from './schema'

function mesh(
  id: string,
  shape: string,
  params: Record<string, number>,
  overrides: Partial<Record<string, unknown>> = {},
): SceneNode {
  return {
    id,
    type: 'mesh',
    name: `mesh ${id}`,
    parentId: null,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    geometry: { kind: 'primitive', shape, params },
    materialId: null,
    visible: true,
    locked: false,
    castShadow: true,
    receiveShadow: true,
    ...overrides,
  } as unknown as SceneNode
}

function group(id: string, parentId: string | null = null): SceneNode {
  return {
    id,
    type: 'group',
    name: `group ${id}`,
    parentId,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
  } as unknown as SceneNode
}

function light(id: string, castShadow: boolean, visible = true): SceneNode {
  return {
    id,
    type: 'light',
    name: `light ${id}`,
    parentId: null,
    transform: { position: [0, 3, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible,
    locked: false,
    light: {
      kind: 'directional',
      color: '#ffffff',
      intensity: 1,
      target: [0, 0, 0],
      castShadow,
    },
  } as unknown as SceneNode
}

function material(overrides: Partial<SceneMaterial> = {}): SceneMaterial {
  return {
    name: '材质',
    sourceMaterialId: null,
    ...DEFAULT_MATERIAL_PARAMS,
    ...overrides,
  }
}

const BOX = { width: 1, height: 1, depth: 1 }

describe('computeSceneBudget', () => {
  it('空场景所有指标为 0 且通过', () => {
    const result = computeSceneBudget({ nodes: [] })
    expect(result.ok).toBe(true)
    expect(result.totals).toMatchObject({
      nodes: 0,
      meshes: 0,
      triangles: 0,
      lights: 0,
      shadowLights: 0,
      textures: 0,
    })
    expect(result.totals.bytes).toBeGreaterThan(0)
    expect(result.violations).toEqual([])
  })

  it('程序化曲面按注册表精确计入预算，不再列为未知几何', () => {
    const scene = {
      nodes: [
        mesh('n_proc00000001', 'hyperboloidTwoSheet', {
          radius: 0.35,
          height: 1.2,
          radialSegments: 8,
          heightSegments: 6,
        }),
        mesh('n_proc00000002', 'surfaceOfRevolution', {
          radius: 0.5,
          height: 1,
          radialSegments: 8,
          heightSegments: 4,
        }),
      ],
    }

    const result = computeSceneBudget(scene)
    // 双叶：8 × 6 × 2 × 2；旋转体：8 × 4 × 2。
    expect(result.totals.triangles).toBe(192 + 64)
    expect(findUnknownGeometryNodes(scene)).toEqual([])
  })

  it('统计全部节点、网格、灯光；隐藏的阴影灯仍计入（与 Schema 一致）', () => {
    const result = computeSceneBudget({
      nodes: [
        group('n_group0000001'),
        mesh('n_mesh00000001', 'box', BOX),
        mesh('n_mesh00000002', 'sphere', { radius: 0.5, widthSegments: 32, heightSegments: 16 }),
        light('n_light0000001', true),
        light('n_light0000002', true, false),
        light('n_light0000003', false),
      ],
    })

    expect(result.totals.nodes).toBe(6)
    expect(result.totals.meshes).toBe(2)
    expect(result.totals.lights).toBe(3)
    expect(result.totals.shadowLights).toBe(2)
    expect(result.totals.triangles).toBeGreaterThan(0)
  })

  it('嵌套 group 与展开后的组合素材都按全部 mesh 求和', () => {
    const flat = computeSceneBudget({
      nodes: [
        group('n_group0000001'),
        mesh('n_mesh00000001', 'box', BOX),
        mesh('n_mesh00000002', 'box', BOX),
      ],
    })
    const nested = computeSceneBudget({
      nodes: [
        group('n_group0000001'),
        group('n_group0000002', 'n_group0000001'),
        group('n_group0000003', 'n_group0000002'),
        mesh('n_mesh00000001', 'box', BOX, { parentId: 'n_group0000001' }),
        mesh('n_mesh00000002', 'box', BOX, { parentId: 'n_group0000003' }),
      ],
    })

    expect(nested.totals.triangles).toBe(flat.totals.triangles)
    expect(nested.totals.meshes).toBe(2)
    expect(nested.totals.nodes).toBe(5)
  })

  it('刚好等于上限通过，超 1 才拦截并给出贡献最大的节点', () => {
    const nodes = [
      mesh('n_small0000001', 'box', BOX),
      mesh('n_big00000001', 'sphere', { radius: 0.5, widthSegments: 32, heightSegments: 16 }),
    ]
    const measured = computeSceneBudget({ nodes })
    const total = measured.totals.triangles

    const exact = computeSceneBudget({ nodes }, { limits: { maxTriangles: total } })
    expect(exact.ok).toBe(true)
    expect(exact.violations).toEqual([])

    const over = computeSceneBudget({ nodes }, { limits: { maxTriangles: total - 1 } })
    expect(over.ok).toBe(false)
    expect(over.violations).toHaveLength(1)
    expect(over.violations[0]).toMatchObject({
      metric: 'triangles',
      value: total,
      limit: total - 1,
      advice: 'reduce_triangles',
    })
    expect(over.violations[0]?.nodeIds[0]).toBe('n_big00000001')
  })

  it('未设置 maxTriangles（undefined / null）时不按面数拦截', () => {
    const nodes = [
      mesh('n_mesh00000001', 'sphere', { radius: 0.5, widthSegments: 64, heightSegments: 64 }),
    ]
    expect(computeSceneBudget({ nodes }, { limits: {} }).ok).toBe(true)
    expect(computeSceneBudget({ nodes }, { limits: { maxTriangles: null } }).ok).toBe(true)
    expect(computeSceneBudget({ nodes }, { limits: { maxTriangles: 1 } }).ok).toBe(false)
  })

  it('未知几何按保守上界计入并单独阻断，limit 为 null', () => {
    const result = computeSceneBudget({
      nodes: [mesh('n_unknown00001', 'hypercube' as string, {})],
    })

    expect(result.ok).toBe(false)
    expect(result.totals.triangles).toBe(100_000)
    expect(result.breakdown[0]).toMatchObject({ shape: 'hypercube', source: 'unknown' })

    const violation = result.violations.find((item) => item.metric === 'unknownGeometry')
    expect(violation).toMatchObject({
      value: 1,
      limit: null,
      nodeIds: ['n_unknown00001'],
      advice: 'replace_unknown_geometry',
    })
  })

  it('引用不存在的材质会记录节点，但不单独构成违例', () => {
    const result = computeSceneBudget(
      {
        nodes: [
          mesh('n_mesh00000001', 'box', BOX, { materialId: 'mat_missing0001' }),
          mesh('n_mesh00000002', 'box', BOX, { materialId: 'mat_present0001' }),
        ],
        materials: { mat_present0001: material() },
      },
      { limits: { maxNodes: 10, maxTriangles: 1000 } },
    )

    expect(result.ok).toBe(true)
    expect(result.missingMaterialNodeIds).toEqual(['n_mesh00000001'])
  })

  it('贴图数按唯一路径统计；提供目录时列出缺失贴图', () => {
    const scene = {
      nodes: [mesh('n_mesh00000001', 'box', BOX)],
      materials: {
        mat_a000000001: material({ map: 'textures/a.png', normalMap: 'textures/n.png' }),
        mat_b000000001: material({ map: 'textures/a.png', roughnessMap: 'textures/r.png' }),
      },
    }

    expect(computeSceneBudget(scene).totals.textures).toBe(3)
    expect(computeSceneBudget(scene).missingTextures).toEqual([])

    const missing = computeSceneBudget(scene, {
      catalogs: { texturePaths: new Set(['textures/a.png', 'textures/n.png']) },
    })
    expect(missing.missingTextures).toEqual(['textures/r.png'])

    const asArray = computeSceneBudget(scene, {
      catalogs: { texturePaths: ['textures/a.png'] },
    })
    expect(asArray.missingTextures).toEqual(['textures/n.png', 'textures/r.png'])
  })

  it('字节数按 UTF-8 计；编辑器模式可跳过测量', () => {
    const scene = {
      nodes: [mesh('n_mesh00000001', 'box', BOX, { name: '中文节点名称' })],
    }
    const expected = new TextEncoder().encode(JSON.stringify(scene)).byteLength
    const result = computeSceneBudget(scene, { limits: { maxBytes: expected } })
    expect(result.totals.bytes).toBe(expected)
    expect(result.ok).toBe(true)

    expect(computeSceneBudget(scene, { limits: { maxBytes: expected } }).violations).toEqual([])
    expect(
      computeSceneBudget(scene, { limits: { maxBytes: expected - 1 } }).violations[0],
    ).toMatchObject({ metric: 'bytes', limit: expected - 1, advice: 'reduce_scene_bytes' })

    const skipped = computeSceneBudget(scene, {
      limits: { maxBytes: 1 },
      measureBytes: false,
    })
    expect(skipped.totals.bytes).toBeNull()
    expect(skipped.ok).toBe(true)
  })

  it('节点数与阴影灯超限都会给出对应建议', () => {
    const lights = Array.from({ length: 12 }, (_, index) =>
      light(`n_light${String(index).padStart(7, '0')}`, true),
    )
    const result = computeSceneBudget(
      { nodes: [group('n_group0000001'), ...lights] },
      { limits: { maxNodes: 5, maxShadowLights: 8 } },
    )

    expect(result.violations.map((item) => item.metric)).toEqual(['nodes', 'shadowLights'])
    const nodes = result.violations.find((item) => item.metric === 'nodes')
    expect(nodes?.value).toBe(13)
    expect(nodes?.nodeIds).toHaveLength(8)
    const shadow = result.violations.find((item) => item.metric === 'shadowLights')
    expect(shadow?.value).toBe(12)
    expect(shadow?.nodeIds).toHaveLength(10)
    expect(shadow?.advice).toBe('disable_shadow_lights')
  })

  it('collectBreakdown=false 时只算总量，不分配节点明细', () => {
    const result = computeSceneBudget(
      { nodes: [mesh('n_mesh00000001', 'box', BOX)] },
      { collectBreakdown: false, measureBytes: false },
    )
    expect(result.breakdown).toEqual([])
    expect(result.totals.meshes).toBe(1)
    expect(result.totals.triangles).toBe(12)
  })
})

describe('toSceneBudgetFailureDetail', () => {
  it('节点明细按三角面降序并按上限截断', () => {
    const nodes = Array.from({ length: 5 }, (_, index) =>
      mesh(`n_mesh${String(index).padStart(8, '0')}`, 'box', BOX),
    )
    const result = computeSceneBudget(
      { nodes },
      { limits: { maxTriangles: 1 }, collectBreakdown: true },
    )
    const detail = toSceneBudgetFailureDetail(result, 3)

    expect(detail.nodes).toHaveLength(3)
    expect(detail.nodes.every((node) => node.triangles === 12)).toBe(true)
    expect(detail.violations[0]?.metric).toBe('triangles')
    expect(detail.totals.triangles).toBe(60)
  })

  it('默认截断到导出上限', () => {
    const nodes = Array.from({ length: SCENE_BUDGET_DETAIL_NODE_LIMIT + 5 }, (_, index) =>
      mesh(`n_mesh${String(index).padStart(8, '0')}`, 'box', BOX),
    )
    const result = computeSceneBudget({ nodes }, { limits: { maxTriangles: 1 } })
    expect(toSceneBudgetFailureDetail(result).nodes).toHaveLength(SCENE_BUDGET_DETAIL_NODE_LIMIT)
  })
})

describe('findUnknownGeometryNodes', () => {
  it('只报告 mesh 中注册表不认识的形状', () => {
    const scene = {
      nodes: [
        { id: 'n_box000000001', name: '已知', type: 'mesh', geometry: { shape: 'box' } },
        { id: 'n_bad000000001', name: '未知 A', type: 'mesh', geometry: { shape: 'hypercube' } },
        { id: 'n_bad000000002', name: '', type: 'mesh', geometry: { shape: 'hypercube' } },
        { id: 'n_group0000001', type: 'group' },
        { type: 'mesh' },
        null,
      ],
    }

    expect(findUnknownGeometryNodes(scene)).toEqual([
      { nodeId: 'n_bad000000001', name: '未知 A', shape: 'hypercube' },
      { nodeId: 'n_bad000000002', name: '', shape: 'hypercube' },
    ])
  })

  it('非法输入返回空数组', () => {
    expect(findUnknownGeometryNodes(null)).toEqual([])
    expect(findUnknownGeometryNodes({})).toEqual([])
    expect(findUnknownGeometryNodes({ nodes: 'nope' })).toEqual([])
  })
})
