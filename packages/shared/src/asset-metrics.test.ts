import { describe, expect, it } from 'vitest'

import { computeAssetMetrics } from './asset-metrics'
import { DEFAULT_MATERIAL_PARAMS, compositeGeometrySchema, type CompositeGeometry } from './content'

type NodeInput = Record<string, unknown>

function composite(nodes: NodeInput[]): CompositeGeometry {
  return compositeGeometrySchema.parse({ kind: 'composite', nodes })
}

function mesh(id: string, overrides: NodeInput = {}): NodeInput {
  return {
    id,
    name: id,
    parentId: null,
    type: 'mesh',
    transform: {
      position: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    geometry: {
      kind: 'primitive',
      shape: 'box',
      params: { width: 2, height: 4, depth: 6 },
    },
    visible: true,
    castShadow: true,
    receiveShadow: true,
    ...overrides,
  }
}

describe('C2 computeAssetMetrics', () => {
  it('primitive 包围盒、锚点与三角面来自注册表', () => {
    const { bbox, anchors, metrics } = computeAssetMetrics({
      kind: 'primitive',
      shape: 'box',
      params: { width: 2, height: 4, depth: 6 },
    })

    expect(bbox).toEqual({
      min: [-1, -2, -3],
      max: [1, 2, 3],
      size: [2, 4, 6],
      center: [0, 0, 0],
    })
    expect(anchors.ground).toEqual([0, -2, 0])
    expect(anchors.top).toEqual([0, 2, 0])
    expect(anchors.front).toEqual([0, 0, 3])
    expect(anchors.left).toEqual([-1, 0, 0])
    expect(metrics).toEqual({
      nodes: 1,
      groups: 0,
      meshes: 1,
      triangles: 12,
      materials: 0,
      textures: 0,
    })
  })

  it('扇形圆锥按弧角收缩包围盒，并计入两个剖面', () => {
    const { bbox, metrics } = computeAssetMetrics({
      kind: 'primitive',
      shape: 'cone',
      params: { radius: 1, height: 2, arcAngle: 90, radialSegments: 32 },
    })

    expect(bbox.min).toEqual([-0.707107, -1, 0])
    expect(bbox.max).toEqual([0.707107, 1, 1])
    expect(metrics.triangles).toBe(66)
  })

  it('节点平移与旋转参与世界包围盒计算', () => {
    const { bbox } = computeAssetMetrics(
      composite([
        mesh('n_box', {
          transform: {
            position: [1, 2, 3],
            rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
            scale: [1, 1, 1],
          },
        }),
      ]),
    )

    // 绕 Z 轴 90°：宽度 2 转到 Y 轴，高度 4 转到 X 轴。
    expect(bbox).toEqual({
      min: [-1, 1, 0],
      max: [3, 3, 6],
      size: [4, 2, 6],
      center: [1, 2, 3],
    })
  })

  it('父子变换按层级累乘', () => {
    const { bbox } = computeAssetMetrics(
      composite([
        {
          id: 'n_group',
          name: 'group',
          parentId: null,
          type: 'group',
          transform: {
            position: [1, 0, 0],
            rotation: [0, 0, 0, 1],
            scale: [1, 1, 1],
          },
          visible: true,
          castShadow: true,
          receiveShadow: true,
        },
        mesh('n_child', {
          parentId: 'n_group',
          transform: {
            position: [0, 1, 0],
            rotation: [0, 0, 0, 1],
            scale: [1, 1, 1],
          },
        }),
      ]),
    )

    expect(bbox.min).toEqual([0, -1, -3])
    expect(bbox.max).toEqual([2, 3, 3])
    expect(bbox.center).toEqual([1, 1, 0])
  })

  it('球体缩放后的解析包围盒不受旋转过估影响', () => {
    const { bbox } = computeAssetMetrics(
      composite([
        mesh('n_sphere', {
          transform: {
            position: [0, 1, 0],
            rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
            scale: [2, 1, 1],
          },
          geometry: {
            kind: 'primitive',
            shape: 'sphere',
            params: { radius: 0.5, widthSegments: 8, heightSegments: 8 },
          },
        }),
      ]),
    )

    // 半径 0.5 缩放到 1：局部 X 缩放经 90° 旋转后落到世界 Y 轴。
    expect(bbox.min).toEqual([-0.5, 0, -0.5])
    expect(bbox.max).toEqual([0.5, 2, 0.5])
  })

  it('材质按参数去重、贴图按路径去重', () => {
    const base = {
      kind: 'composite' as const,
      nodes: [
        mesh('n_a', { material: { map: 'textures/a.png' } }),
        mesh('n_b', { material: { map: 'textures/a.png' } }),
        mesh('n_c', { material: { map: 'textures/a.png', normalMap: 'textures/b.png' } }),
      ],
    }

    const { metrics } = computeAssetMetrics(compositeGeometrySchema.parse(base))

    expect(metrics.nodes).toBe(3)
    expect(metrics.meshes).toBe(3)
    expect(metrics.groups).toBe(0)
    expect(metrics.triangles).toBe(36)
    expect(metrics.materials).toBe(2)
    expect(metrics.textures).toBe(2)
  })

  it('primitive 带材质参数时统计材质与贴图', () => {
    const { metrics } = computeAssetMetrics(
      {
        kind: 'primitive',
        shape: 'box',
        params: { width: 1, height: 1, depth: 1 },
      },
      { ...DEFAULT_MATERIAL_PARAMS, map: 'textures/wood.png' },
    )

    expect(metrics.materials).toBe(1)
    expect(metrics.textures).toBe(1)
  })

  it('空组合返回零包围盒与零锚点', () => {
    const { bbox, anchors, metrics } = computeAssetMetrics(
      composite([
        {
          id: 'n_group',
          name: 'group',
          parentId: null,
          type: 'group',
          transform: {
            position: [0, 0, 0],
            rotation: [0, 0, 0, 1],
            scale: [1, 1, 1],
          },
          visible: true,
          castShadow: true,
          receiveShadow: true,
        },
      ]),
    )

    expect(bbox.size).toEqual([0, 0, 0])
    expect(anchors.center).toEqual([0, 0, 0])
    expect(metrics).toEqual({
      nodes: 1,
      groups: 1,
      meshes: 0,
      triangles: 0,
      materials: 0,
      textures: 0,
      pendingModels: 0,
    })
  })
})
