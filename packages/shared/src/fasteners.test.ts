import { describe, expect, it } from 'vitest'

import { FASTENER_PART_TYPES, proceduralGeometrySchema } from './content'
import {
  fastenerPlanFromGeometry,
  inferFastenerUnit,
  planThreadedFastener,
  validateFastenerGeometry,
  visibleFastenerParamKeys,
  type FastenerPlanParams,
} from './fasteners'

const M8_PARAMS: Omit<FastenerPlanParams, 'lengthProvided'> = {
  diameter: 8,
  pitch: 1.25,
  length: 30,
  threadLength: 22,
  radialSegments: 24,
  segmentsPerTurn: 8,
}

describe('B2 紧固件计划', () => {
  it('M8×30 六角螺栓：尺寸取标准表，L1 面数 ≤4k 且 L0 更低', () => {
    const l1 = planThreadedFastener(
      { partType: 'bolt', headType: 'hex', threadGrade: 'L1' },
      M8_PARAMS,
    )
    const l0 = planThreadedFastener(
      { partType: 'bolt', headType: 'hex', threadGrade: 'L0' },
      M8_PARAMS,
    )

    expect(l1.dimensions.acrossFlats).toBe(13)
    expect(l1.dimensions.headHeight).toBe(5.3)
    expect(l1.dimensions.length).toBe(30)
    expect(l1.dimensions.pitch).toBe(1.25)
    expect(l1.dimensions.totalHeight).toBeCloseTo(35.3, 6)
    expect(l1.triangles).toBeGreaterThan(0)
    expect(l1.triangles).toBeLessThanOrEqual(4000)
    expect(l0.triangles).toBeLessThan(l1.triangles)
    expect(l0.pieces.length).toBe(l1.pieces.length)
  })

  it('五种头型轮廓不同；紧定螺钉全长螺纹且带内六角井', () => {
    const heads = ['hex', 'socket', 'pan', 'countersunk'] as const
    const radii = heads.map((headType) => {
      const plan = planThreadedFastener(
        { partType: 'screw', headType, threadGrade: 'L1' },
        { ...M8_PARAMS, length: 20, threadLength: 12 },
      )
      expect(plan.dimensions.totalHeight).toBeCloseTo(25.3, 6)
      expect(plan.triangles).toBeLessThanOrEqual(4000)
      return plan.dimensions.maxRadius
    })
    expect(new Set(radii.map((radius) => radius.toFixed(4))).size).toBe(heads.length)
  })

  it('紧定螺钉用 setScrew，并兼容旧数据的 screw + headType=set', () => {
    const legacy = planThreadedFastener(
      { partType: 'screw', headType: 'set', threadGrade: 'L1' },
      { ...M8_PARAMS, length: 12 },
    )
    const current = planThreadedFastener(
      { partType: 'setScrew', headType: 'set', threadGrade: 'L1' },
      { ...M8_PARAMS, length: 12 },
    )

    for (const plan of [legacy, current]) {
      expect(plan.dimensions.totalHeight).toBe(12)
      expect(plan.pieces.some((piece) => piece.kind === 'well')).toBe(true)
      expect(plan.pieces.filter((piece) => piece.kind === 'thread')).toHaveLength(1)
      expect(plan.triangles).toBeLessThanOrEqual(4000)
    }
    // 全长螺纹：螺纹段从杆底开始，两端各内缩一个管半径给封口球。
    const thread = (plan: typeof current) => plan.pieces.find((piece) => piece.kind === 'thread')
    expect(thread(current)?.yStart).toBe(0)
    expect(thread(legacy)?.yStart).toBe(0)
    expect(thread(current)?.height).toBeCloseTo(12 - (thread(current)?.tubeRadius ?? 0) * 2, 6)
  })

  it('M8 螺母对边 13、M8 垫圈外径 16；M8×60 螺柱两端螺纹', () => {
    const nut = planThreadedFastener(
      { partType: 'nut', headType: 'hex', threadGrade: 'L1' },
      { ...M8_PARAMS, length: 6.8 },
    )
    expect(nut.dimensions.acrossFlats).toBe(13)
    expect(nut.dimensions.totalHeight).toBe(6.8)
    expect(nut.triangles).toBe(96)

    const washer = planThreadedFastener(
      { partType: 'washer', headType: 'hex', threadGrade: 'L1' },
      { ...M8_PARAMS, length: 1.6 },
    )
    expect(washer.dimensions.washerOuter).toBe(16)
    expect(washer.dimensions.washerInner).toBe(8.4)
    expect(washer.triangles).toBe(192)

    const stud = planThreadedFastener(
      { partType: 'stud', headType: 'hex', threadGrade: 'L1' },
      { ...M8_PARAMS, length: 60, threadLength: 20 },
    )
    expect(stud.dimensions.totalHeight).toBe(60)
    expect(stud.pieces.filter((piece) => piece.kind === 'thread')).toHaveLength(2)
  })

  it('螺母/垫圈可覆盖对边、高度与三径；缺省回落到 ISO 标准值', () => {
    const nut = planThreadedFastener(
      { partType: 'nut', headType: 'hex', threadGrade: 'L1' },
      { ...M8_PARAMS, length: 30, acrossFlats: 14, nutHeight: 7.5 },
    )
    expect(nut.dimensions.acrossFlats).toBe(14)
    expect(nut.dimensions.nutHeight).toBe(7.5)
    expect(nut.dimensions.totalHeight).toBe(7.5)

    const washer = planThreadedFastener(
      { partType: 'washer', headType: 'hex', threadGrade: 'L1' },
      {
        ...M8_PARAMS,
        length: 30,
        washerInner: 9,
        washerOuter: 18,
        washerThickness: 2,
      },
    )
    expect(washer.dimensions.washerInner).toBe(9)
    expect(washer.dimensions.washerOuter).toBe(18)
    expect(washer.dimensions.washerThickness).toBe(2)
    expect(washer.dimensions.totalHeight).toBe(2)

    // 新数据完全没有 length：螺母高度/垫圈厚度取 ISO 标准值。
    const nutDefault = fastenerPlanFromGeometry({
      partType: 'nut',
      headType: 'hex',
      threadGrade: 'L1',
      params: { diameter: 8, pitch: 1.25 },
    })
    expect(nutDefault.dimensions.nutHeight).toBe(6.8)
    const washerDefault = fastenerPlanFromGeometry({
      partType: 'washer',
      headType: 'hex',
      threadGrade: 'L1',
      params: { diameter: 8, pitch: 1.25 },
    })
    expect(washerDefault.dimensions.washerThickness).toBe(1.6)
    expect(washerDefault.dimensions.washerOuter).toBe(16)
  })

  it('越界直径与长度给出可定位的校验问题', () => {
    expect(
      validateFastenerGeometry({ params: { ...M8_PARAMS, diameter: 2.5 } }, 'mm'),
    ).toMatchObject({
      field: 'diameter',
    })
    expect(
      validateFastenerGeometry({ params: { ...M8_PARAMS, diameter: 14 } }, 'mm'),
    ).toMatchObject({
      field: 'diameter',
    })
    expect(validateFastenerGeometry({ params: { ...M8_PARAMS, length: 0 } }, 'mm')).toMatchObject({
      field: 'length',
    })
    expect(
      validateFastenerGeometry({ params: { ...M8_PARAMS, threadLength: 40 } }, 'mm'),
    ).toMatchObject({ field: 'threadLength' })
    expect(
      validateFastenerGeometry(
        { partType: 'stud', params: { ...M8_PARAMS, threadLength: 40 } },
        'mm',
      ),
    ).toBeNull()
    expect(validateFastenerGeometry({ params: { ...M8_PARAMS } }, 'mm')).toBeNull()
  })

  it('螺母/垫圈/紧定螺钉的新参数有范围校验，旧数据不受影响', () => {
    const nut = { partType: 'nut' as const, params: { diameter: 8, pitch: 1.25 } }
    // 螺母高度缺省时回落 ISO，不强制填写。
    expect(validateFastenerGeometry(nut, 'mm')).toBeNull()
    expect(
      validateFastenerGeometry(
        {
          ...nut,
          params: { ...nut.params, nutHeight: 6.8 },
        },
        'mm',
      ),
    ).toBeNull()
    expect(
      validateFastenerGeometry(
        {
          ...nut,
          params: { ...nut.params, nutHeight: 30 },
        },
        'mm',
      ),
    ).toMatchObject({ field: 'nutHeight' })
    expect(
      validateFastenerGeometry(
        {
          ...nut,
          params: { ...nut.params, length: 6.8, acrossFlats: 7 },
        },
        'mm',
      ),
    ).toMatchObject({ field: 'acrossFlats' })
    expect(
      validateFastenerGeometry(
        {
          ...nut,
          params: { ...nut.params, length: 6.8, acrossFlats: 40 },
        },
        'mm',
      ),
    ).toMatchObject({ field: 'acrossFlats' })
    // 旧数据只有 length，仍通过。
    expect(
      validateFastenerGeometry({ ...nut, params: { ...nut.params, length: 6.8 } }, 'mm'),
    ).toBeNull()

    const washer = { partType: 'washer' as const, params: { diameter: 8, pitch: 1.25 } }
    expect(
      validateFastenerGeometry(
        {
          ...washer,
          params: { ...washer.params, washerThickness: 2 },
        },
        'mm',
      ),
    ).toBeNull()
    // 垫圈厚度缺省同样回落 ISO。
    expect(validateFastenerGeometry(washer, 'mm')).toBeNull()
    for (const params of [
      { washerInner: 18, washerOuter: 18, washerThickness: 2 },
      { washerInner: 6, washerOuter: 18, washerThickness: 2 },
      { washerInner: 9, washerOuter: 50, washerThickness: 2 },
      { washerInner: 9, washerOuter: 18, washerThickness: 20 },
    ]) {
      expect(
        validateFastenerGeometry(
          {
            ...washer,
            params: { ...washer.params, ...params },
          },
          'mm',
        ),
      ).toMatchObject({ field: expect.stringMatching(/^washer/) })
    }
    // 旧数据只有 length，仍通过。
    expect(
      validateFastenerGeometry({ ...washer, params: { ...washer.params, length: 1.6 } }, 'mm'),
    ).toBeNull()

    const setScrew = {
      partType: 'setScrew' as const,
      params: { ...M8_PARAMS, length: 12, threadLength: 99 },
    }
    // 紧定螺钉全长螺纹，threadLength 不参与校验。
    expect(validateFastenerGeometry(setScrew, 'mm')).toBeNull()
  })

  it('单位推断与参数显隐规则与表单一致', () => {
    expect(inferFastenerUnit(8)).toBe('mm')
    expect(inferFastenerUnit(0.8)).toBe('cm')
    expect(inferFastenerUnit(0.008)).toBe('m')

    expect([...visibleFastenerParamKeys('nut', 'hex')!]).toEqual([
      'diameter',
      'acrossFlats',
      'nutHeight',
    ])
    expect([...visibleFastenerParamKeys('washer', null)!]).toEqual([
      'diameter',
      'washerInner',
      'washerOuter',
      'washerThickness',
    ])
    expect([...visibleFastenerParamKeys('setScrew', 'set')!]).not.toContain('threadLength')
    expect(visibleFastenerParamKeys('screw', 'set')!.has('threadLength')).toBe(false)
    expect(visibleFastenerParamKeys('bolt', 'hex')!.has('threadLength')).toBe(true)
    expect(visibleFastenerParamKeys('bolt', 'hex')!.has('acrossFlats')).toBe(true)
    expect(visibleFastenerParamKeys(null, null)).toBeNull()
  })

  it('content schema 接受 setScrew 与可选覆盖尺寸', () => {
    expect(FASTENER_PART_TYPES).toContain('setScrew')
    const current = proceduralGeometrySchema.safeParse({
      kind: 'procedural',
      shape: 'threadedFastener',
      partType: 'setScrew',
      headType: 'set',
      threadGrade: 'L1',
      params: { diameter: 8, pitch: 1.25, length: 12 },
    })
    expect(current.success).toBe(true)

    const legacy = proceduralGeometrySchema.safeParse({
      kind: 'procedural',
      shape: 'threadedFastener',
      partType: 'screw',
      headType: 'set',
      threadGrade: 'L1',
      params: { diameter: 8, pitch: 1.25, length: 12 },
    })
    expect(legacy.success).toBe(true)

    const nut = proceduralGeometrySchema.safeParse({
      kind: 'procedural',
      shape: 'threadedFastener',
      partType: 'nut',
      headType: 'hex',
      threadGrade: 'L1',
      params: { diameter: 8, pitch: 1.25, acrossFlats: 14, nutHeight: 7.5 },
    })
    expect(nut.success).toBe(true)

    const washer = proceduralGeometrySchema.safeParse({
      kind: 'procedural',
      shape: 'threadedFastener',
      partType: 'washer',
      headType: 'hex',
      threadGrade: 'L1',
      params: {
        diameter: 8,
        pitch: 1.25,
        washerInner: 9,
        washerOuter: 18,
        washerThickness: 2,
      },
    })
    expect(washer.success).toBe(true)
  })

  it('fastenerPlanFromGeometry 走同一套默认值与单位推断', () => {
    const plan = fastenerPlanFromGeometry({
      partType: 'bolt',
      headType: 'hex',
      threadGrade: 'L1',
      params: { diameter: 8, pitch: 1.25, length: 30, threadLength: 22 },
    })
    expect(plan.dimensions.diameterMm).toBe(8)
    expect(plan.dimensions.totalHeight).toBeCloseTo(35.3, 6)
  })
})
