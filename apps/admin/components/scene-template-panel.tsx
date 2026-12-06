'use client'

import type {
  CreateSceneTemplateBody,
  PaginatedData,
  ProjectTypeView,
  SceneTemplateView,
  UpdateSceneTemplateBody,
} from '@snap3d/shared'
import { ADMIN_PERMISSIONS, DEFAULT_PAGE_LIMIT, hasPermission } from '@snap3d/shared'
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
  Tabs,
  Tag,
  Typography,
} from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { applyFieldErrors } from '@/components/content-form-utils'
import { TranslationMatrixEditor } from '@/components/content-translation-drawer'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { useTabAction, type TabActionRegister } from '@/components/tab-action'
import { ThumbnailUpload } from '@/components/thumbnail-upload'
import { ApiError, apiFetch } from '@/lib/api'

interface SceneTemplateFormValues {
  key: string
  projectTypeId: string
  name: string
  description: string
  sceneJson: string
  schemaVersion: 2 | 3
  thumbnailUrl?: string | null
  isDefault: boolean
  isActive: boolean
  sortOrder: number
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: SceneTemplateView } | null

interface SceneTemplatePanelProps {
  registerTabAction?: TabActionRegister
}

/** C1.5：场景模板管理；scene 以 JSON 编辑，服务端按 schemaVersion 做 v2/v3 校验。 */
export function SceneTemplatePanel({ registerTabAction }: SceneTemplatePanelProps) {
  const { message } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_WRITE)

  const [form] = Form.useForm<SceneTemplateFormValues>()
  const [result, setResult] = useState<PaginatedData<SceneTemplateView> | null>(null)
  const [projectTypes, setProjectTypes] = useState<ProjectTypeView[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [generatingId, setGeneratingId] = useState<string | null>(null)
  const [editor, setEditor] = useState<Editor>(null)
  const [activeTab, setActiveTab] = useState<'basic' | 'translations'>('basic')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [typeFilter, setTypeFilter] = useState('')
  const [query, setQuery] = useState('')

  const createAction = useMemo(
    () =>
      canWrite ? (
        <Button type="primary" onClick={() => setEditor({ mode: 'create' })}>
          {t.createSceneTemplate}
        </Button>
      ) : null,
    [canWrite, t.createSceneTemplate],
  )

  useTabAction(registerTabAction, 'templates', createAction)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(DEFAULT_PAGE_LIMIT),
        status,
        locale,
      })
      if (query.trim()) params.set('q', query.trim())
      if (typeFilter) params.set('projectTypeId', typeFilter)

      setResult(
        await apiFetch<PaginatedData<SceneTemplateView>>(`/v1/admin/scene-templates?${params}`),
      )
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.sceneTemplateLoadFailed)
    } finally {
      setLoading(false)
    }
  }, [page, status, typeFilter, query, message, locale, t.sceneTemplateLoadFailed])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    apiFetch<PaginatedData<ProjectTypeView>>(
      '/v1/admin/project-types?page=1&limit=100&status=active',
    )
      .then((data) => {
        if (active) setProjectTypes(data.items)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!editor) return

    setActiveTab('basic')
    form.resetFields()

    if (editor.mode === 'create') {
      form.setFieldsValue({
        key: '',
        projectTypeId: typeFilter || projectTypes[0]?.id || '',
        name: '',
        description: '',
        sceneJson: JSON.stringify({ schemaVersion: 2, nodes: [] }, null, 2),
        schemaVersion: 2,
        thumbnailUrl: null,
        isDefault: false,
        isActive: true,
        sortOrder: 0,
      })
      return
    }

    const { record } = editor
    form.setFieldsValue({
      key: record.key,
      projectTypeId: record.projectTypeId,
      name: record.name,
      description: record.description ?? '',
      sceneJson: JSON.stringify(record.scene, null, 2),
      schemaVersion: record.schemaVersion === 3 ? 3 : 2,
      thumbnailUrl: record.thumbnailUrl,
      isDefault: record.isDefault,
      isActive: record.isActive,
      sortOrder: record.sortOrder,
    })
  }, [editor, form, projectTypes, typeFilter])

  const projectTypeMap = useMemo(
    () => new Map(projectTypes.map((type) => [type.id, type.name])),
    [projectTypes],
  )

  const generateThumbnail = useCallback(
    async (record: SceneTemplateView) => {
      setGeneratingId(record.id)
      try {
        const { renderSceneTemplateThumbnail, uploadThumbnailBlob } =
          await import('@/lib/library-thumbnails')
        const blob = await renderSceneTemplateThumbnail(record)
        const path = await uploadThumbnailBlob(blob, record.key)
        const updated = await apiFetch<SceneTemplateView>(
          `/v1/admin/scene-templates/${record.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ thumbnailUrl: path }),
          },
        )
        setResult((current) =>
          current
            ? {
                ...current,
                items: current.items.map((item) => (item.id === updated.id ? updated : item)),
              }
            : current,
        )
        message.success(t.assetModelThumbnailSuccess)
      } catch (caught) {
        console.error('[snap3d-admin] scene template thumbnail failed', caught)
        message.error(caught instanceof ApiError ? caught.message : t.assetModelThumbnailFailed)
      } finally {
        setGeneratingId(null)
      }
    },
    [message, t],
  )

  const submit = async () => {
    let values: SceneTemplateFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    let scene: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(values.sceneJson)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        form.setFields([{ name: 'sceneJson', errors: [t.sceneTemplateSceneInvalid] }])
        return
      }
      scene = parsed as Record<string, unknown>
    } catch {
      form.setFields([{ name: 'sceneJson', errors: [t.sceneTemplateSceneInvalid] }])
      return
    }

    const base = {
      projectTypeId: values.projectTypeId,
      scene,
      schemaVersion: values.schemaVersion,
      thumbnailUrl: values.thumbnailUrl ?? null,
      isDefault: values.isDefault,
      isActive: values.isActive,
      sortOrder: values.sortOrder ?? 0,
    }

    setSaving(true)
    try {
      if (editor?.mode === 'edit') {
        const body: UpdateSceneTemplateBody = {
          ...base,
          key: values.key.trim(),
          name: values.name.trim(),
          description: values.description.trim() || null,
        }
        await apiFetch(`/v1/admin/scene-templates/${editor.record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        message.success(t.sceneTemplateUpdated)
      } else {
        const body: CreateSceneTemplateBody = {
          ...base,
          key: values.key.trim(),
          name: values.name.trim(),
          description: values.description.trim() || null,
        }
        await apiFetch('/v1/admin/scene-templates', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.sceneTemplateCreated)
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

  return (
    <div>
      <div className="oc-list-toolbar">
        <Input.Search
          allowClear
          placeholder={t.sceneTemplateSearchPlaceholder}
          onSearch={(value) => {
            setQuery(value)
            setPage(1)
          }}
        />
        <Select
          value={typeFilter}
          onChange={(value) => {
            setTypeFilter(value)
            setPage(1)
          }}
          options={[
            { value: '', label: t.allTypes },
            ...projectTypes.map((type) => ({ value: type.id, label: type.name })),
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
            { value: 'active', label: t.enabled },
            { value: 'inactive', label: t.disabled },
          ]}
        />
      </div>

      <AdminTable<SceneTemplateView>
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
            title: t.sceneTemplateKeyLabel,
            dataIndex: 'name',
            width: 240,
            render: (name: string, record) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text strong>
                  {name || record.key}
                  {record.isDefault ? (
                    <Tag color="blue" style={{ marginInlineStart: 6 }}>
                      {t.sceneTemplateDefaultLabel}
                    </Tag>
                  ) : null}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.key}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.selectProjectType,
            dataIndex: 'projectTypeId',
            width: 150,
            render: (value: string) => projectTypeMap.get(value) ?? value,
          },
          {
            title: t.sceneTemplateSchemaVersionLabel,
            dataIndex: 'schemaVersion',
            width: 100,
          },
          {
            title: t.status,
            dataIndex: 'isActive',
            width: 90,
            render: (isActive: boolean) => (
              <Tag color={isActive ? 'success' : 'default'}>
                {isActive ? t.enabled : t.disabled}
              </Tag>
            ),
          },
          { title: t.assetSortLabel, dataIndex: 'sortOrder', width: 80 },
          {
            title: t.translationCoverage,
            key: 'translations',
            width: 120,
            render: (_, record) => (
              <Tag
                color={
                  record.translations.translated >= record.translations.total
                    ? 'success'
                    : 'warning'
                }
              >
                {record.translations.translated}/{record.translations.total}
              </Tag>
            ),
          },
          ...(canWrite
            ? [
                {
                  ...FIXED_ACTIONS_COLUMN,
                  render: (_: unknown, record: SceneTemplateView) => (
                    <Space size={4}>
                      <Button
                        type="link"
                        size="small"
                        onClick={() => setEditor({ mode: 'edit', record })}
                      >
                        {t.edit}
                      </Button>
                      <Button
                        type="link"
                        size="small"
                        loading={generatingId === record.id}
                        onClick={() => void generateThumbnail(record)}
                      >
                        {t.assetModelGenerateThumbnail}
                      </Button>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Drawer
        title={editor?.mode === 'edit' ? t.editSceneTemplate : t.createSceneTemplate}
        open={editor !== null}
        size={1000}
        styles={{ body: { paddingTop: 0, paddingBottom: 0 } }}
        onClose={() => setEditor(null)}
        destroyOnHidden
        footer={
          activeTab === 'basic' ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button onClick={() => setEditor(null)}>{t.cancel}</Button>
              <Button type="primary" loading={saving} onClick={() => void submit()}>
                {t.save}
              </Button>
            </div>
          ) : null
        }
      >
        <Tabs
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as 'basic' | 'translations')}
          items={[
            {
              key: 'basic',
              label: t.basicContentTab,
              children: (
                <Form<SceneTemplateFormValues> form={form} layout="vertical" requiredMark={false}>
                  <div className="oc-user-editor__grid" style={{ marginBottom: 12 }}>
                    <Form.Item
                      name="thumbnailUrl"
                      label={t.assetThumbnailLabel}
                      tooltip={t.uploadHint}
                    >
                      <ThumbnailUpload showHint={false} />
                    </Form.Item>
                    <Form.Item name="isActive" label={t.status} valuePropName="checked">
                      <Switch checkedChildren={t.enabled} unCheckedChildren={t.disabled} />
                    </Form.Item>
                  </div>

                  <div className="oc-user-editor__grid">
                    <Form.Item
                      name="key"
                      label={t.sceneTemplateKeyLabel}
                      rules={[
                        { required: true, message: t.requiredField },
                        {
                          pattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,119}$/,
                          message: t.sceneTemplateKeyLabel,
                        },
                      ]}
                    >
                      <Input maxLength={120} />
                    </Form.Item>
                    <Form.Item
                      name="projectTypeId"
                      label={t.selectProjectType}
                      rules={[{ required: true, message: t.requiredField }]}
                    >
                      <Select
                        options={projectTypes.map((type) => ({ value: type.id, label: type.name }))}
                      />
                    </Form.Item>
                    <Form.Item
                      name="name"
                      label={t.assetNameLabel}
                      rules={[{ required: true, message: t.requiredField }]}
                    >
                      <Input maxLength={120} />
                    </Form.Item>
                    <Form.Item name="description" label={t.translationDescriptionLabel}>
                      <Input maxLength={2000} />
                    </Form.Item>
                    <Form.Item name="schemaVersion" label={t.sceneTemplateSchemaVersionLabel}>
                      <Select
                        options={[
                          { value: 2, label: 'v2' },
                          { value: 3, label: 'v3' },
                        ]}
                      />
                    </Form.Item>
                    <Form.Item name="sortOrder" label={t.assetSortLabel}>
                      <InputNumber min={0} max={9999} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item
                      name="isDefault"
                      label={t.sceneTemplateDefaultLabel}
                      valuePropName="checked"
                    >
                      <Switch />
                    </Form.Item>
                  </div>

                  <Form.Item
                    name="sceneJson"
                    label={t.sceneTemplateSceneLabel}
                    rules={[{ required: true, message: t.requiredField }]}
                  >
                    <Input.TextArea
                      rows={16}
                      spellCheck={false}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: 'translations',
              label: t.translationContentTab,
              children: (
                <TranslationMatrixEditor
                  entity="scene_template"
                  entityId={editor?.mode === 'edit' ? editor.record.id : null}
                  canWrite={canWrite}
                />
              ),
            },
          ]}
        />
      </Drawer>
    </div>
  )
}
