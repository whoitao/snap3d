/**
 * 桌面端（Tauri）原生桥。
 *
 * 页面在浏览器里运行时 `window.__SNAP3D_DESKTOP__` 不存在，所有函数自动回落到
 * 浏览器下载逻辑；在桌面壳里由 Tauri 初始化脚本注入该对象。
 */
export interface DesktopSaveOutcome {
  saved: boolean
  path?: string
}

export interface DesktopSceneFile {
  name: string
  path: string
  text: string
  nodeCount: number
}

interface DesktopBridge {
  version: string
  platform: string
  ready(): Promise<void>
  saveFile(input: { name: string; mime: string; dataBase64: string }): Promise<string | null>
  readSceneFile(): Promise<DesktopSceneFile | null>
  /** 关联 / 拖拽 / 最近文件带进来的待导入场景（一次性）。 */
  takePendingScene(): Promise<DesktopSceneFile | null>
  recordRecentProject(input: { id: string; name: string }): Promise<void>
  revealInFolder(path: string): Promise<void>
  copyText(text: string): Promise<void>
  /** 上报网页构建标识，供桌面端「关于」面板展示。 */
  setWebBuild(build: string): Promise<void>
  /** 订阅原生菜单动作；返回取消订阅函数。 */
  onMenu(handler: (action: string) => void): () => void
  /** 订阅「有新的本地场景待导入」；返回取消订阅函数。 */
  onOpenFile(handler: () => void): () => void
}

declare global {
  interface Window {
    __SNAP3D_DESKTOP__?: DesktopBridge
  }
}

export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === 'undefined') return null
  return window.__SNAP3D_DESKTOP__ ?? null
}

export function isDesktop(): boolean {
  return getDesktopBridge() !== null
}

/** 订阅桌面端菜单动作；浏览器中返回空取消函数。 */
export function onDesktopMenu(handler: (action: string) => void): () => void {
  const bridge = getDesktopBridge()
  if (!bridge?.onMenu) return () => {}
  return bridge.onMenu(handler)
}

/** 订阅桌面端「打开本地场景」通知；浏览器中返回空取消函数。 */
export function onDesktopOpenFile(handler: () => void): () => void {
  const bridge = getDesktopBridge()
  if (!bridge?.onOpenFile) return () => {}
  return bridge.onOpenFile(handler)
}

/** 取走待导入场景（关联 / 拖拽 / 最近文件）；浏览器中始终返回 null。 */
export async function takePendingScene(): Promise<DesktopSceneFile | null> {
  const bridge = getDesktopBridge()
  if (!bridge?.takePendingScene) return null
  try {
    return await bridge.takePendingScene()
  } catch {
    return null
  }
}

/** 打开本地场景选择框；浏览器中返回 null（由页面自行回落）。 */
export async function openSceneFile(): Promise<DesktopSceneFile | null> {
  const bridge = getDesktopBridge()
  if (!bridge?.readSceneFile) return null
  try {
    return await bridge.readSceneFile()
  } catch {
    return null
  }
}

/** 把当前项目登记到桌面端「最近项目」；浏览器中为空操作。 */
export function recordRecentProject(id: string, name: string): void {
  const bridge = getDesktopBridge()
  if (!bridge?.recordRecentProject) return
  void bridge.recordRecentProject({ id, name }).catch(() => {})
}

/** 在文件管理器中定位文件；浏览器中为空操作。 */
export async function revealInFolder(path: string): Promise<boolean> {
  const bridge = getDesktopBridge()
  if (!bridge?.revealInFolder) return false
  try {
    await bridge.revealInFolder(path)
    return true
  } catch {
    return false
  }
}

/** 把网页构建标识同步给桌面端；浏览器中为空操作。 */
export function reportWebBuild(build: string): void {
  const bridge = getDesktopBridge()
  if (!bridge?.setWebBuild) return
  void bridge.setWebBuild(build).catch(() => {})
}

/** 复制文本：桌面端优先走原生剪贴板，浏览器回落到 Clipboard API。 */
export async function copyText(text: string): Promise<boolean> {
  const bridge = getDesktopBridge()
  if (bridge) {
    try {
      await bridge.copyText(text)
      return true
    } catch {
      // 继续尝试浏览器方案
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }

  return false
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

/** 统一保存入口：桌面端走系统保存对话框，浏览器保持 <a download> 行为。 */
export async function saveBlob(blob: Blob, fileName: string): Promise<DesktopSaveOutcome> {
  const bridge = getDesktopBridge()
  if (bridge) {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const path = await bridge.saveFile({
      name: fileName,
      mime: blob.type || 'application/octet-stream',
      dataBase64: toBase64(bytes),
    })
    return path ? { saved: true, path } : { saved: false }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { saved: true }
}
