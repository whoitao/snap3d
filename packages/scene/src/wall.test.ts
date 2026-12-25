import {
  computeAssetMetrics,
  estimateTriangles,
  scaleEditableGeometry,
  validateWallOpenings,
  type WallGeometry,
  type WallOpening,
} from '@snap3d/shared'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { buildWallGeometry } from './geometry/wall'

function wall(
  openings: WallOpening[] = [],
  params: WallGeometry['params'] = { width: 4, height: 3, thickness: 0.2, archSegments: 16 },
): WallGeometry {
  return { kind: 'procedural', shape: 'wall', params, openings }
}

function windowAt(x: number, y: number, width = 1, height = 1): WallOpening {
  return { id: `w_${x}`, kind: 'window', shape: 'rect', x, y, width, height }
}

function archWindowAt(x: number, y: number, width = 1.2, height = 1.4, id = `a_${x}`): WallOpening {
  return { id, kind: 'window', shape: 'arch', x, y, width, height }
}

function doorAt(
  x: number,
  width = 1,
  height = 2.1,
  shape: 'rect' | 'arch' = 'rect',
  id = `d_${x}`,
): WallOpening {
  return { id, kind: 'door', shape, x, y: 0, width, height }
}

function triangleCount(geometry: ReturnType<typeof buildWallGeometry>): number {
  return (geometry.index?.count ?? geometry.attributes.position.count) / 3
}

describe('2A 墙体几何', () => {
  it('无洞口时是一块矩形墙，三角面与注册表估值一致', () => {
    const geometry = buildWallGeometry(wall())
    expect(triangleCount(geometry)).toBe(12)
    expect(estimateTriangles('wall', { width: 4, height: 3, thickness: 0.2 }).triangles).toBe(12)

    const box = geometry.boundingBox!
    expect(box.min.x).toBeCloseTo(-2)
    expect(box.min.y).toBeCloseTo(-1.5)
    expect(box.min.z).toBeCloseTo(-0.1)
    expect(box.max.x).toBeCloseTo(2)
    expect(box.max.y).toBeCloseTo(1.5)
    expect(box.max.z).toBeCloseTo(0.1)
    geometry.dispose()
  })

  it('窗洞生成真实洞口；估算值为保守上界，包围盒不随洞口变化', () => {
    const one = buildWallGeometry(wall([windowAt(1.2, 0.8)]))
    expect(triangleCount(one)).toBe(32)
    expect(
      estimateTriangles('wall', { width: 4, height: 3, thickness: 0.2 }, { openingCount: 1 })
        .triangles,
    ).toBe(32)
    one.dispose()

    const two = buildWallGeometry(wall([windowAt(1.2, 0.8), windowAt(2.8, 0.8)]))
    const twoTriangles = triangleCount(two)
    expect(twoTriangles).toBeGreaterThan(32)
    expect(twoTriangles).toBeLessThanOrEqual(
      estimateTriangles('wall', { width: 4, height: 3, thickness: 0.2 }, { openingCount: 2 })
        .triangles,
    )
    expect(two.boundingBox!.max.x - two.boundingBox!.min.x).toBeCloseTo(4)
    expect(two.boundingBox!.max.y - two.boundingBox!.min.y).toBeCloseTo(3)
    expect(two.boundingBox!.max.z - two.boundingBox!.min.z).toBeCloseTo(0.2)
    two.dispose()
  })

  it('落地门洞是外轮廓缺口，包围盒仍是整墙', () => {
    const geometry = buildWallGeometry(wall([doorAt(2)]))
    const triangles = triangleCount(geometry)
    expect(triangles).toBeGreaterThan(12)
    expect(triangles).toBeLessThanOrEqual(
      estimateTriangles('wall', { width: 4, height: 3, thickness: 0.2 }, { openingCount: 1 })
        .triangles,
    )
    const box = geometry.boundingBox!
    expect(box.max.y - box.min.y).toBeCloseTo(3)
    expect(box.max.z - box.min.z).toBeCloseTo(0.2)
    geometry.dispose()
  })

  it('圆形窗洞按整圆采样，直径取宽度，三角面估算仍是上界', () => {
    const circle: WallOpening = {
      id: 'c_1',
      kind: 'window',
      shape: 'circle',
      x: 2,
      y: 0.9,
      width: 1.2,
      height: 1.2,
    }
    const mesh = buildWallGeometry(wall([circle]))
    const triangles = triangleCount(mesh)
    expect(triangles).toBeGreaterThan(32)
    expect(triangles).toBeLessThanOrEqual(
      estimateTriangles(
        'wall',
        { width: 4, height: 3, thickness: 0.2, archSegments: 16 },
        { openingCount: 1, archOpeningCount: 2 },
      ).triangles,
    )

    // 圆形的高度字段不参与几何：同直径、不同高度生成同样的网格
    const other = buildWallGeometry(wall([{ ...circle, height: 2.4 }]))
    expect(triangleCount(other)).toBe(triangles)
    expect(other.attributes.position.count).toBe(mesh.attributes.position.count)
    mesh.dispose()
    other.dispose()

    // 圆形不支持门洞：非法数据被跳过，而不是让整面墙消失
    const door = buildWallGeometry(wall([{ ...circle, id: 'c_d', kind: 'door', y: 0 }]))
    expect(triangleCount(door)).toBe(12)
    door.dispose()
  })

  it('拱形窗/拱门按段数细分，三角面估算仍是上界', () => {
    const archWindow = buildWallGeometry(wall([archWindowAt(2, 0.9)]))
    const archWindowTriangles = triangleCount(archWindow)
    expect(archWindowTriangles).toBeGreaterThan(32)
    expect(archWindowTriangles).toBeLessThanOrEqual(
      estimateTriangles(
        'wall',
        { width: 4, height: 3, thickness: 0.2, archSegments: 16 },
        { openingCount: 1, archOpeningCount: 1 },
      ).triangles,
    )
    archWindow.dispose()

    const rectDoor = buildWallGeometry(wall([doorAt(2)]))
    const archDoor = buildWallGeometry(wall([doorAt(2, 1, 2.1, 'arch')]))
    const archDoorTriangles = triangleCount(archDoor)
    expect(archDoorTriangles).toBeGreaterThan(triangleCount(rectDoor))
    rectDoor.dispose()
    expect(archDoorTriangles).toBeLessThanOrEqual(
      estimateTriangles(
        'wall',
        { width: 4, height: 3, thickness: 0.2, archSegments: 16 },
        { openingCount: 1, archOpeningCount: 1 },
      ).triangles,
    )
    archDoor.dispose()
  })

  it('洞口在几何里真的透光：射线穿过洞口中心不命中，墙体区域命中', () => {
    const cases: Array<{ opening: WallOpening; x: number; y: number }> = [
      { opening: windowAt(2, 0.9), x: 0, y: 0.9 + 0.5 - 1.5 },
      { opening: doorAt(2), x: 0, y: 2.1 / 2 - 1.5 },
      { opening: archWindowAt(2, 0.9, 1.2, 1.4), x: 0, y: 0.9 + 0.7 - 1.5 },
      { opening: doorAt(2, 1, 3), x: 0, y: 0 },
      { opening: doorAt(2, 1.2, 3, 'arch'), x: 0, y: 1.4 },
    ]
    for (const item of cases) {
      const geometry = buildWallGeometry(wall([item.opening]))
      const mesh = new THREE.Mesh(geometry)
      mesh.updateMatrixWorld()
      const raycaster = new THREE.Raycaster(
        new THREE.Vector3(item.x, item.y, 2),
        new THREE.Vector3(0, 0, -1),
      )
      expect(raycaster.intersectObject(mesh)).toHaveLength(0)

      raycaster.set(new THREE.Vector3(1.5, 0, 2), new THREE.Vector3(0, 0, -1))
      expect(raycaster.intersectObject(mesh).length).toBeGreaterThan(0)
      geometry.dispose()
    }
  })

  it('通高门洞把墙拆成片段后仍是整墙包围盒，拱肩保留材料', () => {
    const rect = buildWallGeometry(wall([doorAt(2, 1, 3)]))
    expect(triangleCount(rect)).toBe(24)
    expect(rect.boundingBox!.max.y - rect.boundingBox!.min.y).toBeCloseTo(3)
    rect.dispose()

    const arch = buildWallGeometry(wall([doorAt(2, 1.2, 3, 'arch')]))
    expect(triangleCount(arch)).toBeLessThanOrEqual(
      estimateTriangles(
        'wall',
        { width: 4, height: 3, thickness: 0.2, archSegments: 16 },
        { openingCount: 1, archOpeningCount: 1 },
      ).triangles,
    )

    // 拱肩（洞口上方两侧）仍有墙体：局部 x=0.5、y=1.4 处应命中。
    const mesh = new THREE.Mesh(arch)
    mesh.updateMatrixWorld()
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(0.5, 1.4, 2),
      new THREE.Vector3(0, 0, -1),
    )
    expect(raycaster.intersectObject(mesh).length).toBeGreaterThan(0)
    arch.dispose()
  })

  it('贴边/越界洞口被跳过，不会生成自交轮廓', () => {
    const geometry = buildWallGeometry(
      wall([
        { id: 'bad', kind: 'window', shape: 'rect', x: 0.2, y: 0.8, width: 1, height: 1 },
        windowAt(2, 1),
      ]),
    )
    expect(triangleCount(geometry)).toBe(32)
    geometry.dispose()
  })

  it('素材指标按墙体外廓计算，洞口不参与 AABB', () => {
    const meta = computeAssetMetrics(wall([windowAt(2, 1)]))
    expect(meta.bbox.size).toEqual([4, 3, 0.2])
    expect(meta.metrics.triangles).toBe(32)
  })

  it('缩放墙体和洞口保持相对位置', () => {
    const scaled = scaleEditableGeometry(wall([windowAt(2, 1)]), 0.01) as WallGeometry
    expect(scaled.params).toEqual({
      width: 0.04,
      height: 0.03,
      thickness: 0.002,
      archSegments: 16,
    })
    expect(scaled.openings[0]).toMatchObject({ x: 0.02, y: 0.01, width: 0.01, height: 0.01 })
  })
})

describe('墙体洞口约束', () => {
  it('合法洞口没有错误', () => {
    expect(validateWallOpenings(4, 3, [windowAt(2, 1)])).toEqual([])
  })

  it('门洞必须落地，通高门洞合法，拱洞高度够半圆', () => {
    const issues = validateWallOpenings(4, 3, [
      { ...doorAt(1), y: 0.2, id: 'sill' },
      { ...doorAt(2, 1, 3.2), id: 'too_tall' },
      { ...archWindowAt(3, 1), height: 0.4, id: 'arch' },
    ])
    expect(issues.some((issue) => issue.code === 'door_sill' && issue.openingId === 'sill')).toBe(
      true,
    )
    expect(
      issues.some((issue) => issue.code === 'out_of_bounds' && issue.openingId === 'too_tall'),
    ).toBe(true)
    expect(
      issues.some((issue) => issue.code === 'arch_too_short' && issue.openingId === 'arch'),
    ).toBe(true)

    expect(
      validateWallOpenings(4, 3, [doorAt(1), doorAt(3, 1, 3), windowAt(2, 1, 0.8, 1)]),
    ).toEqual([])
  })

  it('门洞与窗洞重叠同样报错', () => {
    const issues = validateWallOpenings(4, 3, [
      doorAt(2, 1.2),
      { ...windowAt(2, 0.9, 1, 1), id: 'overlap' },
    ])
    expect(issues.some((issue) => issue.code === 'overlap' && issue.openingId === 'overlap')).toBe(
      true,
    )
  })

  it('越界与重叠分别报错', () => {
    const issues = validateWallOpenings(4, 3, [
      { ...windowAt(0.2, 1), id: 'a' },
      { ...windowAt(2, 1), id: 'b' },
      { ...windowAt(2.5, 1), id: 'c' },
    ])
    expect(issues.some((issue) => issue.code === 'out_of_bounds' && issue.openingId === 'a')).toBe(
      true,
    )
    expect(issues.some((issue) => issue.code === 'overlap' && issue.openingId === 'c')).toBe(true)
  })
})
