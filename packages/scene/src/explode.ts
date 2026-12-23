import type { SceneNode } from './schema'
import type { ExplodeConfig, MotionAxis } from './schema-v3'
import { readExplodeConfig } from './schema-v3'

/**
 * 爆炸 / 拆解求值（纯数学）
 * ======================
 *
 * 只根据容器的直接子件基础包围盒、配置与进度计算父局部空间平移。
 * 编辑器与分享页必须共用这里的计算，避免预览与发布结果不一致；
 * 不依赖 React / three，方便单元测试和后续导出复用。
 */

const EPSILON = 1e-6
const ZERO: ExplodeOffset = [0, 0, 0]
/**
 * 位移幅度基准：spread 相对装配最大包围盒边长的 1/6 计算。
 * 默认 spread 0.5 时，完全拆解仅把整体尺寸拉开约 16.7%，避免零件被推远出视野。
 */
const EXPLODE_DISTANCE_SCALE = 1 / 6

export type ExplodeOffset = [number, number, number]

/** M3：导出时的拆解姿态；animation 仅 GLB/glTF 与视频支持。 */
export const EXPLODE_EXPORT_MODES = ['assembly', 'exploded', 'animation'] as const
export type ExplodeExportMode = (typeof EXPLODE_EXPORT_MODES)[number]

export interface ExplodeChildBox {
  id: string
  min: readonly [number, number, number]
  max: readonly [number, number, number]
}

export const EXPLODE_DEFAULTS: Readonly<Required<ExplodeConfig>> = Object.freeze({
  mode: 'radial',
  axis: 'y',
  spread: 0.5,
  stagger: 0,
  autoPlay: false,
  duration: 1.2,
  playback: 'once',
})

export function createDefaultExplodeConfig(): ExplodeConfig {
  return { ...EXPLODE_DEFAULTS }
}

/** 场景中是否存在任何拆解容器。 */
export function sceneHasExplode(scene: { nodes: readonly SceneNode[] }): boolean {
  return scene.nodes.some((node) => readExplodeConfig(node) !== null)
}

/**
 * 把容器局部空间的拆解偏移换算到直接子件的局部平移：
 * deltaLocal = inverse(rotation) * offset / scale。
 * 与编辑器/分享页运行时共用，保证导出动画与预览一致。
 */
export function explodeOffsetToChildLocal(
  node: Pick<SceneNode, 'transform'>,
  offset: ExplodeOffset,
): ExplodeOffset {
  const rotation = node.transform.rotation
  const length = Math.hypot(rotation[0], rotation[1], rotation[2], rotation[3]) || 1
  // 先归一化，再取共轭四元数；Schema 旋转一般为单位四元数，这里仍稳妥处理。
  const normScale = 1 / length
  const qx = -rotation[0] * normScale
  const qy = -rotation[1] * normScale
  const qz = -rotation[2] * normScale
  const qw = rotation[3] * normScale

  const vx = offset[0]
  const vy = offset[1]
  const vz = offset[2]
  const tx = 2 * (qy * vz - qz * vy)
  const ty = 2 * (qz * vx - qx * vz)
  const tz = 2 * (qx * vy - qy * vx)
  const rx = vx + qw * tx + (qy * tz - qz * ty)
  const ry = vy + qw * ty + (qz * tx - qx * tz)
  const rz = vz + qw * tz + (qx * ty - qy * tx)

  const safeScale = (value: number) => (Math.abs(value) > EPSILON ? value : 1)
  const scale = node.transform.scale
  return offsetVector(rx / safeScale(scale[0]), ry / safeScale(scale[1]), rz / safeScale(scale[2]))
}

function clean(value: number): number {
  return value === 0 ? 0 : value
}

function offsetVector(x: number, y: number, z: number): ExplodeOffset {
  return [clean(x), clean(y), clean(z)]
}

function axisVector(axis: MotionAxis): ExplodeOffset {
  switch (axis) {
    case 'x':
      return [1, 0, 0]
    case 'y':
      return [0, 1, 0]
    case 'z':
      return [0, 0, 1]
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

function localProgress(config: ExplodeConfig, index: number, count: number, p: number): number {
  const rank = count > 1 ? index / (count - 1) : 1
  return clamp01(p * (1 + config.stagger) - rank * config.stagger)
}

/**
 * 计算直接子件在容器局部空间的拆解位移。
 *
 * - 0 / 1 个子件不产生位移（保留条目，方便调用方稳定取值）；
 * - radial：从装配包围盒中心沿子件中心方向外移；中心重合的子件按场景顺序
 *   沿配置的轴错开；
 * - axis：按子件中心在轴上的投影向两侧分离；零投影按场景顺序交替分向；
 * - 位移量 = spread × 装配最大包围盒边长 × 局部进度。
 */
export function evaluateExplodeOffsets(
  config: ExplodeConfig,
  children: readonly ExplodeChildBox[],
  progress: number,
): Map<string, ExplodeOffset> {
  const offsets = new Map<string, ExplodeOffset>()
  if (children.length === 0) return offsets

  if (children.length === 1) {
    offsets.set(children[0]!.id, ZERO)
    return offsets
  }

  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (const child of children) {
    minX = Math.min(minX, child.min[0])
    minY = Math.min(minY, child.min[1])
    minZ = Math.min(minZ, child.min[2])
    maxX = Math.max(maxX, child.max[0])
    maxY = Math.max(maxY, child.max[1])
    maxZ = Math.max(maxZ, child.max[2])
  }

  const center: ExplodeOffset = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2]
  const maxExtent = Math.max(maxX - minX, maxY - minY, maxZ - minZ)
  const extent = maxExtent > EPSILON ? maxExtent : 1
  const p = clamp01(progress)
  const axis = axisVector(config.axis)
  const centers: ExplodeOffset[] = children.map((child) => [
    (child.min[0] + child.max[0]) / 2,
    (child.min[1] + child.max[1]) / 2,
    (child.min[2] + child.max[2]) / 2,
  ])

  const zeroIndices: number[] = []

  if (config.mode === 'radial') {
    for (let index = 0; index < children.length; index += 1) {
      const child = children[index]!
      const c = centers[index]!
      const dx = c[0] - center[0]
      const dy = c[1] - center[1]
      const dz = c[2] - center[2]
      const length = Math.hypot(dx, dy, dz)
      if (length < EPSILON) {
        zeroIndices.push(index)
        continue
      }
      const amp =
        config.spread *
        extent *
        EXPLODE_DISTANCE_SCALE *
        localProgress(config, index, children.length, p)
      offsets.set(
        child.id,
        offsetVector((dx / length) * amp, (dy / length) * amp, (dz / length) * amp),
      )
    }

    for (let order = 0; order < zeroIndices.length; order += 1) {
      const index = zeroIndices[order]!
      const child = children[index]!
      const amp =
        config.spread *
        extent *
        EXPLODE_DISTANCE_SCALE *
        localProgress(config, index, children.length, p)
      // 按场景顺序沿轴均匀错开；只有一个同心件时沿 +axis 移动半个 spread。
      const t = zeroIndices.length === 1 ? 0.5 : ((order + 1) / (zeroIndices.length + 1) - 0.5) * 2
      offsets.set(child.id, offsetVector(axis[0] * amp * t, axis[1] * amp * t, axis[2] * amp * t))
    }
    return offsets
  }

  for (let index = 0; index < children.length; index += 1) {
    const child = children[index]!
    const c = centers[index]!
    const projection =
      (c[0] - center[0]) * axis[0] + (c[1] - center[1]) * axis[1] + (c[2] - center[2]) * axis[2]
    if (Math.abs(projection) < EPSILON) {
      zeroIndices.push(index)
      continue
    }
    const sign = projection > 0 ? 1 : -1
    const amp =
      config.spread *
      extent *
      EXPLODE_DISTANCE_SCALE *
      localProgress(config, index, children.length, p) *
      sign
    offsets.set(child.id, offsetVector(axis[0] * amp, axis[1] * amp, axis[2] * amp))
  }

  for (let order = 0; order < zeroIndices.length; order += 1) {
    const index = zeroIndices[order]!
    const child = children[index]!
    const amp =
      config.spread *
      extent *
      EXPLODE_DISTANCE_SCALE *
      localProgress(config, index, children.length, p)
    const sign = order % 2 === 0 ? 1 : -1
    offsets.set(
      child.id,
      offsetVector(axis[0] * amp * sign, axis[1] * amp * sign, axis[2] * amp * sign),
    )
  }

  return offsets
}

export interface ExplodeNodeIds {
  /** 直接挂拆解配置的节点。 */
  rootIds: ReadonlySet<string>
  /** 拆解影响到的全部 mesh（含嵌套子树），用于静态合批/实例化排除。 */
  meshIds: ReadonlySet<string>
}

/**
 * 展开拆解子树：父节点拆解影响全部后代网格，子节点拆解只影响自己这一支。
 */
export function collectExplodeNodeIds(nodes: readonly SceneNode[]): ExplodeNodeIds {
  const children = new Map<string | null, SceneNode[]>()
  for (const node of nodes) {
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const rootIds = new Set<string>()
  const meshIds = new Set<string>()

  const visit = (node: SceneNode) => {
    if (node.type === 'mesh') meshIds.add(node.id)
    for (const child of children.get(node.id) ?? []) visit(child)
  }

  for (const node of nodes) {
    if (readExplodeConfig(node) === null) continue
    rootIds.add(node.id)
    visit(node)
  }

  return { rootIds, meshIds }
}
