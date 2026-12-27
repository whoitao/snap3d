'use client'

import { formatWebMessage, type ProjectSummary, type PublicProjectType } from '@snap3d/shared'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch, cachedFetch } from '@/lib/api'
import {
  getDesktopBridge,
  onDesktopMenu,
  onDesktopOpenFile,
  openSceneFile,
  takePendingScene,
  type DesktopSceneFile,
} from '@/lib/desktop-bridge'
import { parseSceneImport, projectNameFromFile } from '@/lib/scene-import'

const UNSUPPORTED_PATHS = new Set(['/login', '/register'])

/**
 * M2 本地场景导入：双击关联 / 拖拽 / 最近文件 / 菜单选择都会落到这里，
 * 校验通过后创建新项目并跳转编辑器。浏览器中整个组件为空。
 */
export function DesktopOpenScene() {
  const { messages } = useWebPreferences()
  const pathname = usePathname()
  const blocked = UNSUPPORTED_PATHS.has(pathname)
  const blockedRef = useRef(blocked)
  blockedRef.current = blocked

  const [file, setFile] = useState<DesktopSceneFile | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const consumingRef = useRef(false)

  const consumePending = useCallback(async () => {
    if (consumingRef.current || blockedRef.current) return
    if (!getDesktopBridge()) return
    consumingRef.current = true
    try {
      const pending = await takePendingScene()
      if (pending) {
        setError('')
        setFile(pending)
      }
    } finally {
      consumingRef.current = false
    }
  }, [])

  // 冷启动（应用由文件唤起）时页面挂载后主动取一次待导入场景。
  useEffect(() => {
    void consumePending()
  }, [consumePending, pathname])

  // 登录页 / 注册页不展示导入框，待导入场景保留到进入工作区后再取。
  useEffect(() => {
    if (!blocked) return
    setFile(null)
    setError('')
  }, [blocked])

  useEffect(() => {
    if (!getDesktopBridge()) return

    const offOpen = onDesktopOpenFile(() => {
      void consumePending()
    })
    const offMenu = onDesktopMenu((action) => {
      if (action !== 'open-scene' || blockedRef.current) return
      void (async () => {
        const picked = await openSceneFile()
        if (picked) {
          setError('')
          setFile(picked)
        }
      })()
    })

    return () => {
      offOpen()
      offMenu()
    }
  }, [consumePending])

  if (!file) return null

  const close = () => {
    if (busy) return
    setFile(null)
    setError('')
  }

  const confirm = async () => {
    if (busy) return
    const parsed = parseSceneImport(file.name, file.text)
    if (parsed.ok === false) {
      setError(messages.desktopSceneImportFailed)
      return
    }

    setBusy(true)
    setError('')
    try {
      const types = await cachedFetch<{ items: PublicProjectType[] }>('/v1/project-types', 300_000)
      const type = types.items.find((item) => item.code === parsed.file.projectType)
      if (!type) {
        setError(
          formatWebMessage(messages.desktopSceneImportTypeMissing, {
            type: parsed.file.projectType,
          }),
        )
        return
      }

      const created = await apiFetch<ProjectSummary>('/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: parsed.file.name,
          projectTypeId: type.id,
          scene: parsed.file.scene,
        }),
      })

      setFile(null)
      window.location.assign(`/editor/${created.id}`)
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.message
          ? caught.message
          : messages.desktopSceneImportFailed,
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop desktop-import-backdrop" role="presentation">
      <section className="modal desktop-import-modal" role="dialog" aria-modal="true">
        <header className="modal-header">
          <h2>{messages.desktopSceneImportTitle}</h2>
        </header>

        <p>
          {formatWebMessage(messages.desktopSceneImportDesc, {
            name: projectNameFromFile(file.name),
            count: file.nodeCount,
          })}
        </p>
        <p className="muted small" title={file.path}>
          {file.path}
        </p>

        {error && <p className="alert alert-error">{error}</p>}

        <div className="modal-actions">
          <button
            type="button"
            className="button button-ghost button-sm"
            onClick={close}
            disabled={busy}
          >
            {messages.cancel}
          </button>
          <button
            type="button"
            className="button button-primary button-sm"
            onClick={() => void confirm()}
            disabled={busy}
          >
            {busy ? messages.desktopSceneImporting : messages.desktopSceneImportAction}
          </button>
        </div>
      </section>
    </div>
  )
}
