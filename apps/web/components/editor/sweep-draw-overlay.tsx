'use client'

import { Spline } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { pickSweepWorldPoint } from './editor-canvas'

interface DraftPoint {
  screen: [number, number]
  world: [number, number, number]
}

export interface SweepDrawOverlayProps {
  onFinish: (points: Array<[number, number, number]>) => void
  onCancel: () => void
}

/**
 * 曲线管绘制层：覆盖画布，把点击转成世界支点。
 *
 * 之所以不用 R3F 指针事件：绘制时 OrbitControls 与选择逻辑都挂在 canvas 上，
 * 用一层 DOM 覆盖可以彻底避免"想点支点、结果旋转了视角/选中了别的网格"。
 * 预览用 SVG 在屏幕空间画出来，成本与点数都极小；完成时一次性生成几何。
 */
export function SweepDrawOverlay({ onFinish, onCancel }: SweepDrawOverlayProps) {
  const { messages } = useWebPreferences()
  const containerRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<DraftPoint[]>([])
  const [cursor, setCursor] = useState<[number, number] | null>(null)
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })
  const draftRef = useRef<DraftPoint[]>([])
  draftRef.current = draft

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      setSize({ width: element.clientWidth, height: element.clientHeight })
    })
    observer.observe(element)
    setSize({ width: element.clientWidth, height: element.clientHeight })
    return () => observer.disconnect()
  }, [])

  const finish = useCallback(() => {
    if (draftRef.current.length < 2) return
    onFinish(draftRef.current.map((item) => item.world))
  }, [onFinish])

  const cancel = useCallback(() => {
    setDraft([])
    onCancel()
  }, [onCancel])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        finish()
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        cancel()
        return
      }
      if (event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault()
        event.stopPropagation()
        setDraft((current) => current.slice(0, -1))
      }
    }
    // 捕获阶段先于编辑器全局快捷键，避免 Backspace 删节点 / Esc 清空选中。
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [cancel, finish])

  const addPoint = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const screen: [number, number] = [event.clientX - rect.left, event.clientY - rect.top]
    const last = draftRef.current[draftRef.current.length - 1]
    if (last && Math.hypot(last.screen[0] - screen[0], last.screen[1] - screen[1]) < 4) return
    const world = pickSweepWorldPoint(event.clientX, event.clientY)
    if (!world) return
    setDraft((current) => [...current, { screen, world }])
  }

  const polyline = draft.map((item) => `${item.screen[0]},${item.screen[1]}`).join(' ')
  const previewLine =
    cursor && draft.length > 0
      ? `${draft[draft.length - 1]!.screen[0]},${draft[draft.length - 1]!.screen[1]} ${cursor[0]},${cursor[1]}`
      : ''

  return (
    <div
      ref={containerRef}
      className="sweep-draw-overlay"
      onPointerDown={addPoint}
      onPointerMove={(event) => {
        const rect = containerRef.current?.getBoundingClientRect()
        if (!rect) return
        setCursor([event.clientX - rect.left, event.clientY - rect.top])
      }}
      onPointerLeave={() => setCursor(null)}
      onContextMenu={(event) => event.preventDefault()}
    >
      <svg width={size.width} height={size.height} aria-hidden="true">
        {previewLine && (
          <line
            x1={draft[draft.length - 1]!.screen[0]}
            y1={draft[draft.length - 1]!.screen[1]}
            x2={cursor?.[0] ?? 0}
            y2={cursor?.[1] ?? 0}
            className="sweep-draw-preview"
          />
        )}
        {polyline && <polyline points={polyline} className="sweep-draw-line" />}
        {draft.map((item, index) => (
          <circle
            key={`${item.screen[0]}-${item.screen[1]}-${index}`}
            cx={item.screen[0]}
            cy={item.screen[1]}
            r={5}
            className="sweep-draw-point"
          />
        ))}
      </svg>

      <div className="sweep-draw-bar" onPointerDown={(event) => event.stopPropagation()}>
        <span className="sweep-draw-title">
          <Spline size={14} aria-hidden="true" />
          {messages.editorToolSweep}
          <em>{draft.length}</em>
        </span>
        <span className="sweep-draw-tip">{messages.editorSweepDrawHint}</span>
        <button type="button" className="button button-ghost button-sm" onClick={cancel}>
          {messages.cancel}
        </button>
        <button
          type="button"
          className="button button-primary button-sm"
          onClick={finish}
          disabled={draft.length < 2}
        >
          {messages.editorSweepFinish}
        </button>
      </div>
    </div>
  )
}
