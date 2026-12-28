'use client'

import {
  formatWebMessage,
  type Pagination,
  type ProjectListData,
  type ProjectSummary,
  type PublicAssetPreset,
  type PublicProjectType,
  type PublicSceneTemplate,
} from '@snap3d/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Eye, ImageOff, Pencil, Trash2, Type } from 'lucide-react'
import Link from 'next/link'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { LoadingLogo } from '@/components/loading-logo'
import { useWebPreferences } from '@/components/preferences-provider'
import { SelectField } from '@/components/select-field'
import { Toast } from '@/components/toast'
import { TruncatedText } from '@/components/truncated-text'
import { ApiError, apiFetch, cachedFetch } from '@/lib/api'
import { onDesktopMenu } from '@/lib/desktop-bridge'
import { clearPendingGuestProject, loadPendingGuestProject } from '@/lib/editor-storage'
import { DEFAULT_PROJECT_TYPE_COOKIE, readClientCookie } from '@/lib/preferences'
import { buildStarterScene } from '@/lib/starter-scene'
import { storageUrl } from '@/lib/storage'

type StatusFilter = 'all' | 'draft' | 'published' | 'archived'

const PAGE_SIZE = 10

/** 生成分页页码序列：页数少时全量展示，页数多时展示首尾 + 当前页附近，中间用省略号。 */
function getPageNumbers(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }

  const pages: (number | 'ellipsis')[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)

  if (start > 2) pages.push('ellipsis')
  for (let page = start; page <= end; page += 1) pages.push(page)
  if (end < total - 1) pages.push('ellipsis')

  pages.push(total)
  return pages
}

/** A7：项目封面；无图或加载失败时回退占位图标。 */
function ProjectCover({ path, name }: { path: string | null; name: string }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [path])
  const url = storageUrl(path)

  if (!url || failed) {
    return (
      <div className="project-cover is-empty" aria-hidden="true">
        <ImageOff size={18} />
      </div>
    )
  }

  return (
    <div className="project-cover">
      <img src={url} alt={name} loading="lazy" decoding="async" onError={() => setFailed(true)} />
    </div>
  )
}

export function WorkspacePanel() {
  const { locale, messages } = useWebPreferences()

  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [types, setTypes] = useState<PublicProjectType[]>([])
  const [quota, setQuota] = useState({ maxProjects: 0, usedProjects: 0 })
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')

  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [typeFilter, setTypeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [name, setName] = useState('')
  const [projectTypeId, setProjectTypeId] = useState('')
  const [description, setDescription] = useState('')

  const [editTarget, setEditTarget] = useState<ProjectSummary | null>(null)
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState('')
  const [deletingProject, setDeletingProject] = useState<ProjectSummary | null>(null)
  const [copyingProjectId, setCopyingProjectId] = useState('')
  const [templates, setTemplates] = useState<PublicSceneTemplate[]>([])
  const [templateId, setTemplateId] = useState('')
  /** 模板按项目类型异步加载：加载期间保持字段可见，避免弹窗打开瞬间布局跳动。 */
  const [templatesLoading, setTemplatesLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [claiming, setClaiming] = useState(false)
  const claimStartedRef = useRef(false)

  // 桌面端菜单“新建项目”与 /workspace?new=1 都直接打开创建弹窗。
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('new') === '1') setCreateOpen(true)
    return onDesktopMenu((action) => {
      if (action === 'new') setCreateOpen(true)
    })
  }, [])

  const statusLabels = useMemo<Record<ProjectSummary['status'], string>>(
    () => ({
      draft: messages.projectStatusDraft,
      published: messages.projectStatusPublished,
      archived: messages.projectStatusArchived,
    }),
    [messages],
  )

  /** 与筛选下拉共用本地化类型名；取不到时回退到项目自带的类型名。 */
  const typeNameById = useMemo(() => new Map(types.map((type) => [type.id, type.name])), [types])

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
    params.set('page', String(page))
    params.set('limit', String(PAGE_SIZE))

    try {
      const data = await apiFetch<ProjectListData>(`/v1/projects?${params.toString()}`)
      setProjects(data.items)
      setQuota(data.quota)
      setPagination(data.pagination)

      // 删除末页最后一条后自动回到上一页。
      if (data.items.length === 0 && data.pagination.page > 1) {
        setPage(data.pagination.page - 1)
      }
    } catch (caught) {
      setLoadError(caught instanceof ApiError ? caught.message : messages.loadProjectsFailed)
    } finally {
      setLoading(false)
    }
  }, [messages.loadProjectsFailed, page, query, statusFilter, typeFilter])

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
        const data = await cachedFetch<{ items: PublicProjectType[] }>('/v1/project-types', 300_000)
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
        const created = await apiFetch<ProjectSummary>('/v1/projects', {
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

  // C1.5：优先用后台模板；接口失败回退代码模板。
  useEffect(() => {
    if (!createOpen || !projectTypeId) {
      setTemplates([])
      setTemplateId('')
      setTemplatesLoading(false)
      return
    }
    let cancelled = false
    setTemplatesLoading(true)
    void apiFetch<{ items: PublicSceneTemplate[] }>(
      `/v1/templates?projectTypeId=${encodeURIComponent(projectTypeId)}`,
    )
      .then((result) => {
        if (cancelled) return
        setTemplates(result.items)
        setTemplateId(result.items[0]?.id ?? '')
        setTemplatesLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setTemplates([])
        setTemplateId('')
        setTemplatesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [createOpen, projectTypeId])

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (creating) return

    setCreating(true)
    setCreateError('')

    try {
      const selectedType = types.find((item) => item.id === projectTypeId)
      const assets = selectedType
        ? await apiFetch<{ items: PublicAssetPreset[] }>(
            `/v1/library/assets?projectTypeId=${encodeURIComponent(selectedType.id)}&limit=200`,
          )
            .then((result) => result.items)
            .catch(() => [])
        : []
      const templateScene =
        templates.find((template) => template.id === templateId)?.scene ??
        templates[0]?.scene ??
        null
      const scene = selectedType
        ? buildStarterScene(selectedType.code, {
            camera: selectedType.config.defaultCamera,
            unitScale: selectedType.config.exportDefaults.unitScale,
            assets,
            templateScene,
          })
        : undefined

      await apiFetch<ProjectSummary>('/v1/projects', {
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
      if (page === 1) {
        await loadProjects()
      } else {
        setPage(1)
      }
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : null
      setCreateError(
        error?.code === 42200 ? messages.quotaExceeded : (error?.message ?? messages.requestFailed),
      )
    } finally {
      setCreating(false)
    }
  }

  const copyProject = async (project: ProjectSummary) => {
    if (copyingProjectId) return
    setActionError('')
    setNotice('')
    setCopyingProjectId(project.id)
    try {
      await apiFetch<ProjectSummary>(`/v1/projects/${project.id}/copy`, { method: 'POST' })
      setNotice(messages.copyProjectSuccess)
      await loadProjects()
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : messages.requestFailed)
    } finally {
      setCopyingProjectId('')
    }
  }

  const startRename = (project: ProjectSummary) => {
    setActionError('')
    setNotice('')
    setEditError('')
    setEditTarget(project)
    setEditName(project.name)
    setEditDescription(project.description ?? '')
  }

  const submitEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editTarget || savingEdit) return

    const nextName = editName.trim()
    const nextDescription = editDescription.trim()
    if (!nextName) return

    const unchanged =
      nextName === editTarget.name && (nextDescription || null) === editTarget.description
    if (unchanged) {
      setEditTarget(null)
      return
    }

    setSavingEdit(true)
    setEditError('')

    try {
      await apiFetch<ProjectSummary>(`/v1/projects/${editTarget.id}`, {
        method: 'PATCH',
        headers: { 'If-Match': String(editTarget.revision) },
        body: JSON.stringify({ name: nextName, description: nextDescription || null }),
      })

      setEditTarget(null)
      setNotice(messages.projectUpdated)
      await loadProjects()
    } catch (caught) {
      setEditError(caught instanceof ApiError ? caught.message : messages.requestFailed)
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDelete = async (project: ProjectSummary) => {
    setDeletingProject(null)
    setActionError('')
    setNotice('')

    try {
      await apiFetch<null>(`/v1/projects/${project.id}`, { method: 'DELETE' })
      setNotice(messages.projectDeleted)
      await loadProjects()
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : messages.requestFailed)
    }
  }

  return (
    <div className="workspace">
      {types.length === 0 && !loading && (
        <div className="alert alert-info">{messages.noProjectTypes}</div>
      )}
      {claiming && <div className="alert alert-info">{messages.loading}</div>}
      {(loadError || actionError || notice) && (
        <Toast
          message={loadError || actionError || notice}
          tone={loadError || actionError ? 'error' : 'success'}
          closeLabel={messages.cancel}
          onClose={() => {
            setLoadError('')
            setActionError('')
            setNotice('')
          }}
        />
      )}

      <div className="toolbar">
        <input
          type="search"
          value={query}
          placeholder={messages.searchProjectsPlaceholder}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(1)
          }}
        />
        <SelectField
          ariaLabel={messages.allProjectTypes}
          value={typeFilter}
          onChange={(next) => {
            setTypeFilter(next)
            setPage(1)
          }}
          options={[
            { value: '', label: messages.allProjectTypes },
            ...types.map((type) => ({ value: type.id, label: type.name })),
          ]}
        />
        <SelectField
          ariaLabel={messages.allStatuses}
          value={statusFilter}
          onChange={(next) => {
            setStatusFilter(next as StatusFilter)
            setPage(1)
          }}
          options={[
            { value: 'all', label: messages.allStatuses },
            { value: 'draft', label: messages.projectStatusDraft },
            { value: 'published', label: messages.projectStatusPublished },
            { value: 'archived', label: messages.projectStatusArchived },
          ]}
        />
        <div className="toolbar-actions">
          <span className="quota-badge">
            {formatWebMessage(messages.workspaceQuota, {
              used: quota.usedProjects,
              max: quota.maxProjects,
            })}
          </span>
          <button
            type="button"
            className="button button-primary button-sm"
            onClick={openCreate}
            disabled={types.length === 0}
          >
            {messages.createProject}
          </button>
        </div>
      </div>

      <div className={loading ? 'project-list-area is-loading' : 'project-list-area'}>
        <div className="project-list-scroll">
          {projects.length === 0 ? (
            loading ? null : (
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
            )
          ) : (
            <div className="project-list">
              {projects.map((project) => (
                <article className="project-row" key={project.id}>
                  <ProjectCover path={project.thumbnailUrl} name={project.name} />
                  <div className="project-row-main">
                    <TruncatedText as="h2" text={project.name} />
                    <p className="project-desc">{project.description || '-'}</p>
                    <TruncatedText
                      className="tag project-type-tag"
                      text={typeNameById.get(project.projectTypeId) ?? project.projectTypeName}
                    />
                  </div>

                  <div className="project-row-side">
                    <div className="project-row-status">
                      <span className={`tag tag-${project.status}`}>
                        {statusLabels[project.status]}
                      </span>
                      <TruncatedText
                        className="project-meta"
                        text={formatDate(project.updatedAt)}
                      />
                    </div>
                    <div className="project-actions">
                      {project.status === 'published' && project.shareUrl && (
                        <a
                          className="link-button"
                          href={project.shareUrl}
                          target="_blank"
                          rel="noreferrer"
                          title={messages.previewProject}
                          aria-label={messages.previewProject}
                        >
                          <Eye className="action-icon" size={15} aria-hidden="true" />
                          <span className="action-label">{messages.previewProject}</span>
                        </a>
                      )}
                      <Link
                        className="link-button"
                        href={`/editor/${project.id}`}
                        prefetch={false}
                        title={messages.openEditor}
                        aria-label={messages.openEditor}
                      >
                        <Pencil className="action-icon" size={15} aria-hidden="true" />
                        <span className="action-label">{messages.openEditor}</span>
                      </Link>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => startRename(project)}
                        title={messages.renameProject}
                        aria-label={messages.renameProject}
                      >
                        <Type className="action-icon" size={15} aria-hidden="true" />
                        <span className="action-label">{messages.renameProject}</span>
                      </button>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => void copyProject(project)}
                        disabled={copyingProjectId === project.id}
                        title={messages.copyProject}
                        aria-label={messages.copyProject}
                      >
                        <Copy className="action-icon" size={15} aria-hidden="true" />
                        <span className="action-label">{messages.copyProject}</span>
                      </button>
                      <button
                        type="button"
                        className="link-button danger"
                        onClick={() => setDeletingProject(project)}
                        title={messages.deleteProject}
                        aria-label={messages.deleteProject}
                      >
                        <Trash2 className="action-icon" size={15} aria-hidden="true" />
                        <span className="action-label">{messages.deleteProject}</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {loading && (
          <div className="project-list-loading" role="status" aria-live="polite">
            <LoadingLogo size={52} spinDuration="3s" />
            <p>{messages.loading}</p>
          </div>
        )}
      </div>

      {!loading && projects.length > 0 && pagination.totalPages > 1 && (
        <nav className="pager">
          <button
            type="button"
            className="button button-ghost button-sm"
            disabled={pagination.page <= 1}
            onClick={() => setPage(pagination.page - 1)}
          >
            {messages.paginationPrev}
          </button>
          <div className="pager-pages">
            {getPageNumbers(pagination.page, pagination.totalPages).map((item, index) =>
              item === 'ellipsis' ? (
                <span key={`ellipsis-${index}`} className="pager-ellipsis" aria-hidden="true">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`pager-page${item === pagination.page ? ' is-active' : ''}`}
                  aria-current={item === pagination.page ? 'page' : undefined}
                  onClick={() => setPage(item)}
                >
                  {item}
                </button>
              ),
            )}
          </div>
          <span className="pager-status">
            {formatWebMessage(messages.paginationPage, {
              page: pagination.page,
              total: pagination.totalPages,
            })}
          </span>
          <button
            type="button"
            className="button button-ghost button-sm"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => setPage(pagination.page + 1)}
          >
            {messages.paginationNext}
          </button>
        </nav>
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
              {/* 项目类型与模板并排，窄屏自动折回单列 */}
              <div className="field-row">
                <div className="field">
                  <span>{messages.projectTypeLabel}</span>
                  <SelectField
                    ariaLabel={messages.projectTypeLabel}
                    value={projectTypeId}
                    onChange={setProjectTypeId}
                    options={[
                      { value: '', label: messages.projectTypePlaceholder },
                      ...types.map((type) => ({ value: type.id, label: type.name })),
                    ]}
                  />
                </div>

                {/* 模板字段常驻，加载中显示占位文案，避免打开瞬间布局跳动 */}
                <div className="field">
                  <span>{messages.projectTemplateLabel}</span>
                  <SelectField
                    ariaLabel={messages.projectTemplateLabel}
                    value={templateId}
                    onChange={setTemplateId}
                    placeholder={templatesLoading ? messages.loading : undefined}
                    options={templates.map((template) => ({
                      value: template.id,
                      label: template.name,
                    }))}
                  />
                </div>
              </div>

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

      {editTarget && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={messages.renameProjectTitle}
          >
            <header className="modal-header">
              <h2>{messages.renameProjectTitle}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label={messages.cancel}
                onClick={() => setEditTarget(null)}
              >
                ×
              </button>
            </header>

            {editError && (
              <div className="alert alert-error" role="alert">
                {editError}
              </div>
            )}

            <form className="form" onSubmit={submitEdit}>
              <label className="field">
                <span>{messages.projectNameLabel}</span>
                <input
                  value={editName}
                  required
                  maxLength={120}
                  autoFocus
                  placeholder={messages.projectNamePlaceholder}
                  onChange={(event) => setEditName(event.target.value)}
                />
              </label>

              <label className="field">
                <span>{messages.projectDescriptionLabel}</span>
                <textarea
                  value={editDescription}
                  rows={3}
                  maxLength={2000}
                  placeholder={messages.projectDescriptionPlaceholder}
                  onChange={(event) => setEditDescription(event.target.value)}
                />
              </label>

              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() => setEditTarget(null)}
                >
                  {messages.cancel}
                </button>
                <button type="submit" className="button button-primary" disabled={savingEdit}>
                  {savingEdit ? messages.saving : messages.save}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={deletingProject !== null}
        title={messages.deleteProject}
        message={messages.deleteProjectConfirm}
        confirmLabel={messages.deleteProject}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          if (deletingProject) void handleDelete(deletingProject)
        }}
        onClose={() => setDeletingProject(null)}
      />
    </div>
  )
}
