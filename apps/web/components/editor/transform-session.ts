'use client'

import * as THREE from 'three'
import { create } from 'zustand'

import { useEditorStore } from './editor-store'
import { parseNumberExpression } from './number-expression'
import { snapDegrees, snapToStep } from './snapping'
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
import { rememberTransform } from './last-transform'
import type { SceneTransform } from '@snap3d/scene'

const MODE_LABELS: Record<TransformMode, string> = {
  translate: 'editorToolTranslate',
  rotate: 'editorToolRotate',
  scale: 'editorToolScale',
}

interface TransformSessionState {
  /** 命令触发的待开始请求；由画布控制器读取相机后真正开始。 */
  request: { mode: TransformMode; nonce: number } | null
  active: boolean
  mode: TransformMode
  axis: TransformAxis | null
  exclude: boolean
  numeric: string
  /** 指针推导出的值：平移为米、旋转为度、缩放为倍数。 */
  pointerValue: number
  freeDelta: [number, number, number] | null
  viewAxis: [number, number, number]
  pivot: [number, number, number] | null
  /** 选中范围的组合包围盒，用于吸附采样。 */
  box: { min: [number, number, number]; max: [number, number, number] } | null
  status: string

  requestTransform: (mode: TransformMode) => void
  begin: (
    mode: TransformMode,
    viewAxis: [number, number, number],
    viewQuaternion?: [number, number, number, number],
  ) => boolean
  setAxis: (axis: TransformAxis | null, exclude?: boolean) => void
  appendNumeric: (char: string) => void
  backspaceNumeric: () => void
  setPointer: (value: number, freeDelta?: [number, number, number] | null) => void
  commit: () => void
  cancel: () => void
  reset: () => void
}

function modeLabel(mode: TransformMode): string {
  return MODE_LABELS[mode]
}

function transformItems(
  basis: TransformBasis,
  mode: TransformMode,
  axis: TransformAxis | null,
  exclude: boolean,
  value: number,
  viewAxis: [number, number, number],
  freeDelta: [number, number, number] | null,
): Array<{ id: string; transform: SceneTransform }> {
  if (mode === 'translate') {
    if (!axis && freeDelta) return translateTransforms(basis, null, 0, freeDelta)
    if (!axis) {
      const direction = axisVector(
        Math.abs(viewAxis[0]) >= Math.abs(viewAxis[1]) &&
          Math.abs(viewAxis[0]) >= Math.abs(viewAxis[2])
          ? 'x'
          : Math.abs(viewAxis[1]) >= Math.abs(viewAxis[2])
            ? 'y'
            : 'z',
      )
      return translateTransforms(basis, null, 0, [
        direction.x * value,
        direction.y * value,
        direction.z * value,
      ])
    }
    return translateTransforms(basis, axis, value)
  }
  if (mode === 'rotate') {
    const vector = axis
      ? axisVector(axis)
      : new THREE.Vector3(viewAxis[0], viewAxis[1], viewAxis[2]).normalize()
    return rotateTransforms(basis, vector, (value * Math.PI) / 180)
  }
  return scaleTransforms(basis, axis, value, exclude)
}

export const useTransformSession = create<TransformSessionState>((set, get) => {
  // basis 只服务于当前会话，放在闭包里避免进入 React 渲染。
  let basis: TransformBasis | null = null

  const applyPreview = () => {
    const state = get()
    if (!state.active || !basis) return
    const editor = useEditorStore.getState()
    const scene = editor.scene
    if (!scene) return

    let value = state.pointerValue
    if (state.numeric.trim() !== '') {
      const parsed = parseNumberExpression(state.numeric, { metersPerDisplayUnit: 1 })
      if (parsed === null) return
      value = parsed
    }

    if (state.mode === 'translate' && state.axis && editor.snapEnabled && !state.numeric) {
      value = snapToStep(value, scene.editor.snap.translate)
    }
    if (state.mode === 'rotate' && state.axis && editor.snapEnabled && !state.numeric) {
      value = snapDegrees(value, scene.editor.snap.rotate)
    }
    if (state.mode === 'scale' && editor.snapEnabled && !state.numeric && state.pointerValue > 0) {
      value = snapToStep(value, scene.editor.snap.scale)
    }

    const items = transformItems(
      basis,
      state.mode,
      state.axis,
      state.exclude,
      value,
      state.viewAxis,
      state.freeDelta,
    )
    if (items.length > 0) editor.setTransforms(items, { record: false })
    set({ pointerValue: state.mode === 'translate' && !state.axis ? state.pointerValue : value })
    return value
  }

  return {
    request: null,
    active: false,
    mode: 'translate',
    axis: null,
    exclude: false,
    numeric: '',
    pointerValue: 0,
    freeDelta: null,
    viewAxis: [0, 0, -1],
    pivot: null,
    box: null,
    status: 'idle',

    requestTransform: (mode) =>
      set((state) => ({ request: { mode, nonce: (state.request?.nonce ?? 0) + 1 } })),

    begin: (mode, viewAxis, viewQuaternion) => {
      const editor = useEditorStore.getState()
      const scene = editor.scene
      if (!scene || editor.selectedIds.size === 0) return false
      const nextBasis = captureTransformBasis(scene, editor.selectedIds, {
        pivotMode: editor.pivotMode,
        cursor: editor.cursor,
        orientation: editor.orientation,
        viewQuaternion: viewQuaternion ? new THREE.Quaternion(...viewQuaternion) : undefined,
        activeId: editor.selectedId,
      })
      if (nextBasis.items.length === 0) return false
      basis = nextBasis
      editor.beginInteraction(modeLabel(mode))
      set({
        active: true,
        mode,
        axis: null,
        exclude: false,
        numeric: '',
        pointerValue: mode === 'scale' ? 1 : 0,
        freeDelta: null,
        viewAxis,
        pivot: [nextBasis.pivot.x, nextBasis.pivot.y, nextBasis.pivot.z],
        box: {
          min: [nextBasis.box.min.x, nextBasis.box.min.y, nextBasis.box.min.z],
          max: [nextBasis.box.max.x, nextBasis.box.max.y, nextBasis.box.max.z],
        },
        status: 'active',
      })
      return true
    },

    setAxis: (axis, exclude = false) => {
      const state = get()
      if (!state.active) return
      // 再次按同一轴（无 Shift）取消约束，符合 Blender 的切换语义。
      const nextAxis = state.axis === axis && !exclude ? null : axis
      set({ axis: nextAxis, exclude: nextAxis ? exclude : false, numeric: '' })
      applyPreview()
    },

    appendNumeric: (char) => {
      const state = get()
      if (!state.active) return
      if (!/[0-9.+\-*/()]/.test(char)) return
      set({ numeric: `${state.numeric}${char}` })
      applyPreview()
    },

    backspaceNumeric: () => {
      const state = get()
      if (!state.active || state.numeric === '') return
      set({ numeric: state.numeric.slice(0, -1) })
      applyPreview()
    },

    setPointer: (value, freeDelta) => {
      const state = get()
      if (!state.active) return
      set({ pointerValue: value, freeDelta: freeDelta ?? null })
      applyPreview()
    },

    commit: () => {
      const state = get()
      if (!state.active || !basis) return
      const editor = useEditorStore.getState()
      const baseScene = editor.interactionStart
      let value = state.pointerValue
      if (state.numeric.trim() !== '') {
        const parsed = parseNumberExpression(state.numeric, { metersPerDisplayUnit: 1 })
        if (parsed !== null) value = parsed
      }
      if (baseScene) {
        rememberTransform({
          mode: state.mode,
          axis: state.axis,
          exclude: state.exclude,
          value,
          viewAxis: state.viewAxis,
          freeDelta: state.freeDelta,
          baseScene,
          ids: basis.items.map((item) => item.id),
        })
      }
      editor.endInteraction()
      useEditorStore.getState().setSnapIndicator(null)
      basis = null
      set({ active: false, request: null, numeric: '', status: 'idle', pivot: null, box: null })
    },

    cancel: () => {
      if (!get().active) return
      useEditorStore.getState().cancelInteraction()
      useEditorStore.getState().setSnapIndicator(null)
      basis = null
      set({
        active: false,
        request: null,
        numeric: '',
        freeDelta: null,
        axis: null,
        exclude: false,
        status: 'idle',
        pivot: null,
        box: null,
      })
    },

    reset: () => {
      basis = null
      set({
        active: false,
        request: null,
        numeric: '',
        freeDelta: null,
        axis: null,
        exclude: false,
        pointerValue: 0,
        status: 'idle',
        pivot: null,
        box: null,
      })
    },
  }
})

/** 模态状态下拦截按键；返回 true 表示事件已被消费。 */
export function handleTransformSessionKey(event: KeyboardEvent): boolean {
  const state = useTransformSession.getState()
  if (!state.active) return false

  if (event.key === 'Escape') {
    event.preventDefault()
    state.cancel()
    return true
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    state.commit()
    return true
  }
  if (event.key === 'Backspace') {
    event.preventDefault()
    state.backspaceNumeric()
    return true
  }
  const axisKeys: Record<string, TransformAxis> = { x: 'x', y: 'y', z: 'z' }
  const axis = axisKeys[event.key.toLowerCase()]
  if (axis && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    state.setAxis(axis, event.shiftKey)
    return true
  }
  if (event.key.length === 1 && /[0-9.+\-*/()]/.test(event.key)) {
    event.preventDefault()
    state.appendNumeric(event.key)
    return true
  }
  // 模态期间吞掉其余单键，避免触发工具切换等命令。
  if (!event.metaKey && !event.ctrlKey && event.key.length === 1) {
    event.preventDefault()
    return true
  }
  return false
}
