import { describe, expect, it } from 'vitest'

import { formatShortcut, isEditableTarget, matchShortcut, parseShortcut } from './shortcut'

function keyEvent(key: string, options: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    key,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...options,
  } as KeyboardEvent
}

describe('parseShortcut', () => {
  it('解析修饰键与普通键', () => {
    expect(parseShortcut('Mod+S')).toEqual({ mod: true, shift: false, alt: false, key: 'S' })
    expect(parseShortcut('Ctrl+Shift+Z')).toEqual({
      mod: true,
      shift: true,
      alt: false,
      key: 'Z',
    })
    expect(parseShortcut('Alt+A')).toEqual({ mod: false, shift: false, alt: true, key: 'A' })
    expect(parseShortcut('/')).toEqual({ mod: false, shift: false, alt: false, key: '/' })
  })
})

describe('matchShortcut', () => {
  it('区分修饰键状态', () => {
    expect(matchShortcut(keyEvent('s', { ctrlKey: true }), 'Mod+S')).toBe(true)
    expect(matchShortcut(keyEvent('s'), 'Mod+S')).toBe(false)
    expect(matchShortcut(keyEvent('z', { ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+Z')).toBe(
      true,
    )
    expect(matchShortcut(keyEvent('z', { ctrlKey: true }), 'Ctrl+Shift+Z')).toBe(false)
  })

  it('支持功能键与特殊键', () => {
    expect(matchShortcut(keyEvent('F3'), 'F3')).toBe(true)
    expect(matchShortcut(keyEvent('Delete'), 'Delete')).toBe(true)
    expect(matchShortcut(keyEvent('Escape'), 'Esc')).toBe(true)
  })
})

describe('formatShortcut', () => {
  it('按平台展示', () => {
    expect(formatShortcut('Mod+S')).toBe('Ctrl+S')
    expect(formatShortcut('Mod+S', 'mac')).toBe('⌘S')
    expect(formatShortcut('Ctrl+Shift+Z')).toBe('Ctrl+Shift+Z')
  })
})

describe('isEditableTarget', () => {
  it('识别输入类元素', () => {
    const input = { closest: () => ({}) } as unknown as HTMLElement
    const div = { closest: () => null } as unknown as HTMLElement
    expect(isEditableTarget(input)).toBe(true)
    expect(isEditableTarget(div)).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
  })
})
