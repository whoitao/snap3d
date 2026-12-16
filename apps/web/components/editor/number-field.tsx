'use client'

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { TruncatedText } from '@/components/truncated-text'

import { useEditorStore } from './editor-store'
import { formatNumber, parseNumberExpression } from './number-expression'

type Axis = 'x' | 'y' | 'z'

/**
 * 属性面板的显示单位（米/厘米/毫米）。数值字段的 `20cm` 类输入需要知道
 * 1 个显示单位等于多少米；默认按米处理。
 */
const NumberFieldUnitContext = createContext(1)

export function NumberFieldUnitProvider({
  metersPerUnit,
  children,
}: {
  metersPerUnit: number
  children: ReactNode
}) {
  const value = Number.isFinite(metersPerUnit) && metersPerUnit > 0 ? metersPerUnit : 1
  return <NumberFieldUnitContext.Provider value={value}>{children}</NumberFieldUnitContext.Provider>
}

export interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  step?: number
  min?: number
  max?: number
  integer?: boolean
  axis?: Axis
  mixed?: boolean
  slider?: boolean
  /** 覆盖上下文中的显示单位（1 显示单位 = 多少米）。 */
  metersPerUnit?: number
  /** 仅渲染输入控件本身（标签由外层提供），用于紧凑的操作行。 */
  bare?: boolean
}

export function NumberField({
  label,
  value,
  onChange,
  step = 0.01,
  min,
  max,
  integer,
  axis,
  mixed = false,
  slider = false,
  metersPerUnit,
  bare = false,
}: NumberFieldProps) {
  const { messages } = useWebPreferences()
  const beginInteraction = useEditorStore((state) => state.beginInteraction)
  const endInteraction = useEditorStore((state) => state.endInteraction)
  const contextUnit = useContext(NumberFieldUnitContext)
  const unit = metersPerUnit ?? contextUnit
  const [text, setText] = useState(() => (mixed ? '' : formatNumber(value)))
  const [invalid, setInvalid] = useState(false)
  const focused = useRef(false)
  const dragging = useRef(false)

  useEffect(() => {
    if (!focused.current && !dragging.current) {
      setText(mixed ? '' : formatNumber(value))
      setInvalid(false)
    }
  }, [value, mixed])

  const clamp = (next: number) => {
    let result = integer ? Math.round(next) : next
    if (min !== undefined) result = Math.max(min, result)
    if (max !== undefined) result = Math.min(max, result)
    return result
  }

  /** 表达式/单位解析失败时保留文本，但不写入场景。 */
  const commitText = (raw: string, commit: boolean) => {
    setText(raw)
    if (raw.trim() === '') {
      setInvalid(false)
      return
    }
    const parsed = parseNumberExpression(raw, { metersPerDisplayUnit: unit })
    if (parsed === null) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    if (commit) onChange(clamp(parsed))
  }

  const resetText = () => {
    focused.current = false
    setInvalid(false)
    setText(mixed ? '' : formatNumber(value))
  }

  const sliderEnabled = slider && min !== undefined && max !== undefined

  const numberInput = (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      placeholder={mixed ? messages.editorMixedValue : undefined}
      aria-label={bare ? label : undefined}
      aria-invalid={invalid || undefined}
      onFocus={() => {
        focused.current = true
        beginInteraction()
      }}
      onChange={(event) => commitText(event.target.value, true)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          resetText()
          event.currentTarget.blur()
        }
      }}
      onBlur={() => {
        endInteraction()
        resetText()
      }}
    />
  )

  const nudge = (direction: 1 | -1) => {
    const next = clamp(Number((value + direction * step).toFixed(6)))
    setText(formatNumber(next))
    onChange(next)
  }

  // 标签横向拖拽调值：Shift 精细、Alt 粗调；整段拖拽只产生一条历史。
  const dragRef = useRef<{ x: number; start: number; moved: boolean } | null>(null)
  const ownsDragInteraction = useRef(false)

  const dragValue = (deltaX: number, fine: boolean, coarse: boolean) => {
    const base = dragRef.current
    if (!base) return
    const sensitivity = fine ? 0.1 : coarse ? 10 : 1
    const next = clamp(Number((base.start + deltaX * step * sensitivity).toFixed(6)))
    setText(formatNumber(next))
    onChange(next)
  }

  const onLabelPointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    dragging.current = true
    dragRef.current = { x: event.clientX, start: value, moved: false }
    ownsDragInteraction.current = useEditorStore.getState().interactionStart === null
    beginInteraction()
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onLabelPointerMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const base = dragRef.current
    if (!base) return
    const deltaX = event.clientX - base.x
    if (Math.abs(deltaX) < 1) return
    base.moved = true
    dragValue(deltaX, event.shiftKey, event.altKey)
  }

  const stopLabelDrag = (event?: ReactPointerEvent<HTMLSpanElement>) => {
    if (event && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    dragging.current = false
    if (ownsDragInteraction.current) {
      ownsDragInteraction.current = false
      endInteraction()
    }
  }

  // 长按加减号连续步进：按住约 420ms 后开始重复，并逐步加速；
  // 整段长按合并成一次撤销记录。
  const holdDelayRef = useRef<number | null>(null)
  const repeatTimerRef = useRef<number | null>(null)
  const repeatingRef = useRef(false)
  const ownsInteractionRef = useRef(false)
  const suppressClickRef = useRef(false)
  const nudgeRef = useRef(nudge)
  useEffect(() => {
    nudgeRef.current = nudge
  })

  const stopHold = () => {
    if (holdDelayRef.current !== null) {
      window.clearTimeout(holdDelayRef.current)
      holdDelayRef.current = null
    }
    if (repeatTimerRef.current !== null) {
      window.clearTimeout(repeatTimerRef.current)
      repeatTimerRef.current = null
    }
    if (repeatingRef.current) {
      repeatingRef.current = false
      if (ownsInteractionRef.current) {
        ownsInteractionRef.current = false
        endInteraction()
      }
    }
  }

  useEffect(
    () => () => {
      stopHold()
    },
    // stopHold 只操作 timer ref 与稳定的 store action。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const beginHold = (direction: 1 | -1) => {
    suppressClickRef.current = false
    stopHold()
    holdDelayRef.current = window.setTimeout(() => {
      holdDelayRef.current = null
      repeatingRef.current = true
      suppressClickRef.current = true
      // 输入框已聚焦时撤销分组归输入框，长按不再重复开启/结束。
      ownsInteractionRef.current = useEditorStore.getState().interactionStart === null
      beginInteraction()
      let interval = 100
      let count = 0
      const tick = () => {
        nudgeRef.current(direction)
        count += 1
        if (count % 4 === 0) interval = Math.max(30, interval - 15)
        repeatTimerRef.current = window.setTimeout(tick, interval)
      }
      tick()
    }, 420)
  }

  const stepHandlers = (direction: 1 | -1) => ({
    onPointerDown: () => beginHold(direction),
    onPointerUp: stopHold,
    onPointerLeave: stopHold,
    onPointerCancel: stopHold,
    onMouseDown: (event: ReactMouseEvent<HTMLButtonElement>) => event.preventDefault(),
    onClick: () => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false
        return
      }
      nudge(direction)
    },
  })

  const stepperInput = (
    <span className="number-field-stepper">
      {numberInput}
      <button
        type="button"
        className="axis-step is-minus"
        aria-label={`${label} −`}
        {...stepHandlers(-1)}
      >
        −
      </button>
      <button
        type="button"
        className="axis-step is-plus"
        aria-label={`${label} +`}
        {...stepHandlers(1)}
      >
        +
      </button>
    </span>
  )

  if (bare) {
    return (
      <span className={sliderEnabled ? 'number-field is-bare has-slider' : 'number-field is-bare'}>
        {sliderEnabled ? (
          <span className="number-field-controls">
            <input
              type="range"
              value={mixed ? min : clamp(value)}
              step={integer ? 1 : step}
              min={min}
              max={max}
              aria-label={label}
              onFocus={() => beginInteraction()}
              onPointerDown={() => beginInteraction()}
              onPointerUp={endInteraction}
              onPointerCancel={endInteraction}
              onKeyDown={() => beginInteraction()}
              onKeyUp={endInteraction}
              onBlur={endInteraction}
              onChange={(event) => {
                const next = clamp(Number(event.target.value))
                setText(formatNumber(next))
                onChange(next)
              }}
            />
            {stepperInput}
          </span>
        ) : (
          stepperInput
        )}
      </span>
    )
  }

  return (
    <label
      className={
        axis
          ? `number-field is-axis is-${axis}${mixed ? ' is-mixed' : ''}`
          : `number-field${mixed ? ' is-mixed' : ''}${sliderEnabled ? ' has-slider' : ''}`
      }
    >
      <span
        className="number-field-label"
        onPointerDown={onLabelPointerDown}
        onPointerMove={onLabelPointerMove}
        onPointerUp={stopLabelDrag}
        onPointerCancel={stopLabelDrag}
        title={label}
      >
        <TruncatedText text={label} />
      </span>
      {sliderEnabled ? (
        <span className="number-field-controls">
          <input
            type="range"
            value={mixed ? min : clamp(value)}
            step={integer ? 1 : step}
            min={min}
            max={max}
            aria-label={label}
            onFocus={() => beginInteraction()}
            onPointerDown={() => beginInteraction()}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            onKeyDown={() => beginInteraction()}
            onKeyUp={endInteraction}
            onBlur={endInteraction}
            onChange={(event) => {
              const next = clamp(Number(event.target.value))
              setText(formatNumber(next))
              onChange(next)
            }}
          />
          {stepperInput}
        </span>
      ) : (
        stepperInput
      )}
    </label>
  )
}
