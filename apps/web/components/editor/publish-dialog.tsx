'use client'

import {
  formatWebMessage,
  type ProjectDetail,
  type ProjectShareListData,
  type ProjectShareView,
  type PublishProjectResult,
} from '@snap3d/shared'
import { X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { SelectField } from '@/components/select-field'
import { Toast } from '@/components/toast'
import { ApiError, apiFetch } from '@/lib/api'

interface PublishDialogProps {
  project: ProjectDetail
  onClose: () => void
  onPublished: () => void
}

type BusyState = '' | 'publish' | 'share' | 'revoke' | 'unpublish'

/** M7 发布弹窗：生成发布快照、管理分享链接与下架。 */
export function PublishDialog({ project, onClose, onPublished }: PublishDialogProps) {
  const { messages, locale } = useWebPreferences()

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
  const [result, setResult] = useState<PublishProjectResult | null>(null)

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
    try {
      await navigator.clipboard.writeText(absoluteUrl(share.url))
      setCopiedId(share.id)
      setNotice(messages.editorShareCopied)
      window.setTimeout(() => setCopiedId(''), 2000)
    } catch {
      setNotice(absoluteUrl(share.url))
    }
  }

  const handlePublish = async () => {
    if (busy) return
    setBusy('publish')
    setError('')
    setNotice('')

    try {
      const published = await apiFetch<PublishProjectResult>(`/v1/projects/${project.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ visibility }),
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
      await apiFetch<ProjectDetail>(`/v1/projects/${project.id}/unpublish`, {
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
            disabled={busy === 'publish'}
            onClick={() => void handlePublish()}
          >
            {busy === 'publish' ? messages.editorPublishing : messages.editorPublishAction}
          </button>
        </div>
      </section>
    </div>
  )
}
