'use client'

import type { CustomGeometry, MeshSceneNodeV3, Scene } from '@snap3d/scene'
import {
  createGeometryObject,
  editableMeshFromBufferGeometry,
  evaluateMeshGeometry,
  isCustomGeometry,
  isModelGeometry,
  weldEditableMesh,
  type EditableMesh,
} from '@snap3d/scene'
import * as THREE from 'three'

import { resolveModelGeometry } from '@/lib/model-loader'

import { useEditorStore } from './editor-store'

const ROUND = 1e6

function round(value: number): number {
  return Math.round(value * ROUND) / ROUND
}

/** EditableMesh → 可保存的 custom 几何；坐标/UV/法线统一保留 6 位小数。 */
export function customGeometryFromEditableMesh(
  mesh: EditableMesh,
  source?: CustomGeometry['source'],
): CustomGeometry {
  return {
    kind: 'custom',
    positions: Array.from(mesh.positions, round),
    indices: Array.from(mesh.indices),
    ...(mesh.uvs ? { uvs: Array.from(mesh.uvs, round) } : {}),
    ...(mesh.normals ? { normals: Array.from(mesh.normals, round) } : {}),
    ...(source ? { source } : {}),
  }
}

function sourceOf(node: MeshSceneNodeV3): CustomGeometry['source'] {
  const geometry = node.geometry
  if (isModelGeometry(geometry)) {
    return { kind: 'model', label: geometry.meshKey }
  }
  if (geometry.kind === 'primitive') {
    return { kind: 'primitive', label: geometry.shape }
  }
  if (geometry.kind === 'procedural') {
    return { kind: 'procedural', label: geometry.shape }
  }
  if (geometry.kind === 'sweep') {
    return { kind: 'sweep', label: 'sweep' }
  }
  return undefined
}

/** 读取节点的可编辑网格；非 custom 节点会先按当前几何转换。 */
export function editableMeshFromNode(node: MeshSceneNodeV3): EditableMesh {
  if (isCustomGeometry(node.geometry)) {
    const geometry = node.geometry
    const faceCount = geometry.indices.length / 3
    return {
      positions: Float32Array.from(geometry.positions),
      indices: Uint32Array.from(geometry.indices),
      uvs: geometry.uvs ? Float32Array.from(geometry.uvs) : null,
      normals: geometry.normals ? Float32Array.from(geometry.normals) : null,
      faceSlots:
        node.faceSlots && node.faceSlots.length === faceCount
          ? Uint16Array.from(node.faceSlots)
          : null,
    }
  }
  if (isModelGeometry(node.geometry)) {
    throw new Error('导入模型需要先经过求值器转换')
  }
  const geometry = createGeometryObject(node.geometry)
  try {
    return editableMeshFromBufferGeometry(geometry)
  } finally {
    geometry.dispose()
  }
}

/**
 * 把参数化/导入网格转换为 custom。
 *
 * - 有修改器时先走统一求值器，把修改器结果一起烘焙；
 * - 超过 20k 三角面抛错，由 UI 提示；
 * - 一次 patchNode，因此转换本身可撤销一次。
 */
export async function convertNodeToEditable(
  node: MeshSceneNodeV3,
  scene: Pick<Scene, 'nodes' | 'materials'>,
): Promise<EditableMesh> {
  let mesh: EditableMesh
  if ((node.modifiers?.length ?? 0) > 0 || isModelGeometry(node.geometry)) {
    const evaluated = await evaluateMeshGeometry(node, scene as never, {
      resolveModel: resolveModelGeometry,
    })
    try {
      mesh = editableMeshFromBufferGeometry(evaluated.geometry)
    } finally {
      evaluated.geometry.dispose()
    }
  } else {
    mesh = editableMeshFromNode(node)
  }

  const welded = weldEditableMesh(mesh, 1e-5)
  const geometry = customGeometryFromEditableMesh(welded, sourceOf(node))
  const faceCount = welded.indices.length / 3
  const faceSlots =
    node.materialSlots && welded.faceSlots && welded.faceSlots.length === faceCount
      ? Array.from(welded.faceSlots)
      : undefined

  useEditorStore.getState().patchNode(
    node.id,
    {
      geometry,
      modifiers: undefined,
      faceSlots,
    },
    { label: 'editorMeshEditConverted' },
  )
  return welded
}

/** 把编辑结果写回 Scene；faceSlots 仅在长度与三角面数一致时保留。 */
export function writeEditableMeshToNode(
  node: MeshSceneNodeV3,
  mesh: EditableMesh,
  options: { faceSlots?: boolean; materialSlots?: string[]; label?: string } = {},
): void {
  const geometry = customGeometryFromEditableMesh(mesh, sourceOf(node))
  const faceCount = mesh.indices.length / 3
  const patch: Record<string, unknown> = { geometry }
  if (options.materialSlots) patch.materialSlots = options.materialSlots
  if (options.faceSlots !== false) {
    patch.faceSlots =
      (options.materialSlots ?? node.materialSlots) &&
      mesh.faceSlots &&
      mesh.faceSlots.length === faceCount
        ? Array.from(mesh.faceSlots)
        : undefined
  }
  useEditorStore.getState().patchNode(node.id, patch, { label: options.label ?? 'editorMeshEdit' })
}

export interface SelectionPivot {
  pivot: [number, number, number]
  vertices: Set<number>
}

/** 选择元素 → 顶点集合与枢轴（顶点=自身，边=两端，面=三顶点）。 */
export function selectionVertices(
  mesh: EditableMesh,
  mode: 'vertex' | 'edge' | 'face',
  selected: Iterable<number>,
  edgeVertex: (edge: number) => readonly [number, number] | null,
): SelectionPivot {
  const vertices = new Set<number>()
  for (const index of selected) {
    if (mode === 'vertex') {
      vertices.add(index)
    } else if (mode === 'edge') {
      const pair = edgeVertex(index)
      if (pair) {
        vertices.add(pair[0])
        vertices.add(pair[1])
      }
    } else {
      vertices.add(mesh.indices[index * 3]!)
      vertices.add(mesh.indices[index * 3 + 1]!)
      vertices.add(mesh.indices[index * 3 + 2]!)
    }
  }
  const pivot: [number, number, number] = [0, 0, 0]
  for (const vertex of vertices) {
    pivot[0] += mesh.positions[vertex * 3]!
    pivot[1] += mesh.positions[vertex * 3 + 1]!
    pivot[2] += mesh.positions[vertex * 3 + 2]!
  }
  const count = Math.max(1, vertices.size)
  pivot[0] /= count
  pivot[1] /= count
  pivot[2] /= count
  return { pivot, vertices }
}

export function translationMatrix(delta: readonly [number, number, number]): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(delta[0], delta[1], delta[2])
}

export function rotationMatrix(
  pivot: readonly [number, number, number],
  axis: readonly [number, number, number],
  radians: number,
): THREE.Matrix4 {
  const rotation = new THREE.Matrix4().makeRotationAxis(
    new THREE.Vector3(...axis).normalize(),
    radians,
  )
  return new THREE.Matrix4()
    .makeTranslation(pivot[0], pivot[1], pivot[2])
    .multiply(rotation)
    .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]))
}

export function scalingMatrix(
  pivot: readonly [number, number, number],
  factor: number,
): THREE.Matrix4 {
  return new THREE.Matrix4()
    .makeTranslation(pivot[0], pivot[1], pivot[2])
    .multiply(new THREE.Matrix4().makeScale(factor, factor, factor))
    .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]))
}
