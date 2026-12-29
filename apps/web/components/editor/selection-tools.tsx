'use client'

import type { Scene } from '@snap3d/scene'
import { canLinkSource, getNode, isLinkedGroup } from '@snap3d/scene'
import {
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Boxes,
  BringToFront,
  Group,
  Link2,
  SendToBack,
  Ungroup,
} from 'lucide-react'

import { useWebPreferences } from '@/components/preferences-provider'

import {
  alignSelectionTransforms,
  distributeSelectionTransforms,
  topLevelSelectionIds,
  type AlignAxis,
  type AlignEdge,
} from './align-distribute'
import { getSelectedNodes, useEditorStore } from './editor-store'

export function SelectionTools({ scene }: { scene: Scene }) {
  const { messages } = useWebPreferences()
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const selectedId = useEditorStore((state) => state.selectedId)
  const setTransforms = useEditorStore((state) => state.setTransforms)
  const groupNodes = useEditorStore((state) => state.groupNodes)
  const ungroupNode = useEditorStore((state) => state.ungroupNode)
  const createLinkedInstance = useEditorStore((state) => state.createLinkedInstance)

  const unlockedIds = getSelectedNodes(scene, selectedIds)
    .filter((node) => !node.locked)
    .map((node) => node.id)
  const alignIds = topLevelSelectionIds(scene, unlockedIds)
  const canAlign = alignIds.length >= 2
  const canDistribute = alignIds.length >= 3
  const canGroup = getSelectedNodes(scene, selectedIds).length >= 2
  const canExplodeGroup = topLevelSelectionIds(scene, selectedIds).length >= 2
  const primary = getNode(scene, selectedId)
  const primaryLinked = isLinkedGroup(primary)
  const primaryReferenced =
    primary?.type === 'group' &&
    scene.nodes.some((node) => isLinkedGroup(node) && node.linkedSourceId === primary.id)
  const canUngroup =
    primary?.type === 'group' && !primary.locked && !primaryLinked && !primaryReferenced
  // 链接实例本身也允许再创建链接副本（形成链式引用，展开器会穿透到最终源）。
  const canLink =
    primary?.type === 'group' &&
    !primary.locked &&
    selectedIds.size === 1 &&
    canLinkSource(scene, primary.id)

  const applyAlign = (axis: AlignAxis, edge: AlignEdge) => {
    const transforms = alignSelectionTransforms(scene, alignIds, axis, edge)
    if (transforms.length > 0) setTransforms(transforms)
  }

  const applyDistribute = (axis: AlignAxis) => {
    const transforms = distributeSelectionTransforms(scene, alignIds, axis)
    if (transforms.length > 0) setTransforms(transforms)
  }

  const actions: Array<{
    key: string
    label: string
    Icon: typeof ArrowLeftToLine
    disabled?: boolean
    run: () => void
  }> = [
    {
      key: 'left',
      label: messages.editorAlignLeft,
      Icon: ArrowLeftToLine,
      disabled: !canAlign,
      run: () => applyAlign('x', 'min'),
    },
    {
      key: 'right',
      label: messages.editorAlignRight,
      Icon: ArrowRightToLine,
      disabled: !canAlign,
      run: () => applyAlign('x', 'max'),
    },
    {
      key: 'bottom',
      label: messages.editorAlignBottom,
      Icon: ArrowDownToLine,
      disabled: !canAlign,
      run: () => applyAlign('y', 'min'),
    },
    {
      key: 'top',
      label: messages.editorAlignTop,
      Icon: ArrowUpToLine,
      disabled: !canAlign,
      run: () => applyAlign('y', 'max'),
    },
    {
      key: 'back',
      label: messages.editorAlignBack,
      Icon: SendToBack,
      disabled: !canAlign,
      run: () => applyAlign('z', 'min'),
    },
    {
      key: 'front',
      label: messages.editorAlignFront,
      Icon: BringToFront,
      disabled: !canAlign,
      run: () => applyAlign('z', 'max'),
    },
    {
      key: 'distribute-x',
      label: messages.editorDistributeHorizontal,
      Icon: AlignHorizontalDistributeCenter,
      disabled: !canDistribute,
      run: () => applyDistribute('x'),
    },
    {
      key: 'distribute-y',
      label: messages.editorDistributeVertical,
      Icon: AlignVerticalDistributeCenter,
      disabled: !canDistribute,
      run: () => applyDistribute('y'),
    },
    {
      key: 'group',
      label: messages.editorGroupSelection,
      Icon: Group,
      disabled: !canGroup,
      run: () => groupNodes([...selectedIds], messages.editorNewGroup),
    },
    {
      key: 'explode-group',
      label: messages.editorExplodeGroupSelection,
      Icon: Boxes,
      disabled: !canExplodeGroup,
      run: () =>
        groupNodes([...selectedIds], messages.editorNewGroup, {
          origin: 'center',
          explode: true,
        }),
    },
    {
      key: 'link',
      label: messages.editorLinkInstance,
      Icon: Link2,
      disabled: !canLink,
      run: () => {
        if (selectedId) createLinkedInstance(selectedId)
      },
    },
    {
      key: 'ungroup',
      label: messages.editorUngroupSelection,
      Icon: Ungroup,
      disabled: !canUngroup,
      run: () => {
        if (selectedId) ungroupNode(selectedId)
      },
    },
  ]

  return (
    <div className="tool-group">
      {actions.map(({ key, label, Icon, disabled, run }) => (
        <button
          key={key}
          type="button"
          className="tool-button is-icon"
          title={label}
          aria-label={label}
          disabled={disabled}
          onClick={run}
        >
          <Icon size={15} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
