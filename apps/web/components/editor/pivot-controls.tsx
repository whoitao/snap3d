'use client'

import { CircleDot, Crosshair, Move3d } from 'lucide-react'

import { useWebPreferences } from '@/components/preferences-provider'
import { SelectField } from '@/components/select-field'

import { useEditorStore, type PivotMode, type TransformOrientation } from './editor-store'

/**
 * M3-7：枢轴/坐标系/比例编辑入口。
 * 枢轴与 3D 光标都是编辑器瞬态，不写入 Scene。
 */
export function PivotControls() {
  const { messages } = useWebPreferences()
  const selectedId = useEditorStore((state) => state.selectedId)
  const pivotMode = useEditorStore((state) => state.pivotMode)
  const orientation = useEditorStore((state) => state.orientation)
  const proportional = useEditorStore((state) => state.proportional)
  const proportionalRadius = useEditorStore((state) => state.proportionalRadius)
  const cursor = useEditorStore((state) => state.cursor)
  const setPivotMode = useEditorStore((state) => state.setPivotMode)
  const setOrientation = useEditorStore((state) => state.setOrientation)
  const setProportional = useEditorStore((state) => state.setProportional)
  const setCursor = useEditorStore((state) => state.setCursor)
  const resetCursor = useEditorStore((state) => state.resetCursor)

  if (!selectedId) return null

  const snapCursor = () => {
    const state = useEditorStore.getState()
    if (!state.scene || !state.selectedId) return
    const node = state.scene.nodes.find((item) => item.id === state.selectedId)
    if (!node) return
    setCursor(node.transform.position)
  }

  return (
    <div className="pivot-controls" role="group" aria-label={messages.editorPivotTitle}>
      <div className="pivot-control">
        <span>{messages.editorPivotTitle}</span>
        <SelectField
          ariaLabel={messages.editorPivotTitle}
          value={pivotMode}
          options={[
            { value: 'median', label: messages.editorPivotMedian },
            { value: 'individual', label: messages.editorPivotIndividual },
            { value: 'cursor', label: messages.editorPivotCursor },
            { value: 'active', label: messages.editorPivotActive },
          ]}
          onChange={(value) => setPivotMode(value as PivotMode)}
        />
      </div>
      <div className="pivot-control">
        <span>{messages.editorOrientation}</span>
        <SelectField
          ariaLabel={messages.editorOrientation}
          value={orientation}
          options={[
            { value: 'world', label: messages.editorOrientationWorld },
            { value: 'local', label: messages.editorOrientationLocal },
            { value: 'normal', label: messages.editorOrientationNormal },
            { value: 'view', label: messages.editorOrientationView },
          ]}
          onChange={(value) => setOrientation(value as TransformOrientation)}
        />
      </div>
      <button
        type="button"
        className={proportional ? 'editor-overlay-icon is-active' : 'editor-overlay-icon'}
        title={messages.editorProportional}
        aria-label={messages.editorProportional}
        aria-pressed={proportional}
        onClick={() => setProportional(!proportional)}
      >
        <Move3d size={14} aria-hidden="true" />
      </button>
      {proportional && (
        <label className="pivot-radius">
          <span>{messages.editorProportionalRadius}</span>
          <input
            type="range"
            min={0.01}
            max={2}
            step={0.01}
            value={proportionalRadius}
            onChange={(event) => setProportional(true, Number(event.target.value))}
          />
          <output>{proportionalRadius.toFixed(2)}</output>
        </label>
      )}
      <button
        type="button"
        className="editor-overlay-icon"
        title={messages.editorCursorSnap}
        aria-label={messages.editorCursorSnap}
        onClick={snapCursor}
      >
        <Crosshair size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="editor-overlay-icon"
        title={`${messages.editorPivotCursor} ${cursor.map((v) => v.toFixed(2)).join(', ')} · ${messages.editorCursorReset}`}
        aria-label={messages.editorCursorReset}
        onClick={resetCursor}
      >
        <CircleDot size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
