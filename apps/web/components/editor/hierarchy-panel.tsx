'use client'

import {
  canReparent,
  createIdentityTransform,
  createSceneId,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { Box, Boxes, ChevronDown, ChevronUp, Ellipsis, FolderPlus, Sun, Video } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { useWebPreferences } from '@/components/preferences-provider'

import { useEditorStore } from './editor-store'

interface HierarchyRow {
  node: SceneNode
  depth: number
  index: number
  count: number
}

function flatten(scene: Scene): HierarchyRow[] {
  const rows: HierarchyRow[] = []

  const walk = (parentId: string | null, depth: number) => {
    const siblings = scene.nodes.filter((node) => node.parentId === parentId)
    siblings.forEach((node, index) => {
      rows.push({ node, depth, index, count: siblings.length })
      walk(node.id, depth + 1)
    })
  }

  walk(null, 0)
  return rows
}

function NodeIcon({ type }: { type: SceneNode['type'] }) {
  if (type === 'group') return <Boxes size={13} aria-hidden="true" />
  if (type === 'light') return <Sun size={13} aria-hidden="true" />
  if (type === 'camera') return <Video size={13} aria-hidden="true" />
  return <Box size={13} aria-hidden="true" />
}

export function HierarchyPanel({ scene }: { scene: Scene }) {
  const { messages } = useWebPreferences()
  const selectedId = useEditorStore((state) => state.selectedId)
  const select = useEditorStore((state) => state.select)
  const setName = useEditorStore((state) => state.setName)
  const removeNode = useEditorStore((state) => state.removeNode)
  const duplicateNode = useEditorStore((state) => state.duplicateNode)
  const setParent = useEditorStore((state) => state.setParent)
  const addNodes = useEditorStore((state) => state.addNodes)
  const moveNode = useEditorStore((state) => state.moveNode)

  const [renamingId, setRenamingId] = useState('')
  const [renameValue, setRenameValue] = useState('')
  const [menuId, setMenuId] = useState('')
  const [pendingDeleteId, setPendingDeleteId] = useState('')
  const rows = useMemo(() => flatten(scene), [scene])

  useEffect(() => setMenuId(''), [selectedId])

  useEffect(() => {
    if (!menuId) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target
      const element = target instanceof Element ? target : null
      if (!element?.closest('.hierarchy-actions') && !element?.closest('.hierarchy-menu-bar')) {
        setMenuId('')
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    return () => window.removeEventListener('mousedown', onPointerDown)
  }, [menuId])

  const commitRename = (node: SceneNode) => {
    const value = renameValue.trim()
    if (value && value !== node.name) setName(node.id, value)
    setRenamingId('')
  }

  /** 新建空组：选中组时作为子组，选中其他节点时与其同级，否则落在根层级。 */
  const addGroup = () => {
    const selected = selectedId
      ? (scene.nodes.find((node) => node.id === selectedId) ?? null)
      : null
    const parentId = selected?.type === 'group' ? selected.id : (selected?.parentId ?? null)

    const group: SceneNode = {
      id: createSceneId('n'),
      type: 'group',
      name: messages.editorNewGroup,
      parentId,
      transform: createIdentityTransform(),
      visible: true,
      locked: false,
    }

    addNodes([group], { select: group.id })
  }

  return (
    <section className="editor-hierarchy">
      <header className="editor-panel-head">
        <h2>{messages.editorHierarchy}</h2>
        <button
          type="button"
          className="icon-button tiny"
          title={messages.editorNewGroup}
          aria-label={messages.editorNewGroup}
          onClick={addGroup}
        >
          <FolderPlus size={14} aria-hidden="true" />
        </button>
      </header>

      {rows.length === 0 ? (
        <p className="editor-empty">{messages.editorNoNodes}</p>
      ) : (
        <ul className="hierarchy-list">
          {rows.map(({ node, depth, index, count }) => (
            <li
              key={node.id}
              className={selectedId === node.id ? 'hierarchy-row is-selected' : 'hierarchy-row'}
              style={{ paddingInlineStart: `${12 + depth * 14}px` }}
              tabIndex={0}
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
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  select(node.id)
                }
              }}
            >
              <span className="hierarchy-icon">
                <NodeIcon type={node.type} />
              </span>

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

              {node.type !== 'camera' && (
                <span className="hierarchy-actions">
                  {selectedId === node.id && (
                    <button
                      type="button"
                      className="icon-button tiny"
                      title={messages.editorMoreActions}
                      aria-label={messages.editorMoreActions}
                      aria-expanded={menuId === node.id}
                      onClick={(event) => {
                        event.stopPropagation()
                        setMenuId((current) => (current === node.id ? '' : node.id))
                      }}
                    >
                      <Ellipsis size={12} aria-hidden="true" />
                    </button>
                  )}
                </span>
              )}

              {node.type !== 'camera' && (
                <span className="hierarchy-move">
                  <button
                    type="button"
                    className="icon-button tiny"
                    title={messages.editorMoveUp}
                    aria-label={messages.editorMoveUp}
                    disabled={index === 0}
                    onClick={(event) => {
                      event.stopPropagation()
                      moveNode(node.id, -1)
                    }}
                  >
                    <ChevronUp size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-button tiny"
                    title={messages.editorMoveDown}
                    aria-label={messages.editorMoveDown}
                    disabled={index === count - 1}
                    onClick={(event) => {
                      event.stopPropagation()
                      moveNode(node.id, 1)
                    }}
                  >
                    <ChevronDown size={12} aria-hidden="true" />
                  </button>
                </span>
              )}

              {menuId === node.id && (
                <div className="hierarchy-menu-bar" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={(event) => {
                      event.stopPropagation()
                      setMenuId('')
                      duplicateNode(node.id)
                    }}
                  >
                    {messages.editorDuplicateNode}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="is-danger"
                    onClick={(event) => {
                      event.stopPropagation()
                      setMenuId('')
                      setPendingDeleteId(node.id)
                    }}
                  >
                    {messages.editorDeleteNode}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingDeleteId !== ''}
        title={messages.editorDeleteNode}
        message={messages.editorDeleteConfirm}
        confirmLabel={messages.editorDeleteNode}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          removeNode(pendingDeleteId)
          setPendingDeleteId('')
        }}
        onClose={() => setPendingDeleteId('')}
      />
    </section>
  )
}
