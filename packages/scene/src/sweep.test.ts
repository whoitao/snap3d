import {
  createDefaultSweepGeometry,
  estimateSweepTriangles,
  sweepGeometrySchema,
  type SweepGeometry,
} from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import { estimateTriangleCount, getGroundOffset, type Scene } from './index'
import { buildSweepGeometry } from './geometry/sweep'

function sweep(patch: Partial<SweepGeometry> = {}): SweepGeometry {
  return {
    ...createDefaultSweepGeometry(),
    tubularSegments: 8,
    radialSegments: 4,
    ...patch,
  }
}

describe('sweep geometry', () => {
  it('默认参数通过 schema', () => {
    expect(sweepGeometrySchema.safeParse(createDefaultSweepGeometry()).success).toBe(true)
  })

  it('三角面估算包含开放端盖', () => {
    expect(estimateSweepTriangles({ tubularSegments: 10, radialSegments: 6, closed: false })).toBe(
      10 * 6 * 2 + 6 * 2,
    )
    expect(estimateSweepTriangles({ tubularSegments: 10, radialSegments: 6, closed: true })).toBe(
      10 * 6 * 2,
    )
  })

  it('开放曲线补两端圆盘，闭合曲线不补', () => {
    const open = buildSweepGeometry(sweep())
    // 管体 (8+1)×(4+1)，两端圆盘各 (4+2) 顶点。
    expect(open.getAttribute('position').count).toBe(9 * 5 + 2 * 6)

    const closed = buildSweepGeometry(
      sweep({
        closed: true,
        points: [
          [0, 0, 0],
          [0.1, 0, 0],
          [0, 0.1, 0],
        ],
      }),
    )
    expect(closed.getAttribute('position').count).toBe(9 * 5)
  })

  it('折线模式同样可构建', () => {
    const geometry = buildSweepGeometry(sweep({ curve: 'polyline' }))
    const position = geometry.getAttribute('position')
    expect(position.count).toBeGreaterThan(0)
    for (let index = 0; index < position.count; index += 1) {
      expect(Number.isFinite(position.getX(index))).toBe(true)
    }
  })

  it('落地抬升按最低点与管半径计算', () => {
    const node = {
      id: 'n_sweep',
      type: 'mesh' as const,
      name: 'sweep',
      parentId: null,
      transform: {
        position: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0, 1] as [number, number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
      geometry: sweep({
        radius: 0.02,
        points: [
          [0, -0.05, 0],
          [0.1, 0.05, 0],
        ],
      }),
      materialId: null,
      visible: true,
      locked: false,
      castShadow: true,
      receiveShadow: true,
    }
    expect(getGroundOffset(node)).toBeCloseTo(0.07, 6)

    const scene = { nodes: [node] } as Scene
    expect(estimateTriangleCount(scene)).toBe(estimateSweepTriangles(node.geometry))
  })
})
