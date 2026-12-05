'use client'

/**
 * 编辑器观察相机的临时状态。
 *
 * 轴视图 / Fit / 看穿只改变观察视角，不写入 Scene 的活动相机；
 * 工具栏「从当前视角新建相机」与书签保存需要读取这里的最近一帧视角。
 */
export interface EditorViewSnapshot {
  position: [number, number, number]
  target: [number, number, number]
  projection: 'perspective' | 'orthographic'
  fov: number
  near: number
  far: number
  zoom: number
}

let snapshot: EditorViewSnapshot | null = null

export function writeEditorView(next: EditorViewSnapshot | null): void {
  snapshot = next
}

export function readEditorView(): EditorViewSnapshot | null {
  return snapshot
}
