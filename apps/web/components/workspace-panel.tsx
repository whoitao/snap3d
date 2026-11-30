'use client'

import {
  formatWebMessage,
  type ProjectListData,
  type ProjectSummary,
  type PublicProjectType,
} from '@snap3d/shared'
import { createTemplateScene } from '@snap3d/scene'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'

import { useWebPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'
import { clearPendingGuestProject, loadPendingGuestProject } from '@/lib/editor-storage'
import { DEFAULT_PROJECT_TYPE_COOKIE, readClientCookie } from '@/lib/preferences'

type StatusFilter = 'all' | 'draft' | 'published' | 'archived'

export function WorkspacePanel() {
  const { locale, messages } = useWebPreferences()

  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [types, setTypes] = useState<PublicProjectType[]>([])
  const [quota, setQuota] = useState({ maxProjects: 0, usedProjects: 0 })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')

  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [name, setName] = useState('')
  const [projectTypeId, setProjectTypeId] = useState('')
  const [description, setDescription] = useState('')

  const [renamingId, setRenamingId] = useState('')
  const [renameValue, setRenameValue] = useState('')
  const [actionError, setActionError] = useState('')
  const [claiming, setClaiming] = useState(false)
  const claimStartedRef = useRef(false)

  const statusLabels = useMemo<Record<ProjectSummary['status'], string>>(
    () => ({
      draft: messages.projectStatusDraft,
      published: messages.projectStatusPublished,
      archived: messages.projectStatusArchived,
    }),
    [messages],
  )

  const formatDate = useCallback(
    (value: string) =>
      new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(value),
      ),
    [locale],
  )

  const loadProjects = useCallback(async () => {
    setLoading(true)
    setLoadError('')

    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (typeFilter) params.set('projectTypeId', typeFilter)
    if (statusFilter !== 'all') params.set('status', statusFilter)
    params.set('limit', '100')

    try {
      const data = await apiFetch<ProjectListData>(`/api/v1/projects?${params.toString()}`)
      setProjects(data.items)
      setQuota(data.quota)
    } catch (caught) {
      setLoadError(caught instanceof ApiError ? caught.message : messages.loadProjectsFailed)
    } finally {
      setLoading(false)
    }
  }, [messages.loadProjectsFailed, query, statusFilter, typeFilter])

  useEffect(() => {
    let cancelled = false

    const timer = window.setTimeout(() => {
      if (!cancelled) void loadProjects()
    }, 200)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [loadProjects])

  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const data = await apiFetch<{ items: PublicProjectType[] }>('/api/v1/project-types')
        if (cancelled) return

        setTypes(data.items)
        const preferred = readClientCookie(DEFAULT_PROJECT_TYPE_COOKIE)
        const initial =
          data.items.find((item) => item.id === preferred)?.id ?? data.items[0]?.id ?? ''
        setProjectTypeId((current) => current || initial)
      } catch (caught) {
        if (!cancelled) {
          setLoadError(
            caught instanceof ApiError ? caught.message : messages.loadProjectTypesFailed,
          )
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [messages.loadProjectTypesFailed])

  // 登录后认领访客作品：本地暂存的项目在此创建为云端项目并打开编辑器。
  useEffect(() => {
    if (claimStartedRef.current) return

    const pending = loadPendingGuestProject()
    if (!pending) return

    claimStartedRef.current = true
    setClaiming(true)

    void (async () => {
      try {
        const created = await apiFetch<ProjectSummary>('/api/v1/projects', {
          method: 'POST',
          body: JSON.stringify({
            name: pending.name,
            projectTypeId: pending.projectTypeId,
            scene: pending.scene,
          }),
        })
        clearPendingGuestProject()
        window.location.href = `/editor/${created.id}`
      } catch (caught) {
        setActionError(caught instanceof ApiError ? caught.message : messages.requestFailed)
        setClaiming(false)
      }
    })()
  }, [messages.requestFailed])

  const openCreate = () => {
    setCreateError('')
    setNotice('')
    setName('')
    setDescription('')
    const fallback = types[0]?.id ?? ''
    const preferred = readClientCookie(DEFAULT_PROJECT_TYPE_COOKIE)
    setProjectTypeId(types.find((item) => item.id === preferred)?.id ?? fallback)
    setCreateOpen(true)
  }

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (creating) return

    setCreating(true)
    setCreateError('')

    try {
      const selectedType = types.find((item) => item.id === projectTypeId)
      const scene = selectedType
        ? createTemplateScene(selectedType.code, {
            camera: selectedType.config.defaultCamera,
          })
        : undefined

      await apiFetch<ProjectSummary>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          projectTypeId,
          description: description.trim() || null,
          ...(scene ? { scene } : {}),
        }),
      })

      setCreateOpen(false)
      setNotice(messages.projectCreated)
      await loadProjects()
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : null
      setCreateError(
        error?.code === 42200 ? messages.quotaExceeded : (error?.message ?? messages.requestFailed),
      )
    } finally {
      setCreating(false)
    }
  }

  const startRename = (project: ProjectSummary) => {
    setActionError('')
    setNotice('')
    setRenamingId(project.id)
    setRenameValue(project.name)
  }

  const submitRename = async (project: ProjectSummary) => {
    const nextName = renameValue.trim()
    if (!nextName || nextName === project.name) {
      setRenamingId('')
      return
    }

    try {
      await apiFetch<ProjectSummary>(`/api/v1/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'If-Match': String(project.revision) },
        body: JSON.stringify({ name: nextName }),
      })

      setRenamingId('')
      setNotice(messages.projectUpdated)
      await loadProjects()
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : messages.requestFailed)
    }
  }

  const handleDelete = async (project: ProjectSummary) => {
    if (!window.confirm(messages.deleteProjectConfirm)) return

    setActionError('')
    setNotice('')

    try {
      await apiFetch<null>(`/api/v1/projects/${project.id}`, { method: 'DELETE' })
      setNotice(messages.projectDeleted)
      await loadProjects()
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : messages.requestFailed)
    }
  }

  return (
    <div className="workspace">
      <header className="page-heading">
        <div>
          <h1>{messages.workspaceTitle}</h1>
        </div>
        <div className="page-heading-actions">
          <span className="quota-badge">
            {formatWebMessage(messages.workspaceQuota, {
              used: quota.usedProjects,
              max: quota.maxProjects,
            })}
          </span>
          <button
            type="button"
            className="button button-primary"
            onClick={openCreate}
            disabled={types.length === 0}
          >
            {messages.createProject}
          </button>
        </div>
      </header>

      {types.length === 0 && !loading && (
        <div className="alert alert-info">{messages.noProjectTypes}</div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      {claiming && <div className="alert alert-info">{messages.loading}</div>}
      {(loadError || actionError) && (
        <div className="alert alert-error" role="alert">
          {loadError || actionError}
        </div>
      )}

      <div className="toolbar">
        <input
          type="search"
          value={query}
          placeholder={messages.searchProjectsPlaceholder}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
          <option value="">{messages.allProjectTypes}</option>
          {types.map((type) => (
            <option value={type.id} key={type.id}>
              {type.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
        >
          <option value="all">{messages.allStatuses}</option>
          <option value="draft">{messages.projectStatusDraft}</option>
          <option value="published">{messages.projectStatusPublished}</option>
          <option value="archived">{messages.projectStatusArchived}</option>
        </select>
        <span className="toolbar-count">
          {formatWebMessage(messages.projectCount, { count: projects.length })}
        </span>
      </div>

      {loading ? (
        <p className="muted">{messages.loading}</p>
      ) : projects.length === 0 ? (
        <section className="empty-state">
          <h2>{messages.emptyProjectsTitle}</h2>
          <p>{messages.emptyProjectsDesc}</p>
          <button
            type="button"
            className="button button-primary"
            onClick={openCreate}
            disabled={types.length === 0}
          >
            {messages.createProject}
          </button>
        </section>
      ) : (
        <div className="project-grid">
          {projects.map((project) => (
            <article className="project-card" key={project.id}>
              <div className="project-card-top">
                <span className="tag">{project.projectTypeName}</span>
                <span className={`tag tag-${project.status}`}>{statusLabels[project.status]}</span>
              </div>

              {renamingId === project.id ? (
                <form
                  className="rename-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void submitRename(project)
                  }}
                >
                  <input
                    value={renameValue}
                    maxLength={120}
                    autoFocus
                    onChange={(event) => setRenameValue(event.target.value)}
                  />
                  <button type="submit" className="button button-primary button-sm">
                    {messages.save}
                  </button>
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    onClick={() => setRenamingId('')}
                  >
                    {messages.cancel}
                  </button>
                </form>
              ) : (
                <h2>{project.name}</h2>
              )}

              {project.description && <p className="project-desc">{project.description}</p>}

              <p className="project-meta">
                {formatWebMessage(messages.updatedAtLabel, {
                  time: formatDate(project.updatedAt),
                })}
              </p>

              <div className="project-actions">
                <Link className="button button-primary button-sm" href={`/editor/${project.id}`}>
                  {messages.openEditor}
                </Link>
                <button type="button" className="link-button" onClick={() => startRename(project)}>
                  {messages.renameProject}
                </button>
                <button
                  type="button"
                  className="link-button danger"
                  onClick={() => void handleDelete(project)}
                >
                  {messages.deleteProject}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {createOpen && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={messages.createProjectTitle}
          >
            <header className="modal-header">
              <h2>{messages.createProjectTitle}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label={messages.cancel}
                onClick={() => setCreateOpen(false)}
              >
                ×
              </button>
            </header>

            {createError && (
              <div className="alert alert-error" role="alert">
                {createError}
              </div>
            )}

            <form className="form" onSubmit={handleCreate}>
              <label className="field">
                <span>{messages.projectNameLabel}</span>
                <input
                  value={name}
                  required
                  maxLength={120}
                  autoFocus
                  placeholder={messages.projectNamePlaceholder}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>

              <label className="field">
                <span>{messages.projectTypeLabel}</span>
                <select
                  value={projectTypeId}
                  required
                  onChange={(event) => setProjectTypeId(event.target.value)}
                >
                  <option value="">{messages.projectTypePlaceholder}</option>
                  {types.map((type) => (
                    <option value={type.id} key={type.id}>
                      {type.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>{messages.projectDescriptionLabel}</span>
                <textarea
                  value={description}
                  rows={3}
                  maxLength={2000}
                  placeholder={messages.projectDescriptionPlaceholder}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>

              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() => setCreateOpen(false)}
                >
                  {messages.cancel}
                </button>
                <button type="submit" className="button button-primary" disabled={creating}>
                  {creating ? messages.creating : messages.createAction}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
