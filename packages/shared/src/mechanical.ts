/**
 * B3 机械传动 / 型材几何计划
 * ==========================
 *
 * 与 B2 紧固件同一思路：几何、三角面估算与包围盒全部由同一份「计划」驱动，
 * 保证 scene 网格、注册表估算和 asset-metrics 三处口径一致。
 *
 * 坐标约定：轴类零件沿 +Y，长度/厚度方向居中；齿条沿 +X，齿顶朝 +Y，
 * 宽度沿 Z。
 *
 * 单位约定：本文件不假定单位，所有尺寸与调用方保持一致。编辑器场景传米，
 * 后台素材（industrial 存 mm）与素材指标传素材单位，因此这里禁止使用绝对
 * 毫米下限/默认值；缺省值一律由同组其它尺寸按比例推导。
 */

/** 齿 / 滚子 / 型材的轮廓采样常量（scene 侧同源使用）。 */
export const GEAR_TIP_SAMPLES = 3
export const GEAR_ROOT_SAMPLES = 3
export const GEAR_HOLE_SEGMENTS = 48
export const SPROCKET_SAMPLES_PER_TOOTH = 8
export const SPROCKET_HOLE_SEGMENTS = 48

const TAU = Math.PI * 2

function positive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function clampInt(value: number, min: number, max: number): number {
  const rounded = Math.round(Number.isFinite(value) ? value : min)
  return Math.min(max, Math.max(min, rounded))
}

// —— 渐开线直/斜齿轮 ——

export interface InvoluteGearPlan {
  module: number
  teeth: number
  pressureAngle: number
  faceWidth: number
  bore: number
  keywayWidth: number
  keywayDepth: number
  helixAngle: number
  samplesPerFlank: number
  pitchRadius: number
  baseRadius: number
  tipRadius: number
  rootRadius: number
  /** 斜齿轮沿厚度分几段扭转；直齿轮为 1。 */
  heightSegments: number
  /** 单圈轮廓点数（外轮廓 / 内孔）。 */
  profilePointCount: number
  holePointCount: number
  triangles: number
}

/** 渐开线函数 inv(α) = tan α − α。 */
export function involute(angleRad: number): number {
  return Math.tan(angleRad) - angleRad
}

/** 渐开线齿轮计划；中心距 = m(z1+z2)/2、分度圆 = mz、齿顶圆 = mz+2m。 */
export function involuteGearPlan(params: Readonly<Record<string, number>>): InvoluteGearPlan {
  // module 缺省时优先由齿宽反推（默认齿宽约为 5 个模数），避免把米当毫米。
  const faceWidthHint = positive(params.faceWidth, 0)
  const module = positive(params.module, faceWidthHint > 0 ? faceWidthHint / 5 : 0.002)
  const teeth = clampInt(params.teeth, 8, 80)
  const pressureAngle = Math.min(25, Math.max(10, params.pressureAngle || 20))
  const faceWidth = positive(params.faceWidth, module * 5)
  const helixAngle = Math.max(-45, Math.min(45, params.helixAngle || 0))
  const samplesPerFlank = clampInt(params.samplesPerFlank, 8, 32)
  const pitchRadius = (module * teeth) / 2
  const baseRadius = pitchRadius * Math.cos((pressureAngle * Math.PI) / 180)
  const tipRadius = pitchRadius + module
  const rootRadius = Math.max(0.0001, pitchRadius - 1.25 * module)

  // 内孔：bore > 0 才有孔；键槽宽度缺省取孔径 1/4，深度取宽度 1/2。
  const rawBore = Number.isFinite(params.bore) ? params.bore : 0
  const bore = rawBore > 0 && rawBore < rootRadius * 1.6 ? rawBore : 0
  const keywayWidth = bore > 0 ? Math.max(0, params.keywayWidth ?? 0) : 0
  const keywayDepth = keywayWidth > 0 ? Math.max(keywayWidth / 2, params.keywayDepth ?? 0) : 0

  const profilePointCount = teeth * (samplesPerFlank * 2 + GEAR_TIP_SAMPLES + GEAR_ROOT_SAMPLES)
  const holePointCount = bore > 0 ? GEAR_HOLE_SEGMENTS + (keywayWidth > 0 ? 8 : 0) : 0
  const heightSegments = helixAngle === 0 ? 1 : 4
  const ringPoints = profilePointCount + holePointCount
  const triangles = ringPoints * (heightSegments * 2 + 2)

  return {
    module,
    teeth,
    pressureAngle,
    faceWidth,
    bore,
    keywayWidth,
    keywayDepth,
    helixAngle,
    samplesPerFlank,
    pitchRadius,
    baseRadius,
    tipRadius,
    rootRadius,
    heightSegments,
    profilePointCount,
    holePointCount,
    triangles,
  }
}

// —— 齿条 ——

export interface RackPlan {
  module: number
  teeth: number
  pressureAngle: number
  faceWidth: number
  height: number
  samplesPerFlank: number
  pitch: number
  length: number
  addendum: number
  dedendum: number
  triangles: number
}

export function rackPlan(params: Readonly<Record<string, number>>): RackPlan {
  const faceWidthHint = positive(params.faceWidth, 0)
  const module = positive(params.module, faceWidthHint > 0 ? faceWidthHint / 5 : 0.002)
  const teeth = clampInt(params.teeth, 4, 80)
  const pressureAngle = Math.min(25, Math.max(10, params.pressureAngle || 20))
  const faceWidth = positive(params.faceWidth, module * 5)
  const pitch = Math.PI * module
  const length = pitch * teeth
  // 齿深（2.25m）是硬下限；其余按调用方单位由 height 或 module 推导，不加大 0.5。
  const height = Math.max(module * 2.25, positive(params.height, module * 5))
  const samplesPerFlank = clampInt(params.samplesPerFlank, 8, 32)
  // 每个齿 4 个折点（根-顶-顶-根），两端各 2 个底角。
  const profilePointCount = teeth * 4 + 4
  const triangles = profilePointCount * 4
  return {
    module,
    teeth,
    pressureAngle,
    faceWidth,
    height,
    samplesPerFlank,
    pitch,
    length,
    addendum: module,
    dedendum: 1.25 * module,
    triangles,
  }
}

// —— 链轮 ——

export interface SprocketPlan {
  pitch: number
  teeth: number
  rollerDiameter: number
  thickness: number
  bore: number
  pitchRadius: number
  tipRadius: number
  rootRadius: number
  profilePointCount: number
  holePointCount: number
  triangles: number
}

export function sprocketPlan(params: Readonly<Record<string, number>>): SprocketPlan {
  // 齿厚缺省时优先由节距反推（常规厚度约为节距一半）。
  const thicknessHint = positive(params.thickness, 0)
  const pitch = positive(params.pitch, thicknessHint > 0 ? thicknessHint * 2 : 0.0127)
  const teeth = clampInt(params.teeth, 9, 80)
  const rollerDiameter = positive(params.rollerDiameter, pitch * 0.6)
  const thickness = positive(params.thickness, pitch / 2)
  const pitchRadius = pitch / (2 * Math.sin(Math.PI / teeth))
  const tipRadius = pitchRadius + rollerDiameter * 0.4
  const rootRadius = Math.max(0.0001, pitchRadius - rollerDiameter * 0.6)
  const rawBore = Number.isFinite(params.bore) ? params.bore : 0
  const bore = rawBore > 0 && rawBore < rootRadius * 1.6 ? rawBore : 0
  const profilePointCount = teeth * SPROCKET_SAMPLES_PER_TOOTH
  const holePointCount = bore > 0 ? SPROCKET_HOLE_SEGMENTS : 0
  const triangles = (profilePointCount + holePointCount) * 4
  return {
    pitch,
    teeth,
    rollerDiameter,
    thickness,
    bore,
    pitchRadius,
    tipRadius,
    rootRadius,
    profilePointCount,
    holePointCount,
    triangles,
  }
}

// —— 轴 ——

export interface ShaftPlan {
  diameter: number
  length: number
  chamfer: number
  radialSegments: number
  triangles: number
}

export function shaftPlan(params: Readonly<Record<string, number>>): ShaftPlan {
  // 常规轴长约为直径的 5 倍；缺省时由另一尺寸反推，保持米/毫米两种调用一致。
  const lengthHint = positive(params.length, 0)
  const diameter = positive(params.diameter, lengthHint > 0 ? lengthHint / 5 : 0.02)
  const length = positive(params.length, diameter * 5)
  const chamfer = Math.min(
    diameter / 2 - diameter * 0.001,
    Math.max(0, params.chamfer ?? diameter * 0.02),
  )
  const radialSegments = clampInt(params.radialSegments, 8, 64)
  // 4 圈 + 两端盖：3 条侧面带 ×2 + 2 个端面。
  const triangles = radialSegments * 8
  return { diameter, length, chamfer, radialSegments, triangles }
}

// —— 铝型材（T 槽） ——

export interface ExtrusionSeriesSpec {
  /** 截面边长。 */
  size: number
  /** 槽口宽度。 */
  slot: number
  /** 槽内腔宽度（T 头）。 */
  slotHead: number
  /** 槽深。 */
  slotDepth: number
  /** 中心孔半径。 */
  bore: number
  /** 外壁圆角。 */
  cornerRadius: number
}

export const EXTRUSION_SERIES_SPECS: Record<string, ExtrusionSeriesSpec> = {
  '2020': { size: 20, slot: 6, slotHead: 10, slotDepth: 6, bore: 2.3, cornerRadius: 1.5 },
  '3030': { size: 30, slot: 8, slotHead: 13, slotDepth: 8, bore: 3.3, cornerRadius: 2 },
  '4040': { size: 40, slot: 8, slotHead: 13, slotDepth: 9, bore: 4.2, cornerRadius: 2.5 },
}

export interface ExtrusionProfilePlan {
  series: string
  spec: ExtrusionSeriesSpec
  length: number
  capStart: boolean
  capEnd: boolean
  profilePointCount: number
  holePointCount: number
  triangles: number
}

export function extrusionProfilePlan(
  params: Readonly<Record<string, number>>,
  seriesValue?: string,
): ExtrusionProfilePlan {
  const series = seriesValue && EXTRUSION_SERIES_SPECS[seriesValue] ? seriesValue : '2020'
  const base = EXTRUSION_SERIES_SPECS[series]!
  // size 与 length 同为长度参数，入库/插场景时随 scaleGeometryParams 换算。
  // 系列标称尺寸固定为毫米；size 缺省时按场景米制取标称值，保证缩放比例正确。
  const size = typeof params.size === 'number' && params.size > 0 ? params.size : base.size * 0.001
  const factor = size / base.size
  const spec: ExtrusionSeriesSpec =
    factor === 1
      ? base
      : {
          size,
          slot: base.slot * factor,
          slotHead: base.slotHead * factor,
          slotDepth: base.slotDepth * factor,
          bore: base.bore * factor,
          cornerRadius: base.cornerRadius * factor,
        }
  // 常规长度约为截面 25 倍（2020 → 500 mm / 0.5 m），随尺寸单位自适应。
  const length = positive(params.length, size * 25)
  const capStart = (params.capStart ?? 1) !== 0
  const capEnd = (params.capEnd ?? 1) !== 0
  // 每边 9 个折点，中心孔 48 段。
  const profilePointCount = 10 * 4
  const holePointCount = 48
  const caps = (capStart ? 1 : 0) + (capEnd ? 1 : 0)
  const triangles = (profilePointCount + holePointCount) * (2 + caps)
  return { series, spec, length, capStart, capEnd, profilePointCount, holePointCount, triangles }
}

// —— 轴承（C3.2 程序化兜底） ——

export const BEARING_RING_SEGMENTS = 48
export const BEARING_BALL_WIDTH_SEGMENTS = 12
export const BEARING_BALL_HEIGHT_SEGMENTS = 8

export interface BearingPlan {
  bore: number
  outerDiameter: number
  width: number
  ballCount: number
  ballDiameter: number
  innerRadius: number
  outerRadius: number
  ringThickness: number
  pitchRadius: number
  ballRadius: number
  /** 单圈环轮廓点数（外圈 + 内圈）。 */
  ringPointCount: number
  triangles: number
}

/**
 * 深沟球轴承计划：内外圈为环形棱柱，滚珠沿节圆均布。
 * 尺寸沿用素材单位（industrial 存 mm），轴沿 +Y、宽度居中。
 */
export function bearingPlan(params: Readonly<Record<string, number>>): BearingPlan {
  // 608 的比例：外径 ≈ 2.75 倍内径、宽 ≈ 0.875 倍内径；缺省时按比例推导。
  const outerHint = positive(params.outerDiameter, 0)
  const bore = positive(params.bore, outerHint > 0 ? outerHint / 2.75 : 0.008)
  const outerDiameter = Math.max(bore * 1.2, positive(params.outerDiameter, bore * 2.75))
  const width = positive(params.width, bore * 0.875)
  const ballCount = clampInt(params.ballCount, 6, 30)
  const innerRadius = bore / 2
  const outerRadius = outerDiameter / 2
  const pitchRadius = (innerRadius + outerRadius) / 2
  const ringThickness = (outerRadius - innerRadius) * 0.22
  const maxBallDiameter = (outerRadius - innerRadius) * 0.7
  const ballDiameter = Math.min(
    maxBallDiameter,
    positive(params.ballDiameter, (outerDiameter - bore) * 0.22),
  )
  const ballRadius = ballDiameter / 2
  const ringPointCount = BEARING_RING_SEGMENTS * 2
  const ringTriangles = (ringPointCount * 2 + ringPointCount * 2) * 2
  const ballTriangles = ballCount * BEARING_BALL_WIDTH_SEGMENTS * BEARING_BALL_HEIGHT_SEGMENTS * 2
  return {
    bore,
    outerDiameter,
    width,
    ballCount,
    ballDiameter,
    innerRadius,
    outerRadius,
    ringThickness,
    pitchRadius,
    ballRadius,
    ringPointCount,
    triangles: ringTriangles + ballTriangles,
  }
}

/** 供 scene 生成轮廓用：齿数 → 分度圆上的单齿半角。 */
export function gearHalfToothAngle(teeth: number): number {
  return Math.PI / (2 * teeth)
}

/** 轮廓角度步进（sprocket 用）。 */
export function toothAngleStep(teeth: number): number {
  return TAU / teeth
}
