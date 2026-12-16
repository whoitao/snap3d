'use client'

import type { EditorCommand } from './types'

const RECENT_KEY = 's3d.command.recent'
const RECENT_LIMIT = 8

let lastRun: (() => void) | null = null

function readRecent(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

export function recordRecentCommand(id: string): void {
  if (typeof window === 'undefined') return
  const next = [id, ...readRecent().filter((item) => item !== id)].slice(0, RECENT_LIMIT)
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // 忽略隐私模式下的写入失败。
  }
}

export function getRecentCommandIds(): string[] {
  return readRecent()
}

export function rememberCommandRun(command: EditorCommand): void {
  lastRun = command.run
}

/** 无变换可重复时，退回到重复上一次普通命令。 */
export function repeatLastCommandRun(): boolean {
  if (!lastRun) return false
  lastRun()
  return true
}
