'use client'

import {
  type AssetPresetView,
  type CompositeGeometry,
  type PublicEnvironment,
  type PublicProjectType,
} from '@snap3d/shared'
import type { Scene } from '@snap3d/scene'
import { PackagePlus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { SelectField } from '@/components/select-field'
import { useWebPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'
import { resolveModelScope } from '@/lib/model-loader'
import { blobToDataUrl, renderAssetThumbnail } from '@/lib/render-thumbnail'

import { buildCompositeAsset } from './composite-export'

interface SaveAsAssetButtonProps {
  scene: Scene
  rootId: string | null
  projectId?: string | null
  projectType?: PublicProjectType | null
  environments?: readonly PublicEnvironment[]
  isGuest?: boolean
  onCreated?: (asset: AssetPresetView) => void
}

type PreviewState = 'idle' | 'loading' | 'ready' | 'failed'

/**
 * C1a：把当前子树「存为素材」。
 * 序列化复用 composite-export，缩略图在浏览器侧走与项目封面相同的离屏渲染管线。
 */
export function SaveAsAssetButton({
  scene,
  rootId,
  projectId,
  projectType,
  environments = [],
  isGuest = false,
  onCreated,
}: SaveAsAssetButtonProps) {
  const { messages } = useWebPreferences()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [previewState, setPreviewState] = useState<PreviewState>('idle')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const categories = projectType?.config.assetCategories ?? []
  const rootNode = useMemo(
    () => (rootId ? (scene.nodes.find((node) => node.id === rootId) ?? null) : null),
    [scene.nodes, rootId],
  )
  const exportResult = useMemo(
    () => (rootId ? buildCompositeAsset(scene, rootId, { resolveModelScope }) : null),
    [scene, rootId],
  )
  const blockedByProjectModel =
    exportResult?.ok === false && exportResult.reason === 'project-model'

  useEffect(() => {
    if (!open) return
    setName(rootNode?.name ?? '')
    setCategory(categories[0]?.key ?? '')
    setError(blockedByProjectModel ? messages.editorSaveAsAssetProjectModel : '')
    setPreview(null)
    setPreviewState('idle')
    // 只在打开时重置表单；分类目录变化不覆盖用户已输入的内容。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rootId])

  useEffect(() => {
    if (!open || !exportResult?.ok) return

    let cancelled = false
    setPreview(null)
    setPreviewState('loading')

    const geometry = JSON.parse(exportResult.json) as CompositeGeometry
    void renderAssetThumbnail(geometry, { environments, width: 180, height: 120 })
      .then((blob) => blobToDataUrl(blob))
      .then((dataUrl) => {
        if (cancelled) return
        setPreview(dataUrl)
        setPreviewState('ready')
      })
      .catch((caught) => {
        if (cancelled) return
        console.error('[snap3d-web] render asset thumbnail failed', caught)
        setPreviewState('failed')
      })

    return () => {
      cancelled = true
    }
  }, [open, exportResult, environments])

  useEffect(() => {
    if (!open || busy) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, busy])

  if (isGuest || !rootId || !projectId || !rootNode) return null
  if (!exportResult) return null
  if (!exportResult.ok && !blockedByProjectModel) return null

  const save = async () => {
    if (busy || blockedByProjectModel || !exportResult?.ok) return
    const trimmedName = name.trim()
    const trimmedCategory = category.trim()
    if (!trimmedName || !trimmedCategory) return

    setBusy(true)
    setError('')
    try {
      const created = await apiFetch<AssetPresetView>('/v1/library/assets', {
        method: 'POST',
        body: JSON.stringify({
          projectId,
          rootId,
          name: trimmedName,
          description: null,
          category: trimmedCategory,
          geometry: JSON.parse(exportResult.json),
          thumbnail: preview,
        }),
      })
      onCreated?.(created)
      setOpen(false)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorSaveAsAssetFailed)
    } finally {
      setBusy(false)
    }
  }

  const canSave =
    name.trim().length > 0 && category.trim().length > 0 && !busy && !blockedByProjectModel

  return (
    <>
      <button
        type="button"
        className="icon-button tiny"
        title={messages.editorSaveAsAsset}
        aria-label={messages.editorSaveAsAsset}
        onClick={() => setOpen(true)}
      >
        <PackagePlus size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => {
            if (!busy) setOpen(false)
          }}
        >
          <section
            className="modal save-asset-modal"
            role="dialog"
            aria-modal="true"
            aria-label={messages.editorSaveAsAsset}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="modal-header">
              <h2>{messages.editorSaveAsAsset}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label={messages.cancel}
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </header>

            <p className="muted">{messages.editorSaveAsAssetHint}</p>

            <div className="save-asset-preview" aria-live="polite">
              {preview ? (
                <img src={preview} alt="" />
              ) : (
                <span>
                  {previewState === 'failed'
                    ? messages.editorSaveAsAssetPreviewFailed
                    : messages.editorSaveAsAssetGenerating}
                </span>
              )}
            </div>

            <label className="field">
              <span>{messages.editorSaveAsAssetName}</span>
              <input
                value={name}
                maxLength={120}
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
            </label>

            <div className="field">
              <span>{messages.editorSaveAsAssetCategory}</span>
              {categories.length > 0 ? (
                <SelectField
                  ariaLabel={messages.editorSaveAsAssetCategory}
                  value={category}
                  onChange={setCategory}
                  options={categories.map((item) => ({ value: item.key, label: item.name }))}
                />
              ) : (
                <input
                  value={category}
                  maxLength={40}
                  placeholder={messages.editorSaveAsAssetCategoryHint}
                  onChange={(event) => setCategory(event.target.value)}
                />
              )}
            </div>

            {error && <p className="field-error">{error}</p>}

            <div className="modal-actions">
              <button
                type="button"
                className="button button-ghost"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                {messages.cancel}
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={!canSave}
                onClick={() => void save()}
              >
                {busy ? messages.editorSaveAsAssetSaving : messages.editorSaveAsAssetSave}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
