import type { FastenerHeadType, FastenerPartType, FastenerThreadGrade } from './content'

/**
 * B2 紧固件几何计划（纯函数，不依赖 three）
 * ============================================
 *
 * 同一份「零件计划」同时供两端使用，保证几何与面数不会漂移：
 * - `packages/scene/src/geometry/threaded-fastener.ts` 按计划逐件构造 BufferGeometry；
 * - `asset-metrics` / `scene/budget` 直接累加计划里的三角面数，避免两套公式。
 *
 * 坐标约定：零件沿 +Y 轴，底面（螺杆尖端 / 螺母、垫圈底面）在 y=0，
 * 头顶（或螺母/垫圈顶面）在 y=totalHeight；入场景前整体平移 -totalHeight/2，
 * 与其它程序化形状「以包围盒中心为原点」的口径一致。
 */

export interface FastenerStandardRow {
  /** 公称直径 mm。 */
  diameter: number
  /** 六角对边 s（mm）。 */
  acrossFlats: number
  /** 六角头高 k（mm）。 */
  headHeight: number
  /** 螺母高 m（mm）。 */
  nutHeight: number
  /** 垫圈外径（mm）。 */
  washerOuter: number
  /** 垫圈内径（mm）。 */
  washerInner: number
  /** 垫圈厚度（mm）。 */
  washerThickness: number
}

/** ISO 4014 / 4032 / 7089 / 7089 常用规格（M3–M12）。 */
export const FASTENER_STANDARDS: readonly FastenerStandardRow[] = [
  {
    diameter: 3,
    acrossFlats: 5.5,
    headHeight: 2,
    nutHeight: 2.4,
    washerOuter: 7,
    washerInner: 3.2,
    washerThickness: 0.5,
  },
  {
    diameter: 4,
    acrossFlats: 7,
    headHeight: 2.8,
    nutHeight: 3.2,
    washerOuter: 9,
    washerInner: 4.3,
    washerThickness: 0.8,
  },
  {
    diameter: 5,
    acrossFlats: 8,
    headHeight: 3.5,
    nutHeight: 4.7,
    washerOuter: 10,
    washerInner: 5.3,
    washerThickness: 1,
  },
  {
    diameter: 6,
    acrossFlats: 10,
    headHeight: 4,
    nutHeight: 5.2,
    washerOuter: 12,
    washerInner: 6.4,
    washerThickness: 1.6,
  },
  {
    diameter: 8,
    acrossFlats: 13,
    headHeight: 5.3,
    nutHeight: 6.8,
    washerOuter: 16,
    washerInner: 8.4,
    washerThickness: 1.6,
  },
  {
    diameter: 10,
    acrossFlats: 16,
    headHeight: 6.4,
    nutHeight: 8.4,
    washerOuter: 20,
    washerInner: 10.5,
    washerThickness: 2,
  },
  {
    diameter: 12,
    acrossFlats: 18,
    headHeight: 7.5,
    nutHeight: 10.8,
    washerOuter: 24,
    washerInner: 13,
    washerThickness: 2.5,
  },
]

export interface FastenerDimensions {
  /** 参数所在单位 → mm 的倍率（mm=1、cm=10、m=1000）。 */
  unitScaleToMm: number
  diameterMm: number
  diameter: number
  radius: number
  pitch: number
  length: number
  threadLength: number
  acrossFlats: number
  headHeight: number
  nutHeight: number
  washerOuter: number
  washerInner: number
  washerThickness: number
  socketHeadDiameter: number
  socketHeadHeight: number
  panHeadDiameter: number
  panHeadHeight: number
  countersunkDiameter: number
  countersunkHeight: number
  totalHeight: number
  maxRadius: number
}

export interface FastenerPlanFields {
  partType: FastenerPartType
  headType: FastenerHeadType
  threadGrade: FastenerThreadGrade
}

export type FastenerRingOuterShape = 'circle' | 'hex'

export interface FastenerRingLevel {
  /** 0..1 的高度比例。 */
  t: number
  /** 圆半径，或六角形内切圆半径（apothem）。 */
  radius: number
}

/** 回转/棱柱环：可带圆柱内孔或顶盖开口，用于头、杆、螺母、垫圈。 */
export interface FastenerRingPiece {
  kind: 'ring'
  /** 底面起点（沿 Y，零件坐标系）。 */
  yStart: number
  segments: number
  height: number
  outerShape: FastenerRingOuterShape
  levels: readonly FastenerRingLevel[]
  /** 贯通内孔半径（半径制）。 */
  hole?: number
  /** 仅顶盖开口（无内壁），用于内六角沉孔；与 hole 互斥。 */
  capHole?: { shape: FastenerRingOuterShape; radius: number }
  capTop: boolean
  capBottom: boolean
}

/** 内六角沉孔井：从顶面下挖的侧壁 + 底面，嵌在外壳顶盖开口里。 */
export interface FastenerWellPiece {
  kind: 'well'
  /** 底面起点；井的顶面为 yStart + height。 */
  yStart: number
  segments: number
  height: number
  /** 六角孔内切圆半径，或圆孔半径。 */
  shape: FastenerRingOuterShape
  radius: number
}

/** 螺旋螺纹段；两端由小球封口，避免开口破面。 */
export interface FastenerThreadPiece {
  kind: 'thread'
  /** 螺纹段起点；实际管道从 yStart + tubeRadius 开始。 */
  yStart: number
  centerRadius: number
  tubeRadius: number
  height: number
  turns: number
  tubularSegments: number
  radialSegments: number
  /** 端部封口球的分段（0 表示不封口）。 */
  capWidthSegments: number
  capHeightSegments: number
}

export type FastenerPiece = FastenerRingPiece | FastenerWellPiece | FastenerThreadPiece

export interface FastenerPlan extends FastenerPlanFields {
  params: FastenerPlanParams
  dimensions: FastenerDimensions
  pieces: FastenerPiece[]
  triangles: number
}

export interface FastenerPlanParams {
  diameter: number
  pitch: number
  length: number
  threadLength: number
  radialSegments: number
  segmentsPerTurn: number
  /** 可选尺寸覆盖；缺省时按直径查 ISO 标准表。 */
  acrossFlats?: number
  nutHeight?: number
  washerInner?: number
  washerOuter?: number
  washerThickness?: number
  /** 旧数据兼容：readPlanParams 会标记 length 是否真的出现在 params 里。 */
  lengthProvided?: boolean
}

/** 三角面数公式：与 three 实际生成数量一一对应（顺序同建模过程）。 */
export function ringPieceTriangles(piece: FastenerRingPiece): number {
  const wallCount = piece.levels.length - 1
  const outer = piece.segments * wallCount * 2
  const inner = piece.hole !== undefined ? piece.segments * wallCount * 2 : 0
  const bottom = piece.capBottom
    ? piece.hole !== undefined
      ? piece.segments * 2
      : piece.segments
    : 0
  const top = piece.capTop
    ? piece.hole !== undefined || piece.capHole !== undefined
      ? piece.segments * 2
      : piece.segments
    : 0
  return outer + inner + bottom + top
}

export function wellPieceTriangles(piece: FastenerWellPiece): number {
  // 侧壁一圈四边形 + 底面三角扇。
  return piece.segments * 2 + piece.segments
}

export function threadPieceTriangles(piece: FastenerThreadPiece): number {
  if (piece.height <= 0) return 0
  const tube = piece.tubularSegments * piece.radialSegments * 2
  // SphereGeometry 的上下两极行各只有 width 个三角（不是 2×width），
  // 单球面数 = 2 * width * (height - 1)，两端封口共乘 2。
  const caps = piece.capWidthSegments * Math.max(0, piece.capHeightSegments - 1) * 4
  return tube + caps
}

export function pieceTriangles(piece: FastenerPiece): number {
  if (piece.kind === 'ring') return ringPieceTriangles(piece)
  if (piece.kind === 'well') return wellPieceTriangles(piece)
  return threadPieceTriangles(piece)
}

const ROUND = (value: number): number => Math.round(value)

/**
 * 参数单位推断：素材几何存项目类型单位（mm/cm/m），入场景后被换算成米。
 * 标准表是 mm，因此需要把当前单位换算回 mm：
 * - 3–14 视为 mm（M3–M12 素材）；
 * - 0.3–1.4 视为 cm；
 * - 其余按 m（含实例化后的 0.003–0.012 m）。
 *
 * 注意：这不用于校验，只用于查标准表；API 越界校验直接用项目类型 unit。
 */
export function fastenerUnitScaleToMm(diameter: number): number {
  if (diameter >= 2.5 && diameter <= 14) return 1
  if (diameter >= 0.25 && diameter <= 1.4) return 10
  return 1000
}

/** 按直径量级推断素材存储单位（与几何计划同一启发式，供无项目类型时兜底）。 */
export function inferFastenerUnit(diameter: number): 'm' | 'cm' | 'mm' {
  const scale = fastenerUnitScaleToMm(diameter)
  return scale === 1 ? 'mm' : scale === 10 ? 'cm' : 'm'
}

function standardFor(diameterMm: number): FastenerStandardRow | null {
  let nearest: FastenerStandardRow | null = null
  let best = Infinity
  for (const row of FASTENER_STANDARDS) {
    const distance = Math.abs(row.diameter - diameterMm)
    if (distance < best) {
      best = distance
      nearest = row
    }
  }
  return nearest && best <= 0.51 ? nearest : null
}

export function resolveFastenerDimensions(
  fields: FastenerPlanFields,
  params: FastenerPlanParams,
): FastenerDimensions {
  const unitScaleToMm = fastenerUnitScaleToMm(params.diameter)
  const diameterMm = params.diameter * unitScaleToMm
  const standard = standardFor(diameterMm)
  const toUnits = (mm: number) => mm / unitScaleToMm
  // 旧数据的 length 同时承担 nut 高度 / washer 厚度；新数据优先使用显式字段。
  const legacyLength = params.lengthProvided === false ? undefined : params.length

  const acrossFlats =
    params.acrossFlats ?? (standard ? toUnits(standard.acrossFlats) : params.diameter * 1.625)
  const headHeight = standard ? toUnits(standard.headHeight) : params.diameter * 0.7
  const nutHeight =
    params.nutHeight ??
    legacyLength ??
    (standard ? toUnits(standard.nutHeight) : params.diameter * 0.8)
  const washerOuter =
    params.washerOuter ?? (standard ? toUnits(standard.washerOuter) : params.diameter * 2)
  const washerInner =
    params.washerInner ?? (standard ? toUnits(standard.washerInner) : params.diameter * 1.05)
  const washerThickness =
    params.washerThickness ??
    legacyLength ??
    (standard ? toUnits(standard.washerThickness) : params.diameter * 0.2)

  const socketHeadDiameter = params.diameter * 1.6
  const socketHeadHeight = params.diameter
  const panHeadDiameter = params.diameter * 1.8
  const panHeadHeight = params.diameter * 0.56
  const countersunkDiameter = params.diameter * 2.16
  const countersunkHeight = params.diameter * 0.55

  const hasHead =
    (fields.partType === 'bolt' || fields.partType === 'screw') && fields.headType !== 'set'

  let totalHeight = params.length
  if (fields.partType === 'bolt' || fields.partType === 'screw') {
    totalHeight = params.length + (hasHead ? headHeight : 0)
  } else if (fields.partType === 'nut') {
    totalHeight = nutHeight
  } else if (fields.partType === 'washer') {
    totalHeight = washerThickness
  }

  const headRadius =
    fields.headType === 'hex'
      ? acrossFlats / 2 / Math.cos(Math.PI / 6)
      : fields.headType === 'socket'
        ? socketHeadDiameter / 2
        : fields.headType === 'pan'
          ? panHeadDiameter / 2
          : fields.headType === 'countersunk'
            ? countersunkDiameter / 2
            : params.diameter / 2

  const maxRadius = Math.max(
    params.diameter / 2,
    fields.partType === 'nut' ? acrossFlats / 2 / Math.cos(Math.PI / 6) : 0,
    fields.partType === 'washer' ? washerOuter / 2 : 0,
    hasHead ? headRadius : 0,
  )

  return {
    unitScaleToMm,
    diameterMm,
    diameter: params.diameter,
    radius: params.diameter / 2,
    pitch: params.pitch,
    length: params.length,
    threadLength: params.threadLength,
    acrossFlats,
    headHeight,
    nutHeight,
    washerOuter,
    washerInner,
    washerThickness,
    socketHeadDiameter,
    socketHeadHeight,
    panHeadDiameter,
    panHeadHeight,
    countersunkDiameter,
    countersunkHeight,
    totalHeight,
    maxRadius,
  }
}

function threadSegmentsFor(threadHeight: number, pitch: number, segmentsPerTurn: number): number {
  if (pitch <= 0 || threadHeight <= 0) return 0
  const turns = threadHeight / pitch
  return Math.max(8, ROUND(turns * segmentsPerTurn))
}

interface ThreadSpec {
  yStart: number
  height: number
  centerRadius: number
}

function threadPiece(
  spec: ThreadSpec,
  dims: FastenerDimensions,
  threads: FastenerPlanParams,
  grade: FastenerThreadGrade,
): FastenerThreadPiece {
  const tubeRadius = Math.max(
    0.12 * dims.diameter,
    Math.min(0.45 * dims.diameter, 0.35 * dims.pitch),
  )
  // 端部小球半径 = 螺纹脊半径，封装在 [yStart, yStart + height] 内。
  const usable = Math.max(0, spec.height - tubeRadius * 2)
  const turns = dims.pitch > 0 ? usable / dims.pitch : 0
  return {
    kind: 'thread',
    yStart: spec.yStart,
    centerRadius: Math.max(spec.centerRadius, tubeRadius * 1.05),
    tubeRadius,
    height: usable,
    turns,
    tubularSegments: threadSegmentsFor(usable, dims.pitch, threads.segmentsPerTurn),
    radialSegments: grade === 'L0' ? 3 : 4,
    capWidthSegments: 6,
    capHeightSegments: 3,
  }
}

/** 端部外缘贴到公称直径：管道中心 = 半径 - 管半径。 */
function threadCenterRadius(dims: FastenerDimensions, tubeRadius: number): number {
  return Math.max(dims.radius - tubeRadius, dims.diameter * 0.2)
}

function ring(
  yStart: number,
  segments: number,
  height: number,
  levels: readonly FastenerRingLevel[],
  options: Partial<
    Pick<FastenerRingPiece, 'hole' | 'capHole' | 'outerShape' | 'capTop' | 'capBottom'>
  > = {},
): FastenerRingPiece {
  return {
    kind: 'ring',
    yStart,
    segments,
    height,
    outerShape: options.outerShape ?? 'circle',
    levels,
    hole: options.hole,
    capHole: options.capHole,
    capTop: options.capTop ?? true,
    capBottom: options.capBottom ?? true,
  }
}

function well(
  yStart: number,
  segments: number,
  height: number,
  shape: FastenerRingOuterShape,
  radius: number,
): FastenerWellPiece {
  return { kind: 'well', yStart, segments, height, shape, radius }
}

export function planThreadedFastener(
  fields: FastenerPlanFields,
  params: FastenerPlanParams,
): FastenerPlan {
  const dims = resolveFastenerDimensions(fields, params)
  const pieces: FastenerPiece[] = []
  const n = Math.max(6, Math.round(params.radialSegments))
  const hexSegments = 6
  const chamfer = Math.min(dims.headHeight, dims.nutHeight) * 0.08
  const length = Math.max(0.0001, dims.length)

  const hasHead =
    (fields.partType === 'bolt' || fields.partType === 'screw') && fields.headType !== 'set'

  // —— 杆 / 螺母 / 垫圈（底部 y=0） ——
  const depth = Math.min(0.45 * dims.diameter, 0.6134 * Math.max(0.0001, dims.pitch))
  const coreRadius = Math.max(0.2 * dims.diameter, dims.radius - depth)
  const tubeRadius = Math.max(
    0.12 * dims.diameter,
    Math.min(0.45 * dims.diameter, 0.35 * dims.pitch),
  )
  const threadCenter = threadCenterRadius(dims, tubeRadius)

  if (fields.partType === 'nut') {
    const apothem = dims.acrossFlats / 2
    const h = dims.nutHeight
    const c = Math.min(h * 0.15, chamfer)
    pieces.push(
      ring(
        0,
        hexSegments,
        h,
        [
          { t: 0, radius: apothem * 0.9 },
          { t: c / h, radius: apothem },
          { t: 1 - c / h, radius: apothem },
          { t: 1, radius: apothem * 0.9 },
        ],
        { outerShape: 'hex', hole: 0.55 * dims.diameter },
      ),
    )
  } else if (fields.partType === 'washer') {
    const h = dims.washerThickness
    pieces.push(
      ring(
        0,
        n,
        h,
        [
          { t: 0, radius: dims.washerOuter / 2 },
          { t: 1, radius: dims.washerOuter / 2 },
        ],
        { hole: dims.washerInner / 2 },
      ),
    )
  } else if (fields.partType === 'stud') {
    const h = length
    const end =
      params.threadLength > 0
        ? Math.min(params.threadLength, h * 0.5)
        : Math.min(dims.diameter * 2, h * 0.35)
    const middle = Math.max(0.0001, h - end * 2)
    pieces.push(
      ring(
        0,
        n,
        end,
        [
          { t: 0, radius: coreRadius },
          { t: 1, radius: coreRadius },
        ],
        { capTop: false },
      ),
      ring(
        end,
        n,
        middle,
        [
          { t: 0, radius: dims.radius },
          { t: 1, radius: dims.radius },
        ],
        { capTop: false, capBottom: false },
      ),
      ring(
        end + middle,
        n,
        end,
        [
          { t: 0, radius: coreRadius },
          { t: 1, radius: coreRadius },
        ],
        { capBottom: false },
      ),
      threadPiece(
        { yStart: 0, height: end, centerRadius: threadCenter },
        dims,
        params,
        fields.threadGrade,
      ),
      threadPiece(
        { yStart: h - end, height: end, centerRadius: threadCenter },
        dims,
        params,
        fields.threadGrade,
      ),
    )
  } else {
    // setScrew 是 C2.2 新增的显式零件类型；旧数据仍可能是 screw + headType='set'。
    const fullThread = fields.partType === 'setScrew' || fields.headType === 'set'
    const threadedHeight = fullThread
      ? length
      : Math.min(params.threadLength > 0 ? params.threadLength : length, length)
    const unthreadedHeight = Math.max(0, length - threadedHeight)
    const socketApothem = 0.275 * dims.diameter

    if (unthreadedHeight > 0) {
      pieces.push(
        ring(
          0,
          n,
          unthreadedHeight,
          [
            { t: 0, radius: dims.radius },
            { t: 1, radius: dims.radius },
          ],
          { capTop: false },
        ),
      )
    }

    if (threadedHeight > 0) {
      pieces.push(
        ring(
          unthreadedHeight,
          n,
          threadedHeight,
          [
            { t: 0, radius: coreRadius },
            { t: 1, radius: coreRadius },
          ],
          {
            capBottom: unthreadedHeight === 0,
            capTop: fullThread,
            ...(fullThread ? { capHole: { shape: 'hex' as const, radius: socketApothem } } : {}),
          },
        ),
      )
      if (fullThread) {
        const wellHeight = Math.min(dims.diameter * 0.5, length * 0.3)
        pieces.push(well(length - wellHeight, n, wellHeight, 'hex', socketApothem))
      }
      pieces.push(
        threadPiece(
          { yStart: unthreadedHeight, height: threadedHeight, centerRadius: threadCenter },
          dims,
          params,
          fields.threadGrade,
        ),
      )
    }
  }

  // —— 头（顶部，起点 = 杆长） ——
  if (hasHead) {
    const base = length
    if (fields.headType === 'hex') {
      const apothem = dims.acrossFlats / 2
      pieces.push(
        ring(
          base,
          hexSegments,
          dims.headHeight,
          [
            { t: 0, radius: apothem },
            { t: 1 - chamfer / dims.headHeight, radius: apothem },
            { t: 1, radius: apothem * 0.92 },
          ],
          { outerShape: 'hex', capBottom: false },
        ),
      )
    } else if (fields.headType === 'socket') {
      const headRadius = dims.socketHeadDiameter / 2
      const socketApothem = 0.275 * dims.diameter
      const wellHeight = Math.min(dims.socketHeadHeight * 0.55, dims.diameter * 0.5)
      pieces.push(
        ring(
          base,
          n,
          dims.socketHeadHeight,
          [
            { t: 0, radius: headRadius },
            { t: 0.9, radius: headRadius },
            { t: 1, radius: headRadius * 0.95 },
          ],
          {
            capBottom: false,
            capHole: { shape: 'hex', radius: socketApothem },
          },
        ),
        well(base + dims.socketHeadHeight - wellHeight, n, wellHeight, 'hex', socketApothem),
      )
    } else if (fields.headType === 'pan') {
      const headRadius = dims.panHeadDiameter / 2
      pieces.push(
        ring(
          base,
          n,
          dims.panHeadHeight,
          [
            { t: 0, radius: headRadius },
            { t: 0.35, radius: headRadius * 0.98 },
            { t: 0.6, radius: headRadius * 0.86 },
            { t: 0.82, radius: headRadius * 0.66 },
            { t: 1, radius: headRadius * 0.34 },
          ],
          { capBottom: false },
        ),
      )
    } else if (fields.headType === 'countersunk') {
      const bottomRadius = dims.countersunkDiameter / 2
      pieces.push(
        ring(
          base,
          n,
          dims.countersunkHeight,
          [
            { t: 0, radius: bottomRadius },
            { t: 1, radius: bottomRadius * 0.55 },
          ],
          { capBottom: false },
        ),
      )
    }
  }

  let triangles = 0
  for (const piece of pieces) triangles += pieceTriangles(piece)

  return {
    ...fields,
    params: { ...params },
    dimensions: dims,
    pieces,
    triangles,
  }
}

export interface FastenerGeometryInput {
  partType?: FastenerPartType
  headType?: FastenerHeadType
  threadGrade?: FastenerThreadGrade
  params: Readonly<Record<string, number | undefined>>
}

function readPlanParams(params: Readonly<Record<string, number | undefined>>): FastenerPlanParams {
  const read = (key: string, fallback: number) => {
    const value = params[key]
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback
  }
  const readOptional = (key: string): number | undefined => {
    const value = params[key]
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
  }
  const rawLength = params.length
  const lengthProvided =
    typeof rawLength === 'number' && Number.isFinite(rawLength) && rawLength > 0
  return {
    diameter: read('diameter', 8),
    pitch: Math.max(0.0001, read('pitch', 1.25)),
    length: Math.max(0.0001, read('length', 30)),
    threadLength: Math.max(0, read('threadLength', 22)),
    radialSegments: Math.min(64, Math.max(6, Math.round(read('radialSegments', 24)))),
    segmentsPerTurn: Math.min(24, Math.max(2, Math.round(read('segmentsPerTurn', 8)))),
    acrossFlats: readOptional('acrossFlats'),
    nutHeight: readOptional('nutHeight'),
    washerInner: readOptional('washerInner'),
    washerOuter: readOptional('washerOuter'),
    washerThickness: readOptional('washerThickness'),
    lengthProvided,
  }
}

export function fastenerPlanFromGeometry(geometry: FastenerGeometryInput): FastenerPlan {
  return planThreadedFastener(
    {
      partType: geometry.partType ?? 'bolt',
      headType: geometry.headType ?? 'hex',
      threadGrade: geometry.threadGrade ?? 'L1',
    },
    readPlanParams(geometry.params),
  )
}

/** 素材/场景里的紧固件包围盒（以包围盒中心为原点）。 */
export function fastenerBoundingBox(plan: FastenerPlan): {
  min: [number, number, number]
  max: [number, number, number]
  totalHeight: number
  maxRadius: number
} {
  const half = plan.dimensions.totalHeight / 2
  const radius = plan.dimensions.maxRadius
  return {
    min: [-radius, -half, -radius],
    max: [radius, half, radius],
    totalHeight: plan.dimensions.totalHeight,
    maxRadius: radius,
  }
}

export interface FastenerValidationIssue {
  field: string
  message: string
}

/**
 * 编辑器/后台表单中按零件类型过滤可见参数：
 * - 螺母暴露对边与螺母高度；
 * - 垫圈暴露内径/外径/厚度；
 * - 紧定螺钉（新 setScrew，或旧 screw + set）无独立螺纹长度；
 * - 六角头与螺母共用对边覆盖参数。
 */
export function visibleFastenerParamKeys(
  partType: FastenerPartType | null,
  headType: FastenerHeadType | null,
): Set<string> | null {
  if (!partType) return null
  if (partType === 'nut') return new Set(['diameter', 'acrossFlats', 'nutHeight'])
  if (partType === 'washer') {
    return new Set(['diameter', 'washerInner', 'washerOuter', 'washerThickness'])
  }
  if (partType === 'setScrew') {
    return new Set(['diameter', 'pitch', 'length', 'radialSegments', 'segmentsPerTurn'])
  }
  const keys = new Set([
    'diameter',
    'pitch',
    'length',
    'threadLength',
    'radialSegments',
    'segmentsPerTurn',
  ])
  if (headType === 'set') keys.delete('threadLength')
  if (headType === 'hex' && partType !== 'stud') keys.add('acrossFlats')
  return keys
}

/**
 * 素材入库前的紧固件参数校验（API 层返回 422）。
 * 直径按项目类型单位换算为 mm 后必须落在 M3–M12；长度必须大于 0。
 */
export function validateFastenerGeometry(
  geometry: FastenerGeometryInput,
  unit: 'm' | 'cm' | 'mm',
): FastenerValidationIssue | null {
  const params = readPlanParams(geometry.params)
  const partType = geometry.partType ?? 'bolt'
  const headType = geometry.headType ?? 'hex'
  const toMm = unit === 'mm' ? 1 : unit === 'cm' ? 10 : 1000
  const diameterMm = params.diameter * toMm
  if (diameterMm < 3 - 0.001 || diameterMm > 12 + 0.001) {
    return {
      field: 'diameter',
      message: `直径必须为 M3–M12（当前 ${Number(diameterMm.toFixed(3))} mm）`,
    }
  }

  const raw = geometry.params
  const positiveValue = (value: number | undefined) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0

  // 螺母高度/垫圈厚度是可选的：缺省时按 ISO 标准值生成，不强制用户填写。
  if (partType !== 'nut' && partType !== 'washer' && !positiveValue(raw.length)) {
    return { field: 'length', message: '长度必须大于 0' }
  }

  if (
    positiveValue(raw.acrossFlats) &&
    (partType === 'nut' || (headType === 'hex' && partType !== 'stud'))
  ) {
    if (raw.acrossFlats! <= params.diameter) {
      return { field: 'acrossFlats', message: '对边必须大于公称直径' }
    }
    if (raw.acrossFlats! > params.diameter * 4) {
      return { field: 'acrossFlats', message: '对边不能超过公称直径的 4 倍' }
    }
  }

  if (partType === 'nut' && positiveValue(raw.nutHeight) && raw.nutHeight! > params.diameter * 3) {
    return { field: 'nutHeight', message: '螺母高度不能超过公称直径的 3 倍' }
  }

  if (partType === 'washer') {
    const standard = standardFor(diameterMm)
    const toUnits = (mm: number) => mm / toMm
    const inner =
      raw.washerInner ?? (standard ? toUnits(standard.washerInner) : params.diameter * 1.05)
    const outer =
      raw.washerOuter ?? (standard ? toUnits(standard.washerOuter) : params.diameter * 2)
    const thickness =
      raw.washerThickness ??
      raw.length ??
      (standard ? toUnits(standard.washerThickness) : params.diameter * 0.2)
    if (inner >= outer) {
      return { field: 'washerInner', message: '垫圈内径必须小于外径' }
    }
    if (inner < params.diameter * 0.9) {
      return { field: 'washerInner', message: '垫圈内径不能小于公称直径的 0.9 倍' }
    }
    if (outer > params.diameter * 5) {
      return { field: 'washerOuter', message: '垫圈外径不能超过公称直径的 5 倍' }
    }
    if (thickness > params.diameter * 2) {
      return { field: 'washerThickness', message: '垫圈厚度不能超过公称直径的 2 倍' }
    }
  }

  if (
    partType !== 'stud' &&
    partType !== 'setScrew' &&
    partType !== 'nut' &&
    partType !== 'washer' &&
    headType !== 'set'
  ) {
    if (params.threadLength > params.length) {
      return { field: 'threadLength', message: '螺纹长度不能大于杆长' }
    }
  }
  return null
}
