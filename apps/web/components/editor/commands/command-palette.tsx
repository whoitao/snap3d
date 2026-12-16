'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { useEditorStore } from '../editor-store'
import { commandContextFromStore } from './registry'
import { getRecentCommandIds } from './runtime'
import { formatShortcut } from './shortcut'
import type { EditorCommand } from './types'

function platform(): 'mac' | 'other' {
  if (typeof navigator === 'undefined') return 'other'
  return /mac|iphone|ipad/i.test(navigator.platform) ? 'mac' : 'other'
}

/**
 * F3 命令面板：从命令注册表生成结果，支持搜索、最近使用与键盘导航。
 * 不满足 when 条件的命令不会出现在结果里。
 */
export function CommandPalette({
  open,
  commands,
  onRun,
  onClose,
}: {
  open: boolean
  commands: readonly EditorCommand[]
  onRun: (command: EditorCommand) => void
  onClose: () => void
}) {
  const { messages } = useWebPreferences()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveIndex(0)
    const handle = window.setTimeout(() => inputRef.current?.focus(), 10)
    return () => window.clearTimeout(handle)
  }, [open])

  const available = useMemo(() => {
    const context = commandContextFromStore({
      dialogOpen: false,
      editing: false,
      modalTransform: false,
    })
    return commands.filter((command) => !command.when || command.when(context))
  }, [commands])

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) {
      const recent = getRecentCommandIds()
      const ordered = [...available].sort((a, b) => {
        const indexA = recent.indexOf(a.id)
        const indexB = recent.indexOf(b.id)
        if (indexA === -1 && indexB === -1) return 0
        if (indexA === -1) return 1
        if (indexB === -1) return -1
        return indexA - indexB
      })
      return ordered
    }
    return available.filter(
      (command) =>
        command.label.toLowerCase().includes(needle) || command.id.toLowerCase().includes(needle),
    )
  }, [available, query])

  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(results.length - 1, 0)))
  }, [results.length])

  if (!open) return null

  const run = (command: EditorCommand) => {
    onRun(command)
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
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label={messages.editorCommandPalette}
      >
        <input
          ref={inputRef}
          className="command-palette-input"
          value={query}
          placeholder={messages.editorCommandPlaceholder}
          aria-label={messages.editorCommandPlaceholder}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
            } else if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActiveIndex((index) => Math.min(index + 1, results.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActiveIndex((index) => Math.max(index - 1, 0))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              const command = results[activeIndex]
              if (command) run(command)
            }
          }}
        />
        <div className="command-palette-results" role="listbox">
          {results.length === 0 && (
            <p className="command-palette-empty">{messages.editorCommandEmpty}</p>
          )}
          {!query.trim() && results.length > 0 && (
            <p className="command-palette-section">{messages.editorCommandRecent}</p>
          )}
          {results.map((command, index) => (
            <button
              key={command.id}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              className={
                index === activeIndex ? 'command-palette-item is-active' : 'command-palette-item'
              }
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => run(command)}
            >
              <span className="command-palette-label">{command.label}</span>
              {(command.shortcuts[0] ?? '') !== '' && (
                <span className="command-palette-shortcut">
                  {formatShortcut(command.shortcuts[0], platform())}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** 帮助面板与快捷键页共用：完全由注册表生成，避免手册与代码不一致。 */
export function ShortcutHelp({ commands }: { commands: readonly EditorCommand[] }) {
  const { messages } = useWebPreferences()
  const entries = commands.filter((command) => command.shortcuts.length > 0)
  const mode = platform()

  return (
    <div className="shortcut-help" aria-label={messages.editorShortcutsTitle}>
      {entries.map((command) => (
        <div className="shortcut-help-row" key={command.id}>
          <span className="shortcut-help-label">{command.label}</span>
          <span className="shortcut-help-keys">
            {command.shortcuts.map((shortcut) => (
              <kbd key={shortcut}>{formatShortcut(shortcut, mode)}</kbd>
            ))}
          </span>
        </div>
      ))}
    </div>
  )
}

/** 供历史面板等位置读取当前选择状态的小工具。 */
export function useHasSelection(): boolean {
  return useEditorStore((state) => state.selectedIds.size > 0)
}
