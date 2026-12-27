import {
  DEFAULT_PRIMITIVE_PARAMS,
  DEFAULT_PROCEDURAL_PARAMS,
  DOME_PROFILE_SEGMENTS,
  PRIMITIVE_SHAPES,
  PROCEDURAL_SHAPES,
  WALL_OPENING_MAX,
  cylinderWallSegments,
  type FastenerHeadType,
  type FastenerPartType,
  type FastenerThreadGrade,
  type EditableGeometry,
  type PrimitiveShape,
  type ProceduralShape,
  type WallOpening,
} from './content'
import { fastenerPlanFromGeometry } from './fasteners'
import {
  extrusionProfilePlan,
  involuteGearPlan,
  rackPlan,
  shaftPlan,
  sprocketPlan,
  bearingPlan,
} from './mechanical'

/**
 * 几何注册表（纯数据 + 纯函数，不依赖 three / React）。
 *
 * 每个 primitive 的「参数元数据、默认值、three 构造参数、三角面估算、落地抬升量、
 * 编辑器棱边策略」都收敛在这里；packages/scene 再为每个形状补一个 three 构造器映射。
 * 新增形状：在 content.ts 的 PRIMITIVE_SHAPES/Zod 中声明，然后在此补一条定义，
 * 类型 `satisfies Record<PrimitiveShape, PrimitiveGeometryDefinition>` 会强制补齐。
 */

export type GeometryParamValueType = 'length' | 'angle' | 'count' | 'number'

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
  | 'TrapezoidWallGeometry'
  | 'CylinderWallGeometry'
  | 'DomeGeometry'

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
  /** 派生/内部参数：参与单位换算与几何计算，但不在表单里单独暴露。 */
  hidden?: boolean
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

export type GeometryShape = PrimitiveShape | ProceduralShape

/** 部分程序化形状的几何还依赖枚举字段（旋转体 profile、紧固件 partType/headType/threadGrade）。 */
export interface GeometryEnumFields {
  profile?: string
  partType?: string
  headType?: string
  threadGrade?: string
  series?: string
  /** 墙体洞口数量；三角面估算需要，其它形状忽略。 */
  openingCount?: number
  /** 墙体拱形洞口权重；拱洞按段数增加三角面，圆形洞口整圆采样翻倍计 2。 */
  archOpeningCount?: number
}

interface GeometryDefinitionBase<S extends GeometryShape> {
  shape: S
  /** i18n 键后缀（与 shape 同名）。 */
  label: string
  params: readonly GeometryParamDefinition[]
  defaults: Readonly<Record<string, number>>
  /** 落地时沿 Y 轴的抬升量（未乘节点缩放）。 */
  groundOffset: (params: Readonly<Record<string, number>>, fields?: GeometryEnumFields) => number
  /** 编辑器是否绘制真实棱边（大尺寸板件）。 */
  edgeHighlight: boolean
  /** 三角面估算；source 标记是否精确。 */
  estimate: (
    params: Readonly<Record<string, number>>,
    fields?: GeometryEnumFields,
  ) => TriangleEstimate
}

export interface PrimitiveGeometryDefinition extends GeometryDefinitionBase<PrimitiveShape> {
  kind: 'primitive'
  /** three 构造参数（顺序即构造器参数顺序）。 */
  geometryArgs: (params: Readonly<Record<string, number>>) => GeometryConstructorSpec
}

/**
 * 程序化曲面由 scene 层的专用 builder 生成，不走 three 构造器参数表；
 * 参数元数据、落地高度与三角面公式仍与 primitive 共用同一套定义。
 */
export interface ProceduralGeometryDefinition extends GeometryDefinitionBase<ProceduralShape> {
  kind: 'procedural'
}

export type GeometryDefinition = PrimitiveGeometryDefinition | ProceduralGeometryDefinition

/** 未知形状的保守三角面上界：大于现有 9 种形状在参数上限下的最大值（≈33k）。 */
export const UNKNOWN_GEOMETRY_TRIANGLE_BOUND = 100_000

function lengthParam(
  key: string,
  defaultValue: number,
  options: { min?: number; max?: number; step?: number; hidden?: boolean } = {},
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
    ...(options.hidden ? { hidden: true } : {}),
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

/** 可选长度覆盖：缺省时由紧固件计划按 ISO 标准表计算，不写进参数。 */
function optionalLengthParam(
  key: string,
  options: { min?: number; max?: number; step?: number } = {},
): GeometryParamDefinition {
  return {
    key,
    label: key,
    valueType: 'length',
    min: options.min ?? 0.0001,
    max: options.max ?? 10000,
    step: options.step ?? 0.1,
    integer: false,
    required: false,
    default: 0,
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

/** 无量纲标量（如螺旋圈数）：不参与单位换算，也不强制整数。 */
function scalarParam(key: string, defaultValue: number, min: number, max: number, step: number) {
  return {
    key,
    label: key,
    valueType: 'number' as const,
    min,
    max,
    step,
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
    kind: 'primitive',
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
    kind: 'primitive',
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
    // 无洞口：3 个矩形面（6 三角形）+ 2 个三角端面 = 8，与参数无关。
    // 有洞口：两端面按 earcut 三角化、侧面按洞口边数增加，沿用墙体的上界公式。
    estimate: (_params, fields) => {
      const openings = Math.min(
        WALL_OPENING_MAX,
        Math.max(0, Math.floor(fields?.openingCount ?? 0)),
      )
      if (openings === 0) return exact(8)
      const arches = Math.min(openings * 2, Math.max(0, Math.floor(fields?.archOpeningCount ?? 0)))
      return { triangles: 8 + 20 * openings + 4 * 16 * arches, source: 'estimate' }
    },
  },
  sphere: {
    kind: 'primitive',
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
    kind: 'primitive',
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
    kind: 'primitive',
    shape: 'cone',
    label: 'cone',
    params: [
      lengthParam('radius', DEFAULT_BY_SHAPE.cone.radius),
      lengthParam('height', DEFAULT_BY_SHAPE.cone.height),
      angleParam('arcAngle', DEFAULT_BY_SHAPE.cone.arcAngle, 15, 360),
      countParam('radialSegments', DEFAULT_BY_SHAPE.cone.radialSegments, 3, 128),
    ],
    defaults: DEFAULT_BY_SHAPE.cone,
    geometryArgs: (params) => ({
      constructor: 'ConeGeometry',
      args: [params.radius, params.height, params.radialSegments, params.arcAngle],
    }),
    groundOffset: (params) => params.height / 2,
    edgeHighlight: false,
    // 侧面与底盖各 r 个三角形；扇形圆锥再补两个径向三角剖面。
    estimate: (params) => {
      const segments = countOr(params, 'radialSegments', DEFAULT_BY_SHAPE.cone.radialSegments)
      const arc = Math.min(360, Math.max(15, numberOr(params, 'arcAngle', 360)))
      return exact(segments * 2 + (arc < 360 ? 2 : 0))
    },
  },
  torus: {
    kind: 'primitive',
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
    kind: 'primitive',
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
    kind: 'primitive',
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
    kind: 'primitive',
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
  trapezoidWall: {
    kind: 'primitive',
    shape: 'trapezoidWall',
    label: 'trapezoidWall',
    params: [
      lengthParam('width', DEFAULT_BY_SHAPE.trapezoidWall.width),
      angleParam('leftAngle', DEFAULT_BY_SHAPE.trapezoidWall.leftAngle, 15, 165),
      angleParam('rightAngle', DEFAULT_BY_SHAPE.trapezoidWall.rightAngle, 15, 165),
      lengthParam('height', DEFAULT_BY_SHAPE.trapezoidWall.height),
      lengthParam('depth', DEFAULT_BY_SHAPE.trapezoidWall.depth),
      angleParam('uvRotation', 0, -180, 180),
    ],
    defaults: DEFAULT_BY_SHAPE.trapezoidWall,
    geometryArgs: (params) => ({
      constructor: 'TrapezoidWallGeometry',
      args: [
        params.width,
        params.leftAngle,
        params.rightAngle,
        params.height,
        params.depth,
        params.uvRotation ?? 0,
      ],
    }),
    groundOffset: (params) => params.height / 2,
    edgeHighlight: true,
    // 无洞口：2 个梯形端面（各 2 三角形）+ 4 个侧面四边形（各 2）= 12。
    // 有洞口：沿用墙体的上界公式。
    estimate: (_params, fields) => {
      const openings = Math.min(
        WALL_OPENING_MAX,
        Math.max(0, Math.floor(fields?.openingCount ?? 0)),
      )
      if (openings === 0) return exact(12)
      const arches = Math.min(openings * 2, Math.max(0, Math.floor(fields?.archOpeningCount ?? 0)))
      return { triangles: 12 + 20 * openings + 4 * 16 * arches, source: 'estimate' }
    },
  },
  cylinderWall: {
    kind: 'primitive',
    shape: 'cylinderWall',
    label: 'cylinderWall',
    params: [
      lengthParam('radius', DEFAULT_BY_SHAPE.cylinderWall.radius, { min: 0.05, max: 100 }),
      lengthParam('height', DEFAULT_BY_SHAPE.cylinderWall.height, { min: 0.1, max: 50 }),
      lengthParam('thickness', DEFAULT_BY_SHAPE.cylinderWall.thickness, { min: 0.02, max: 2 }),
      angleParam('arcAngle', DEFAULT_BY_SHAPE.cylinderWall.arcAngle, 15, 360),
      {
        key: 'archSegments',
        label: 'archSegments',
        valueType: 'count',
        min: 4,
        max: 64,
        step: 1,
        integer: true,
        required: true,
        default: DEFAULT_BY_SHAPE.cylinderWall.archSegments,
        hidden: true,
      },
    ],
    defaults: DEFAULT_BY_SHAPE.cylinderWall,
    geometryArgs: (params) => ({
      constructor: 'CylinderWallGeometry',
      args: [
        params.radius,
        params.height,
        params.thickness,
        params.arcAngle,
        params.archSegments ?? 16,
      ],
    }),
    // 墙体绕自身包围盒中心竖直居中：洞口弯到圆周上不改变高度方向。
    groundOffset: (params) => params.height / 2,
    edgeHighlight: false,
    // 弯曲需要沿弧长切片：8 个跨全长三角面各被切成 2N-1 个三角形，
    // 另有 4 个端面三角面（常量 x）保持整片 → 8×(2N-1)+4 = 16N-4。
    // 有洞口时沿用墙体的上界公式再乘切片数，作为预算上界。
    estimate: (params, fields) => {
      const slices = cylinderWallSegments(numberOr(params, 'arcAngle', 360))
      const openings = Math.min(
        WALL_OPENING_MAX,
        Math.max(0, Math.floor(fields?.openingCount ?? 0)),
      )
      if (openings === 0) return exact(16 * slices - 4)
      const arches = Math.min(openings * 2, Math.max(0, Math.floor(fields?.archOpeningCount ?? 0)))
      const segments = Math.min(64, Math.max(4, Math.floor(numberOr(params, 'archSegments', 16))))
      return {
        triangles: (12 + 20 * openings + 4 * segments * arches) * slices,
        source: 'estimate',
      }
    },
  },
  dome: {
    kind: 'primitive',
    shape: 'dome',
    label: 'dome',
    params: [
      lengthParam('radius', DEFAULT_BY_SHAPE.dome.radius, { min: 0.05, max: 100 }),
      lengthParam('height', DEFAULT_BY_SHAPE.dome.height, { min: 0.05, max: 50 }),
      lengthParam('thickness', DEFAULT_BY_SHAPE.dome.thickness, { min: 0.02, max: 2 }),
      lengthParam('topRadius', DEFAULT_BY_SHAPE.dome.topRadius, { min: 0, max: 100 }),
      angleParam('arcAngle', DEFAULT_BY_SHAPE.dome.arcAngle, 15, 360),
      countParam('radialSegments', DEFAULT_BY_SHAPE.dome.radialSegments, 3, 128),
    ],
    defaults: DEFAULT_BY_SHAPE.dome,
    geometryArgs: (params) => ({
      constructor: 'DomeGeometry',
      args: [
        params.radius,
        params.height,
        params.thickness,
        params.radialSegments,
        params.arcAngle,
        params.topRadius,
      ],
    }),
    // 母线与底环都在 y ≥ 0，节点原点即底面圆心，落地不需要抬升。
    groundOffset: () => 0,
    edgeHighlight: false,
    // 旋转网格：(points-1)×segments×2；扇形再补两端剖面，
    // 剖面去掉重合的底环闭合点后是 points-1 边形，三角化出 points-3 个三角形。
    // points = 外轮廓 steps+1 + 内轮廓 steps+1 + 底环闭合点 = 2·steps+3，与是否有顶洞无关。
    estimate: (params) => {
      const points = 2 * DOME_PROFILE_SEGMENTS + 3
      const segments = countOr(params, 'radialSegments', DEFAULT_BY_SHAPE.dome.radialSegments)
      const arc = Math.min(360, Math.max(15, numberOr(params, 'arcAngle', 360)))
      const surface = segments * (points - 1) * 2
      const caps = arc < 360 ? 2 * (points - 3) : 0
      return exact(surface + caps)
    },
  },
} satisfies Record<PrimitiveShape, PrimitiveGeometryDefinition>

export type GeometryDefinitionMap = typeof GEOMETRY_DEFS

const PROCEDURAL_DEFAULTS = DEFAULT_PROCEDURAL_PARAMS

/** 曲面全部开放，落地高度都以包围盒中心为原点，抬升半个高度即可。 */
function proceduralGroundOffset(params: Readonly<Record<string, number>>): number {
  return params.height / 2
}

/**
 * 曲面索引网格公式：u × v 个四边形 × 2；双叶双曲面有两片，故 × 4。
 * 与 procedural.ts 实际 index.count 严格一致（D8.3）。
 */
function proceduralEstimate(
  params: Readonly<Record<string, number>>,
  defaultParams: Readonly<Record<string, number>>,
  sheets: 1 | 2,
  radialKey: 'uSegments' | 'radialSegments',
  heightKey: 'vSegments' | 'heightSegments',
): TriangleEstimate {
  const u = countOr(params, radialKey, defaultParams[radialKey])
  const v = countOr(params, heightKey, defaultParams[heightKey])
  return exact(u * v * 2 * sheets)
}

export const PROCEDURAL_GEOMETRY_DEFS = {
  hyperbolicParaboloid: {
    kind: 'procedural',
    shape: 'hyperbolicParaboloid',
    label: 'hyperbolicParaboloid',
    params: [
      lengthParam('width', PROCEDURAL_DEFAULTS.hyperbolicParaboloid.width),
      lengthParam('depth', PROCEDURAL_DEFAULTS.hyperbolicParaboloid.depth),
      lengthParam('height', PROCEDURAL_DEFAULTS.hyperbolicParaboloid.height),
      countParam('uSegments', PROCEDURAL_DEFAULTS.hyperbolicParaboloid.uSegments, 4, 128),
      countParam('vSegments', PROCEDURAL_DEFAULTS.hyperbolicParaboloid.vSegments, 2, 128),
    ],
    defaults: PROCEDURAL_DEFAULTS.hyperbolicParaboloid,
    groundOffset: proceduralGroundOffset,
    edgeHighlight: false,
    estimate: (params) =>
      proceduralEstimate(
        params,
        PROCEDURAL_DEFAULTS.hyperbolicParaboloid,
        1,
        'uSegments',
        'vSegments',
      ),
  },
  hyperboloidOneSheet: {
    kind: 'procedural',
    shape: 'hyperboloidOneSheet',
    label: 'hyperboloidOneSheet',
    params: [
      lengthParam('radius', PROCEDURAL_DEFAULTS.hyperboloidOneSheet.radius),
      lengthParam('height', PROCEDURAL_DEFAULTS.hyperboloidOneSheet.height),
      countParam('radialSegments', PROCEDURAL_DEFAULTS.hyperboloidOneSheet.radialSegments, 3, 128),
      countParam('heightSegments', PROCEDURAL_DEFAULTS.hyperboloidOneSheet.heightSegments, 2, 128),
    ],
    defaults: PROCEDURAL_DEFAULTS.hyperboloidOneSheet,
    groundOffset: proceduralGroundOffset,
    edgeHighlight: false,
    estimate: (params) =>
      proceduralEstimate(
        params,
        PROCEDURAL_DEFAULTS.hyperboloidOneSheet,
        1,
        'radialSegments',
        'heightSegments',
      ),
  },
  hyperboloidTwoSheet: {
    kind: 'procedural',
    shape: 'hyperboloidTwoSheet',
    label: 'hyperboloidTwoSheet',
    params: [
      lengthParam('radius', PROCEDURAL_DEFAULTS.hyperboloidTwoSheet.radius),
      lengthParam('height', PROCEDURAL_DEFAULTS.hyperboloidTwoSheet.height),
      countParam('radialSegments', PROCEDURAL_DEFAULTS.hyperboloidTwoSheet.radialSegments, 3, 128),
      countParam('heightSegments', PROCEDURAL_DEFAULTS.hyperboloidTwoSheet.heightSegments, 2, 128),
    ],
    defaults: PROCEDURAL_DEFAULTS.hyperboloidTwoSheet,
    groundOffset: proceduralGroundOffset,
    edgeHighlight: false,
    estimate: (params) =>
      proceduralEstimate(
        params,
        PROCEDURAL_DEFAULTS.hyperboloidTwoSheet,
        2,
        'radialSegments',
        'heightSegments',
      ),
  },
  helicoid: {
    kind: 'procedural',
    shape: 'helicoid',
    label: 'helicoid',
    params: [
      lengthParam('radius', PROCEDURAL_DEFAULTS.helicoid.radius),
      lengthParam('height', PROCEDURAL_DEFAULTS.helicoid.height),
      scalarParam('turns', PROCEDURAL_DEFAULTS.helicoid.turns, 0.25, 8, 0.25),
      countParam('radialSegments', PROCEDURAL_DEFAULTS.helicoid.radialSegments, 3, 128),
      countParam('heightSegments', PROCEDURAL_DEFAULTS.helicoid.heightSegments, 2, 128),
    ],
    defaults: PROCEDURAL_DEFAULTS.helicoid,
    groundOffset: proceduralGroundOffset,
    edgeHighlight: false,
    estimate: (params) =>
      proceduralEstimate(
        params,
        PROCEDURAL_DEFAULTS.helicoid,
        1,
        'radialSegments',
        'heightSegments',
      ),
  },
  surfaceOfRevolution: {
    kind: 'procedural',
    shape: 'surfaceOfRevolution',
    label: 'surfaceOfRevolution',
    params: [
      lengthParam('radius', PROCEDURAL_DEFAULTS.surfaceOfRevolution.radius),
      lengthParam('height', PROCEDURAL_DEFAULTS.surfaceOfRevolution.height),
      countParam('radialSegments', PROCEDURAL_DEFAULTS.surfaceOfRevolution.radialSegments, 3, 128),
      countParam('heightSegments', PROCEDURAL_DEFAULTS.surfaceOfRevolution.heightSegments, 2, 128),
    ],
    defaults: PROCEDURAL_DEFAULTS.surfaceOfRevolution,
    groundOffset: proceduralGroundOffset,
    edgeHighlight: false,
    estimate: (params) =>
      proceduralEstimate(
        params,
        PROCEDURAL_DEFAULTS.surfaceOfRevolution,
        1,
        'radialSegments',
        'heightSegments',
      ),
  },
  threadedFastener: {
    kind: 'procedural',
    shape: 'threadedFastener',
    label: 'threadedFastener',
    params: [
      lengthParam('diameter', PROCEDURAL_DEFAULTS.threadedFastener.diameter, { step: 0.1 }),
      lengthParam('pitch', PROCEDURAL_DEFAULTS.threadedFastener.pitch, { step: 0.05 }),
      lengthParam('length', PROCEDURAL_DEFAULTS.threadedFastener.length),
      lengthParam('threadLength', PROCEDURAL_DEFAULTS.threadedFastener.threadLength, { min: 0 }),
      optionalLengthParam('acrossFlats'),
      optionalLengthParam('nutHeight'),
      optionalLengthParam('washerInner'),
      optionalLengthParam('washerOuter'),
      optionalLengthParam('washerThickness'),
      countParam('radialSegments', PROCEDURAL_DEFAULTS.threadedFastener.radialSegments, 6, 64),
      countParam('segmentsPerTurn', PROCEDURAL_DEFAULTS.threadedFastener.segmentsPerTurn, 2, 24),
    ],
    defaults: PROCEDURAL_DEFAULTS.threadedFastener,
    // 零件沿 Y 从 0 长到 totalHeight，抬升半个总高即贴地（螺母/垫圈取其自身高度）。
    groundOffset: (params, fields) =>
      fastenerPlanFromGeometry({
        params,
        partType: fields?.partType as FastenerPartType | undefined,
        headType: fields?.headType as FastenerHeadType | undefined,
        threadGrade: fields?.threadGrade as FastenerThreadGrade | undefined,
      }).dimensions.totalHeight / 2,
    edgeHighlight: false,
    estimate: (params, fields) => {
      const plan = fastenerPlanFromGeometry({
        params,
        partType: fields?.partType as FastenerPartType | undefined,
        headType: fields?.headType as FastenerHeadType | undefined,
        threadGrade: fields?.threadGrade as FastenerThreadGrade | undefined,
      })
      return { triangles: plan.triangles, source: 'exact' }
    },
  },
  involuteGear: {
    kind: 'procedural',
    shape: 'involuteGear',
    label: 'involuteGear',
    params: [
      lengthParam('module', PROCEDURAL_DEFAULTS.involuteGear.module, {
        min: 0.0005,
        max: 0.005,
        step: 0.0005,
      }),
      countParam('teeth', PROCEDURAL_DEFAULTS.involuteGear.teeth, 8, 80),
      scalarParam('pressureAngle', PROCEDURAL_DEFAULTS.involuteGear.pressureAngle, 10, 25, 0.5),
      lengthParam('faceWidth', PROCEDURAL_DEFAULTS.involuteGear.faceWidth, {
        min: 0.002,
        max: 0.03,
        step: 0.001,
      }),
      optionalLengthParam('bore', { max: 0.5, step: 0.001 }),
      optionalLengthParam('keywayWidth', { max: 0.1, step: 0.001 }),
      optionalLengthParam('keywayDepth', { max: 0.1, step: 0.001 }),
      scalarParam('helixAngle', PROCEDURAL_DEFAULTS.involuteGear.helixAngle, -45, 45, 1),
      countParam('samplesPerFlank', PROCEDURAL_DEFAULTS.involuteGear.samplesPerFlank, 8, 32),
    ],
    defaults: PROCEDURAL_DEFAULTS.involuteGear,
    groundOffset: (params) => involuteGearPlan(params).faceWidth / 2,
    edgeHighlight: false,
    estimate: (params) => ({ triangles: involuteGearPlan(params).triangles, source: 'estimate' }),
  },
  rack: {
    kind: 'procedural',
    shape: 'rack',
    label: 'rack',
    params: [
      lengthParam('module', PROCEDURAL_DEFAULTS.rack.module, {
        min: 0.0005,
        max: 0.005,
        step: 0.0005,
      }),
      countParam('teeth', PROCEDURAL_DEFAULTS.rack.teeth, 4, 80),
      scalarParam('pressureAngle', PROCEDURAL_DEFAULTS.rack.pressureAngle, 10, 25, 0.5),
      lengthParam('faceWidth', PROCEDURAL_DEFAULTS.rack.faceWidth, {
        min: 0.002,
        max: 0.03,
        step: 0.001,
      }),
      lengthParam('height', PROCEDURAL_DEFAULTS.rack.height, {
        min: 0.001,
        max: 0.1,
        step: 0.001,
      }),
      countParam('samplesPerFlank', PROCEDURAL_DEFAULTS.rack.samplesPerFlank, 8, 32),
    ],
    defaults: PROCEDURAL_DEFAULTS.rack,
    groundOffset: (params) => rackPlan(params).height / 2,
    edgeHighlight: false,
    estimate: (params) => ({ triangles: rackPlan(params).triangles, source: 'estimate' }),
  },
  sprocket: {
    kind: 'procedural',
    shape: 'sprocket',
    label: 'sprocket',
    params: [
      lengthParam('pitch', PROCEDURAL_DEFAULTS.sprocket.pitch, {
        min: 0.005,
        max: 0.0508,
        step: 0.0001,
      }),
      countParam('teeth', PROCEDURAL_DEFAULTS.sprocket.teeth, 9, 80),
      lengthParam('rollerDiameter', PROCEDURAL_DEFAULTS.sprocket.rollerDiameter, {
        min: 0.001,
        max: 0.03,
        step: 0.00005,
      }),
      lengthParam('thickness', PROCEDURAL_DEFAULTS.sprocket.thickness, {
        min: 0.001,
        max: 0.02,
        step: 0.0005,
      }),
      optionalLengthParam('bore', { max: 0.2, step: 0.001 }),
    ],
    defaults: PROCEDURAL_DEFAULTS.sprocket,
    groundOffset: (params) => sprocketPlan(params).thickness / 2,
    edgeHighlight: false,
    estimate: (params) => ({ triangles: sprocketPlan(params).triangles, source: 'estimate' }),
  },
  shaft: {
    kind: 'procedural',
    shape: 'shaft',
    label: 'shaft',
    params: [
      lengthParam('diameter', PROCEDURAL_DEFAULTS.shaft.diameter, {
        min: 0.001,
        max: 0.5,
        step: 0.0005,
      }),
      lengthParam('length', PROCEDURAL_DEFAULTS.shaft.length, {
        min: 0.01,
        max: 5,
        step: 0.001,
      }),
      optionalLengthParam('chamfer', { max: 0.1, step: 0.0005 }),
      countParam('radialSegments', PROCEDURAL_DEFAULTS.shaft.radialSegments, 8, 64),
    ],
    defaults: PROCEDURAL_DEFAULTS.shaft,
    groundOffset: (params) => shaftPlan(params).length / 2,
    edgeHighlight: false,
    estimate: (params) => ({ triangles: shaftPlan(params).triangles, source: 'estimate' }),
  },
  extrusionProfile: {
    kind: 'procedural',
    shape: 'extrusionProfile',
    label: 'extrusionProfile',
    params: [
      lengthParam('size', PROCEDURAL_DEFAULTS.extrusionProfile.size, {
        min: 0.01,
        max: 0.5,
        step: 0.001,
        hidden: true,
      }),
      lengthParam('length', PROCEDURAL_DEFAULTS.extrusionProfile.length, {
        min: 0.1,
        max: 1.5,
        step: 0.001,
      }),
      scalarParam('capStart', PROCEDURAL_DEFAULTS.extrusionProfile.capStart, 0, 1, 1),
      scalarParam('capEnd', PROCEDURAL_DEFAULTS.extrusionProfile.capEnd, 0, 1, 1),
    ],
    defaults: PROCEDURAL_DEFAULTS.extrusionProfile,
    groundOffset: (params) => params.length / 2,
    edgeHighlight: false,
    estimate: (params, fields) => ({
      triangles: extrusionProfilePlan(params, fields?.series).triangles,
      source: 'estimate',
    }),
  },
  bearing: {
    kind: 'procedural',
    shape: 'bearing',
    label: 'bearing',
    params: [
      lengthParam('bore', PROCEDURAL_DEFAULTS.bearing.bore, {
        min: 0.001,
        max: 0.2,
        step: 0.0005,
      }),
      lengthParam('outerDiameter', PROCEDURAL_DEFAULTS.bearing.outerDiameter, {
        min: 0.002,
        max: 0.5,
        step: 0.0005,
      }),
      lengthParam('width', PROCEDURAL_DEFAULTS.bearing.width, {
        min: 0.001,
        max: 0.1,
        step: 0.0005,
      }),
      countParam('ballCount', PROCEDURAL_DEFAULTS.bearing.ballCount, 6, 30),
      lengthParam('ballDiameter', PROCEDURAL_DEFAULTS.bearing.ballDiameter, {
        min: 0.0005,
        max: 0.06,
        step: 0.0001,
      }),
    ],
    defaults: PROCEDURAL_DEFAULTS.bearing,
    groundOffset: (params) => bearingPlan(params).width / 2,
    edgeHighlight: false,
    estimate: (params) => ({ triangles: bearingPlan(params).triangles, source: 'estimate' }),
  },
  wall: {
    kind: 'procedural',
    shape: 'wall',
    label: 'wall',
    params: [
      lengthParam('width', PROCEDURAL_DEFAULTS.wall.width, {
        min: 0.1,
        max: 100,
        step: 0.01,
      }),
      lengthParam('height', PROCEDURAL_DEFAULTS.wall.height, {
        min: 0.1,
        max: 50,
        step: 0.01,
      }),
      lengthParam('thickness', PROCEDURAL_DEFAULTS.wall.thickness, {
        min: 0.02,
        max: 2,
        step: 0.01,
      }),
      {
        key: 'archSegments',
        label: 'archSegments',
        valueType: 'count',
        min: 4,
        max: 64,
        step: 1,
        integer: true,
        required: true,
        default: PROCEDURAL_DEFAULTS.wall.archSegments,
        hidden: true,
      },
    ],
    defaults: PROCEDURAL_DEFAULTS.wall,
    groundOffset: (params) => params.height / 2,
    edgeHighlight: false,
    // 墙 + n 个洞口：挤出后三角化随洞口排列略有浮动。
    // 12 + 20n 覆盖矩形洞；每个拱洞再按 4 × archSegments 预留，
    // 都是稳定上界，用于预算而不是精确网格计数。
    estimate: (params, fields) => {
      const openings = Math.min(
        WALL_OPENING_MAX,
        Math.max(0, Math.floor(fields?.openingCount ?? 0)),
      )
      const arches = Math.min(openings * 2, Math.max(0, Math.floor(fields?.archOpeningCount ?? 0)))
      const segments = Math.min(64, Math.max(4, Math.floor(numberOr(params, 'archSegments', 16))))
      return { triangles: 12 + 20 * openings + 4 * segments * arches, source: 'estimate' }
    },
  },
} satisfies Record<ProceduralShape, ProceduralGeometryDefinition>

/** 注册表顺序（与 PRIMITIVE_SHAPES 一致，测试保证）。 */
export const GEOMETRY_SHAPES = PRIMITIVE_SHAPES

export const PROCEDURAL_GEOMETRY_SHAPES = PROCEDURAL_SHAPES

export function getGeometryDefinition(shape: string): GeometryDefinition | null {
  return (
    (GEOMETRY_DEFS as Record<string, GeometryDefinition>)[shape] ??
    (PROCEDURAL_GEOMETRY_DEFS as Record<string, GeometryDefinition>)[shape] ??
    null
  )
}

export function isPrimitiveGeometryDefinition(
  definition: GeometryDefinition | null,
): definition is PrimitiveGeometryDefinition {
  return definition?.kind === 'primitive'
}

/** 供 UI 生成表单/提示：返回形状的参数描述；未知形状返回 null。 */
export function describeGeometry(shape: string): GeometryDefinition | null {
  return getGeometryDefinition(shape)
}

export function createDefaultGeometryParams(shape: GeometryShape): Record<string, number> {
  const def = getGeometryDefinition(shape)
  if (!def) return {}
  const params: Record<string, number> = {}
  for (const param of def.params) {
    if (param.required) params[param.key] = param.default
  }
  return params
}

export function geometryParamDefinition(
  shape: string,
  key: string,
): GeometryParamDefinition | null {
  return getGeometryDefinition(shape)?.params.find((param) => param.key === key) ?? null
}

/** 把长度类参数按单位换算（如素材 mm → 场景 m、米制默认值 → 素材 mm），角度/段数不变。 */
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

/**
 * 实例化缩放：除了注册表里的 length 参数，还要缩放墙体顶层的洞口尺寸。
 * 素材单位 → 场景米、以及反向换算都必须走这里，避免只缩墙不缩窗。
 */
export function scaleEditableGeometry<T extends EditableGeometry>(geometry: T, factor: number): T {
  if (factor === 1 || geometry.kind === 'sweep') return geometry
  if (geometry.kind === 'procedural' && geometry.shape === 'wall') {
    return {
      ...geometry,
      params: scaleGeometryParams(
        geometry.shape,
        geometry.params as Record<string, number>,
        factor,
      ),
      openings: geometry.openings.map((opening): WallOpening => ({
        ...opening,
        x: opening.x * factor,
        y: opening.y * factor,
        width: opening.width * factor,
        height: opening.height * factor,
      })),
    } as T
  }
  return {
    ...geometry,
    params: scaleGeometryParams(geometry.shape, geometry.params as Record<string, number>, factor),
  } as T
}

export interface GeometryParamIssue {
  code: 'unknown_shape' | 'unknown_param' | 'invalid_type' | 'out_of_range' | 'not_integer'
  path: string
  message: string
}

export type GeometryParamValidation =
  | { success: true; shape: GeometryShape; params: Record<string, number> }
  | { success: false; issues: GeometryParamIssue[] }

/**
 * 元数据校验（供后台/素材导入等非 scene 场景使用）。
 * 参数元数据统一使用场景米制；调用方若持有素材单位数值，先用 scaleGeometryParams 换算。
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
      if (param.required) params[param.key] = param.default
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

/** 编辑器预览细分：入库值的一半，夹在 8–64，兼顾形体与拖拽流畅度。 */
export const PREVIEW_SEGMENT_MIN = 8
export const PREVIEW_SEGMENT_MAX = 64

export function previewSegmentCount(segments: number): number {
  return Math.min(PREVIEW_SEGMENT_MAX, Math.max(PREVIEW_SEGMENT_MIN, Math.round(segments / 2)))
}

/** 从任意几何对象中取注册表关心的枚举字段，避免把整个几何对象当字段表传。 */
export function geometryEnumFields(geometry: unknown): GeometryEnumFields {
  const source = geometry as {
    profile?: unknown
    partType?: unknown
    headType?: unknown
    threadGrade?: unknown
    series?: unknown
    openings?: unknown
  }
  const pick = (value: unknown): string | undefined =>
    typeof value === 'string' ? value : undefined
  const openings = Array.isArray(source.openings)
    ? (source.openings as Array<{ shape?: unknown }>)
    : undefined
  return {
    profile: pick(source.profile),
    partType: pick(source.partType),
    headType: pick(source.headType),
    threadGrade: pick(source.threadGrade),
    series: pick(source.series),
    openingCount: openings?.length,
    archOpeningCount: openings?.reduce(
      (total, opening) =>
        total + (opening?.shape === 'arch' ? 1 : opening?.shape === 'circle' ? 2 : 0),
      0,
    ),
  }
}

/** 只缩小分段参数，不改尺寸/圈数；返回新对象，绝不修改场景参数。 */
export function previewGeometryParams(
  params: Readonly<Record<string, number>>,
): Record<string, number> {
  const preview: Record<string, number> = { ...params }
  for (const key of Object.keys(preview)) {
    if (key === 'turns' || !key.endsWith('Segments')) continue
    preview[key] = previewSegmentCount(preview[key])
  }
  return preview
}

/**
 * 三角面估算入口。
 * - 已注册形状：公式精确（测试与 three 实际 index.count/3 对照）。
 * - 未知形状：返回保守上界并标记 source='unknown'，不再计 0。
 */
export function estimateTriangles(
  shape: string,
  params: Readonly<Record<string, unknown>> = {},
  fields: GeometryEnumFields = {},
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
  return def.estimate(resolved, fields)
}
