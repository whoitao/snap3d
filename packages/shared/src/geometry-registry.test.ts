import { describe, expect, it } from 'vitest'

import {
  DEFAULT_MATERIAL_PARAMS,
  DEFAULT_PRIMITIVE_PARAMS,
  DEFAULT_PROCEDURAL_PARAMS,
  DEFAULT_REVOLUTION_PROFILE,
  PRIMITIVE_SHAPES,
  PROCEDURAL_SHAPES,
  REVOLUTION_PROFILES,
  materialParamsSchema,
  primitiveGeometrySchema,
  proceduralGeometrySchema,
  type PrimitiveShape,
  type ProceduralShape,
  type RevolutionProfile,
} from './content'
import {
  GEOMETRY_SHAPES,
  PREVIEW_SEGMENT_MAX,
  PREVIEW_SEGMENT_MIN,
  PROCEDURAL_GEOMETRY_DEFS,
  PROCEDURAL_GEOMETRY_SHAPES,
  UNKNOWN_GEOMETRY_TRIANGLE_BOUND,
  createDefaultGeometryParams,
  estimateTriangles,
  getGeometryDefinition,
  previewGeometryParams,
  previewSegmentCount,
  scaleGeometryParams,
  validateGeometryParams,
} from './geometry-registry'
import {
  MATERIAL_DEFS,
  activePhysicalFeatures,
  applyMaterialSurfacePreset,
  getMaterialDefinition,
  getMaterialSurfacePreset,
  hasPhysicalMaterialParams,
} from './material-registry'

function geometryWith(shape: PrimitiveShape, params: Record<string, number>) {
  return { kind: 'primitive' as const, shape, params } as unknown as Parameters<
    typeof primitiveGeometrySchema.parse
  >[0]
}

/**
 * 机械参数元数据用场景米制，而落库 schema 用宽松的毫米量级上限；
 * 取一个同时越过两者上限的值，验证越界会被拒绝。
 */
function beyondMax(param: { valueType: string; max: number; step: number }): number {
  return param.valueType === 'length' ? param.max * 1000 + param.step : param.max + 1
}

/** 后台 industrial 素材的毫米默认值；乘 0.001 后应与场景米制默认值一致。 */
const MECHANICAL_MM_DEFAULTS: Record<string, Record<string, number>> = {
  involuteGear: {
    module: 2,
    teeth: 20,
    pressureAngle: 20,
    faceWidth: 10,
    helixAngle: 0,
    samplesPerFlank: 8,
  },
  rack: { module: 2, teeth: 20, pressureAngle: 20, faceWidth: 10, height: 10, samplesPerFlank: 8 },
  sprocket: { pitch: 12.7, teeth: 18, rollerDiameter: 7.75, thickness: 6 },
  shaft: { diameter: 20, length: 100, radialSegments: 32 },
  extrusionProfile: { size: 20, length: 500, capStart: 1, capEnd: 1 },
  bearing: { bore: 8, outerDiameter: 22, width: 7, ballCount: 8, ballDiameter: 3.5 },
}

describe('A4 几何注册表', () => {
  it('覆盖全部 primitive，且顺序与 PRIMITIVE_SHAPES 一致', () => {
    expect(GEOMETRY_SHAPES).toEqual([...PRIMITIVE_SHAPES])

    for (const shape of PRIMITIVE_SHAPES) {
      const definition = getGeometryDefinition(shape)
      expect(definition, shape).not.toBeNull()
      expect(definition?.shape).toBe(shape)
      expect(definition?.params.length).toBeGreaterThan(0)
    }

    expect(getGeometryDefinition('future-surface')).toBeNull()
  })

  it('参数元数据完整且默认值与 Zod/defaults 对齐', () => {
    for (const shape of PRIMITIVE_SHAPES) {
      const definition = getGeometryDefinition(shape)!
      const defaults = createDefaultGeometryParams(shape)

      expect(defaults).toEqual(DEFAULT_PRIMITIVE_PARAMS[shape])
      expect(definition.defaults).toEqual(DEFAULT_PRIMITIVE_PARAMS[shape])

      for (const param of definition.params) {
        expect(param.required).toBe(true)
        expect(param.min, `${shape}.${param.key}`).toBeLessThan(param.max)
        expect(param.step).toBeGreaterThan(0)
        expect(param.default).toBe(defaults[param.key])
        if (param.integer) {
          expect(Number.isInteger(param.min)).toBe(true)
          expect(Number.isInteger(param.max)).toBe(true)
          expect(Number.isInteger(param.default)).toBe(true)
        }
      }

      // 默认参数必须能通过落库 schema。
      expect(primitiveGeometrySchema.safeParse(geometryWith(shape, defaults)).success).toBe(true)
    }
  })

  it('元数据边界与 Zod schema 一致（默认、上下限可用，越界/非整数被拒）', () => {
    for (const shape of PRIMITIVE_SHAPES) {
      const definition = getGeometryDefinition(shape)!

      for (const param of definition.params) {
        const base = { ...DEFAULT_PRIMITIVE_PARAMS[shape] }

        const atMin = { ...base, [param.key]: param.min }
        const atMax = { ...base, [param.key]: param.max }
        expect(
          primitiveGeometrySchema.safeParse(geometryWith(shape, atMin)).success,
          `${shape}.${param.key} min ${param.min}`,
        ).toBe(true)
        expect(
          primitiveGeometrySchema.safeParse(geometryWith(shape, atMax)).success,
          `${shape}.${param.key} max ${param.max}`,
        ).toBe(true)

        const below = { ...base, [param.key]: param.min - 1 }
        const above = { ...base, [param.key]: beyondMax(param) }
        expect(
          primitiveGeometrySchema.safeParse(geometryWith(shape, below)).success,
          `${shape}.${param.key} below`,
        ).toBe(false)
        expect(
          primitiveGeometrySchema.safeParse(geometryWith(shape, above)).success,
          `${shape}.${param.key} above`,
        ).toBe(false)

        if (param.integer) {
          const fractional = { ...base, [param.key]: param.min + 0.5 }
          expect(
            primitiveGeometrySchema.safeParse(geometryWith(shape, fractional)).success,
            `${shape}.${param.key} fractional`,
          ).toBe(false)
        }
      }
    }
  })

  it('三角面估算：9 种形状给出精确公式值', () => {
    const cases: Array<[PrimitiveShape, Record<string, number>, number]> = [
      ['box', {}, 12],
      ['plane', {}, 2],
      ['wedge', {}, 8],
      ['sphere', {}, 960],
      ['sphere', { radius: 0.5, widthSegments: 4, heightSegments: 3 }, 16],
      ['cylinder', {}, 128],
      ['cylinder', { radiusTop: 0.5, radiusBottom: 0.5, height: 1, radialSegments: 4 }, 16],
      ['cone', {}, 64],
      ['cone', { radius: 0.5, height: 1, radialSegments: 3 }, 6],
      ['cone', { radius: 0.5, height: 1, arcAngle: 90, radialSegments: 3 }, 8],
      ['torus', {}, 2048],
      ['torus', { radius: 0.5, tube: 0.2, radialSegments: 3, tubularSegments: 3 }, 18],
      ['capsule', {}, 544],
      ['capsule', { radius: 0.3, length: 0.6, capSegments: 1, radialSegments: 3 }, 18],
      ['roundedBox', {}, 972],
      ['roundedBox', { width: 1, height: 1, depth: 1, radius: 0.08, segments: 1 }, 108],
      ['roundedBox', { width: 1, height: 1, depth: 1, radius: 0.08, segments: 16 }, 13068],
      // 圆柱墙：16N-4（N 为弧长切片数，360° → 72 片，90° → 18 片）
      ['cylinderWall', {}, 1148],
      [
        'cylinderWall',
        { radius: 2.5, height: 2.5, thickness: 0.2, arcAngle: 90, archSegments: 16 },
        284,
      ],
      // 穹顶：(2×16+3) 个母线点 → 34 段；扇形再补两个剖面（各 32 个三角形）
      ['dome', {}, 4352],
      [
        'dome',
        {
          radius: 2.5,
          height: 1.5,
          thickness: 0.12,
          topRadius: 0.6,
          arcAngle: 90,
          radialSegments: 5,
        },
        404,
      ],
    ]

    for (const [shape, params, expected] of cases) {
      const estimate = estimateTriangles(shape, params)
      expect(estimate.triangles, `${shape} ${JSON.stringify(params)}`).toBe(expected)
      expect(estimate.source).toBe('exact')
    }
  })

  it('未知形状返回保守上界并标记 unknown，参数缺失时回退默认值', () => {
    const unknown = estimateTriangles('parametric-surface', { width: 2 })
    expect(unknown).toEqual({
      triangles: UNKNOWN_GEOMETRY_TRIANGLE_BOUND,
      source: 'unknown',
    })
    expect(unknown.triangles).toBeGreaterThan(33_000)

    // 缺参/非法值回退默认值，不产生 NaN。
    expect(estimateTriangles('sphere', {}).triangles).toBe(960)
    expect(estimateTriangles('sphere', { widthSegments: Number.NaN }).triangles).toBe(960)
  })

  it('元数据校验：正常参数、未知参数、越界、非整数、未知形状', () => {
    const box = validateGeometryParams('box', { width: 2, height: 1, depth: 0.5 })
    expect(box.success).toBe(true)
    if (box.success) expect(box.params).toEqual({ width: 2, height: 1, depth: 0.5 })

    const missing = validateGeometryParams('box', { width: 2 })
    expect(missing.success).toBe(true)
    if (missing.success) {
      expect(missing.params.height).toBe(DEFAULT_PRIMITIVE_PARAMS.box.height)
      expect(missing.params.depth).toBe(DEFAULT_PRIMITIVE_PARAMS.box.depth)
    }

    const unknownParam = validateGeometryParams('box', { width: 1, height: 1, depth: 1, bevel: 2 })
    expect(unknownParam.success).toBe(false)
    if (!unknownParam.success) {
      expect(unknownParam.issues.map((issue) => issue.code)).toContain('unknown_param')
    }

    const outOfRange = validateGeometryParams('sphere', { widthSegments: 2 })
    expect(outOfRange.success).toBe(false)
    if (!outOfRange.success) {
      expect(outOfRange.issues.map((issue) => issue.path)).toContain('params.widthSegments')
    }

    const fractional = validateGeometryParams('sphere', { heightSegments: 8.5 })
    expect(fractional.success).toBe(false)
    if (!fractional.success) {
      expect(fractional.issues.map((issue) => issue.code)).toContain('not_integer')
    }

    const unknownShape = validateGeometryParams('future-surface', {})
    expect(unknownShape.success).toBe(false)
    if (!unknownShape.success) {
      expect(unknownShape.issues[0]?.code).toBe('unknown_shape')
    }
  })

  it('长度参数按单位缩放，角度与段数不变', () => {
    const scaled = scaleGeometryParams(
      'wedge',
      { width: 2, height: 1, depth: 3, uvRotation: 90 },
      0.01,
    )
    expect(scaled).toEqual({ width: 0.02, height: 0.01, depth: 0.03, uvRotation: 90 })

    const unchanged = { width: 2 }
    expect(scaleGeometryParams('box', unchanged, 1)).toEqual(unchanged)
  })

  it('机械零件按 0.001 换算进米制场景后仍能通过 scene 校验', () => {
    const shapes: ProceduralShape[] = [
      'involuteGear',
      'rack',
      'sprocket',
      'shaft',
      'extrusionProfile',
      'bearing',
    ]
    for (const shape of shapes) {
      const scaled = scaleGeometryParams(shape, MECHANICAL_MM_DEFAULTS[shape]!, 0.001)
      // 素材毫米默认值 ÷1000 必须与场景米制默认值完全一致。
      expect(scaled, shape).toEqual(DEFAULT_PROCEDURAL_PARAMS[shape])
      const parsed = proceduralGeometrySchema.safeParse({
        kind: 'procedural',
        shape,
        ...(shape === 'extrusionProfile' ? { series: '2020' } : {}),
        params: scaled,
      })
      expect(parsed.success, shape).toBe(true)
    }
  })
})

describe('V2.1.2 · 程序化曲面注册表', () => {
  function proceduralWith(
    shape: ProceduralShape,
    params: Record<string, number>,
    profile: RevolutionProfile = DEFAULT_REVOLUTION_PROFILE,
  ) {
    return {
      kind: 'procedural' as const,
      shape,
      ...(shape === 'surfaceOfRevolution' ? { profile } : {}),
      params,
    } as unknown as Parameters<typeof proceduralGeometrySchema.parse>[0]
  }

  it('覆盖全部曲面，注册表与默认值、Zod schema 对齐', () => {
    expect(PROCEDURAL_GEOMETRY_SHAPES).toEqual([...PROCEDURAL_SHAPES])
    expect(Object.keys(PROCEDURAL_GEOMETRY_DEFS)).toEqual([...PROCEDURAL_SHAPES])

    for (const shape of PROCEDURAL_SHAPES) {
      const definition = getGeometryDefinition(shape)
      expect(definition, shape).not.toBeNull()
      expect(definition?.kind).toBe('procedural')
      expect(definition?.shape).toBe(shape)
      expect(definition?.params.length).toBeGreaterThan(0)
      expect(definition?.edgeHighlight).toBe(false)
      expect(definition?.defaults).toEqual(DEFAULT_PROCEDURAL_PARAMS[shape])
      expect(createDefaultGeometryParams(shape)).toEqual(DEFAULT_PROCEDURAL_PARAMS[shape])

      for (const param of definition!.params) {
        expect(param.min, `${shape}.${param.key}`).toBeLessThan(param.max)
        expect(param.step).toBeGreaterThan(0)
        if (!param.required) {
          // 可选覆盖参数不参与默认参数对象，缺省由几何计划按 ISO 计算。
          expect(param.default).toBe(0)
          continue
        }
        expect(param.required, `${shape}.${param.key}`).toBe(true)
        expect(param.default).toBe(
          (DEFAULT_PROCEDURAL_PARAMS[shape] as Record<string, number>)[param.key],
        )
        if (param.integer) {
          expect(Number.isInteger(param.min)).toBe(true)
          expect(Number.isInteger(param.max)).toBe(true)
          expect(Number.isInteger(param.default)).toBe(true)
        }
      }

      expect(
        proceduralGeometrySchema.safeParse(proceduralWith(shape, DEFAULT_PROCEDURAL_PARAMS[shape]))
          .success,
        shape,
      ).toBe(true)
    }
  })

  it('紧固件可选覆盖尺寸不进入默认参数，缺省时由计划回落 ISO', () => {
    const definition = getGeometryDefinition('threadedFastener')!
    const optionalKeys = definition.params
      .filter((param) => !param.required)
      .map((param) => param.key)
    expect(optionalKeys).toEqual([
      'acrossFlats',
      'nutHeight',
      'washerInner',
      'washerOuter',
      'washerThickness',
    ])

    const defaults = createDefaultGeometryParams('threadedFastener')
    expect(defaults).toEqual(DEFAULT_PROCEDURAL_PARAMS.threadedFastener)
    expect(defaults).not.toHaveProperty('acrossFlats')

    const omitted = validateGeometryParams('threadedFastener', defaults)
    expect(omitted.success).toBe(true)
    if (omitted.success) expect(omitted.params).not.toHaveProperty('nutHeight')

    const overridden = validateGeometryParams('threadedFastener', {
      ...defaults,
      acrossFlats: 14,
      nutHeight: 7.5,
    })
    expect(overridden.success).toBe(true)
    if (overridden.success) {
      expect(overridden.params.acrossFlats).toBe(14)
      expect(overridden.params.nutHeight).toBe(7.5)
    }
  })

  it('参数上下限可用，越界/非整数/未知参数被拒', () => {
    for (const shape of PROCEDURAL_SHAPES) {
      const definition = getGeometryDefinition(shape)!

      for (const param of definition.params) {
        const base = { ...DEFAULT_PROCEDURAL_PARAMS[shape] }
        const atMin = { ...base, [param.key]: param.min }
        const atMax = { ...base, [param.key]: param.max }
        expect(
          proceduralGeometrySchema.safeParse(proceduralWith(shape, atMin)).success,
          `${shape}.${param.key} min ${param.min}`,
        ).toBe(true)
        expect(
          proceduralGeometrySchema.safeParse(proceduralWith(shape, atMax)).success,
          `${shape}.${param.key} max ${param.max}`,
        ).toBe(true)

        expect(
          proceduralGeometrySchema.safeParse(
            proceduralWith(shape, { ...base, [param.key]: param.min - 1 }),
          ).success,
          `${shape}.${param.key} below`,
        ).toBe(false)
        expect(
          proceduralGeometrySchema.safeParse(
            proceduralWith(shape, { ...base, [param.key]: beyondMax(param) }),
          ).success,
          `${shape}.${param.key} above`,
        ).toBe(false)

        if (param.integer) {
          expect(
            proceduralGeometrySchema.safeParse(
              proceduralWith(shape, { ...base, [param.key]: param.min + 0.5 }),
            ).success,
            `${shape}.${param.key} fractional`,
          ).toBe(false)
        }
      }

      const unknownParam = { ...DEFAULT_PROCEDURAL_PARAMS[shape], bevel: 2 }
      expect(
        proceduralGeometrySchema.safeParse(proceduralWith(shape, unknownParam)).success,
        `${shape} unknown param`,
      ).toBe(false)
    }
  })

  it('旋转体：profile 缺省为花瓶，非法母线被拒', () => {
    const parsed = proceduralGeometrySchema.parse({
      kind: 'procedural',
      shape: 'surfaceOfRevolution',
      params: {},
    })
    expect(parsed.shape).toBe('surfaceOfRevolution')
    if (parsed.shape !== 'surfaceOfRevolution') return
    expect(parsed.profile).toBe('vase')

    for (const profile of REVOLUTION_PROFILES) {
      expect(
        proceduralGeometrySchema.safeParse(
          proceduralWith(
            'surfaceOfRevolution',
            DEFAULT_PROCEDURAL_PARAMS.surfaceOfRevolution,
            profile,
          ),
        ).success,
        profile,
      ).toBe(true)
    }

    expect(
      proceduralGeometrySchema.safeParse({
        kind: 'procedural',
        shape: 'surfaceOfRevolution',
        profile: 'teapot',
        params: DEFAULT_PROCEDURAL_PARAMS.surfaceOfRevolution,
      }).success,
    ).toBe(false)
  })

  it('三角面估算使用精确公式，缺参回退默认值', () => {
    const cases: Array<[ProceduralShape, Record<string, number>, number]> = [
      ['hyperbolicParaboloid', {}, 1152],
      ['hyperbolicParaboloid', { uSegments: 5, vSegments: 7 }, 70],
      ['hyperboloidOneSheet', {}, 1024],
      ['hyperboloidOneSheet', { radialSegments: 5, heightSegments: 7 }, 70],
      ['hyperboloidTwoSheet', {}, 1536],
      ['hyperboloidTwoSheet', { radialSegments: 5, heightSegments: 7 }, 140],
      ['helicoid', {}, 1536],
      ['helicoid', { radialSegments: 3, heightSegments: 3 }, 18],
      ['surfaceOfRevolution', {}, 1024],
      ['surfaceOfRevolution', { radialSegments: 5, heightSegments: 7 }, 70],
    ]

    for (const [shape, params, expected] of cases) {
      const estimate = estimateTriangles(shape, params)
      expect(estimate.triangles, `${shape} ${JSON.stringify(params)}`).toBe(expected)
      expect(estimate.source).toBe('exact')
    }

    expect(
      getGeometryDefinition('hyperboloidTwoSheet')!.groundOffset(
        DEFAULT_PROCEDURAL_PARAMS.hyperboloidTwoSheet,
      ),
    ).toBe(0.6)
  })

  it('预览分段为一半并 clamp 到 8–64，turns 不缩放', () => {
    expect(PREVIEW_SEGMENT_MIN).toBe(8)
    expect(PREVIEW_SEGMENT_MAX).toBe(64)
    expect(previewSegmentCount(24)).toBe(12)
    expect(previewSegmentCount(32)).toBe(16)
    expect(previewSegmentCount(16)).toBe(8)
    expect(previewSegmentCount(3)).toBe(8)
    expect(previewSegmentCount(128)).toBe(64)
    expect(previewSegmentCount(400)).toBe(64)

    const helicoid = { ...DEFAULT_PROCEDURAL_PARAMS.helicoid }
    const preview = previewGeometryParams(helicoid)
    expect(preview).toEqual({
      radius: 0.6,
      height: 1,
      turns: 1.5,
      radialSegments: 16,
      heightSegments: 12,
    })
    expect(helicoid.radialSegments).toBe(32)

    const paraboloid = previewGeometryParams(DEFAULT_PROCEDURAL_PARAMS.hyperbolicParaboloid)
    expect(paraboloid.uSegments).toBe(12)
    expect(paraboloid.vSegments).toBe(12)
  })

  it('validateGeometryParams 支持曲面并且拒绝未知参数', () => {
    const ok = validateGeometryParams('helicoid', {
      radius: 1,
      height: 2,
      turns: 2.5,
      radialSegments: 16,
      heightSegments: 8,
    })
    expect(ok.success).toBe(true)
    if (ok.success) {
      expect(ok.params.turns).toBe(2.5)
      expect(ok.params.radialSegments).toBe(16)
    }

    const bad = validateGeometryParams('helicoid', { radius: 1, bevel: 3 })
    expect(bad.success).toBe(false)
    if (!bad.success) {
      expect(bad.issues.map((issue) => issue.code)).toContain('unknown_param')
    }
  })
})

describe('A4 材质注册表', () => {
  it('standard 覆盖全部材质参数，默认值与 schema 对齐', () => {
    const definition = getMaterialDefinition('standard')
    expect(definition).not.toBeNull()
    expect(getMaterialDefinition('physical')).not.toBeNull()

    const keys = definition!.params.map((param) => param.key).sort()
    expect(keys).toEqual(Object.keys(DEFAULT_MATERIAL_PARAMS).sort())
    expect(definition!.defaults).toEqual(DEFAULT_MATERIAL_PARAMS)

    for (const param of definition!.params) {
      expect(param.default).toEqual(DEFAULT_MATERIAL_PARAMS[param.key])
      if (param.valueType === 'number') {
        expect(param.min).toBeLessThan(param.max!)
      }
    }

    expect(materialParamsSchema.safeParse(MATERIAL_DEFS.standard.defaults).success).toBe(true)
  })

  it('M4 physical 白名单参数可校验，预设可应用', () => {
    const physical = MATERIAL_DEFS.physical
    expect(physical.params.length).toBeGreaterThan(0)
    for (const param of physical.params) {
      if (param.valueType !== 'number') continue
      const candidate = { ...DEFAULT_MATERIAL_PARAMS, [param.key]: param.min }
      expect(materialParamsSchema.safeParse(candidate).success, String(param.key)).toBe(true)
    }

    expect(hasPhysicalMaterialParams({ transmission: 0.8 })).toBe(true)
    expect(hasPhysicalMaterialParams({ clearcoat: 0 })).toBe(false)
    expect(activePhysicalFeatures({ transmission: 0.8, clearcoat: 1 })).toEqual([
      'clearcoat',
      'transmission',
    ])

    const glass = applyMaterialSurfacePreset(DEFAULT_MATERIAL_PARAMS, 'glass')
    expect(glass.transmission).toBeGreaterThan(0.5)
    expect(glass.ior).toBeCloseTo(1.5)
    expect(materialParamsSchema.safeParse(glass).success).toBe(true)
    expect(getMaterialSurfacePreset('missing')).toBeNull()
  })

  it('材质参数的数值范围与 schema 一致', () => {
    for (const param of MATERIAL_DEFS.standard.params) {
      if (param.valueType !== 'number') continue
      const base = { ...DEFAULT_MATERIAL_PARAMS }
      expect(
        materialParamsSchema.safeParse({ ...base, [param.key]: param.min }).success,
        `${String(param.key)} min`,
      ).toBe(true)
      expect(
        materialParamsSchema.safeParse({ ...base, [param.key]: param.max }).success,
        `${String(param.key)} max`,
      ).toBe(true)
      expect(
        materialParamsSchema.safeParse({ ...base, [param.key]: param.max! + 1 }).success,
        `${String(param.key)} above`,
      ).toBe(false)
    }
  })
})
