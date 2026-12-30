'use client'

import {
  formatWebMessage,
  type ProjectDetail,
  type ProjectShareListData,
  type ProjectShareView,
  type ProjectSummary,
  type PublishProjectResult,
  type PublicEnvironment,
  type SceneBudgetLimits,
  type SessionUser,
} from '@snap3d/shared'
import {
  computeSceneBudget,
  evaluateSceneTriangleStats,
  type Scene,
  type SceneBudgetEvaluation,
  type SceneV3,
  type SceneV3Presentation,
} from '@snap3d/scene'
import { X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { useSceneModelCatalog } from '@/components/scene/use-scene-model-catalog'
import { SelectField } from '@/components/select-field'
import { Toast } from '@/components/toast'
import { ApiError, apiFetch } from '@/lib/api'
import { copyText } from '@/lib/desktop-bridge'
import { resolveModelGeometry } from '@/lib/model-loader'

import { PublishCheck } from './publish-check'

interface PublishDialogProps {
  project: ProjectDetail
  /** 当前登录用户；「允许多人漫游」勾选仅对 Ultra（及管理员）可见。 */
  user: SessionUser | null
  /** 当前编辑器场景，用于发布前体检；缺省时跳过体检。 */
  scene?: Scene | null
  /** 当前 v3 展示字段；发布封面与快照必须与编辑器画面一致。 */
  presentation?: SceneV3Presentation
  /** A7：环境预设目录，与编辑器渲染保持一致。 */
  environments?: readonly PublicEnvironment[]
  limits?: SceneBudgetLimits
  /** 发布前落库当前场景，确保发布快照 = 保存版本。 */
  beforePublish?: () => Promise<boolean>
  onLocateNode?: (id: string) => void
  onClose: () => void
  onPublished: () => void
}

type BusyState = '' | 'publish' | 'share' | 'revoke' | 'unpublish'

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** index
  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`
}

/** M7 发布弹窗：生成发布快照、管理分享链接与下架。 */
export function PublishDialog({
  project,
  user,
  scene,
  presentation,
  environments = [],
  limits,
  beforePublish,
  onLocateNode,
  onClose,
  onPublished,
}: PublishDialogProps) {
  const { messages, locale } = useWebPreferences()
  // 「允许多人漫游」是 Ultra 会员能力（管理员保留便于排查）；其他档位完全不渲染该勾选。
  const canToggleMultiplayer =
    user?.roleCode === 'ultra' || (user?.roleCode.endsWith('_admin') ?? false)
  const modelCatalog = useSceneModelCatalog(scene)
  const [evaluation, setEvaluation] = useState<SceneBudgetEvaluation | null>(null)

  // M2：有修改器时先求值再体检，预算按真实三角面统计（操作数不重复计入）。
  useEffect(() => {
    let active = true
    const hasModifiers =
      scene?.nodes.some(
        (node) =>
          node.type === 'mesh' &&
          ((node as unknown as { modifiers?: unknown[] }).modifiers?.length ?? 0) > 0,
      ) ?? false
    if (!scene || !hasModifiers) {
      setEvaluation(null)
      return
    }
    void evaluateSceneTriangleStats(scene as unknown as SceneV3, {
      resolveModel: resolveModelGeometry,
    })
      .then((stats) => {
        if (active) setEvaluation(stats)
      })
      .catch(() => {
        if (active) setEvaluation(null)
      })
    return () => {
      active = false
    }
  }, [scene])

  const check = useMemo(
    () =>
      scene
        ? computeSceneBudget(scene, {
            limits,
            modelCatalog,
            evaluation: evaluation ?? undefined,
          })
        : null,
    [scene, limits, modelCatalog, evaluation],
  )
  const blocked = check ? !check.ok : false

  const [visibility, setVisibility] = useState<'unlisted' | 'public'>(
    project.visibility === 'public' ? 'public' : 'unlisted',
  )
  const [isPublished, setIsPublished] = useState(project.status === 'published')
  const [shares, setShares] = useState<ProjectShareView[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<BusyState>('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copiedId, setCopiedId] = useState('')
  const [multiplayerBusyId, setMultiplayerBusyId] = useState('')
  const [result, setResult] = useState<PublishProjectResult | null>(null)
  const [thumbnailNotice, setThumbnailNotice] = useState('')

  const loadShares = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiFetch<ProjectShareListData>(`/v1/projects/${project.id}/shares`)
      setShares(data.items)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorShareFailed)
    } finally {
      setLoading(false)
    }
  }, [messages.editorShareFailed, project.id])

  useEffect(() => {
    void loadShares()
  }, [loadShares])

  const absoluteUrl = (url: string) =>
    typeof window === 'undefined' ? url : `${window.location.origin}${url}`

  const copyLink = async (share: ProjectShareView) => {
    const copied = await copyText(absoluteUrl(share.url))
    if (copied) {
      setCopiedId(share.id)
      setNotice(messages.editorShareCopied)
      window.setTimeout(() => setCopiedId(''), 2000)
    } else {
      setNotice(absoluteUrl(share.url))
    }
  }

  /**
   * A7：发布前离屏渲染当前场景并上传封面，返回存储相对路径。
   * 任何一步失败都只提示并继续发布——封面是增强信息，不阻塞主流程。
   */
  const createThumbnail = async (): Promise<string | null> => {
    if (!scene) return null
    try {
      const { renderSceneThumbnail } = await import('@/lib/render-thumbnail')
      const blob = await renderSceneThumbnail(scene, {
        environments,
        presentation,
      })
      const form = new FormData()
      const extension = blob.type === 'image/webp' ? 'webp' : 'png'
      form.append('file', blob, `cover.${extension}`)
      const uploaded = await apiFetch<{ path: string }>(`/v1/projects/${project.id}/thumbnail`, {
        method: 'POST',
        body: form,
      })
      return uploaded.path
    } catch (caught) {
      console.warn('[snap3d] 封面生成/上传失败，发布继续', caught)
      setThumbnailNotice(messages.editorThumbnailFailed)
      return null
    }
  }

  const handlePublish = async () => {
    if (busy || blocked) return
    setBusy('publish')
    setError('')
    setNotice('')
    setThumbnailNotice('')

    try {
      // 先把当前场景落库，服务端发布快照只复制已保存版本，避免截图/分享落后于画面。
      if (beforePublish) {
        const saved = await beforePublish()
        if (!saved) throw new Error('publish requires a successful save')
      }

      const thumbnailUrl = await createThumbnail()
      const published = await apiFetch<PublishProjectResult>(`/v1/projects/${project.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({
          visibility,
          ...(thumbnailUrl ? { thumbnailUrl } : {}),
        }),
      })
      setResult(published)
      setIsPublished(true)
      setShares((current) =>
        current.some((item) => item.id === published.share.id)
          ? current
          : [published.share, ...current],
      )
      setNotice(messages.editorPublished)
      onPublished()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorPublishFailed)
    } finally {
      setBusy('')
    }
  }

  const handleUnpublish = async () => {
    if (busy) return
    setBusy('unpublish')
    setError('')
    setNotice('')

    try {
      await apiFetch<ProjectSummary>(`/v1/projects/${project.id}/unpublish`, {
        method: 'POST',
      })
      setIsPublished(false)
      setResult(null)
      setNotice(messages.editorUnpublished)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorPublishFailed)
    } finally {
      setBusy('')
    }
  }

  const handleCreateShare = async () => {
    if (busy) return
    setBusy('share')
    setError('')
    setNotice('')

    try {
      const share = await apiFetch<ProjectShareView>(`/v1/projects/${project.id}/shares`, {
        method: 'POST',
        body: JSON.stringify({ expiresAt: null }),
      })
      setShares((current) => [share, ...current])
      setNotice(messages.editorShareCopied)
      await copyLink(share)
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null
      setError(
        apiError?.code === 42200
          ? messages.editorShareQuota
          : (apiError?.message ?? messages.editorShareFailed),
      )
    } finally {
      setBusy('')
    }
  }

  const handleMultiplayerChange = async (share: ProjectShareView, allowMultiplayer: boolean) => {
    if (busy || multiplayerBusyId) return
    setMultiplayerBusyId(share.id)
    setError('')
    setNotice('')

    try {
      const updated = await apiFetch<ProjectShareView>(
        `/v1/projects/${project.id}/shares/${share.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ allowMultiplayer }),
        },
      )
      setShares((current) => current.map((item) => (item.id === updated.id ? updated : item)))
      setResult((current) =>
        current?.share.id === updated.id ? { ...current, share: updated } : current,
      )
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorShareFailed)
    } finally {
      setMultiplayerBusyId('')
    }
  }

  const handleRevoke = async (share: ProjectShareView) => {
    if (busy) return
    setBusy('revoke')
    setError('')
    setNotice('')

    try {
      await apiFetch<null>(`/v1/projects/${project.id}/shares/${share.id}`, {
        method: 'DELETE',
      })
      setShares((current) => current.filter((item) => item.id !== share.id))
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.editorShareFailed)
    } finally {
      setBusy('')
    }
  }

  const formatExpiry = (value: string | null) => {
    if (!value) return messages.editorShareNeverExpires
    return formatWebMessage(messages.editorShareExpires, {
      time: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(value)),
    })
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="modal publish-modal" role="dialog" aria-modal="true">
        <header className="modal-header">
          <h2>{messages.editorPublishTitle}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label={messages.cancel}
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <p className="muted">{messages.editorPublishDesc}</p>

        {error && (
          <Toast
            message={error}
            tone="error"
            closeLabel={messages.cancel}
            onClose={() => setError('')}
          />
        )}
        {notice && (
          <Toast
            message={notice}
            tone="success"
            closeLabel={messages.cancel}
            onClose={() => setNotice('')}
          />
        )}
        {thumbnailNotice && (
          <Toast
            message={thumbnailNotice}
            tone="info"
            closeLabel={messages.cancel}
            onClose={() => setThumbnailNotice('')}
          />
        )}

        <PublishCheck result={check} onLocateNode={onLocateNode} />

        <div className="field">
          <span>{messages.editorVisibility}</span>
          <SelectField
            ariaLabel={messages.editorVisibility}
            value={visibility}
            onChange={(next) => setVisibility(next as 'unlisted' | 'public')}
            options={[
              { value: 'unlisted', label: messages.editorVisibilityUnlisted },
              { value: 'public', label: messages.editorVisibilityPublic },
            ]}
          />
        </div>

        {result && (
          <div className="publish-result">
            <strong>{messages.editorPublished}</strong>
            <div className="share-link-row">
              <input readOnly value={absoluteUrl(result.showcaseUrl)} />
              <button
                type="button"
                className="button button-ghost button-sm"
                onClick={() => void copyLink(result.share)}
              >
                {messages.editorShareCopy}
              </button>
              <a
                className="button button-ghost button-sm"
                href={result.showcaseUrl}
                target="_blank"
                rel="noreferrer"
              >
                {messages.editorOpenShare}
              </a>
            </div>
            {result.modelStats && (
              <p className="muted">
                {formatWebMessage(messages.editorPublishModelStats, {
                  files: result.modelStats.files,
                  size: formatByteSize(result.modelStats.bytes),
                  triangles: result.modelStats.triangles,
                })}
              </p>
            )}
          </div>
        )}

        <div className="share-section">
          <h3>{messages.editorShareSection}</h3>
          {loading ? (
            <p className="muted">{messages.loading}</p>
          ) : shares.length === 0 ? (
            <p className="muted">{messages.editorShareEmpty}</p>
          ) : (
            <ul className="share-list">
              {shares.map((share) => (
                <li key={share.id}>
                  <div className="share-link-row">
                    <input readOnly value={absoluteUrl(share.url)} />
                    <button
                      type="button"
                      className="button button-ghost button-sm"
                      onClick={() => void copyLink(share)}
                    >
                      {copiedId === share.id
                        ? messages.editorShareCopied
                        : messages.editorShareCopy}
                    </button>
                    <button
                      type="button"
                      className="button button-ghost button-sm danger"
                      disabled={busy === 'revoke'}
                      onClick={() => void handleRevoke(share)}
                    >
                      {messages.editorShareRevoke}
                    </button>
                  </div>
                  {canToggleMultiplayer && (
                    <>
                      <label className="share-multiplayer-toggle">
                        <input
                          type="checkbox"
                          checked={share.allowMultiplayer}
                          disabled={busy !== '' || multiplayerBusyId !== ''}
                          onChange={(event) =>
                            void handleMultiplayerChange(share, event.target.checked)
                          }
                        />
                        <span>{messages.editorShareMultiplayer}</span>
                      </label>
                      {share.allowMultiplayer && (
                        <small className="muted">
                          {formatWebMessage(messages.editorShareMultiplayerHint, {
                            count: share.maxPlayers,
                          })}
                        </small>
                      )}
                    </>
                  )}
                  <small className="muted">{formatExpiry(share.expiresAt)}</small>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            {messages.cancel}
          </button>
          {isPublished && (
            <button
              type="button"
              className="button button-ghost danger"
              disabled={busy === 'unpublish'}
              onClick={() => void handleUnpublish()}
            >
              {busy === 'unpublish' ? messages.editorUnpublishing : messages.editorUnpublish}
            </button>
          )}
          <button
            type="button"
            className="button button-ghost"
            disabled={busy === 'share'}
            onClick={() => void handleCreateShare()}
          >
            {busy === 'share' ? messages.editorShareCreating : messages.editorShareCreate}
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={busy === 'publish' || blocked}
            onClick={() => void handlePublish()}
          >
            {busy === 'publish' ? messages.editorPublishing : messages.editorPublishAction}
          </button>
        </div>
      </section>
    </div>
  )
}
