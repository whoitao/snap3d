'use client'

import type {
  AdminUser,
  CreateUserBody,
  LanguageView,
  PaginatedData,
  ResetUserPasswordBody,
  RoleView,
  UpdateUserBody,
} from '@snap3d/shared'
import { ADMIN_PERMISSIONS, DEFAULT_PAGE_LIMIT, hasPermission } from '@snap3d/shared'
import { App, Button, Drawer, Form, Input, Select, Space, Switch, Tag, Typography } from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { usePageActions } from '@/components/page-header'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { ApiError, apiFetch } from '@/lib/api'

const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*[0-9]).{8,200}$/

const FALLBACK_LOCALE_OPTIONS = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en-US', label: 'English' },
]

interface UserFormValues {
  email?: string
  username: string
  displayName: string
  password?: string
  roleCode: string
  preferredLocale?: string
  isActive: boolean
}

interface ResetFormValues {
  password: string
  confirmPassword: string
}

type Editor = { mode: 'create' } | { mode: 'edit'; user: AdminUser } | null

export function UsersPanel() {
  const { message } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const [localeOptions, setLocaleOptions] = useState(FALLBACK_LOCALE_OPTIONS)

  useEffect(() => {
    let active = true

    apiFetch<{ items: LanguageView[] }>('/v1/admin/languages')
      .then((data) => {
        if (!active) return
        const options = data.items
          .filter((language) => language.isEnabled)
          .map((language) => ({ value: language.code, label: language.nativeName }))
        if (options.length > 0) setLocaleOptions(options)
      })
      .catch(() => {
        // 加载失败时保留中英文兜底选项。
      })

    return () => {
      active = false
    }
  }, [])
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.USERS_WRITE)

  const [form] = Form.useForm<UserFormValues>()
  const [resetForm] = Form.useForm<ResetFormValues>()

  const [result, setResult] = useState<PaginatedData<AdminUser> | null>(null)
  const [roles, setRoles] = useState<RoleView[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [editor, setEditor] = useState<Editor>(null)
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(DEFAULT_PAGE_LIMIT),
        status,
      })
      if (query.trim()) params.set('q', query.trim())

      setResult(await apiFetch<PaginatedData<AdminUser>>(`/v1/admin/users?${params}`))
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadUsersFailed)
    } finally {
      setLoading(false)
    }
  }, [page, status, query, message, t.loadUsersFailed])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!canWrite) return

    let active = true
    apiFetch<{ items: RoleView[] }>('/v1/admin/roles')
      .then((data) => {
        if (active) setRoles(data.items)
      })
      .catch(() => {
        // 角色表读取失败时保留当前角色名，不阻塞用户编辑。
      })

    return () => {
      active = false
    }
  }, [canWrite])

  useEffect(() => {
    if (!editor) return

    form.resetFields()

    if (editor.mode === 'create') {
      form.setFieldsValue({
        roleCode: roles[0]?.code ?? 'content_admin',
        preferredLocale: 'zh-CN',
        isActive: true,
      })
      return
    }

    const { user } = editor
    form.setFieldsValue({
      username: user.username,
      displayName: user.displayName,
      roleCode: user.roleCode,
      preferredLocale: user.preferredLocale,
      isActive: user.isActive,
    })
  }, [editor, form, roles])

  useEffect(() => {
    if (resetTarget) resetForm.resetFields()
  }, [resetTarget, resetForm])

  const roleOptions = useMemo(() => {
    if (roles.length > 0) {
      return roles.map((role) => ({ value: role.code, label: role.name }))
    }
    return [{ value: 'content_admin', label: 'content_admin' }]
  }, [roles])

  const headerActions = useMemo(
    () =>
      canWrite ? (
        <Button type="primary" onClick={() => setEditor({ mode: 'create' })}>
          {t.createUser}
        </Button>
      ) : null,
    [canWrite, t.createUser],
  )

  usePageActions(headerActions)

  const submit = async () => {
    const values = await form.validateFields()
    if (!editor) return

    setSaving(true)
    try {
      if (editor.mode === 'edit') {
        const patch: UpdateUserBody = {
          username: values.username.trim(),
          displayName: values.displayName.trim(),
          roleCode: values.roleCode,
          preferredLocale: values.preferredLocale as UpdateUserBody['preferredLocale'],
          isActive: values.isActive,
        }
        await apiFetch(`/v1/admin/users/${editor.user.id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        })
        message.success(t.userUpdated)
      } else {
        const body: CreateUserBody = {
          email: (values.email ?? '').trim().toLowerCase(),
          username: values.username.trim(),
          displayName: values.displayName.trim(),
          password: values.password ?? '',
          roleCode: values.roleCode,
          preferredLocale: (values.preferredLocale ?? 'zh-CN') as CreateUserBody['preferredLocale'],
          isActive: values.isActive,
        }
        await apiFetch('/v1/admin/users', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.userCreated)
      }

      setEditor(null)
      await load()
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    } finally {
      setSaving(false)
    }
  }

  const submitReset = async () => {
    if (!resetTarget) return

    const values = await resetForm.validateFields()
    const body: ResetUserPasswordBody = { password: values.password }

    setResetting(true)
    try {
      await apiFetch(`/v1/admin/users/${resetTarget.id}/password`, {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      message.success(t.userPasswordReset)
      setResetTarget(null)
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    } finally {
      setResetting(false)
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
          placeholder={t.searchUsersPlaceholder}
          style={{ width: 280 }}
          onSearch={(value) => {
            setQuery(value)
            setPage(1)
          }}
        />
        <Select
          value={status}
          style={{ width: 140 }}
          onChange={(value) => {
            setStatus(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: t.all },
            { value: 'active', label: t.enabled },
            { value: 'inactive', label: t.disabled },
          ]}
        />
      </div>

      <AdminTable<AdminUser>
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
            title: t.userEmailLabel,
            dataIndex: 'email',
            width: 280,
            render: (email: string, record) => (
              <Space size={6} wrap>
                <Typography.Text>{email}</Typography.Text>
                {record.id === admin.id && <Tag color="blue">{t.userCurrentTag}</Tag>}
              </Space>
            ),
          },
          {
            title: t.userUsernameLabel,
            dataIndex: 'username',
            width: 150,
          },
          {
            title: t.userDisplayNameLabel,
            dataIndex: 'displayName',
          },
          {
            title: t.userRoleLabel,
            dataIndex: 'roleName',
            width: 130,
          },
          {
            title: t.userStatusLabel,
            dataIndex: 'isActive',
            width: 90,
            render: (isActive: boolean) => (
              <Tag color={isActive ? 'success' : 'default'}>
                {isActive ? t.enabled : t.disabled}
              </Tag>
            ),
          },
          {
            title: t.userLastLoginAt,
            dataIndex: 'lastLoginAt',
            width: 180,
            render: (value: string | null) =>
              value ? new Date(value).toLocaleString(locale) : t.userLastLoginNever,
          },
          {
            title: t.userCreatedAt,
            dataIndex: 'createdAt',
            width: 180,
            render: (value: string) => new Date(value).toLocaleString(locale),
          },
          ...(canWrite
            ? [
                {
                  title: t.actions,
                  key: 'actions',
                  ...FIXED_ACTIONS_COLUMN,
                  render: (_: unknown, record: AdminUser) => (
                    <Space size={4}>
                      <Button type="link" size="small" onClick={() => setResetTarget(record)}>
                        {t.resetPassword}
                      </Button>
                      <Button
                        type="link"
                        size="small"
                        onClick={() => setEditor({ mode: 'edit', user: record })}
                      >
                        {t.edit}
                      </Button>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Drawer
        title={editor?.mode === 'edit' ? t.editUser : t.newUser}
        open={editor !== null}
        size={720}
        onClose={() => setEditor(null)}
        destroyOnHidden
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setEditor(null)}>{t.cancel}</Button>
            <Button type="primary" loading={saving} onClick={() => void submit()}>
              {t.save}
            </Button>
          </div>
        }
      >
        <Form<UserFormValues> form={form} layout="vertical" requiredMark={false}>
          <div className="oc-user-editor">
            <div className="oc-user-editor__grid">
              {editor?.mode !== 'edit' && (
                <Form.Item
                  name="email"
                  label={t.userEmailLabel}
                  rules={[
                    { required: true, message: t.userEmailRequired },
                    { type: 'email', message: t.userEmailInvalid },
                  ]}
                >
                  <Input placeholder="name@example.com" maxLength={320} autoComplete="off" />
                </Form.Item>
              )}

              {editor?.mode !== 'edit' && (
                <Form.Item
                  name="password"
                  label={t.newPasswordLabel}
                  tooltip={t.userPasswordPolicy}
                  rules={[
                    { required: true, message: t.userPasswordPolicy },
                    { pattern: PASSWORD_PATTERN, message: t.userPasswordPolicy },
                  ]}
                >
                  <Input.Password autoComplete="new-password" maxLength={200} />
                </Form.Item>
              )}

              <Form.Item
                name="username"
                label={t.userUsernameLabel}
                rules={[
                  { required: true, message: t.userUsernameRequired },
                  { pattern: /^[a-zA-Z0-9._-]{3,64}$/, message: t.userUsernameInvalid },
                ]}
              >
                <Input autoComplete="off" maxLength={64} />
              </Form.Item>

              <Form.Item
                name="displayName"
                label={t.userDisplayNameLabel}
                rules={[{ required: true, message: t.userDisplayNameRequired }]}
              >
                <Input maxLength={80} />
              </Form.Item>

              <Form.Item name="roleCode" label={t.userRoleLabel}>
                <Select options={roleOptions} />
              </Form.Item>

              <Form.Item name="preferredLocale" label={t.userPreferredLocaleLabel}>
                <Select options={localeOptions} />
              </Form.Item>

              <Form.Item
                name="isActive"
                label={t.userStatusLabel}
                valuePropName="checked"
                className="oc-user-editor__status"
              >
                <Switch checkedChildren={t.enabled} unCheckedChildren={t.disabled} />
              </Form.Item>
            </div>
          </div>
        </Form>
      </Drawer>

      <Drawer
        title={
          resetTarget
            ? `${t.resetPassword} · ${resetTarget.username || resetTarget.email}`
            : t.resetPassword
        }
        open={resetTarget !== null}
        size={720}
        onClose={() => setResetTarget(null)}
        destroyOnHidden
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setResetTarget(null)}>{t.cancel}</Button>
            <Button type="primary" loading={resetting} onClick={() => void submitReset()}>
              {t.save}
            </Button>
          </div>
        }
      >
        <Form<ResetFormValues>
          form={resetForm}
          layout="vertical"
          requiredMark={false}
          autoComplete="off"
        >
          <div className="oc-user-editor">
            <div className="oc-user-editor__grid">
              <Form.Item
                name="password"
                label={t.newPasswordLabel}
                tooltip={t.userPasswordPolicy}
                rules={[
                  { required: true, message: t.userPasswordPolicy },
                  { pattern: PASSWORD_PATTERN, message: t.userPasswordPolicy },
                ]}
              >
                <Input.Password autoComplete="new-password" maxLength={200} />
              </Form.Item>

              <Form.Item
                name="confirmPassword"
                label={t.confirmPasswordLabel}
                dependencies={['password']}
                rules={[
                  { required: true, message: t.userConfirmPasswordRequired },
                  ({ getFieldValue }) => ({
                    validator(_, value) {
                      if (!value || getFieldValue('password') === value) return Promise.resolve()
                      return Promise.reject(new Error(t.passwordMismatch))
                    },
                  }),
                ]}
              >
                <Input.Password autoComplete="new-password" />
              </Form.Item>
            </div>
          </div>
        </Form>
      </Drawer>
    </div>
  )
}
