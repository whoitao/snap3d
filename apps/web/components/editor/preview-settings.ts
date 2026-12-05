'use client'

import { create } from 'zustand'

/**
 * D8.7 编辑器本地预览设置：只影响画布交互精度，绝不写入 Scene。
 * 刷新页面回到“简化预览”，分享/缩略图/GLB 始终使用入库全精度。
 */
interface EditorPreviewState {
  fullPrecision: boolean
  setFullPrecision: (value: boolean) => void
}

export const useEditorPreviewStore = create<EditorPreviewState>((set) => ({
  fullPrecision: false,
  setFullPrecision: (value) => set({ fullPrecision: value }),
}))
