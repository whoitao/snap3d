'use client'

import type { WebMessages } from '@snap3d/shared'
import { formatWebMessage } from '@snap3d/shared'
import { HelpCircle, ListOrdered, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { HISTORY_MEMORY_LIMIT, useEditorStore } from './editor-store'

function labelText(messages: WebMessages, key: string): string {
  const text = (messages as Record<string, string>)[key]
  return text ?? key
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function timeText(at: number): string {
  const date = new Date(at)
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

/**
 * 步骤历史面板（M1-6）：列出可读步骤并可跳转。
 * 每条 past 记录保存的是该操作执行前的场景，因此点击即回到该步骤之前。
 * 采用与版本历史一致的右侧 Drawer：遮罩点击 / Esc 关闭。
 */
export function HistoryPanel({ onClose }: { onClose: () => void }) {
  const { messages } = useWebPreferences()
  const past = useEditorStore((state) => state.past)
  const future = useEditorStore((state) => state.future)
  const jumpToHistory = useEditorStore((state) => state.jumpToHistory)
  const helpTooltipId = useId()
  const [helpHovered, setHelpHovered] = useState(false)
  const [helpFocused, setHelpFocused] = useState(false)
  const helpOpen = helpHovered || helpFocused

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="version-drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="version-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={messages.editorHistoryPanel}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="version-drawer-header">
          <h2>
            <ListOrdered size={16} aria-hidden="true" />
            <span>{messages.editorHistoryPanel}</span>
          </h2>
          <div className="version-drawer-actions">
            <button
              type="button"
              className="icon-button version-drawer-close"
              aria-label={messages.cancel}
              onClick={onClose}
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="version-list">
          <ul className="history-list">
            <li className={`history-item${past.length === 0 ? ' is-current' : ''}`}>
              <span className="history-item-label">{messages.editorHistoryInitial}</span>
              <span className="history-item-time">—</span>
            </li>
            {past.map((entry, index) => (
              <li key={entry.id} className="history-item">
                <button
                  type="button"
                  className="history-item-button"
                  title={messages.editorHistoryPanel}
                  onClick={() => jumpToHistory(index)}
                >
                  <span className="history-item-label">{labelText(messages, entry.label)}</span>
                  <span className="history-item-time">{timeText(entry.at)}</span>
                </button>
              </li>
            ))}
            <li className="history-item is-current">
              <span className="history-item-label">{messages.editorHistoryCurrent}</span>
              <span className="history-item-time">{`${past.length} / ${future.length}`}</span>
            </li>
          </ul>
          {past.length === 0 && (
            <p className="muted history-empty">{messages.editorHistoryEmpty}</p>
          )}
        </div>

        <footer className="history-footer">
          <div className="history-footer-row">
            <p>
              {formatWebMessage(messages.editorHistoryMemory, {
                used: formatBytes(past.reduce((sum, entry) => sum + entry.bytes, 0)),
                limit: formatBytes(HISTORY_MEMORY_LIMIT),
              })}
            </p>
            <span className="version-help">
              <button
                type="button"
                className="version-help-trigger"
                aria-label={messages.editorHistoryTrimHint}
                aria-describedby={helpOpen ? helpTooltipId : undefined}
                onMouseEnter={() => setHelpHovered(true)}
                onMouseLeave={() => setHelpHovered(false)}
                onFocus={() => setHelpFocused(true)}
                onBlur={() => setHelpFocused(false)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && helpOpen) {
                    event.preventDefault()
                    event.stopPropagation()
                    setHelpHovered(false)
                    setHelpFocused(false)
                  }
                }}
              >
                <HelpCircle size={14} aria-hidden="true" />
              </button>
              {helpOpen && (
                <span id={helpTooltipId} className="version-help-tooltip" role="tooltip">
                  {messages.editorHistoryTrimHint}
                </span>
              )}
            </span>
          </div>
        </footer>
      </aside>
    </div>
  )
}
