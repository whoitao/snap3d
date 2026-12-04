import { describe, expect, it } from 'vitest'

import {
  DEFAULT_MATERIAL_PARAMS,
  DEFAULT_PRIMITIVE_PARAMS,
  PRIMITIVE_SHAPES,
  materialParamsSchema,
  primitiveGeometrySchema,
  type PrimitiveShape,
} from './content'
import {
  GEOMETRY_SHAPES,
  UNKNOWN_GEOMETRY_TRIANGLE_BOUND,
  createDefaultGeometryParams,
  estimateTriangles,
  getGeometryDefinition,
  scaleGeometryParams,
  validateGeometryParams,
} from './geometry-registry'
import { MATERIAL_DEFS, getMaterialDefinition } from './material-registry'

function geometryWith(shape: PrimitiveShape, params: Record<string, number>) {
  return { kind: 'primitive' as const, shape, params } as unknown as Parameters<
    typeof primitiveGeometrySchema.parse
  >[0]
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
        const above = { ...base, [param.key]: param.max + 1 }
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
      ['torus', {}, 2048],
      ['torus', { radius: 0.5, tube: 0.2, radialSegments: 3, tubularSegments: 3 }, 18],
      ['capsule', {}, 544],
      ['capsule', { radius: 0.3, length: 0.6, capSegments: 1, radialSegments: 3 }, 18],
      ['roundedBox', {}, 972],
      ['roundedBox', { width: 1, height: 1, depth: 1, radius: 0.08, segments: 1 }, 108],
      ['roundedBox', { width: 1, height: 1, depth: 1, radius: 0.08, segments: 16 }, 13068],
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
})

describe('A4 材质注册表', () => {
  it('standard 覆盖全部材质参数，默认值与 schema 对齐', () => {
    const definition = getMaterialDefinition('standard')
    expect(definition).not.toBeNull()
    expect(getMaterialDefinition('physical')).toBeNull()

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
