'use client'

import type {
  CreateMaterialBody,
  MaterialParams,
  MaterialView,
  PaginatedData,
  ProjectTypeView,
  UpdateMaterialBody,
} from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MATERIAL_PARAMS,
  DEFAULT_PAGE_LIMIT,
  hasPermission,
  materialParamsSchema,
} from '@snap3d/shared'
import { QuestionCircleOutlined } from '@ant-design/icons'
import {
  App,
  Button,
  ColorPicker,
  Drawer,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type { Color } from 'antd/es/color-picker'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { applyFieldErrors } from '@/components/content-form-utils'
import { TranslationMatrixEditor } from '@/components/content-translation-drawer'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { useTabAction, type TabActionRegister } from '@/components/tab-action'
import { TextureUpload } from '@/components/texture-upload'
import { ThumbnailCell } from '@/components/thumbnail-cell'
import { ThumbnailUpload } from '@/components/thumbnail-upload'
import { ApiError, apiFetch } from '@/lib/api'

const onColorChange = (color: Color) => color.toHexString()

function FieldLabel({ text, hint }: { text: string; hint: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      {text}
      <Tooltip title={hint}>
        <QuestionCircleOutlined style={{ color: 'var(--oc-text-secondary)', fontSize: 12 }} />
      </Tooltip>
    </span>
  )
}

interface MaterialFormValues {
  key: string
  projectTypeId: string
  params: MaterialParams
  thumbnailUrl?: string | null
  isActive: boolean
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: MaterialView } | null

interface MaterialPanelProps {
  registerTabAction?: TabActionRegister
}

export function MaterialPanel({ registerTabAction }: MaterialPanelProps) {
  const { message } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_WRITE)

  const [form] = Form.useForm<MaterialFormValues>()
  const [result, setResult] = useState<PaginatedData<MaterialView> | null>(null)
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
          {t.createMaterial}
        </Button>
      ) : null,
    [canWrite, t.createMaterial],
  )

  useTabAction(registerTabAction, 'materials', createAction)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(DEFAULT_PAGE_LIMIT),
        status,
      })
      if (query.trim()) params.set('q', query.trim())
      if (typeFilter) params.set('projectTypeId', typeFilter)
      params.set('locale', locale)

      setResult(
        await apiFetch<PaginatedData<MaterialView>>(`/v1/admin/library/materials?${params}`),
      )
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadMaterialsFailed)
    } finally {
      setLoading(false)
    }
  }, [page, status, typeFilter, query, message, locale, t.loadMaterialsFailed])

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
        projectTypeId: '',
        params: { ...DEFAULT_MATERIAL_PARAMS },
        isActive: true,
      })
      return
    }

    const { record } = editor
    form.setFieldsValue({
      key: record.key,
      projectTypeId: record.projectTypeId ?? '',
      params: record.params,
      thumbnailUrl: record.thumbnailUrl,
      isActive: record.isActive,
    })
  }, [editor, form])

  const projectTypeMap = useMemo(
    () => new Map(projectTypes.map((type) => [type.id, type.name])),
    [projectTypes],
  )

  const generateThumbnail = useCallback(
    async (record: MaterialView) => {
      setGeneratingId(record.id)
      try {
        const { renderMaterialThumbnail, uploadThumbnailBlob } =
          await import('@/lib/library-thumbnails')
        const blob = await renderMaterialThumbnail(record)
        const path = await uploadThumbnailBlob(blob, record.key)
        const updated = await apiFetch<MaterialView>(`/v1/admin/library/materials/${record.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ thumbnailUrl: path }),
        })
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
        console.error('[snap3d-admin] material thumbnail failed', caught)
        message.error(caught instanceof ApiError ? caught.message : t.assetModelThumbnailFailed)
      } finally {
        setGeneratingId(null)
      }
    },
    [message, t],
  )

  const submit = async () => {
    let values: MaterialFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    const params = materialParamsSchema.safeParse(values.params)
    if (!params.success) {
      const issue = params.error.issues[0]
      applyFieldErrors(form, {
        [['params', ...(issue?.path ?? [])].join('.')]: issue?.message ?? t.requestFailed,
      })
      return
    }

    const base = {
      projectTypeId: values.projectTypeId || null,
      params: params.data,
      thumbnailUrl: values.thumbnailUrl ?? null,
      isActive: values.isActive,
    }

    setSaving(true)
    try {
      if (editor?.mode === 'edit') {
        const body: UpdateMaterialBody = { ...base, key: values.key.trim() }
        await apiFetch(`/v1/admin/library/materials/${editor.record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        message.success(t.materialUpdated)
      } else {
        // 名称是翻译字段，新建时以 key 作为占位默认名，之后在「翻译内容」维护。
        const body: CreateMaterialBody = {
          ...base,
          key: values.key.trim(),
          name: values.key.trim(),
        }
        await apiFetch('/v1/admin/library/materials', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.materialCreated)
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
          placeholder={t.searchMaterialsPlaceholder}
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

      <AdminTable<MaterialView>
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
            title: t.assetThumbnailLabel,
            key: 'thumbnail',
            width: 68,
            align: 'center',
            render: (_, record) => (
              <ThumbnailCell
                src={record.thumbnailUrl ?? record.params.map}
                fallbackColor={record.params.baseColor}
                width={44}
                height={44}
                fit="cover"
              />
            ),
          },
          {
            title: t.materialNameLabel,
            dataIndex: 'name',
            width: 210,
            render: (name: string, record) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text strong>{name}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.key}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.selectProjectType,
            dataIndex: 'projectTypeId',
            width: 140,
            render: (value: string | null) =>
              value ? (projectTypeMap.get(value) ?? value) : t.globalScope,
          },
          {
            title: t.materialBaseColorLabel,
            key: 'color',
            width: 130,
            render: (_, record) => (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 4,
                    flex: 'none',
                    display: 'inline-block',
                    background: record.params.baseColor,
                    border: '1px solid var(--oc-card-border)',
                  }}
                />
                <Typography.Text style={{ fontSize: 12, lineHeight: 1 }}>
                  {record.params.baseColor}
                </Typography.Text>
              </span>
            ),
          },
          {
            title: t.materialMetalnessLabel,
            key: 'metalness',
            width: 100,
            render: (_, record) => record.params.metalness,
          },
          {
            title: t.materialRoughnessLabel,
            key: 'roughness',
            width: 100,
            render: (_, record) => record.params.roughness,
          },
          {
            title: t.materialOpacityLabel,
            key: 'opacity',
            width: 100,
            render: (_, record) => record.params.opacity,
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
                  render: (_: unknown, record: MaterialView) => (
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
        title={editor?.mode === 'edit' ? t.editMaterial : t.createMaterial}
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
                <Form<MaterialFormValues> form={form} layout="vertical" requiredMark={false}>
                  <div className="oc-user-editor__grid" style={{ marginBottom: 12 }}>
                    <Form.Item
                      name="thumbnailUrl"
                      label={<FieldLabel text={t.materialThumbnailLabel} hint={t.uploadHint} />}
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
                      label={t.materialKeyLabel}
                      rules={[
                        { required: true, message: t.requiredField },
                        {
                          pattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/,
                          message: t.materialKeyLabel,
                        },
                      ]}
                    >
                      <Input maxLength={80} />
                    </Form.Item>
                    <Form.Item name="projectTypeId" label={t.selectProjectType}>
                      <Select
                        options={[
                          { value: '', label: t.globalScope },
                          ...projectTypes.map((type) => ({ value: type.id, label: type.name })),
                        ]}
                      />
                    </Form.Item>
                  </div>

                  <Typography.Title level={5} style={{ marginTop: 12 }}>
                    {t.materialParamsLabel}
                  </Typography.Title>
                  <div className="oc-user-editor__grid">
                    <Form.Item
                      name={['params', 'baseColor']}
                      label={t.materialBaseColorLabel}
                      getValueFromEvent={onColorChange}
                    >
                      <ColorPicker format="hex" showText />
                    </Form.Item>
                    <Form.Item
                      name={['params', 'emissive']}
                      label={t.materialEmissiveLabel}
                      getValueFromEvent={onColorChange}
                    >
                      <ColorPicker format="hex" showText />
                    </Form.Item>
                    <Form.Item
                      name={['params', 'emissiveIntensity']}
                      label={t.materialEmissiveIntensityLabel}
                    >
                      <InputNumber min={0} max={20} step={0.1} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name={['params', 'roughness']} label={t.materialRoughnessLabel}>
                      <InputNumber min={0} max={1} step={0.05} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name={['params', 'opacity']} label={t.materialOpacityLabel}>
                      <InputNumber min={0} max={1} step={0.05} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name={['params', 'metalness']} label={t.materialMetalnessLabel}>
                      <InputNumber min={0} max={1} step={0.05} style={{ width: '100%' }} />
                    </Form.Item>
                  </div>

                  <Typography.Title level={5} style={{ marginTop: 8 }}>
                    纹理贴图
                  </Typography.Title>
                  <div className="oc-user-editor__grid">
                    <Form.Item
                      name={['params', 'map']}
                      label={<FieldLabel text={t.materialMapLabel} hint={t.textureUploadHint} />}
                    >
                      <TextureUpload />
                    </Form.Item>
                    <Form.Item
                      name={['params', 'normalMap']}
                      label={
                        <FieldLabel text={t.materialNormalMapLabel} hint={t.textureUploadHint} />
                      }
                    >
                      <TextureUpload />
                    </Form.Item>
                    <Form.Item
                      name={['params', 'roughnessMap']}
                      label={
                        <FieldLabel text={t.materialRoughnessMapLabel} hint={t.textureUploadHint} />
                      }
                    >
                      <TextureUpload />
                    </Form.Item>
                  </div>
                  <div className="oc-user-editor__grid" style={{ marginTop: 12 }}>
                    <Form.Item label={`${t.materialMapRepeatX} - ${t.materialMapRepeatLabel}`}>
                      <Form.Item name={['params', 'mapRepeat', 0]} noStyle>
                        <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
                      </Form.Item>
                    </Form.Item>
                    <Form.Item label={`${t.materialMapRepeatY} - ${t.materialMapRepeatLabel}`}>
                      <Form.Item name={['params', 'mapRepeat', 1]} noStyle>
                        <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
                      </Form.Item>
                    </Form.Item>
                  </div>
                </Form>
              ),
            },
            {
              key: 'translations',
              label: t.translationContentTab,
              children: (
                <TranslationMatrixEditor
                  entity="material"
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
