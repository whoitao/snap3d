import { TEXTURE_CHANNELS, trapezoidInsets, type MaterialParams } from './content'
import type {
  AssetAnchors,
  AssetBbox,
  AssetGeometry,
  AssetMetrics,
  CompositeGeometry,
  CompositeNode,
  PrimitiveGeometry,
  ProceduralGeometry,
} from './content'
import { fastenerPlanFromGeometry } from './fasteners'
import { estimateTriangles, GEOMETRY_DEFS, geometryEnumFields } from './geometry-registry'
import {
  extrusionProfilePlan,
  involuteGearPlan,
  rackPlan,
  shaftPlan,
  sprocketPlan,
  bearingPlan,
} from './mechanical'

type Vec3 = [number, number, number]
type Quat = [number, number, number, number]

/** 3×3 线性部分（旋转 × 缩放）加平移；列主序与 three 的 Matrix4 一致。 */
interface Affine {
  m: [number, number, number, number, number, number, number, number, number]
  t: Vec3
}

export interface AssetMeta {
  bbox: AssetBbox
  anchors: AssetAnchors
  metrics: AssetMetrics
}

const IDENTITY: Affine = {
  m: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  t: [0, 0, 0],
}

const round6 = (value: number): number => {
  const rounded = Number(value.toFixed(6))
  return Object.is(rounded, -0) ? 0 : rounded
}

const roundVec = (value: Vec3): Vec3 => [round6(value[0]), round6(value[1]), round6(value[2])]

function quaternionMatrix([x, y, z, w]: Quat): [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
] {
  const xx = x * x
  const yy = y * y
  const zz = z * z
  const xy = x * y
  const xz = x * z
  const yz = y * z
  const wx = w * x
  const wy = w * y
  const wz = w * z

  return [
    1 - 2 * (yy + zz),
    2 * (xy - wz),
    2 * (xz + wy),
    2 * (xy + wz),
    1 - 2 * (xx + zz),
    2 * (yz - wx),
    2 * (xz - wy),
    2 * (yz + wx),
    1 - 2 * (xx + yy),
  ]
}

function localMatrix(node: CompositeNode): Affine {
  const transform = node.transform ?? {
    position: [0, 0, 0] as Vec3,
    rotation: [0, 0, 0, 1] as Quat,
    scale: [1, 1, 1] as Vec3,
  }
  const r = quaternionMatrix(transform.rotation)
  const [sx, sy, sz] = transform.scale

  return {
    m: [
      r[0] * sx,
      r[1] * sy,
      r[2] * sz,
      r[3] * sx,
      r[4] * sy,
      r[5] * sz,
      r[6] * sx,
      r[7] * sy,
      r[8] * sz,
    ],
    t: [...transform.position] as Vec3,
  }
}

function multiply(parent: Affine, child: Affine): Affine {
  const a = parent.m
  const b = child.m
  const m: Affine['m'] = [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ]
  const t: Vec3 = [
    a[0] * child.t[0] + a[1] * child.t[1] + a[2] * child.t[2] + parent.t[0],
    a[3] * child.t[0] + a[4] * child.t[1] + a[5] * child.t[2] + parent.t[1],
    a[6] * child.t[0] + a[7] * child.t[1] + a[8] * child.t[2] + parent.t[2],
  ]
  return { m, t }
}

function param(params: Record<string, unknown>, key: string, fallback: number): number {
  const value = params[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/**
 * 局部支撑函数：max d·p（p 属于形状、原点为几何中心，挤出量随 d 线性缩放）。
 * 坐标轴约定与 three 一致：平面位于 XY、圆环绕 Z 轴展开。
 */
function support(geometry: PrimitiveGeometry | ProceduralGeometry, d: Vec3): number {
  if (geometry.kind === 'procedural') return proceduralSupport(geometry, d)
  const p = geometry.params as Record<string, unknown>
  const [dx, dy, dz] = d
  const defaults = GEOMETRY_DEFS[geometry.shape].defaults
  const length = Math.hypot(dx, dy, dz)
  const planar = Math.hypot(dx, dz)

  switch (geometry.shape) {
    case 'box': {
      const hx = param(p, 'width', defaults.width) / 2
      const hy = param(p, 'height', defaults.height) / 2
      const hz = param(p, 'depth', defaults.depth) / 2
      return hx * Math.abs(dx) + hy * Math.abs(dy) + hz * Math.abs(dz)
    }
    case 'roundedBox': {
      // 圆角盒 = 内核长方体 + 半径 r 的球（闵可夫斯基和），支撑函数可直接相加。
      const hx = param(p, 'width', defaults.width) / 2
      const hy = param(p, 'height', defaults.height) / 2
      const hz = param(p, 'depth', defaults.depth) / 2
      const r = Math.min(param(p, 'radius', defaults.radius), hx, hy, hz)
      return (
        Math.max(hx - r, 0) * Math.abs(dx) +
        Math.max(hy - r, 0) * Math.abs(dy) +
        Math.max(hz - r, 0) * Math.abs(dz) +
        r * length
      )
    }
    case 'wedge': {
      const hx = param(p, 'width', defaults.width) / 2
      const hy = param(p, 'height', defaults.height) / 2
      const hz = param(p, 'depth', defaults.depth) / 2
      // 三棱柱顶点：底边 (±hx, -hy)、屋脊 (0, +hy)，沿 Z 挤出。
      return Math.max(hx * dx - hy * dy, -hx * dx - hy * dy, hy * dy) + hz * Math.abs(dz)
    }
    case 'sphere':
      return param(p, 'radius', defaults.radius) * length
    case 'plane': {
      const hx = param(p, 'width', defaults.width) / 2
      const hy = param(p, 'height', defaults.height) / 2
      return hx * Math.abs(dx) + hy * Math.abs(dy)
    }
    case 'cylinder': {
      const r = Math.max(
        Math.abs(param(p, 'radiusTop', defaults.radiusTop)),
        Math.abs(param(p, 'radiusBottom', defaults.radiusBottom)),
      )
      const h = param(p, 'height', defaults.height)
      return (h / 2) * Math.abs(dy) + r * planar
    }
    case 'cone': {
      const r = param(p, 'radius', defaults.radius)
      const h = param(p, 'height', defaults.height)
      const arc = Math.min(360, Math.max(15, param(p, 'arcAngle', defaults.arcAngle ?? 360)))
      // 底面扇形以 +Z 为中心，顶点在 y=+h/2；支撑只需比较顶点与底面弧段。
      const alpha = Math.atan2(dx, dz)
      const half = (arc * Math.PI) / 360
      const clamped = Math.max(-half, Math.min(half, alpha))
      const radial = planar * Math.cos(clamped - alpha)
      return Math.max((h / 2) * dy, -(h / 2) * dy + r * radial)
    }
    case 'capsule': {
      const r = param(p, 'radius', defaults.radius)
      const l = param(p, 'length', defaults.length)
      return (l / 2) * Math.abs(dy) + r * length
    }
    case 'torus': {
      const ring = param(p, 'radius', defaults.radius)
      const tube = param(p, 'tube', defaults.tube)
      return ring * Math.hypot(dx, dy) + tube * length
    }
    case 'trapezoidWall': {
      const w = param(p, 'width', defaults.width)
      const h = param(p, 'height', defaults.height)
      const { left, right } = trapezoidInsets(
        w,
        param(p, 'leftAngle', defaults.leftAngle),
        param(p, 'rightAngle', defaults.rightAngle),
        h,
      )
      const hx = w / 2
      const hy = h / 2
      const hz = param(p, 'depth', defaults.depth) / 2
      // 底边两角 (±hx, -hy)、顶边两角 (-hx+left, +hy)/(hx-right, +hy)，沿 Z 挤出。
      const topLeft = -hx + left
      const topRight = hx - right
      return (
        Math.max(
          hx * dx - hy * dy,
          -hx * dx - hy * dy,
          topLeft * dx + hy * dy,
          topRight * dx + hy * dy,
        ) +
        hz * Math.abs(dz)
      )
    }
    case 'cylinderWall': {
      const radius = param(p, 'radius', defaults.radius)
      const height = param(p, 'height', defaults.height)
      const thickness = param(p, 'thickness', defaults.thickness)
      const arc = Math.min(360, Math.max(15, param(p, 'arcAngle', defaults.arcAngle)))
      // 弧面绕 Y 轴展开：φ = atan2(x, z) 是方向角，弧段只覆盖 [-θ/2, θ/2]。
      const alpha = Math.atan2(dx, dz)
      const half = (arc * Math.PI) / 360
      const clamped = Math.max(-half, Math.min(half, alpha))
      const radial = planar * Math.cos(clamped - alpha)
      const outer = radius + thickness / 2
      const inner = Math.max(0, radius - thickness / 2)
      return (radial >= 0 ? outer * radial : inner * radial) + (height / 2) * Math.abs(dy)
    }
    case 'dome': {
      const radius = param(p, 'radius', defaults.radius)
      const height = param(p, 'height', defaults.height)
      const arc = Math.min(360, Math.max(15, param(p, 'arcAngle', defaults.arcAngle ?? 360)))
      // 扇形只在 [-θ/2, θ/2] 上存在，先把方向角收敛到弧段内。
      const alpha = Math.atan2(dx, dz)
      const half = (arc * Math.PI) / 360
      const clamped = Math.max(-half, Math.min(half, alpha))
      const planarPart = planar * Math.cos(clamped - alpha)
      // 底面在 y=0、顶点在 y=height：向下取底面圆，向上取椭球壳支撑。
      if (dy <= 0) return radius * planarPart
      return Math.hypot(radius * planarPart, height * dy)
    }
  }
}

/** 单节点在世界空间中的 AABB；对旋转做了精确支撑计算，而不是旋转局部包围盒的 8 个角。 */
function proceduralSupport(geometry: ProceduralGeometry, d: Vec3): number {
  const p = geometry.params as Record<string, unknown>
  if (geometry.shape === 'threadedFastener') {
    const plan = fastenerPlanFromGeometry(geometry)
    return (
      plan.dimensions.maxRadius * Math.hypot(d[0], d[2]) +
      (plan.dimensions.totalHeight / 2) * Math.abs(d[1])
    )
  }
  if (geometry.shape === 'involuteGear') {
    const plan = involuteGearPlan(geometry.params)
    return plan.tipRadius * Math.hypot(d[0], d[2]) + (plan.faceWidth / 2) * Math.abs(d[1])
  }
  if (geometry.shape === 'rack') {
    const plan = rackPlan(geometry.params)
    return (
      (plan.length / 2) * Math.abs(d[0]) +
      (plan.height / 2) * Math.abs(d[1]) +
      (plan.faceWidth / 2) * Math.abs(d[2])
    )
  }
  if (geometry.shape === 'sprocket') {
    const plan = sprocketPlan(geometry.params)
    return plan.tipRadius * Math.hypot(d[0], d[2]) + (plan.thickness / 2) * Math.abs(d[1])
  }
  if (geometry.shape === 'shaft') {
    const plan = shaftPlan(geometry.params)
    return (plan.diameter / 2) * Math.hypot(d[0], d[2]) + (plan.length / 2) * Math.abs(d[1])
  }
  if (geometry.shape === 'extrusionProfile') {
    const plan = extrusionProfilePlan(geometry.params, geometry.series)
    return (
      (plan.spec.size / 2) * (Math.abs(d[0]) + Math.abs(d[2])) + (plan.length / 2) * Math.abs(d[1])
    )
  }
  if (geometry.shape === 'bearing') {
    const plan = bearingPlan(geometry.params)
    return plan.outerRadius * Math.hypot(d[0], d[2]) + (plan.width / 2) * Math.abs(d[1])
  }
  if (geometry.shape === 'wall') {
    const width = param(p, 'width', 4)
    const height = param(p, 'height', 3)
    const thickness = param(p, 'thickness', 0.2)
    return (
      (width / 2) * Math.abs(d[0]) +
      (height / 2) * Math.abs(d[1]) +
      (thickness / 2) * Math.abs(d[2])
    )
  }
  const height = param(p, 'height', 1)
  const radiusLike =
    geometry.shape === 'hyperbolicParaboloid'
      ? Math.max(param(p, 'width', 1), param(p, 'depth', 1)) / 2
      : param(p, 'radius', 0.5)
  return radiusLike * Math.hypot(d[0], d[2]) + (height / 2) * Math.abs(d[1])
}

function expandByGeometry(
  box: { min: Vec3; max: Vec3 } | null,
  geometry: PrimitiveGeometry | ProceduralGeometry,
  world: Affine,
): { min: Vec3; max: Vec3 } {
  const axes: Vec3[] = [
    [world.m[0], world.m[1], world.m[2]],
    [world.m[3], world.m[4], world.m[5]],
    [world.m[6], world.m[7], world.m[8]],
  ]

  const next = box ?? {
    min: [Infinity, Infinity, Infinity] as Vec3,
    max: [-Infinity, -Infinity, -Infinity] as Vec3,
  }

  for (let axis = 0; axis < 3; axis += 1) {
    const row = axes[axis]!
    const max = support(geometry, row)
    const min = -support(geometry, [-row[0], -row[1], -row[2]])
    next.max[axis] = Math.max(next.max[axis]!, round6(world.t[axis]! + max))
    next.min[axis] = Math.min(next.min[axis]!, round6(world.t[axis]! + min))
  }

  return next
}

function toBbox(box: { min: Vec3; max: Vec3 } | null): AssetBbox {
  if (!box) {
    return {
      min: [0, 0, 0],
      max: [0, 0, 0],
      size: [0, 0, 0],
      center: [0, 0, 0],
    }
  }

  const min = roundVec(box.min)
  const max = roundVec(box.max)
  const size: Vec3 = [round6(max[0] - min[0]), round6(max[1] - min[1]), round6(max[2] - min[2])]
  const center: Vec3 = [
    round6((min[0] + max[0]) / 2),
    round6((min[1] + max[1]) / 2),
    round6((min[2] + max[2]) / 2),
  ]
  return { min, max, size, center }
}

function anchorsFor({ min, max, center }: AssetBbox): AssetAnchors {
  return {
    center,
    ground: [center[0], min[1], center[2]],
    top: [center[0], max[1], center[2]],
    front: [center[0], center[1], max[2]],
    back: [center[0], center[1], min[2]],
    left: [min[0], center[1], center[2]],
    right: [max[0], center[1], center[2]],
  }
}

/**
 * B2 紧固件补充锚点：head / tip / axis。
 * - head：螺栓/螺钉取头中心，螺母/垫圈/螺柱取顶面中心；
 * - tip：杆端 / 底面中心；
 * - axis：零件轴向（+Y）。schema 为 record，允许固定键之外的挂点。
 */
function fastenerAnchors(geometry: ProceduralGeometry, bbox: AssetBbox): AssetAnchors | null {
  if (geometry.shape !== 'threadedFastener') return null
  const plan = fastenerPlanFromGeometry(geometry)
  const { center, min, max } = bbox
  const isHeaded =
    (geometry.partType === 'bolt' || geometry.partType === 'screw') && geometry.headType !== 'set'
  const headY = isHeaded ? max[1] - plan.dimensions.headHeight / 2 : max[1]
  return {
    head: roundVec([center[0], headY, center[2]]),
    tip: roundVec([center[0], min[1], center[2]]),
    axis: [0, 1, 0],
  } as AssetAnchors
}

function materialTextures(material: MaterialParams): string[] {
  const paths: string[] = []
  for (const channel of TEXTURE_CHANNELS) {
    const value = material[channel]
    if (typeof value === 'string' && value.length > 0) paths.push(value)
  }
  return paths
}

function worldMatrices(nodes: CompositeNode[]): Map<string, Affine> {
  const locals = new Map(nodes.map((node) => [node.id, localMatrix(node)]))
  const world = new Map<string, Affine>()

  const resolve = (node: CompositeNode, visited: Set<string>): Affine => {
    const cached = world.get(node.id)
    if (cached) return cached
    if (visited.has(node.id)) return locals.get(node.id) ?? IDENTITY
    visited.add(node.id)

    const local = locals.get(node.id) ?? IDENTITY
    const parent = node.parentId ? nodes.find((item) => item.id === node.parentId) : undefined
    const result = parent ? multiply(resolve(parent, visited), local) : local
    world.set(node.id, result)
    return result
  }

  for (const node of nodes) resolve(node, new Set())
  return world
}

function compositeMaterials(
  geometry: CompositeGeometry,
  fallback: MaterialParams | null | undefined,
): { materials: number; textures: number } {
  const snapshots = new Map<string, MaterialParams>()
  let fallbackUsed = false

  for (const node of geometry.nodes) {
    if (node.type !== 'mesh') continue
    if (node.material) {
      // 内嵌材质带可选的展示名，去重只看参数本身。
      const params = Object.fromEntries(
        Object.entries(node.material).filter(([key]) => key !== 'name'),
      ) as MaterialParams
      snapshots.set(JSON.stringify(params), params)
    } else if (fallback) {
      fallbackUsed = true
    }
  }

  if (fallbackUsed && fallback) snapshots.set(JSON.stringify(fallback), fallback)

  const textures = new Set<string>()
  for (const params of snapshots.values()) {
    for (const path of materialTextures(params)) textures.add(path)
  }

  return { materials: snapshots.size, textures: textures.size }
}

/**
 * C2：素材入库时的纯函数指标计算，不依赖 three。
 *
 * - bbox 与 three `Box3.setFromObject` 的口径一致：逐网格把形状按节点世界矩阵变换后求 AABB；
 *   球体/圆柱/圆锥/胶囊/圆环用解析支撑函数，旋转后仍是精确包围盒而不是旋转 8 角点的过估。
 * - anchors 是相对素材原点的局部坐标；根节点按导出约定已归零。
 * - metrics 的材质与贴图按参数去重，与编辑器实例化时的材质快照合并规则一致。
 */
export interface AssetModelMetrics {
  triangleCount: number
  bbox?: AssetBbox
}

function worldPoint(world: Affine, point: Vec3): Vec3 {
  return [
    world.m[0] * point[0] + world.m[1] * point[1] + world.m[2] * point[2] + world.t[0],
    world.m[3] * point[0] + world.m[4] * point[1] + world.m[5] * point[2] + world.t[1],
    world.m[6] * point[0] + world.m[7] * point[1] + world.m[8] * point[2] + world.t[2],
  ]
}

/** 把模型 manifest 的局部 bbox 变换到世界空间（8 个角点）。 */
function transformBox(box: AssetBbox, world: Affine): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (const x of [box.min[0], box.max[0]]) {
    for (const y of [box.min[1], box.max[1]]) {
      for (const z of [box.min[2], box.max[2]]) {
        const point = worldPoint(world, [x, y, z])
        for (let axis = 0; axis < 3; axis += 1) {
          min[axis] = Math.min(min[axis]!, point[axis]!)
          max[axis] = Math.max(max[axis]!, point[axis]!)
        }
      }
    }
  }
  return { min: roundVec(min), max: roundVec(max) }
}

function unionBox(
  box: { min: Vec3; max: Vec3 } | null,
  next: { min: Vec3; max: Vec3 },
): { min: Vec3; max: Vec3 } {
  if (!box) return next
  return {
    min: [
      Math.min(box.min[0], next.min[0]),
      Math.min(box.min[1], next.min[1]),
      Math.min(box.min[2], next.min[2]),
    ],
    max: [
      Math.max(box.max[0], next.max[0]),
      Math.max(box.max[1], next.max[1]),
      Math.max(box.max[2], next.max[2]),
    ],
  }
}

export function computeAssetMetrics(
  geometry: AssetGeometry,
  material?: MaterialParams | null,
  modelCatalog?: ReadonlyMap<string, AssetModelMetrics>,
): AssetMeta {
  if (geometry.kind === 'primitive' || geometry.kind === 'procedural') {
    const box = expandByGeometry(null, geometry, IDENTITY)
    const bbox = toBbox(box)
    const estimate = estimateTriangles(
      geometry.shape,
      geometry.params as Record<string, unknown>,
      geometryEnumFields(geometry),
    )
    const textures = material ? new Set(materialTextures(material)) : new Set<string>()
    const anchors =
      geometry.kind === 'procedural'
        ? { ...anchorsFor(bbox), ...(fastenerAnchors(geometry, bbox) ?? {}) }
        : anchorsFor(bbox)

    return {
      bbox,
      anchors,
      metrics: {
        nodes: 1,
        groups: 0,
        meshes: 1,
        triangles: estimate.triangles,
        materials: material ? 1 : 0,
        textures: textures.size,
      },
    }
  }

  const world = worldMatrices(geometry.nodes)
  let box: { min: Vec3; max: Vec3 } | null = null
  let groups = 0
  let meshes = 0
  let triangles = 0
  let pendingModels = 0

  for (const node of geometry.nodes) {
    if (node.type === 'group') {
      groups += 1
      continue
    }

    meshes += 1
    if (!node.geometry) continue
    if (node.geometry.kind === 'model') {
      const info = modelCatalog?.get(node.geometry.modelId)
      if (info) {
        triangles += info.triangleCount
        if (info.bbox) box = unionBox(box, transformBox(info.bbox, world.get(node.id) ?? IDENTITY))
      } else {
        pendingModels += 1
      }
      continue
    }
    triangles += estimateTriangles(
      node.geometry.shape,
      node.geometry.params as Record<string, unknown>,
      geometryEnumFields(node.geometry),
    ).triangles
    box = expandByGeometry(box, node.geometry, world.get(node.id) ?? IDENTITY)
  }

  const bbox = toBbox(box)
  const materialStats = compositeMaterials(geometry, material)

  return {
    bbox,
    anchors: anchorsFor(bbox),
    metrics: {
      nodes: geometry.nodes.length,
      groups,
      meshes,
      triangles,
      materials: materialStats.materials,
      textures: materialStats.textures,
      pendingModels,
    },
  }
}
