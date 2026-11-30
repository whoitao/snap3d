'use client'

import type { AdminProjectView, PaginatedData, ProjectTypeView } from '@snap3d/shared'
import { ADMIN_PERMISSIONS, DEFAULT_PAGE_LIMIT, hasPermission } from '@snap3d/shared'
import {
  App,
  Button,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { ApiError, apiFetch } from '@/lib/api'

const STATUS_COLORS: Record<AdminProjectView['status'], string> = {
  draft: 'default',
  published: 'green',
  archived: 'red',
}

const VISIBILITY_COLORS: Record<AdminProjectView['visibility'], string> = {
  private: 'default',
  unlisted: 'orange',
  public: 'blue',
}

export function ProjectPanel() {
  const { message } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canModerate = hasPermission(admin.permissions, ADMIN_PERMISSIONS.PROJECTS_MODERATE)

  const [result, setResult] = useState<PaginatedData<AdminProjectView> | null>(null)
  const [projectTypes, setProjectTypes] = useState<ProjectTypeView[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<'all' | AdminProjectView['status']>('all')
  const [visibility, setVisibility] = useState<'all' | AdminProjectView['visibility']>('all')
  const [featured, setFeatured] = useState<'all' | 'true' | 'false'>('all')
  const [typeFilter, setTypeFilter] = useState('')
  const [query, setQuery] = useState('')
  const [target, setTarget] = useState<AdminProjectView | null>(null)
  const [reason, setReason] = useState('')
  const [unpublishing, setUnpublishing] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(DEFAULT_PAGE_LIMIT),
        status,
        visibility,
        featured,
      })
      if (query.trim()) params.set('q', query.trim())
      if (typeFilter) params.set('projectTypeId', typeFilter)

      setResult(await apiFetch<PaginatedData<AdminProjectView>>(`/api/v1/admin/projects?${params}`))
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadProjectsFailed)
    } finally {
      setLoading(false)
    }
  }, [page, status, visibility, featured, typeFilter, query, message, t.loadProjectsFailed])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    apiFetch<PaginatedData<ProjectTypeView>>('/api/v1/admin/project-types?page=1&limit=100')
      .then((data) => {
        if (active) setProjectTypes(data.items)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [])

  const statusLabel = useMemo(
    () => ({
      draft: t.projectStatusDraft,
      published: t.projectStatusPublished,
      archived: t.projectStatusArchived,
    }),
    [t],
  )

  const visibilityLabel = useMemo(
    () => ({
      private: t.projectVisibilityPrivate,
      unlisted: t.projectVisibilityUnlisted,
      public: t.projectVisibilityPublic,
    }),
    [t],
  )

  const unpublish = async () => {
    if (!target) return

    setUnpublishing(true)
    try {
      await apiFetch(`/api/v1/admin/projects/${target.id}/unpublish`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      })
      message.success(t.unpublishSuccess)
      setTarget(null)
      setReason('')
      await load()
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    } finally {
      setUnpublishing(false)
    }
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '12px 24px',
          flexWrap: 'wrap',
        }}
      >
        <Input.Search
          allowClear
          placeholder={t.searchProjectsPlaceholder}
          style={{ width: 280 }}
          onSearch={(value) => {
            setQuery(value)
            setPage(1)
          }}
        />
        <Select
          value={status}
          style={{ width: 150 }}
          onChange={(value) => {
            setStatus(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: t.all },
            { value: 'draft', label: t.projectStatusDraft },
            { value: 'published', label: t.projectStatusPublished },
            { value: 'archived', label: t.projectStatusArchived },
          ]}
        />
        <Select
          value={visibility}
          style={{ width: 150 }}
          onChange={(value) => {
            setVisibility(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: t.all },
            { value: 'private', label: t.projectVisibilityPrivate },
            { value: 'unlisted', label: t.projectVisibilityUnlisted },
            { value: 'public', label: t.projectVisibilityPublic },
          ]}
        />
        <Select
          value={featured}
          style={{ width: 140 }}
          onChange={(value) => {
            setFeatured(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: t.featuredAll },
            { value: 'true', label: t.featuredYes },
            { value: 'false', label: t.featuredNo },
          ]}
        />
        <Select
          value={typeFilter}
          style={{ width: 180 }}
          onChange={(value) => {
            setTypeFilter(value)
            setPage(1)
          }}
          options={[
            { value: '', label: t.allTypes },
            ...projectTypes.map((type) => ({ value: type.id, label: type.name })),
          ]}
        />
      </div>

      <AdminTable<AdminProjectView>
        rowKey="id"
        loading={loading}
        dataSource={result?.items ?? []}
        pagination={{
          current: page,
          pageSize: DEFAULT_PAGE_LIMIT,
          total: result?.pagination.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: t.projectNameLabel,
            dataIndex: 'name',
            width: 240,
            render: (name: string, record) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text strong>{name}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.slug ?? '—'}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.projectTypeLabel,
            key: 'type',
            width: 160,
            render: (_, record) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text>{record.projectTypeName}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.projectTypeCode}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.projectOwnerLabel,
            key: 'owner',
            width: 220,
            render: (_, record) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text>{record.ownerDisplayName}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.ownerEmail}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.status,
            dataIndex: 'status',
            width: 100,
            render: (value: AdminProjectView['status']) => (
              <Tag color={STATUS_COLORS[value]}>{statusLabel[value]}</Tag>
            ),
          },
          {
            title: t.projectVisibilityLabel,
            dataIndex: 'visibility',
            width: 110,
            render: (value: AdminProjectView['visibility']) => (
              <Tag color={VISIBILITY_COLORS[value]}>{visibilityLabel[value]}</Tag>
            ),
          },
          ...(canModerate
            ? [
                {
                  title: t.featuredLabel,
                  key: 'featured',
                  width: 200,
                  render: (_: unknown, record: AdminProjectView) => (
                    <Space size={12}>
                      <Switch
                        size="small"
                        checked={record.featured}
                        disabled={record.status !== 'published'}
                        onChange={async (checked) => {
                          try {
                            await apiFetch(`/api/v1/admin/projects/${record.id}/featured`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                featured: checked,
                                featuredSort: record.featuredSort,
                              }),
                            })
                            message.success(t.featuredSetSuccess)
                            await load()
                          } catch (caught) {
                            message.error(
                              caught instanceof ApiError ? caught.message : t.requestFailed,
                            )
                          }
                        }}
                      />
                      <InputNumber
                        size="small"
                        min={-9999}
                        max={9999}
                        controls={false}
                        value={record.featuredSort}
                        disabled={record.status !== 'published'}
                        onChange={async (value) => {
                          const sort = Number.isFinite(Number(value))
                            ? Math.max(-9999, Math.min(9999, Number(value)))
                            : 0
                          try {
                            await apiFetch(`/api/v1/admin/projects/${record.id}/featured`, {
                              method: 'PATCH',
                              body: JSON.stringify({ featuredSort: sort }),
                            })
                            await load()
                          } catch (caught) {
                            message.error(
                              caught instanceof ApiError ? caught.message : t.requestFailed,
                            )
                          }
                        }}
                        style={{ width: 72 }}
                      />
                    </Space>
                  ),
                },
              ]
            : [
                {
                  title: t.featuredLabel,
                  key: 'featured',
                  width: 120,
                  render: (_: unknown, record: AdminProjectView) =>
                    record.featured ? (
                      <Tag color="gold">{t.featuredYes}</Tag>
                    ) : (
                      <Tag>{t.featuredNo}</Tag>
                    ),
                },
              ]),
          {
            title: t.projectRevisionLabel,
            dataIndex: 'revision',
            width: 80,
          },
          {
            title: t.projectPublishedAt,
            dataIndex: 'publishedAt',
            width: 180,
            render: (value: string | null) =>
              value ? new Date(value).toLocaleString(locale) : '—',
          },
          {
            title: t.projectUpdatedAt,
            dataIndex: 'updatedAt',
            width: 180,
            render: (value: string) => new Date(value).toLocaleString(locale),
          },
          ...(canModerate
            ? [
                {
                  title: t.actions,
                  key: 'actions',
                  ...FIXED_ACTIONS_COLUMN,
                  render: (_: unknown, record: AdminProjectView) =>
                    record.status === 'archived' ? (
                      <Tag color="red">{t.projectStatusArchived}</Tag>
                    ) : (
                      <Button
                        type="link"
                        size="small"
                        danger
                        onClick={() => {
                          setTarget(record)
                          setReason('')
                        }}
                      >
                        {t.unpublishAction}
                      </Button>
                    ),
                },
              ]
            : []),
        ]}
      />

      <Modal
        title={t.unpublishTitle}
        open={target !== null}
        confirmLoading={unpublishing}
        okText={t.unpublishAction}
        okButtonProps={{ danger: true }}
        cancelText={t.cancel}
        onCancel={() => {
          setTarget(null)
          setReason('')
        }}
        onOk={() => void unpublish()}
      >
        <Space orientation="vertical" size={10} style={{ width: '100%' }}>
          <Typography.Text>{target?.name}</Typography.Text>
          <Typography.Text type="secondary">{t.unpublishConfirm}</Typography.Text>
          <Input.TextArea
            rows={3}
            maxLength={500}
            placeholder={t.unpublishReasonPlaceholder}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Space>
      </Modal>
    </div>
  )
}
