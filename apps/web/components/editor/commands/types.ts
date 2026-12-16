import type { EditorTool } from '../editor-store'

export type CommandCategory = 'transform' | 'select' | 'object' | 'view' | 'edit'

export interface CommandContext {
  hasSelection: boolean
  selectionCount: number
  editing: boolean
  dialogOpen: boolean
  activeTool: EditorTool
  modalTransform: boolean
  canUndo: boolean
  canRedo: boolean
}

export interface EditorCommand {
  id: string
  label: string
  category: CommandCategory
  shortcuts: string[]
  when?: (context: CommandContext) => boolean
  run: () => void
  /** 菜单/面板中用于说明命令的补充文案。 */
  description?: string
}

export const CATEGORY_ORDER: CommandCategory[] = ['transform', 'select', 'object', 'view', 'edit']
