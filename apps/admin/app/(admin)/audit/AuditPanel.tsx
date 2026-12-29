'use client'

import type { AdminMessageKey, AuditLogView, PaginatedData } from '@snap3d/shared'
import { AUDIT_ACTIONS, DEFAULT_PAGE_LIMIT } from '@snap3d/shared'
import { App, Select, Space, Tag, Typography } from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { AdminTable } from '@/components/admin-table'
import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'

const ACTION_LABELS: Record<string, AdminMessageKey> = {
  [AUDIT_ACTIONS.LOGIN]: 'actionLogin',
  [AUDIT_ACTIONS.LOGIN_FAILED]: 'actionLoginFailed',
  [AUDIT_ACTIONS.LOGOUT]: 'actionLogout',
  [AUDIT_ACTIONS.USER_CREATE]: 'actionUserCreate',
  [AUDIT_ACTIONS.USER_UPDATE]: 'actionUserUpdate',
  [AUDIT_ACTIONS.USER_PASSWORD_RESET]: 'actionUserPasswordReset',
  [AUDIT_ACTIONS.ROLE_UPDATE]: 'actionRoleUpdate',
  [AUDIT_ACTIONS.PROJECT_TYPE_CREATE]: 'actionProjectTypeCreate',
  [AUDIT_ACTIONS.PROJECT_TYPE_UPDATE]: 'actionProjectTypeUpdate',
  [AUDIT_ACTIONS.ASSET_CREATE]: 'actionAssetCreate',
  [AUDIT_ACTIONS.ASSET_UPDATE]: 'actionAssetUpdate',
  [AUDIT_ACTIONS.ASSET_REVIEW]: 'actionAssetReview',
  [AUDIT_ACTIONS.MATERIAL_CREATE]: 'actionMaterialCreate',
  [AUDIT_ACTIONS.MATERIAL_UPDATE]: 'actionMaterialUpdate',
  [AUDIT_ACTIONS.ENVIRONMENT_CREATE]: 'actionEnvironmentCreate',
  [AUDIT_ACTIONS.ENVIRONMENT_UPDATE]: 'actionEnvironmentUpdate',
  [AUDIT_ACTIONS.LIGHT_CREATE]: 'actionLightCreate',
  [AUDIT_ACTIONS.LIGHT_UPDATE]: 'actionLightUpdate',
  [AUDIT_ACTIONS.PROJECT_UNPUBLISH]: 'actionProjectUnpublish',
  [AUDIT_ACTIONS.PROJECT_SAVE]: 'actionProjectSave',
  [AUDIT_ACTIONS.SITE_SETTINGS_UPDATE]: 'actionSiteSettingsUpdate',
}

const ACTION_COLORS: Record<string, string> = {
  [AUDIT_ACTIONS.LOGIN]: 'green',
  [AUDIT_ACTIONS.LOGIN_FAILED]: 'red',
  [AUDIT_ACTIONS.LOGOUT]: 'default',
  [AUDIT_ACTIONS.USER_CREATE]: 'blue',
  [AUDIT_ACTIONS.USER_UPDATE]: 'blue',
  [AUDIT_ACTIONS.USER_PASSWORD_RESET]: 'orange',
  [AUDIT_ACTIONS.ROLE_UPDATE]: 'purple',
  [AUDIT_ACTIONS.PROJECT_TYPE_CREATE]: 'blue',
  [AUDIT_ACTIONS.PROJECT_TYPE_UPDATE]: 'blue',
  [AUDIT_ACTIONS.ASSET_CREATE]: 'cyan',
  [AUDIT_ACTIONS.ASSET_UPDATE]: 'cyan',
  [AUDIT_ACTIONS.ASSET_REVIEW]: 'purple',
  [AUDIT_ACTIONS.MATERIAL_CREATE]: 'geekblue',
  [AUDIT_ACTIONS.MATERIAL_UPDATE]: 'geekblue',
  [AUDIT_ACTIONS.ENVIRONMENT_CREATE]: 'green',
  [AUDIT_ACTIONS.ENVIRONMENT_UPDATE]: 'green',
  [AUDIT_ACTIONS.LIGHT_CREATE]: 'gold',
  [AUDIT_ACTIONS.LIGHT_UPDATE]: 'gold',
  [AUDIT_ACTIONS.PROJECT_UNPUBLISH]: 'red',
  [AUDIT_ACTIONS.PROJECT_SAVE]: 'blue',
  [AUDIT_ACTIONS.SITE_SETTINGS_UPDATE]: 'purple',
}

export function AuditPanel() {
  const { message } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()

  const [result, setResult] = useState<PaginatedData<AuditLogView> | null>(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [action, setAction] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(DEFAULT_PAGE_LIMIT),
      })
      if (action) params.set('action', action)

      setResult(await apiFetch<PaginatedData<AuditLogView>>(`/v1/admin/audit-logs?${params}`))
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadAuditFailed)
    } finally {
      setLoading(false)
    }
  }, [page, action, message, t.loadAuditFailed])

  useEffect(() => {
    void load()
  }, [load])

  const actionOptions = useMemo(
    () => [
      { value: '', label: t.auditAllActions },
      ...Object.keys(ACTION_LABELS).map((value) => ({
        value,
        label: t[ACTION_LABELS[value] as AdminMessageKey],
      })),
    ],
    [t],
  )

  return (
    <div>
      <div className="oc-list-toolbar">
        <Select
          value={action}
          options={actionOptions}
          onChange={(value) => {
            setAction(value)
            setPage(1)
          }}
          placeholder={t.auditFilterAction}
        />
      </div>

      <AdminTable<AuditLogView>
        rowKey="id"
        loading={loading}
        dataSource={result?.items ?? []}
        locale={{ emptyText: t.auditEmpty }}
        pagination={{
          current: page,
          pageSize: DEFAULT_PAGE_LIMIT,
          total: result?.pagination.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: t.auditTime,
            dataIndex: 'createdAt',
            width: 190,
            render: (value: string) => new Date(value).toLocaleString(locale),
          },
          {
            title: t.auditActor,
            dataIndex: 'actorEmail',
            width: 240,
            render: (value: string | null) => value || '—',
          },
          {
            title: t.auditAction,
            dataIndex: 'action',
            width: 150,
            render: (value: string) => (
              <Tag color={ACTION_COLORS[value] ?? 'default'}>
                {ACTION_LABELS[value] ? t[ACTION_LABELS[value] as AdminMessageKey] : value}
              </Tag>
            ),
          },
          {
            title: t.auditTarget,
            key: 'target',
            width: 240,
            render: (_, record) => (
              <Space size={4} wrap>
                {record.targetType ? <Tag>{record.targetType}</Tag> : null}
                <Typography.Text type="secondary" ellipsis style={{ maxWidth: 160 }}>
                  {record.targetId ?? '—'}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.auditIp,
            dataIndex: 'ip',
            width: 150,
            render: (value: string | null) => value || '—',
          },
          {
            title: t.auditRequestId,
            dataIndex: 'requestId',
            render: (value: string | null) =>
              value ? (
                <Typography.Text code copyable style={{ fontSize: 12 }}>
                  {value}
                </Typography.Text>
              ) : (
                '—'
              ),
          },
        ]}
      />
    </div>
  )
}
