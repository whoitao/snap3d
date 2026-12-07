import type { SceneNode } from './schema'
import type { MotionAxis, MotionConfig, MotionType } from './schema-v3'
import { readMotionConfig } from './schema-v3'

/**
 * 节点程序化动效计算（V2.2 · 动效 MVP）
 * ===================================
 *
 * 只做纯数学：输入配置与时间，输出相对基础 transform 的增量。
 * 编辑器与分享页必须共用这里的计算，避免预览和发布结果不一致。
 * 不依赖 React / three，方便单元测试和后续离屏渲染复用。
 */

const TAU = Math.PI * 2
const DEG_TO_RAD = Math.PI / 180

export interface MotionSample {
  /** 欧拉角增量（弧度，XYZ 顺序）。 */
  rotation: [number, number, number]
  /** 位置增量（米）。 */
  position: [number, number, number]
  /** 缩放增量；基础缩放仍在外层节点。 */
  scale: [number, number, number]
}

const IDENTITY_MOTION: MotionSample = {
  rotation: [0, 0, 0],
  position: [0, 0, 0],
  scale: [1, 1, 1],
}

export function createDefaultMotion(type: MotionType = 'spin'): MotionConfig {
  switch (type) {
    case 'spin':
      return { type: 'spin', axis: 'y', rpm: 30, phaseDeg: 0, pivot: 'origin' }
    case 'oscillate':
      return {
        type: 'oscillate',
        axis: 'x',
        amplitude: 0.1,
        frequency: 0.5,
        phaseDeg: 0,
      }
    case 'float':
      return { type: 'float', amplitude: 0.05, frequency: 0.5, phaseDeg: 0 }
    case 'pulse':
      return { type: 'pulse', amplitude: 0.05, frequency: 0.8, phaseDeg: 0 }
    case 'path':
      return {
        type: 'path',
        plane: 'xy',
        mode: 'closed',
        points: createDefaultPathPoints(),
        curve: 'spline',
        speed: 0.3,
        loop: 'pingpong',
        orientation: 'tangent',
        offsetMode: 'fromPosition',
        phaseDeg: 0,
      }
  }
}

/** 默认路径：半径 0.15 m 的八边形圆环，方便启用后立刻看到行进效果。 */
export function createDefaultPathPoints(): [number, number][] {
  return Array.from({ length: 8 }, (_, index) => {
    const angle = (index / 8) * TAU
    return [
      Number((Math.cos(angle) * 0.15).toFixed(4)),
      Number((Math.sin(angle) * 0.15).toFixed(4)),
    ]
  })
}

/**
 * 切换动效类型时保留仍适用的参数（轴、相位、振幅、频率、转速），
 * 避免用户在 Inspector 里换类型后全部回到默认值。
 */
export function changeMotionType(current: MotionConfig | null, type: MotionType): MotionConfig {
  const base = createDefaultMotion(type)
  if (!current) return base

  const phaseDeg = current.phaseDeg
  const axis =
    current.type === 'spin' || current.type === 'oscillate'
      ? current.axis
      : 'axis' in base
        ? base.axis
        : 'x'
  const amplitude =
    current.type === 'oscillate' || current.type === 'float' || current.type === 'pulse'
      ? current.amplitude
      : 'amplitude' in base
        ? base.amplitude
        : 0
  const frequency =
    current.type === 'oscillate' || current.type === 'float' || current.type === 'pulse'
      ? current.frequency
      : 'frequency' in base
        ? base.frequency
        : 1

  switch (type) {
    case 'spin':
      return {
        type: 'spin',
        axis,
        rpm: current.type === 'spin' ? current.rpm : 30,
        phaseDeg,
        pivot: current.type === 'spin' ? current.pivot : 'origin',
      }
    case 'oscillate':
      return { type: 'oscillate', axis, amplitude, frequency, phaseDeg }
    case 'float':
      return { type: 'float', amplitude, frequency, phaseDeg }
    case 'pulse':
      return { type: 'pulse', amplitude, frequency, phaseDeg }
    case 'path':
      return { ...createDefaultMotion('path'), phaseDeg } as MotionConfig
  }
}

function axisVector(axis: MotionAxis): [number, number, number] {
  switch (axis) {
    case 'x':
      return [1, 0, 0]
    case 'y':
      return [0, 1, 0]
    case 'z':
      return [0, 0, 1]
  }
}

function rotateAroundAxis(
  vector: readonly [number, number, number],
  axis: MotionAxis,
  angle: number,
): [number, number, number] {
  const [x, y, z] = vector
  const [ax, ay, az] = axisVector(axis)
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const dot = ax * x + ay * y + az * z
  const crossX = ay * z - az * y
  const crossY = az * x - ax * z
  const crossZ = ax * y - ay * x
  return [
    x * c + crossX * s + ax * dot * (1 - c),
    y * c + crossY * s + ay * dot * (1 - c),
    z * c + crossZ * s + az * dot * (1 - c),
  ]
}

/**
 * 求某一时刻的动效增量。
 * @param center 局部包围盒中心，仅 `spin.pivot === 'center'` 使用；缺省按原点。
 */
export function evaluateMotion(
  motion: MotionConfig,
  timeSec: number,
  center: readonly [number, number, number] = [0, 0, 0],
): MotionSample {
  const phase = motion.phaseDeg * DEG_TO_RAD

  switch (motion.type) {
    case 'spin': {
      const angle = phase + (motion.rpm / 60) * TAU * timeSec
      const rotation: [number, number, number] =
        motion.axis === 'x' ? [angle, 0, 0] : motion.axis === 'y' ? [0, angle, 0] : [0, 0, angle]

      if (motion.pivot !== 'center') {
        return { ...IDENTITY_MOTION, rotation }
      }

      const rotated = rotateAroundAxis(center, motion.axis, angle)
      return {
        rotation,
        position: [center[0] - rotated[0], center[1] - rotated[1], center[2] - rotated[2]],
        scale: [1, 1, 1],
      }
    }
    case 'oscillate': {
      const offset = motion.amplitude * Math.sin(TAU * motion.frequency * timeSec + phase)
      const position: [number, number, number] =
        motion.axis === 'x' ? [offset, 0, 0] : motion.axis === 'y' ? [0, offset, 0] : [0, 0, offset]
      return { rotation: [0, 0, 0], position, scale: [1, 1, 1] }
    }
    case 'float': {
      const offset = motion.amplitude * Math.sin(TAU * motion.frequency * timeSec + phase)
      return { rotation: [0, 0, 0], position: [0, offset, 0], scale: [1, 1, 1] }
    }
    case 'pulse': {
      const scale = Math.max(
        0.01,
        1 + motion.amplitude * Math.sin(TAU * motion.frequency * timeSec + phase),
      )
      return { rotation: [0, 0, 0], position: [0, 0, 0], scale: [scale, scale, scale] }
    }
    case 'path':
      // 路径动效由 `evaluatePathMotion` / `PathMotionNode` 逐子节点求值，这里保持静态。
      return IDENTITY_MOTION
  }
}

export interface MotionNodeIds {
  /** 直接挂动效的节点。 */
  rootIds: ReadonlySet<string>
  /** 动效影响到的全部 mesh，用于静态合批与碰撞排除。 */
  meshIds: ReadonlySet<string>
}

/**
 * 展开动效子树：父节点动效影响全部后代，子节点动效只影响自己这一支。
 * 返回的 meshIds 供 OptimizedMeshLayer / buildWalkWorld 排除。
 */
export function collectMotionNodeIds(nodes: readonly SceneNode[]): MotionNodeIds {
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
    if (readMotionConfig(node) === null) continue
    rootIds.add(node.id)
    visit(node)
  }

  return { rootIds, meshIds }
}
