'use client'

import { canReparent, type Scene, type SceneNode } from '@snap3d/scene'
import { useMemo, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { useEditorStore } from './editor-store'

interface HierarchyRow {
  node: SceneNode
  depth: number
}

function flatten(scene: Scene, parentId: string | null = null, depth = 0): HierarchyRow[] {
  const rows: HierarchyRow[] = []

  for (const node of scene.nodes) {
    if (node.parentId !== parentId) continue
    rows.push({ node, depth })
    rows.push(...flatten(scene, node.id, depth + 1))
  }

  return rows
}

function nodeIcon(node: SceneNode): string {
  if (node.type === 'group') return '▣'
  if (node.type === 'light') return '☀'
  if (node.type === 'camera') return '⌖'
  return '◆'
}

export function HierarchyPanel({ scene }: { scene: Scene }) {
  const { messages } = useWebPreferences()
  const selectedId = useEditorStore((state) => state.selectedId)
  const select = useEditorStore((state) => state.select)
  const setName = useEditorStore((state) => state.setName)
  const removeNode = useEditorStore((state) => state.removeNode)
  const duplicateNode = useEditorStore((state) => state.duplicateNode)
  const setParent = useEditorStore((state) => state.setParent)

  const [renamingId, setRenamingId] = useState('')
  const [renameValue, setRenameValue] = useState('')
  const rows = useMemo(() => flatten(scene), [scene])

  const commitRename = (node: SceneNode) => {
    const value = renameValue.trim()
    if (value && value !== node.name) setName(node.id, value)
    setRenamingId('')
  }

  return (
    <section className="editor-hierarchy">
      <header className="editor-panel-head">
        <h2>{messages.editorHierarchy}</h2>
      </header>

      {rows.length === 0 ? (
        <p className="editor-empty">{messages.editorNoNodes}</p>
      ) : (
        <ul className="hierarchy-list">
          {rows.map(({ node, depth }) => (
            <li
              key={node.id}
              className={selectedId === node.id ? 'hierarchy-row is-selected' : 'hierarchy-row'}
              style={{ paddingLeft: `${12 + depth * 14}px` }}
              draggable={node.type !== 'camera'}
              onDragStart={(event) => {
                event.dataTransfer.setData('text/x-snap3d-node', node.id)
                event.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(event) => {
                if (node.type === 'group') event.preventDefault()
              }}
              onDrop={(event) => {
                const dragged = event.dataTransfer.getData('text/x-snap3d-node')
                if (!dragged || dragged === node.id) return
                event.preventDefault()
                if (node.type === 'group' && canReparent(scene, dragged, node.id)) {
                  setParent(dragged, node.id)
                }
              }}
              onClick={() => select(node.id)}
            >
              <span className="hierarchy-icon">{nodeIcon(node)}</span>

              {renamingId === node.id ? (
                <input
                  className="hierarchy-rename"
                  value={renameValue}
                  autoFocus
                  onChange={(event) => setRenameValue(event.target.value)}
                  onClick={(event) => event.stopPropagation()}
                  onBlur={() => commitRename(node)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') commitRename(node)
                    if (event.key === 'Escape') setRenamingId('')
                  }}
                />
              ) : (
                <span
                  className="hierarchy-name"
                  onDoubleClick={(event) => {
                    event.stopPropagation()
                    setRenamingId(node.id)
                    setRenameValue(node.name)
                  }}
                >
                  {node.name}
                </span>
              )}

              {!node.visible && <span className="hierarchy-flag">{messages.editorFlagHidden}</span>}
              {node.locked && <span className="hierarchy-flag">{messages.editorFlagLocked}</span>}
              {node.id === scene.editor.activeCameraId && (
                <span className="hierarchy-badge">{messages.editorCamera}</span>
              )}

              {selectedId === node.id && node.type !== 'camera' && (
                <span className="hierarchy-actions">
                  <button
                    type="button"
                    className="icon-button tiny"
                    title={messages.editorDuplicateNode}
                    onClick={(event) => {
                      event.stopPropagation()
                      duplicateNode(node.id)
                    }}
                  >
                    ⧉
                  </button>
                  <button
                    type="button"
                    className="icon-button tiny danger"
                    title={messages.editorDeleteNode}
                    onClick={(event) => {
                      event.stopPropagation()
                      if (window.confirm(messages.editorDeleteConfirm)) removeNode(node.id)
                    }}
                  >
                    ×
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
