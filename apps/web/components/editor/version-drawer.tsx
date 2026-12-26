'use client'

import {
  formatWebMessage,
  type ProjectVersionDetail,
  type ProjectVersionListData,
  type ProjectVersionSummary,
  type RestoreProjectVersionResult,
} from '@snap3d/shared'
import { computeSceneBudget, type Scene } from '@snap3d/scene'
import {
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  History,
  ImageOff,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import Image from 'next/image'
import { useCallback, useEffect, useId, useMemo, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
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
        <Image
          src={url}
          alt=""
          width={large ? 72 : 56}
          height={large ? 72 : 56}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          onError={() => setFailed(true)}
        />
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
  /** 待删除的版本：非空时展示二次确认弹窗。 */
  const [deleteTarget, setDeleteTarget] = useState<ProjectVersionSummary | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [helpHovered, setHelpHovered] = useState(false)
  const [helpFocused, setHelpFocused] = useState(false)
  const helpTooltipId = useId()
  const helpOpen = helpHovered || helpFocused

  const currentMetrics = useMemo(() => {
    if (!scene) return { nodes: 0, triangles: 0, materials: 0 }
    const budget = computeSceneBudget(scene, { measureBytes: false, collectBreakdown: false })
    return {
      nodes: budget.totals.nodes,
      triangles: budget.totals.triangles,
      materials: Object.keys(scene.materials ?? {}).length,
    }
  }, [scene])

  /** 抽屉只有 270px，列表里省略年份，只保留月日与时间；完整时间放 title。 */
  const timeFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
    [locale],
  )
  const fullTimeFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
    [locale],
  )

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
      // 删除确认弹窗打开时，Esc 只关闭弹窗，不关闭整个抽屉。
      if (event.key === 'Escape' && !busy && !deleteTarget) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, deleteTarget, onClose])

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

  /** 删除历史快照：确认后删除并刷新列表；被删版本正在预览时同步清空。 */
  const removeVersion = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setError('')
    try {
      await apiFetch(`/v1/projects/${projectId}/versions/${deleteTarget.id}`, { method: 'DELETE' })
      if (previewTarget?.id === deleteTarget.id) {
        setPreviewTarget(null)
        setPreview(null)
      }
      setDeleteTarget(null)
      // 删掉当前页最后一条时回退一页，避免停留在空白页。
      if (data && data.items.length <= 1 && page > 1) {
        setPage((value) => Math.max(1, value - 1))
      } else {
        await load()
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorVersionDeleteFailed)
    } finally {
      setDeleting(false)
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

  const formatTime = (value: string) => timeFormat.format(new Date(value))
  const formatFullTime = (value: string) => fullTimeFormat.format(new Date(value))

  /**
   * 列表标题只展示版本号；恢复快照保留来源版本，用 locale 文案区分。
   * 发布标签仍以「发布 vN」存库，这里只做展示层剥离。
   */
  const getVersionTitle = (item: ProjectVersionSummary) => {
    const label = item.label?.trim()
    const restored = label?.match(/^恢复自\s*v(\d+)$/)
    if (restored) {
      return formatWebMessage(messages.editorVersionRestoredFrom, { version: restored[1] })
    }
    if (!label || /^发布\s*v\d+$/.test(label)) return `v${item.version}`
    return label
  }

  const totalPages = data?.pagination.totalPages ?? 0
  const previewMaterials = preview
    ? Object.keys((preview.scene.materials ?? {}) as Record<string, unknown>).length
    : 0

  return (
    <>
      <div className="version-drawer-backdrop" role="presentation" onClick={onClose}>
        <aside
          className="version-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={messages.editorVersions}
          onClick={(event) => event.stopPropagation()}
        >
          <header className="version-drawer-header">
            <h2>
              <History size={16} aria-hidden="true" />
              <span>{messages.editorVersions}</span>
            </h2>
            <div className="version-drawer-actions">
              <span className="version-help">
                <button
                  type="button"
                  className="version-help-trigger"
                  aria-label={messages.editorVersionsHelp}
                  aria-describedby={helpOpen ? helpTooltipId : undefined}
                  onMouseEnter={() => setHelpHovered(true)}
                  onMouseLeave={() => setHelpHovered(false)}
                  onFocus={() => setHelpFocused(true)}
                  onBlur={() => setHelpFocused(false)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && helpOpen) {
                      event.preventDefault()
                      event.stopPropagation()
                      setHelpHovered(false)
                      setHelpFocused(false)
                    }
                  }}
                >
                  <HelpCircle size={14} aria-hidden="true" />
                </button>
                {helpOpen && (
                  <span id={helpTooltipId} className="version-help-tooltip" role="tooltip">
                    {messages.editorVersionsDesc}
                  </span>
                )}
              </span>
              <button
                type="button"
                className="icon-button version-drawer-close"
                aria-label={messages.cancel}
                onClick={onClose}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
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
                {data.items.map((item) => {
                  const title = getVersionTitle(item)
                  return (
                    <li key={item.id} className="version-row">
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
                          <span className="version-title-row">
                            <strong title={title}>{title}</strong>
                            <time
                              className="version-time"
                              dateTime={item.createdAt}
                              title={formatFullTime(item.createdAt)}
                            >
                              {formatTime(item.createdAt)}
                            </time>
                          </span>
                          <small
                            className="muted version-author"
                            title={item.authorName ?? messages.editorVersionUnknownAuthor}
                          >
                            {formatWebMessage(messages.editorVersionAuthor, {
                              name: item.authorName ?? messages.editorVersionUnknownAuthor,
                            })}
                          </small>
                          <span className="version-metrics">
                            {formatWebMessage(messages.editorVersionNodes, {
                              count: item.nodeCount,
                            })}
                            {' · '}
                            {formatWebMessage(messages.editorVersionTriangles, {
                              count: item.triangleCount,
                            })}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="version-delete"
                        title={messages.deleteProject}
                        aria-label={formatWebMessage(messages.editorVersionDeleteTitle, {
                          version: item.version,
                        })}
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </li>
                  )
                })}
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
                  <div className="version-preview-summary">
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
                  </div>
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

      <ConfirmDialog
        open={deleteTarget !== null}
        tone="danger"
        title={
          deleteTarget
            ? formatWebMessage(messages.editorVersionDeleteTitle, {
                version: deleteTarget.version,
              })
            : ''
        }
        message={messages.editorVersionDeleteWarning}
        confirmLabel={messages.deleteProject}
        cancelLabel={messages.cancel}
        onConfirm={() => void removeVersion()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
      />
    </>
  )
}
