import {
  DEFAULT_MATERIAL_PARAMS,
  DEFAULT_PRIMITIVE_PARAMS,
  PRIMITIVE_SHAPES,
  estimateTriangles,
  type PrimitiveGeometry,
} from '@snap3d/shared'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import { GEOMETRY_REGISTRY, createPrimitiveGeometryObject } from './geometry'
import { createStandardMaterial } from './material'

function triangleCount(geometry: THREE.BufferGeometry): number {
  if (geometry.index) return geometry.index.count / 3
  return geometry.attributes.position.count / 3
}

function asGeometry(shape: PrimitiveGeometry['shape'], params: Record<string, number>) {
  return { kind: 'primitive', shape, params } as PrimitiveGeometry
}

const SAMPLE_PARAMS: Record<PrimitiveGeometry['shape'], Array<Record<string, number>>> = {
  box: [DEFAULT_PRIMITIVE_PARAMS.box, { width: 2.5, height: 0.4, depth: 7 }],
  wedge: [DEFAULT_PRIMITIVE_PARAMS.wedge, { width: 3, height: 1.2, depth: 4, uvRotation: 90 }],
  sphere: [
    DEFAULT_PRIMITIVE_PARAMS.sphere,
    { radius: 1.5, widthSegments: 5, heightSegments: 3 },
    { radius: 0.2, widthSegments: 128, heightSegments: 128 },
  ],
  cylinder: [
    DEFAULT_PRIMITIVE_PARAMS.cylinder,
    { radiusTop: 0.2, radiusBottom: 0.8, height: 3, radialSegments: 7 },
  ],
  cone: [
    DEFAULT_PRIMITIVE_PARAMS.cone,
    { radius: 1, height: 2, radialSegments: 5 },
    { radius: 1, height: 2, arcAngle: 90, radialSegments: 5 },
  ],
  torus: [
    DEFAULT_PRIMITIVE_PARAMS.torus,
    { radius: 1.2, tube: 0.3, radialSegments: 5, tubularSegments: 11 },
  ],
  plane: [DEFAULT_PRIMITIVE_PARAMS.plane, { width: 12, height: 7 }],
  capsule: [
    DEFAULT_PRIMITIVE_PARAMS.capsule,
    { radius: 0.5, length: 1.4, capSegments: 3, radialSegments: 9 },
  ],
  roundedBox: [
    DEFAULT_PRIMITIVE_PARAMS.roundedBox,
    { width: 2, height: 1, depth: 3, radius: 0.2, segments: 2 },
    { width: 1, height: 1, depth: 1, radius: 0.05, segments: 16 },
  ],
  trapezoidWall: [
    DEFAULT_PRIMITIVE_PARAMS.trapezoidWall,
    { width: 3, leftAngle: 90, rightAngle: 60, height: 2, depth: 0.4, uvRotation: 30 },
  ],
  cylinderWall: [
    DEFAULT_PRIMITIVE_PARAMS.cylinderWall,
    { radius: 2, height: 3, thickness: 0.3, arcAngle: 220, archSegments: 12 },
  ],
  dome: [
    DEFAULT_PRIMITIVE_PARAMS.dome,
    {
      radius: 2.4,
      height: 1.8,
      thickness: 0.15,
      radialSegments: 5,
      arcAngle: 120,
      topRadius: 0.6,
    },
  ],
}

describe('A4 几何创建与估算一致性', () => {
  it('注册表覆盖全部 primitive，且每个形状都能创建非空几何', () => {
    expect(Object.keys(GEOMETRY_REGISTRY).sort()).toEqual([...PRIMITIVE_SHAPES].sort())

    for (const shape of PRIMITIVE_SHAPES) {
      for (const params of SAMPLE_PARAMS[shape]) {
        const geometry = createPrimitiveGeometryObject(asGeometry(shape, params))

        expect(geometry.attributes.position.count, shape).toBeGreaterThan(0)
        // roundedBox（three-stdlib）、wedge（自研 BufferGeometry）与梯形墙/圆柱墙（ExtrudeGeometry）为非索引几何。
        if (
          shape === 'roundedBox' ||
          shape === 'wedge' ||
          shape === 'trapezoidWall' ||
          shape === 'cylinderWall'
        ) {
          expect(geometry.index, shape).toBeNull()
        } else {
          expect(geometry.index?.count ?? 0, shape).toBeGreaterThan(0)
        }

        const estimated = estimateTriangles(shape, params).triangles
        const actual = triangleCount(geometry)
        expect(actual, `${shape} ${JSON.stringify(params)}`).toBe(estimated)
        geometry.dispose()
      }
    }
  })

  it('新形状构造参数与直接调用 three 一致（wedge / roundedBox）', () => {
    const wedge = createPrimitiveGeometryObject(
      asGeometry('wedge', { width: 3, height: 1.2, depth: 4, uvRotation: 33 }),
    )
    const wedgeAgain = createPrimitiveGeometryObject(
      asGeometry('wedge', { width: 3, height: 1.2, depth: 4, uvRotation: 33 }),
    )
    expect(wedge.attributes.position.count).toBe(wedgeAgain.attributes.position.count)
    expect(wedge.attributes.uv?.count).toBe(wedgeAgain.attributes.uv?.count)

    const rounded = createPrimitiveGeometryObject(
      asGeometry('roundedBox', { width: 2, height: 1, depth: 3, radius: 0.2, segments: 2 }),
    )
    const direct = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5).toNonIndexed()
    expect(rounded.attributes.position.count).toBe(direct.attributes.position.count)

    wedge.dispose()
    wedgeAgain.dispose()
    rounded.dispose()
    direct.dispose()
  })

  it('三角墙洞口沿 Z 贯通，非法洞口被跳过且不产生破面', () => {
    const pierced = createPrimitiveGeometryObject({
      kind: 'primitive',
      shape: 'wedge',
      params: { width: 4, height: 3, depth: 0.4, uvRotation: 0 },
      openings: [
        { id: 'op_a', kind: 'window', shape: 'rect', x: 2, y: 0.6, width: 0.8, height: 0.8 },
      ],
    } as PrimitiveGeometry)
    expect(pierced.index).toBeNull()
    expect(triangleCount(pierced)).toBeGreaterThan(8)
    expect(triangleCount(pierced)).toBeLessThanOrEqual(
      estimateTriangles('wedge', { width: 4, height: 3, depth: 0.4 }, { openingCount: 1 })
        .triangles,
    )
    const box = pierced.boundingBox!
    expect(box.max.x - box.min.x).toBeCloseTo(4)
    expect(box.max.y - box.min.y).toBeCloseTo(3)
    expect(box.max.z - box.min.z).toBeCloseTo(0.4)
    pierced.dispose()

    // 洞口跑到三角形外（x=0.3 处斜面很低）时按无洞实体处理
    const skipped = createPrimitiveGeometryObject({
      kind: 'primitive',
      shape: 'wedge',
      params: { width: 4, height: 3, depth: 0.4, uvRotation: 0 },
      openings: [
        { id: 'op_b', kind: 'window', shape: 'rect', x: 0.3, y: 0.9, width: 0.4, height: 0.8 },
      ],
    } as PrimitiveGeometry)
    expect(triangleCount(skipped)).toBe(8)
    skipped.dispose()
  })

  it('梯形墙洞口沿 Z 贯通，越界洞口按无洞实体处理', () => {
    // 左侧 90°（垂直）、右侧 60°，高 3：右斜边在 x=3.6 处只剩 0.69 高
    const params = { width: 4, leftAngle: 90, rightAngle: 60, height: 3, depth: 0.4, uvRotation: 0 }
    const pierced = createPrimitiveGeometryObject({
      kind: 'primitive',
      shape: 'trapezoidWall',
      params,
      openings: [
        { id: 'op_a', kind: 'window', shape: 'rect', x: 2, y: 1, width: 0.8, height: 0.8 },
      ],
    } as PrimitiveGeometry)
    expect(pierced.index).toBeNull()
    expect(triangleCount(pierced)).toBeGreaterThan(12)
    expect(triangleCount(pierced)).toBeLessThanOrEqual(
      estimateTriangles('trapezoidWall', params, { openingCount: 1 }).triangles,
    )
    const box = pierced.boundingBox!
    expect(box.max.x - box.min.x).toBeCloseTo(4)
    expect(box.max.y - box.min.y).toBeCloseTo(3)
    expect(box.max.z - box.min.z).toBeCloseTo(0.4)
    pierced.dispose()

    // 洞口顶部 1.7 远超右斜边可用高度，按无洞实体处理
    const skipped = createPrimitiveGeometryObject({
      kind: 'primitive',
      shape: 'trapezoidWall',
      params,
      openings: [
        { id: 'op_b', kind: 'window', shape: 'rect', x: 3.6, y: 1.2, width: 0.3, height: 0.5 },
      ],
    } as PrimitiveGeometry)
    expect(triangleCount(skipped)).toBe(12)
    skipped.dispose()
  })

  it('圆柱墙洞口沿墙厚径向贯通，越界洞口按无洞墙体处理', () => {
    const params = { radius: 2.5, height: 2.5, thickness: 0.2, arcAngle: 360, archSegments: 16 }
    const pierced = createPrimitiveGeometryObject({
      kind: 'primitive',
      shape: 'cylinderWall',
      params,
      openings: [
        {
          id: 'op_a',
          kind: 'door',
          shape: 'rect',
          x: Math.PI * 2.5 + 0.6,
          y: 0,
          width: 1,
          height: 2,
        },
      ],
    } as PrimitiveGeometry)
    expect(triangleCount(pierced)).toBeGreaterThan(12)
    expect(triangleCount(pierced)).toBeLessThanOrEqual(
      estimateTriangles('cylinderWall', params, { openingCount: 1 }).triangles,
    )
    // 整圆：外半径 = radius + thickness/2，高度方向仍居中
    const box = pierced.boundingBox!
    expect(box.max.x).toBeCloseTo(2.6, 2)
    expect(box.min.x).toBeCloseTo(-2.6, 2)
    expect(box.max.z).toBeCloseTo(2.6, 2)
    expect(box.max.y - box.min.y).toBeCloseTo(2.5)
    pierced.dispose()

    // 洞口落在弧长范围外，被跳过：只剩按弧长切片的无洞墙体
    const quarter = { radius: 2.5, height: 2.5, thickness: 0.2, arcAngle: 90, archSegments: 16 }
    const skipped = createPrimitiveGeometryObject({
      kind: 'primitive',
      shape: 'cylinderWall',
      params: quarter,
      openings: [
        { id: 'op_b', kind: 'window', shape: 'rect', x: 5, y: 1, width: 0.8, height: 0.8 },
      ],
    } as PrimitiveGeometry)
    expect(triangleCount(skipped)).toBe(estimateTriangles('cylinderWall', quarter).triangles)
    skipped.dispose()
  })

  it('扇形圆锥以 +Z 为中心，并补齐两个径向剖面', () => {
    const geometry = createPrimitiveGeometryObject(
      asGeometry('cone', { radius: 1, height: 2, arcAngle: 90, radialSegments: 32 }),
    )
    const box = geometry.boundingBox!
    expect(box.min.x).toBeCloseTo(-Math.SQRT1_2, 6)
    expect(box.max.x).toBeCloseTo(Math.SQRT1_2, 6)
    expect(box.min.z).toBeCloseTo(0, 6)
    expect(box.max.z).toBeCloseTo(1, 6)
    expect(box.min.y).toBeCloseTo(-1, 6)
    expect(box.max.y).toBeCloseTo(1, 6)
    expect(triangleCount(geometry)).toBe(66)
    geometry.dispose()
  })

  it('穹顶是封闭壳体：底面贴 y=0、顶点到 height，厚度收进内轮廓', () => {
    const geometry = createPrimitiveGeometryObject(
      asGeometry('dome', DEFAULT_PRIMITIVE_PARAMS.dome),
    )
    const box = geometry.boundingBox!
    expect(box.min.y).toBeCloseTo(0, 6)
    expect(box.max.y).toBeCloseTo(DEFAULT_PRIMITIVE_PARAMS.dome.height!, 6)
    expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeCloseTo(
      DEFAULT_PRIMITIVE_PARAMS.dome.radius!,
      2,
    )
    geometry.dispose()
  })

  it('扇形穹顶只占一段角度，顶洞把高度截断在 topRadius 处', () => {
    const radius = 2.5
    const height = 1.5
    const sector = createPrimitiveGeometryObject(
      asGeometry('dome', {
        radius,
        height,
        thickness: 0.12,
        radialSegments: 24,
        arcAngle: 90,
        topRadius: 0,
      }),
    )
    const sectorBox = sector.boundingBox!
    // 弧段从 +Z 转到 +X：X/Z 都只落在正侧
    expect(sectorBox.min.x).toBeGreaterThanOrEqual(-1e-6)
    expect(sectorBox.min.z).toBeGreaterThanOrEqual(-1e-6)
    expect(sectorBox.max.x).toBeCloseTo(radius, 2)
    expect(sectorBox.max.z).toBeCloseTo(radius, 2)
    expect(sectorBox.max.y).toBeCloseTo(height, 6)
    sector.dispose()

    const topRadius = 0.8
    const holed = createPrimitiveGeometryObject(
      asGeometry('dome', {
        radius,
        height,
        thickness: 0.12,
        radialSegments: 24,
        arcAngle: 360,
        topRadius,
      }),
    )
    // 母线在 acos(topRadius / radius) 处截断，最高点低于完整穹顶
    const rimHeight = height * Math.sin(Math.acos(topRadius / radius))
    expect(holed.boundingBox!.max.y).toBeCloseTo(rimHeight, 4)
    expect(holed.boundingBox!.max.y).toBeLessThan(height)
    holed.dispose()
  })

  it('未知形状抛错，不静默返回空几何', () => {
    const unknown = {
      kind: 'primitive',
      shape: 'future-surface',
      params: {},
    } as unknown as PrimitiveGeometry
    expect(() => createPrimitiveGeometryObject(unknown)).toThrow(/未注册的几何形状/)
  })
})

describe('A4 材质创建', () => {
  it('standard 按参数创建 MeshStandardMaterial', () => {
    const opaque = createStandardMaterial({
      ...DEFAULT_MATERIAL_PARAMS,
      baseColor: '#c9ced6',
    })

    expect(opaque).toBeInstanceOf(THREE.MeshStandardMaterial)
    expect(opaque.side).toBe(THREE.DoubleSide)
    expect(opaque.transparent).toBe(false)
    expect(opaque.depthWrite).toBe(true)
    expect(opaque.color.getHexString()).toBe('c9ced6')

    const translucent = createStandardMaterial({
      ...DEFAULT_MATERIAL_PARAMS,
      baseColor: '#ffffff',
      metalness: 0,
      roughness: 1,
      opacity: 0.4,
      mapRepeat: [2, 3],
    })
    expect(translucent.transparent).toBe(true)
    expect(translucent.depthWrite).toBe(false)

    opaque.dispose()
    translucent.dispose()
  })
})
