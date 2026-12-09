import {
  SWEEP_RADIAL_SEGMENTS_MAX,
  SWEEP_RADIAL_SEGMENTS_MIN,
  SWEEP_TUBULAR_SEGMENTS_MAX,
  type SweepGeometry,
} from '@snap3d/shared'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * 通用曲线扫掠：支点 → 曲线 → 圆管。
 *
 * - `catmullrom`：centripetal Catmull-Rom，支点就是曲线经过的控制点；
 * - `polyline`：支点之间用直线连接，适合直角弯头/折线走线；
 * - 开放曲线两端补圆盘封口，避免 GLB/缩略图里看到空心管口。
 *
 * 几何只依赖支点与截面参数，不读取节点变换；分享页、缩略图、GLB 与编辑器
 * 都通过 createGeometryObject 得到完全相同的形体。
 */

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

function positiveNumber(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return fallback
  return value
}

function capGeometry(
  radius: number,
  radialSegments: number,
  tangent: THREE.Vector3,
  position: THREE.Vector3,
  outward: boolean,
): THREE.BufferGeometry {
  const cap = new THREE.CircleGeometry(radius, radialSegments)
  const direction = outward ? tangent : tangent.clone().negate()
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    direction.normalize(),
  )
  cap.applyQuaternion(quaternion)
  cap.translate(position.x, position.y, position.z)
  return cap
}

export function buildSweepGeometry(geometry: SweepGeometry): THREE.BufferGeometry {
  const points = geometry.points.map(([x, y, z]) => new THREE.Vector3(x, y, z))
  const radius = positiveNumber(geometry.radius, 0.01)
  const radialSegments = clampInt(
    geometry.radialSegments,
    SWEEP_RADIAL_SEGMENTS_MIN,
    SWEEP_RADIAL_SEGMENTS_MAX,
    8,
  )
  const tubularSegments = clampInt(geometry.tubularSegments, 2, SWEEP_TUBULAR_SEGMENTS_MAX, 48)
  const closed = geometry.closed === true && points.length >= 3

  let curve: THREE.Curve<THREE.Vector3>
  if (geometry.curve === 'polyline') {
    const path = new THREE.CurvePath<THREE.Vector3>()
    const segments = closed ? points.length : points.length - 1
    for (let index = 0; index < segments; index += 1) {
      path.add(new THREE.LineCurve3(points[index]!, points[(index + 1) % points.length]!))
    }
    curve = path
  } else {
    curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal')
  }

  const tube = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed)
  if (closed) return tube

  const startCap = capGeometry(
    radius,
    radialSegments,
    curve.getTangentAt(0).clone(),
    points[0]!,
    false,
  )
  const endCap = capGeometry(
    radius,
    radialSegments,
    curve.getTangentAt(1).clone(),
    points[points.length - 1]!,
    true,
  )

  const merged = mergeGeometries([tube, startCap, endCap], false)
  if (merged) {
    tube.dispose()
    startCap.dispose()
    endCap.dispose()
    return merged
  }
  startCap.dispose()
  endCap.dispose()
  return tube
}
