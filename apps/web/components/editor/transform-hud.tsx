'use client'

import { useWebPreferences } from '@/components/preferences-provider'

import { useEditorStore } from './editor-store'
import { useTransformSession } from './transform-session'

function numberOf(value: number, mode: 'translate' | 'rotate' | 'scale'): string {
  if (!Number.isFinite(value)) return '—'
  if (mode === 'rotate') return `${value.toFixed(1)}°`
  if (mode === 'scale') return `×${value.toFixed(3)}`
  return `${value.toFixed(3)} m`
}

/**
 * 模态变换 HUD：显示模式、轴约束、数值缓冲与操作提示。
 * 数字优先于指针位移；吸附命中时显示目标类型。
 */
export function TransformHud() {
  const { messages } = useWebPreferences()
  const active = useTransformSession((state) => state.active)
  const mode = useTransformSession((state) => state.mode)
  const axis = useTransformSession((state) => state.axis)
  const exclude = useTransformSession((state) => state.exclude)
  const numeric = useTransformSession((state) => state.numeric)
  const pointerValue = useTransformSession((state) => state.pointerValue)
  const snapIndicator = useEditorStore((state) => state.snapIndicator)

  if (!active) return null

  const modeLabel =
    mode === 'translate'
      ? messages.editorToolTranslate
      : mode === 'rotate'
        ? messages.editorToolRotate
        : messages.editorToolScale
  const axisLabel = axis
    ? exclude
      ? messages.editorTransformExclude.replace('{axis}', axis.toUpperCase())
      : axis.toUpperCase()
    : messages.editorTransformFree
  const snapLabel = snapIndicator
    ? `${messages.editorSnap} · ${
        snapIndicator.kind === 'vertex'
          ? messages.editorSnapVertex
          : snapIndicator.kind === 'edge'
            ? messages.editorSnapEdge
            : snapIndicator.kind === 'face'
              ? messages.editorSnapFace
              : snapIndicator.kind === 'midpoint'
                ? messages.editorSnapMidpoint
                : messages.editorSnapCenter
      }`
    : null

  return (
    <div className="transform-hud" role="status">
      <span className="transform-hud-mode">{modeLabel}</span>
      <span className="transform-hud-axis">{axisLabel}</span>
      <span className="transform-hud-value">{numeric || numberOf(pointerValue, mode)}</span>
      {snapLabel && <span className="transform-hud-snap">{snapLabel}</span>}
      <span className="transform-hud-keys">X/Y/Z · Shift+XYZ · Enter · Esc</span>
    </div>
  )
}
