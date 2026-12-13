import {
  previewGeometryParams,
  type ProceduralGeometry,
  type RevolutionProfile,
} from '@snap3d/shared'
import * as THREE from 'three'

import {
  buildBearingGeometry,
  buildExtrusionProfileGeometry,
  buildInvoluteGearGeometry,
  buildRackGeometry,
  buildShaftGeometry,
  buildSprocketGeometry,
} from './geometry/mechanical'
import { buildThreadedFastenerGeometry } from './geometry/threaded-fastener'
import { buildWallGeometry } from './geometry/wall'

/**
 * D8.2 程序化曲面几何
 * ===================
 *
 * 五种曲面全部输出索引 BufferGeometry（position / normal / uv / index），
 * 三角面数量与 shared 注册表公式严格一致：
 * - 双曲抛物面、单叶双曲面、螺旋面、旋转体：uSegments × vSegments × 2；
 * - 双叶双曲面：两片各 u × v × 2，合计 4 × u × v。
 *
 * `preview` 只缩小 *Segments 参数（clamp 8–64），不写入 Scene；
 * 分享、缩略图与 GLB 始终使用入库的全精度参数。
 */

export interface ProceduralGeometryOptions {
  /** 编辑器交互预览；默认 false，代表入库/导出精度。 */
  preview?: boolean
}

type Vec3 = readonly [number, number, number]

function numberParam(
  params: Readonly<Record<string, number>>,
  key: string,
  fallback: number,
): number {
  const value = params[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function intParam(
  params: Readonly<Record<string, number>>,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  return Math.min(max, Math.max(min, Math.round(numberParam(params, key, fallback))))
}

interface GridOptions {
  uSegments: number
  vSegments: number
  position: (u: number, v: number) => Vec3
  /** 默认 uv = (u, v)；接缝处也复用同一 u=1 值，保证贴图连续。 */
  uv?: (u: number, v: number) => [number, number]
}

interface GridBuffers {
  positions: number[]
  uvs: number[]
  indices: number[]
}

function appendGrid(target: GridBuffers, options: GridOptions): void {
  const { uSegments, vSegments, position } = options
  const base = target.positions.length / 3
  const columns = uSegments + 1

  for (let vIndex = 0; vIndex <= vSegments; vIndex += 1) {
    const v = vIndex / vSegments
    for (let uIndex = 0; uIndex <= uSegments; uIndex += 1) {
      const u = uIndex / uSegments
      const point = position(u, v)
      target.positions.push(point[0], point[1], point[2])
      const uv = options.uv?.(u, v) ?? [u, v]
      target.uvs.push(uv[0], uv[1])
    }
  }

  for (let vIndex = 0; vIndex < vSegments; vIndex += 1) {
    for (let uIndex = 0; uIndex < uSegments; uIndex += 1) {
      const a = base + vIndex * columns + uIndex
      const b = a + 1
      const c = a + columns
      const d = c + 1
      // (a, c, b) 保证法线朝 +Y/外侧，与 three 默认逆时针一致。
      target.indices.push(a, c, b, b, c, d)
    }
  }
}

function finishGeometry(buffers: GridBuffers): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uvs, 2))
  geometry.setIndex(buffers.indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function buildHyperbolicParaboloid(params: Readonly<Record<string, number>>): THREE.BufferGeometry {
  const width = numberParam(params, 'width', 1)
  const depth = numberParam(params, 'depth', 1)
  const height = numberParam(params, 'height', 0.5)
  const uSegments = intParam(params, 'uSegments', 24, 4, 128)
  const vSegments = intParam(params, 'vSegments', 24, 2, 128)
  const buffers: GridBuffers = { positions: [], uvs: [], indices: [] }

  appendGrid(buffers, {
    uSegments,
    vSegments,
    position: (u, v) => {
      const x = (u - 0.5) * width
      const z = (v - 0.5) * depth
      const su = u * 2 - 1
      const sv = v * 2 - 1
      return [x, (height / 2) * (su * su - sv * sv), z]
    },
  })

  return finishGeometry(buffers)
}

function buildHyperboloidOneSheet(params: Readonly<Record<string, number>>): THREE.BufferGeometry {
  const radius = numberParam(params, 'radius', 0.5)
  const height = numberParam(params, 'height', 1)
  const radialSegments = intParam(params, 'radialSegments', 32, 3, 128)
  const heightSegments = intParam(params, 'heightSegments', 16, 2, 128)
  const vMax = Math.asinh(height / (2 * radius))
  const buffers: GridBuffers = { positions: [], uvs: [], indices: [] }

  appendGrid(buffers, {
    uSegments: radialSegments,
    vSegments: heightSegments,
    position: (u, v) => {
      const angle = u * Math.PI * 2
      const vv = (v * 2 - 1) * vMax
      const ring = radius * Math.cosh(vv)
      return [ring * Math.cos(angle), radius * Math.sinh(vv), ring * Math.sin(angle)]
    },
  })

  return finishGeometry(buffers)
}

function buildHyperboloidTwoSheet(params: Readonly<Record<string, number>>): THREE.BufferGeometry {
  const radius = numberParam(params, 'radius', 0.35)
  const height = numberParam(params, 'height', 1.2)
  const radialSegments = intParam(params, 'radialSegments', 32, 3, 128)
  const heightSegments = intParam(params, 'heightSegments', 12, 2, 128)
  const halfHeight = height / 2
  // 高度必须容得下腰隙；极小高度时收缩有效腰半径，保证不产生 NaN。
  const waist = Math.min(radius, halfHeight * 0.999)
  const buffers: GridBuffers = { positions: [], uvs: [], indices: [] }

  for (const sign of [1, -1] as const) {
    appendGrid(buffers, {
      uSegments: radialSegments,
      vSegments: heightSegments,
      position: (u, v) => {
        const angle = u * Math.PI * 2
        const yAbs = waist + v * (halfHeight - waist)
        const ring = Math.sqrt(Math.max(0, yAbs * yAbs - waist * waist))
        return [ring * Math.cos(angle), sign * yAbs, ring * Math.sin(angle)]
      },
      // 上下两片共享 0–1 的纵向 UV，贴图各自完整，不出现半张图。
      uv: (u, v) => [u, v],
    })
  }

  return finishGeometry(buffers)
}

function buildHelicoid(params: Readonly<Record<string, number>>): THREE.BufferGeometry {
  const radius = numberParam(params, 'radius', 0.6)
  const height = numberParam(params, 'height', 1)
  const turns = numberParam(params, 'turns', 1.5)
  const radialSegments = intParam(params, 'radialSegments', 32, 3, 128)
  const heightSegments = intParam(params, 'heightSegments', 24, 2, 128)
  const buffers: GridBuffers = { positions: [], uvs: [], indices: [] }

  appendGrid(buffers, {
    uSegments: radialSegments,
    vSegments: heightSegments,
    position: (u, v) => {
      const angle = v * turns * Math.PI * 2
      const r = u * radius
      return [r * Math.cos(angle), (v - 0.5) * height, r * Math.sin(angle)]
    },
  })

  return finishGeometry(buffers)
}

/** 预设母线半径（相对最大值），Catmull-Rom 插值后仍落在 [0, 1]。 */
const REVOLUTION_PROFILE_POINTS: Record<RevolutionProfile, readonly number[]> = {
  vase: [0.34, 0.62, 0.95, 1, 0.78, 0.5, 0.28, 0.22],
  lampshade: [1, 0.94, 0.86, 0.78, 0.7, 0.62],
  bowl: [0.18, 0.45, 0.75, 0.95, 1],
}

function sampleProfile(points: readonly number[], t: number): number {
  if (points.length === 0) return 0
  if (points.length === 1) return points[0]
  const scaled = Math.min(1, Math.max(0, t)) * (points.length - 1)
  const index = Math.min(points.length - 2, Math.floor(scaled))
  const fraction = scaled - index
  const p0 = points[Math.max(0, index - 1)]
  const p1 = points[index]
  const p2 = points[index + 1]
  const p3 = points[Math.min(points.length - 1, index + 2)]
  const t2 = fraction * fraction
  const t3 = t2 * fraction
  const value =
    0.5 *
    (2 * p1 +
      (-p0 + p2) * fraction +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  return Math.min(1, Math.max(0, value))
}

function buildSurfaceOfRevolution(
  geometry: Extract<ProceduralGeometry, { shape: 'surfaceOfRevolution' }>,
  params: Readonly<Record<string, number>>,
): THREE.BufferGeometry {
  const radius = numberParam(params, 'radius', 0.5)
  const height = numberParam(params, 'height', 1)
  const radialSegments = intParam(params, 'radialSegments', 32, 3, 128)
  const heightSegments = intParam(params, 'heightSegments', 16, 2, 128)
  const profile = REVOLUTION_PROFILE_POINTS[geometry.profile] ?? REVOLUTION_PROFILE_POINTS.vase
  const buffers: GridBuffers = { positions: [], uvs: [], indices: [] }

  appendGrid(buffers, {
    uSegments: radialSegments,
    vSegments: heightSegments,
    position: (u, v) => {
      const angle = u * Math.PI * 2
      const ring = radius * sampleProfile(profile, v)
      return [ring * Math.cos(angle), (v - 0.5) * height, ring * Math.sin(angle)]
    },
  })

  return finishGeometry(buffers)
}

/** 统一入口：无效 shape 抛错，不静默降级成 primitive。 */
export function createProceduralGeometryObject(
  geometry: ProceduralGeometry,
  options: ProceduralGeometryOptions = {},
): THREE.BufferGeometry {
  const params = options.preview ? previewGeometryParams(geometry.params) : geometry.params

  switch (geometry.shape) {
    case 'hyperbolicParaboloid':
      return buildHyperbolicParaboloid(params)
    case 'hyperboloidOneSheet':
      return buildHyperboloidOneSheet(params)
    case 'hyperboloidTwoSheet':
      return buildHyperboloidTwoSheet(params)
    case 'helicoid':
      return buildHelicoid(params)
    case 'surfaceOfRevolution':
      return buildSurfaceOfRevolution(geometry, params)
    case 'threadedFastener':
      return buildThreadedFastenerGeometry(geometry, params)
    case 'involuteGear':
      return buildInvoluteGearGeometry(geometry)
    case 'rack':
      return buildRackGeometry(geometry)
    case 'sprocket':
      return buildSprocketGeometry(geometry)
    case 'shaft':
      return buildShaftGeometry(geometry)
    case 'extrusionProfile':
      return buildExtrusionProfileGeometry(geometry)
    case 'bearing':
      return buildBearingGeometry(geometry)
    case 'wall':
      return buildWallGeometry(geometry)
    default: {
      const shape = (geometry as { shape?: string }).shape
      throw new Error(`未注册的程序化曲面: ${shape ?? 'unknown'}`)
    }
  }
}
