'use client'

import type {
  CreateLightBody,
  LightConfig,
  LightKind,
  LightView,
  PaginatedData,
  ProjectTypeView,
  UpdateLightBody,
} from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_LIGHT_CONFIGS,
  DEFAULT_PAGE_LIMIT,
  hasPermission,
  lightConfigSchema,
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
import { applyFieldErrors } from '@/components/content-form-utils'
import { TranslationMatrixEditor } from '@/components/content-translation-drawer'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { useTabAction, type TabActionRegister } from '@/components/tab-action'
import { ThumbnailUpload } from '@/components/thumbnail-upload'
import { ApiError, apiFetch } from '@/lib/api'

const onColorChange = (color: Color) => color.toHexString()

interface LightFormValues {
  key: string
  projectTypeId: string
  kind: LightKind
  thumbnailUrl?: string | null
  isActive: boolean
  sortOrder: number
  color: string
  intensity: number
  castShadow: boolean
  distance?: number | null
  angle?: number | null
  penumbra?: number | null
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: LightView } | null

interface LightPanelProps {
  registerTabAction?: TabActionRegister
}

export function LightPanel({ registerTabAction }: LightPanelProps) {
  const { message } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_WRITE)

  const [form] = Form.useForm<LightFormValues>()
  const kind = Form.useWatch('kind', form)
  const [result, setResult] = useState<PaginatedData<LightView> | null>(null)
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

  const kindLabels: Record<LightKind, string> = {
    ambient: t.lightKindAmbient,
    hemisphere: t.lightKindHemisphere,
    directional: t.lightKindDirectional,
    point: t.lightKindPoint,
    spot: t.lightKindSpot,
  }

  const createAction = useMemo(
    () =>
      canWrite ? (
        <Button type="primary" onClick={() => setEditor({ mode: 'create' })}>
          {t.createLight}
        </Button>
      ) : null,
    [canWrite, t.createLight],
  )

  useTabAction(registerTabAction, 'lights', createAction)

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

      setResult(await apiFetch<PaginatedData<LightView>>(`/v1/admin/library/lights?${params}`))
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadLightsFailed)
    } finally {
      setLoading(false)
    }
  }, [page, status, typeFilter, query, message, locale, t.loadLightsFailed])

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
      const config = DEFAULT_LIGHT_CONFIGS.ambient
      form.setFieldsValue({
        kind: 'ambient',
        projectTypeId: '',
        isActive: true,
        sortOrder: 0,
        color: config.color,
        intensity: config.intensity,
        castShadow: config.castShadow,
        distance: config.distance,
        angle: config.angle,
        penumbra: config.penumbra,
      })
      return
    }

    const { record } = editor
    form.setFieldsValue({
      key: record.key,
      projectTypeId: record.projectTypeId ?? '',
      kind: record.kind,
      thumbnailUrl: record.thumbnailUrl,
      isActive: record.isActive,
      sortOrder: record.sortOrder,
      color: record.config.color,
      intensity: record.config.intensity,
      castShadow: record.config.castShadow,
      distance: record.config.distance,
      angle: record.config.angle,
      penumbra: record.config.penumbra,
    })
  }, [editor, form])

  const projectTypeMap = useMemo(
    () => new Map(projectTypes.map((type) => [type.id, type.name])),
    [projectTypes],
  )

  const generateThumbnail = useCallback(
    async (record: LightView) => {
      setGeneratingId(record.id)
      try {
        const { renderLightThumbnail, uploadThumbnailBlob } =
          await import('@/lib/library-thumbnails')
        const blob = await renderLightThumbnail(record)
        const path = await uploadThumbnailBlob(blob, record.key)
        const updated = await apiFetch<LightView>(`/v1/admin/library/lights/${record.id}`, {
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
        console.error('[snap3d-admin] light thumbnail failed', caught)
        message.error(caught instanceof ApiError ? caught.message : t.assetModelThumbnailFailed)
      } finally {
        setGeneratingId(null)
      }
    },
    [message, t],
  )

  const applyKindDefaults = (nextKind: LightKind) => {
    const config = DEFAULT_LIGHT_CONFIGS[nextKind]
    form.setFieldsValue({
      color: config.color,
      intensity: config.intensity,
      castShadow: config.castShadow,
      distance: config.distance,
      angle: config.angle,
      penumbra: config.penumbra,
    })
  }

  const submit = async () => {
    let values: LightFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    const configInput: LightConfig = {
      color: values.color,
      intensity: values.intensity,
      castShadow: values.castShadow,
      distance:
        values.kind === 'point' || values.kind === 'spot' ? (values.distance ?? null) : null,
      angle: values.kind === 'spot' ? (values.angle ?? null) : null,
      penumbra: values.kind === 'spot' ? (values.penumbra ?? null) : null,
    }
    const parsedConfig = lightConfigSchema.safeParse(configInput)
    if (!parsedConfig.success) {
      const issue = parsedConfig.error.issues[0]
      const path = issue?.path ?? []
      const field = path[0]
      const name =
        field === 'angle' || field === 'penumbra'
          ? 'angle'
          : field === 'color' ||
              field === 'intensity' ||
              field === 'castShadow' ||
              field === 'distance'
            ? field
            : 'intensity'
      form.setFields([
        {
          name,
          errors: [
            path.length > 0 ? `${path.join('.')}: ${issue?.message}` : (issue?.message ?? ''),
          ],
        },
      ])
      return
    }

    const base = {
      kind: values.kind,
      projectTypeId: values.projectTypeId || null,
      config: parsedConfig.data,
      thumbnailUrl: values.thumbnailUrl ?? null,
      isActive: values.isActive,
      sortOrder: values.sortOrder ?? 0,
    }

    setSaving(true)
    try {
      if (editor?.mode === 'edit') {
        const body: UpdateLightBody = { ...base, key: values.key.trim() }
        await apiFetch(`/v1/admin/library/lights/${editor.record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        message.success(t.lightUpdated)
      } else {
        // 名称是翻译字段，新建时以 key 作为占位默认名，之后在「翻译内容」维护。
        const body: CreateLightBody = {
          ...base,
          key: values.key.trim(),
          name: values.key.trim(),
        }
        await apiFetch('/v1/admin/library/lights', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.lightCreated)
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

  const showDistance = kind === 'point' || kind === 'spot'
  const showSpot = kind === 'spot'

  return (
    <div>
      <div className="oc-list-toolbar">
        <Input.Search
          allowClear
          placeholder={t.searchLightsPlaceholder}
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

      <AdminTable<LightView>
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
            title: t.lightKeyLabel,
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
            title: t.lightKindLabel,
            dataIndex: 'kind',
            width: 140,
            render: (value: LightKind) => <Tag>{kindLabels[value]}</Tag>,
          },
          {
            title: t.lightColorLabel,
            key: 'color',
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
                    background: record.config.color,
                    border: '1px solid var(--oc-card-border)',
                  }}
                />
                <Typography.Text style={{ fontSize: 12, lineHeight: 1 }}>
                  {record.config.intensity}
                </Typography.Text>
              </span>
            ),
          },
          {
            title: t.lightCastShadowLabel,
            key: 'castShadow',
            width: 110,
            render: (_, record) => (record.config.castShadow ? t.enabled : t.disabled),
          },
          {
            title: t.selectProjectType,
            dataIndex: 'projectTypeId',
            width: 140,
            render: (value: string | null) =>
              value ? (projectTypeMap.get(value) ?? value) : t.globalScope,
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
                  render: (_: unknown, record: LightView) => (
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
        title={editor?.mode === 'edit' ? t.editLight : t.createLight}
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
                <Form<LightFormValues> form={form} layout="vertical" requiredMark={false}>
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
                      label={t.lightKeyLabel}
                      rules={[
                        { required: true, message: t.requiredField },
                        {
                          pattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/,
                          message: t.lightKeyLabel,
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
                    {t.lightConfigLabel}
                  </Typography.Title>
                  <div className="oc-user-editor__grid">
                    <Form.Item name="kind" label={t.lightKindLabel} rules={[{ required: true }]}>
                      <Select
                        options={(Object.keys(kindLabels) as LightKind[]).map((value) => ({
                          value,
                          label: kindLabels[value],
                        }))}
                        onChange={(value: LightKind) => applyKindDefaults(value)}
                      />
                    </Form.Item>
                    <Form.Item
                      name="color"
                      label={t.lightColorLabel}
                      getValueFromEvent={onColorChange}
                    >
                      <ColorPicker format="hex" showText />
                    </Form.Item>
                    <Form.Item name="intensity" label={t.lightIntensityLabel}>
                      <InputNumber min={0} max={50} step={0.1} style={{ width: '100%' }} />
                    </Form.Item>
                  </div>
                  <div className="oc-user-editor__grid" style={{ marginTop: 12 }}>
                    <Form.Item
                      name="castShadow"
                      label={t.lightCastShadowLabel}
                      valuePropName="checked"
                    >
                      <Switch checkedChildren={t.enabled} unCheckedChildren={t.disabled} />
                    </Form.Item>
                    {showDistance && (
                      <Form.Item
                        name="distance"
                        label={t.lightDistanceLabel}
                        tooltip={t.lightDistanceHint}
                      >
                        <InputNumber min={0.1} max={1000} step={0.5} style={{ width: '100%' }} />
                      </Form.Item>
                    )}
                    {showSpot && (
                      <Form.Item name="angle" label={t.lightAngleLabel} tooltip={t.lightSpotHint}>
                        <InputNumber
                          min={0.01}
                          max={Math.PI / 2}
                          step={0.01}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    )}
                  </div>
                  {showSpot && (
                    <div className="oc-user-editor__grid" style={{ marginTop: 12 }}>
                      <Form.Item
                        name="penumbra"
                        label={t.lightPenumbraLabel}
                        tooltip={t.lightSpotHint}
                      >
                        <InputNumber min={0} max={1} step={0.05} style={{ width: '100%' }} />
                      </Form.Item>
                    </div>
                  )}
                </Form>
              ),
            },
            {
              key: 'translations',
              label: t.translationContentTab,
              children: (
                <TranslationMatrixEditor
                  entity="light"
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
