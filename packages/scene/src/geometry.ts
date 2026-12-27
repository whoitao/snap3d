import {
  GEOMETRY_DEFS,
  getGeometryDefinition,
  isCustomGeometry,
  isPrimitiveGeometryDefinition,
  trapezoidInsets,
  wallOpeningHeight,
  type CustomGeometry,
  type EditableGeometry,
  type GeometryConstructorName,
  type PrimitiveGeometry,
  type PrimitiveGeometryDefinition,
  type PrimitiveShape,
  type TrapezoidWallProfile,
  type WallOpening,
} from '@snap3d/shared'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three-stdlib'

import { buildSweepGeometry } from './geometry/sweep'
import { createDomeGeometry } from './geometry/dome'
import { addOpeningHole, buildCylinderWallGeometry, createUvGenerator } from './geometry/wall'
import { createProceduralGeometryObject, type ProceduralGeometryOptions } from './procedural'

/**
 * 三棱柱（山墙/坡屋顶）：横截面为直角三角形，竖直面在 -X 侧，
 * 斜面从 +X 底部升到 -X 顶部，沿 Z 挤出；几何中心在包围盒中心。
 *
 * 带洞口时改为「三角轮廓 + 洞口 hole」一次挤出，洞沿 Z 贯通，
 * 与墙体共用同一套 hole 采样，保证洞形一致。
 */
function createWedgeGeometry(
  width: number,
  height: number,
  depth: number,
  uvRotation = 0,
  openings: readonly WallOpening[] = [],
): THREE.BufferGeometry {
  if (openings.length > 0) {
    const pierced = createPiercedWedgeGeometry(width, height, depth, uvRotation, openings)
    if (pierced) return pierced
  }
  return createSolidWedgeGeometry(width, height, depth, uvRotation)
}

/** 拱形洞口的采样段数：与墙体默认值一致。 */
const WEDGE_ARCH_SEGMENTS = 16

/** 梯形墙轮廓在 x 处的可用高度（x 为距左端距离，左右斜边按各自倾角收窄）。 */
function trapezoidCeilingAt(x: number, profile: TrapezoidWallProfile): number {
  const { width, height } = profile
  if (!(height > 0) || x < 0 || x > width) return 0
  const { left, right } = trapezoidInsets(width, profile.leftAngle, profile.rightAngle, height)
  const fromLeft = left > 1e-9 ? (x * height) / left : height
  const fromRight = right > 1e-9 ? ((width - x) * height) / right : height
  return Math.max(0, Math.min(height, fromLeft, fromRight))
}

/** 洞口相对梯形墙轮廓的可用尺寸；越界/门洞直接返回 null，避免自交轮廓。 */
function trapezoidHoleBox(
  opening: WallOpening,
  profile: TrapezoidWallProfile,
): { left: number; bottom: number; width: number; height: number } | null {
  if (opening.kind === 'door') return null
  const openingWidth = opening.width
  const openingHeight = wallOpeningHeight(opening)
  if (!(openingWidth > 0) || !(openingHeight > 0)) return null
  const left = opening.x - openingWidth / 2
  const right = opening.x + openingWidth / 2
  const bottom = opening.y
  const top = bottom + openingHeight
  if (left <= 1e-6 || right >= profile.width - 1e-6) return null
  if (bottom <= 1e-6 || top >= profile.height - 1e-6) return null
  const ceiling = Math.min(
    trapezoidCeilingAt(left, profile),
    trapezoidCeilingAt(opening.x, profile),
    trapezoidCeilingAt(right, profile),
  )
  if (top > ceiling) return null
  return { left, bottom, width: openingWidth, height: openingHeight }
}

/**
 * 梯形墙：底宽 width、左右斜边与底边夹角、高 height，沿 Z 挤出 depth。
 * 90° 为垂直墙，小于 90° 向内收窄，大于 90° 顶边外扩。
 * 洞口沿厚度方向贯通，与墙体/三角墙共用同一套 hole 采样。
 */
function createTrapezoidWallGeometry(
  width: number,
  leftAngle: number,
  rightAngle: number,
  height: number,
  depth: number,
  uvRotation = 0,
  openings: readonly WallOpening[] = [],
): THREE.BufferGeometry {
  const halfWidth = width / 2
  const halfHeight = height / 2
  const profile: TrapezoidWallProfile = { width, leftAngle, rightAngle, height }
  const { left, right } = trapezoidInsets(width, leftAngle, rightAngle, height)

  const outline = new THREE.Shape()
  outline.moveTo(-halfWidth, -halfHeight)
  outline.lineTo(halfWidth, -halfHeight)
  outline.lineTo(halfWidth - right, halfHeight)
  outline.lineTo(-halfWidth + left, halfHeight)
  outline.closePath()

  for (const opening of openings) {
    const box = trapezoidHoleBox(opening, profile)
    if (!box) continue
    addOpeningHole(
      outline,
      { shape: opening.shape, ...box },
      -halfWidth,
      -halfHeight,
      WEDGE_ARCH_SEGMENTS,
    )
  }

  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 1,
    UVGenerator: createUvGenerator(width, height, depth),
  })
  geometry.translate(0, 0, -depth / 2)
  applyUvRotation(geometry, uvRotation)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/** 三角墙轮廓在 x 处的可用高度（x 为距左端距离，顶点在 width/2）。 */
function wedgeCeilingAt(x: number, width: number, height: number): number {
  const halfWidth = width / 2
  if (!(halfWidth > 0)) return 0
  const ratio = x <= halfWidth ? x / halfWidth : (width - x) / halfWidth
  return Math.max(0, Math.min(1, ratio)) * height
}

/** 洞口相对三角墙轮廓的可用尺寸；越界/门洞直接返回 null，避免自交轮廓。 */
function wedgeHoleBox(
  opening: WallOpening,
  width: number,
  height: number,
): { left: number; bottom: number; width: number; height: number } | null {
  if (opening.kind === 'door') return null
  const openingWidth = opening.width
  const openingHeight = wallOpeningHeight(opening)
  if (!(openingWidth > 0) || !(openingHeight > 0)) return null
  const left = opening.x - openingWidth / 2
  const right = opening.x + openingWidth / 2
  const bottom = opening.y
  const top = bottom + openingHeight
  if (left <= 1e-6 || right >= width - 1e-6) return null
  if (bottom <= 1e-6 || top >= height - 1e-6) return null
  // 三角形斜面：左右边缘与中点的可用高度都要容得下洞口顶部
  const ceiling = Math.min(
    wedgeCeilingAt(left, width, height),
    wedgeCeilingAt(opening.x, width, height),
    wedgeCeilingAt(right, width, height),
  )
  if (top > ceiling) return null
  return { left, bottom, width: openingWidth, height: openingHeight }
}

function createPiercedWedgeGeometry(
  width: number,
  height: number,
  depth: number,
  uvRotation: number,
  openings: readonly WallOpening[],
): THREE.BufferGeometry | null {
  const halfWidth = width / 2
  const halfHeight = height / 2

  const holes = openings
    .map((opening) => ({ opening, box: wedgeHoleBox(opening, width, height) }))
    .filter((entry): entry is { opening: WallOpening; box: NonNullable<typeof entry.box> } =>
      Boolean(entry.box),
    )
  if (holes.length === 0) return null

  const outline = new THREE.Shape()
  outline.moveTo(-halfWidth, -halfHeight)
  outline.lineTo(halfWidth, -halfHeight)
  outline.lineTo(0, halfHeight)
  outline.closePath()

  for (const { opening, box } of holes) {
    addOpeningHole(
      outline,
      { shape: opening.shape, ...box },
      -halfWidth,
      -halfHeight,
      WEDGE_ARCH_SEGMENTS,
    )
  }

  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 1,
    UVGenerator: createUvGenerator(width, height, depth),
  })
  geometry.translate(0, 0, -depth / 2)
  applyUvRotation(geometry, uvRotation)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function applyUvRotation(geometry: THREE.BufferGeometry, uvRotation: number): void {
  if (!uvRotation) return
  const uv = geometry.attributes.uv
  if (!uv) return
  const theta = (uvRotation * Math.PI) / 180
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  for (let index = 0; index < uv.count; index += 1) {
    const du = uv.getX(index) - 0.5
    const dv = uv.getY(index) - 0.5
    uv.setXY(index, 0.5 + du * cos - dv * sin, 0.5 + du * sin + dv * cos)
  }
  uv.needsUpdate = true
}

function createSolidWedgeGeometry(
  width: number,
  height: number,
  depth: number,
  uvRotation = 0,
): THREE.BufferGeometry {
  const hw = width / 2
  const hh = height / 2
  const hd = depth / 2

  const positions: number[] = []
  const uvs: number[] = []

  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d)
    uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1)
  }

  const triangle = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c)
    uvs.push(0, 0, 1, 0, 0.5, 1)
  }

  // 底面（法线 -Y）
  quad([hw, -hh, hd], [-hw, -hh, hd], [-hw, -hh, -hd], [hw, -hh, -hd])
  // 左坡面（法线 -X/+Y）
  quad([-hw, -hh, hd], [0, hh, hd], [0, hh, -hd], [-hw, -hh, -hd])
  // 右坡面（法线 +X/+Y）
  quad([hw, -hh, hd], [hw, -hh, -hd], [0, hh, -hd], [0, hh, hd])
  // 后三角端面（-Z）
  triangle([-hw, -hh, -hd], [0, hh, -hd], [hw, -hh, -hd])
  // 前三角端面（+Z）
  triangle([-hw, -hh, hd], [hw, -hh, hd], [0, hh, hd])

  if (uvRotation) {
    const theta = (uvRotation * Math.PI) / 180
    const cos = Math.cos(theta)
    const sin = Math.sin(theta)
    for (let i = 0; i < uvs.length; i += 2) {
      const du = uvs[i] - 0.5
      const dv = uvs[i + 1] - 0.5
      uvs[i] = 0.5 + du * cos - dv * sin
      uvs[i + 1] = 0.5 + du * sin + dv * cos
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 圆锥：完整 360° 直接使用 Three.js 原生几何；扇形圆锥以 +Z 为中心，
 * 在原生侧面与底扇形之外补两个径向三角剖面，避免剖切处露出内部。
 */
function createConeGeometry(
  radius: number,
  height: number,
  radialSegments: number,
  arcAngle = 360,
): THREE.BufferGeometry {
  const segments = Math.max(3, Math.min(128, Math.floor(radialSegments)))
  const angle = Math.min(360, Math.max(15, arcAngle))
  const arc = (angle * Math.PI) / 180
  const geometry = new THREE.ConeGeometry(radius, height, segments, 1, false, -arc / 2, arc)
  if (angle >= 360) return geometry

  const positions = Array.from(geometry.getAttribute('position').array)
  const uvs = Array.from(geometry.getAttribute('uv').array)
  const indices = geometry.index ? Array.from(geometry.index.array) : []
  const bottom = -height / 2

  for (const cap of [
    { phi: -arc / 2, flip: false },
    { phi: arc / 2, flip: true },
  ]) {
    const center: [number, number, number] = [0, bottom, 0]
    const rim: [number, number, number] = [
      radius * Math.sin(cap.phi),
      bottom,
      radius * Math.cos(cap.phi),
    ]
    const apex: [number, number, number] = [0, height / 2, 0]
    const points = cap.flip ? [center, apex, rim] : [center, rim, apex]
    const base = positions.length / 3
    for (const [index, point] of points.entries()) {
      positions.push(...point)
      const uv = [
        [0, 0],
        [1, 0],
        [0.5, 1],
      ][index]!
      uvs.push(...uv)
    }
    indices.push(base, base + 1, base + 2)
  }

  const capped = new THREE.BufferGeometry()
  capped.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  capped.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  capped.setIndex(indices)
  capped.computeVertexNormals()
  capped.computeBoundingBox()
  capped.computeBoundingSphere()
  geometry.dispose()
  return capped
}

/**
 * three 构造表：与 shared 注册表的 `constructor` 字段一一对应。
 * 新增形状时，shared 定义会改变 GeometryConstructorName 联合，
 * 这里漏补会直接 tsc 报错。
 */
const GEOMETRY_CONSTRUCTORS: Record<
  GeometryConstructorName,
  (args: number[]) => THREE.BufferGeometry
> = {
  BoxGeometry: (args) => new THREE.BoxGeometry(args[0], args[1], args[2]),
  WedgeGeometry: (args) => createWedgeGeometry(args[0], args[1], args[2], args[3]),
  SphereGeometry: (args) => new THREE.SphereGeometry(args[0], args[1], args[2]),
  CylinderGeometry: (args) => new THREE.CylinderGeometry(args[0], args[1], args[2], args[3]),
  ConeGeometry: (args) => createConeGeometry(args[0], args[1], args[2], args[3]),
  TorusGeometry: (args) => new THREE.TorusGeometry(args[0], args[1], args[2], args[3]),
  PlaneGeometry: (args) => new THREE.PlaneGeometry(args[0], args[1]),
  CapsuleGeometry: (args) => new THREE.CapsuleGeometry(args[0], args[1], args[2], args[3]),
  RoundedBoxGeometry: (args) => new RoundedBoxGeometry(args[0], args[1], args[2], args[3], args[4]),
  TrapezoidWallGeometry: (args) =>
    createTrapezoidWallGeometry(args[0], args[1], args[2], args[3], args[4], args[5]),
  CylinderWallGeometry: (args) =>
    buildCylinderWallGeometry({
      kind: 'primitive',
      shape: 'cylinderWall',
      params: {
        radius: args[0]!,
        height: args[1]!,
        thickness: args[2]!,
        arcAngle: args[3]!,
        archSegments: args[4] ?? 16,
      },
      openings: [],
    }),
  DomeGeometry: (args) => createDomeGeometry(args[0], args[1], args[2], args[3], args[4], args[5]),
}

export interface GeometryRegistryEntry extends PrimitiveGeometryDefinition {
  create: (params: Readonly<Record<string, number>>) => THREE.BufferGeometry
}

function withCreate(definition: PrimitiveGeometryDefinition): GeometryRegistryEntry {
  return {
    ...definition,
    create: (params) => {
      const spec = definition.geometryArgs(params)
      return GEOMETRY_CONSTRUCTORS[spec.constructor](spec.args)
    },
  }
}

/** scene 侧合并注册表：shared 元数据 + three 创建函数。 */
export const GEOMETRY_REGISTRY: Record<PrimitiveShape, GeometryRegistryEntry> = {
  box: withCreate(GEOMETRY_DEFS.box),
  wedge: withCreate(GEOMETRY_DEFS.wedge),
  sphere: withCreate(GEOMETRY_DEFS.sphere),
  cylinder: withCreate(GEOMETRY_DEFS.cylinder),
  cone: withCreate(GEOMETRY_DEFS.cone),
  torus: withCreate(GEOMETRY_DEFS.torus),
  plane: withCreate(GEOMETRY_DEFS.plane),
  capsule: withCreate(GEOMETRY_DEFS.capsule),
  roundedBox: withCreate(GEOMETRY_DEFS.roundedBox),
  trapezoidWall: withCreate(GEOMETRY_DEFS.trapezoidWall),
  cylinderWall: withCreate(GEOMETRY_DEFS.cylinderWall),
  dome: withCreate(GEOMETRY_DEFS.dome),
}

/** 由 primitive 几何描述创建 BufferGeometry；未知形状抛错（不静默降级）。 */
export function createPrimitiveGeometryObject(geometry: PrimitiveGeometry): THREE.BufferGeometry {
  const definition = getGeometryDefinition(geometry.shape)
  if (!isPrimitiveGeometryDefinition(definition)) {
    throw new Error(`未注册的几何形状: ${(geometry as { shape: string }).shape}`)
  }
  // 三角墙带洞口时不能用固定构造表：需要按轮廓+hole 重新挤出。
  if (geometry.shape === 'wedge' && (geometry.openings?.length ?? 0) > 0) {
    const params = geometry.params
    return createWedgeGeometry(
      params.width,
      params.height,
      params.depth,
      params.uvRotation ?? 0,
      geometry.openings,
    )
  }
  // 梯形墙同理：洞口要写进轮廓 hole，构造表只带参数。
  if (geometry.shape === 'trapezoidWall' && (geometry.openings?.length ?? 0) > 0) {
    const params = geometry.params
    return createTrapezoidWallGeometry(
      params.width,
      params.leftAngle,
      params.rightAngle,
      params.height,
      params.depth,
      params.uvRotation ?? 0,
      geometry.openings,
    )
  }
  // 圆柱墙：始终先展开成平面墙再弯到圆周，洞口随平面墙一起贯通。
  if (geometry.shape === 'cylinderWall') {
    return buildCylinderWallGeometry(geometry)
  }
  const spec = definition.geometryArgs(geometry.params as Record<string, number>)
  return GEOMETRY_CONSTRUCTORS[spec.constructor](spec.args)
}

/**
 * v3 几何统一入口：primitive 走 three 构造表，procedural 走纯函数 builder。
 * 分享、缩略图、GLB 与编辑器画布都必须经过这里，避免三端形体不一致。
 */
/** M3：custom 几何是编辑器保存的 baked 结果，直接还原 BufferGeometry。 */
export function createCustomGeometryObject(geometry: CustomGeometry): THREE.BufferGeometry {
  const result = new THREE.BufferGeometry()
  result.setAttribute('position', new THREE.Float32BufferAttribute(geometry.positions, 3))
  if (geometry.uvs) result.setAttribute('uv', new THREE.Float32BufferAttribute(geometry.uvs, 2))
  if (geometry.normals) {
    result.setAttribute('normal', new THREE.Float32BufferAttribute(geometry.normals, 3))
  }
  result.setIndex(new THREE.Uint32BufferAttribute(geometry.indices, 1))
  if (!geometry.normals) result.computeVertexNormals()
  result.computeBoundingBox()
  result.computeBoundingSphere()
  return result
}

export function createGeometryObject(
  geometry: EditableGeometry | CustomGeometry,
  options: ProceduralGeometryOptions = {},
): THREE.BufferGeometry {
  if (isCustomGeometry(geometry)) {
    return createCustomGeometryObject(geometry)
  }
  if (geometry.kind === 'procedural') {
    return createProceduralGeometryObject(geometry, options)
  }
  if (geometry.kind === 'sweep') {
    return buildSweepGeometry(geometry)
  }
  return createPrimitiveGeometryObject(geometry)
}
