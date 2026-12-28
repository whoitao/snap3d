'use client'

import type { AdminModelView, PaginatedData } from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_PAGE_LIMIT,
  formatAdminMessage,
  hasPermission,
} from '@snap3d/shared'
import {
  Alert,
  App,
  Button,
  Descriptions,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd'
import { useCallback, useEffect, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { ApiError, apiFetch } from '@/lib/api'
import { modelStorageUrl } from '@/lib/storage'

const FORMAT_OPTIONS = ['glb', 'gltf', 'obj', 'stl'] as const

const STATUS_COLORS: Record<AdminModelView['status'], string> = {
  ready: 'green',
  missing: 'orange',
  failed: 'red',
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function ModelPanel() {
  const { message, modal } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canModerate = hasPermission(admin.permissions, ADMIN_PERMISSIONS.PROJECTS_MODERATE)

  const [result, setResult] = useState<PaginatedData<AdminModelView> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [format, setFormat] = useState<'all' | AdminModelView['format']>('all')
  const [status, setStatus] = useState<'all' | AdminModelView['status']>('all')
  const [detail, setDetail] = useState<AdminModelView | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(DEFAULT_PAGE_LIMIT),
        format,
        status,
      })
      if (query.trim()) params.set('q', query.trim())

      setResult(await apiFetch<PaginatedData<AdminModelView>>(`/v1/admin/models?${params}`))
    } catch (caught) {
      const text = caught instanceof ApiError ? caught.message : t.modelLoadFailed
      setError(text)
      message.error(text)
    } finally {
      setLoading(false)
    }
  }, [page, format, status, query, message, t.modelLoadFailed])

  useEffect(() => {
    void load()
  }, [load])

  const remove = async (record: AdminModelView) => {
    setDeletingId(record.id)
    try {
      await apiFetch(`/v1/admin/models/${record.id}`, { method: 'DELETE' })
      message.success(t.modelDeleted)
      if (detail?.id === record.id) setDetail(null)
      if (result && result.items.length === 1 && page > 1) {
        setPage(page - 1)
      } else {
        await load()
      }
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.modelDeleteFailed)
    } finally {
      setDeletingId(null)
    }
  }

  const confirmRemove = (record: AdminModelView) => {
    modal.confirm({
      title: t.delete,
      content: formatAdminMessage(t.modelDeleteConfirm, { name: record.name }),
      okText: t.delete,
      okButtonProps: { danger: true },
      cancelText: t.cancel,
      onOk: () => remove(record),
    })
  }

  const statusLabel: Record<AdminModelView['status'], string> = {
    ready: t.modelStatusReady,
    missing: t.modelStatusMissing,
    failed: t.modelStatusFailed,
  }

  const detailUrl = detail ? modelStorageUrl(detail.storagePath) : null

  return (
    <div>
      <div className="oc-list-toolbar">
        <Input.Search
          allowClear
          placeholder={t.modelsSearchPlaceholder}
          onSearch={(value) => {
            setQuery(value)
            setPage(1)
          }}
        />
        <Select
          value={format}
          onChange={(value) => {
            setFormat(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: t.all },
            ...FORMAT_OPTIONS.map((value) => ({
              value,
              label: value === 'gltf' ? 'glTF' : value.toUpperCase(),
            })),
          ]}
        />
        <Select
          value={status}
          onChange={(value) => {
            setStatus(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: t.all },
            { value: 'ready', label: t.modelStatusReady },
            { value: 'missing', label: t.modelStatusMissing },
            { value: 'failed', label: t.modelStatusFailed },
          ]}
        />
      </div>

      {error ? (
        <div style={{ padding: '0 24px 12px' }}>
          <Alert
            type="error"
            showIcon
            message={error}
            action={
              <Button size="small" onClick={() => void load()}>
                {t.retry}
              </Button>
            }
          />
        </div>
      ) : null}

      <AdminTable<AdminModelView>
        rowKey="id"
        loading={loading}
        dataSource={result?.items ?? []}
        onRow={(record) => ({
          onClick: () => setDetail(record),
          style: { cursor: 'pointer' },
        })}
        pagination={{
          current: page,
          pageSize: DEFAULT_PAGE_LIMIT,
          total: result?.pagination.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: t.modelProjectLabel,
            key: 'project',
            width: 260,
            render: (_, record) => (
              <Space orientation="vertical" size={0}>
                {record.projectLocatable ? (
                  <Typography.Link
                    href={`/projects/${record.projectId}`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {record.projectName}
                  </Typography.Link>
                ) : (
                  <Typography.Text strong>{record.projectName}</Typography.Text>
                )}
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.projectLocatable ? record.projectId : t.modelProjectUnavailable}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.modelFileLabel,
            key: 'file',
            width: 260,
            render: (_, record) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text strong>{record.name}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.id}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.modelUploaderLabel,
            dataIndex: 'ownerEmail',
            width: 220,
          },
          {
            title: t.modelFormatLabel,
            dataIndex: 'format',
            width: 90,
            render: (value: AdminModelView['format']) => (
              <Tag>{value === 'gltf' ? 'glTF' : value.toUpperCase()}</Tag>
            ),
          },
          {
            title: t.modelSizeLabel,
            dataIndex: 'bytes',
            width: 110,
            align: 'right',
            render: (value: number) => formatBytes(value),
          },
          {
            title: t.modelTrianglesLabel,
            dataIndex: 'triangleCount',
            width: 120,
            align: 'right',
            render: (value: number) => value.toLocaleString(locale),
          },
          {
            title: t.status,
            dataIndex: 'status',
            width: 110,
            render: (value: AdminModelView['status']) => (
              <Tag color={STATUS_COLORS[value]}>{statusLabel[value]}</Tag>
            ),
          },
          {
            title: t.modelCreatedAt,
            dataIndex: 'createdAt',
            width: 180,
            render: (value: string | null) =>
              value ? new Date(value).toLocaleString(locale) : '—',
          },
          ...(canModerate
            ? [
                {
                  title: t.actions,
                  key: 'actions',
                  ...FIXED_ACTIONS_COLUMN,
                  render: (_: unknown, record: AdminModelView) => (
                    <Button
                      type="link"
                      size="small"
                      danger
                      loading={deletingId === record.id}
                      onClick={(event) => {
                        event.stopPropagation()
                        confirmRemove(record)
                      }}
                    >
                      {t.delete}
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Modal
        title={t.modelDetailTitle}
        open={detail !== null}
        footer={null}
        width={640}
        onCancel={() => setDetail(null)}
      >
        {detail ? (
          <Space orientation="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions
              bordered
              size="small"
              column={1}
              items={[
                { key: 'name', label: t.modelFileLabel, children: detail.name },
                { key: 'id', label: t.modelIdLabel, children: detail.id },
                {
                  key: 'project',
                  label: t.modelProjectLabel,
                  children: detail.projectLocatable ? (
                    <Space orientation="vertical" size={0}>
                      <Typography.Link href={`/projects/${detail.projectId}`} target="_blank">
                        {detail.projectName}
                      </Typography.Link>
                      <Typography.Text type="secondary">{detail.projectId}</Typography.Text>
                    </Space>
                  ) : (
                    `${detail.projectName} · ${t.modelProjectUnavailable}`
                  ),
                },
                { key: 'owner', label: t.modelUploaderLabel, children: detail.ownerEmail },
                {
                  key: 'format',
                  label: t.modelFormatLabel,
                  children: detail.format === 'gltf' ? 'glTF' : detail.format.toUpperCase(),
                },
                { key: 'size', label: t.modelSizeLabel, children: formatBytes(detail.bytes) },
                {
                  key: 'triangles',
                  label: t.modelTrianglesLabel,
                  children: detail.triangleCount.toLocaleString(locale),
                },
                {
                  key: 'vertices',
                  label: t.modelVerticesLabel,
                  children: detail.vertexCount.toLocaleString(locale),
                },
                {
                  key: 'status',
                  label: t.status,
                  children: (
                    <Tag color={STATUS_COLORS[detail.status]}>{statusLabel[detail.status]}</Tag>
                  ),
                },
                {
                  key: 'createdAt',
                  label: t.modelCreatedAt,
                  children: detail.createdAt
                    ? new Date(detail.createdAt).toLocaleString(locale)
                    : '—',
                },
                {
                  key: 'storage',
                  label: t.modelStoragePathLabel,
                  children: (
                    <Typography.Text code copyable>
                      {detail.storagePath}
                    </Typography.Text>
                  ),
                },
                {
                  key: 'url',
                  label: t.modelPublicUrlLabel,
                  children: detailUrl ? (
                    <Typography.Link
                      href={detailUrl}
                      target="_blank"
                      style={{ wordBreak: 'break-all' }}
                    >
                      {detailUrl}
                    </Typography.Link>
                  ) : (
                    '—'
                  ),
                },
              ]}
            />
            {detailUrl ? (
              <Button href={detailUrl} target="_blank" rel="noreferrer">
                {t.modelOpenAction}
              </Button>
            ) : null}
          </Space>
        ) : null}
      </Modal>
    </div>
  )
}
