'use client'

import type { PublicEnvironment } from '@snap3d/shared'
import {
  canReparent,
  collectionChain,
  collectionMemberIds,
  collectionSubtreeNodeIds,
  createIdentityTransform,
  createSceneId,
  filterNodeIds,
  getNode,
  isCollectionVisible,
  isLinkedGroup,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import {
  Box,
  Boxes,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  FolderPlus,
  FolderTree,
  Globe,
  Link2,
  Lock,
  LockOpen,
  Search,
  Sun,
  Tag,
  Trash2,
  Video,
} from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { TruncatedText } from '@/components/truncated-text'

import { createCameraFromCurrentView } from './camera-actions'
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

function NodeIcon({ type, linked }: { type: SceneNode['type']; linked?: boolean }) {
  if (linked) return <Link2 size={13} aria-hidden="true" />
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
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const selectedId = useEditorStore((state) => state.selectedId)
  const selectionAnchorId = useEditorStore((state) => state.selectionAnchorId)
  const environmentSelected = useEditorStore((state) => state.environmentSelected)
  const select = useEditorStore((state) => state.select)
  const toggleSelected = useEditorStore((state) => state.toggleSelected)
  const selectRange = useEditorStore((state) => state.selectRange)
  const selectEnvironment = useEditorStore((state) => state.selectEnvironment)
  const setParent = useEditorStore((state) => state.setParent)
  const addNodes = useEditorStore((state) => state.addNodes)
  const moveNode = useEditorStore((state) => state.moveNode)
  const addCollection = useEditorStore((state) => state.addCollection)
  const renameCollection = useEditorStore((state) => state.renameCollection)
  const setCollectionVisible = useEditorStore((state) => state.setCollectionVisible)
  const setCollectionLocked = useEditorStore((state) => state.setCollectionLocked)
  const removeCollection = useEditorStore((state) => state.removeCollection)
  const assignNodesToCollection = useEditorStore((state) => state.assignNodesToCollection)
  const batchRenameNodes = useEditorStore((state) => state.batchRenameNodes)
  const listRef = useRef<HTMLUListElement>(null)

  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set())
  const [filterText, setFilterText] = useState('')
  const [collectionFilter, setCollectionFilter] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchPrefix, setBatchPrefix] = useState('')
  const [batchSuffix, setBatchSuffix] = useState('')
  const [batchStart, setBatchStart] = useState('1')

  const filteredIds = useMemo(
    () =>
      filterNodeIds(scene, {
        ...(collectionFilter ? { collectionId: collectionFilter } : {}),
        ...(filterText.trim() ? { text: filterText } : {}),
      }),
    [scene, collectionFilter, filterText],
  )
  const isFiltering = filterText.trim().length > 0 || collectionFilter !== null
  const rows = useMemo(
    () =>
      flatten(scene, collapsedGroups).filter((row) => !isFiltering || filteredIds.has(row.node.id)),
    [scene, collapsedGroups, isFiltering, filteredIds],
  )
  const linkCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const node of scene.nodes) {
      if (!isLinkedGroup(node)) continue
      counts.set(node.linkedSourceId, (counts.get(node.linkedSourceId) ?? 0) + 1)
    }
    return counts
  }, [scene])

  /** 集合按父子顺序扁平展示，深度来自父链。 */
  const collectionRows = useMemo(() => {
    const collections = scene.collections ?? []
    const order: Array<{ id: string; depth: number }> = []
    const visit = (parentId: string | null, depth: number) => {
      for (const collection of collections.filter((item) => item.parentId === parentId)) {
        order.push({ id: collection.id, depth })
        visit(collection.id, depth + 1)
      }
    }
    visit(null, 0)
    const byId = new Map(collections.map((collection) => [collection.id, collection]))
    return order.flatMap((entry) => {
      const collection = byId.get(entry.id)
      return collection
        ? [
            {
              collection,
              depth: entry.depth,
              memberCount: collectionMemberIds(scene, collection.id).length,
              subtreeCount: collectionSubtreeNodeIds(scene, collection.id).length,
            },
          ]
        : []
    })
  }, [scene])

  // 画布选中或快捷键改变主选中项时，把对应行滚到可见区域；输入框聚焦时不抢焦点。
  useEffect(() => {
    if (!selectedId) return
    const row = listRef.current?.querySelector<HTMLElement>(`[data-node-id="${selectedId}"]`)
    row?.scrollIntoView({ block: 'nearest' })
  }, [selectedId, collapsedGroups])

  const handleNodeClick = (nodeId: string, event: ReactMouseEvent<HTMLLIElement>) => {
    const additive = event.metaKey || event.ctrlKey
    const range = event.shiftKey

    if (range) {
      const visibleIds = rows.map((row) => row.node.id)
      const anchor =
        selectionAnchorId && visibleIds.includes(selectionAnchorId)
          ? selectionAnchorId
          : (selectedId ?? nodeId)
      const from = visibleIds.indexOf(anchor)
      const to = visibleIds.indexOf(nodeId)
      if (from >= 0 && to >= 0) {
        const start = Math.min(from, to)
        const end = Math.max(from, to)
        selectRange(visibleIds.slice(start, end + 1), nodeId)
      } else {
        select(nodeId)
      }
    } else if (additive) {
      toggleSelected(nodeId)
    } else {
      select(nodeId)
    }
  }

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

  /** D9.3：以当前观察视角创建相机，并设为活动相机。 */
  const addCamera = () => {
    const camera = createCameraFromCurrentView(scene, messages.editorCamera)
    addNodes([camera], { select: camera.id })
    useEditorStore.getState().setActiveCamera(camera.id, { record: false })
  }

  const handleDropOnCollection = (event: DragEvent<HTMLLIElement>, collectionId: string) => {
    const dragged = event.dataTransfer.getData('text/x-snap3d-node')
    if (!dragged) return
    event.preventDefault()
    event.stopPropagation()
    const ids = selectedIds.has(dragged) && selectedIds.size > 0 ? [...selectedIds] : [dragged]
    assignNodesToCollection(ids, collectionId)
  }

  const commitRename = (id: string) => {
    if (renameValue.trim()) renameCollection(id, renameValue)
    setRenamingId(null)
  }

  const batchTargetIds = useMemo(() => {
    const ids = selectedIds.size > 0 ? [...selectedIds] : rows.map((row) => row.node.id)
    return ids
  }, [selectedIds, rows])

  return (
    <section className="editor-hierarchy">
      <header className="editor-panel-head">
        <h2 title={messages.editorHierarchy}>
          <span className="panel-title-full">{messages.editorHierarchy}</span>
          <span className="panel-title-short">{messages.editorHierarchyShort}</span>
        </h2>
        <div className="panel-head-actions">
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorNewCollection}
            aria-label={messages.editorNewCollection}
            onClick={() => addCollection()}
          >
            <FolderTree size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorBatchRename}
            aria-label={messages.editorBatchRename}
            onClick={() => setBatchOpen(true)}
          >
            <Tag size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorNewGroup}
            aria-label={messages.editorNewGroup}
            onClick={addGroup}
          >
            <FolderPlus size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorCameraNew}
            aria-label={messages.editorCameraNew}
            onClick={addCamera}
          >
            <Camera size={14} aria-hidden="true" />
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

      <label className="hierarchy-filter">
        <Search size={12} aria-hidden="true" />
        <input
          type="search"
          value={filterText}
          placeholder={messages.editorCollectionFilterPlaceholder}
          aria-label={messages.editorCollectionFilter}
          onChange={(event) => setFilterText(event.target.value)}
        />
      </label>

      {collectionRows.length > 0 && (
        <ul className="hierarchy-collections" aria-label={messages.editorCollections}>
          <li className="hierarchy-collection-head">
            <TruncatedText text={messages.editorCollections} />
            {collectionFilter && (
              <button
                type="button"
                className="link-button"
                onClick={() => setCollectionFilter(null)}
              >
                {messages.editorCollectionShowAll}
              </button>
            )}
          </li>
          {collectionRows.map(({ collection, depth, memberCount, subtreeCount }) => {
            const visible = isCollectionVisible(scene.collections, collection.id)
            return (
              <li
                key={collection.id}
                className={
                  collectionFilter === collection.id
                    ? 'hierarchy-collection is-selected'
                    : 'hierarchy-collection'
                }
                style={{ paddingInlineStart: `${8 + depth * 12}px` }}
                data-collection-id={collection.id}
                draggable={false}
                onDragOver={(event) => {
                  if (event.dataTransfer.types.includes('text/x-snap3d-node')) {
                    event.preventDefault()
                  }
                }}
                onDrop={(event) => handleDropOnCollection(event, collection.id)}
                onClick={() =>
                  setCollectionFilter((current) =>
                    current === collection.id ? null : collection.id,
                  )
                }
              >
                <span className="hierarchy-icon">
                  <FolderTree size={12} aria-hidden="true" />
                </span>
                {renamingId === collection.id ? (
                  <input
                    className="hierarchy-rename-input"
                    value={renameValue}
                    autoFocus
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setRenameValue(event.target.value)}
                    onBlur={() => commitRename(collection.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitRename(collection.id)
                      if (event.key === 'Escape') setRenamingId(null)
                    }}
                  />
                ) : (
                  <TruncatedText
                    className="hierarchy-name"
                    text={`${collection.name} (${memberCount}/${subtreeCount})`}
                  />
                )}
                <button
                  type="button"
                  className="icon-button tiny"
                  title={
                    collection.visible
                      ? messages.editorCollectionHidden
                      : messages.editorCollectionVisible
                  }
                  aria-label={
                    collection.visible
                      ? messages.editorCollectionHidden
                      : messages.editorCollectionVisible
                  }
                  onClick={(event) => {
                    event.stopPropagation()
                    setCollectionVisible(collection.id, !collection.visible)
                  }}
                >
                  {collection.visible ? (
                    <Eye size={11} aria-hidden="true" />
                  ) : (
                    <EyeOff size={11} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  className="icon-button tiny"
                  title={
                    collection.locked
                      ? messages.editorCollectionUnlock
                      : messages.editorCollectionLocked
                  }
                  aria-label={
                    collection.locked
                      ? messages.editorCollectionUnlock
                      : messages.editorCollectionLocked
                  }
                  onClick={(event) => {
                    event.stopPropagation()
                    setCollectionLocked(collection.id, !collection.locked)
                  }}
                >
                  {collection.locked ? (
                    <Lock size={11} aria-hidden="true" />
                  ) : (
                    <LockOpen size={11} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  className="icon-button tiny"
                  title={messages.editorCollectionDelete}
                  aria-label={messages.editorCollectionDelete}
                  onClick={(event) => {
                    event.stopPropagation()
                    removeCollection(collection.id)
                    if (collectionFilter === collection.id) setCollectionFilter(null)
                  }}
                >
                  <Trash2 size={11} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button tiny"
                  title={messages.editorCollectionRename}
                  aria-label={messages.editorCollectionRename}
                  onClick={(event) => {
                    event.stopPropagation()
                    setRenamingId(collection.id)
                    setRenameValue(collection.name)
                  }}
                >
                  <Tag size={11} aria-hidden="true" />
                </button>
                {!visible && <span className="hierarchy-flag">{messages.editorFlagHidden}</span>}
              </li>
            )
          })}
        </ul>
      )}

      <ul
        ref={listRef}
        className="hierarchy-list"
        role="listbox"
        aria-multiselectable="true"
        aria-label={messages.editorHierarchy}
      >
        <li
          className={
            environmentSelected
              ? 'hierarchy-row is-environment is-selected'
              : 'hierarchy-row is-environment'
          }
          style={{ paddingInlineStart: '12px' }}
          tabIndex={0}
          role="option"
          aria-selected={environmentSelected}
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
            text={messages.editorEnvironmentShort}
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

        {rows.map(({ node, depth, index, count }) => {
          const linked = isLinkedGroup(node)
          const linkedSourceName = linked ? (getNode(scene, node.linkedSourceId)?.name ?? '') : ''
          const linkedCount = linkCounts.get(node.id) ?? 0
          return (
            <li
              key={node.id}
              className={selectedIds.has(node.id) ? 'hierarchy-row is-selected' : 'hierarchy-row'}
              style={{ paddingInlineStart: `${12 + depth * 12}px` }}
              tabIndex={0}
              role="option"
              aria-selected={selectedIds.has(node.id)}
              data-node-id={node.id}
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
              onClick={(event) => {
                handleNodeClick(node.id, event)
                event.currentTarget.focus({ preventScroll: true })
              }}
              onDoubleClick={() => {
                if (node.type === 'group') toggleCollapse(node.id)
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  if (event.metaKey || event.ctrlKey) toggleSelected(node.id)
                  else if (event.shiftKey) {
                    const visibleIds = rows.map((row) => row.node.id)
                    const anchor =
                      selectionAnchorId && visibleIds.includes(selectionAnchorId)
                        ? selectionAnchorId
                        : (selectedId ?? node.id)
                    const from = visibleIds.indexOf(anchor)
                    const to = visibleIds.indexOf(node.id)
                    if (from >= 0 && to >= 0) {
                      selectRange(
                        visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1),
                        node.id,
                      )
                    } else {
                      select(node.id)
                    }
                  } else {
                    select(node.id)
                  }
                }
              }}
            >
              <span
                className="hierarchy-icon"
                title={
                  linked ? messages.editorLinkedFrom.replace('{name}', linkedSourceName) : undefined
                }
              >
                <NodeIcon type={node.type} linked={linked} />
              </span>

              <TruncatedText className="hierarchy-name" text={node.name} />

              {linkedCount > 0 && (
                <span
                  className="hierarchy-badge"
                  title={messages.editorLinkedInstancesCount.replace(
                    '{count}',
                    String(linkedCount),
                  )}
                >
                  {messages.editorLinkedInstancesCount.replace('{count}', String(linkedCount))}
                </span>
              )}

              {node.collectionId && (
                <span className="hierarchy-badge">
                  {collectionChain(scene.collections, node.collectionId).at(-1)?.name ?? ''}
                </span>
              )}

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
          )
        })}
      </ul>
      {rows.length === 0 && <p className="editor-empty">{messages.editorNoNodes}</p>}

      {batchOpen && (
        <div className="modal-backdrop" role="presentation" onClick={() => setBatchOpen(false)}>
          <section
            className="modal confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-label={messages.editorBatchRename}
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="confirm-title">{messages.editorBatchRename}</h2>
            <p className="confirm-message">{messages.editorBatchRenameHint}</p>
            <div className="param-grid equal-3">
              <label className="field">
                <TruncatedText text={messages.editorBatchRenamePrefix} />
                <input
                  value={batchPrefix}
                  onChange={(event) => setBatchPrefix(event.target.value)}
                  placeholder="Leg_"
                />
              </label>
              <label className="field">
                <TruncatedText text={messages.editorBatchRenameSuffix} />
                <input
                  value={batchSuffix}
                  onChange={(event) => setBatchSuffix(event.target.value)}
                  placeholder="_A"
                />
              </label>
              <label className="field">
                <TruncatedText text={messages.editorBatchRenameStart} />
                <input
                  type="number"
                  min={0}
                  value={batchStart}
                  onChange={(event) => setBatchStart(event.target.value)}
                />
              </label>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setBatchOpen(false)}
              >
                {messages.cancel}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  const start = batchStart.trim() === '' ? null : Number(batchStart)
                  batchRenameNodes(batchTargetIds, {
                    prefix: batchPrefix,
                    suffix: batchSuffix,
                    startIndex: start !== null && Number.isFinite(start) ? start : null,
                  })
                  setBatchOpen(false)
                }}
              >
                {messages.editorBatchRenameApply}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
