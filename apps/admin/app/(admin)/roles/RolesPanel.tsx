'use client'

import type { AdminMessageKey, RoleView } from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  ADMIN_PERMISSION_GROUPS,
  hasPermission,
  type AdminPermissionAction,
} from '@snap3d/shared'
import {
  App,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  InputNumber,
  Space,
  Tag,
  Typography,
} from 'antd'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { ApiError, apiFetch } from '@/lib/api'

const ACTION_KEYS: Record<AdminPermissionAction, AdminMessageKey> = {
  read: 'permissionActionRead',
  write: 'permissionActionWrite',
  manage: 'permissionActionManage',
}

const PERMISSION_META = new Map<
  string,
  { labelKey: AdminMessageKey; action: AdminPermissionAction }
>(
  ADMIN_PERMISSION_GROUPS.flatMap((group) =>
    group.items.map(
      (item) => [item.permission, { labelKey: group.labelKey, action: item.action }] as const,
    ),
  ),
)

interface RoleFormValues {
  name: string
  description?: string
  permissions: string[]
  maxProjects?: number | null
}

export function RolesPanel() {
  const { message } = App.useApp()
  const { messages: t } = useAdminPreferences()
  const admin = useAdminProfile()
  const router = useRouter()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.ROLES_WRITE)

  const [form] = Form.useForm<RoleFormValues>()
  const [items, setItems] = useState<RoleView[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<RoleView | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiFetch<{ items: RoleView[] }>('/v1/admin/roles')
      setItems(data.items)
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadRolesFailed)
    } finally {
      setLoading(false)
    }
  }, [message, t.loadRolesFailed])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!editing) return

    form.resetFields()
    form.setFieldsValue({
      name: editing.name,
      description: editing.description ?? undefined,
      permissions: editing.permissions,
      maxProjects: editing.maxProjects,
    })
  }, [editing, form])

  const permissionLabel = useCallback(
    (permission: string) => {
      const meta = PERMISSION_META.get(permission)
      return meta ? `${t[meta.labelKey]} · ${t[ACTION_KEYS[meta.action]]}` : permission
    },
    [t],
  )

  const isSuperAdmin = editing?.code === 'super_admin'

  const submit = async () => {
    const values = await form.validateFields()
    if (!editing) return

    setSaving(true)
    try {
      await apiFetch(`/v1/admin/roles/${editing.code}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: values.name.trim(),
          description: values.description?.trim() || null,
          maxProjects: values.maxProjects ?? null,
          // 超级管理员的权限集合由服务端保证完整，不提交避免误删。
          ...(isSuperAdmin ? {} : { permissions: values.permissions }),
        }),
      })
      message.success(t.roleUpdated)
      setEditing(null)
      await load()
      // 权限变更可能影响当前账号的导航与页面守卫，刷新服务端会话。
      router.refresh()
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <AdminTable<RoleView>
        rowKey="code"
        loading={loading}
        dataSource={items}
        pagination={false}
        columns={[
          {
            title: t.roleNameLabel,
            dataIndex: 'name',
            width: 200,
            render: (name: string, record) => (
              <Space size={6}>
                <Typography.Text strong>{name}</Typography.Text>
                {record.isSystem && <Tag color="blue">{t.roleSystemTag}</Tag>}
              </Space>
            ),
          },
          {
            title: t.roleCodeLabel,
            dataIndex: 'code',
            width: 140,
            render: (code: string) => <Typography.Text code>{code}</Typography.Text>,
          },
          {
            title: t.roleDescriptionLabel,
            dataIndex: 'description',
            width: 260,
            render: (value: string | null) => value || '—',
          },
          {
            title: t.roleMaxProjectsLabel,
            dataIndex: 'maxProjects',
            width: 120,
            render: (value: number | null) => value ?? '—',
          },
          {
            title: t.rolePermissionsLabel,
            dataIndex: 'permissions',
            render: (permissions: string[]) => (
              <Space size={[4, 4]} wrap>
                {permissions.map((permission) => (
                  <Tag key={permission} style={{ marginInlineEnd: 0 }}>
                    {permissionLabel(permission)}
                  </Tag>
                ))}
              </Space>
            ),
          },
          ...(canWrite
            ? [
                {
                  title: t.actions,
                  key: 'actions',
                  ...FIXED_ACTIONS_COLUMN,
                  render: (_: unknown, record: RoleView) => (
                    <Button type="link" size="small" onClick={() => setEditing(record)}>
                      {t.edit}
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Drawer
        title={t.roleEdit}
        open={editing !== null}
        size={720}
        onClose={() => setEditing(null)}
        destroyOnHidden
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setEditing(null)}>{t.cancel}</Button>
            <Button type="primary" loading={saving} onClick={() => void submit()}>
              {t.save}
            </Button>
          </div>
        }
      >
        <Form<RoleFormValues> form={form} layout="vertical" requiredMark={false}>
          <div className="oc-role-editor">
            <div className="oc-role-editor__basics">
              <Form.Item name="name" label={t.roleNameLabel} rules={[{ required: true }]}>
                <Input maxLength={80} />
              </Form.Item>
              <Form.Item name="description" label={t.roleDescriptionLabel}>
                <Input maxLength={500} />
              </Form.Item>
              <Form.Item label={t.roleCodeLabel}>
                <Input value={editing?.code ?? ''} disabled />
              </Form.Item>
              <Form.Item
                name="maxProjects"
                label={t.roleMaxProjectsLabel}
                tooltip={t.roleMaxProjectsHint}
              >
                <InputNumber min={1} max={100000} precision={0} style={{ width: '100%' }} />
              </Form.Item>
            </div>

            <Form.Item
              name="permissions"
              label={t.rolePermissionsLabel}
              tooltip={t.rolePermissionsHint}
              style={{ marginTop: 16 }}
              rules={[
                {
                  validator: (_, value?: string[]) => {
                    const allowed =
                      isSuperAdmin ||
                      editing?.isSystem ||
                      (Array.isArray(value) && value.length > 0)
                    return allowed
                      ? Promise.resolve()
                      : Promise.reject(new Error(t.rolePermissionRequired))
                  },
                },
              ]}
            >
              <Checkbox.Group style={{ width: '100%' }} disabled={isSuperAdmin}>
                <div className="oc-role-editor__permissions">
                  {ADMIN_PERMISSION_GROUPS.map((group) => (
                    <div key={group.labelKey} className="oc-role-editor__permission-group">
                      <span className="oc-role-editor__permission-title">{t[group.labelKey]}</span>
                      <Space size={[16, 8]} wrap>
                        {group.items.map((item) => (
                          <Checkbox key={item.permission} value={item.permission}>
                            {t[ACTION_KEYS[item.action]]}
                          </Checkbox>
                        ))}
                      </Space>
                    </div>
                  ))}
                </div>
              </Checkbox.Group>
            </Form.Item>

            {isSuperAdmin && (
              <Typography.Text type="secondary">{t.roleSuperAdminLocked}</Typography.Text>
            )}
          </div>
        </Form>
      </Drawer>
    </div>
  )
}
