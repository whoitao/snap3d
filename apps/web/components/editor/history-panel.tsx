'use client'

import type { WebMessages } from '@snap3d/shared'
import { X } from 'lucide-react'

import { useWebPreferences } from '@/components/preferences-provider'

import { useEditorStore } from './editor-store'

function labelText(messages: WebMessages, key: string): string {
  const text = (messages as Record<string, string>)[key]
  return text ?? key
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
 */
export function HistoryPanel({ onClose }: { onClose: () => void }) {
  const { messages } = useWebPreferences()
  const past = useEditorStore((state) => state.past)
  const future = useEditorStore((state) => state.future)
  const jumpToHistory = useEditorStore((state) => state.jumpToHistory)

  return (
    <aside className="history-panel" aria-label={messages.editorHistoryPanel}>
      <header className="history-panel-head">
        <h2>{messages.editorHistoryPanel}</h2>
        <button
          type="button"
          className="icon-button tiny"
          title={messages.cancel}
          aria-label={messages.cancel}
          onClick={onClose}
        >
          <X size={13} aria-hidden="true" />
        </button>
      </header>

      <ol className="history-list">
        <li className={past.length === 0 ? 'history-item is-current' : 'history-item'}>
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
      </ol>

      {past.length === 0 && <p className="history-empty">{messages.editorHistoryEmpty}</p>}
    </aside>
  )
}
