'use client'

import { useEffect } from 'react'

import { useEditorStore } from '../editor-store'
import { useMeshEditStore } from '../mesh-edit-store'
import { handleTransformSessionKey } from '../transform-session'
import { commandContextFromStore } from './registry'
import { recordRecentCommand, rememberCommandRun, repeatLastCommandRun } from './runtime'
import { isEditableTarget, matchShortcut } from './shortcut'
import type { EditorCommand } from './types'

/** 输入框内也允许的全局命令（保存）。 */
const GLOBAL_IN_EDITABLE = new Set(['edit.save'])
/** 弹窗打开时仍允许的命令。 */
const GLOBAL_IN_DIALOG = new Set(['edit.save'])

/**
 * 全局快捷键入口：模态变换优先，其次按注册表匹配；
 * 输入框、弹窗、输入法组合态与曲线管绘制状态下不会误触发。
 */
export function useCommandKeyboard(
  commands: readonly EditorCommand[],
  isDialogOpen: () => boolean,
): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return

      // 模态变换优先于焦点控件：层级行等元素会为 Enter/Space 调用
      // preventDefault，不能让模态的确认/取消被吞掉。
      if (handleTransformSessionKey(event)) return
      if (event.defaultPrevented) return

      const state = useEditorStore.getState()
      const editing = isEditableTarget(event.target)
      const dialogOpen = isDialogOpen()
      const meshEdit = useMeshEditStore.getState()

      if (meshEdit.nodeId && !editing && !dialogOpen) {
        if (event.key === '1' || event.key === '2' || event.key === '3') {
          event.preventDefault()
          event.stopPropagation()
          meshEdit.setMode(event.key === '1' ? 'vertex' : event.key === '2' ? 'edge' : 'face')
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          meshEdit.exit()
          return
        }
      }

      if (state.sweepDrawActive) {
        const save = commands.find((command) => command.id === 'edit.save')
        if (save && save.shortcuts.some((shortcut) => matchShortcut(event, shortcut))) {
          event.preventDefault()
          save.run()
        }
        return
      }

      const context = commandContextFromStore({
        dialogOpen,
        editing,
        modalTransform: false,
      })

      for (const command of commands) {
        if (!command.shortcuts.some((shortcut) => matchShortcut(event, shortcut))) continue
        if (
          meshEdit.nodeId &&
          (command.id.startsWith('transform.') || command.id.startsWith('tool.'))
        ) {
          continue
        }
        if (editing && !GLOBAL_IN_EDITABLE.has(command.id)) continue
        if (dialogOpen && !GLOBAL_IN_DIALOG.has(command.id)) continue
        if (command.when && !command.when(context)) continue

        event.preventDefault()
        event.stopPropagation()
        recordRecentCommand(command.id)
        rememberCommandRun(command)
        command.run()
        return
      }

      // 没有命中命令时保持浏览器默认行为；Esc 清空选择由命令表负责。
      // 框选/测量模式自己处理 Esc，避免退出模式时顺带清空选择。
      if (
        event.key === 'Escape' &&
        !editing &&
        !dialogOpen &&
        !state.measureMode &&
        state.marqueeMode === null
      ) {
        state.clearSelection()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [commands, isDialogOpen])
}

/** 命令面板执行入口：复用最近使用记录与重复命令。 */
export function executeCommand(command: EditorCommand): void {
  recordRecentCommand(command.id)
  rememberCommandRun(command)
  command.run()
}

/** Shift+R 在无变换时退化为重复上一条命令。 */
export function repeatLastAction(): boolean {
  return repeatLastCommandRun()
}
