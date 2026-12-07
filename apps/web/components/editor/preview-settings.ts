'use client'

import { create } from 'zustand'

/**
 * D8.7 编辑器本地预览设置：只影响画布交互精度，绝不写入 Scene。
 * 刷新页面回到“简化预览”，分享/缩略图/GLB 始终使用入库全精度。
 */
interface EditorPreviewState {
  fullPrecision: boolean
  /** D13.5 实验：按相机距离切换程序化曲面精度；默认关。 */
  lodEnabled: boolean
  /** 动效预览；默认开，关闭后回到基础姿态并按需渲染。 */
  motionPreview: boolean
  setFullPrecision: (value: boolean) => void
  setLodEnabled: (value: boolean) => void
  setMotionPreview: (value: boolean) => void
}

export const useEditorPreviewStore = create<EditorPreviewState>((set) => ({
  fullPrecision: false,
  lodEnabled: false,
  motionPreview: true,
  setFullPrecision: (value) => set({ fullPrecision: value }),
  setLodEnabled: (value) => set({ lodEnabled: value }),
  setMotionPreview: (value) => set({ motionPreview: value }),
}))
