import {
  GEOMETRY_DEFS,
  getGeometryDefinition,
  isCustomGeometry,
  isPrimitiveGeometryDefinition,
  type CustomGeometry,
  type EditableGeometry,
  type GeometryConstructorName,
  type PrimitiveGeometry,
  type PrimitiveGeometryDefinition,
  type PrimitiveShape,
} from '@snap3d/shared'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three-stdlib'

import { buildSweepGeometry } from './geometry/sweep'
import { createProceduralGeometryObject, type ProceduralGeometryOptions } from './procedural'

/**
 * 三棱柱（山墙/坡屋顶）：横截面为直角三角形，竖直面在 -X 侧，
 * 斜面从 +X 底部升到 -X 顶部，沿 Z 挤出；几何中心在包围盒中心。
 */
function createWedgeGeometry(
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
  ConeGeometry: (args) => new THREE.ConeGeometry(args[0], args[1], args[2]),
  TorusGeometry: (args) => new THREE.TorusGeometry(args[0], args[1], args[2], args[3]),
  PlaneGeometry: (args) => new THREE.PlaneGeometry(args[0], args[1]),
  CapsuleGeometry: (args) => new THREE.CapsuleGeometry(args[0], args[1], args[2], args[3]),
  RoundedBoxGeometry: (args) => new RoundedBoxGeometry(args[0], args[1], args[2], args[3], args[4]),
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
}

/** 由 primitive 几何描述创建 BufferGeometry；未知形状抛错（不静默降级）。 */
export function createPrimitiveGeometryObject(geometry: PrimitiveGeometry): THREE.BufferGeometry {
  const definition = getGeometryDefinition(geometry.shape)
  if (!isPrimitiveGeometryDefinition(definition)) {
    throw new Error(`未注册的几何形状: ${(geometry as { shape: string }).shape}`)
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
