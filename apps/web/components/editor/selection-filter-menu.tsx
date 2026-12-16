'use client'

import { SlidersHorizontal } from 'lucide-react'

import { useWebPreferences } from '@/components/preferences-provider'

import { useEditorStore, type SelectionFilterType } from './editor-store'

/** 选择过滤器：按类型/锁定/可见性限制框选与全选范围（M1-5）。 */
export function SelectionFilterMenu() {
  const { messages } = useWebPreferences()
  const filter = useEditorStore((state) => state.selectionFilter)
  const setFilter = useEditorStore((state) => state.setSelectionFilter)
  const xray = useEditorStore((state) => state.xray)
  const toggleXray = useEditorStore((state) => state.toggleXray)

  const types: Array<{ key: SelectionFilterType; label: string }> = [
    { key: 'mesh', label: messages.editorFilterMesh ?? 'Mesh' },
    { key: 'group', label: messages.editorFilterGroup ?? 'Group' },
    { key: 'light', label: messages.editorLight },
    { key: 'camera', label: messages.editorCamera },
  ]

  return (
    <details className="editor-menu selection-filter-menu">
      <summary
        className="tool-button is-icon"
        title={messages.editorSelectionFilter}
        aria-label={messages.editorSelectionFilter}
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
      </summary>
      <div className="editor-menu-list selection-filter-list">
        <p className="selection-filter-title">{messages.editorSelectionFilter}</p>
        {types.map((type) => (
          <label className="selection-filter-item" key={type.key}>
            <input
              type="checkbox"
              checked={filter.types[type.key]}
              onChange={(event) => setFilter({ types: { [type.key]: event.target.checked } })}
            />
            <span>{type.label}</span>
          </label>
        ))}
        <label className="selection-filter-item">
          <input
            type="checkbox"
            checked={filter.skipLocked}
            onChange={(event) => setFilter({ skipLocked: event.target.checked })}
          />
          <span>{messages.editorFilterSkipLocked}</span>
        </label>
        <label className="selection-filter-item">
          <input
            type="checkbox"
            checked={filter.skipHidden}
            onChange={(event) => setFilter({ skipHidden: event.target.checked })}
          />
          <span>{messages.editorFilterSkipHidden}</span>
        </label>
        <label className="selection-filter-item">
          <input type="checkbox" checked={xray} onChange={toggleXray} />
          <span>{messages.editorXray}</span>
        </label>
      </div>
    </details>
  )
}
