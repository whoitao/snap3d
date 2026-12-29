import { z } from 'zod'

import { languageCodeSchema, languageDirectionSchema } from './languages'
import { modelGeometrySchema } from './model-geometry'
import { paginationQuerySchema } from './pagination'

/** M4 冻结的 3D 内容配置契约：Admin 写入与公开读取共用同一份 Zod。 */
export const CONTENT_SCHEMA_VERSION = 1

/** C1.1：项目类型单位。mm 只给工业类型使用，m/cm 行为保持不变。 */
export const PROJECT_TYPE_UNITS = ['m', 'cm', 'mm'] as const
export const projectTypeUnitSchema = z.enum(PROJECT_TYPE_UNITS)
export type ProjectTypeUnit = z.infer<typeof projectTypeUnitSchema>

/** 显示单位 → 米制换算；属性面板/网格/导出共用同一张表。 */
export const UNIT_TO_METERS: Record<ProjectTypeUnit, number> = {
  m: 1,
  cm: 0.01,
  mm: 0.001,
}

export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, '颜色必须是 #RRGGBB 格式')

export const vec3Schema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()])

export const quaternionSchema = z
  .tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()])
  .refine(
    (value) => {
      const [x, y, z, w] = value
      return Math.abs(Math.hypot(x, y, z, w) - 1) < 0.01
    },
    {
      message: '四元数长度必须为 1',
    },
  )

export const catalogKeySchema = z
  .string()
  .trim()
  .min(2, '键至少 2 个字符')
  .max(80)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, '键只能包含字母、数字、点、下划线与连字符')

export const projectTypeCodeSchema = z
  .string()
  .trim()
  .min(2, '代码至少 2 个字符')
  .max(40)
  .regex(/^[a-z][a-z0-9_-]*$/, '代码只能包含小写字母、数字、下划线与连字符')

const positiveSize = z.number().positive('尺寸必须大于 0').max(10000)

// —— 基础几何：9 种参数化几何体（PRD 3.5） ——
export const PRIMITIVE_SHAPES = [
  'box',
  'wedge',
  'sphere',
  'cylinder',
  'cone',
  'torus',
  'plane',
  'capsule',
  'roundedBox',
  'trapezoidWall',
  'cylinderWall',
  'dome',
] as const

export type PrimitiveShape = (typeof PRIMITIVE_SHAPES)[number]

export const boxParamsSchema = z.strictObject({
  width: positiveSize.default(1),
  height: positiveSize.default(1),
  depth: positiveSize.default(1),
})

/** 三棱柱：底面沿 X，竖直面在 -X 侧，用于山墙、坡屋顶、斜撑。 */
export const wedgeParamsSchema = z.strictObject({
  width: positiveSize.default(1),
  height: positiveSize.default(1),
  depth: positiveSize.default(1),
  /** 纹理角度（度）：UV 绕面中心旋转，用于让砖缝贴合斜面。 */
  uvRotation: z.number().min(-180).max(180).default(0),
})

/** 梯形墙：左右斜边与底边的夹角可分别设置，90° 为垂直墙，用于堤坝、挡土墙与斜边装饰墙。 */
export const trapezoidWallParamsSchema = z.strictObject({
  width: positiveSize.default(4),
  /** 左斜边与底边夹角（度）：90 垂直，小于 90 向内收窄，大于 90 外扩。 */
  leftAngle: z.number().min(15).max(165).default(75),
  /** 右斜边与底边夹角（度），含义与 leftAngle 相同。 */
  rightAngle: z.number().min(15).max(165).default(75),
  height: positiveSize.default(2.5),
  depth: positiveSize.default(0.2),
  uvRotation: z.number().min(-180).max(180).default(0),
})

/** 圆柱墙（环形墙）：沿圆周展开的直墙，用于蒙古包、圆形粮仓与弧形围合。 */
export const cylinderWallParamsSchema = z.strictObject({
  /** 中面半径（米）：墙体厚度沿径向向内/外各占一半。 */
  radius: positiveSize.min(0.05).max(100).default(2.5),
  height: positiveSize.min(0.1).max(50).default(2.5),
  thickness: positiveSize.min(0.02).max(2).default(0.2),
  /** 弧角（度）：360 为整圆，小于 360 得到弧形墙。 */
  arcAngle: z.number().min(15).max(360).default(360),
  /** 拱形洞口采样段数；不参与缩放，编辑器默认隐藏。 */
  archSegments: z.number().int().min(4).max(64).default(16),
})

/** 穹顶：底部落在 y=0 的旋转椭球壳，用于蒙古包顶、穹顶展厅与曲面屋面。 */
export const domeParamsSchema = z.strictObject({
  radius: positiveSize.min(0.05).max(100).default(2.5),
  height: positiveSize.min(0.05).max(50).default(1.5),
  thickness: positiveSize.min(0.02).max(2).default(0.12),
  /** 顶部中空半径：0 为封闭穹顶，大于 0 得到天窗式开口（几何层按 radius 上限收敛）。 */
  topRadius: z.number().min(0).max(100).default(0),
  /** 扇形弧角（度）：360 为完整穹顶，小于 360 得到扇形穹顶。 */
  arcAngle: z.number().min(15).max(360).default(360),
  radialSegments: z.number().int().min(3).max(128).default(64),
})

/** 穹顶母线采样段数：外轮廓与内轮廓各 steps+1 个点，三角面估算与几何共用。 */
export const DOME_PROFILE_SEGMENTS = 16

export const sphereParamsSchema = z.strictObject({
  radius: positiveSize.default(0.5),
  widthSegments: z.number().int().min(3).max(128).default(32),
  heightSegments: z.number().int().min(2).max(128).default(16),
})

export const cylinderParamsSchema = z.strictObject({
  radiusTop: positiveSize.default(0.5),
  radiusBottom: positiveSize.default(0.5),
  height: positiveSize.default(1),
  radialSegments: z.number().int().min(3).max(128).default(32),
})

export const coneParamsSchema = z.strictObject({
  radius: positiveSize.default(0.5),
  height: positiveSize.default(1),
  /** 扇形弧角（度）：360 为完整圆锥，小于 360 得到带封闭剖面的扇形圆锥。 */
  arcAngle: z.number().min(15).max(360).default(360),
  radialSegments: z.number().int().min(3).max(128).default(32),
})

export const torusParamsSchema = z.strictObject({
  radius: positiveSize.default(0.5),
  tube: positiveSize.default(0.2),
  radialSegments: z.number().int().min(3).max(64).default(16),
  tubularSegments: z.number().int().min(3).max(256).default(64),
})

export const planeParamsSchema = z.strictObject({
  width: positiveSize.default(1),
  height: positiveSize.default(1),
})

export const capsuleParamsSchema = z.strictObject({
  radius: positiveSize.default(0.3),
  length: positiveSize.default(0.6),
  capSegments: z.number().int().min(1).max(64).default(8),
  radialSegments: z.number().int().min(3).max(128).default(16),
})

export const roundedBoxParamsSchema = z.strictObject({
  width: positiveSize.default(1),
  height: positiveSize.default(1),
  depth: positiveSize.default(1),
  radius: positiveSize.default(0.08),
  segments: z.number().int().min(1).max(16).default(4),
})

const primitiveGeometryBaseSchema = z.discriminatedUnion('shape', [
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('box'),
    params: boxParamsSchema,
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('wedge'),
    params: wedgeParamsSchema,
    /** 山墙洞口：沿 Z（厚度方向）贯通，复用墙体洞口模型，仅支持窗。 */
    openings: z.lazy(() => z.array(wallOpeningSchema).max(WALL_OPENING_MAX).default([])),
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('trapezoidWall'),
    params: trapezoidWallParamsSchema,
    /** 梯形墙洞口：同样沿厚度方向贯通，复用墙体洞口模型，仅支持窗。 */
    openings: z.lazy(() => z.array(wallOpeningSchema).max(WALL_OPENING_MAX).default([])),
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('sphere'),
    params: sphereParamsSchema,
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('cylinder'),
    params: cylinderParamsSchema,
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('cone'),
    params: coneParamsSchema,
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('torus'),
    params: torusParamsSchema,
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('plane'),
    params: planeParamsSchema,
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('capsule'),
    params: capsuleParamsSchema,
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('roundedBox'),
    params: roundedBoxParamsSchema,
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('cylinderWall'),
    params: cylinderWallParamsSchema,
    /** 圆柱墙洞口：x/width 按中面弧长计，沿墙厚径向贯通，门与窗都支持。 */
    openings: z.lazy(() => z.array(wallOpeningSchema).max(WALL_OPENING_MAX).default([])),
  }),
  z.strictObject({
    kind: z.literal('primitive').default('primitive'),
    shape: z.literal('dome'),
    params: domeParamsSchema,
  }),
])

/** 三角墙/梯形墙/圆柱墙的洞口依赖自身轮廓，必须落在形状内部；与墙体一样在 schema 层兜住。 */
export const primitiveGeometrySchema = primitiveGeometryBaseSchema.superRefine((geometry, ctx) => {
  const issues =
    geometry.shape === 'wedge'
      ? validateWedgeOpenings(geometry.params.width, geometry.params.height, geometry.openings)
      : geometry.shape === 'trapezoidWall'
        ? validateTrapezoidWallOpenings(geometry.params, geometry.openings)
        : geometry.shape === 'cylinderWall'
          ? validateCylinderWallOpenings(geometry.params, geometry.openings)
          : []
  for (const issue of issues) {
    ctx.addIssue({
      code: 'custom',
      message: issue.message,
      path: issue.openingIndex === undefined ? ['openings'] : ['openings', issue.openingIndex, 'x'],
    })
  }
})

export type PrimitiveGeometry = z.infer<typeof primitiveGeometrySchema>

export const DEFAULT_PRIMITIVE_PARAMS: Record<PrimitiveShape, Record<string, number>> = {
  box: { width: 1, height: 1, depth: 1 },
  wedge: { width: 1, height: 1, depth: 1, uvRotation: 0 },
  sphere: { radius: 0.5, widthSegments: 32, heightSegments: 16 },
  cylinder: { radiusTop: 0.5, radiusBottom: 0.5, height: 1, radialSegments: 32 },
  cone: { radius: 0.5, height: 1, arcAngle: 360, radialSegments: 32 },
  torus: { radius: 0.5, tube: 0.2, radialSegments: 16, tubularSegments: 64 },
  plane: { width: 1, height: 1 },
  capsule: { radius: 0.3, length: 0.6, capSegments: 8, radialSegments: 16 },
  roundedBox: { width: 1, height: 1, depth: 1, radius: 0.08, segments: 4 },
  trapezoidWall: {
    width: 4,
    leftAngle: 75,
    rightAngle: 75,
    height: 2.5,
    depth: 0.2,
    uvRotation: 0,
  },
  cylinderWall: { radius: 2.5, height: 2.5, thickness: 0.2, arcAngle: 360, archSegments: 16 },
  dome: {
    radius: 2.5,
    height: 1.5,
    thickness: 0.12,
    topRadius: 0,
    arcAngle: 360,
    radialSegments: 64,
  },
}

// —— 程序化曲面（D8）：v3 增量几何，与 9 种 primitive 并列 ——

export const PROCEDURAL_SHAPES = [
  'hyperbolicParaboloid',
  'hyperboloidOneSheet',
  'hyperboloidTwoSheet',
  'helicoid',
  'surfaceOfRevolution',
  'threadedFastener',
  'involuteGear',
  'rack',
  'sprocket',
  'shaft',
  'extrusionProfile',
  'bearing',
  'wall',
] as const

export type ProceduralShape = (typeof PROCEDURAL_SHAPES)[number]

/** B2 紧固件：零件类型决定整体轮廓，头型与螺纹等级为枚举字段（与 surfaceOfRevolution.profile 同模式）。 */
export const FASTENER_PART_TYPES = ['bolt', 'screw', 'setScrew', 'stud', 'nut', 'washer'] as const
export type FastenerPartType = (typeof FASTENER_PART_TYPES)[number]

export const FASTENER_HEAD_TYPES = ['hex', 'socket', 'pan', 'countersunk', 'set'] as const
export type FastenerHeadType = (typeof FASTENER_HEAD_TYPES)[number]

/** L0 为低模螺纹（粗分段），L1 为简化螺旋脊；L2（贴图/GLB）留给内容管线。 */
export const FASTENER_THREAD_GRADES = ['L0', 'L1'] as const
export type FastenerThreadGrade = (typeof FASTENER_THREAD_GRADES)[number]

/** 旋转体只做 Q8-A 的 3 个预设母线，不做自由曲线编辑。 */
export const REVOLUTION_PROFILES = ['vase', 'lampshade', 'bowl'] as const
export type RevolutionProfile = (typeof REVOLUTION_PROFILES)[number]

const uSegmentsSchema = z.number().int().min(4).max(128).default(24)
const vSegmentsSchema = z.number().int().min(2).max(128).default(24)
const radialSegmentsSchema = z.number().int().min(3).max(128).default(32)
const heightSegmentsSchema = z.number().int().min(2).max(128).default(16)

/** 双曲抛物面（马鞍面）：以包围盒中心为原点，y 正好落在 ±height/2。 */
export const hyperbolicParaboloidParamsSchema = z.strictObject({
  width: positiveSize.default(1),
  depth: positiveSize.default(1),
  height: positiveSize.default(0.5),
  uSegments: uSegmentsSchema,
  vSegments: vSegmentsSchema,
})

/** 单叶双曲面：腰部半径固定为 radius，按 height 截取上下两端。 */
export const hyperboloidOneSheetParamsSchema = z.strictObject({
  radius: positiveSize.default(0.5),
  height: positiveSize.default(1),
  radialSegments: radialSegmentsSchema,
  heightSegments: heightSegmentsSchema,
})

/** 双叶双曲面：height 为上下两片合计高度；两片之间保留 2 × radius 的间隙。 */
export const hyperboloidTwoSheetParamsSchema = z.strictObject({
  radius: positiveSize.default(0.35),
  height: positiveSize.default(1.2),
  radialSegments: radialSegmentsSchema,
  heightSegments: heightSegmentsSchema,
})

/** 螺旋面：半径 0 处收束成中轴，turns 为沿高度旋转的圈数。 */
export const helicoidParamsSchema = z.strictObject({
  radius: positiveSize.default(0.6),
  height: positiveSize.default(1),
  turns: z.number().min(0.25).max(8).default(1.5),
  radialSegments: radialSegmentsSchema,
  heightSegments: heightSegmentsSchema,
})

/** 旋转体：profile 选择预设母线，radius 为母线最大半径的比例基准。 */
export const surfaceOfRevolutionParamsSchema = z.strictObject({
  radius: positiveSize.default(0.5),
  height: positiveSize.default(1),
  radialSegments: radialSegmentsSchema,
  heightSegments: heightSegmentsSchema,
})

/**
 * 紧固件参数（B2 · C2.1/C2.2）。
 *
 * 长度类参数（diameter / pitch / length / threadLength）沿用素材单位：industrial
 * 素材存 mm（M8×30 = 8 / 1.25 / 30），实例化时 `scaleGeometryParams` 统一换算成米，
 * 因此 schema 里不能写死 M3–M12 的绝对值。越界校验由 API 按项目类型单位完成（422）。
 *
 * length 的语义随 partType 变化，避免出现无效参数：
 * - bolt / screw / setScrew / stud：杆长；
 * - nut：旧数据的螺母高度（新数据优先用 nutHeight）；
 * - washer：旧数据的垫圈厚度（新数据优先用 washerThickness）。
 *
 * 对边与垫圈三径是可选的覆盖参数：缺省时按直径查 ISO 标准表，
 * 这样旧数据（只有 length）无需迁移，新表单也能直接编辑绝对尺寸。
 */
export const threadedFastenerParamsSchema = z.strictObject({
  diameter: positiveSize.default(8),
  pitch: positiveSize.default(1.25),
  // 不再给 length 设默认值：螺母/垫圈未填 height/thickness 时要能回落到 ISO 标准值。
  length: z.number().nonnegative('长度不能为负').max(10000).optional(),
  threadLength: z.number().nonnegative('螺纹长度不能为负').max(10000).default(22),
  radialSegments: z.number().int().min(6).max(64).default(24),
  segmentsPerTurn: z.number().int().min(2).max(24).default(8),
  /** 六角对边 s；螺母与六角头共用，缺省取 ISO 标准值。 */
  acrossFlats: z.number().positive('对边必须大于 0').max(10000).optional(),
  /** 螺母高度；缺省继续用旧 length，再缺省取 ISO 标准值。 */
  nutHeight: z.number().positive('螺母高度必须大于 0').max(10000).optional(),
  /** 垫圈内径；缺省取 ISO 标准值。 */
  washerInner: z.number().positive('垫圈内径必须大于 0').max(10000).optional(),
  /** 垫圈外径；缺省取 ISO 标准值。 */
  washerOuter: z.number().positive('垫圈外径必须大于 0').max(10000).optional(),
  /** 垫圈厚度；缺省继续用旧 length，再缺省取 ISO 标准值。 */
  washerThickness: z.number().positive('垫圈厚度必须大于 0').max(10000).optional(),
})

/**
 * B3 机械传动 / 轴类 / 型材参数。
 *
 * 素材端以 mm 录入；插入场景时 `scaleGeometryParams` 统一换算为米，
 * 因此长度类下限只要求为正，上限保留 mm 语义的宽松范围。
 * 齿顶圆 = m(z+2)、分度圆 = mz、中心距 = m(z1+z2)/2；bore/keyway 为 0 表示不加工。
 */
export const involuteGearParamsSchema = z.strictObject({
  module: z.number().positive().max(5).default(2),
  teeth: z.number().int().min(8).max(80).default(20),
  pressureAngle: z.number().min(10).max(25).default(20),
  faceWidth: z.number().positive().max(30).default(10),
  bore: z.number().nonnegative().max(500).default(0),
  keywayWidth: z.number().nonnegative().max(100).default(0),
  keywayDepth: z.number().nonnegative().max(100).default(0),
  helixAngle: z.number().min(-45).max(45).default(0),
  samplesPerFlank: z.number().int().min(8).max(32).default(8),
})

export const rackParamsSchema = z.strictObject({
  module: z.number().positive().max(5).default(2),
  teeth: z.number().int().min(4).max(80).default(20),
  pressureAngle: z.number().min(10).max(25).default(20),
  faceWidth: z.number().positive().max(30).default(10),
  height: z.number().positive().max(100).default(10),
  samplesPerFlank: z.number().int().min(8).max(32).default(8),
})

export const sprocketParamsSchema = z.strictObject({
  pitch: z.number().positive().max(50).default(12.7),
  teeth: z.number().int().min(9).max(80).default(18),
  rollerDiameter: z.number().positive().max(30).default(7.75),
  thickness: z.number().positive().max(20).default(6),
  bore: z.number().nonnegative().max(200).default(0),
})

export const shaftParamsSchema = z.strictObject({
  diameter: z.number().positive().max(500).default(20),
  length: z.number().positive().max(5000).default(100),
  chamfer: z.number().nonnegative().max(100).default(0.5),
  radialSegments: z.number().int().min(8).max(64).default(32),
})

export const EXTRUSION_SERIES = ['2020', '3030', '4040'] as const
export type ExtrusionSeries = (typeof EXTRUSION_SERIES)[number]

export const extrusionProfileParamsSchema = z.strictObject({
  /** 截面边长；与 length 同为长度参数，缺省 20 表示 2020 系列（素材 mm）。 */
  size: z.number().positive().max(500).default(20),
  length: z.number().positive().max(1500).default(500),
  capStart: z.number().int().min(0).max(1).default(1),
  capEnd: z.number().int().min(0).max(1).default(1),
})

export const bearingParamsSchema = z.strictObject({
  bore: z.number().positive().max(200).default(8),
  outerDiameter: z.number().positive().max(500).default(22),
  width: z.number().positive().max(100).default(7),
  ballCount: z.number().int().min(6).max(30).default(8),
  ballDiameter: z.number().positive().max(60).default(3.5),
})

/** 墙体：矩形/拱形门窗洞，一个墙体节点生成一个带洞的 mesh。 */
export const WALL_OPENING_MAX = 18
export const WALL_OPENING_MIN_SIZE = 0.1
export const WALL_OPENING_MARGIN = 0.05
export const WALL_OPENING_MIN_GAP = 0.02
export const WALL_OPENING_KINDS = ['window', 'door'] as const
export const WALL_OPENING_SHAPES = ['rect', 'arch', 'circle'] as const
export type WallOpeningKind = (typeof WALL_OPENING_KINDS)[number]
export type WallOpeningShape = (typeof WALL_OPENING_SHAPES)[number]

export const wallOpeningSchema = z.strictObject({
  id: z.string().trim().min(1).max(40),
  /** 窗是墙内洞口，门落地并切开墙底轮廓。 */
  kind: z.enum(WALL_OPENING_KINDS).default('window'),
  /** 拱形顶部为半圆，`height` 含拱高；圆形仅窗洞，直径取 `width`，`height` 始终等同 `width`。 */
  shape: z.enum(WALL_OPENING_SHAPES).default('rect'),
  /** 洞口中心到墙左端的距离（米）。 */
  x: z.number().finite(),
  /** 洞口下沿到墙底的距离（米）；门必须为 0。 */
  y: z.number().finite().min(0),
  width: z.number().positive().min(WALL_OPENING_MIN_SIZE).max(1000),
  height: z.number().positive().min(WALL_OPENING_MIN_SIZE).max(1000),
})

export const wallParamsSchema = z.strictObject({
  width: positiveSize.min(0.1).max(100).default(4),
  height: positiveSize.min(0.1).max(50).default(3),
  thickness: positiveSize.min(0.02).max(2).default(0.2),
  /** 拱形顶部采样段数；不参与缩放，编辑器默认隐藏。 */
  archSegments: z.number().int().min(4).max(64).default(16),
})

export type WallOpening = z.infer<typeof wallOpeningSchema>
export type WallParams = z.infer<typeof wallParamsSchema>

/** 洞口实际占用的高度：圆形洞口按直径（width）计算，避免存储的 height 与圆不一致。 */
export function wallOpeningHeight(
  opening: Pick<WallOpening, 'shape' | 'width' | 'height'>,
): number {
  return opening.shape === 'circle' ? opening.width : opening.height
}

export interface WallOpeningIssue {
  code:
    | 'out_of_bounds'
    | 'overlap'
    | 'too_many'
    | 'door_sill'
    | 'arch_too_short'
    | 'circle_door'
    | 'door_unsupported'
  openingIndex?: number
  openingId?: string
  message: string
}

/**
 * 洞口相对墙体的约束。Zod 负责单字段范围，这里负责依赖墙尺寸的规则；
 * 编辑器与场景 schema 共用，避免 UI 允许、保存时才报错。
 */
export function validateWallOpenings(
  width: number,
  height: number,
  openings: readonly Pick<WallOpening, 'id' | 'kind' | 'shape' | 'x' | 'y' | 'width' | 'height'>[],
): WallOpeningIssue[] {
  const issues: WallOpeningIssue[] = []
  if (openings.length > WALL_OPENING_MAX) {
    issues.push({
      code: 'too_many',
      message: `每面墙最多 ${WALL_OPENING_MAX} 个洞口`,
    })
  }

  const epsilon = 1e-6
  openings.forEach((opening, index) => {
    const left = opening.x - opening.width / 2
    const right = opening.x + opening.width / 2
    const bottom = opening.y
    const top = opening.y + wallOpeningHeight(opening)
    const isDoor = opening.kind === 'door'
    if (isDoor && opening.shape === 'circle') {
      issues.push({
        code: 'circle_door',
        openingIndex: index,
        openingId: opening.id,
        message: '圆形洞口仅支持窗，门洞请使用矩形或拱形',
      })
    }
    const horizontalOutside =
      left < WALL_OPENING_MARGIN - epsilon || right > width - WALL_OPENING_MARGIN + epsilon
    const verticalOutside = isDoor
      ? bottom < -epsilon || top > height + epsilon
      : bottom < WALL_OPENING_MARGIN - epsilon || top > height - WALL_OPENING_MARGIN + epsilon
    if (horizontalOutside || verticalOutside) {
      issues.push({
        code: 'out_of_bounds',
        openingIndex: index,
        openingId: opening.id,
        message: isDoor
          ? '门洞超出墙体：两侧至少留 5 cm，高度不能超过墙高'
          : '洞口超出墙体，窗洞四周至少留 5 cm',
      })
    }
    if (isDoor && Math.abs(opening.y) > epsilon) {
      issues.push({
        code: 'door_sill',
        openingIndex: index,
        openingId: opening.id,
        message: '门洞必须落地，下沿距墙底为 0',
      })
    }
    if (opening.shape === 'arch' && opening.height + epsilon < opening.width / 2) {
      issues.push({
        code: 'arch_too_short',
        openingIndex: index,
        openingId: opening.id,
        message: '拱形洞口高度不能小于洞口宽度的一半',
      })
    }
  })

  for (let i = 0; i < openings.length; i += 1) {
    const a = openings[i]!
    for (let j = i + 1; j < openings.length; j += 1) {
      const b = openings[j]!
      const separated =
        a.x + a.width / 2 + WALL_OPENING_MIN_GAP <= b.x - b.width / 2 ||
        b.x + b.width / 2 + WALL_OPENING_MIN_GAP <= a.x - a.width / 2 ||
        a.y + wallOpeningHeight(a) + WALL_OPENING_MIN_GAP <= b.y ||
        b.y + wallOpeningHeight(b) + WALL_OPENING_MIN_GAP <= a.y
      if (!separated) {
        issues.push({
          code: 'overlap',
          openingIndex: j,
          openingId: b.id,
          message: '洞口与其它洞口重叠，至少留 2 cm 墙垛',
        })
      }
    }
  }

  return issues
}

const roundOpening = (value: number) => Number(value.toFixed(6))
const clampOpening = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

/**
 * 把洞口收进当前墙体：位置/尺寸越界会被夹紧，拱形按墙高收窄宽度，
 * 仍然重叠或放不下的洞口直接丢弃。用于载入旧草稿、墙体尺寸缩小后的兜底，
 * 避免单个非法洞口让整份场景校验失败、回退到空场景。
 */
export function fitWallOpenings(
  width: number,
  height: number,
  openings: readonly WallOpening[],
): WallOpening[] {
  const maxOpeningWidth = width - WALL_OPENING_MARGIN * 2
  if (maxOpeningWidth < WALL_OPENING_MIN_SIZE) return []

  const fitted: WallOpening[] = []
  for (const raw of openings.slice(0, WALL_OPENING_MAX)) {
    const isDoor = raw.kind === 'door'
    const maxOpeningHeight = isDoor ? height : height - WALL_OPENING_MARGIN * 2
    if (maxOpeningHeight < WALL_OPENING_MIN_SIZE) continue

    const isCircle = raw.shape === 'circle' && !isDoor
    let openingWidth = roundOpening(clampOpening(raw.width, WALL_OPENING_MIN_SIZE, maxOpeningWidth))
    let openingHeight = roundOpening(
      clampOpening(raw.height, WALL_OPENING_MIN_SIZE, maxOpeningHeight),
    )
    if (isCircle) {
      // 圆形直径同时受墙宽与墙高限制，高度始终等于直径
      openingWidth = roundOpening(
        clampOpening(
          openingWidth,
          WALL_OPENING_MIN_SIZE,
          Math.min(maxOpeningWidth, maxOpeningHeight),
        ),
      )
      openingHeight = openingWidth
    } else if (raw.shape === 'arch' && openingWidth / 2 > openingHeight) {
      openingWidth = roundOpening(Math.max(WALL_OPENING_MIN_SIZE, openingHeight * 2))
    }

    const y = isDoor
      ? 0
      : roundOpening(
          clampOpening(
            raw.y,
            WALL_OPENING_MARGIN,
            Math.max(WALL_OPENING_MARGIN, height - WALL_OPENING_MARGIN - openingHeight),
          ),
        )
    const minX = WALL_OPENING_MARGIN + openingWidth / 2
    const maxX = Math.max(minX, width - WALL_OPENING_MARGIN - openingWidth / 2)
    const x = roundOpening(clampOpening(raw.x, minX, maxX))

    const candidate: WallOpening = {
      ...raw,
      // 圆形不支持门洞，载入异常数据时降级为矩形，保证整面墙可用
      shape: raw.shape === 'circle' && isDoor ? 'rect' : raw.shape,
      x,
      y,
      width: openingWidth,
      height: openingHeight,
    }
    const overlaps = fitted.some((other) => {
      const separated =
        other.x + other.width / 2 + WALL_OPENING_MIN_GAP <= candidate.x - candidate.width / 2 ||
        candidate.x + candidate.width / 2 + WALL_OPENING_MIN_GAP <= other.x - other.width / 2 ||
        other.y + other.height + WALL_OPENING_MIN_GAP <= candidate.y ||
        candidate.y + candidate.height + WALL_OPENING_MIN_GAP <= other.y
      return !separated
    })
    if (!overlaps) fitted.push(candidate)
  }

  return fitted
}

/** 三角墙局部轮廓：底边 (0,0)–(width,0)，顶点 (width/2, height)；返回该 x 处的可用高度。 */
function wedgeCeiling(x: number, width: number, height: number): number {
  const halfWidth = width / 2
  if (!(halfWidth > 0)) return 0
  const ratio = x <= halfWidth ? x / halfWidth : (width - x) / halfWidth
  return Math.max(0, Math.min(1, ratio)) * height
}

/** 洞口在三角墙内可用的最高点：左右边缘与中点三处取最严格值。 */
function wedgeOpeningCeiling(
  opening: Pick<WallOpening, 'x' | 'width'>,
  width: number,
  height: number,
): number {
  return Math.min(
    wedgeCeiling(opening.x - opening.width / 2, width, height),
    wedgeCeiling(opening.x, width, height),
    wedgeCeiling(opening.x + opening.width / 2, width, height),
  )
}

/**
 * 三角墙洞口：先套用矩形墙规则（边距/重叠/数量/圆形门），
 * 再要求整个洞口落在三角形斜面以内。门洞交给墙体几何，这里不支持。
 */
export function validateWedgeOpenings(
  width: number,
  height: number,
  openings: readonly Pick<WallOpening, 'id' | 'kind' | 'shape' | 'x' | 'y' | 'width' | 'height'>[],
): WallOpeningIssue[] {
  const issues = validateWallOpenings(width, height, openings)
  openings.forEach((opening, index) => {
    if (opening.kind === 'door') {
      issues.push({
        code: 'door_unsupported',
        openingIndex: index,
        openingId: opening.id,
        message: '三角墙洞口仅支持窗，落地门洞请使用墙体几何',
      })
      return
    }
    const top = opening.y + wallOpeningHeight(opening)
    if (top > wedgeOpeningCeiling(opening, width, height) - WALL_OPENING_MARGIN + 1e-6) {
      issues.push({
        code: 'out_of_bounds',
        openingIndex: index,
        openingId: opening.id,
        message: '洞口超出三角墙的斜面范围',
      })
    }
  })
  return issues
}

/** 三角墙洞口兜底：先按矩形收进墙体，再压到斜面以内；放不下的直接丢弃。 */
export function fitWedgeOpenings(
  width: number,
  height: number,
  openings: readonly WallOpening[],
): WallOpening[] {
  const fitted = fitWallOpenings(
    width,
    height,
    openings.filter((opening) => opening.kind !== 'door'),
  )
  const result: WallOpening[] = []
  for (const opening of fitted) {
    const available = wedgeOpeningCeiling(opening, width, height) - WALL_OPENING_MARGIN - opening.y
    const heightNext = Math.min(wallOpeningHeight(opening), available)
    if (heightNext < WALL_OPENING_MIN_SIZE) continue

    if (opening.shape === 'circle') {
      const diameter = roundOpening(
        Math.max(WALL_OPENING_MIN_SIZE, Math.min(opening.width, heightNext)),
      )
      result.push({ ...opening, width: diameter, height: diameter })
      continue
    }

    let widthNext = opening.width
    if (opening.shape === 'arch' && widthNext / 2 > heightNext) widthNext = heightNext * 2
    result.push({
      ...opening,
      width: roundOpening(Math.max(WALL_OPENING_MIN_SIZE, widthNext)),
      height: roundOpening(heightNext),
    })
  }
  return result
}

/** 梯形墙轮廓所需的四个尺寸：底宽、左右倾角与高度。 */
export type TrapezoidWallProfile = Pick<
  TrapezoidWallGeometry['params'],
  'width' | 'leftAngle' | 'rightAngle' | 'height'
>

/**
 * 梯形墙左右斜边在顶部的内缩量（距底边坐标系，负值表示顶边外扩）。
 * 夹角是与底边的内角：90° 垂直，小于 90° 向内收窄。
 * 两侧在到达顶面前相交时按比例缩回，保证顶边宽度非负。
 */
export function trapezoidInsets(
  width: number,
  leftAngle: number,
  rightAngle: number,
  height: number,
): { left: number; right: number } {
  const insetOf = (angle: number): number => {
    const radians = (Math.max(1, Math.min(179, angle)) * Math.PI) / 180
    const tangent = Math.tan(radians)
    return Math.abs(tangent) < 1e-9 ? 0 : height / tangent
  }
  let left = insetOf(leftAngle)
  let right = insetOf(rightAngle)
  const total = left + right
  const limit = width * 0.999
  if (total > limit && total > 0) {
    const scale = limit / total
    left *= scale
    right *= scale
  }
  return { left, right }
}

/**
 * 梯形墙在 x（距左端）处的可用高度：两侧按各自斜边线性收窄，
 * 外扩侧（夹角大于 90°）不再限制高度，顶端仍不超过 height。
 */
function trapezoidCeiling(x: number, profile: TrapezoidWallProfile): number {
  const { width, height } = profile
  if (!(height > 0) || x < 0 || x > width) return 0
  const { left, right } = trapezoidInsets(width, profile.leftAngle, profile.rightAngle, height)
  const fromLeft = left > 1e-9 ? (x * height) / left : height
  const fromRight = right > 1e-9 ? ((width - x) * height) / right : height
  return Math.max(0, Math.min(height, fromLeft, fromRight))
}

/** 洞口在梯形墙内可用的最高点：左右边缘与中点三处取最严格值。 */
function trapezoidOpeningCeiling(
  opening: Pick<WallOpening, 'x' | 'width'>,
  profile: TrapezoidWallProfile,
): number {
  return Math.min(
    trapezoidCeiling(opening.x - opening.width / 2, profile),
    trapezoidCeiling(opening.x, profile),
    trapezoidCeiling(opening.x + opening.width / 2, profile),
  )
}

/** 梯形墙洞口：矩形墙规则 + 必须落在梯形内部；门洞由墙体承担，这里不支持。 */
export function validateTrapezoidWallOpenings(
  profile: TrapezoidWallProfile,
  openings: readonly Pick<WallOpening, 'id' | 'kind' | 'shape' | 'x' | 'y' | 'width' | 'height'>[],
): WallOpeningIssue[] {
  const issues = validateWallOpenings(profile.width, profile.height, openings)
  openings.forEach((opening, index) => {
    if (opening.kind === 'door') {
      issues.push({
        code: 'door_unsupported',
        openingIndex: index,
        openingId: opening.id,
        message: '梯形墙洞口仅支持窗，落地门洞请使用墙体几何',
      })
      return
    }
    const top = opening.y + wallOpeningHeight(opening)
    if (top > trapezoidOpeningCeiling(opening, profile) - WALL_OPENING_MARGIN + 1e-6) {
      issues.push({
        code: 'out_of_bounds',
        openingIndex: index,
        openingId: opening.id,
        message: '洞口超出梯形墙的斜边范围',
      })
    }
  })
  return issues
}

/** 梯形墙洞口兜底：先按矩形收进墙体，再压到斜边以内；放不下的直接丢弃。 */
export function fitTrapezoidWallOpenings(
  profile: TrapezoidWallProfile,
  openings: readonly WallOpening[],
): WallOpening[] {
  const fitted = fitWallOpenings(
    profile.width,
    profile.height,
    openings.filter((opening) => opening.kind !== 'door'),
  )
  const result: WallOpening[] = []
  for (const opening of fitted) {
    const available = trapezoidOpeningCeiling(opening, profile) - WALL_OPENING_MARGIN - opening.y
    const heightNext = Math.min(wallOpeningHeight(opening), available)
    if (heightNext < WALL_OPENING_MIN_SIZE) continue

    if (opening.shape === 'circle') {
      const diameter = roundOpening(
        Math.max(WALL_OPENING_MIN_SIZE, Math.min(opening.width, heightNext)),
      )
      result.push({ ...opening, width: diameter, height: diameter })
      continue
    }

    let widthNext = opening.width
    if (opening.shape === 'arch' && widthNext / 2 > heightNext) widthNext = heightNext * 2
    result.push({
      ...opening,
      width: roundOpening(Math.max(WALL_OPENING_MIN_SIZE, widthNext)),
      height: roundOpening(heightNext),
    })
  }
  return result
}

/** 圆柱墙轮廓所需的三个尺寸：中面半径、弧角与高度。 */
export type CylinderWallProfile = Pick<
  CylinderWallGeometry['params'],
  'radius' | 'arcAngle' | 'height'
>

/**
 * 圆柱墙中面弧长 L = r·θ：洞口 x 与洞口宽度都按弧长计，
 * 因此半径/弧角变化等价于平面墙的宽度变化，可直接复用墙体洞口规则。
 */
export function cylinderWallArcLength(
  profile: Pick<CylinderWallProfile, 'radius' | 'arcAngle'>,
): number {
  const angle = Math.min(360, Math.max(15, profile.arcAngle))
  return Math.max(1e-6, profile.radius * ((angle * Math.PI) / 180))
}

/**
 * 圆柱墙沿弧长的切片数：每片约 5°（8–72 片）。
 * 弯曲需要把展开后的平面墙按切片细分，三角面估算与几何共用同一个数量。
 */
export function cylinderWallSegments(arcAngle: number): number {
  const angle = Math.min(360, Math.max(15, arcAngle))
  return Math.min(72, Math.max(8, Math.ceil(angle / 5)))
}

/** 圆柱墙洞口：按展开后的弧长套用矩形墙规则（门洞落地、边距、重叠、数量）。 */ export function validateCylinderWallOpenings(
  profile: CylinderWallProfile,
  openings: readonly Pick<WallOpening, 'id' | 'kind' | 'shape' | 'x' | 'y' | 'width' | 'height'>[],
): WallOpeningIssue[] {
  return validateWallOpenings(cylinderWallArcLength(profile), profile.height, openings)
}

/** 圆柱墙洞口兜底：半径/弧角/墙高变化后把洞口收进新的弧长范围。 */
export function fitCylinderWallOpenings(
  profile: CylinderWallProfile,
  openings: readonly WallOpening[],
): WallOpening[] {
  return fitWallOpenings(cylinderWallArcLength(profile), profile.height, openings)
}

/**
 * 洞口可用的顶部高度（距底边）：矩形墙恒为 height，
 * 三角墙按顶点收敛，梯形墙按左右倾角收敛。x 为距左端距离。
 */
export function wallProfileCeiling(
  geometry: WallGeometry | WedgeGeometry | TrapezoidWallGeometry | CylinderWallGeometry,
  x: number,
): number {
  if (geometry.shape === 'wedge') {
    return wedgeCeiling(x, geometry.params.width, geometry.params.height)
  }
  if (geometry.shape === 'trapezoidWall') {
    return trapezoidCeiling(x, geometry.params)
  }
  return geometry.params.height
}

const proceduralGeometryBaseSchema = z.discriminatedUnion('shape', [
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('hyperbolicParaboloid'),
    params: hyperbolicParaboloidParamsSchema.default({
      width: 1,
      depth: 1,
      height: 0.5,
      uSegments: 24,
      vSegments: 24,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('hyperboloidOneSheet'),
    params: hyperboloidOneSheetParamsSchema.default({
      radius: 0.5,
      height: 1,
      radialSegments: 32,
      heightSegments: 16,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('hyperboloidTwoSheet'),
    params: hyperboloidTwoSheetParamsSchema.default({
      radius: 0.35,
      height: 1.2,
      radialSegments: 32,
      heightSegments: 12,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('helicoid'),
    params: helicoidParamsSchema.default({
      radius: 0.6,
      height: 1,
      turns: 1.5,
      radialSegments: 32,
      heightSegments: 24,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('surfaceOfRevolution'),
    profile: z.enum(REVOLUTION_PROFILES).default('vase'),
    params: surfaceOfRevolutionParamsSchema.default({
      radius: 0.5,
      height: 1,
      radialSegments: 32,
      heightSegments: 16,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('threadedFastener'),
    partType: z.enum(FASTENER_PART_TYPES).default('bolt'),
    headType: z.enum(FASTENER_HEAD_TYPES).default('hex'),
    threadGrade: z.enum(FASTENER_THREAD_GRADES).default('L1'),
    params: threadedFastenerParamsSchema.default({
      diameter: 8,
      pitch: 1.25,
      length: 30,
      threadLength: 22,
      radialSegments: 24,
      segmentsPerTurn: 8,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('involuteGear'),
    params: involuteGearParamsSchema.default({
      module: 2,
      teeth: 20,
      pressureAngle: 20,
      faceWidth: 10,
      bore: 0,
      keywayWidth: 0,
      keywayDepth: 0,
      helixAngle: 0,
      samplesPerFlank: 8,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('rack'),
    params: rackParamsSchema.default({
      module: 2,
      teeth: 20,
      pressureAngle: 20,
      faceWidth: 10,
      height: 10,
      samplesPerFlank: 8,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('sprocket'),
    params: sprocketParamsSchema.default({
      pitch: 12.7,
      teeth: 18,
      rollerDiameter: 7.75,
      thickness: 6,
      bore: 0,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('shaft'),
    params: shaftParamsSchema.default({
      diameter: 20,
      length: 100,
      chamfer: 0.5,
      radialSegments: 32,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('extrusionProfile'),
    series: z.enum(EXTRUSION_SERIES).default('2020'),
    params: extrusionProfileParamsSchema.default({
      size: 20,
      length: 500,
      capStart: 1,
      capEnd: 1,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('bearing'),
    params: bearingParamsSchema.default({
      bore: 8,
      outerDiameter: 22,
      width: 7,
      ballCount: 8,
      ballDiameter: 3.5,
    }),
  }),
  z.strictObject({
    kind: z.literal('procedural').default('procedural'),
    shape: z.literal('wall'),
    params: wallParamsSchema.default({
      width: 4,
      height: 3,
      thickness: 0.2,
      archSegments: 16,
    }),
    openings: z.array(wallOpeningSchema).max(WALL_OPENING_MAX).default([]),
  }),
])

/**
 * 墙体洞口依赖墙宽/墙高，放在 union 外层做 refine；
 * `openings` 仍留在 geometry 顶层，避免把 params 改成混合类型。
 */
export const proceduralGeometrySchema = proceduralGeometryBaseSchema.superRefine(
  (geometry, ctx) => {
    if (geometry.shape !== 'wall') return
    for (const issue of validateWallOpenings(
      geometry.params.width,
      geometry.params.height,
      geometry.openings,
    )) {
      ctx.addIssue({
        code: 'custom',
        message: issue.message,
        path:
          issue.openingIndex === undefined ? ['openings'] : ['openings', issue.openingIndex, 'x'],
      })
    }
  },
)

export type WallGeometry = Extract<ProceduralGeometry, { shape: 'wall' }>

export function isWallGeometry(value: unknown): value is WallGeometry {
  if (!value || typeof value !== 'object') return false
  const geometry = value as { kind?: unknown; shape?: unknown; openings?: unknown }
  return (
    geometry.kind === 'procedural' && geometry.shape === 'wall' && Array.isArray(geometry.openings)
  )
}

export type WedgeGeometry = Extract<PrimitiveGeometry, { shape: 'wedge' }>

export function isWedgeGeometry(value: unknown): value is WedgeGeometry {
  if (!value || typeof value !== 'object') return false
  const geometry = value as { kind?: unknown; shape?: unknown; openings?: unknown }
  return (
    geometry.kind === 'primitive' && geometry.shape === 'wedge' && Array.isArray(geometry.openings)
  )
}

export type TrapezoidWallGeometry = Extract<PrimitiveGeometry, { shape: 'trapezoidWall' }>

export function isTrapezoidWallGeometry(value: unknown): value is TrapezoidWallGeometry {
  if (!value || typeof value !== 'object') return false
  const geometry = value as { kind?: unknown; shape?: unknown; openings?: unknown }
  return (
    geometry.kind === 'primitive' &&
    geometry.shape === 'trapezoidWall' &&
    Array.isArray(geometry.openings)
  )
}

export type CylinderWallGeometry = Extract<PrimitiveGeometry, { shape: 'cylinderWall' }>

export function isCylinderWallGeometry(value: unknown): value is CylinderWallGeometry {
  if (!value || typeof value !== 'object') return false
  const geometry = value as { kind?: unknown; shape?: unknown; openings?: unknown }
  return (
    geometry.kind === 'primitive' &&
    geometry.shape === 'cylinderWall' &&
    Array.isArray(geometry.openings)
  )
}

export type DomeGeometry = Extract<PrimitiveGeometry, { shape: 'dome' }>

/** 墙体、三角墙、梯形墙与圆柱墙共用洞口编辑：参数都含 height，且都有 openings。 */
export function hasWallOpenings(
  value: unknown,
): value is WallGeometry | WedgeGeometry | TrapezoidWallGeometry | CylinderWallGeometry {
  return (
    isWallGeometry(value) ||
    isWedgeGeometry(value) ||
    isTrapezoidWallGeometry(value) ||
    isCylinderWallGeometry(value)
  )
}

export type ProceduralGeometry = z.infer<typeof proceduralGeometrySchema>

/** B3 机械零件几何分支（scene / metrics 共用）。 */
export type InvoluteGearGeometry = Extract<ProceduralGeometry, { shape: 'involuteGear' }>
export type RackGeometry = Extract<ProceduralGeometry, { shape: 'rack' }>
export type SprocketGeometry = Extract<ProceduralGeometry, { shape: 'sprocket' }>
export type ShaftGeometry = Extract<ProceduralGeometry, { shape: 'shaft' }>
export type ExtrusionProfileGeometry = Extract<ProceduralGeometry, { shape: 'extrusionProfile' }>
export type BearingGeometry = Extract<ProceduralGeometry, { shape: 'bearing' }>

export const DEFAULT_PROCEDURAL_PARAMS = {
  hyperbolicParaboloid: { width: 1, depth: 1, height: 0.5, uSegments: 24, vSegments: 24 },
  hyperboloidOneSheet: { radius: 0.5, height: 1, radialSegments: 32, heightSegments: 16 },
  hyperboloidTwoSheet: { radius: 0.35, height: 1.2, radialSegments: 32, heightSegments: 12 },
  helicoid: { radius: 0.6, height: 1, turns: 1.5, radialSegments: 32, heightSegments: 24 },
  surfaceOfRevolution: { radius: 0.5, height: 1, radialSegments: 32, heightSegments: 16 },
  threadedFastener: {
    diameter: 8,
    pitch: 1.25,
    length: 30,
    threadLength: 22,
    radialSegments: 24,
    segmentsPerTurn: 8,
  },
  // B3 机械形状的默认值是场景米制（新建节点直接落进米制场景）。
  // 后台素材以项目类型单位（industrial 为 mm）录入，由 asset-preset-panel 按单位换算。
  // threadedFastener 仍保留 mm 默认值，由紧固件计划的单位启发式处理。
  involuteGear: {
    module: 0.002,
    teeth: 20,
    pressureAngle: 20,
    faceWidth: 0.01,
    helixAngle: 0,
    samplesPerFlank: 8,
  },
  rack: {
    module: 0.002,
    teeth: 20,
    pressureAngle: 20,
    faceWidth: 0.01,
    height: 0.01,
    samplesPerFlank: 8,
  },
  sprocket: {
    pitch: 0.0127,
    teeth: 18,
    rollerDiameter: 0.00775,
    thickness: 0.006,
  },
  shaft: { diameter: 0.02, length: 0.1, radialSegments: 32 },
  extrusionProfile: { size: 0.02, length: 0.5, capStart: 1, capEnd: 1 },
  bearing: {
    bore: 0.008,
    outerDiameter: 0.022,
    width: 0.007,
    ballCount: 8,
    ballDiameter: 0.0035,
  },
  wall: { width: 4, height: 3, thickness: 0.2, archSegments: 16 },
} satisfies Record<ProceduralShape, Record<string, number>>

export const DEFAULT_REVOLUTION_PROFILE: RevolutionProfile = 'vase'

/** B2 紧固件默认枚举值（新建程序化节点时使用）。 */
export const DEFAULT_FASTENER_PART_TYPE: FastenerPartType = 'bolt'
export const DEFAULT_FASTENER_HEAD_TYPE: FastenerHeadType = 'hex'
export const DEFAULT_FASTENER_THREAD_GRADE: FastenerThreadGrade = 'L1'

// —— 通用曲线扫掠（v3 增量）：支点定义 3D 曲线，沿路径扫掠圆形截面 ——
//
// 与 extrusionProfile 的直线拉伸不同，sweep 的路径在 3D 空间里由支点决定；
// 曲线模式固定为两种：centripetal Catmull-Rom（默认，支点即控制点）与折线。
// 点数上限 32 与场景节点上限的取舍一致：足够画风扇辐条/线缆/弯管，又不会
// 让 Inspector 与序列化失控。

export const SWEEP_CURVE_MODES = ['catmullrom', 'polyline'] as const
export type SweepCurveMode = (typeof SWEEP_CURVE_MODES)[number]

export const SWEEP_POINT_MIN = 2
export const SWEEP_POINT_MAX = 32
export const SWEEP_TUBULAR_SEGMENTS_MAX = 256
export const SWEEP_RADIAL_SEGMENTS_MIN = 3
export const SWEEP_RADIAL_SEGMENTS_MAX = 32

const sweepPointSchema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()])

export const sweepGeometrySchema = z.strictObject({
  kind: z.literal('sweep').default('sweep'),
  shape: z.literal('sweep'),
  /** 局部空间的支点（米），至少 2 个；Catmull-Rom 直接作为控制点。 */
  points: z.array(sweepPointSchema).min(SWEEP_POINT_MIN).max(SWEEP_POINT_MAX),
  radius: z.number().positive().max(10).default(0.01),
  radialSegments: z
    .number()
    .int()
    .min(SWEEP_RADIAL_SEGMENTS_MIN)
    .max(SWEEP_RADIAL_SEGMENTS_MAX)
    .default(8),
  tubularSegments: z.number().int().min(2).max(SWEEP_TUBULAR_SEGMENTS_MAX).default(48),
  curve: z.enum(SWEEP_CURVE_MODES).default('catmullrom'),
  closed: z.boolean().default(false),
})

export type SweepGeometry = z.infer<typeof sweepGeometrySchema>

export function isSweepGeometry(value: unknown): value is SweepGeometry {
  if (!value || typeof value !== 'object') return false
  const geometry = value as { kind?: unknown; shape?: unknown; points?: unknown }
  return geometry.kind === 'sweep' && geometry.shape === 'sweep' && Array.isArray(geometry.points)
}

/** 新建曲线管的默认形状：一段朝向 +X 的缓弧，落到场景后可直接拖支点。 */
export function createDefaultSweepGeometry(): SweepGeometry {
  return {
    kind: 'sweep',
    shape: 'sweep',
    points: [
      [-0.15, 0, 0],
      [0, 0.06, 0],
      [0.15, 0, 0],
    ],
    radius: 0.01,
    radialSegments: 8,
    tubularSegments: 48,
    curve: 'catmullrom',
    closed: false,
  }
}

/**
 * 曲线管三角面估算：与 THREE.TubeGeometry 的索引数一致。
 * 开放曲线另加两端的圆盘封口（每端 radialSegments 个三角形），避免空心。
 */
export function estimateSweepTriangles(geometry: {
  tubularSegments?: unknown
  radialSegments?: unknown
  closed?: unknown
}): number {
  const tubular = clampInt(geometry.tubularSegments, 2, SWEEP_TUBULAR_SEGMENTS_MAX, 48)
  const radial = clampInt(
    geometry.radialSegments,
    SWEEP_RADIAL_SEGMENTS_MIN,
    SWEEP_RADIAL_SEGMENTS_MAX,
    8,
  )
  const closed = geometry.closed === true
  return tubular * radial * 2 + (closed ? 0 : radial * 2)
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** 编辑器可编辑几何：v2 primitive + v3 procedural / sweep（model 分支留给 D12）。 */
export type EditableGeometry = PrimitiveGeometry | ProceduralGeometry | SweepGeometry

// —— 材质模板 ——
// 贴图存相对路径（如 textures/uploads/...），渲染时由 resolveStorageUrl 解析，不做 URL 校验。
const texturePathSchema = z.string().trim().max(2048).nullable().default(null)

/** B5 用户贴图上传的服务端与前端共同上限（2 MB，png/jpeg/webp）。 */
export const TEXTURE_UPLOAD_MAX_BYTES = 2 * 1024 * 1024
export const TEXTURE_UPLOAD_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

/** 用户头像：客户端裁剪为 180×180 的方形，并压缩到 10 KB 以内。 */
export const AVATAR_IMAGE_SIZE = 180
export const AVATAR_TARGET_MAX_BYTES = 10 * 1024
/** 服务端兜底上限；客户端正常产物远小于该值。 */
export const AVATAR_UPLOAD_MAX_BYTES = 64 * 1024
/** 原始图片选择上限，避免浏览器解码超大图片。 */
export const AVATAR_UPLOAD_INPUT_MAX_BYTES = 5 * 1024 * 1024
export const AVATAR_UPLOAD_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

/** B5 每个项目的贴图配额：文件数与总字节数（数据库只记元数据，不含二进制）。 */
export const TEXTURE_QUOTA_MAX_FILES = 50
export const TEXTURE_QUOTA_MAX_BYTES = 20 * 1024 * 1024

/** 七个可独立变换的贴图通道；`map` 兼容旧的 `mapRepeat`。 */
export const TEXTURE_CHANNELS = [
  'map',
  'normalMap',
  'roughnessMap',
  'aoMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
] as const

export type TextureChannel = (typeof TEXTURE_CHANNELS)[number]

/** 单通道 UV 变换：repeat/offset 为二维，rotation 为角度（UI 与 JSON 均用度）。 */
export const textureTransformSchema = z.strictObject({
  repeat: z
    .tuple([z.number().min(0).max(1000).default(1), z.number().min(0).max(1000).default(1)])
    .default([1, 1]),
  offset: z
    .tuple([z.number().min(-100).max(100).default(0), z.number().min(-100).max(100).default(0)])
    .default([0, 0]),
  rotation: z.number().min(-360).max(360).default(0),
})

export type TextureTransform = z.infer<typeof textureTransformSchema>

export const DEFAULT_TEXTURE_TRANSFORM: TextureTransform = {
  repeat: [1, 1],
  offset: [0, 0],
  rotation: 0,
}

/**
 * 逐通道变换是 v2 的增量字段：整体可选、通道也可选，旧场景只有 `mapRepeat` 时
 * 不会凭空生成对象，从而保持旧 JSON 字节稳定；渲染与 UI 通过
 * `resolveTextureTransform` 回退到 `mapRepeat` 或默认值。
 */
export const textureTransformsSchema = z.strictObject({
  map: textureTransformSchema.optional(),
  normalMap: textureTransformSchema.optional(),
  roughnessMap: textureTransformSchema.optional(),
  aoMap: textureTransformSchema.optional(),
  metalnessMap: textureTransformSchema.optional(),
  emissiveMap: textureTransformSchema.optional(),
  alphaMap: textureTransformSchema.optional(),
})

export type TextureTransforms = z.infer<typeof textureTransformsSchema>

export const MATERIAL_SIDES = ['front', 'back', 'double'] as const
export type MaterialSide = (typeof MATERIAL_SIDES)[number]

/**
 * M4：MeshPhysicalMaterial 参数白名单（全部可选）。
 *
 * 只允许这些字段提升为 physical 材质，禁止任意 shader 注入：
 * - 未写入的字段不会出现在 JSON 中，旧场景逐字节稳定；
 * - 渲染端按 `hasPhysicalMaterialParams` 决定是否创建 MeshPhysicalMaterial；
 * - GLB 导出映射到 KHR_materials_*，不支持的组合在导出预检中提示。
 */
export const materialPhysicalParamsShape = {
  /** 清漆层强度 0–1。 */
  clearcoat: z.number().min(0).max(1).optional(),
  clearcoatRoughness: z.number().min(0).max(1).optional(),
  /** 透射强度 0–1；high 质量档才真实启用，低档用不透明度近似。 */
  transmission: z.number().min(0).max(1).optional(),
  /** 透射厚度（米）。 */
  thickness: z.number().min(0).max(10).optional(),
  /** 折射率。 */
  ior: z.number().min(1).max(2.333).optional(),
  /** 织物 sheen 强度与颜色。 */
  sheen: z.number().min(0).max(1).optional(),
  sheenRoughness: z.number().min(0).max(1).optional(),
  sheenColor: hexColorSchema.optional(),
  /** 虹彩薄膜。 */
  iridescence: z.number().min(0).max(1).optional(),
  iridescenceIOR: z.number().min(1).max(2.333).optional(),
  /** 拉丝金属各向异性。 */
  anisotropy: z.number().min(0).max(1).optional(),
  anisotropyRotation: z.number().min(-180).max(180).optional(),
}

export const materialParamsSchema = z.strictObject({
  baseColor: hexColorSchema.default('#c9ced6'),
  metalness: z.number().min(0).max(1).default(0.1),
  roughness: z.number().min(0).max(1).default(0.6),
  opacity: z.number().min(0).max(1).default(1),
  emissive: hexColorSchema.default('#000000'),
  emissiveIntensity: z.number().min(0).max(20).default(0),
  map: texturePathSchema,
  normalMap: texturePathSchema,
  roughnessMap: texturePathSchema,
  aoMap: texturePathSchema,
  metalnessMap: texturePathSchema,
  emissiveMap: texturePathSchema,
  alphaMap: texturePathSchema,
  /** 兼容字段：旧场景使用它控制 map 平铺；新场景优先使用 textureTransforms.map。 */
  mapRepeat: z.tuple([z.number().min(0).default(1), z.number().min(0).default(1)]).default([1, 1]),
  normalScale: z
    .tuple([z.number().min(-10).max(10).default(1), z.number().min(-10).max(10).default(1)])
    .default([1, 1]),
  flatShading: z.boolean().default(false),
  /** 默认双面，保持 B4 之前渲染器硬编码 DoubleSide 的视觉。 */
  side: z.enum(MATERIAL_SIDES).default('double'),
  alphaTest: z.number().min(0).max(1).default(0),
  textureTransforms: textureTransformsSchema.optional(),
  ...materialPhysicalParamsShape,
})

export type MaterialParams = z.infer<typeof materialParamsSchema>

export const DEFAULT_MATERIAL_PARAMS: MaterialParams = {
  baseColor: '#c9ced6',
  metalness: 0.1,
  roughness: 0.6,
  opacity: 1,
  emissive: '#000000',
  emissiveIntensity: 0,
  map: null,
  normalMap: null,
  roughnessMap: null,
  aoMap: null,
  metalnessMap: null,
  emissiveMap: null,
  alphaMap: null,
  mapRepeat: [1, 1],
  normalScale: [1, 1],
  flatShading: false,
  side: 'double',
  alphaTest: 0,
}

/** 读取某通道的 UV 变换：通道对象 > 旧 mapRepeat（仅 map）> 默认值。 */
export function resolveTextureTransform(
  params: Pick<MaterialParams, 'mapRepeat' | 'textureTransforms'>,
  channel: TextureChannel,
): TextureTransform {
  const explicit = params.textureTransforms?.[channel]
  if (explicit) {
    return {
      repeat: [explicit.repeat[0], explicit.repeat[1]],
      offset: [explicit.offset[0], explicit.offset[1]],
      rotation: explicit.rotation,
    }
  }

  return {
    repeat: channel === 'map' ? [params.mapRepeat[0], params.mapRepeat[1]] : [1, 1],
    offset: [0, 0],
    rotation: 0,
  }
}

/** 组合素材内嵌材质快照：随素材一起复制，不依赖来源项目的材质表。 */
export const compositeNodeMaterialSchema = z.strictObject({
  name: z.string().trim().min(1).max(80).optional(),
  ...materialParamsSchema.shape,
})

export type CompositeNodeMaterial = z.infer<typeof compositeNodeMaterialSchema>

/** 组合素材内可出现的几何：primitive、procedural 与 model 引用。 */
export const compositeNodeGeometrySchema = z.union([
  primitiveGeometrySchema,
  proceduralGeometrySchema,
  modelGeometrySchema,
])

export type CompositeNodeGeometry = z.infer<typeof compositeNodeGeometrySchema>

/** 组合素材使用 Scene Schema 的节点子集，避免后台保存编辑器读不懂的结构。 */
export const compositeNodeSchema = z.strictObject({
  id: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, '节点 ID 只能包含字母、数字、下划线与连字符'),
  name: z.string().trim().min(1, '节点名称不能为空').max(120),
  parentId: z.string().trim().max(40).nullable().default(null),
  type: z.enum(['group', 'mesh']),
  transform: z
    .strictObject({
      position: vec3Schema.default([0, 0, 0]),
      rotation: quaternionSchema.default([0, 0, 0, 1]),
      scale: vec3Schema.default([1, 1, 1]),
    })
    .default({
      position: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    }),
  geometry: compositeNodeGeometrySchema.optional(),
  material: compositeNodeMaterialSchema.optional(),
  visible: z.boolean().default(true),
  castShadow: z.boolean().default(true),
  receiveShadow: z.boolean().default(true),
})

export type CompositeNode = z.infer<typeof compositeNodeSchema>

export const compositeGeometrySchema = z
  .strictObject({
    kind: z.literal('composite'),
    nodes: z.array(compositeNodeSchema).min(1, '组合素材至少包含 1 个节点').max(200),
  })
  .superRefine((geometry, ctx) => {
    const ids = new Set<string>()

    geometry.nodes.forEach((node, index) => {
      if (ids.has(node.id)) {
        ctx.addIssue({
          code: 'custom',
          message: '节点 ID 重复',
          path: ['nodes', index, 'id'],
        })
      }
      ids.add(node.id)
    })

    geometry.nodes.forEach((node, index) => {
      if (node.parentId !== null && !ids.has(node.parentId)) {
        ctx.addIssue({
          code: 'custom',
          message: '父节点不存在',
          path: ['nodes', index, 'parentId'],
        })
      }
      if (node.parentId === node.id) {
        ctx.addIssue({
          code: 'custom',
          message: '节点不能以自身为父节点',
          path: ['nodes', index, 'parentId'],
        })
      }
      if (node.type === 'mesh' && !node.geometry) {
        ctx.addIssue({
          code: 'custom',
          message: 'mesh 节点必须提供 geometry',
          path: ['nodes', index, 'geometry'],
        })
      }
      if (node.type === 'group' && node.geometry) {
        ctx.addIssue({
          code: 'custom',
          message: 'group 节点不能提供 geometry',
          path: ['nodes', index, 'geometry'],
        })
      }
      if (node.type === 'group' && node.material) {
        ctx.addIssue({
          code: 'custom',
          message: 'group 节点不能提供 material',
          path: ['nodes', index, 'material'],
        })
      }
    })

    const parentOf = new Map(geometry.nodes.map((node) => [node.id, node.parentId]))
    geometry.nodes.forEach((node, index) => {
      const visited = new Set<string>([node.id])
      let cursor = node.parentId
      while (cursor) {
        if (visited.has(cursor)) {
          ctx.addIssue({
            code: 'custom',
            message: '父子关系不能形成环',
            path: ['nodes', index, 'parentId'],
          })
          break
        }
        visited.add(cursor)
        cursor = parentOf.get(cursor) ?? null
      }
    })

    if (!geometry.nodes.some((node) => node.parentId === null)) {
      ctx.addIssue({
        code: 'custom',
        message: '组合素材至少需要 1 个根节点',
        path: ['nodes'],
      })
    }
  })

export type CompositeGeometry = z.infer<typeof compositeGeometrySchema>

export const assetGeometrySchema = z.union([
  primitiveGeometrySchema,
  proceduralGeometrySchema,
  compositeGeometrySchema,
])

export type AssetGeometry = z.infer<typeof assetGeometrySchema>

/** 素材 kind 与 geometry.kind 一一对应；model 不单独立 kind，多网格包装为 composite。 */
export const ASSET_KINDS = ['primitive', 'procedural', 'composite'] as const
export const assetKindSchema = z.enum(ASSET_KINDS)
export type AssetKind = z.infer<typeof assetKindSchema>

/** C1.2：公开素材列表兼容旧客户端的 geometry 能力过滤。 */
export const ASSET_SUPPORT_KEYS = ASSET_KINDS
export type AssetSupportKey = (typeof ASSET_SUPPORT_KEYS)[number]

// —— 素材元数据（C2）：来源、审核状态、包围盒、挂点与自动指标 ——
/** system：随代码/种子内置；manual：后台手工录入；editor：编辑器「存为素材」。 */
export const assetSourceSchema = z.enum(['system', 'manual', 'editor'])
export type AssetSource = z.infer<typeof assetSourceSchema>

/** pending → approved | rejected；rejected 必须带 review_note，审核时写 reviewed_by/at。 */
export const assetReviewStatusSchema = z.enum(['pending', 'approved', 'rejected'])
export type AssetReviewStatus = z.infer<typeof assetReviewStatusSchema>

export const assetBboxSchema = z.strictObject({
  min: vec3Schema,
  max: vec3Schema,
  size: vec3Schema,
  center: vec3Schema,
})
export type AssetBbox = z.infer<typeof assetBboxSchema>

/** 挂点：材质/几何无关的局部坐标，值为相对素材原点（根节点已归零）的位置。 */
export const ASSET_ANCHOR_KEYS = [
  'center',
  'ground',
  'top',
  'front',
  'back',
  'left',
  'right',
] as const
export const assetAnchorKeySchema = z.enum(ASSET_ANCHOR_KEYS)
export type AssetAnchorKey = z.infer<typeof assetAnchorKeySchema>

export const assetAnchorsSchema = z.record(z.string().trim().min(1).max(40), vec3Schema)
export type AssetAnchors = z.infer<typeof assetAnchorsSchema>

export const assetMetricsSchema = z.strictObject({
  nodes: z.number().int().nonnegative(),
  groups: z.number().int().nonnegative(),
  meshes: z.number().int().nonnegative(),
  triangles: z.number().int().nonnegative(),
  /** 去重后的材质快照数（组合素材内联材质按参数合并）。 */
  materials: z.number().int().nonnegative(),
  /** 去重后的非空贴图路径数。 */
  textures: z.number().int().nonnegative(),
  /** C1.2：引用 model 节点但缺少 manifest 统计的网格数量（待补指标）。 */
  pendingModels: z.number().int().nonnegative().optional(),
})
export type AssetMetrics = z.infer<typeof assetMetricsSchema>

/** 素材缩略图由浏览器侧 WebGL 生成，以 data URL 回传；统一 180×120、≤32 KB。 */
export const ASSET_THUMBNAIL_MAX_BYTES = 32 * 1024
export const ASSET_THUMBNAIL_MAX_DATA_URL_LENGTH =
  Math.ceil((ASSET_THUMBNAIL_MAX_BYTES * 4) / 3) + 64

// —— 项目类型配置：素材分类、材质白名单、环境、默认相机、导出与上限 ——
export const projectTypeAssetCategorySchema = z.strictObject({
  key: catalogKeySchema,
  name: z.string().trim().min(1, '分类名称不能为空').max(40),
  /**
   * C1.9：分类名随项目类型 config（jsonb）走 14 语言，不新增分类表。
   * `name` 仍作默认语言/兼容字段；缺省时回退 `name`。
   */
  translations: z.record(languageCodeSchema, z.string().trim().min(1).max(40)).optional(),
})

export const defaultCameraConfigSchema = z.strictObject({
  position: vec3Schema.default([2.4, 1.6, 3.2]),
  target: vec3Schema.default([0, 0.9, 0]),
  fov: z.number().min(10, 'FOV 不能小于 10').max(120, 'FOV 不能大于 120').default(35),
})

export const exportDefaultsSchema = z.strictObject({
  format: z.enum(['glb', 'gltf', 'obj', 'stl']).default('glb'),
  includeLights: z.boolean().default(true),
  includeCameras: z.boolean().default(true),
  unitScale: z.number().positive().max(1000).default(1),
})

export const sceneLimitsSchema = z.strictObject({
  maxNodes: z.number().int().min(1).max(1000).default(1000),
  maxTriangles: z.number().int().min(1000).max(300000).default(300000),
  maxShadowLights: z.number().int().min(0).max(8).default(8),
})

export const projectTypeConfigSchema = z.strictObject({
  assetCategories: z.array(projectTypeAssetCategorySchema).max(24).default([]),
  materialKeys: z.array(catalogKeySchema).max(100).default([]),
  environmentKeys: z.array(catalogKeySchema).max(50).default([]),
  defaultCamera: defaultCameraConfigSchema.default({
    position: [2.4, 1.6, 3.2],
    target: [0, 0.9, 0],
    fov: 35,
  }),
  exportDefaults: exportDefaultsSchema.default({
    format: 'glb',
    includeLights: true,
    includeCameras: true,
    unitScale: 1,
  }),
  sceneLimits: sceneLimitsSchema.default({
    maxNodes: 1000,
    maxTriangles: 300000,
    maxShadowLights: 8,
  }),
})

export type ProjectTypeConfig = z.infer<typeof projectTypeConfigSchema>

export const DEFAULT_PROJECT_TYPE_CONFIG: ProjectTypeConfig = {
  assetCategories: [],
  materialKeys: [],
  environmentKeys: [],
  defaultCamera: { position: [2.4, 1.6, 3.2], target: [0, 0.9, 0], fov: 35 },
  exportDefaults: { format: 'glb', includeLights: true, includeCameras: true, unitScale: 1 },
  sceneLimits: { maxNodes: 1000, maxTriangles: 300000, maxShadowLights: 8 },
}

/** default_scene 只锁定顶层结构；v1 历史配置与 v2 新配置都允许保存。 */
export const projectTypeDefaultSceneSchema = z
  .record(z.string(), z.unknown())
  .refine(
    (scene) =>
      scene.schemaVersion === undefined || scene.schemaVersion === 1 || scene.schemaVersion === 2,
    {
      message: 'defaultScene.schemaVersion 目前支持 1 或 2',
      path: ['schemaVersion'],
    },
  )

export type ProjectTypeDefaultScene = z.infer<typeof projectTypeDefaultSceneSchema>

// —— 灯光目录 ——
export const LIGHT_KINDS = ['ambient', 'hemisphere', 'directional', 'point', 'spot'] as const

export const lightKindSchema = z.enum(LIGHT_KINDS)

export type LightKind = z.infer<typeof lightKindSchema>

/** 灯光预设参数；distance / angle / penumbra 仅对点光与聚光生效。 */
export const lightConfigSchema = z.strictObject({
  color: hexColorSchema.default('#ffffff'),
  intensity: z.number().min(0).max(50).default(1),
  castShadow: z.boolean().default(false),
  distance: z.number().min(0.1).max(1000).nullable().default(null),
  angle: z
    .number()
    .min(0.01)
    .max(Math.PI / 2)
    .nullable()
    .default(null),
  penumbra: z.number().min(0).max(1).nullable().default(null),
})

export type LightConfig = z.infer<typeof lightConfigSchema>

export const DEFAULT_LIGHT_CONFIGS: Record<LightKind, LightConfig> = {
  ambient: {
    color: '#ffffff',
    intensity: 0.6,
    castShadow: false,
    distance: null,
    angle: null,
    penumbra: null,
  },
  hemisphere: {
    color: '#ffffff',
    intensity: 0.8,
    castShadow: false,
    distance: null,
    angle: null,
    penumbra: null,
  },
  directional: {
    color: '#ffffff',
    intensity: 2.4,
    castShadow: true,
    distance: null,
    angle: null,
    penumbra: null,
  },
  point: {
    color: '#ffd7a8',
    intensity: 4,
    castShadow: true,
    distance: 20,
    angle: null,
    penumbra: null,
  },
  spot: {
    color: '#ffffff',
    intensity: 5,
    castShadow: true,
    distance: 20,
    angle: Math.PI / 7,
    penumbra: 0.35,
  },
}

// —— 环境预设 ——
export const TONE_MAPPINGS = [
  'ACESFilmic',
  'AgX',
  'Neutral',
  'Linear',
  'Reinhard',
  'Cineon',
] as const

export const environmentLightSchema = z.strictObject({
  kind: lightKindSchema,
  color: hexColorSchema.default('#ffffff'),
  intensity: z.number().min(0).max(50).default(1),
  position: vec3Schema.default([3, 5, 4]),
  castShadow: z.boolean().default(false),
})

export const environmentBackgroundSchema = z.strictObject({
  type: z.enum(['color', 'gradient']).default('color'),
  color: hexColorSchema.default('#0d1420'),
  from: hexColorSchema.default('#0d1420'),
  to: hexColorSchema.default('#1c2a3a'),
  /** 背景亮度倍率（1 = 原色）。仅渲染端消费，不改变背景色本身。 */
  intensity: z.number().min(0.1).max(4).optional(),
})

/** 环境预设的阴影默认值；场景 Scene v2 的 rendering.shadows 优先。 */
export const environmentShadowConfigSchema = z.strictObject({
  enabled: z.boolean().default(true),
  mapSize: z
    .union([z.literal(512), z.literal(1024), z.literal(2048), z.literal(4096)])
    .default(1024),
})

export type EnvironmentShadowConfig = z.infer<typeof environmentShadowConfigSchema>

/** 环境预设的雾；默认关闭，旧数据缺省即无雾。 */
export const environmentFogConfigSchema = z.strictObject({
  enabled: z.boolean().default(false),
  type: z.enum(['linear', 'exponential']).default('linear'),
  color: hexColorSchema.default('#0d1420'),
  near: z.number().min(0).default(10),
  far: z.number().positive().default(100),
  density: z.number().min(0).max(1).default(0.02),
})

export type EnvironmentFogConfig = z.infer<typeof environmentFogConfigSchema>

export const environmentConfigSchema = z.strictObject({
  background: environmentBackgroundSchema.default({
    type: 'color',
    color: '#0d1420',
    from: '#0d1420',
    to: '#1c2a3a',
  }),
  exposure: z.number().min(0.1).max(5).default(1),
  toneMapping: z.enum(TONE_MAPPINGS).default('ACESFilmic'),
  ground: z.boolean().default(true),
  /** 新增可选字段：渲染扩展位。缺失时由 RenderProfile 解析器补默认值。 */
  shadows: environmentShadowConfigSchema.optional(),
  groundSize: z.number().positive().max(10_000).optional(),
  environmentMap: z.string().trim().min(1).max(500).nullable().optional(),
  /** IBL 强度；1 表示不额外放大环境贴图贡献。旧数据缺省补 1。 */
  environmentIntensity: z.number().min(0).max(4).default(1),
  fog: environmentFogConfigSchema.optional(),
  lights: z
    .array(environmentLightSchema)
    .min(1, '至少需要 1 盏灯')
    .max(12)
    .default([
      {
        kind: 'hemisphere',
        color: '#ffffff',
        intensity: 0.8,
        position: [0, 5, 0],
        castShadow: false,
      },
      {
        kind: 'directional',
        color: '#ffffff',
        intensity: 2.4,
        position: [3, 5, 4],
        castShadow: true,
      },
    ]),
})

export type EnvironmentConfig = z.infer<typeof environmentConfigSchema>

export const DEFAULT_ENVIRONMENT_CONFIG: EnvironmentConfig = {
  background: { type: 'color', color: '#0d1420', from: '#0d1420', to: '#1c2a3a' },
  exposure: 1,
  toneMapping: 'ACESFilmic',
  ground: true,
  environmentIntensity: 1,
  lights: [
    {
      kind: 'hemisphere',
      color: '#ffffff',
      intensity: 0.8,
      position: [0, 5, 0],
      castShadow: false,
    },
    {
      kind: 'directional',
      color: '#ffffff',
      intensity: 2.4,
      position: [3, 5, 4],
      castShadow: true,
    },
  ],
}

// —— 翻译契约：四种目录内容共用同一结构 ——
export const translationEntityTypeSchema = z.enum([
  'project_type',
  'asset_preset',
  'material',
  'environment',
  'light',
  'scene_template',
])

export type TranslationEntityType = z.infer<typeof translationEntityTypeSchema>

/** 后台列表的翻译完成度：total 为启用语言数，translated 为已有翻译的语言数。 */
export const translationStatsSchema = z.strictObject({
  total: z.number().int(),
  translated: z.number().int(),
})

export type TranslationStats = z.infer<typeof translationStatsSchema>

export const upsertTranslationBodySchema = z.strictObject({
  name: z.string().trim().min(1, '名称不能为空').max(120),
  description: z.string().trim().max(2000).nullable().default(null),
})

export type UpsertTranslationBody = z.infer<typeof upsertTranslationBodySchema>

export const batchTranslationItemSchema = upsertTranslationBodySchema.extend({
  locale: languageCodeSchema,
})

export type BatchTranslationItem = z.infer<typeof batchTranslationItemSchema>

export const batchTranslationsBodySchema = z.strictObject({
  translations: z.array(batchTranslationItemSchema).min(1).max(50),
})

export type BatchTranslationsBody = z.infer<typeof batchTranslationsBodySchema>

/** 单语言翻译编辑视图：未翻译时 name 为 null。 */
export const translationEntryViewSchema = z.strictObject({
  locale: z.string(),
  nativeName: z.string(),
  direction: languageDirectionSchema,
  isDefault: z.boolean(),
  isEnabled: z.boolean(),
  name: z.string().nullable(),
  description: z.string().nullable(),
  translated: z.boolean(),
  updatedAt: z.string().nullable(),
})

export type TranslationEntryView = z.infer<typeof translationEntryViewSchema>

export const translationMatrixViewSchema = z.strictObject({
  entity: translationEntityTypeSchema,
  entityId: z.string().uuid(),
  defaultLocale: z.string(),
  items: z.array(translationEntryViewSchema),
  missingLocales: z.array(z.string()),
})

export type TranslationMatrixView = z.infer<typeof translationMatrixViewSchema>

// —— 视图契约：API 返回与后台表格共用 ——
export const projectTypeViewSchema = z.strictObject({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  unit: projectTypeUnitSchema,
  displayUnit: projectTypeUnitSchema,
  gridSize: z.number(),
  config: projectTypeConfigSchema,
  defaultScene: projectTypeDefaultSceneSchema,
  coverUrl: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  translations: translationStatsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type ProjectTypeView = z.infer<typeof projectTypeViewSchema>

export type AssetCategoryOption = {
  key: string
  name: string
  translations?: Record<string, string>
}

type AssetCategorySource = {
  id: string
  config: { assetCategories: AssetCategoryOption[] }
}

/**
 * 从项目类型配置里汇总素材分类选项（source of truth 是项目类型 config.assetCategories）。
 * 传入 projectTypeId 时只取该项目类型的分类；同一 key 只保留首次出现的名称。
 */
export function collectAssetCategoryOptions(
  projectTypes: ReadonlyArray<AssetCategorySource>,
  projectTypeId?: string | null,
): AssetCategoryOption[] {
  const source = projectTypeId
    ? projectTypes.filter((type) => type.id === projectTypeId)
    : projectTypes
  const seen = new Set<string>()
  const options: AssetCategoryOption[] = []
  for (const type of source) {
    for (const category of type.config.assetCategories) {
      if (seen.has(category.key)) continue
      seen.add(category.key)
      options.push({
        key: category.key,
        name: category.name,
        ...(category.translations ? { translations: { ...category.translations } } : {}),
      })
    }
  }
  return options
}

/** 按 locale 解析分类名；未命中时回退默认 name。 */
export function resolveAssetCategoryName(
  category: Pick<AssetCategoryOption, 'name' | 'translations'>,
  locale?: string | null,
): string {
  return (locale ? category.translations?.[locale] : null) ?? category.name
}

export const publicProjectTypeSchema = projectTypeViewSchema
  .omit({
    isActive: true,
    translations: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    locale: z.string(),
    translated: z.boolean(),
  })

export type PublicProjectType = z.infer<typeof publicProjectTypeSchema>

/**
 * C1.8：素材标签只允许受控小写英文 `domain:value`。
 * 例：`material:metal`、`appliance:washer`；用于筛选与内容运营对齐。
 */
export const ASSET_TAG_PATTERN = /^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$/
export const assetTagSchema = z
  .string()
  .trim()
  .min(3)
  .max(40)
  .regex(ASSET_TAG_PATTERN, '标签格式必须为 domain:value（小写英文）')

export const assetPresetViewSchema = z.strictObject({
  id: z.string().uuid(),
  key: z.string(),
  projectTypeId: z.string().uuid().nullable(),
  category: z.string(),
  name: z.string(),
  kind: assetKindSchema,
  geometry: assetGeometrySchema,
  materialId: z.string().uuid().nullable(),
  thumbnailUrl: z.string().nullable(),
  triangleCount: z.number().int().nullable(),
  /** C1.4：同族素材共享 familyKey；变体参数只做展示与派生，不参与渲染。 */
  familyKey: z.string().nullable(),
  variantParams: z.record(z.string(), z.unknown()),
  tags: z.array(z.string()),
  isSystem: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  source: assetSourceSchema,
  reviewStatus: assetReviewStatusSchema,
  createdBy: z.string().uuid().nullable(),
  reviewNote: z.string().nullable(),
  reviewedBy: z.string().uuid().nullable(),
  reviewedAt: z.string().nullable(),
  bbox: assetBboxSchema.nullable(),
  anchors: assetAnchorsSchema.nullable(),
  metrics: assetMetricsSchema.nullable(),
  translations: translationStatsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type AssetPresetView = z.infer<typeof assetPresetViewSchema>

export const publicAssetPresetSchema = assetPresetViewSchema
  .omit({
    isSystem: true,
    isActive: true,
    source: true,
    reviewStatus: true,
    createdBy: true,
    reviewNote: true,
    reviewedBy: true,
    reviewedAt: true,
    bbox: true,
    anchors: true,
    metrics: true,
    translations: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    description: z.string().nullable(),
    locale: z.string(),
    translated: z.boolean(),
  })

export type PublicAssetPreset = z.infer<typeof publicAssetPresetSchema>

export const materialViewSchema = z.strictObject({
  id: z.string().uuid(),
  key: z.string(),
  ownerId: z.string().uuid().nullable(),
  projectTypeId: z.string().uuid().nullable(),
  name: z.string(),
  params: materialParamsSchema,
  thumbnailUrl: z.string().nullable(),
  isSystem: z.boolean(),
  isActive: z.boolean(),
  translations: translationStatsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type MaterialView = z.infer<typeof materialViewSchema>

export const publicMaterialSchema = materialViewSchema
  .omit({
    ownerId: true,
    isSystem: true,
    isActive: true,
    translations: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    description: z.string().nullable(),
    locale: z.string(),
    translated: z.boolean(),
  })

export type PublicMaterial = z.infer<typeof publicMaterialSchema>

export const environmentViewSchema = z.strictObject({
  id: z.string().uuid(),
  key: z.string(),
  name: z.string(),
  projectTypeId: z.string().uuid().nullable(),
  config: environmentConfigSchema,
  thumbnailUrl: z.string().nullable(),
  isSystem: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  translations: translationStatsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type EnvironmentView = z.infer<typeof environmentViewSchema>

export const publicEnvironmentSchema = environmentViewSchema
  .omit({
    isSystem: true,
    isActive: true,
    translations: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    description: z.string().nullable(),
    locale: z.string(),
    translated: z.boolean(),
  })

export type PublicEnvironment = z.infer<typeof publicEnvironmentSchema>

export const lightViewSchema = z.strictObject({
  id: z.string().uuid(),
  key: z.string(),
  name: z.string(),
  projectTypeId: z.string().uuid().nullable(),
  kind: lightKindSchema,
  config: lightConfigSchema,
  thumbnailUrl: z.string().nullable(),
  isSystem: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  translations: translationStatsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type LightView = z.infer<typeof lightViewSchema>

export const publicLightSchema = lightViewSchema
  .omit({
    isSystem: true,
    isActive: true,
    translations: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    description: z.string().nullable(),
    locale: z.string(),
    translated: z.boolean(),
  })

export type PublicLight = z.infer<typeof publicLightSchema>

// —— C1.5 场景模板：可管理的新建项目起点，名称走翻译表 ——
/** 模板 scene 允许 v2（历史代码模板）与 v3（含 procedural/model 节点）。 */
export const SCENE_TEMPLATE_SCHEMA_VERSIONS = [2, 3] as const
export const sceneTemplateSchemaVersionSchema = z.union([z.literal(2), z.literal(3)])

export const sceneTemplateViewSchema = z.strictObject({
  id: z.string().uuid(),
  key: z.string(),
  projectTypeId: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  scene: z.record(z.string(), z.unknown()),
  schemaVersion: z.number().int(),
  thumbnailUrl: z.string().nullable(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  translations: translationStatsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type SceneTemplateView = z.infer<typeof sceneTemplateViewSchema>

export const publicSceneTemplateSchema = sceneTemplateViewSchema
  .omit({
    isDefault: true,
    isActive: true,
    translations: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    isDefault: z.boolean(),
    locale: z.string(),
    translated: z.boolean(),
  })

export type PublicSceneTemplate = z.infer<typeof publicSceneTemplateSchema>

export const sceneTemplateListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  projectTypeId: z.string().uuid().optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  locale: z.string().trim().max(15).optional(),
})

export type SceneTemplateListQuery = z.infer<typeof sceneTemplateListQuerySchema>

const sceneTemplateFields = {
  key: catalogKeySchema,
  projectTypeId: z.string().uuid(),
  name: z.string().trim().min(1, '名称不能为空').max(120),
  description: z.string().trim().max(2000).nullable().default(null),
  scene: z.record(z.string(), z.unknown()),
  schemaVersion: sceneTemplateSchemaVersionSchema.default(3),
  thumbnailUrl: z.string().trim().max(2048).nullable().default(null),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
}

export const createSceneTemplateBodySchema = z.strictObject(sceneTemplateFields)
export type CreateSceneTemplateBody = z.infer<typeof createSceneTemplateBodySchema>

export const updateSceneTemplateBodySchema = z
  .strictObject({
    key: catalogKeySchema.optional(),
    projectTypeId: z.string().uuid().optional(),
    name: z.string().trim().min(1, '名称不能为空').max(120).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    scene: z.record(z.string(), z.unknown()).optional(),
    schemaVersion: sceneTemplateSchemaVersionSchema.optional(),
    thumbnailUrl: z.string().trim().max(2048).nullable().optional(),
    isDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateSceneTemplateBody = z.infer<typeof updateSceneTemplateBodySchema>

export const publicSceneTemplateQuerySchema = z.strictObject({
  projectTypeId: z.string().uuid().optional(),
  code: z.string().trim().max(40).optional(),
  locale: z.string().trim().max(15).optional(),
})

export type PublicSceneTemplateQuery = z.infer<typeof publicSceneTemplateQuerySchema>

// —— C1.3 公共模型素材台账：与项目私有 project_models 分开 ——
export const assetModelMeshSchema = z.strictObject({
  meshKey: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(120),
  position: vec3Schema,
  rotation: quaternionSchema,
  scale: vec3Schema,
  triangleCount: z.number().int().nonnegative().default(0),
})

export type AssetModelMesh = z.infer<typeof assetModelMeshSchema>

export const assetModelManifestSchema = z.strictObject({
  format: z.enum(['glb', 'gltf', 'obj', 'stl']),
  triangleCount: z.number().int().nonnegative(),
  vertexCount: z.number().int().nonnegative(),
  meshCount: z.number().int().nonnegative(),
  nodes: z.array(assetModelMeshSchema).max(200),
})

export type AssetModelManifest = z.infer<typeof assetModelManifestSchema>

export const assetModelViewSchema = z.strictObject({
  id: z.string().uuid(),
  key: z.string(),
  name: z.string(),
  format: z.enum(['glb', 'gltf', 'obj', 'stl']),
  path: z.string(),
  bytes: z.number().int().nonnegative(),
  triangleCount: z.number().int().nonnegative(),
  vertexCount: z.number().int().nonnegative(),
  meshCount: z.number().int().nonnegative(),
  manifest: assetModelManifestSchema,
  thumbnailUrl: z.string().nullable(),
  license: z.string().nullable(),
  licenseUrl: z.string().nullable(),
  vendor: z.string().nullable(),
  isActive: z.boolean(),
  createdBy: z.string().uuid().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type AssetModelView = z.infer<typeof assetModelViewSchema>

export const publicAssetModelSchema = assetModelViewSchema.omit({
  createdBy: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
})

export type PublicAssetModel = z.infer<typeof publicAssetModelSchema>

export const assetModelListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  format: z.enum(['all', 'glb', 'gltf', 'obj', 'stl']).default('all'),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
})

export type AssetModelListQuery = z.infer<typeof assetModelListQuerySchema>

export const createAssetModelBodySchema = z.strictObject({
  key: catalogKeySchema,
  name: z.string().trim().min(1, '名称不能为空').max(160),
  license: z.string().trim().max(80).nullable().default(null),
  licenseUrl: z.string().trim().max(2048).nullable().default(null),
  vendor: z.string().trim().max(160).nullable().default(null),
  isActive: z.boolean().default(true),
  /** 可选：上传时由客户端解析的完整 manifest；缺省时服务端从文件解析。 */
  manifest: assetModelManifestSchema.optional(),
})

export type CreateAssetModelBody = z.infer<typeof createAssetModelBodySchema>

export const updateAssetModelBodySchema = z
  .strictObject({
    key: catalogKeySchema.optional(),
    name: z.string().trim().min(1, '名称不能为空').max(160).optional(),
    license: z.string().trim().max(80).nullable().optional(),
    licenseUrl: z.string().trim().max(2048).nullable().optional(),
    vendor: z.string().trim().max(160).nullable().optional(),
    thumbnailUrl: z.string().trim().max(2048).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateAssetModelBody = z.infer<typeof updateAssetModelBodySchema>

/** C1.3：上传响应；draftAsset 为自动生成的组合素材草稿（已有同 key 时为 null）。 */
export const assetModelUploadResultSchema = z.strictObject({
  model: assetModelViewSchema,
  draftAsset: assetPresetViewSchema.nullable(),
})

export type AssetModelUploadResult = z.infer<typeof assetModelUploadResultSchema>

// —— C1.6 缩略图任务：同一实体只允许一个 queued/running ——
export const THUMBNAIL_ENTITY_TYPES = [
  'asset',
  'material',
  'environment',
  'light',
  'template',
  'project_type',
] as const
export const thumbnailEntityTypeSchema = z.enum(THUMBNAIL_ENTITY_TYPES)
export type ThumbnailEntityType = z.infer<typeof thumbnailEntityTypeSchema>

export const THUMBNAIL_JOB_STATUSES = ['queued', 'running', 'done', 'failed'] as const
export const thumbnailJobStatusSchema = z.enum(THUMBNAIL_JOB_STATUSES)
export type ThumbnailJobStatus = z.infer<typeof thumbnailJobStatusSchema>

export const thumbnailJobViewSchema = z.strictObject({
  id: z.string().uuid(),
  entityType: thumbnailEntityTypeSchema,
  entityId: z.string().uuid(),
  status: thumbnailJobStatusSchema,
  attempts: z.number().int().nonnegative(),
  lastError: z.string().nullable(),
  requestedBy: z.string().uuid().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
})

export type ThumbnailJobView = z.infer<typeof thumbnailJobViewSchema>

export const thumbnailJobListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['all', ...THUMBNAIL_JOB_STATUSES]).default('all'),
  entityType: z.enum(['all', ...THUMBNAIL_ENTITY_TYPES]).default('all'),
})

export type ThumbnailJobListQuery = z.infer<typeof thumbnailJobListQuerySchema>

export const createThumbnailJobsBodySchema = z.strictObject({
  entityType: thumbnailEntityTypeSchema,
  ids: z.array(z.string().uuid()).min(1).max(200),
})

export type CreateThumbnailJobsBody = z.infer<typeof createThumbnailJobsBodySchema>

export const updateThumbnailJobBodySchema = z.strictObject({
  status: z.enum(['running', 'done', 'failed']),
  error: z.string().trim().max(1000).nullable().optional(),
})

export type UpdateThumbnailJobBody = z.infer<typeof updateThumbnailJobBodySchema>

export const thumbnailCoverageItemSchema = z.strictObject({
  entityType: thumbnailEntityTypeSchema,
  total: z.number().int().nonnegative(),
  withThumb: z.number().int().nonnegative(),
  missing: z.number().int().nonnegative(),
  queued: z.number().int().nonnegative(),
  running: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
})

export type ThumbnailCoverageItem = z.infer<typeof thumbnailCoverageItemSchema>

export const thumbnailCoverageSchema = z.strictObject({
  items: z.array(thumbnailCoverageItemSchema),
})

export type ThumbnailCoverage = z.infer<typeof thumbnailCoverageSchema>

export const projectStatusSchema = z.enum(['draft', 'published', 'archived'])
export const projectVisibilitySchema = z.enum(['private', 'unlisted', 'public'])

export const adminProjectViewSchema = z.strictObject({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  ownerId: z.string().uuid(),
  ownerEmail: z.string(),
  ownerDisplayName: z.string(),
  projectTypeId: z.string().uuid(),
  projectTypeCode: z.string(),
  projectTypeName: z.string(),
  status: projectStatusSchema,
  visibility: projectVisibilitySchema,
  slug: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  revision: z.number().int(),
  featured: z.boolean(),
  featuredSort: z.number().int(),
  publishedAt: z.string().nullable(),
  lastSavedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type AdminProjectView = z.infer<typeof adminProjectViewSchema>

/** 运营治理：设置精选标记与排序，只对已发布项目生效。 */
export const updateFeaturedProjectBodySchema = z.strictObject({
  featured: z.boolean().optional(),
  featuredSort: z.number().int().min(-9999).max(9999).optional(),
})

export type UpdateFeaturedProjectBody = z.infer<typeof updateFeaturedProjectBodySchema>

/** 精选项目对外列表：仅公开已发布 + featured 的项目。 */
export const publicFeaturedProjectSchema = adminProjectViewSchema.pick({
  id: true,
  name: true,
  slug: true,
  featuredSort: true,
  featured: true,
  thumbnailUrl: true,
})

export type PublicFeaturedProject = z.infer<typeof publicFeaturedProjectSchema>

export const publicShowcaseSchema = z.strictObject({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  slug: z.string(),
  scene: z.record(z.string(), z.unknown()),
  thumbnailUrl: z.string().nullable(),
  projectType: z.strictObject({
    id: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    unit: projectTypeUnitSchema,
    displayUnit: projectTypeUnitSchema,
    gridSize: z.number(),
    config: projectTypeConfigSchema,
  }),
  owner: z.strictObject({
    id: z.string().uuid(),
    displayName: z.string(),
    username: z.string(),
  }),
  publishedAt: z.string().nullable(),
  updatedAt: z.string(),
})

export type PublicShowcase = z.infer<typeof publicShowcaseSchema>

/** 分享链接读取的展示数据：场景取自发布快照，而不是当前草稿。 */
export const publicSharedShowcaseSchema = publicShowcaseSchema.extend({
  mode: z.literal('view'),
  visibility: projectVisibilitySchema,
  shareToken: z.string(),
  /** 分享级「允许多人漫游」开关；关闭时分享页不发起房间会话。 */
  allowMultiplayer: z.boolean(),
})

export type PublicSharedShowcase = z.infer<typeof publicSharedShowcaseSchema>

export const uploadResultSchema = z.strictObject({
  path: z.string().trim().min(1),
})

export type UploadResult = z.infer<typeof uploadResultSchema>

/** B5 用户贴图上传结果：路径 + 本文件元数据 + 当前项目用量。 */
export const textureUsageSchema = z.strictObject({
  count: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  maxFiles: z.number().int().positive(),
  maxBytes: z.number().int().positive(),
})

export type TextureUsage = z.infer<typeof textureUsageSchema>

export const textureUploadResultSchema = z.strictObject({
  path: z.string().trim().min(1),
  bytes: z.number().int().nonnegative(),
  mimeType: z.string().trim().min(1),
  usage: textureUsageSchema,
})

export type TextureUploadResult = z.infer<typeof textureUploadResultSchema>

/** 头像上传结果：只回相对存储路径，渲染时再解析公开 URL。 */
export const avatarUploadResultSchema = z.strictObject({
  path: z.string().trim().min(1),
  bytes: z.number().int().nonnegative(),
  mimeType: z.string().trim().min(1),
})

export type AvatarUploadResult = z.infer<typeof avatarUploadResultSchema>

// —— 请求契约 ——
const displayUnitSchema = projectTypeUnitSchema

export const projectTypeListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  /** 后台列表展示语言；不影响公开接口的 locale 解析。 */
  locale: z.string().trim().max(15).optional(),
})

export type ProjectTypeListQuery = z.infer<typeof projectTypeListQuerySchema>

export const createProjectTypeBodySchema = z.strictObject({
  code: projectTypeCodeSchema,
  name: z.string().trim().min(1, '名称不能为空').max(80),
  description: z.string().trim().max(1000).nullable().default(null),
  unit: projectTypeUnitSchema.default('m'),
  displayUnit: displayUnitSchema.default('m'),
  gridSize: z.number().positive('网格必须大于 0').max(1000).default(0.1),
  config: projectTypeConfigSchema.default(DEFAULT_PROJECT_TYPE_CONFIG),
  defaultScene: projectTypeDefaultSceneSchema.default({}),
  coverUrl: z.string().trim().max(2048).nullable().default(null),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
})

export type CreateProjectTypeBody = z.infer<typeof createProjectTypeBodySchema>

export const updateProjectTypeBodySchema = z
  .strictObject({
    name: z.string().trim().min(1, '名称不能为空').max(80).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    unit: projectTypeUnitSchema.optional(),
    displayUnit: displayUnitSchema.optional(),
    gridSize: z.number().positive('网格必须大于 0').max(1000).optional(),
    config: projectTypeConfigSchema.optional(),
    defaultScene: projectTypeDefaultSceneSchema.optional(),
    coverUrl: z.string().trim().max(2048).nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateProjectTypeBody = z.infer<typeof updateProjectTypeBodySchema>

const listStatusSchema = z.enum(['all', 'active', 'inactive']).default('all')
const optionalUuid = z.string().uuid()

export const assetPresetListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  projectTypeId: optionalUuid.optional(),
  category: z.string().trim().max(40).optional(),
  kind: assetKindSchema.optional(),
  /** C1.2：公开列表按客户端支持的几何种类过滤，如 `primitive,composite`。 */
  supports: z.string().trim().max(120).optional(),
  familyKey: z.string().trim().max(120).optional(),
  status: listStatusSchema,
  reviewStatus: assetReviewStatusSchema.optional(),
  locale: z.string().trim().max(15).optional(),
})

export type AssetPresetListQuery = z.infer<typeof assetPresetListQuerySchema>

const assetPresetFields = {
  key: catalogKeySchema,
  projectTypeId: optionalUuid.nullable().default(null),
  category: z.string().trim().min(1, '分类不能为空').max(40),
  name: z.string().trim().min(1, '名称不能为空').max(120),
  geometry: assetGeometrySchema,
  materialId: optionalUuid.nullable().default(null),
  thumbnailUrl: z.string().trim().max(2048).nullable().default(null),
  triangleCount: z.number().int().min(0).max(10_000_000).nullable().default(null),
  familyKey: z.string().trim().min(1).max(120).nullable().default(null),
  variantParams: z.record(z.string(), z.unknown()).default({}),
  tags: z.array(assetTagSchema).max(20).default([]),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
}

function refineAssetKind(
  value: { kind?: AssetKind; geometry?: AssetGeometry },
  ctx: z.RefinementCtx,
) {
  // createAssetPresetBodySchema 两个字段必填，updateAssetPresetBodySchema 两个 optional。
  // 只在两者都存在时校验一致性，避免 update 只改 kind 或只改 geometry 时报错。
  if (
    value.kind !== undefined &&
    value.geometry !== undefined &&
    value.kind !== value.geometry.kind
  ) {
    ctx.addIssue({
      code: 'custom',
      message: 'kind 必须与 geometry.kind 一致',
      path: ['kind'],
    })
  }
}

export const createAssetPresetBodySchema = z
  .strictObject({
    ...assetPresetFields,
    kind: assetKindSchema,
  })
  .superRefine(refineAssetKind)

export type CreateAssetPresetBody = z.infer<typeof createAssetPresetBodySchema>

export const updateAssetPresetBodySchema = z
  .strictObject({
    key: catalogKeySchema.optional(),
    projectTypeId: optionalUuid.nullable().optional(),
    category: z.string().trim().min(1, '分类不能为空').max(40).optional(),
    name: z.string().trim().min(1, '名称不能为空').max(120).optional(),
    kind: assetKindSchema.optional(),
    geometry: assetGeometrySchema.optional(),
    materialId: optionalUuid.nullable().optional(),
    thumbnailUrl: z.string().trim().max(2048).nullable().optional(),
    triangleCount: z.number().int().min(0).max(10_000_000).nullable().optional(),
    familyKey: z.string().trim().min(1).max(120).nullable().optional(),
    variantParams: z.record(z.string(), z.unknown()).optional(),
    tags: z.array(assetTagSchema).max(20).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    /** C1b：审核动作与普通编辑共用 PATCH，但权限不同。 */
    reviewStatus: z.enum(['approved', 'rejected']).optional(),
    reviewNote: z.string().trim().max(500).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })
  .superRefine((value, ctx) => {
    if (value.reviewStatus === 'rejected' && !value.reviewNote) {
      ctx.addIssue({
        code: 'custom',
        message: '驳回必须填写审核备注',
        path: ['reviewNote'],
      })
    }
    if (value.reviewNote !== undefined && value.reviewStatus === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: '审核备注必须与审核状态一起提交',
        path: ['reviewNote'],
      })
    }
  })

export type UpdateAssetPresetBody = z.infer<typeof updateAssetPresetBodySchema>

// —— C1a 编辑器「存为素材」：用户侧请求/响应 ——
export const createUserAssetBodySchema = z.strictObject({
  /** 来源项目：服务端据此校验归属与项目类型。 */
  projectId: z.string().uuid(),
  /** 多选时以主选中节点为根；服务端只校验归属，不反查子树。 */
  rootId: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1, '名称不能为空').max(120),
  description: z.string().trim().max(500).nullable().default(null),
  category: z.string().trim().min(1, '分类不能为空').max(40),
  geometry: compositeGeometrySchema,
  /** 浏览器侧 WebGL 生成的 WebP/PNG data URL；null 表示本轮不生成缩略图。 */
  thumbnail: z.string().max(ASSET_THUMBNAIL_MAX_DATA_URL_LENGTH).nullable().default(null),
})
export type CreateUserAssetBody = z.infer<typeof createUserAssetBodySchema>

export const userAssetListQuerySchema = paginationQuerySchema.extend({
  projectTypeId: optionalUuid.optional(),
  reviewStatus: assetReviewStatusSchema.optional(),
})
export type UserAssetListQuery = z.infer<typeof userAssetListQuerySchema>

/** C1b 审核动作：只允许通过/驳回，驳回必须填写备注。 */
export const reviewAssetBodySchema = z
  .strictObject({
    reviewStatus: z.enum(['approved', 'rejected']),
    reviewNote: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reviewStatus === 'rejected' && !value.reviewNote) {
      ctx.addIssue({
        code: 'custom',
        message: '驳回必须填写审核备注',
        path: ['reviewNote'],
      })
    }
  })
export type ReviewAssetBody = z.infer<typeof reviewAssetBodySchema>

export const materialListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  projectTypeId: optionalUuid.optional(),
  status: listStatusSchema,
  locale: z.string().trim().max(15).optional(),
})

export type MaterialListQuery = z.infer<typeof materialListQuerySchema>

export const createMaterialBodySchema = z.strictObject({
  key: catalogKeySchema,
  projectTypeId: optionalUuid.nullable().default(null),
  name: z.string().trim().min(1, '名称不能为空').max(80),
  params: materialParamsSchema.default(DEFAULT_MATERIAL_PARAMS),
  thumbnailUrl: z.string().trim().max(2048).nullable().default(null),
  isActive: z.boolean().default(true),
})

export type CreateMaterialBody = z.infer<typeof createMaterialBodySchema>

export const updateMaterialBodySchema = z
  .strictObject({
    key: catalogKeySchema.optional(),
    projectTypeId: optionalUuid.nullable().optional(),
    name: z.string().trim().min(1, '名称不能为空').max(80).optional(),
    params: materialParamsSchema.optional(),
    thumbnailUrl: z.string().trim().max(2048).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateMaterialBody = z.infer<typeof updateMaterialBodySchema>

export const environmentListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  projectTypeId: optionalUuid.optional(),
  locale: z.string().trim().max(15).optional(),
  status: listStatusSchema,
})

export type EnvironmentListQuery = z.infer<typeof environmentListQuerySchema>

export const createEnvironmentBodySchema = z.strictObject({
  key: catalogKeySchema,
  name: z.string().trim().min(1, '名称不能为空').max(80),
  projectTypeId: optionalUuid.nullable().default(null),
  config: environmentConfigSchema.default(DEFAULT_ENVIRONMENT_CONFIG),
  thumbnailUrl: z.string().trim().max(2048).nullable().default(null),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
})

export type CreateEnvironmentBody = z.infer<typeof createEnvironmentBodySchema>

export const updateEnvironmentBodySchema = z
  .strictObject({
    key: catalogKeySchema.optional(),
    name: z.string().trim().min(1, '名称不能为空').max(80).optional(),
    projectTypeId: optionalUuid.nullable().optional(),
    config: environmentConfigSchema.optional(),
    thumbnailUrl: z.string().trim().max(2048).nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateEnvironmentBody = z.infer<typeof updateEnvironmentBodySchema>

export const lightListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  projectTypeId: optionalUuid.optional(),
  locale: z.string().trim().max(15).optional(),
  status: listStatusSchema,
})

export type LightListQuery = z.infer<typeof lightListQuerySchema>

export const createLightBodySchema = z.strictObject({
  key: catalogKeySchema,
  name: z.string().trim().min(1, '名称不能为空').max(80),
  projectTypeId: optionalUuid.nullable().default(null),
  kind: lightKindSchema,
  config: lightConfigSchema,
  thumbnailUrl: z.string().trim().max(2048).nullable().default(null),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
})

export type CreateLightBody = z.infer<typeof createLightBodySchema>

export const updateLightBodySchema = z
  .strictObject({
    key: catalogKeySchema.optional(),
    name: z.string().trim().min(1, '名称不能为空').max(80).optional(),
    projectTypeId: optionalUuid.nullable().optional(),
    kind: lightKindSchema.optional(),
    config: lightConfigSchema.optional(),
    thumbnailUrl: z.string().trim().max(2048).nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateLightBody = z.infer<typeof updateLightBodySchema>

export const adminProjectListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  /** 按所有者邮箱或显示名搜索。 */
  owner: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'draft', 'published', 'archived']).default('all'),
  visibility: z.enum(['all', 'private', 'unlisted', 'public']).default('all'),
  projectTypeId: optionalUuid.optional(),
  featured: z.enum(['all', 'true', 'false']).default('all'),
})

export type AdminProjectListQuery = z.infer<typeof adminProjectListQuerySchema>

/** dashboard 访问统计聚合结果：近 N 天公开展示页访问。 */
export const showcaseVisitsStatsSchema = z.strictObject({
  total: z.number().int(),
  day30: z.number().int(),
  day7: z.number().int(),
  shareOpenCount: z.number().int(),
  uniqueSharers: z.number().int(),
})

export type ShowcaseVisitsStats = z.infer<typeof showcaseVisitsStatsSchema>

export const unpublishProjectBodySchema = z.strictObject({
  reason: z.string().trim().max(500).optional(),
})

export type UnpublishProjectBody = z.infer<typeof unpublishProjectBodySchema>

export const publicLibraryQuerySchema = z.strictObject({
  projectTypeId: optionalUuid.optional(),
  category: z.string().trim().max(40).optional(),
  q: z.string().trim().max(120).optional(),
  locale: z.string().trim().max(15).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  /** C1.2：旧客户端可传 `supports=primitive,composite` 过滤掉不认识的 procedural。 */
  supports: z.preprocess(
    (value) =>
      typeof value === 'string'
        ? value
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean)
        : value,
    z.array(assetKindSchema).min(1).optional(),
  ),
})

export type PublicLibraryQuery = z.infer<typeof publicLibraryQuerySchema>

export const showcaseSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'slug 只能包含小写字母、数字与连字符')

/** 把数据库里的 JSON 归一化为当前契约；脏数据回退默认值并记录日志。 */
export function parseProjectTypeConfig(value: unknown): ProjectTypeConfig {
  const parsed = projectTypeConfigSchema.safeParse(value)
  if (parsed.success) return parsed.data
  console.error('[snap3d] invalid project type config', parsed.error.issues)
  return DEFAULT_PROJECT_TYPE_CONFIG
}

export function parseMaterialParams(value: unknown): MaterialParams {
  const parsed = materialParamsSchema.safeParse(value)
  if (parsed.success) return parsed.data
  console.error('[snap3d] invalid material params', parsed.error.issues)
  return DEFAULT_MATERIAL_PARAMS
}

export function parseEnvironmentConfig(value: unknown): EnvironmentConfig {
  const parsed = environmentConfigSchema.safeParse(value)
  if (parsed.success) return parsed.data
  console.error('[snap3d] invalid environment config', parsed.error.issues)
  return DEFAULT_ENVIRONMENT_CONFIG
}

export function parseLightConfig(value: unknown, kind: LightKind): LightConfig {
  const parsed = lightConfigSchema.safeParse(value)
  if (parsed.success) return parsed.data
  console.error('[snap3d] invalid light config', parsed.error.issues)
  return DEFAULT_LIGHT_CONFIGS[kind]
}

export function parseAssetGeometry(value: unknown): AssetGeometry {
  const parsed = assetGeometrySchema.safeParse(value)
  if (parsed.success) return parsed.data
  console.error('[snap3d] invalid asset geometry', parsed.error.issues)
  return { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } }
}
