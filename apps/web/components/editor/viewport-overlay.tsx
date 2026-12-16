'use client'

import { getNode, type RenderProfileEnvironmentPreset, type Scene } from '@snap3d/scene'
import { Bookmark, PictureInPicture2, Scan, ScanSearch } from 'lucide-react'
import { useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { CameraBookmarks } from './camera-bookmarks'
import { CameraPip } from './camera-pip'
import { useEditorStore } from './editor-store'
import { PivotControls } from './pivot-controls'
import { useEditorRenderSettings } from './render-settings'
import { ViewportTools } from './viewport-tools'

/**
 * 视口视角菜单：Top / Front / Right / Iso。
 * 现在锚定在工具栏相机图标下方，与相机自身的下拉分开。
 */
export function ViewportAxesMenu() {
  const { messages } = useWebPreferences()
  const requestView = useEditorStore((state) => state.requestView)
  const axes = [
    ['top', messages.editorViewTop],
    ['front', messages.editorViewFront],
    ['right', messages.editorViewRight],
    ['iso', messages.editorViewIso],
  ] as const

  return (
    <div className="editor-axis-menu">
      {axes.map(([type, label]) => (
        <button
          key={type}
          type="button"
          className="editor-axis-button"
          onClick={() => requestView(type)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/**
 * 相机入口工具层（D9.6 / D9.7 / D9.8）：
 * Fit、画中画、视角书签。现在排在工具栏相机按钮下方、视角菜单右侧；
 * 全部只影响观察视角，不写入活动相机。
 */
export function ViewportOverlay({
  scene,
  environments,
}: {
  scene: Scene
  environments: readonly RenderProfileEnvironmentPreset[]
}) {
  const { messages } = useWebPreferences()
  const requestView = useEditorStore((state) => state.requestView)
  const lookThroughId = useEditorStore((state) => state.lookThroughId)
  const hasSelection = useEditorStore((state) => state.selectedIds.size > 0)
  const frameRate = useEditorStore((state) => state.frameRate)
  const renderSettings = useEditorRenderSettings()
  const [pipOpen, setPipOpen] = useState(false)
  const [bookmarksOpen, setBookmarksOpen] = useState(false)

  const showPerfHint = renderSettings.postProcessing.enabled && frameRate > 0 && frameRate < 45

  const cameraId = lookThroughId ?? scene.editor.activeCameraId
  const cameraNode = getNode(scene, cameraId)
  const hasCamera = cameraNode?.type === 'camera'

  return (
    <>
      <div className="editor-view-overlay">
        <ViewportAxesMenu />
        <PivotControls />
        <ViewportTools scene={scene} />
        <div className="editor-view-overlay__group">
          <button
            type="button"
            className="editor-overlay-icon"
            title={messages.editorFitAll}
            aria-label={messages.editorFitAll}
            onClick={() => requestView('fit-all')}
          >
            <Scan size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="editor-overlay-icon"
            title={messages.editorFitSelection}
            aria-label={messages.editorFitSelection}
            disabled={!hasSelection}
            onClick={() => requestView('fit-selection')}
          >
            <ScanSearch size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={pipOpen ? 'editor-overlay-icon is-active' : 'editor-overlay-icon'}
            title={messages.editorPip}
            aria-label={messages.editorPip}
            aria-pressed={pipOpen}
            disabled={!hasCamera}
            onClick={() => setPipOpen((value) => !value)}
          >
            <PictureInPicture2 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={bookmarksOpen ? 'editor-overlay-icon is-active' : 'editor-overlay-icon'}
            title={messages.editorBookmarks}
            aria-label={messages.editorBookmarks}
            aria-pressed={bookmarksOpen}
            onClick={() => setBookmarksOpen((value) => !value)}
          >
            <Bookmark size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {showPerfHint && (
        <div className="editor-perf-hint" role="status">
          {messages.editorRenderPerfHint.replace('{fps}', String(frameRate))}
        </div>
      )}

      {bookmarksOpen && <CameraBookmarks onClose={() => setBookmarksOpen(false)} />}

      {pipOpen && hasCamera && (
        <CameraPip
          scene={scene}
          environments={environments}
          cameraId={cameraId}
          label={messages.editorPipClose}
          onClose={() => setPipOpen(false)}
        />
      )}
    </>
  )
}
