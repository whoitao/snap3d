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
  /** 拆解预览进度（0–1）；只影响画布展示，不写入场景或撤销栈。 */
  explodeProgress: number
  setFullPrecision: (value: boolean) => void
  setLodEnabled: (value: boolean) => void
  setMotionPreview: (value: boolean) => void
  setExplodeProgress: (value: number) => void
}

const EXPLODE_PROGRESS_PREFIX = 's3d.editor.explode'

/** 拆解预览进度只记在本机：刷新后回到上次位置，仍然不写入 Scene。 */
export function loadExplodeProgress(projectId: string): number {
  try {
    const raw = window.localStorage.getItem(`${EXPLODE_PROGRESS_PREFIX}.${projectId}`)
    if (!raw) return 0
    const value = Number(raw)
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
  } catch {
    return 0
  }
}

export function saveExplodeProgress(projectId: string, value: number): void {
  try {
    window.localStorage.setItem(`${EXPLODE_PROGRESS_PREFIX}.${projectId}`, String(value))
  } catch {
    // 隐私模式写入失败只影响记忆，不影响编辑。
  }
}

export const useEditorPreviewStore = create<EditorPreviewState>((set) => ({
  fullPrecision: false,
  lodEnabled: false,
  motionPreview: true,
  explodeProgress: 0,
  setFullPrecision: (value) => set({ fullPrecision: value }),
  setLodEnabled: (value) => set({ lodEnabled: value }),
  setMotionPreview: (value) => set({ motionPreview: value }),
  setExplodeProgress: (value) =>
    set({ explodeProgress: Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0 }),
}))
