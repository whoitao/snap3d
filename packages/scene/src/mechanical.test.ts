import {
  DEFAULT_PROCEDURAL_PARAMS,
  bearingPlan,
  estimateTriangles,
  involuteGearPlan,
  rackPlan,
  shaftPlan,
  sprocketPlan,
  type ProceduralGeometry,
} from '@snap3d/shared'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createProceduralGeometryObject } from './procedural'

/** 素材单位（industrial mm）参数：验证同一套计划在毫米下仍给出标准件尺寸。 */
const GEAR_MM = {
  module: 2,
  teeth: 20,
  pressureAngle: 20,
  faceWidth: 10,
  helixAngle: 0,
  samplesPerFlank: 8,
}
const RACK_MM = {
  module: 2,
  teeth: 20,
  pressureAngle: 20,
  faceWidth: 10,
  height: 10,
  samplesPerFlank: 8,
}
const SPROCKET_MM = { pitch: 12.7, teeth: 18, rollerDiameter: 7.75, thickness: 6 }
const SHAFT_MM = { diameter: 20, length: 100, radialSegments: 32 }
const PROFILE_MM = { size: 20, length: 500, capStart: 1, capEnd: 1 }
const BEARING_MM = { bore: 8, outerDiameter: 22, width: 7, ballCount: 8, ballDiameter: 3.5 }

function make<K extends ProceduralGeometry['shape']>(
  shape: K,
  params: Record<string, number> = {},
  extra: Record<string, unknown> = {},
): Extract<ProceduralGeometry, { shape: K }> {
  return {
    kind: 'procedural',
    shape,
    params: { ...(DEFAULT_PROCEDURAL_PARAMS[shape] as Record<string, number>), ...params },
    ...extra,
  } as Extract<ProceduralGeometry, { shape: K }>
}

function triangles(geometry: THREE.BufferGeometry): number {
  return (geometry.index?.count ?? geometry.attributes.position.count) / 3
}

function size(geometry: THREE.BufferGeometry): THREE.Vector3 {
  geometry.computeBoundingBox()
  return geometry.boundingBox!.getSize(new THREE.Vector3())
}

function expectFinite(geometry: THREE.BufferGeometry): void {
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.array.length; i += 1) {
    expect(Number.isFinite(position.array[i])).toBe(true)
  }
  expect(geometry.getAttribute('normal')).toBeDefined()
  expect(geometry.getAttribute('uv')).toBeDefined()
}

describe('B3 机械零件几何', () => {
  it('m2 z20 直齿轮：分度圆 40 / 齿顶圆 44，厚度与三角面预算', () => {
    const plan = involuteGearPlan(GEAR_MM)
    expect(plan.pitchRadius * 2).toBeCloseTo(40, 6)
    expect(plan.tipRadius * 2).toBeCloseTo(44, 6)

    const mesh = createProceduralGeometryObject(make('involuteGear', GEAR_MM))
    const box = size(mesh)
    expect(box.x).toBeCloseTo(44, 1)
    expect(box.z).toBeCloseTo(44, 1)
    expect(box.y).toBeCloseTo(10, 6)
    expect(triangles(mesh)).toBeLessThanOrEqual(3000)
    expect(triangles(mesh)).toBeLessThanOrEqual(
      estimateTriangles('involuteGear', GEAR_MM).triangles,
    )
    expectFinite(mesh)
  })

  it('z20+z40 中心距 60，六齿轮箱三角面 < 20k', () => {
    const pinion = involuteGearPlan(GEAR_MM)
    const wheel = involuteGearPlan({ ...GEAR_MM, teeth: 40 })
    expect(pinion.pitchRadius + wheel.pitchRadius).toBeCloseTo(60, 6)

    const total = [20, 20, 20, 30, 30, 40]
      .map((teeth) =>
        triangles(createProceduralGeometryObject(make('involuteGear', { ...GEAR_MM, teeth }))),
      )
      .reduce((sum, value) => sum + value, 0)
    expect(total).toBeLessThan(20000)
  })

  it('斜齿轮 ≤ 5k 三角面且带扭转', () => {
    const mesh = createProceduralGeometryObject(
      make('involuteGear', { ...GEAR_MM, helixAngle: 20 }),
    )
    expect(triangles(mesh)).toBeLessThanOrEqual(5000)
    expectFinite(mesh)
  })

  it('bore + 键槽可生成且不破面', () => {
    const mesh = createProceduralGeometryObject(
      make('involuteGear', { ...GEAR_MM, bore: 8, keywayWidth: 3, keywayDepth: 2 }),
    )
    expectFinite(mesh)
    expect(triangles(mesh)).toBeGreaterThan(0)
  })

  it('齿条长度 / 高度 / 宽度与预算', () => {
    const plan = rackPlan(RACK_MM)
    const mesh = createProceduralGeometryObject(make('rack', RACK_MM))
    const box = size(mesh)
    expect(box.x).toBeCloseTo(plan.length, 3)
    expect(box.y).toBeCloseTo(plan.height, 3)
    expect(box.z).toBeCloseTo(plan.faceWidth, 3)
    expect(triangles(mesh)).toBeLessThanOrEqual(estimateTriangles('rack', RACK_MM).triangles)
    expectFinite(mesh)
  })

  it('链轮尺寸与预算', () => {
    const plan = sprocketPlan(SPROCKET_MM)
    const mesh = createProceduralGeometryObject(make('sprocket', SPROCKET_MM))
    const box = size(mesh)
    expect(box.x).toBeLessThanOrEqual(plan.tipRadius * 2 + 1e-6)
    expect(box.x).toBeGreaterThan(plan.rootRadius * 2)
    expect(box.y).toBeCloseTo(plan.thickness, 6)
    expect(triangles(mesh)).toBeLessThanOrEqual(
      estimateTriangles('sprocket', SPROCKET_MM).triangles,
    )
    expectFinite(mesh)
  })

  it('轴长 / 直径与预算', () => {
    const plan = shaftPlan(SHAFT_MM)
    const mesh = createProceduralGeometryObject(make('shaft', SHAFT_MM))
    const box = size(mesh)
    expect(box.y).toBeCloseTo(plan.length, 6)
    expect(box.x).toBeCloseTo(plan.diameter, 6)
    expect(triangles(mesh)).toBeLessThanOrEqual(estimateTriangles('shaft', SHAFT_MM).triangles)
    expectFinite(mesh)
  })

  it('2020 型材截面 20×20、长度 1000 ≤ 2k 三角面，端盖可开', () => {
    const mesh = createProceduralGeometryObject(
      make('extrusionProfile', { ...PROFILE_MM, length: 1000 }, { series: '2020' }),
    )
    const box = size(mesh)
    expect(box.x).toBeCloseTo(20, 6)
    expect(box.z).toBeCloseTo(20, 6)
    expect(box.y).toBeCloseTo(1000, 6)
    expect(triangles(mesh)).toBeLessThanOrEqual(2000)
    expectFinite(mesh)

    const open = createProceduralGeometryObject(
      make(
        'extrusionProfile',
        { ...PROFILE_MM, length: 300, capStart: 0, capEnd: 0 },
        { series: '4040' },
      ),
    )
    expect(triangles(open)).toBeLessThan(triangles(mesh))
    expectFinite(open)

    // 插进米制场景后 size / length 一并换算，截面仍是 2020 的 20 mm。
    const scaled = createProceduralGeometryObject(
      make(
        'extrusionProfile',
        { size: 0.02, length: 0.5, capStart: 1, capEnd: 1 },
        { series: '2020' },
      ),
    )
    const scaledBox = size(scaled)
    expect(scaledBox.x).toBeCloseTo(0.02, 6)
    expect(scaledBox.z).toBeCloseTo(0.02, 6)
    expect(scaledBox.y).toBeCloseTo(0.5, 6)
  })

  it('轴承 608：外径 22 / 内径 8 / 宽 7，三角面 ≤ 8k', () => {
    const plan = bearingPlan(BEARING_MM)
    const mesh = createProceduralGeometryObject(make('bearing', BEARING_MM))
    const box = size(mesh)
    expect(box.x).toBeCloseTo(plan.outerDiameter, 5)
    expect(box.z).toBeCloseTo(plan.outerDiameter, 5)
    expect(box.y).toBeCloseTo(plan.width, 5)
    expect(triangles(mesh)).toBeLessThanOrEqual(8000)
    expect(triangles(mesh)).toBeLessThanOrEqual(estimateTriangles('bearing', BEARING_MM).triangles)
    expectFinite(mesh)

    const large = createProceduralGeometryObject(
      make('bearing', { bore: 20, outerDiameter: 47, width: 14, ballCount: 10, ballDiameter: 7 }),
    )
    const largeBox = size(large)
    expect(largeBox.x).toBeCloseTo(47, 5)
    expect(largeBox.y).toBeCloseTo(14, 5)
    expectFinite(large)
  })

  it('场景米制默认值直接生成真实尺寸（回归：毫米下限污染米制参数）', () => {
    // 这些值曾经被 Math.max(0.5 / 1 / bore+1 …) 抬成 0.5–1 m 的巨物。
    const gear = size(createProceduralGeometryObject(make('involuteGear')))
    expect(gear.x).toBeCloseTo(0.044, 6)
    expect(gear.y).toBeCloseTo(0.01, 6)

    const rack = size(createProceduralGeometryObject(make('rack')))
    expect(rack.x).toBeCloseTo(Math.PI * 0.002 * 20, 6)
    expect(rack.y).toBeCloseTo(0.01, 6)
    expect(rack.z).toBeCloseTo(0.01, 6)

    const sprocket = size(createProceduralGeometryObject(make('sprocket')))
    expect(sprocket.y).toBeCloseTo(0.006, 6)

    const bearing = size(createProceduralGeometryObject(make('bearing')))
    expect(bearing.x).toBeCloseTo(0.022, 5)
    expect(bearing.y).toBeCloseTo(0.007, 5)

    const shaft = size(createProceduralGeometryObject(make('shaft')))
    expect(shaft.x).toBeCloseTo(0.02, 6)
    expect(shaft.y).toBeCloseTo(0.1, 6)

    const profile = size(createProceduralGeometryObject(make('extrusionProfile')))
    expect(profile.x).toBeCloseTo(0.02, 6)
    expect(profile.y).toBeCloseTo(0.5, 6)
  })
})
