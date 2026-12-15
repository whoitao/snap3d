'use client'

import { useEffect, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { adjustLastTransform, getLastTransform } from './last-transform'
import { parseNumberExpression } from './number-expression'

/** F9 调整上次：从上次提交前的快照重新求值，避免叠加。 */
export function AdjustLastDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { messages } = useWebPreferences()
  const [text, setText] = useState('')

  useEffect(() => {
    if (!open) return
    const last = getLastTransform()
    setText(last ? String(Number(last.value.toFixed(4))) : '')
  }, [open])

  if (!open) return null

  const last = getLastTransform()
  const modeLabel = !last
    ? ''
    : last.mode === 'translate'
      ? messages.editorToolTranslate
      : last.mode === 'rotate'
        ? messages.editorToolRotate
        : messages.editorToolScale

  const apply = () => {
    const parsed = parseNumberExpression(text, { metersPerDisplayUnit: 1 })
    if (parsed === null) return
    adjustLastTransform(parsed)
    onClose()
  }

  return (
    <div
      className="command-palette-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="adjust-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={messages.editorAdjustLastTitle}
      >
        <h2>{messages.editorAdjustLastTitle}</h2>
        <p className="adjust-dialog-hint">
          {modeLabel} · {messages.editorAdjustLastHint}
        </p>
        <input
          className="command-palette-input"
          value={text}
          inputMode="decimal"
          aria-label={messages.editorAdjustLast}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              apply()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
            }
          }}
        />
        <div className="adjust-dialog-actions">
          <button type="button" className="button button-ghost button-sm" onClick={onClose}>
            {messages.cancel}
          </button>
          <button type="button" className="button button-primary button-sm" onClick={apply}>
            {messages.confirm}
          </button>
        </div>
      </div>
    </div>
  )
}
