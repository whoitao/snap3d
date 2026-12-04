'use client'

import {
  formatWebMessage,
  type ProjectVersionDetail,
  type ProjectVersionListData,
  type ProjectVersionSummary,
  type RestoreProjectVersionResult,
} from '@snap3d/shared'
import { computeSceneBudget, type Scene } from '@snap3d/scene'
import { ChevronLeft, ChevronRight, History, ImageOff, RotateCcw, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { Toast } from '@/components/toast'
import { ApiError, apiFetch } from '@/lib/api'
import { storageUrl } from '@/lib/storage'

interface VersionDrawerProps {
  projectId: string
  /** 编辑器当前场景，用于恢复确认里的节点/三角面/材质 diff。 */
  scene: Scene | null
  /** 编辑器当前基于的云端 revision，恢复时作为 If-Match。 */
  revision: number
  onClose: () => void
  onRestored: (result: RestoreProjectVersionResult) => void
}

/** A7：版本封面按存储相对路径解析；懒加载，加载失败回退占位。 */
function VersionThumbnail({
  path,
  large = false,
  emptyLabel,
}: {
  path: string | null
  large?: boolean
  emptyLabel: string
}) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [path])
  const url = storageUrl(path)

  return (
    <span className={`version-thumb${large ? ' version-thumb-large' : ''}`} aria-hidden="true">
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <>
          <ImageOff size={large ? 20 : 16} />
          <small>{emptyLabel}</small>
        </>
      )}
    </span>
  )
}

/** A6：版本抽屉，列表 + 快照预览 + 恢复确认；本身不修改编辑器状态。 */
export function VersionDrawer({
  projectId,
  scene,
  revision,
  onClose,
  onRestored,
}: VersionDrawerProps) {
  const { messages, locale } = useWebPreferences()

  const [data, setData] = useState<ProjectVersionListData | null>(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<ProjectVersionDetail | null>(null)
  const [previewTarget, setPreviewTarget] = useState<ProjectVersionSummary | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [busy, setBusy] = useState(false)

  const currentMetrics = useMemo(() => {
    if (!scene) return { nodes: 0, triangles: 0, materials: 0 }
    const budget = computeSceneBudget(scene, { measureBytes: false, collectBreakdown: false })
    return {
      nodes: budget.totals.nodes,
      triangles: budget.totals.triangles,
      materials: Object.keys(scene.materials ?? {}).length,
    }
  }, [scene])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await apiFetch<ProjectVersionListData>(
        `/v1/projects/${projectId}/versions?page=${page}&limit=20`,
      )
      setData(result)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorVersionLoadFailed)
    } finally {
      setLoading(false)
    }
  }, [messages.editorVersionLoadFailed, page, projectId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  const openPreview = async (summary: ProjectVersionSummary) => {
    setPreviewTarget(summary)
    setPreview(null)
    setPreviewLoading(true)
    setError('')
    try {
      const detail = await apiFetch<ProjectVersionDetail>(
        `/v1/projects/${projectId}/versions/${summary.id}`,
      )
      setPreview(detail)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorVersionLoadFailed)
    } finally {
      setPreviewLoading(false)
    }
  }

  const restore = async () => {
    if (!previewTarget || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await apiFetch<RestoreProjectVersionResult>(
        `/v1/projects/${projectId}/versions/${previewTarget.id}/restore`,
        { method: 'POST', headers: { 'If-Match': String(revision) } },
      )
      onRestored(result)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorVersionRestoreFailed)
    } finally {
      setBusy(false)
    }
  }

  const formatTime = (value: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(value),
    )

  const totalPages = data?.pagination.totalPages ?? 0
  const previewMaterials = preview
    ? Object.keys((preview.scene.materials ?? {}) as Record<string, unknown>).length
    : 0

  return (
    <div className="version-drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="version-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={messages.editorVersions}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="version-drawer-header">
          <div>
            <h2>
              <History size={16} aria-hidden="true" />
              {messages.editorVersions}
            </h2>
            <p className="muted">{messages.editorVersionsDesc}</p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={messages.cancel}
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        {error && (
          <Toast
            message={error}
            tone="error"
            closeLabel={messages.cancel}
            onClose={() => setError('')}
          />
        )}

        <div className="version-list">
          {loading ? (
            <p className="muted version-empty">{messages.loading}</p>
          ) : !data || data.items.length === 0 ? (
            <p className="muted version-empty">{messages.editorVersionEmpty}</p>
          ) : (
            <ul>
              {data.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`version-item${previewTarget?.id === item.id ? ' active' : ''}`}
                    onClick={() => void openPreview(item)}
                  >
                    <VersionThumbnail
                      path={item.thumbnailUrl}
                      emptyLabel={messages.editorVersionNoThumbnail}
                    />
                    <span className="version-info">
                      <strong>{item.label ?? `v${item.version}`}</strong>
                      <small className="muted">{formatTime(item.createdAt)}</small>
                      <small className="muted">
                        {formatWebMessage(messages.editorVersionAuthor, {
                          name: item.authorName ?? messages.editorVersionUnknownAuthor,
                        })}
                      </small>
                      <span className="version-metrics">
                        {formatWebMessage(messages.editorVersionNodes, { count: item.nodeCount })}
                        {' · '}
                        {formatWebMessage(messages.editorVersionTriangles, {
                          count: item.triangleCount,
                        })}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {totalPages > 1 && (
          <div className="version-pagination">
            <button
              type="button"
              className="icon-button"
              aria-label={messages.paginationPrev}
              disabled={page <= 1 || loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="muted">
              {formatWebMessage(messages.paginationPage, { page, total: totalPages })}
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label={messages.paginationNext}
              disabled={page >= totalPages || loading}
              onClick={() => setPage((value) => value + 1)}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {previewTarget && (
          <section className="version-preview">
            <h3>
              {formatWebMessage(messages.editorVersionRestoreTitle, {
                version: previewTarget.version,
              })}
            </h3>
            {previewLoading || !preview ? (
              <p className="muted">{messages.loading}</p>
            ) : (
              <>
                <VersionThumbnail
                  path={preview.thumbnailUrl}
                  large
                  emptyLabel={messages.editorVersionNoThumbnail}
                />
                <ul className="version-diff">
                  <li>
                    {formatWebMessage(messages.editorVersionDiffNodes, {
                      from: currentMetrics.nodes,
                      to: preview.nodeCount,
                    })}
                  </li>
                  <li>
                    {formatWebMessage(messages.editorVersionDiffTriangles, {
                      from: currentMetrics.triangles,
                      to: preview.triangleCount,
                    })}
                  </li>
                  <li>
                    {formatWebMessage(messages.editorVersionDiffMaterials, {
                      from: currentMetrics.materials,
                      to: previewMaterials,
                    })}
                  </li>
                </ul>
                <p className="version-warning">{messages.editorVersionRestoreWarning}</p>
                <div className="version-preview-actions">
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() => {
                      setPreviewTarget(null)
                      setPreview(null)
                    }}
                  >
                    {messages.cancel}
                  </button>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={busy}
                    onClick={() => void restore()}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    {busy ? messages.editorVersionRestoring : messages.editorVersionConfirm}
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      </aside>
    </div>
  )
}
