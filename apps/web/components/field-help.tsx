'use client'

import { HelpCircle } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

/** 表单标签旁的帮助问号：hover / 聚焦 / 点击均可显示提示。 */
export function FieldHelp({ text }: { text: string }) {
  const tooltipId = useId()
  const rootRef = useRef<HTMLSpanElement>(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pinned, setPinned] = useState(false)
  const open = hovered || focused || pinned

  useEffect(() => {
    if (!pinned) return
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return
      setPinned(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    return () => window.removeEventListener('mousedown', onPointerDown)
  }, [pinned])

  return (
    <span className="field-help" ref={rootRef}>
      <button
        type="button"
        className="field-help-trigger"
        aria-label={text}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={(event) => {
          if (pinned) {
            setPinned(false)
            event.currentTarget.blur()
            return
          }
          setPinned(true)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !open) return
          event.preventDefault()
          event.stopPropagation()
          setPinned(false)
          event.currentTarget.blur()
        }}
      >
        <HelpCircle size={12} aria-hidden="true" />
      </button>
      {open && (
        <span id={tooltipId} className="field-help-tooltip" role="tooltip">
          {text}
        </span>
      )}
    </span>
  )
}
