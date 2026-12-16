'use client'

import * as THREE from 'three'

import { getNode, type Scene, type SceneTransform } from '@snap3d/scene'

import { useEditorStore } from './editor-store'
import {
  axisVector,
  captureTransformBasis,
  rotateTransforms,
  scaleTransforms,
  translateTransforms,
  type TransformAxis,
  type TransformBasis,
  type TransformMode,
} from './transform-math'

export interface TransformSpec {
  mode: TransformMode
  axis: TransformAxis | null
  exclude: boolean
  value: number
  viewAxis: [number, number, number]
  freeDelta: [number, number, number] | null
  baseScene: Scene
  ids: string[]
}

let lastTransform: TransformSpec | null = null

function dominantViewAxis(viewAxis: [number, number, number]): TransformAxis {
  const [x, y, z] = viewAxis.map((item) => Math.abs(item))
  if (x >= y && x >= z) return 'x'
  if (y >= z) return 'y'
  return 'z'
}

function computeItems(
  basis: TransformBasis,
  spec: Omit<TransformSpec, 'baseScene' | 'ids'>,
  value: number,
): Array<{ id: string; transform: SceneTransform }> {
  if (spec.mode === 'translate') {
    if (!spec.axis) {
      if (spec.freeDelta && value === spec.value) {
        return translateTransforms(basis, null, 0, spec.freeDelta)
      }
      const direction = axisVector(dominantViewAxis(spec.viewAxis))
      return translateTransforms(basis, null, 0, [
        direction.x * value,
        direction.y * value,
        direction.z * value,
      ])
    }
    return translateTransforms(basis, spec.axis, value)
  }
  if (spec.mode === 'rotate') {
    const vector = spec.axis
      ? axisVector(spec.axis)
      : new THREE.Vector3(...spec.viewAxis).normalize()
    return rotateTransforms(basis, vector, (value * Math.PI) / 180)
  }
  return scaleTransforms(basis, spec.axis, value, spec.exclude)
}

function sceneWithTransforms(
  scene: Scene,
  items: Array<{ id: string; transform: SceneTransform }>,
): Scene {
  if (items.length === 0) return scene
  const transforms = new Map(items.map((item) => [item.id, item.transform]))
  return {
    ...scene,
    nodes: scene.nodes.map((node) => {
      const transform = transforms.get(node.id)
      return transform ? { ...node, transform } : node
    }),
    meta: { ...scene.meta, updatedAt: new Date().toISOString() },
  }
}

export function rememberTransform(spec: TransformSpec): void {
  lastTransform = spec
}

export function getLastTransform(): TransformSpec | null {
  return lastTransform
}

/** 在当前场景上重复上次变换（Shift+R）；沿用当前选择，无选择时用原对象。 */
export function repeatLastTransform(): boolean {
  const spec = lastTransform
  const editor = useEditorStore.getState()
  const scene = editor.scene
  if (!spec || !scene) return false

  const selected = [...editor.selectedIds].filter((id) => getNode(scene, id) !== null)
  const ids = selected.length > 0 ? selected : spec.ids.filter((id) => getNode(scene, id) !== null)
  if (ids.length === 0) return false

  const basis = captureTransformBasis(scene, ids)
  if (basis.items.length === 0) return false
  const items = computeItems(basis, spec, spec.value)
  const next = sceneWithTransforms(scene, items)
  editor.applyScene(next, { label: 'editorRepeatLast' })
  lastTransform = {
    ...spec,
    baseScene: next,
    ids: items.map((item) => item.id),
  }
  return true
}

/** F9 调整上次：从上次提交前的快照重新求值，避免叠加。 */
export function adjustLastTransform(value: number): boolean {
  const spec = lastTransform
  const editor = useEditorStore.getState()
  if (!spec || !Number.isFinite(value)) return false

  const ids = spec.ids.filter((id) => getNode(spec.baseScene, id) !== null)
  if (ids.length === 0) return false
  const basis = captureTransformBasis(spec.baseScene, ids)
  if (basis.items.length === 0) return false
  const items = computeItems(basis, spec, value)
  const next = sceneWithTransforms(spec.baseScene, items)
  editor.applyScene(next, { label: 'editorAdjustLast' })
  lastTransform = { ...spec, value, baseScene: next }
  return true
}
