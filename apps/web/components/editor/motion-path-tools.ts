/**
 * 沿路径动效的编辑器工具：从子节点烘焙位置拟合路径点集。
 * 链条/同步带/传送带的子节点本身就在路径上，直接用它们的位置生成控制点，
 * 比让用户手工填圆心半径更通用。
 */

export type Plane = 'xy' | 'xz'
export type PathMode = 'closed' | 'open'
export type Point2 = [number, number]

/** 拟合结果最多保留的控制点；稠密样条会按段再细分，不必过密。 */
export const MAX_FIT_POINTS = 160

const DEDUPE_EPSILON = 1e-3

function dedupe(points: Point2[]): Point2[] {
  const result: Point2[] = []
  for (const point of points) {
    const last = result[result.length - 1]
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) <= DEDUPE_EPSILON) continue
    result.push(point)
  }
  return result
}

/** 闭合路径按最近邻排序；起点取字典序最小点，保证结果确定。 */
export function orderClosedNearest(points: readonly Point2[]): Point2[] {
  if (points.length <= 2) return points.map((point) => [point[0], point[1]])

  const remaining = points.map((point, index) => ({ point, index }))
  let startIndex = 0
  for (let i = 1; i < remaining.length; i += 1) {
    const a = remaining[i].point
    const b = remaining[startIndex].point
    if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) startIndex = i
  }

  const ordered: Point2[] = []
  let current = startIndex
  remaining.splice(startIndex, 1)
  ordered.push(points[startIndex])

  while (remaining.length > 0) {
    const [cu, cv] = points[current]
    let best = 0
    let bestDistance = Number.POSITIVE_INFINITY
    for (let i = 0; i < remaining.length; i += 1) {
      const [u, v] = remaining[i].point
      const distance = (u - cu) * (u - cu) + (v - cv) * (v - cv)
      if (distance < bestDistance) {
        bestDistance = distance
        best = i
      }
    }
    const picked = remaining.splice(best, 1)[0]
    ordered.push(picked.point)
    current = picked.index
  }

  return ordered
}

/** 均匀抽稀到上限，保留首点与方向。 */
function decimate(points: Point2[]): Point2[] {
  if (points.length <= MAX_FIT_POINTS) return points
  const stride = Math.ceil(points.length / MAX_FIT_POINTS)
  const result = points.filter((_, index) => index % stride === 0)
  return result.length >= 2 ? result : points.slice(0, MAX_FIT_POINTS)
}

/**
 * 从子节点位置拟合路径控制点。
 * - closed：按最近邻顺序绕一圈，适合链条、同步带、履带；
 * - open：沿用子节点顺序，适合轨道、传送带单程段。
 */
export function fitPathPoints(
  positions: readonly (readonly [number, number, number])[],
  plane: Plane,
  mode: PathMode,
): Point2[] {
  const projected = positions.map<Point2>((position) =>
    plane === 'xy' ? [position[0], position[1]] : [position[0], position[2]],
  )
  const unique = dedupe(projected)
  if (unique.length < 2) return []
  return decimate(mode === 'closed' ? orderClosedNearest(unique) : unique)
}
