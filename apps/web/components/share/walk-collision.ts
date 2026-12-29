import {
  cylinderWallSegments,
  isCylinderWallGeometry,
  isWallGeometry,
  type CylinderWallGeometry,
  type WallGeometry,
} from '@snap3d/shared'
import {
  acquireCachedGeometry,
  collectBooleanOperandIds,
  geometryCacheKey,
  isModelGeometry,
  releaseCachedGeometry,
  type Scene,
  type SceneNode,
  type SceneV3,
} from '@snap3d/scene'
import * as THREE from 'three'

/**
 * 分享页漫游碰撞：从已发布场景自动推导轴对齐碰撞盒，
 * 用「水平圆 + 竖直身体带」做墙体/家具阻挡，脚下高度来自盒顶面。
 */

export const WALK_EYE_HEIGHT = 1.6
export const WALK_PLAYER_RADIUS = 0.24
/** 低于该高度的坎直接跨过；台阶/门槛靠地面高度抬升。 */
export const WALK_STEP_HEIGHT = 0.3
/** 单次位移切分上限，避免低帧率穿过薄墙。 */
const WALK_MAX_SUBSTEP = 0.08
/** 场景外包围盒留白，防止走进无碰撞体的空区。 */
const WALK_BOUNDS_MARGIN = 0.5
const EPSILON = 1e-4

export interface WalkBox {
  min: readonly [number, number, number]
  max: readonly [number, number, number]
  /** 来源网格节点；门扇等可开关构件开启后按 id 忽略。 */
  nodeId?: string
}

export interface WalkBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface WalkWorld {
  boxes: WalkBox[]
  bounds: WalkBounds | null
}

export type WalkModelBoxes = ReadonlyMap<string, THREE.Box3>

export function modelBoxKey(modelId: string, meshKey: string): string {
  return `${modelId}\u0000${meshKey}`
}

function composeMatrix(node: SceneNode): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(node.transform.position as number[]),
    new THREE.Quaternion().fromArray(node.transform.rotation as number[]),
    new THREE.Vector3().fromArray(node.transform.scale as number[]),
  )
}

/**
 * 单个网格在世界矩阵前的局部包围盒。
 * primitive/procedural 走几何缓存，GLB 模型由调用方提供 mesh 包围盒。
 */
export function meshLocalBox(
  node: Extract<SceneNode, { type: 'mesh' }>,
  modelBoxes?: WalkModelBoxes,
): THREE.Box3 | null {
  const geometry = node.geometry
  if (isModelGeometry(geometry)) {
    return modelBoxes?.get(modelBoxKey(geometry.modelId, geometry.meshKey))?.clone() ?? null
  }
  const entry = acquireCachedGeometry(geometry)
  try {
    if (!entry.geometry.boundingBox) entry.geometry.computeBoundingBox()
    return entry.geometry.boundingBox?.clone() ?? null
  } finally {
    releaseCachedGeometry(entry)
  }
}

/**
 * 墙体的本地碰撞盒：落地门洞要切成左右墙垛 + 门上方过梁，
 * 门洞区域才可穿行；窗洞仍按整面墙阻挡。
 * 返回的是墙几何局部坐标（中心在几何中心）。
 */
export function wallCollisionLocalBoxes(geometry: WallGeometry): THREE.Box3[] {
  const width = geometry.params.width
  const height = geometry.params.height
  const thickness = geometry.params.thickness
  if (!(width > 0) || !(height > 0) || !(thickness > 0)) return []

  const halfWidth = width / 2
  const halfHeight = height / 2
  const halfThickness = thickness / 2
  const epsilon = 1e-4

  const doors = geometry.openings
    .filter((opening) => {
      if (opening.kind !== 'door' || Math.abs(opening.y) > epsilon) return false
      if (!(opening.width > 0) || !(opening.height > 0)) return false
      if (opening.y + opening.height > height + epsilon) return false
      const left = opening.x - opening.width / 2
      const right = opening.x + opening.width / 2
      return left > epsilon && right < width - epsilon
    })
    .map((opening) => ({
      left: opening.x - opening.width / 2 - halfWidth,
      right: opening.x + opening.width / 2 - halfWidth,
      top: opening.y + opening.height - halfHeight,
    }))
    .sort((a, b) => a.left - b.left)

  const solid = (minX: number, maxX: number, minY: number, maxY: number): THREE.Box3 =>
    new THREE.Box3(
      new THREE.Vector3(minX, minY, -halfThickness),
      new THREE.Vector3(maxX, maxY, halfThickness),
    )

  const boxes: THREE.Box3[] = []
  let cursor = -halfWidth
  for (const door of doors) {
    if (door.left <= cursor + epsilon) continue
    if (door.right >= halfWidth - epsilon) break
    if (door.left > cursor + epsilon) {
      boxes.push(solid(cursor, door.left, -halfHeight, halfHeight))
    }
    if (door.top < halfHeight - epsilon) {
      boxes.push(solid(door.left, door.right, door.top, halfHeight))
    }
    cursor = door.right
  }
  if (cursor < halfWidth - epsilon) {
    boxes.push(solid(cursor, halfWidth, -halfHeight, halfHeight))
  }
  return boxes
}

/** 环带扇区（inner..outer、角度 from..to）在 XZ 上的轴对齐包围盒。 */
function cylinderSectorBox(
  from: number,
  to: number,
  inner: number,
  outer: number,
  minY: number,
  maxY: number,
): THREE.Box3 {
  const angles = [from, to]
  // 扇区跨过 0/±90/180/270° 时，轴向极值落在中间角度而非端点。
  for (let quarter = -Math.PI * 2; quarter <= Math.PI * 2; quarter += Math.PI / 2) {
    if (quarter > from && quarter < to) angles.push(quarter)
  }
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const angle of angles) {
    for (const ring of [inner, outer]) {
      const x = ring * Math.sin(angle)
      const z = ring * Math.cos(angle)
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
  }
  return new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ))
}

/**
 * 圆柱墙（弧形墙）的本地碰撞盒：按弧长切片，只保留墙体厚度那一圈环带，
 * 因此弧形墙围出来的内部空间可以走进去，而不是被整块 AABB 填实。
 * 洞口规则沿用矩形墙：窗洞仍按整面阻挡，落地门洞在弧长上切开，
 * 通高门洞整段通行，未通高只保留门上方过梁。
 */
export function cylinderWallCollisionLocalBoxes(geometry: CylinderWallGeometry): THREE.Box3[] {
  const radius = geometry.params.radius
  const height = geometry.params.height
  const thickness = geometry.params.thickness
  if (!(radius > 0) || !(height > 0) || !(thickness > 0)) return []

  const angle = Math.min(360, Math.max(15, geometry.params.arcAngle))
  const total = (angle * Math.PI) / 180
  // 与 bendToCylinder 保持一致：整圆留一道极窄缝隙。
  const arc = Math.min(total, Math.PI * 2 - 0.0005)
  const arcLength = radius * total
  const halfHeight = height / 2
  const inner = Math.max(0, radius - thickness / 2)
  const outer = radius + thickness / 2
  const epsilon = 1e-4

  // 展开平面 x ∈ [-arcLength/2, arcLength/2] 与角度互转，公式同几何弯曲。
  const phiOf = (flatX: number) => (flatX / radius) * (arc / total)
  const toFlat = (x: number) => x - arcLength / 2

  const doors = geometry.openings
    .filter((opening) => {
      if (opening.kind !== 'door' || Math.abs(opening.y) > epsilon) return false
      if (!(opening.width > 0) || !(opening.height > 0)) return false
      if (opening.y + opening.height > height + epsilon) return false
      const left = opening.x - opening.width / 2
      const right = opening.x + opening.width / 2
      return left > epsilon && right < arcLength - epsilon
    })
    .map((opening) => ({
      start: phiOf(toFlat(opening.x - opening.width / 2)),
      end: phiOf(toFlat(opening.x + opening.width / 2)),
      top: opening.height - halfHeight,
    }))
    .sort((a, b) => a.start - b.start)

  const startAngle = -arc / 2
  const endAngle = arc / 2
  const cuts = [startAngle, endAngle]
  for (const door of doors) {
    cuts.push(Math.max(startAngle, door.start), Math.min(endAngle, door.end))
  }
  cuts.sort((a, b) => a - b)

  const slices = cylinderWallSegments(angle)
  const boxes: THREE.Box3[] = []
  for (let index = 0; index < cuts.length - 1; index += 1) {
    const from = cuts[index]!
    const to = cuts[index + 1]!
    if (to - from <= epsilon) continue
    const covered = doors.find((door) => door.start <= from + epsilon && door.end >= to - epsilon)
    let minY = -halfHeight
    if (covered) {
      if (covered.top >= halfHeight - epsilon) continue
      minY = covered.top
    }
    const step = (to - from) / slices
    for (let slice = 0; slice < slices; slice += 1) {
      const sliceFrom = from + step * slice
      const sliceTo = slice === slices - 1 ? to : from + step * (slice + 1)
      boxes.push(cylinderSectorBox(sliceFrom, sliceTo, inner, outer, minY, halfHeight))
    }
  }
  return boxes
}

/**
 * 把场景树展开成世界包围盒。
 * - 组/网格层级在这里烘焙，隐藏节点（含父级隐藏）整体跳过；
 * - primitive/procedural 走几何缓存取包围盒，GLB 模型由调用方提供 mesh 包围盒；
 * - `excludeNodeIds` 中的网格不产生碰撞盒（动效子树为纯视觉，可穿行）；
 * - 父子成环时跳过重复节点，避免死循环。
 */
export function buildWalkWorld(
  scene: Scene,
  modelBoxes?: WalkModelBoxes,
  excludeNodeIds?: ReadonlySet<string>,
): WalkWorld {
  const operandIds = collectBooleanOperandIds(scene as unknown as SceneV3)
  const nodes = scene.nodes.filter((node) => !operandIds.has(node.id))
  const children = new Map<string | null, SceneNode[]>()
  for (const node of nodes) {
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const boxes: WalkBox[] = []
  const geometryBoxes = new Map<string, THREE.Box3 | null>()

  const localBoxOf = (node: Extract<SceneNode, { type: 'mesh' }>): THREE.Box3 | null => {
    const geometry = node.geometry
    if (isModelGeometry(geometry)) return meshLocalBox(node, modelBoxes)
    const key = geometryCacheKey(geometry)
    if (!geometryBoxes.has(key)) {
      geometryBoxes.set(key, meshLocalBox(node, modelBoxes))
    }
    return geometryBoxes.get(key)?.clone() ?? null
  }

  const visit = (
    node: SceneNode,
    parent: THREE.Matrix4,
    parentVisible: boolean,
    path: Set<string>,
  ) => {
    const world = new THREE.Matrix4().multiplyMatrices(parent, composeMatrix(node))
    const visible = parentVisible && node.visible

    if (node.type === 'mesh' && visible && !excludeNodeIds?.has(node.id)) {
      if (isWallGeometry(node.geometry) || isCylinderWallGeometry(node.geometry)) {
        // 整面墙 / 圆柱墙一个 AABB 会把洞口或弧形内部堵死，按墙体规则切成小块。
        const parts = isWallGeometry(node.geometry)
          ? wallCollisionLocalBoxes(node.geometry)
          : cylinderWallCollisionLocalBoxes(node.geometry)
        for (const local of parts) {
          const box = local.applyMatrix4(world)
          boxes.push({
            min: [box.min.x, box.min.y, box.min.z],
            max: [box.max.x, box.max.y, box.max.z],
            nodeId: node.id,
          })
        }
      } else {
        const local = localBoxOf(node)
        if (local) {
          const box = local.applyMatrix4(world)
          boxes.push({
            min: [box.min.x, box.min.y, box.min.z],
            max: [box.max.x, box.max.y, box.max.z],
            nodeId: node.id,
          })
        }
      }
    }

    for (const child of children.get(node.id) ?? []) {
      if (path.has(child.id)) continue
      path.add(child.id)
      visit(child, world, visible, path)
      path.delete(child.id)
    }
  }

  for (const node of children.get(null) ?? []) {
    visit(node, new THREE.Matrix4(), true, new Set([node.id]))
  }

  if (boxes.length === 0) return { boxes, bounds: null }

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const box of boxes) {
    if (box.min[0] < minX) minX = box.min[0]
    if (box.max[0] > maxX) maxX = box.max[0]
    if (box.min[2] < minZ) minZ = box.min[2]
    if (box.max[2] > maxZ) maxZ = box.max[2]
  }

  return {
    boxes,
    bounds: {
      minX: minX - WALK_BOUNDS_MARGIN,
      maxX: maxX + WALK_BOUNDS_MARGIN,
      minZ: minZ - WALK_BOUNDS_MARGIN,
      maxZ: maxZ + WALK_BOUNDS_MARGIN,
    },
  }
}

/** 可漫游地面判定：足够大、足够薄、位于场景底部，且上方留有人的高度。 */
const WALK_GROUND_MIN_AREA = 1.5
const WALK_GROUND_MAX_THICKNESS = 0.35
/** 地面顶面允许高出场景最低点的高度；覆盖 0.3 m 厚、中心 y=0.5（顶面 0.65）的抬高地板。 */
const WALK_GROUND_MAX_LIFT = 1.0
const WALK_GROUND_MIN_HEADROOM = 1.6

/**
 * 场景是否有可漫游的空间（用于决定是否提供漫游）。
 * 除了要有一块水平地面，上方还要有墙/顶等高于视高的构件；
 * 展示类场景（自行车、洗衣机放在台座上）即使有台面，
 * 漫游也会让 1.6 m 的视点悬在模型头顶、模型掉出画面，因此直接禁用。
 */
export function hasWalkGround(world: WalkWorld): boolean {
  if (world.boxes.length === 0) return false
  let minY = Infinity
  for (const box of world.boxes) {
    if (box.min[1] < minY) minY = box.min[1]
  }
  const lift = minY + WALK_GROUND_MAX_LIFT
  for (const slab of world.boxes) {
    const area = (slab.max[0] - slab.min[0]) * (slab.max[2] - slab.min[2])
    if (area < WALK_GROUND_MIN_AREA) continue
    if (slab.max[1] - slab.min[1] > WALK_GROUND_MAX_THICKNESS) continue
    if (slab.max[1] > lift) continue
    const headroom = slab.max[1] + WALK_GROUND_MIN_HEADROOM
    for (const box of world.boxes) {
      if (box.max[1] >= headroom) return true
    }
  }
  return false
}

function circleHitsBox(x: number, z: number, radius: number, box: WalkBox): boolean {
  const closestX = Math.max(box.min[0], Math.min(x, box.max[0]))
  const closestZ = Math.max(box.min[2], Math.min(z, box.max[2]))
  const dx = x - closestX
  const dz = z - closestZ
  return dx * dx + dz * dz < radius * radius
}

/**
 * 当前位置是否被阻挡。
 * 竖直带取 [脚底 + 台阶高, 脚底 + 视高 + 0.1]：低矮地毯/台阶不挡人，
 * 门窗过梁（底部高于视高）也不挡人，窗台/家具/墙体正常阻挡。
 */
export function walkBlockedAt(
  boxes: readonly WalkBox[],
  x: number,
  z: number,
  feet: number,
  radius = WALK_PLAYER_RADIUS,
  stepHeight = WALK_STEP_HEIGHT,
  ignore?: ReadonlySet<string>,
): boolean {
  const bottom = feet + stepHeight
  const top = feet + WALK_EYE_HEIGHT + 0.1
  const hasIgnore = ignore !== undefined && ignore.size > 0
  for (const box of boxes) {
    if (hasIgnore && box.nodeId !== undefined && ignore.has(box.nodeId)) continue
    if (box.max[1] <= bottom + EPSILON) continue
    if (box.min[1] >= top) continue
    if (circleHitsBox(x, z, radius, box)) return true
  }
  return false
}

/** 脚下支撑面：在脚底附近（不超过台阶高）取最高的盒顶面。 */
export function walkGroundAt(
  boxes: readonly WalkBox[],
  x: number,
  z: number,
  feet: number,
  stepHeight = WALK_STEP_HEIGHT,
): number | null {
  const limit = feet + stepHeight
  let best: number | null = null
  for (const box of boxes) {
    const top = box.max[1]
    if (top > limit + EPSILON) continue
    if (x < box.min[0] - 0.05 || x > box.max[0] + 0.05) continue
    if (z < box.min[2] - 0.05 || z > box.max[2] + 0.05) continue
    if (best === null || top > best) best = top
  }
  return best
}

/**
 * 当前位置的基础地面：取最接近零平面的水平薄板顶面。
 * 场景可能整体抬高（例如 0.3 m 厚地板中心放在 y=0.5，顶面为 0.65），
 * 不能总是假设地面从 y=0 开始。
 */
function walkBaseGroundAt(boxes: readonly WalkBox[], x: number, z: number): number | null {
  let above: number | null = null
  let below: number | null = null
  for (const box of boxes) {
    const area = (box.max[0] - box.min[0]) * (box.max[2] - box.min[2])
    if (area < WALK_GROUND_MIN_AREA) continue
    if (box.max[1] - box.min[1] > WALK_GROUND_MAX_THICKNESS) continue
    if (x < box.min[0] - 0.05 || x > box.max[0] + 0.05) continue
    if (z < box.min[2] - 0.05 || z > box.max[2] + 0.05) continue
    const top = box.max[1]
    if (top >= 0) {
      if (above === null || top < above) above = top
    } else if (below === null || top > below) {
      below = top
    }
  }
  return above ?? below
}

/**
 * 出生/进入漫游时的脚底高度：优先从 0 开始沿台阶链向上试探；
 * 若零平面没有地面，则从当前位置的基础薄板顶面开始，支持整体抬高的地板。
 * 允许经两级台阶登上 0.4 m 台基，但不会直接吸到桌面/柜顶。
 */
export function walkInitialFeet(
  boxes: readonly WalkBox[],
  x: number,
  z: number,
  maxRises = 4,
): number {
  let feet = walkGroundAt(boxes, x, z, 0) ?? walkBaseGroundAt(boxes, x, z) ?? 0
  for (let i = 0; i < maxRises; i += 1) {
    const next = walkGroundAt(boxes, x, z, feet)
    if (next === null || next <= feet + EPSILON) break
    feet = next
  }
  return feet
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export interface WalkSpawn {
  x: number
  z: number
  feet: number
  /** 相机位置不在可行走地面上，退回场景主地面中心。 */
  fallback: boolean
}

function usableFeetAt(world: WalkWorld, x: number, z: number): number | null {
  const feet = walkInitialFeet(world.boxes, x, z)
  return walkGroundAt(world.boxes, x, z, feet) === null ? null : feet
}

/**
 * 漫游出生点：优先相机所在位置；相机在场景外（常见于环绕展示相机）时，
 * 退到场景包围盒中心附近，螺旋搜索第一块「有地面、未被家具挡住」的空地。
 */
export function walkSpawn(world: WalkWorld, preferredX: number, preferredZ: number): WalkSpawn {
  const preferredFeet = usableFeetAt(world, preferredX, preferredZ)
  if (preferredFeet !== null) {
    return { x: preferredX, z: preferredZ, feet: preferredFeet, fallback: false }
  }

  const centerX = world.bounds ? (world.bounds.minX + world.bounds.maxX) / 2 : preferredX
  const centerZ = world.bounds ? (world.bounds.minZ + world.bounds.maxZ) / 2 : preferredZ
  const limit = world.bounds
    ? Math.min(
        6,
        Math.hypot(world.bounds.maxX - world.bounds.minX, world.bounds.maxZ - world.bounds.minZ) /
          2,
      )
    : 6

  for (let radius = 0; radius <= limit; radius += 0.5) {
    const count = radius === 0 ? 1 : 12
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2
      const x = centerX + Math.cos(angle) * radius
      const z = centerZ + Math.sin(angle) * radius
      const feet = usableFeetAt(world, x, z)
      if (feet === null) continue
      if (walkBlockedAt(world.boxes, x, z, feet)) continue
      return { x, z, feet, fallback: true }
    }
  }

  return {
    x: preferredX,
    z: preferredZ,
    feet: walkInitialFeet(world.boxes, preferredX, preferredZ),
    fallback: false,
  }
}

/**
 * 水平移动解算：先按子步切分，再逐轴试探，撞墙时沿另一轴滑动。
 * 若起始位置已经和碰撞体重叠（出生在家具/墙里），本帧放行让玩家走出来。
 */
export function resolveWalkStep(
  world: WalkWorld,
  x: number,
  z: number,
  feet: number,
  dx: number,
  dz: number,
  radius = WALK_PLAYER_RADIUS,
  stepHeight = WALK_STEP_HEIGHT,
  ignore?: ReadonlySet<string>,
): { x: number; z: number } {
  let nextX = x
  let nextZ = z

  if (walkBlockedAt(world.boxes, nextX, nextZ, feet, radius, stepHeight, ignore)) {
    nextX += dx
    nextZ += dz
  } else {
    const distance = Math.hypot(dx, dz)
    const substeps = Math.max(1, Math.ceil(distance / WALK_MAX_SUBSTEP))
    const stepX = dx / substeps
    const stepZ = dz / substeps

    for (let i = 0; i < substeps; i += 1) {
      const tryX = nextX + stepX
      if (!walkBlockedAt(world.boxes, tryX, nextZ, feet, radius, stepHeight, ignore)) {
        nextX = tryX
      }
      const tryZ = nextZ + stepZ
      if (!walkBlockedAt(world.boxes, nextX, tryZ, feet, radius, stepHeight, ignore)) {
        nextZ = tryZ
      }
    }
  }

  if (world.bounds) {
    nextX = clamp(nextX, world.bounds.minX, world.bounds.maxX)
    nextZ = clamp(nextZ, world.bounds.minZ, world.bounds.maxZ)
  }
  return { x: nextX, z: nextZ }
}
