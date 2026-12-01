'use client'

import type { CreateLanguageBody, LanguageView, UpdateLanguageBody } from '@snap3d/shared'
import { ADMIN_PERMISSIONS, formatAdminMessage, hasPermission } from '@snap3d/shared'
import {
  App,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { applyFieldErrors } from '@/components/content-form-utils'
import { usePageActions } from '@/components/page-header'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { ApiError, apiFetch } from '@/lib/api'

const LANGUAGE_CODE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/

interface LanguageFormValues {
  code: string
  nativeName: string
  direction: 'ltr' | 'rtl'
  isEnabled: boolean
  sortOrder: number
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: LanguageView } | null

export function LanguagesPanel() {
  const { message, modal } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.SETTINGS_WRITE)

  const [form] = Form.useForm<LanguageFormValues>()
  const [items, setItems] = useState<LanguageView[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editor, setEditor] = useState<Editor>(null)

  const headerActions = useMemo(
    () =>
      canWrite ? (
        <Button type="primary" onClick={() => setEditor({ mode: 'create' })}>
          {t.createLanguage}
        </Button>
      ) : null,
    [canWrite, t.createLanguage],
  )

  usePageActions(headerActions)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiFetch<{ items: LanguageView[] }>('/v1/admin/languages')
      setItems(data.items)
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.languageLoadFailed)
    } finally {
      setLoading(false)
    }
  }, [message, t.languageLoadFailed])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!editor) return

    form.resetFields()

    if (editor.mode === 'create') {
      form.setFieldsValue({ direction: 'ltr', isEnabled: true, sortOrder: 0 })
      return
    }

    const { record } = editor
    form.setFieldsValue({
      code: record.code,
      nativeName: record.nativeName,
      direction: record.direction,
      isEnabled: record.isEnabled,
      sortOrder: record.sortOrder,
    })
  }, [editor, form])

  const submit = async () => {
    let values: LanguageFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    const base = {
      nativeName: values.nativeName.trim(),
      direction: values.direction,
      isEnabled: values.isEnabled,
      sortOrder: values.sortOrder,
    }

    setSaving(true)
    try {
      if (editor?.mode === 'edit') {
        const body: UpdateLanguageBody = base
        await apiFetch(`/v1/admin/languages/${editor.record.code}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        message.success(t.languageUpdated)
      } else {
        const body: CreateLanguageBody = { ...base, code: values.code.trim() }
        await apiFetch('/v1/admin/languages', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.languageCreated)
      }

      setEditor(null)
      await load()
    } catch (caught) {
      if (caught instanceof ApiError) {
        applyFieldErrors(form, caught.fields)
        message.error(caught.message)
      } else {
        message.error(t.requestFailed)
      }
    } finally {
      setSaving(false)
    }
  }

  const setDefault = async (record: LanguageView) => {
    try {
      await apiFetch(`/v1/admin/languages/${record.code}/default`, { method: 'POST' })
      message.success(t.languageDefaultUpdated)
      await load()
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    }
  }

  const remove = async (record: LanguageView) => {
    try {
      await apiFetch(`/v1/admin/languages/${record.code}`, { method: 'DELETE' })
      message.success(t.languageDeleted)
      await load()
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    }
  }

  const confirmRemove = (record: LanguageView) => {
    modal.confirm({
      title: t.delete,
      content: formatAdminMessage(t.languageDeleteConfirm, { code: record.code }),
      okText: t.delete,
      okButtonProps: { danger: true },
      cancelText: t.cancel,
      onOk: () => remove(record),
    })
  }

  return (
    <div>
      <AdminTable<LanguageView>
        rowKey="code"
        loading={loading}
        dataSource={items}
        pagination={false}
        columns={[
          {
            title: t.languageCodeLabel,
            dataIndex: 'code',
            width: 160,
            render: (code: string, record) => (
              <Space size={6}>
                <Typography.Text strong>{code}</Typography.Text>
                {record.isDefault && <Tag color="blue">{t.languageDefaultLabel}</Tag>}
              </Space>
            ),
          },
          {
            title: t.languageNativeNameLabel,
            dataIndex: 'nativeName',
            width: 220,
          },
          {
            title: t.languageDirectionLabel,
            dataIndex: 'direction',
            width: 140,
            render: (direction: LanguageView['direction']) =>
              direction === 'rtl' ? t.languageDirectionRtl : t.languageDirectionLtr,
          },
          {
            title: t.status,
            dataIndex: 'isEnabled',
            width: 100,
            render: (isEnabled: boolean) => (
              <Tag color={isEnabled ? 'success' : 'default'}>
                {isEnabled ? t.enabled : t.disabled}
              </Tag>
            ),
          },
          {
            title: t.languageSortOrderLabel,
            dataIndex: 'sortOrder',
            width: 90,
          },
          {
            title: t.projectUpdatedAt,
            dataIndex: 'updatedAt',
            width: 180,
            render: (value: string) => new Date(value).toLocaleString(locale),
          },
          ...(canWrite
            ? [
                {
                  title: t.actions,
                  key: 'actions',
                  ...FIXED_ACTIONS_COLUMN,
                  render: (_: unknown, record: LanguageView) => (
                    <Space size={4}>
                      <Button
                        type="link"
                        size="small"
                        onClick={() => setEditor({ mode: 'edit', record })}
                      >
                        {t.edit}
                      </Button>
                      {!record.isDefault && (
                        <Button type="link" size="small" onClick={() => void setDefault(record)}>
                          {t.languageSetDefault}
                        </Button>
                      )}
                      {!record.isDefault && (
                        <Button
                          type="link"
                          size="small"
                          danger
                          onClick={() => confirmRemove(record)}
                        >
                          {t.delete}
                        </Button>
                      )}
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Drawer
        title={editor?.mode === 'edit' ? t.editLanguage : t.createLanguage}
        open={editor !== null}
        size={560}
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
        <Form<LanguageFormValues> form={form} layout="vertical" requiredMark={false}>
          <Form.Item
            name="code"
            label={t.languageCodeLabel}
            extra={t.languageCodeHint}
            rules={[
              { required: true, message: t.requiredField },
              { pattern: LANGUAGE_CODE_PATTERN, message: t.languageCodeHint },
            ]}
          >
            <Input maxLength={15} disabled={editor?.mode === 'edit'} />
          </Form.Item>

          <Form.Item
            name="nativeName"
            label={t.languageNativeNameLabel}
            rules={[{ required: true, message: t.requiredField }]}
          >
            <Input maxLength={80} />
          </Form.Item>

          <Form.Item name="direction" label={t.languageDirectionLabel}>
            <Select
              options={[
                { value: 'ltr', label: t.languageDirectionLtr },
                { value: 'rtl', label: t.languageDirectionRtl },
              ]}
            />
          </Form.Item>

          <Form.Item name="sortOrder" label={t.languageSortOrderLabel}>
            <InputNumber min={0} max={999} style={{ width: '100%' }} />
          </Form.Item>

          <Form.Item name="isEnabled" label={t.status} valuePropName="checked">
            <Switch
              checkedChildren={t.enabled}
              unCheckedChildren={t.disabled}
              disabled={editor?.mode === 'edit' && editor.record.isDefault}
            />
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  )
}
