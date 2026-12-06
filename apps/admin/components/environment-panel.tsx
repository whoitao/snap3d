'use client'

import type {
  CreateEnvironmentBody,
  EnvironmentConfig,
  EnvironmentView,
  PaginatedData,
  ProjectTypeView,
  UpdateEnvironmentBody,
} from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_ENVIRONMENT_CONFIG,
  DEFAULT_PAGE_LIMIT,
  HDRI_PRESETS,
  TONE_MAPPINGS,
  environmentConfigSchema,
  hasPermission,
} from '@snap3d/shared'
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
  Typography,
} from 'antd'
import type { Color } from 'antd/es/color-picker'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { applyFieldErrors, parseJsonText } from '@/components/content-form-utils'
import { TranslationMatrixEditor } from '@/components/content-translation-drawer'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { useTabAction, type TabActionRegister } from '@/components/tab-action'
import { ThumbnailUpload } from '@/components/thumbnail-upload'
import { ApiError, apiFetch } from '@/lib/api'

const onColorChange = (color: Color) => color.toHexString()

/** D10.5：HDRI 选项缩略预览；图片加载失败时退回中性色块，不出现破图。 */
function HdriOption({ label, preview, alt }: { label: string; preview?: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(preview) && !failed

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      {preview ? (
        showImage ? (
          <img
            src={preview}
            alt={alt}
            width={44}
            height={22}
            loading="lazy"
            style={{
              flex: 'none',
              borderRadius: 4,
              border: '1px solid var(--oc-card-border)',
              objectFit: 'cover',
            }}
            onError={() => setFailed(true)}
          />
        ) : (
          <span
            aria-hidden="true"
            style={{
              flex: 'none',
              width: 44,
              height: 22,
              borderRadius: 4,
              background: 'var(--oc-card-border)',
            }}
          />
        )
      ) : null}
      <span>{label}</span>
    </span>
  )
}

interface EnvironmentFormValues {
  key: string
  projectTypeId: string
  thumbnailUrl?: string | null
  isActive: boolean
  sortOrder: number
  backgroundType: EnvironmentConfig['background']['type']
  backgroundColor: string
  backgroundFrom: string
  backgroundTo: string
  exposure: number
  toneMapping: EnvironmentConfig['toneMapping']
  ground: boolean
  environmentMap: string
  environmentIntensity: number
  lightsJson: string
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: EnvironmentView } | null

interface EnvironmentPanelProps {
  registerTabAction?: TabActionRegister
}

export function EnvironmentPanel({ registerTabAction }: EnvironmentPanelProps) {
  const { message } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_WRITE)

  const [form] = Form.useForm<EnvironmentFormValues>()
  const [result, setResult] = useState<PaginatedData<EnvironmentView> | null>(null)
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
          {t.createEnvironment}
        </Button>
      ) : null,
    [canWrite, t.createEnvironment],
  )

  useTabAction(registerTabAction, 'environments', createAction)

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
        await apiFetch<PaginatedData<EnvironmentView>>(`/v1/admin/library/environments?${params}`),
      )
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadEnvironmentsFailed)
    } finally {
      setLoading(false)
    }
  }, [page, status, typeFilter, query, message, locale, t.loadEnvironmentsFailed])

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
      const config = DEFAULT_ENVIRONMENT_CONFIG
      form.setFieldsValue({
        projectTypeId: '',
        isActive: true,
        sortOrder: 0,
        backgroundType: config.background.type,
        backgroundColor: config.background.color,
        backgroundFrom: config.background.from,
        backgroundTo: config.background.to,
        exposure: config.exposure,
        toneMapping: config.toneMapping,
        ground: config.ground,
        environmentMap: config.environmentMap ?? '',
        environmentIntensity: config.environmentIntensity,
        lightsJson: JSON.stringify(config.lights, null, 2),
      })
      return
    }

    const { record } = editor
    form.setFieldsValue({
      key: record.key,
      projectTypeId: record.projectTypeId ?? '',
      thumbnailUrl: record.thumbnailUrl,
      isActive: record.isActive,
      sortOrder: record.sortOrder,
      backgroundType: record.config.background.type,
      backgroundColor: record.config.background.color,
      backgroundFrom: record.config.background.from,
      backgroundTo: record.config.background.to,
      exposure: record.config.exposure,
      toneMapping: record.config.toneMapping,
      ground: record.config.ground,
      environmentMap: record.config.environmentMap ?? '',
      environmentIntensity: record.config.environmentIntensity,
      lightsJson: JSON.stringify(record.config.lights, null, 2),
    })
  }, [editor, form])

  const projectTypeMap = useMemo(
    () => new Map(projectTypes.map((type) => [type.id, type.name])),
    [projectTypes],
  )

  const hdriName = (key: string) => {
    if (key === 'studio') return t.environmentHdriStudio
    if (key === 'outdoor') return t.environmentHdriOutdoor
    if (key === 'neutral') return t.environmentHdriNeutral
    return key
  }

  const generateThumbnail = useCallback(
    async (record: EnvironmentView) => {
      setGeneratingId(record.id)
      try {
        const { renderEnvironmentThumbnail, uploadThumbnailBlob } =
          await import('@/lib/library-thumbnails')
        const blob = await renderEnvironmentThumbnail(record)
        const path = await uploadThumbnailBlob(blob, record.key)
        const updated = await apiFetch<EnvironmentView>(
          `/v1/admin/library/environments/${record.id}`,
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
        console.error('[snap3d-admin] environment thumbnail failed', caught)
        message.error(caught instanceof ApiError ? caught.message : t.assetModelThumbnailFailed)
      } finally {
        setGeneratingId(null)
      }
    },
    [message, t],
  )

  const submit = async () => {
    let values: EnvironmentFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    const lightsJson = parseJsonText(values.lightsJson)
    if (!lightsJson.ok) {
      form.setFields([{ name: 'lightsJson', errors: [lightsJson.message] }])
      return
    }

    const existingConfig = editor?.mode === 'edit' ? editor.record.config : null
    const parsedConfig = environmentConfigSchema.safeParse({
      background: {
        type: values.backgroundType,
        color: values.backgroundColor,
        from: values.backgroundFrom,
        to: values.backgroundTo,
        intensity: existingConfig?.background.intensity,
      },
      exposure: values.exposure,
      toneMapping: values.toneMapping,
      ground: values.ground,
      environmentMap: values.environmentMap ? values.environmentMap : null,
      environmentIntensity: values.environmentIntensity,
      lights: lightsJson.value,
      // 保留表单未展示的渲染扩展字段，避免保存时被 strictObject 丢弃。
      shadows: existingConfig?.shadows,
      groundSize: existingConfig?.groundSize,
      fog: existingConfig?.fog,
    })

    if (!parsedConfig.success) {
      const issue = parsedConfig.error.issues[0]
      const path = issue?.path ?? []
      const field = path[0] === 'lights' ? 'lightsJson' : 'exposure'
      form.setFields([
        {
          name: field,
          errors: [
            path.length > 0 ? `${path.join('.')}: ${issue?.message}` : (issue?.message ?? ''),
          ],
        },
      ])
      return
    }

    const base = {
      projectTypeId: values.projectTypeId || null,
      config: parsedConfig.data,
      thumbnailUrl: values.thumbnailUrl ?? null,
      isActive: values.isActive,
      sortOrder: values.sortOrder ?? 0,
    }

    setSaving(true)
    try {
      if (editor?.mode === 'edit') {
        const body: UpdateEnvironmentBody = { ...base, key: values.key.trim() }
        await apiFetch(`/v1/admin/library/environments/${editor.record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        message.success(t.environmentUpdated)
      } else {
        // 名称是翻译字段，新建时以 key 作为占位默认名，之后在「翻译内容」维护。
        const body: CreateEnvironmentBody = {
          ...base,
          key: values.key.trim(),
          name: values.key.trim(),
        }
        await apiFetch('/v1/admin/library/environments', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.environmentCreated)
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
          placeholder={t.searchEnvironmentsPlaceholder}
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

      <AdminTable<EnvironmentView>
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
            title: t.environmentNameLabel,
            dataIndex: 'name',
            width: 220,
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
            title: t.environmentBackgroundLabel,
            key: 'background',
            width: 150,
            render: (_, record) => (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 4,
                    flex: 'none',
                    display: 'inline-block',
                    background: record.config.background.color,
                    border: '1px solid var(--oc-card-border)',
                  }}
                />
                <Typography.Text style={{ fontSize: 12, lineHeight: 1 }}>
                  {record.config.background.type}
                </Typography.Text>
              </span>
            ),
          },
          {
            title: t.environmentExposureLabel,
            key: 'exposure',
            width: 100,
            render: (_, record) => record.config.exposure,
          },
          {
            title: t.environmentToneMappingLabel,
            key: 'toneMapping',
            width: 130,
            render: (_, record) => record.config.toneMapping,
          },
          {
            title: t.environmentGroundLabel,
            key: 'ground',
            width: 100,
            render: (_, record) => (record.config.ground ? t.enabled : t.disabled),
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
                  render: (_: unknown, record: EnvironmentView) => (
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
        title={editor?.mode === 'edit' ? t.editEnvironment : t.createEnvironment}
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
                <Form<EnvironmentFormValues> form={form} layout="vertical" requiredMark={false}>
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
                    <Form.Item
                      name="ground"
                      label={t.environmentGroundLabel}
                      valuePropName="checked"
                    >
                      <Switch checkedChildren={t.enabled} unCheckedChildren={t.disabled} />
                    </Form.Item>
                  </div>

                  <div className="oc-user-editor__grid">
                    <Form.Item
                      name="key"
                      label={t.environmentKeyLabel}
                      rules={[
                        { required: true, message: t.requiredField },
                        {
                          pattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/,
                          message: t.environmentKeyLabel,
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
                    <Form.Item name="sortOrder" label={t.assetSortLabel}>
                      <InputNumber min={0} max={9999} style={{ width: '100%' }} />
                    </Form.Item>
                  </div>

                  <Typography.Title level={5} style={{ marginTop: 12 }}>
                    {t.environmentConfigLabel}
                  </Typography.Title>
                  <div className="oc-user-editor__grid">
                    <Form.Item name="backgroundType" label={t.environmentBackgroundTypeLabel}>
                      <Select
                        options={[
                          { value: 'color', label: t.environmentBackgroundColorType },
                          { value: 'gradient', label: t.environmentBackgroundGradientType },
                        ]}
                      />
                    </Form.Item>
                    <Form.Item name="exposure" label={t.environmentExposureLabel}>
                      <InputNumber min={0.1} max={5} step={0.05} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="toneMapping" label={t.environmentToneMappingLabel}>
                      <Select options={TONE_MAPPINGS.map((value) => ({ value, label: value }))} />
                    </Form.Item>
                  </div>
                  <div className="oc-user-editor__grid" style={{ marginTop: 12 }}>
                    <Form.Item
                      name="backgroundColor"
                      label={t.environmentBackgroundColorLabel}
                      getValueFromEvent={onColorChange}
                    >
                      <ColorPicker format="hex" showText />
                    </Form.Item>
                    <Form.Item
                      name="backgroundFrom"
                      label={t.environmentBackgroundFromLabel}
                      getValueFromEvent={onColorChange}
                    >
                      <ColorPicker format="hex" showText />
                    </Form.Item>
                    <Form.Item
                      name="backgroundTo"
                      label={t.environmentBackgroundToLabel}
                      getValueFromEvent={onColorChange}
                    >
                      <ColorPicker format="hex" showText />
                    </Form.Item>
                  </div>

                  <div className="oc-user-editor__grid" style={{ marginTop: 12 }}>
                    <Form.Item
                      name="environmentMap"
                      label={t.environmentMapLabel}
                      tooltip={t.environmentMapHint}
                    >
                      <Select
                        options={[
                          { value: '', label: t.environmentMapNone },
                          ...HDRI_PRESETS.map((preset) => {
                            const name = hdriName(preset.key)
                            return {
                              value: preset.key,
                              label: (
                                <HdriOption
                                  label={name}
                                  preview={preset.preview}
                                  alt={`${t.environmentMapLabel} · ${name}`}
                                />
                              ),
                            }
                          }),
                        ]}
                      />
                    </Form.Item>
                    <Form.Item name="environmentIntensity" label={t.environmentIntensityLabel}>
                      <InputNumber min={0} max={4} step={0.05} style={{ width: '100%' }} />
                    </Form.Item>
                  </div>

                  <Form.Item
                    name="lightsJson"
                    label={t.environmentLightsLabel}
                    tooltip={t.environmentLightsHint}
                    rules={[{ required: true, message: t.requiredField }]}
                  >
                    <Input.TextArea rows={12} spellCheck={false} className="oc-json-textarea" />
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: 'translations',
              label: t.translationContentTab,
              children: (
                <TranslationMatrixEditor
                  entity="environment"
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
