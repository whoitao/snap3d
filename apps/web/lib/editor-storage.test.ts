import { describe, expect, it } from 'vitest'

import { isLocalDraftCompatible, type LocalDraft } from './editor-storage'

function draft(scene: Record<string, unknown>): LocalDraft {
  return {
    scene: scene as unknown as LocalDraft['scene'],
    selectedId: null,
    savedAt: '2026-01-01T00:00:00.000Z',
    baseRevision: 1,
  }
}

describe('isLocalDraftCompatible', () => {
  it('accepts drafts written for the same project type', () => {
    expect(isLocalDraftCompatible(draft({ projectType: 'interior' }), 'interior')).toBe(true)
  })

  it('rejects drafts left over from another project type', () => {
    expect(isLocalDraftCompatible(draft({ projectType: 'industrial' }), 'interior')).toBe(false)
  })

  it('keeps legacy drafts without projectType', () => {
    expect(isLocalDraftCompatible(draft({}), 'interior')).toBe(true)
  })
})
