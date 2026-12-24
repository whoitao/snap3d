'use client'

import type { WebMessages } from '@snap3d/shared'
import { animationValueFromNode, canLinkSource, getNode, isLinkedGroup } from '@snap3d/scene'
import type { MeshSceneNodeV3, Modifier, Scene } from '@snap3d/scene'

import {
  distributeGapTransforms,
  alignToActiveTransforms,
  type AlignAxis,
  type AlignEdge,
} from '../align-distribute'
import { readClipboardPaste, copySelectionToClipboard } from '../clipboard'
import { getSelectedNodes, useEditorStore } from '../editor-store'
import { getLastTransform, repeatLastTransform } from '../last-transform'
import {
  hideSelectedNodes,
  invertSelection,
  selectAllEligible,
  toggleIsolationFromSelection,
} from '../selection-service'
import type { TransformMode } from '../transform-math'
import type { CommandContext, EditorCommand } from './types'

export interface CommandDeps {
  messages: WebMessages
  save: () => void
  focusSelected: () => void
  openPalette: () => void
  openHelp: () => void
  openHistory: () => void
  openAdjustLast: () => void
  startTransform: (mode: TransformMode) => void
  toggleMeasure: () => void
  toggleBoxSelect: () => void
  toggleLassoSelect: () => void
}

/** 把多选对齐到活动对象（主选中项）。 */
function alignToActive(axis: AlignAxis, edge: AlignEdge): void {
  const state = useEditorStore.getState()
  if (!state.scene) return
  const transforms = alignToActiveTransforms(
    state.scene,
    state.selectedIds,
    state.selectedId,
    axis,
    edge,
  )
  if (transforms.length > 0) state.setTransforms(transforms, { label: 'editorAlignLeft' })
}

function distributeGaps(axis: AlignAxis): void {
  const state = useEditorStore.getState()
  if (!state.scene) return
  const transforms = distributeGapTransforms(state.scene, state.selectedIds, axis)
  if (transforms.length > 0) {
    state.setTransforms(transforms, { label: 'editorDistributeHorizontal' })
  }
}

export function createEditorCommands(deps: CommandDeps): EditorCommand[] {
  const { messages } = deps
  const store = () => useEditorStore.getState()

  const selectedMeshes = (scene: Scene, selectedIds: ReadonlySet<string>) =>
    getSelectedNodes(scene, selectedIds).filter(
      (node): node is Extract<typeof node, { type: 'mesh' }> => node.type === 'mesh',
    )

  const wouldCycle = (scene: Scene, targetId: string, operandId: string): boolean => {
    const byId = new Map(scene.nodes.map((node) => [node.id, node]))
    const stack = [operandId]
    const seen = new Set<string>()
    while (stack.length > 0) {
      const current = stack.pop()!
      if (current === targetId) return true
      if (seen.has(current)) continue
      seen.add(current)
      const node = byId.get(current)
      if (!node || node.type !== 'mesh') continue
      for (const modifier of (node as unknown as MeshSceneNodeV3).modifiers ?? []) {
        if (modifier.type === 'boolean' || modifier.type === 'clip') {
          stack.push(modifier.operandNodeId)
        }
      }
    }
    return false
  }

  const addBooleanModifier = (operation: 'difference' | 'union' | 'intersect') => {
    const state = store()
    if (!state.scene) return
    const meshes = selectedMeshes(state.scene, state.selectedIds)
    if (meshes.length !== 2) return
    const target = meshes.find((node) => node.id === state.selectedId) ?? meshes[0]!
    const operand = meshes.find((node) => node.id !== target.id)
    if (!operand || wouldCycle(state.scene, target.id, operand.id)) return
    const current = (target as unknown as MeshSceneNodeV3).modifiers ?? []
    if (current.length >= 8 || current.filter((item) => item.type === 'boolean').length >= 4) {
      return
    }
    const modifier: Modifier = {
      id: `mod_${Math.random().toString(36).slice(2, 10)}`,
      type: 'boolean',
      enabled: true,
      operation,
      operandNodeId: operand.id,
    }
    state.patchNode(target.id, { modifiers: [...current, modifier] })
  }

  const addClipModifier = (keep: 'inside' | 'outside') => {
    const state = store()
    if (!state.scene) return
    const meshes = selectedMeshes(state.scene, state.selectedIds)
    if (meshes.length !== 2) return
    const target = meshes.find((node) => node.id === state.selectedId) ?? meshes[0]!
    const operand = meshes.find((node) => node.id !== target.id)
    if (!operand || wouldCycle(state.scene, target.id, operand.id)) return
    const current = (target as unknown as MeshSceneNodeV3).modifiers ?? []
    if (current.length >= 8 || current.filter((item) => item.type === 'clip').length >= 4) {
      return
    }
    const modifier: Modifier = {
      id: `mod_${Math.random().toString(36).slice(2, 10)}`,
      type: 'clip',
      enabled: true,
      keep,
      operandNodeId: operand.id,
    }
    state.patchNode(target.id, { modifiers: [...current, modifier] })
  }

  const addBevelModifier = () => {
    const state = store()
    if (!state.scene) return
    const meshes = selectedMeshes(state.scene, state.selectedIds)
    if (meshes.length !== 1) return
    const target = meshes[0]!
    const current = (target as unknown as MeshSceneNodeV3).modifiers ?? []
    if (current.length >= 8) return
    const modifier: Modifier = {
      id: `mod_${Math.random().toString(36).slice(2, 10)}`,
      type: 'bevel',
      enabled: true,
      amount: 0.002,
      segments: 2,
      angleLimit: 30,
      clampOverlap: true,
    }
    state.patchNode(target.id, { modifiers: [...current, modifier] })
  }

  const deleteSelection = () => {
    const state = store()
    if (state.selectedIds.size === 0) return
    state.removeNodes([...state.selectedIds])
  }

  const duplicateSelection = () => {
    const state = store()
    if (!state.selectedId) return
    state.duplicateNode(state.selectedId)
  }

  const duplicateLinkedSelection = () => {
    const state = store()
    if (!state.scene || !state.selectedId || state.selectedIds.size !== 1) return
    state.createLinkedInstance(state.selectedId)
  }

  const canDuplicateLinked = () => {
    const state = store()
    if (!state.scene || !state.selectedId || state.selectedIds.size !== 1) return false
    const node = getNode(state.scene, state.selectedId)
    if (!node || node.type !== 'group' || node.locked || isLinkedGroup(node)) return false
    return canLinkSource(state.scene, node.id)
  }

  const groupSelection = () => {
    store().groupNodes([...store().selectedIds], messages.editorNewGroup)
  }

  const explodeGroupSelection = () => {
    store().groupNodes([...store().selectedIds], messages.editorNewGroup, {
      origin: 'center',
      explode: true,
    })
  }

  const ungroupSelection = () => {
    const state = store()
    if (!state.selectedId) return
    state.ungroupNode(state.selectedId)
  }

  const copySelection = () => {
    const state = store()
    if (!state.scene || state.selectedIds.size === 0) return
    copySelectionToClipboard(state.scene, state.selectedIds)
  }

  const pasteSelection = () => {
    const paste = readClipboardPaste()
    if (!paste) return
    store().insertNodes(paste.nodes, paste.materials, paste.rootIds)
  }

  const repeat = () => {
    // 没有可重复的变换时保持静默，避免误判为失败。
    repeatLastTransform()
  }

  const alignEntries: Array<{
    id: string
    axis: AlignAxis
    edge: AlignEdge
    label: string
  }> = [
    { id: 'align.active.left', axis: 'x', edge: 'min', label: messages.editorAlignLeft },
    { id: 'align.active.right', axis: 'x', edge: 'max', label: messages.editorAlignRight },
    { id: 'align.active.bottom', axis: 'y', edge: 'min', label: messages.editorAlignBottom },
    { id: 'align.active.top', axis: 'y', edge: 'max', label: messages.editorAlignTop },
    { id: 'align.active.back', axis: 'z', edge: 'min', label: messages.editorAlignBack },
    { id: 'align.active.front', axis: 'z', edge: 'max', label: messages.editorAlignFront },
  ]

  const gapEntries: Array<{ id: string; axis: AlignAxis; label: string }> = [
    {
      id: 'distribute.gap.x',
      axis: 'x',
      label: `${messages.editorDistributeGaps} · ${messages.editorDistributeHorizontal}`,
    },
    {
      id: 'distribute.gap.y',
      axis: 'y',
      label: `${messages.editorDistributeGaps} · ${messages.editorDistributeVertical}`,
    },
    {
      id: 'distribute.gap.z',
      axis: 'z',
      label: `${messages.editorDistributeGaps} · Z`,
    },
  ]

  return [
    {
      id: 'transform.move',
      label: `${messages.editorToolTranslate} · ${messages.editorTransform}`,
      category: 'transform',
      shortcuts: ['G'],
      when: (ctx) => ctx.hasSelection,
      run: () => deps.startTransform('translate'),
    },
    {
      id: 'transform.rotate',
      label: `${messages.editorToolRotate} · ${messages.editorTransform}`,
      category: 'transform',
      shortcuts: ['R'],
      when: (ctx) => ctx.hasSelection,
      run: () => deps.startTransform('rotate'),
    },
    {
      id: 'transform.scale',
      label: `${messages.editorToolScale} · ${messages.editorTransform}`,
      category: 'transform',
      shortcuts: ['S'],
      when: (ctx) => ctx.hasSelection,
      run: () => deps.startTransform('scale'),
    },
    {
      id: 'tool.translate',
      label: messages.editorToolTranslate,
      category: 'transform',
      shortcuts: ['W'],
      run: () => store().setTool('translate'),
    },
    {
      id: 'tool.rotate',
      label: messages.editorToolRotate,
      category: 'transform',
      shortcuts: ['E'],
      run: () => store().setTool('rotate'),
    },
    {
      // R 在有选择时进入模态旋转，无选择时保留原来的缩放工具切换。
      id: 'tool.scale',
      label: messages.editorToolScale,
      category: 'transform',
      shortcuts: ['R'],
      when: (ctx) => !ctx.hasSelection,
      run: () => store().setTool('scale'),
    },
    {
      id: 'transform.toggleSpace',
      label: `${messages.editorSpaceWorld} / ${messages.editorSpaceLocal}`,
      category: 'transform',
      shortcuts: ['Q'],
      run: () => {
        const state = store()
        state.setSpace(state.space === 'world' ? 'local' : 'world')
      },
    },
    {
      id: 'transform.repeat',
      label: messages.editorRepeatLast,
      category: 'transform',
      shortcuts: ['Shift+R'],
      run: repeat,
    },
    {
      id: 'transform.adjustLast',
      label: messages.editorAdjustLast,
      category: 'transform',
      shortcuts: ['F9'],
      when: () => getLastTransform() !== null,
      run: deps.openAdjustLast,
    },
    {
      id: 'select.all',
      label: messages.editorSelectAll,
      category: 'select',
      shortcuts: ['A'],
      run: selectAllEligible,
    },
    {
      id: 'select.none',
      label: messages.editorSelectNone,
      category: 'select',
      shortcuts: ['Alt+A'],
      run: () => store().clearSelection(),
    },
    {
      id: 'select.invert',
      label: messages.editorInvertSelection,
      category: 'select',
      shortcuts: ['Ctrl+I'],
      run: invertSelection,
    },
    {
      id: 'select.isolate',
      label: messages.editorIsolateSelection,
      category: 'select',
      shortcuts: ['/'],
      when: (ctx) => ctx.hasSelection || store().isolatedIds !== null,
      run: toggleIsolationFromSelection,
    },
    {
      id: 'select.hide',
      label: messages.editorHideSelected,
      category: 'select',
      shortcuts: ['H'],
      when: (ctx) => ctx.hasSelection,
      run: hideSelectedNodes,
    },
    {
      id: 'select.unhide',
      label: messages.editorUnhideAll,
      category: 'select',
      shortcuts: ['Alt+H'],
      run: () => store().showAllNodes(),
    },
    {
      id: 'select.xray',
      label: messages.editorXray,
      category: 'select',
      shortcuts: ['Z'],
      run: () => store().toggleXray(),
    },
    {
      id: 'select.box',
      label: messages.editorBoxSelect,
      category: 'select',
      shortcuts: ['B'],
      run: deps.toggleBoxSelect,
    },
    {
      id: 'select.lasso',
      label: messages.editorLassoSelect,
      category: 'select',
      shortcuts: ['Shift+B'],
      run: deps.toggleLassoSelect,
    },
    {
      id: 'object.delete',
      label: messages.editorDeleteNode,
      category: 'object',
      shortcuts: ['Delete', 'Backspace'],
      when: (ctx) => ctx.hasSelection,
      run: deleteSelection,
    },
    {
      id: 'object.duplicate',
      label: messages.editorDuplicateNode,
      category: 'object',
      shortcuts: ['Ctrl+D'],
      when: (ctx) => ctx.selectionCount === 1,
      run: duplicateSelection,
    },
    {
      id: 'object.duplicateLinked',
      label: messages.editorLinkInstance,
      category: 'object',
      shortcuts: ['Ctrl+Shift+D'],
      when: canDuplicateLinked,
      run: duplicateLinkedSelection,
    },
    {
      id: 'object.group',
      label: messages.editorGroupSelection,
      category: 'object',
      shortcuts: ['Ctrl+G'],
      when: (ctx) => ctx.selectionCount >= 2,
      run: groupSelection,
    },
    {
      id: 'object.explodeGroup',
      label: messages.editorExplodeGroupSelection,
      category: 'object',
      shortcuts: [],
      when: (ctx) => ctx.selectionCount >= 2,
      run: explodeGroupSelection,
    },
    {
      id: 'object.ungroup',
      label: messages.editorUngroupSelection,
      category: 'object',
      shortcuts: ['Ctrl+Shift+G'],
      when: (ctx) => ctx.hasSelection,
      run: ungroupSelection,
    },
    {
      id: 'object.copy',
      label: messages.editorDuplicateNode,
      category: 'object',
      shortcuts: ['Ctrl+C'],
      when: (ctx) => ctx.hasSelection,
      run: copySelection,
    },
    {
      id: 'object.paste',
      label: messages.historyPaste,
      category: 'object',
      shortcuts: ['Ctrl+V'],
      run: pasteSelection,
    },
    {
      id: 'object.measure',
      label: messages.editorMeasure,
      category: 'object',
      shortcuts: ['M'],
      run: deps.toggleMeasure,
    },
    {
      id: 'view.focus',
      label: messages.editorFocus,
      category: 'view',
      shortcuts: ['F'],
      when: (ctx) => ctx.hasSelection,
      run: deps.focusSelected,
    },
    {
      id: 'view.fitAll',
      label: messages.editorFitAll,
      category: 'view',
      shortcuts: ['Home'],
      run: () => store().requestView('fit-all'),
    },
    {
      id: 'edit.undo',
      label: messages.editorUndo,
      category: 'edit',
      shortcuts: ['Ctrl+Z'],
      when: (ctx) => ctx.canUndo,
      run: () => store().undo(),
    },
    {
      id: 'edit.redo',
      label: messages.editorRedo,
      category: 'edit',
      shortcuts: ['Ctrl+Y', 'Ctrl+Shift+Z'],
      when: (ctx) => ctx.canRedo,
      run: () => store().redo(),
    },
    {
      id: 'edit.save',
      label: messages.editorSave,
      category: 'edit',
      shortcuts: ['Mod+S'],
      run: deps.save,
    },
    {
      id: 'edit.palette',
      label: messages.editorCommandPalette,
      category: 'edit',
      shortcuts: ['F3'],
      run: deps.openPalette,
    },
    {
      id: 'edit.help',
      label: messages.editorShortcutsTitle,
      category: 'edit',
      shortcuts: ['Shift+/'],
      run: deps.openHelp,
    },
    {
      id: 'edit.history',
      label: messages.editorHistoryPanel,
      category: 'edit',
      shortcuts: [],
      run: deps.openHistory,
    },
    {
      id: 'animation.toggleTimeline',
      label: messages.editorTimeline,
      category: 'view',
      shortcuts: [],
      run: () => store().toggleTimeline(),
    },
    {
      id: 'animation.playPause',
      label: messages.editorTimelinePlay,
      category: 'view',
      shortcuts: ['Space'],
      // 没有动画数据时不抢占空格（避免与未来的漫游/预览快捷键冲突）。
      when: () => store().scene?.animation !== undefined,
      run: () => {
        const state = store()
        if (!state.timelineOpen) state.toggleTimeline()
        state.setAnimationPlaying(!state.animationPlaying)
      },
    },
    {
      id: 'animation.addKeyframe',
      label: messages.editorTimelineAddKeyframe,
      category: 'object',
      shortcuts: ['K'],
      when: (ctx) => ctx.hasSelection && !ctx.editing,
      run: () => {
        const state = store()
        const scene = state.scene
        if (!scene || !state.selectedId) return
        const node = getNode(scene, state.selectedId)
        if (!node) return
        if (!state.timelineOpen) state.toggleTimeline()
        // 三个变换通道一次写入，只留一条历史。
        state.beginInteraction('editorAnimationKeyframeAdded')
        for (const property of ['position', 'rotation', 'scale'] as const) {
          const value = animationValueFromNode(node, property)
          if (value) {
            state.addKeyframe(node.id, property, state.animationTime, value, { record: false })
          }
        }
        state.endInteraction()
      },
    },
    {
      id: 'modifier.boolean.difference',
      label: `${messages.editorModifierAddBoolean} · ${messages.editorModifierDifference}`,
      category: 'object',
      shortcuts: [],
      when: () => {
        const state = store()
        return state.scene !== null && selectedMeshes(state.scene, state.selectedIds).length === 2
      },
      run: () => addBooleanModifier('difference'),
    },
    {
      id: 'modifier.boolean.union',
      label: `${messages.editorModifierAddBoolean} · ${messages.editorModifierUnion}`,
      category: 'object',
      shortcuts: [],
      when: () => {
        const state = store()
        return state.scene !== null && selectedMeshes(state.scene, state.selectedIds).length === 2
      },
      run: () => addBooleanModifier('union'),
    },
    {
      id: 'modifier.boolean.intersect',
      label: `${messages.editorModifierAddBoolean} · ${messages.editorModifierIntersect}`,
      category: 'object',
      shortcuts: [],
      when: () => {
        const state = store()
        return state.scene !== null && selectedMeshes(state.scene, state.selectedIds).length === 2
      },
      run: () => addBooleanModifier('intersect'),
    },
    {
      id: 'modifier.clip.inside',
      label: `${messages.editorModifierAddClip} · ${messages.editorModifierClipKeepInside}`,
      category: 'object',
      shortcuts: [],
      when: () => {
        const state = store()
        return state.scene !== null && selectedMeshes(state.scene, state.selectedIds).length === 2
      },
      run: () => addClipModifier('inside'),
    },
    {
      id: 'modifier.clip.outside',
      label: `${messages.editorModifierAddClip} · ${messages.editorModifierClipKeepOutside}`,
      category: 'object',
      shortcuts: [],
      when: () => {
        const state = store()
        return state.scene !== null && selectedMeshes(state.scene, state.selectedIds).length === 2
      },
      run: () => addClipModifier('outside'),
    },
    {
      id: 'modifier.bevel',
      label: messages.editorModifierAddBevel,
      category: 'object',
      shortcuts: ['Ctrl+Shift+B'],
      when: () => {
        const state = store()
        return state.scene !== null && selectedMeshes(state.scene, state.selectedIds).length === 1
      },
      run: addBevelModifier,
    },
    ...alignEntries.map<EditorCommand>((entry) => ({
      id: entry.id,
      label: `${messages.editorAlignToActive} · ${entry.label}`,
      category: 'object',
      shortcuts: [],
      when: (ctx) => ctx.selectionCount >= 2,
      run: () => alignToActive(entry.axis, entry.edge),
    })),
    ...gapEntries.map<EditorCommand>((entry) => ({
      id: entry.id,
      label: entry.label,
      category: 'object',
      shortcuts: [],
      when: (ctx) => ctx.selectionCount >= 3,
      run: () => distributeGaps(entry.axis),
    })),
  ]
}

export function commandContextFromStore(overrides: {
  dialogOpen: boolean
  editing: boolean
  modalTransform: boolean
}): CommandContext {
  const state = useEditorStore.getState()
  return {
    hasSelection: state.selectedIds.size > 0,
    selectionCount: state.selectedIds.size,
    editing: overrides.editing,
    dialogOpen: overrides.dialogOpen,
    activeTool: state.tool,
    modalTransform: overrides.modalTransform,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  }
}

/** 当前选中节点里未锁定的数量，供对齐类命令复用。 */
export function unlockedSelectionCount(): number {
  const state = useEditorStore.getState()
  if (!state.scene) return 0
  return getSelectedNodes(state.scene, state.selectedIds).filter((node) => !node.locked).length
}
