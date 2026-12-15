/**
 * 快捷键解析与匹配（M1-1）。
 *
 * 统一写法：`Mod+S`、`Ctrl+Shift+Z`、`Alt+A`、`F3`、`/`、`Delete`。
 * `Mod` 在 macOS 映射 Command，其它平台映射 Ctrl。
 */

export interface ParsedShortcut {
  mod: boolean
  shift: boolean
  alt: boolean
  key: string
}

export function parseShortcut(shortcut: string): ParsedShortcut {
  const parsed: ParsedShortcut = { mod: false, shift: false, alt: false, key: '' }
  for (const raw of shortcut.split('+')) {
    const token = raw.trim()
    if (!token) continue
    const lower = token.toLowerCase()
    if (
      lower === 'mod' ||
      lower === 'ctrl' ||
      lower === 'meta' ||
      lower === 'cmd' ||
      lower === 'command'
    ) {
      parsed.mod = true
    } else if (lower === 'shift') {
      parsed.shift = true
    } else if (lower === 'alt' || lower === 'option') {
      parsed.alt = true
    } else {
      parsed.key = token
    }
  }
  if (parsed.key === 'Esc') parsed.key = 'Escape'
  return parsed
}

export function isEditableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element || typeof element.closest !== 'function') return false
  return element.closest('input, textarea, select, [contenteditable="true"]') !== null
}

export function matchShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const parsed = parseShortcut(shortcut)
  if (!parsed.key) return false
  if (parsed.mod !== (event.metaKey || event.ctrlKey)) return false
  if (parsed.shift !== event.shiftKey) return false
  if (parsed.alt !== event.altKey) return false

  const key = parsed.key
  if (key.length === 1) {
    if (key === '/' && parsed.shift && event.key === '?') return true
    return event.key.toLowerCase() === key.toLowerCase()
  }
  if (key === 'Space') return event.key === ' '
  return event.key === key
}

/** 把内部写法转成平台习惯的展示形式。 */
export function formatShortcut(shortcut: string, platform: 'mac' | 'other' = 'other'): string {
  const parsed = parseShortcut(shortcut)
  const parts: string[] = []
  if (parsed.mod) parts.push(platform === 'mac' ? '⌘' : 'Ctrl')
  if (parsed.shift) parts.push('Shift')
  if (parsed.alt) parts.push(platform === 'mac' ? '⌥' : 'Alt')
  if (parsed.key === 'Delete') parts.push('Del')
  else if (parsed.key === 'Escape') parts.push('Esc')
  else if (parsed.key === 'Space') parts.push('Space')
  else parts.push(parsed.key)
  return platform === 'mac' ? parts.join('') : parts.join('+')
}

export function shortcutTokens(shortcut: string): string[] {
  return shortcut
    .split('+')
    .map((token) => token.trim())
    .filter(Boolean)
}
