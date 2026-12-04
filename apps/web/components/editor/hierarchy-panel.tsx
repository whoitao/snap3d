'use client'

import type { PublicEnvironment } from '@snap3d/shared'
import {
  canReparent,
  createIdentityTransform,
  createSceneId,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import {
  Box,
  Boxes,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderPlus,
  Globe,
  Lock,
  Sun,
  Video,
} from 'lucide-react'
import { useMemo, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { TruncatedText } from '@/components/truncated-text'

import { useEditorStore } from './editor-store'

interface HierarchyRow {
  node: SceneNode
  depth: number
  index: number
  count: number
}

function flatten(scene: Scene, collapsed: ReadonlySet<string>): HierarchyRow[] {
  const rows: HierarchyRow[] = []

  const walk = (parentId: string | null, depth: number) => {
    const siblings = scene.nodes.filter((node) => node.parentId === parentId)
    siblings.forEach((node, index) => {
      rows.push({ node, depth, index, count: siblings.length })
      if (node.type !== 'group' || !collapsed.has(node.id)) walk(node.id, depth + 1)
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

export function HierarchyPanel({
  scene,
  environments,
  onCollapse,
}: {
  scene: Scene
  environments: PublicEnvironment[]
  onCollapse?: () => void
}) {
  const { messages } = useWebPreferences()
  const selectedId = useEditorStore((state) => state.selectedId)
  const environmentSelected = useEditorStore((state) => state.environmentSelected)
  const select = useEditorStore((state) => state.select)
  const selectEnvironment = useEditorStore((state) => state.selectEnvironment)
  const setParent = useEditorStore((state) => state.setParent)
  const addNodes = useEditorStore((state) => state.addNodes)
  const moveNode = useEditorStore((state) => state.moveNode)

  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set())
  const rows = useMemo(() => flatten(scene, collapsedGroups), [scene, collapsedGroups])

  const toggleCollapse = (id: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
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
        <div className="panel-head-actions">
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorNewGroup}
            aria-label={messages.editorNewGroup}
            onClick={addGroup}
          >
            <FolderPlus size={14} aria-hidden="true" />
          </button>
          {onCollapse && (
            <button
              type="button"
              className="icon-button tiny panel-collapse"
              title={messages.editorCollapse}
              aria-label={messages.editorCollapse}
              onClick={onCollapse}
            >
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <ul className="hierarchy-list">
        <li
          className={
            environmentSelected
              ? 'hierarchy-row is-environment is-selected'
              : 'hierarchy-row is-environment'
          }
          style={{ paddingInlineStart: '12px' }}
          tabIndex={0}
          onClick={selectEnvironment}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              selectEnvironment()
            }
          }}
        >
          <span className="hierarchy-icon">
            <Globe size={13} aria-hidden="true" />
          </span>
          <TruncatedText
            className="hierarchy-name is-env-label"
            text={messages.editorEnvironment}
          />
          <TruncatedText
            className="hierarchy-env-name"
            text={
              environments.find(
                (environment) => environment.key === scene.environment.environmentId,
              )?.name ?? scene.environment.environmentId
            }
          />
        </li>

        {rows.map(({ node, depth, index, count }) => (
          <li
            key={node.id}
            className={selectedId === node.id ? 'hierarchy-row is-selected' : 'hierarchy-row'}
            style={{ paddingInlineStart: `${12 + depth * 12}px` }}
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
            onDoubleClick={() => {
              if (node.type === 'group') toggleCollapse(node.id)
            }}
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

            <TruncatedText className="hierarchy-name" text={node.name} />

            {(!node.visible || node.locked || node.id === scene.editor.activeCameraId) && (
              <span className="hierarchy-tags">
                {!node.visible && (
                  <span className="hierarchy-flag">{messages.editorFlagHidden}</span>
                )}
                {node.locked && (
                  <span
                    className="hierarchy-flag is-icon"
                    title={messages.editorFlagLocked}
                    aria-label={messages.editorFlagLocked}
                  >
                    <Lock size={10} aria-hidden="true" />
                  </span>
                )}
                {node.id === scene.editor.activeCameraId && (
                  <span className="hierarchy-badge">{messages.editorCamera}</span>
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
                  <ChevronUp size={10} aria-hidden="true" />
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
                  <ChevronDown size={10} aria-hidden="true" />
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className="editor-empty">{messages.editorNoNodes}</p>}
    </section>
  )
}
