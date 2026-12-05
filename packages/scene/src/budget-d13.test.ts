import { DEFAULT_MATERIAL_PARAMS } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import { computeSceneBudget } from './budget'
import type { SceneMaterial, SceneNode } from './schema'

function meshNode(
  id: string,
  geometry: Record<string, unknown>,
  materialId: string | null = null,
): SceneNode {
  return {
    id,
    type: 'mesh',
    name: id,
    parentId: null,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    geometry,
    materialId,
    visible: true,
    locked: false,
    castShadow: true,
    receiveShadow: true,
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

describe('computeSceneBudget D13.7 纹理通道与模型台账', () => {
  it('纹理统计覆盖 7 个通道并去重', () => {
    const scene = {
      nodes: [],
      materials: {
        m1: material({
          map: 'textures/a.png',
          normalMap: 'textures/b.png',
          roughnessMap: 'textures/a.png',
          aoMap: 'textures/c.png',
          metalnessMap: 'textures/d.png',
          emissiveMap: 'textures/e.png',
          alphaMap: 'textures/f.png',
        }),
        m2: material({ map: 'textures/c.png' }),
      },
    }

    const result = computeSceneBudget(scene, { measureBytes: false })
    expect(result.totals.textures).toBe(6)
    expect(result.missingTextures).toEqual([])
  })

  it('7 个纹理通道中重复路径只计一次', () => {
    const same = 'textures/same.png'
    const scene = {
      nodes: [],
      materials: {
        m1: material({
          map: same,
          normalMap: same,
          roughnessMap: same,
          aoMap: same,
          metalnessMap: same,
          emissiveMap: same,
          alphaMap: same,
        }),
      },
    }
    expect(computeSceneBudget(scene, { measureBytes: false }).totals.textures).toBe(1)
  })

  it('同一模型被多个 mesh 引用时三角面只计一次', () => {
    const geometry = { kind: 'model', modelId: 'model_1', meshKey: 'mesh_0' }
    const scene = {
      nodes: [meshNode('a', geometry), meshNode('b', geometry), meshNode('c', geometry)],
    }

    const result = computeSceneBudget(scene, {
      measureBytes: false,
      modelCatalog: {
        models: { model_1: { triangleCount: 1200, bytes: 4096 } },
        files: 2,
        bytes: 8192,
      },
    })

    expect(result.totals.triangles).toBe(1200)
    expect(result.totals.models).toEqual({ files: 2, bytes: 8192, triangles: 1200 })
    expect(result.breakdown.map((node) => node.triangles)).toEqual([1200, 0, 0])
    expect(result.breakdown.every((node) => node.source === 'exact')).toBe(true)
    expect(result.breakdown.every((node) => node.shape === 'model')).toBe(true)
  })

  it('台账缺失模型时不计三角面并标记 unknown', () => {
    const scene = {
      nodes: [meshNode('a', { kind: 'model', modelId: 'model_missing', meshKey: 'mesh_0' })],
    }

    const result = computeSceneBudget(scene, { measureBytes: false })

    expect(result.totals.triangles).toBe(0)
    expect(result.totals.models).toEqual({ files: 1, bytes: 0, triangles: 0 })
    expect(result.breakdown[0].source).toBe('unknown')
  })

  it('模型三角面计入总预算并触发超限', () => {
    const scene = {
      nodes: [meshNode('a', { kind: 'model', modelId: 'model_1', meshKey: 'mesh_0' })],
    }

    const result = computeSceneBudget(scene, {
      measureBytes: false,
      limits: { maxTriangles: 1000 },
      modelCatalog: { models: { model_1: { triangleCount: 5000 } } },
    })

    expect(result.ok).toBe(false)
    expect(result.violations).toContainEqual(
      expect.objectContaining({ metric: 'triangles', value: 5000, limit: 1000 }),
    )
  })
})
