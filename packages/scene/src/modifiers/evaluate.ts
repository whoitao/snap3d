import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three-stdlib'
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg'

import type { SceneMaterial, SceneNode } from '../schema'
import {
  isModelGeometry,
  type MeshSceneNodeV3,
  type ModelGeometry,
  type SceneV3,
} from '../schema-v3'
import { createGeometryObject } from '../geometry'
import type { ProceduralGeometryOptions } from '../procedural'
import {
  arrayGeometry,
  clipGeometry,
  mirrorGeometry,
  solidifyGeometry,
  subdivideGeometry,
  type ClipBounds,
} from './geometry-ops'

/**
 * M2：UV 投影。
 *
 * - `uv` 保留原 UV；
 * - `box` 按主导法线轴选择平面，把局部坐标除以 `scale`（米/次）作为 UV；
 * - `triplanar` 在渲染层由着色器做三平面混合，导出时降级为同一套 box UV，
 *   保证 GLB 至少有可用 UV。
 *
 * 这里只处理 position / normal / uv 三个属性，避免布尔结果缺少 UV 时导出失败。
 */
export function projectBoxUvs(geometry: THREE.BufferGeometry, scale = 1): void {
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1
  const position = geometry.getAttribute('position')
  if (!position) return

  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
  const normal = geometry.getAttribute('normal')

  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const nx = normal ? Math.abs(normal.getX(i)) : 0
    const ny = normal ? Math.abs(normal.getY(i)) : 1
    const nz = normal ? Math.abs(normal.getZ(i)) : 0

    let u: number
    let v: number
    if (nx >= ny && nx >= nz) {
      u = z / safeScale
      v = y / safeScale
    } else if (ny >= nx && ny >= nz) {
      u = x / safeScale
      v = z / safeScale
    } else {
      u = x / safeScale
      v = y / safeScale
    }
    uv[i * 2] = u
    uv[i * 2 + 1] = v
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.attributes.uv.needsUpdate = true
}

/** 读取节点的主材质（材质槽优先，其次 materialId）。 */
export function primaryMaterialId(node: MeshSceneNodeV3): string | null {
  if (node.materialSlots && node.materialSlots.length > 0) return node.materialSlots[0] ?? null
  return node.materialId
}

export function readProjection(
  node: MeshSceneNodeV3,
  materials: Readonly<Record<string, SceneMaterial>>,
): { projection: 'uv' | 'box' | 'triplanar'; scale: number } {
  const id = primaryMaterialId(node)
  const material = id ? materials[id] : undefined
  const projection = material?.projection ?? 'uv'
  return { projection, scale: material?.projectionScale ?? 1 }
}

/**
 * 按 geometry group 写 materialIndex；不保存 group 的 start/count，
 * 几何重算后由这里重新派生，避免参数变化后范围失效。
 */
export function applyGroupSlots(
  geometry: THREE.BufferGeometry,
  groupSlots: readonly number[] | undefined,
  slotCount: number | undefined,
): void {
  if (geometry.groups.length === 0) {
    const count = geometry.index ? geometry.index.count : geometry.getAttribute('position')?.count
    if (count) geometry.addGroup(0, count, 0)
  }
  if (!groupSlots || !slotCount || slotCount <= 0) {
    for (const group of geometry.groups) group.materialIndex = 0
    return
  }
  geometry.groups.forEach((group, index) => {
    const slot = groupSlots[index]
    group.materialIndex = slot !== undefined && slot >= 0 && slot < slotCount ? slot : 0
  })
}

/**
 * 面级材质：faceSlots 按三角面索引给出槽位，构建时合并为连续 group。
 * 面数不匹配（修改器改变拓扑）时返回 false，调用方回退到 groupSlots。
 */
export function applyFaceSlots(
  geometry: THREE.BufferGeometry,
  faceSlots: readonly number[] | undefined,
  slotCount: number | undefined,
): boolean {
  if (!faceSlots || faceSlots.length === 0 || !slotCount || slotCount <= 0) return false
  const indexCount = geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0
  if (indexCount !== faceSlots.length * 3) return false

  // 按槽重排三角面，使每个材质只产生一个连续 group；
  // 否则交错的面会让 GLTFExporter 生成大量同材质 primitive。
  const buckets = new Map<number, number[]>()
  for (let face = 0; face < faceSlots.length; face += 1) {
    const slot = faceSlots[face]!
    const safe = slot >= 0 && slot < slotCount ? slot : 0
    const bucket = buckets.get(safe) ?? []
    bucket.push(face)
    buckets.set(safe, bucket)
  }
  const orderedSlots = [...buckets.keys()].sort((a, b) => a - b)
  const index = geometry.index
  if (!index) return false
  const source = index.array
  const target = source.slice()
  let offset = 0
  const groups: Array<{ start: number; count: number; slot: number }> = []
  for (const slot of orderedSlots) {
    const faces = buckets.get(slot)!
    const start = offset
    for (const face of faces) {
      target[offset] = source[face * 3]!
      target[offset + 1] = source[face * 3 + 1]!
      target[offset + 2] = source[face * 3 + 2]!
      offset += 3
    }
    groups.push({ start, count: offset - start, slot })
  }
  index.array.set(target)
  index.needsUpdate = true
  geometry.clearGroups()
  for (const group of groups) geometry.addGroup(group.start, group.count, group.slot)
  return true
}

/**
 * 修改器求值结果。
 * `geometry` 由求值器持有，调用方必须在结束后 dispose；`issues` 用于 UI 徽标与导出预检。
 */
export interface EvaluatedMesh {
  nodeId: string
  geometry: THREE.BufferGeometry
  issues: ModifierIssue[]
  /** 被布尔/裁剪引用、应在渲染/导出中隐藏的操作数节点。 */
  operandIds: string[]
  /** 是否经过至少一次布尔；倒角据此判断能否走盒子快速路径。 */
  hasBoolean: boolean
  cacheKey: string
}

export type ModifierIssueCode =
  | 'missing_operand'
  | 'cycle'
  | 'boolean_failed'
  | 'clip_failed'
  | 'bevel_unsupported'
  | 'bevel_failed'
  | 'mirror_failed'
  | 'array_failed'
  | 'solidify_failed'
  | 'subdivision_too_large'
  | 'model_missing'
  | 'invalid_geometry'

export interface ModifierIssue {
  code: ModifierIssueCode
  nodeId: string
  modifierId?: string
  message: string
}

export interface EvaluateSceneOptions {
  resolveModel?: (geometry: ModelGeometry) => Promise<THREE.BufferGeometry | null>
  /** 只求值这些节点；布尔依赖的操作数会自动加入。undefined 表示全部 mesh。 */
  nodeIds?: readonly string[]
  geometryOptions?: ProceduralGeometryOptions
}

function composeLocalTransform(node: SceneNode): THREE.Matrix4 {
  const position = new THREE.Vector3().fromArray(node.transform.position as number[])
  const quaternion = new THREE.Quaternion().fromArray(node.transform.rotation as number[])
  const scale = new THREE.Vector3().fromArray(node.transform.scale as number[])
  return new THREE.Matrix4().compose(position, quaternion, scale)
}

/** 扁平 parentId 列表 → 世界矩阵；对损坏的父子环做保护，不让求值卡死。 */
export function buildWorldMatrices(nodes: readonly SceneNode[]): Map<string, THREE.Matrix4> {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const matrices = new Map<string, THREE.Matrix4>()
  const visiting = new Set<string>()

  const resolve = (id: string): THREE.Matrix4 => {
    const cached = matrices.get(id)
    if (cached) return cached
    const node = byId.get(id)
    if (!node) return new THREE.Matrix4()
    if (visiting.has(id)) return new THREE.Matrix4()
    visiting.add(id)
    const parent = node.parentId ? resolve(node.parentId) : new THREE.Matrix4()
    const matrix = parent.multiply(composeLocalTransform(node))
    matrices.set(id, matrix)
    visiting.delete(id)
    return matrix
  }

  for (const node of nodes) resolve(node.id)
  return matrices
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function boxSize(node: MeshSceneNodeV3): [number, number, number] | null {
  if (node.geometry.kind !== 'primitive' || node.geometry.shape !== 'box') return null
  const params = node.geometry.params as Record<string, unknown>
  return [
    Math.max(0.0001, finite(params.width, 1)),
    Math.max(0.0001, finite(params.height, 1)),
    Math.max(0.0001, finite(params.depth, 1)),
  ]
}

function createBeveledBox(node: MeshSceneNodeV3, radius: number, segments: number) {
  const size = boxSize(node)
  if (!size) return null
  const [width, height, depth] = size
  const safeRadius = Math.min(radius, Math.min(width, height, depth) / 2 - 0.0001)
  if (safeRadius <= 0) return null
  // 只对盒子做受控倒角；布尔结果/自由网格返回 unsupported，由调用方提示。
  return new RoundedBoxGeometry(width, height, depth, segments, safeRadius)
}

function prepareForCsg(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const prepared = geometry.clone()
  prepared.clearGroups()
  if (!prepared.getAttribute('normal')) prepared.computeVertexNormals()
  if (!prepared.getAttribute('uv')) {
    const count = prepared.getAttribute('position')?.count ?? 0
    prepared.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
  }
  return prepared
}

function csg(
  target: THREE.BufferGeometry,
  operand: THREE.BufferGeometry,
  relative: THREE.Matrix4,
  operation: 'difference' | 'union' | 'intersect',
): THREE.BufferGeometry | null {
  try {
    const targetGeometry = prepareForCsg(target)
    const operandGeometry = prepareForCsg(operand)
    operandGeometry.applyMatrix4(relative)

    const a = new Brush(targetGeometry)
    const b = new Brush(operandGeometry)
    a.updateMatrixWorld()
    b.updateMatrixWorld()

    const evaluator = new Evaluator()
    evaluator.attributes = ['position', 'normal', 'uv']
    evaluator.useGroups = false
    const op =
      operation === 'union' ? ADDITION : operation === 'intersect' ? INTERSECTION : SUBTRACTION
    const result = evaluator.evaluate(a, b, op)
    const geometry = result.geometry.clone()
    geometry.clearGroups()
    geometry.computeVertexNormals()

    targetGeometry.dispose()
    operandGeometry.dispose()
    result.geometry.dispose()
    return geometry
  } catch {
    return null
  }
}

function clipOperandBounds(geometry: THREE.BufferGeometry): ClipBounds | null {
  const position = geometry.getAttribute('position')
  if (!position || position.count === 0) return null
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box || box.isEmpty()) return null
  const min: [number, number, number] = [box.min.x, box.min.y, box.min.z]
  const max: [number, number, number] = [box.max.x, box.max.y, box.max.z]
  if (
    !Number.isFinite(min[0] + min[1] + min[2] + max[0] + max[1] + max[2]) ||
    max[0] <= min[0] ||
    max[1] <= min[1] ||
    max[2] <= min[2]
  ) {
    return null
  }
  return { min, max }
}

function geometrySignature(node: MeshSceneNodeV3): string {
  return JSON.stringify(node.geometry)
}

function modifierSignature(node: MeshSceneNodeV3): string {
  return JSON.stringify(node.modifiers ?? [])
}

/**
 * 求值缓存键。真正的缓存由调用方持有（每次 build / 每次页面租约），
 * 但键必须包含操作数结果与变换，操作数改动时级联失效。
 */
export function modifierCacheKey(
  node: MeshSceneNodeV3,
  operandKeys: readonly string[] = [],
  world?: THREE.Matrix4,
): string {
  const transform = world
    ? Array.from(world.elements)
        .map((v) => v.toFixed(6))
        .join(',')
    : ''
  return [
    node.id,
    geometrySignature(node),
    modifierSignature(node),
    operandKeys.join('|'),
    node.materialSlots?.join(',') ?? '',
    node.groupSlots?.join(',') ?? '',
    node.faceSlots?.join(',') ?? '',
    transform,
  ].join('::')
}

async function createBaseGeometry(
  node: MeshSceneNodeV3,
  options: EvaluateSceneOptions,
): Promise<{ geometry: THREE.BufferGeometry; issue?: ModifierIssue }> {
  if (isModelGeometry(node.geometry)) {
    const geometry = await options.resolveModel?.(node.geometry)
    if (!geometry) {
      return {
        geometry: new THREE.BufferGeometry(),
        issue: {
          code: 'model_missing',
          nodeId: node.id,
          message: '导入模型缺失，无法求值修改器',
        },
      }
    }
    return { geometry }
  }
  try {
    return { geometry: createGeometryObject(node.geometry, options.geometryOptions) }
  } catch {
    return {
      geometry: new THREE.BufferGeometry(),
      issue: {
        code: 'invalid_geometry',
        nodeId: node.id,
        message: '基础几何创建失败',
      },
    }
  }
}

/**
 * 按节点顺序求值修改器。
 *
 * 求值顺序与数组顺序一致；布尔操作数递归求值并缓存。任何一步失败都保留
 * 上一层几何并记录 issue，UI/导出据此提示，而不是白屏。
 */
export async function evaluateSceneMeshes(
  scene: Pick<SceneV3, 'nodes' | 'materials'>,
  options: EvaluateSceneOptions = {},
): Promise<Map<string, EvaluatedMesh>> {
  const meshes = new Map<string, MeshSceneNodeV3>()
  for (const node of scene.nodes) {
    if (node.type === 'mesh') meshes.set(node.id, node)
  }
  const worldMatrices = buildWorldMatrices(scene.nodes as unknown as SceneNode[])
  const results = new Map<string, EvaluatedMesh>()
  const pending = new Map<string, Promise<EvaluatedMesh>>()
  const stack = new Set<string>()
  const requested = options.nodeIds ? new Set(options.nodeIds) : null

  const evaluateNode = async (nodeId: string): Promise<EvaluatedMesh> => {
    const cached = results.get(nodeId)
    if (cached) return cached
    const existing = pending.get(nodeId)
    if (existing) return existing

    const node = meshes.get(nodeId)
    if (!node) {
      return {
        nodeId,
        geometry: new THREE.BufferGeometry(),
        issues: [
          {
            code: 'missing_operand',
            nodeId,
            message: `布尔操作数不存在或不是网格：${nodeId}`,
          },
        ],
        operandIds: [],
        hasBoolean: false,
        cacheKey: nodeId,
      }
    }
    if (stack.has(nodeId)) {
      return {
        nodeId,
        geometry: new THREE.BufferGeometry(),
        issues: [{ code: 'cycle', nodeId, message: `布尔修改器存在循环引用：${nodeId}` }],
        operandIds: [],
        hasBoolean: false,
        cacheKey: nodeId,
      }
    }

    const promise = (async (): Promise<EvaluatedMesh> => {
      stack.add(nodeId)
      const base = await createBaseGeometry(node, options)
      let geometry = base.geometry
      let hasBoolean = false
      let topologyChanged = false
      const issues: ModifierIssue[] = base.issue ? [base.issue] : []
      const operandIds: string[] = []
      const operandKeys: string[] = []

      for (const modifier of node.modifiers ?? []) {
        if (!modifier.enabled) continue
        if (modifier.type === 'boolean') {
          operandIds.push(modifier.operandNodeId)
          const operand = await evaluateNode(modifier.operandNodeId)
          operandKeys.push(operand.cacheKey)
          if (
            operand.issues.some(
              (issue) => issue.code === 'missing_operand' || issue.code === 'cycle',
            )
          ) {
            issues.push({
              code: 'missing_operand',
              nodeId,
              modifierId: modifier.id,
              message: `布尔操作数不可用：${modifier.operandNodeId}`,
            })
            continue
          }
          const targetWorld = worldMatrices.get(nodeId) ?? new THREE.Matrix4()
          const operandWorld = worldMatrices.get(modifier.operandNodeId) ?? new THREE.Matrix4()
          const relative = targetWorld.clone().invert().multiply(operandWorld)
          const result = csg(geometry, operand.geometry, relative, modifier.operation)
          if (!result) {
            issues.push({
              code: 'boolean_failed',
              nodeId,
              modifierId: modifier.id,
              message: '布尔求值失败，已保留上一层几何',
            })
            continue
          }
          geometry.dispose()
          geometry = result
          hasBoolean = true
          continue
        }

        if (modifier.type === 'clip') {
          operandIds.push(modifier.operandNodeId)
          const operand = await evaluateNode(modifier.operandNodeId)
          operandKeys.push(operand.cacheKey)
          if (
            operand.issues.some(
              (issue) => issue.code === 'missing_operand' || issue.code === 'cycle',
            )
          ) {
            issues.push({
              code: 'missing_operand',
              nodeId,
              modifierId: modifier.id,
              message: `裁剪操作数不可用：${modifier.operandNodeId}`,
            })
            continue
          }
          const bounds = clipOperandBounds(operand.geometry)
          if (!bounds) {
            issues.push({
              code: 'clip_failed',
              nodeId,
              modifierId: modifier.id,
              message: '裁剪包围盒无效，已保留上一层几何',
            })
            continue
          }
          const targetWorld = worldMatrices.get(nodeId) ?? new THREE.Matrix4()
          const operandWorld = worldMatrices.get(modifier.operandNodeId) ?? new THREE.Matrix4()
          const relative = targetWorld.clone().invert().multiply(operandWorld)
          const clipped = clipGeometry(geometry, bounds, relative, modifier.keep)
          if (!clipped) {
            issues.push({
              code: 'clip_failed',
              nodeId,
              modifierId: modifier.id,
              message: '裁剪求值失败，已保留上一层几何',
            })
            continue
          }
          geometry.dispose()
          geometry = clipped
          topologyChanged = true
          continue
        }

        if (modifier.type === 'bevel') {
          if (hasBoolean || topologyChanged || !boxSize(node)) {
            issues.push({
              code: 'bevel_unsupported',
              nodeId,
              modifierId: modifier.id,
              message: '倒角目前只支持盒子/凸多面体的受控凸边',
            })
            continue
          }
          const beveled = createBeveledBox(node, modifier.amount, modifier.segments)
          if (!beveled) {
            issues.push({
              code: 'bevel_failed',
              nodeId,
              modifierId: modifier.id,
              message: '倒角参数超出几何尺寸，已保留原几何',
            })
            continue
          }
          geometry.dispose()
          geometry = beveled
          continue
        }

        if (modifier.type === 'mirror') {
          const mirrored = mirrorGeometry(
            geometry,
            modifier.axis,
            modifier.merge,
            modifier.mergeThreshold,
          )
          if (!mirrored) {
            issues.push({
              code: 'mirror_failed',
              nodeId,
              modifierId: modifier.id,
              message: '镜像失败，已保留上一层几何',
            })
            continue
          }
          geometry.dispose()
          geometry = mirrored
          topologyChanged = true
          continue
        }

        if (modifier.type === 'array') {
          const arrayed = arrayGeometry(
            geometry,
            modifier.count,
            modifier.offset as [number, number, number],
            modifier.relative,
          )
          if (!arrayed) {
            issues.push({
              code: 'array_failed',
              nodeId,
              modifierId: modifier.id,
              message: '阵列失败，已保留上一层几何',
            })
            continue
          }
          geometry.dispose()
          geometry = arrayed
          topologyChanged = true
          continue
        }

        if (modifier.type === 'solidify') {
          const solidified = solidifyGeometry(geometry, modifier.thickness, modifier.offset)
          if (!solidified) {
            issues.push({
              code: 'solidify_failed',
              nodeId,
              modifierId: modifier.id,
              message: '加厚失败；请确认几何为闭合或可索引网格',
            })
            continue
          }
          geometry.dispose()
          geometry = solidified
          topologyChanged = true
          continue
        }

        if (modifier.type === 'subdivision') {
          const subdivided = subdivideGeometry(
            geometry,
            modifier.levels,
            modifier.mode === 'smooth',
          )
          if (!subdivided) {
            issues.push({
              code: 'subdivision_too_large',
              nodeId,
              modifierId: modifier.id,
              message: '细分后面数超过 300k，已保留上一层几何；请降低层级',
            })
            continue
          }
          geometry.dispose()
          geometry = subdivided
          topologyChanged = true
        }
      }

      const projection = readProjection(node, scene.materials)
      // 导入模型/布尔结果可能没有 UV：即使投影仍为 uv，也用 box 兜底，
      // 避免贴图在编辑器与 GLB 中完全失效。
      if (!geometry.getAttribute('uv') || projection.projection !== 'uv') {
        projectBoxUvs(geometry, projection.scale)
      }
      const faceApplied = applyFaceSlots(geometry, node.faceSlots, node.materialSlots?.length)
      if (!faceApplied) applyGroupSlots(geometry, node.groupSlots, node.materialSlots?.length)

      const evaluated: EvaluatedMesh = {
        nodeId,
        geometry,
        issues,
        operandIds,
        hasBoolean,
        cacheKey: modifierCacheKey(node, operandKeys, worldMatrices.get(nodeId)),
      }
      results.set(nodeId, evaluated)
      pending.delete(nodeId)
      stack.delete(nodeId)
      return evaluated
    })()

    pending.set(nodeId, promise)
    try {
      return await promise
    } finally {
      stack.delete(nodeId)
    }
  }

  const ids = requested ?? [...meshes.keys()]
  for (const id of ids) await evaluateNode(id)
  return results
}

/** 只求值一个 mesh，供编辑器 React 组件使用；布尔依赖会自动递归。 */
export async function evaluateMeshGeometry(
  node: MeshSceneNodeV3,
  scene: Pick<SceneV3, 'nodes' | 'materials'>,
  options: EvaluateSceneOptions = {},
): Promise<EvaluatedMesh> {
  const results = await evaluateSceneMeshes(scene, { ...options, nodeIds: [node.id] })
  return (
    results.get(node.id) ?? {
      nodeId: node.id,
      geometry: new THREE.BufferGeometry(),
      issues: [],
      operandIds: [],
      hasBoolean: false,
      cacheKey: node.id,
    }
  )
}

/** 释放一次求值产生的所有几何（同一个操作数只释放一次）。 */
export function disposeEvaluatedMeshes(results: Iterable<EvaluatedMesh>): void {
  const disposed = new Set<THREE.BufferGeometry>()
  for (const result of results) {
    if (disposed.has(result.geometry)) continue
    disposed.add(result.geometry)
    result.geometry.dispose()
  }
}

/**
 * M2-7：发布前预检用。求值全部网格后统计真实三角面并立即释放几何，
 * 结果可直接传给 `computeSceneBudget` 的 `evaluation` 选项。
 */
export async function evaluateSceneTriangleStats(
  scene: Pick<SceneV3, 'nodes' | 'materials'>,
  options: EvaluateSceneOptions = {},
): Promise<{ triangles: Record<string, number>; hiddenNodeIds: string[] }> {
  const results = await evaluateSceneMeshes(scene, options)
  const triangles: Record<string, number> = {}
  for (const [nodeId, result] of results) {
    const index = result.geometry.getIndex()
    const position = result.geometry.getAttribute('position')
    const count = index ? index.count : (position?.count ?? 0)
    triangles[nodeId] = Math.max(0, Math.floor(count / 3))
  }
  disposeEvaluatedMeshes(results.values())
  return {
    triangles,
    hiddenNodeIds: [...collectBooleanOperandIds(scene)],
  }
}

/** 找出所有被布尔/裁剪引用的操作数节点，用于渲染层隐藏。 */
export function collectBooleanOperandIds(scene: Pick<SceneV3, 'nodes'>): Set<string> {
  const ids = new Set<string>()
  for (const node of scene.nodes) {
    if (node.type !== 'mesh' || !node.modifiers) continue
    for (const modifier of node.modifiers) {
      if (modifier.type === 'boolean' || modifier.type === 'clip') {
        ids.add(modifier.operandNodeId)
      }
    }
  }
  return ids
}
