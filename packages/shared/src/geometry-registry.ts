import { DEFAULT_PRIMITIVE_PARAMS, PRIMITIVE_SHAPES, type PrimitiveShape } from './content'

/**
 * 几何注册表（纯数据 + 纯函数，不依赖 three / React）。
 *
 * 每个 primitive 的「参数元数据、默认值、three 构造参数、三角面估算、落地抬升量、
 * 编辑器棱边策略」都收敛在这里；packages/scene 再为每个形状补一个 three 构造器映射。
 * 新增形状：在 content.ts 的 PRIMITIVE_SHAPES/Zod 中声明，然后在此补一条定义，
 * 类型 `satisfies Record<PrimitiveShape, GeometryDefinition>` 会强制补齐。
 */

export type GeometryParamValueType = 'length' | 'angle' | 'count'

/** three 构造器名；scene 层维护同名构造表。 */
export type GeometryConstructorName =
  | 'BoxGeometry'
  | 'WedgeGeometry'
  | 'SphereGeometry'
  | 'CylinderGeometry'
  | 'ConeGeometry'
  | 'TorusGeometry'
  | 'PlaneGeometry'
  | 'CapsuleGeometry'
  | 'RoundedBoxGeometry'

export interface GeometryParamDefinition {
  key: string
  /** i18n 键后缀（如 width、radialSegments），各端自行拼接自己的前缀。 */
  label: string
  valueType: GeometryParamValueType
  min: number
  max: number
  step: number
  integer: boolean
  required: boolean
  default: number
}

export interface GeometryConstructorSpec {
  constructor: GeometryConstructorName
  args: number[]
}

export type TriangleEstimateSource = 'exact' | 'estimate' | 'unknown'

export interface TriangleEstimate {
  triangles: number
  source: TriangleEstimateSource
}

export interface GeometryDefinition {
  shape: PrimitiveShape
  /** i18n 键后缀（与 shape 同名）。 */
  label: string
  params: readonly GeometryParamDefinition[]
  defaults: Readonly<Record<string, number>>
  /** three 构造参数（顺序即构造器参数顺序）。 */
  geometryArgs: (params: Readonly<Record<string, number>>) => GeometryConstructorSpec
  /** 落地时沿 Y 轴的抬升量（未乘节点缩放）。 */
  groundOffset: (params: Readonly<Record<string, number>>) => number
  /** 编辑器是否绘制真实棱边（大尺寸板件）。 */
  edgeHighlight: boolean
  /** 三角面估算；source 标记是否精确。 */
  estimate: (params: Readonly<Record<string, number>>) => TriangleEstimate
}

/** 未知形状的保守三角面上界：大于现有 9 种形状在参数上限下的最大值（≈33k）。 */
export const UNKNOWN_GEOMETRY_TRIANGLE_BOUND = 100_000

function lengthParam(
  key: string,
  defaultValue: number,
  options: { min?: number; max?: number; step?: number } = {},
): GeometryParamDefinition {
  return {
    key,
    label: key,
    valueType: 'length',
    min: options.min ?? 0.0001,
    max: options.max ?? 10000,
    step: options.step ?? 0.01,
    integer: false,
    required: true,
    default: defaultValue,
  }
}

function countParam(key: string, defaultValue: number, min: number, max: number) {
  return {
    key,
    label: key,
    valueType: 'count' as const,
    min,
    max,
    step: 1,
    integer: true,
    required: true,
    default: defaultValue,
  }
}

function angleParam(key: string, defaultValue: number, min: number, max: number) {
  return {
    key,
    label: key,
    valueType: 'angle' as const,
    min,
    max,
    step: 1,
    integer: false,
    required: true,
    default: defaultValue,
  }
}

const DEFAULT_BY_SHAPE = DEFAULT_PRIMITIVE_PARAMS

function numberOr(params: Readonly<Record<string, number>>, key: string, fallback: number): number {
  const value = params[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function countOr(params: Readonly<Record<string, number>>, key: string, fallback: number): number {
  return Math.max(1, Math.floor(numberOr(params, key, fallback)))
}

function exact(triangles: number): TriangleEstimate {
  return { triangles, source: 'exact' }
}

export const GEOMETRY_DEFS = {
  box: {
    shape: 'box',
    label: 'box',
    params: [
      lengthParam('width', DEFAULT_BY_SHAPE.box.width),
      lengthParam('height', DEFAULT_BY_SHAPE.box.height),
      lengthParam('depth', DEFAULT_BY_SHAPE.box.depth),
    ],
    defaults: DEFAULT_BY_SHAPE.box,
    geometryArgs: (params) => ({
      constructor: 'BoxGeometry',
      args: [params.width, params.height, params.depth],
    }),
    groundOffset: (params) => params.height / 2,
    edgeHighlight: true,
    // BoxGeometry 6 面 × 2 三角形。
    estimate: () => exact(12),
  },
  wedge: {
    shape: 'wedge',
    label: 'wedge',
    params: [
      lengthParam('width', DEFAULT_BY_SHAPE.wedge.width),
      lengthParam('height', DEFAULT_BY_SHAPE.wedge.height),
      lengthParam('depth', DEFAULT_BY_SHAPE.wedge.depth),
      angleParam('uvRotation', 0, -180, 180),
    ],
    defaults: DEFAULT_BY_SHAPE.wedge,
    geometryArgs: (params) => ({
      constructor: 'WedgeGeometry',
      args: [params.width, params.height, params.depth, params.uvRotation ?? 0],
    }),
    groundOffset: (params) => params.height / 2,
    edgeHighlight: true,
    // 自研楔形：3 个矩形面（6 三角形）+ 2 个三角端面 = 8，与参数无关。
    estimate: () => exact(8),
  },
  sphere: {
    shape: 'sphere',
    label: 'sphere',
    params: [
      lengthParam('radius', DEFAULT_BY_SHAPE.sphere.radius),
      countParam('widthSegments', DEFAULT_BY_SHAPE.sphere.widthSegments, 3, 128),
      countParam('heightSegments', DEFAULT_BY_SHAPE.sphere.heightSegments, 2, 128),
    ],
    defaults: DEFAULT_BY_SHAPE.sphere,
    geometryArgs: (params) => ({
      constructor: 'SphereGeometry',
      args: [params.radius, params.widthSegments, params.heightSegments],
    }),
    groundOffset: (params) => params.radius,
    edgeHighlight: false,
    // three 源码：每行每列 2 个三角形，两极各少一排 → w × (h - 1) × 2。
    estimate: (params) =>
      exact(
        countOr(params, 'widthSegments', DEFAULT_BY_SHAPE.sphere.widthSegments) *
          (countOr(params, 'heightSegments', DEFAULT_BY_SHAPE.sphere.heightSegments) - 1) *
          2,
      ),
  },
  cylinder: {
    shape: 'cylinder',
    label: 'cylinder',
    params: [
      lengthParam('radiusTop', DEFAULT_BY_SHAPE.cylinder.radiusTop),
      lengthParam('radiusBottom', DEFAULT_BY_SHAPE.cylinder.radiusBottom),
      lengthParam('height', DEFAULT_BY_SHAPE.cylinder.height),
      countParam('radialSegments', DEFAULT_BY_SHAPE.cylinder.radialSegments, 3, 128),
    ],
    defaults: DEFAULT_BY_SHAPE.cylinder,
    geometryArgs: (params) => ({
      constructor: 'CylinderGeometry',
      args: [params.radiusTop, params.radiusBottom, params.height, params.radialSegments],
    }),
    groundOffset: (params) => params.height / 2,
    edgeHighlight: false,
    // 高度分段固定 1：侧面 2r；半径为 0 的端盖不生成三角形。
    estimate: (params) => {
      const r = countOr(params, 'radialSegments', DEFAULT_BY_SHAPE.cylinder.radialSegments)
      const top = numberOr(params, 'radiusTop', DEFAULT_BY_SHAPE.cylinder.radiusTop)
      const bottom = numberOr(params, 'radiusBottom', DEFAULT_BY_SHAPE.cylinder.radiusBottom)
      const caps = (top > 0 ? r : 0) + (bottom > 0 ? r : 0)
      const side = (top > 0 ? 1 : 0) + (bottom > 0 ? 1 : 0)
      return exact(r * side + caps)
    },
  },
  cone: {
    shape: 'cone',
    label: 'cone',
    params: [
      lengthParam('radius', DEFAULT_BY_SHAPE.cone.radius),
      lengthParam('height', DEFAULT_BY_SHAPE.cone.height),
      countParam('radialSegments', DEFAULT_BY_SHAPE.cone.radialSegments, 3, 128),
    ],
    defaults: DEFAULT_BY_SHAPE.cone,
    geometryArgs: (params) => ({
      constructor: 'ConeGeometry',
      args: [params.radius, params.height, params.radialSegments],
    }),
    groundOffset: (params) => params.height / 2,
    edgeHighlight: false,
    // 顶半径为 0：侧面每段 1 个三角形 + 底盖每段 1 个 → 2r。
    estimate: (params) =>
      exact(countOr(params, 'radialSegments', DEFAULT_BY_SHAPE.cone.radialSegments) * 2),
  },
  torus: {
    shape: 'torus',
    label: 'torus',
    params: [
      lengthParam('radius', DEFAULT_BY_SHAPE.torus.radius),
      lengthParam('tube', DEFAULT_BY_SHAPE.torus.tube),
      countParam('radialSegments', DEFAULT_BY_SHAPE.torus.radialSegments, 3, 64),
      countParam('tubularSegments', DEFAULT_BY_SHAPE.torus.tubularSegments, 3, 256),
    ],
    defaults: DEFAULT_BY_SHAPE.torus,
    geometryArgs: (params) => ({
      constructor: 'TorusGeometry',
      args: [params.radius, params.tube, params.radialSegments, params.tubularSegments],
    }),
    groundOffset: (params) => params.radius + params.tube,
    edgeHighlight: false,
    // 网格：radial × tubular 个四边形，每格 2 个三角形。
    estimate: (params) =>
      exact(
        countOr(params, 'radialSegments', DEFAULT_BY_SHAPE.torus.radialSegments) *
          countOr(params, 'tubularSegments', DEFAULT_BY_SHAPE.torus.tubularSegments) *
          2,
      ),
  },
  plane: {
    shape: 'plane',
    label: 'plane',
    params: [
      lengthParam('width', DEFAULT_BY_SHAPE.plane.width),
      lengthParam('height', DEFAULT_BY_SHAPE.plane.height),
    ],
    defaults: DEFAULT_BY_SHAPE.plane,
    geometryArgs: (params) => ({
      constructor: 'PlaneGeometry',
      args: [params.width, params.height],
    }),
    groundOffset: () => 0,
    edgeHighlight: true,
    estimate: () => exact(2),
  },
  capsule: {
    shape: 'capsule',
    label: 'capsule',
    params: [
      lengthParam('radius', DEFAULT_BY_SHAPE.capsule.radius),
      lengthParam('length', DEFAULT_BY_SHAPE.capsule.length),
      countParam('capSegments', DEFAULT_BY_SHAPE.capsule.capSegments, 1, 64),
      countParam('radialSegments', DEFAULT_BY_SHAPE.capsule.radialSegments, 3, 128),
    ],
    defaults: DEFAULT_BY_SHAPE.capsule,
    geometryArgs: (params) => ({
      constructor: 'CapsuleGeometry',
      args: [params.radius, params.length, params.capSegments, params.radialSegments],
    }),
    groundOffset: (params) => params.length / 2 + params.radius,
    edgeHighlight: false,
    // 车削轮廓点数 = 2 × capSegments + 2；三角形 = radial × (点数 - 1) × 2。
    estimate: (params) =>
      exact(
        countOr(params, 'radialSegments', DEFAULT_BY_SHAPE.capsule.radialSegments) *
          (4 * countOr(params, 'capSegments', DEFAULT_BY_SHAPE.capsule.capSegments) + 2),
      ),
  },
  roundedBox: {
    shape: 'roundedBox',
    label: 'roundedBox',
    params: [
      lengthParam('width', DEFAULT_BY_SHAPE.roundedBox.width),
      lengthParam('height', DEFAULT_BY_SHAPE.roundedBox.height),
      lengthParam('depth', DEFAULT_BY_SHAPE.roundedBox.depth),
      lengthParam('radius', DEFAULT_BY_SHAPE.roundedBox.radius),
      countParam('segments', DEFAULT_BY_SHAPE.roundedBox.segments, 1, 16),
    ],
    defaults: DEFAULT_BY_SHAPE.roundedBox,
    geometryArgs: (params) => ({
      constructor: 'RoundedBoxGeometry',
      args: [params.width, params.height, params.depth, params.segments, params.radius],
    }),
    groundOffset: (params) => params.height / 2,
    edgeHighlight: true,
    // three-stdlib 内部把分段放大为 2s+1 后按 BoxGeometry 展开再转非索引：
    // 每面 (2s+1)² 个四边形 × 2 三角形 × 6 面 = 12 × (2s+1)²。
    estimate: (params) => {
      const s = countOr(params, 'segments', DEFAULT_BY_SHAPE.roundedBox.segments)
      return exact(12 * (2 * s + 1) ** 2)
    },
  },
} satisfies Record<PrimitiveShape, GeometryDefinition>

export type GeometryDefinitionMap = typeof GEOMETRY_DEFS

/** 注册表顺序（与 PRIMITIVE_SHAPES 一致，测试保证）。 */
export const GEOMETRY_SHAPES = PRIMITIVE_SHAPES

export function getGeometryDefinition(shape: string): GeometryDefinition | null {
  return (GEOMETRY_DEFS as Record<string, GeometryDefinition>)[shape] ?? null
}

/** 供 UI 生成表单/提示：返回形状的参数描述；未知形状返回 null。 */
export function describeGeometry(shape: string): GeometryDefinition | null {
  return getGeometryDefinition(shape)
}

export function createDefaultGeometryParams(shape: PrimitiveShape): Record<string, number> {
  const def = getGeometryDefinition(shape)
  if (!def) return {}
  const params: Record<string, number> = {}
  for (const param of def.params) params[param.key] = param.default
  return params
}

export function geometryParamDefinition(
  shape: string,
  key: string,
): GeometryParamDefinition | null {
  return getGeometryDefinition(shape)?.params.find((param) => param.key === key) ?? null
}

/** 把长度类参数按单位换算（后台 cm → 场景 m），角度/段数不变。 */
export function scaleGeometryParams(
  shape: string,
  params: Readonly<Record<string, number>>,
  factor: number,
): Record<string, number> {
  const def = getGeometryDefinition(shape)
  if (!def || factor === 1) return { ...params }

  const scaled: Record<string, number> = { ...params }
  for (const param of def.params) {
    if (param.valueType !== 'length') continue
    if (typeof scaled[param.key] === 'number') scaled[param.key] *= factor
  }
  return scaled
}

export interface GeometryParamIssue {
  code: 'unknown_shape' | 'unknown_param' | 'invalid_type' | 'out_of_range' | 'not_integer'
  path: string
  message: string
}

export type GeometryParamValidation =
  | { success: true; shape: PrimitiveShape; params: Record<string, number> }
  | { success: false; issues: GeometryParamIssue[] }

/**
 * 元数据校验（供后台/素材导入等非 scene 场景使用）。
 * 场景里的 Zod schema 仍是落库契约；两者的一致性由测试锁定。
 */
export function validateGeometryParams(
  shape: string,
  input: Readonly<Record<string, unknown>>,
): GeometryParamValidation {
  const def = getGeometryDefinition(shape)
  if (!def) {
    return {
      success: false,
      issues: [{ code: 'unknown_shape', path: 'shape', message: `未注册的几何形状: ${shape}` }],
    }
  }

  const issues: GeometryParamIssue[] = []
  const params: Record<string, number> = {}

  for (const param of def.params) {
    const raw = input[param.key]
    if (raw === undefined) {
      params[param.key] = param.default
      continue
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      issues.push({
        code: 'invalid_type',
        path: `params.${param.key}`,
        message: `${param.key} 必须是有限数字`,
      })
      continue
    }
    if (param.integer && !Number.isInteger(raw)) {
      issues.push({
        code: 'not_integer',
        path: `params.${param.key}`,
        message: `${param.key} 必须是整数`,
      })
      continue
    }
    if (raw < param.min || raw > param.max) {
      issues.push({
        code: 'out_of_range',
        path: `params.${param.key}`,
        message: `${param.key} 必须在 ${param.min}–${param.max} 之间`,
      })
      continue
    }
    params[param.key] = raw
  }

  for (const key of Object.keys(input)) {
    if (!def.params.some((param) => param.key === key)) {
      issues.push({
        code: 'unknown_param',
        path: `params.${key}`,
        message: `${shape} 不支持参数 ${key}`,
      })
    }
  }

  return issues.length > 0
    ? { success: false, issues }
    : { success: true, shape: def.shape, params }
}

/**
 * 三角面估算入口。
 * - 已注册形状：公式精确（测试与 three 实际 index.count/3 对照）。
 * - 未知形状：返回保守上界并标记 source='unknown'，不再计 0。
 */
export function estimateTriangles(
  shape: string,
  params: Readonly<Record<string, unknown>> = {},
): TriangleEstimate {
  const def = getGeometryDefinition(shape)
  if (!def) {
    return { triangles: UNKNOWN_GEOMETRY_TRIANGLE_BOUND, source: 'unknown' }
  }

  const resolved: Record<string, number> = {}
  for (const param of def.params) {
    const raw = params[param.key]
    resolved[param.key] = typeof raw === 'number' && Number.isFinite(raw) ? raw : param.default
  }
  return def.estimate(resolved)
}
