import { DOME_PROFILE_SEGMENTS } from '@snap3d/shared'
import * as THREE from 'three'

const EPSILON = 1e-6
const TWO_PI = Math.PI * 2

/**
 * 穹顶母线（r-y 平面，逆时针）：外轮廓自底环升到顶部剖切处，
 * 内轮廓按壁厚收进后回到内底环，最后用底环封闭。
 *
 * 顶部中空半径 topRadius 决定截断高度：0 时母线收到顶点（封闭穹顶），
 * 大于 0 时在 R·cos a = topRadius 处截断，得到一个圆形天窗。
 */
function domeProfilePoints(
  radius: number,
  height: number,
  thickness: number,
  topRadius: number,
): THREE.Vector2[] {
  const shell = Math.min(thickness, radius * 0.9, height * 0.9)
  const innerRadius = radius - shell
  const innerHeight = height - shell
  const steps = Math.max(2, Math.floor(DOME_PROFILE_SEGMENTS))
  // 顶洞半径留 2% 余量，避免开口把壁厚完全吃穿。
  const hole = Math.min(Math.max(topRadius, 0), radius * 0.98)
  const maxAngle = hole > EPSILON ? Math.acos(Math.min(1, hole / radius)) : Math.PI / 2

  const points: THREE.Vector2[] = []
  for (let index = 0; index <= steps; index += 1) {
    const angle = (index / steps) * maxAngle
    points.push(new THREE.Vector2(radius * Math.cos(angle), height * Math.sin(angle)))
  }
  for (let index = steps; index >= 0; index -= 1) {
    const angle = (index / steps) * maxAngle
    points.push(new THREE.Vector2(innerRadius * Math.cos(angle), innerHeight * Math.sin(angle)))
  }
  // 内轮廓回到外底环，闭合出底部环形端面。
  points.push(new THREE.Vector2(radius, 0))
  return points
}

/**
 * 穹顶：椭圆母线绕 Y 轴旋转成壳（蒙古包顶、穹顶展厅）。
 *
 * - 局部坐标：轴线为 Y 轴、底面在 y=0、顶点方向最高到 height，弧段以 +Z 为中心
 * - arcAngle < 360 时是扇形穹顶，两端补剖面封口（否则会看到壳体内壁背面）
 * - topRadius > 0 时顶部留圆洞，壳体沿截断面收口
 */
export function createDomeGeometry(
  radius: number,
  height: number,
  thickness: number,
  radialSegments: number,
  arcAngle = 360,
  topRadius = 0,
): THREE.BufferGeometry {
  const outerRadius = radius > 0 ? radius : 2.5
  const outerHeight = height > 0 ? height : 1.5
  const segments = Math.max(3, Math.min(128, Math.floor(radialSegments)))
  const arc = (Math.min(360, Math.max(15, arcAngle)) * Math.PI) / 180
  const points = domeProfilePoints(outerRadius, outerHeight, thickness, topRadius)
  const count = points.length

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  // 旋转网格：列是角度（u），行是母线（v）；三角形绕序与 LatheGeometry 一致，法线朝外。
  for (let column = 0; column <= segments; column += 1) {
    const u = column / segments
    const phi = arc * u
    const sin = Math.sin(phi)
    const cos = Math.cos(phi)
    for (let row = 0; row < count; row += 1) {
      const point = points[row]!
      positions.push(point.x * sin, point.y, point.x * cos)
      uvs.push(u, row / (count - 1))
    }
  }
  for (let column = 0; column < segments; column += 1) {
    for (let row = 0; row < count - 1; row += 1) {
      const a = column * count + row
      const b = a + count
      const c = b + 1
      const d = a + 1
      indices.push(a, b, d, c, d, b)
    }
  }

  // 扇形端面：把母线剖面三角化后贴到两个端角上，起始面朝 -φ、结束面朝 +φ。
  if (arc < TWO_PI - EPSILON) {
    // 母线首尾点重合（底环闭合点），三角化时去掉重复点，让多边形自行闭合。
    const contour = points.slice(0, -1).map((point) => new THREE.Vector2(point.x, point.y))
    const triangles = THREE.ShapeUtils.triangulateShape(contour, [])
    const caps = [
      { phi: 0, flip: false },
      { phi: arc, flip: true },
    ]
    for (const cap of caps) {
      const sin = Math.sin(cap.phi)
      const cos = Math.cos(cap.phi)
      for (const triangle of triangles) {
        const order = cap.flip
          ? [triangle[0]!, triangle[2]!, triangle[1]!]
          : [triangle[0]!, triangle[1]!, triangle[2]!]
        const base = positions.length / 3
        for (const index of order) {
          const point = points[index]!
          positions.push(point.x * sin, point.y, point.x * cos)
          uvs.push(point.x / outerRadius, point.y / Math.max(outerHeight, EPSILON))
        }
        indices.push(base, base + 1, base + 2)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  // 整圆时首尾两列位置重合，法线取两侧平均，避免沿接缝出现一条明暗棱。
  if (arc >= TWO_PI - EPSILON) {
    const normal = geometry.getAttribute('normal')
    const first = new THREE.Vector3()
    const last = new THREE.Vector3()
    for (let row = 0; row < count; row += 1) {
      const tail = segments * count + row
      first.fromBufferAttribute(normal, row)
      last.fromBufferAttribute(normal, tail)
      first.add(last)
      if (first.lengthSq() > EPSILON) first.normalize()
      normal.setXYZ(row, first.x, first.y, first.z)
      normal.setXYZ(tail, first.x, first.y, first.z)
    }
    normal.needsUpdate = true
  }

  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
