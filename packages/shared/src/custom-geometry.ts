import { z } from 'zod'

/**
 * M3：编辑后的自定义几何。
 *
 * 直接存 JSON 数组，换取“保存/刷新/分享/导出完全一致”；大网格压缩/量化
 * 放到后续批次，不在 M3 做。数组上限与 EditableMesh 的 20k 三角面一致。
 */
export const CUSTOM_GEOMETRY_MAX_TRIANGLES = 20_000
export const CUSTOM_GEOMETRY_MAX_INDICES = CUSTOM_GEOMETRY_MAX_TRIANGLES * 3
/** 非索引/分离后可能超过索引数；按 3 倍顶点留余量，同时限制 JSON 体积。 */
export const CUSTOM_GEOMETRY_MAX_VERTICES = CUSTOM_GEOMETRY_MAX_INDICES
export const CUSTOM_GEOMETRY_MAX_POSITION_VALUES = CUSTOM_GEOMETRY_MAX_VERTICES * 3

export const CUSTOM_GEOMETRY_SOURCE_KINDS = ['primitive', 'procedural', 'sweep', 'model'] as const
export type CustomGeometrySourceKind = (typeof CUSTOM_GEOMETRY_SOURCE_KINDS)[number]

const finiteNumberArray = (max: number) =>
  z.array(z.number().finite()).max(max, `数组不能超过 ${max} 个数值`)

export const customGeometrySourceSchema = z.strictObject({
  kind: z.enum(CUSTOM_GEOMETRY_SOURCE_KINDS),
  label: z.string().trim().min(1).max(80).optional(),
})

export const customGeometrySchema = z
  .strictObject({
    kind: z.literal('custom'),
    positions: finiteNumberArray(CUSTOM_GEOMETRY_MAX_POSITION_VALUES),
    indices: finiteNumberArray(CUSTOM_GEOMETRY_MAX_INDICES),
    uvs: finiteNumberArray(CUSTOM_GEOMETRY_MAX_VERTICES * 2).optional(),
    normals: finiteNumberArray(CUSTOM_GEOMETRY_MAX_POSITION_VALUES).optional(),
    source: customGeometrySourceSchema.optional(),
  })
  .superRefine((geometry, ctx) => {
    if (geometry.positions.length % 3 !== 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'positions 长度必须是 3 的倍数',
        path: ['positions'],
      })
      return
    }
    const vertexCount = geometry.positions.length / 3
    if (vertexCount === 0) {
      ctx.addIssue({ code: 'custom', message: '自定义几何至少需要一个顶点', path: ['positions'] })
      return
    }
    if (geometry.indices.length % 3 !== 0) {
      ctx.addIssue({ code: 'custom', message: 'indices 长度必须是 3 的倍数', path: ['indices'] })
      return
    }
    if (geometry.indices.length === 0) {
      ctx.addIssue({ code: 'custom', message: '自定义几何至少需要一个三角面', path: ['indices'] })
      return
    }
    if (geometry.indices.length / 3 > CUSTOM_GEOMETRY_MAX_TRIANGLES) {
      ctx.addIssue({
        code: 'custom',
        message: `自定义几何最多 ${CUSTOM_GEOMETRY_MAX_TRIANGLES} 个三角面`,
        path: ['indices'],
      })
    }
    for (let index = 0; index < geometry.indices.length; index += 1) {
      const value = geometry.indices[index]!
      if (!Number.isInteger(value) || value < 0 || value >= vertexCount) {
        ctx.addIssue({
          code: 'custom',
          message: `indices[${index}] 超出顶点范围 0–${vertexCount - 1}`,
          path: ['indices', index],
        })
        break
      }
    }
    if (geometry.uvs && geometry.uvs.length !== vertexCount * 2) {
      ctx.addIssue({
        code: 'custom',
        message: 'uvs 长度必须等于顶点数 × 2',
        path: ['uvs'],
      })
    }
    if (geometry.normals && geometry.normals.length !== vertexCount * 3) {
      ctx.addIssue({
        code: 'custom',
        message: 'normals 长度必须等于顶点数 × 3',
        path: ['normals'],
      })
    }
  })

export type CustomGeometry = z.infer<typeof customGeometrySchema>

export function isCustomGeometry(value: unknown): value is CustomGeometry {
  if (!value || typeof value !== 'object') return false
  const geometry = value as { kind?: unknown; positions?: unknown; indices?: unknown }
  return (
    geometry.kind === 'custom' &&
    Array.isArray(geometry.positions) &&
    Array.isArray(geometry.indices)
  )
}
