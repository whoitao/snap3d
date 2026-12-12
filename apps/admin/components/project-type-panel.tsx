'use client'

import type {
  CreateProjectTypeBody,
  EnvironmentView,
  MaterialView,
  PaginatedData,
  ProjectTypeConfig,
  ProjectTypeView,
  UpdateProjectTypeBody,
} from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_PAGE_LIMIT,
  DEFAULT_PROJECT_TYPE_CONFIG,
  hasPermission,
  projectTypeConfigSchema,
  projectTypeDefaultSceneSchema,
} from '@snap3d/shared'
import {
  App,
  Button,
  Card,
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
import { applyFieldErrors, parseJsonText } from '@/components/content-form-utils'
import { ContentTranslationDrawer } from '@/components/content-translation-drawer'
import { usePageActions } from '@/components/page-header'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { ThumbnailUpload } from '@/components/thumbnail-upload'
import { ApiError, apiFetch } from '@/lib/api'
import { storageUrl } from '@/lib/storage'

interface ProjectTypeFormValues {
  code: string
  name: string
  description?: string
  unit: 'm' | 'cm' | 'mm'
  displayUnit: 'm' | 'cm' | 'mm'
  gridSize: number
  config: ProjectTypeConfig
  defaultSceneJson: string
  coverUrl?: string | null
  isActive: boolean
  sortOrder: number
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: ProjectTypeView } | null

export function ProjectTypePanel() {
  const { message } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.PROJECT_TYPES_WRITE)

  const [form] = Form.useForm<ProjectTypeFormValues>()
  const [result, setResult] = useState<PaginatedData<ProjectTypeView> | null>(null)
  const [materials, setMaterials] = useState<MaterialView[]>([])
  const [environments, setEnvironments] = useState<EnvironmentView[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editor, setEditor] = useState<Editor>(null)
  const [translating, setTranslating] = useState<ProjectTypeView | null>(null)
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
      params.set('locale', locale)

      setResult(await apiFetch<PaginatedData<ProjectTypeView>>(`/v1/admin/project-types?${params}`))
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadProjectTypesFailed)
    } finally {
      setLoading(false)
    }
  }, [page, status, query, message, locale, t.loadProjectTypesFailed])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true

    Promise.allSettled([
      apiFetch<PaginatedData<MaterialView>>('/v1/admin/library/materials?page=1&limit=100'),
      apiFetch<PaginatedData<EnvironmentView>>('/v1/admin/library/environments?page=1&limit=100'),
    ]).then(([materialResult, environmentResult]) => {
      if (!active) return
      if (materialResult.status === 'fulfilled') setMaterials(materialResult.value.items)
      if (environmentResult.status === 'fulfilled') setEnvironments(environmentResult.value.items)
    })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!editor) return

    form.resetFields()

    if (editor.mode === 'create') {
      form.setFieldsValue({
        unit: 'm',
        displayUnit: 'm',
        gridSize: 0.1,
        config: structuredClone(DEFAULT_PROJECT_TYPE_CONFIG),
        defaultSceneJson: '{\n  "schemaVersion": 1,\n  "nodes": []\n}',
        isActive: true,
        sortOrder: 0,
      })
      return
    }

    const { record } = editor
    form.setFieldsValue({
      code: record.code,
      name: record.name,
      description: record.description ?? undefined,
      unit: record.unit,
      displayUnit: record.displayUnit,
      gridSize: record.gridSize,
      config: record.config,
      defaultSceneJson: JSON.stringify(record.defaultScene, null, 2),
      coverUrl: record.coverUrl,
      isActive: record.isActive,
      sortOrder: record.sortOrder,
    })
  }, [editor, form])

  const materialOptions = useMemo(
    () =>
      materials
        .filter((material) => material.key)
        .map((material) => ({
          value: material.key,
          label: `${material.name} (${material.key})`,
        })),
    [materials],
  )

  const environmentOptions = useMemo(
    () =>
      environments.map((environment) => ({
        value: environment.key,
        label: `${environment.name} (${environment.key})`,
      })),
    [environments],
  )

  const headerActions = useMemo(
    () =>
      canWrite ? (
        <Button type="primary" onClick={() => setEditor({ mode: 'create' })}>
          {t.createProjectType}
        </Button>
      ) : null,
    [canWrite, t.createProjectType],
  )

  usePageActions(headerActions)

  const submit = async () => {
    let values: ProjectTypeFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    const config = projectTypeConfigSchema.safeParse(values.config)
    if (!config.success) {
      const issue = config.error.issues[0]
      applyFieldErrors(form, {
        [['config', ...(issue?.path ?? [])].join('.')]: issue?.message ?? t.requestFailed,
      })
      return
    }

    const sceneJson = parseJsonText(values.defaultSceneJson)
    if (!sceneJson.ok) {
      form.setFields([{ name: 'defaultSceneJson', errors: [sceneJson.message] }])
      return
    }
    const scene = projectTypeDefaultSceneSchema.safeParse(sceneJson.value)
    if (!scene.success) {
      const issue = scene.error.issues[0]
      form.setFields([{ name: 'defaultSceneJson', errors: [issue?.message ?? t.invalidJson] }])
      return
    }

    const base = {
      name: values.name.trim(),
      description: values.description?.trim() || null,
      unit: values.unit,
      displayUnit: values.displayUnit,
      gridSize: values.gridSize,
      config: config.data,
      defaultScene: scene.data,
      coverUrl: values.coverUrl ?? null,
      isActive: values.isActive,
      sortOrder: values.sortOrder ?? 0,
    }

    setSaving(true)
    try {
      if (editor?.mode === 'edit') {
        const body: UpdateProjectTypeBody = base
        await apiFetch(`/v1/admin/project-types/${editor.record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        message.success(t.projectTypeUpdated)
      } else {
        const body: CreateProjectTypeBody = { ...base, code: values.code.trim() }
        await apiFetch('/v1/admin/project-types', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.projectTypeCreated)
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
          placeholder={t.searchProjectTypesPlaceholder}
          onSearch={(value) => {
            setQuery(value)
            setPage(1)
          }}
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

      <AdminTable<ProjectTypeView>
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
            title: t.projectTypeCoverLabel,
            dataIndex: 'coverUrl',
            width: 96,
            render: (value: string | null) => {
              const url = storageUrl(value)
              return url ? (
                <img
                  src={url}
                  alt=""
                  style={{
                    width: 64,
                    height: 40,
                    objectFit: 'cover',
                    borderRadius: 4,
                    border: '1px solid var(--oc-card-border)',
                  }}
                />
              ) : (
                <Typography.Text type="secondary">—</Typography.Text>
              )
            },
          },
          {
            title: t.projectTypeNameLabel,
            dataIndex: 'name',
            width: 180,
            render: (name: string, record) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text strong>{name}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.code}
                </Typography.Text>
              </Space>
            ),
          },
          {
            title: t.projectTypeDescriptionLabel,
            dataIndex: 'description',
            render: (value: string | null) => value || '—',
          },
          {
            title: t.projectTypeUnitLabel,
            key: 'unit',
            width: 130,
            render: (_, record) => `${record.unit} / ${record.displayUnit}`,
          },
          {
            title: t.projectTypeGridLabel,
            dataIndex: 'gridSize',
            width: 110,
          },
          {
            title: t.projectTypeCategoriesLabel,
            key: 'categories',
            width: 120,
            render: (_, record) => record.config.assetCategories.length,
          },
          {
            title: t.projectTypeMaterialKeysLabel,
            key: 'materials',
            width: 120,
            render: (_, record) =>
              record.config.materialKeys.length === 0
                ? t.allTypes
                : record.config.materialKeys.length,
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
            title: t.projectTypeSortLabel,
            dataIndex: 'sortOrder',
            width: 80,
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
                  render: (_: unknown, record: ProjectTypeView) => (
                    <Space size={0}>
                      <Button
                        type="link"
                        size="small"
                        onClick={() => setEditor({ mode: 'edit', record })}
                      >
                        {t.edit}
                      </Button>
                      <Button type="link" size="small" onClick={() => setTranslating(record)}>
                        {t.translateAction}
                      </Button>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Drawer
        title={editor?.mode === 'edit' ? t.editProjectType : t.createProjectType}
        open={editor !== null}
        size={920}
        styles={{ body: { paddingTop: 0, paddingBottom: 0 } }}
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
        <Form<ProjectTypeFormValues> form={form} layout="vertical" requiredMark={false}>
          <div className="oc-user-editor__grid">
            <Form.Item
              name="code"
              label={t.projectTypeCodeLabel}
              tooltip={t.projectTypeCodeHint}
              rules={[
                { required: true, message: t.requiredField },
                { pattern: /^[a-z][a-z0-9_-]{1,39}$/, message: t.projectTypeCodeHint },
              ]}
            >
              <Input disabled={editor?.mode === 'edit'} maxLength={40} />
            </Form.Item>
            <Form.Item
              name="name"
              label={t.projectTypeNameLabel}
              rules={[{ required: true, message: t.requiredField }]}
            >
              <Input maxLength={80} />
            </Form.Item>
          </div>

          <Form.Item name="description" label={t.projectTypeDescriptionLabel}>
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>

          <div className="oc-user-editor__grid">
            <Form.Item name="unit" label={t.projectTypeUnitLabel}>
              <Select
                options={[
                  { value: 'm', label: 'm' },
                  { value: 'cm', label: 'cm' },
                  { value: 'mm', label: 'mm' },
                ]}
              />
            </Form.Item>
            <Form.Item name="displayUnit" label={t.projectTypeDisplayUnitLabel}>
              <Select
                options={[
                  { value: 'm', label: 'm' },
                  { value: 'cm', label: 'cm' },
                  { value: 'mm', label: 'mm' },
                ]}
              />
            </Form.Item>
            <Form.Item
              name="gridSize"
              label={t.projectTypeGridLabel}
              rules={[{ required: true, message: t.requiredField }]}
            >
              <InputNumber min={0.0001} step={0.01} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="sortOrder" label={t.projectTypeSortLabel}>
              <InputNumber min={0} max={9999} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="isActive" label={t.status} valuePropName="checked">
              <Switch checkedChildren={t.enabled} unCheckedChildren={t.disabled} />
            </Form.Item>
          </div>

          <Form.Item name="coverUrl" label={t.projectTypeCoverLabel}>
            <ThumbnailUpload />
          </Form.Item>

          <Card size="small" title={t.projectTypeCategoriesLabel} style={{ marginBottom: 16 }}>
            <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
              {t.projectTypeCategoriesHint}
            </Typography.Paragraph>
            <Form.List name={['config', 'assetCategories']}>
              {(fields, { add, remove }) => (
                <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                  {fields.map((field) => (
                    <Space key={field.key} align="baseline" wrap>
                      <Form.Item
                        name={[field.name, 'key']}
                        rules={[
                          { required: true, message: t.requiredField },
                          {
                            pattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/,
                            message: t.projectTypeCodeHint,
                          },
                        ]}
                        style={{ marginBottom: 0 }}
                      >
                        <Input placeholder={t.projectTypeCategoryKeyLabel} style={{ width: 180 }} />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'name']}
                        rules={[{ required: true, message: t.requiredField }]}
                        style={{ marginBottom: 0 }}
                      >
                        <Input
                          placeholder={t.projectTypeCategoryNameLabel}
                          style={{ width: 220 }}
                        />
                      </Form.Item>
                      <Button type="text" danger onClick={() => remove(field.name)}>
                        {t.remove}
                      </Button>
                    </Space>
                  ))}
                  {fields.length === 0 && (
                    <Typography.Text type="secondary">{t.categoryEmptyHint}</Typography.Text>
                  )}
                  <Button onClick={() => add({ key: '', name: '' })}>{t.addCategory}</Button>
                </Space>
              )}
            </Form.List>
          </Card>

          <div className="oc-user-editor__grid">
            <Form.Item
              name={['config', 'materialKeys']}
              label={t.projectTypeMaterialKeysLabel}
              tooltip={t.projectTypeMaterialKeysHint}
            >
              <Select
                mode="multiple"
                allowClear
                placeholder={t.selectMaterialsPlaceholder}
                options={materialOptions}
                optionFilterProp="label"
              />
            </Form.Item>
            <Form.Item
              name={['config', 'environmentKeys']}
              label={t.projectTypeEnvironmentKeysLabel}
            >
              <Select
                mode="multiple"
                allowClear
                placeholder={t.selectEnvironmentsPlaceholder}
                options={environmentOptions}
                optionFilterProp="label"
              />
            </Form.Item>
          </div>

          <Card size="small" title={t.projectTypeDefaultCameraLabel} style={{ marginBottom: 16 }}>
            <div className="oc-user-editor__grid">
              <VectorField
                label={t.projectTypeCameraPositionLabel}
                name={['config', 'defaultCamera', 'position']}
              />
              <VectorField
                label={t.projectTypeCameraTargetLabel}
                name={['config', 'defaultCamera', 'target']}
              />
              <Form.Item
                name={['config', 'defaultCamera', 'fov']}
                label={t.projectTypeCameraFovLabel}
              >
                <InputNumber min={10} max={120} style={{ width: '100%' }} />
              </Form.Item>
            </div>
          </Card>

          <Card size="small" title={t.projectTypeExportDefaultsLabel} style={{ marginBottom: 16 }}>
            <div className="oc-user-editor__grid">
              <Form.Item
                name={['config', 'exportDefaults', 'format']}
                label={t.projectTypeExportFormatLabel}
              >
                <Select
                  options={['glb', 'gltf', 'obj', 'stl'].map((value) => ({ value, label: value }))}
                />
              </Form.Item>
              <Form.Item
                name={['config', 'exportDefaults', 'unitScale']}
                label={t.projectTypeExportScaleLabel}
              >
                <InputNumber min={0.0001} step={0.01} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                name={['config', 'exportDefaults', 'includeLights']}
                label={t.projectTypeExportLightsLabel}
                valuePropName="checked"
              >
                <Switch />
              </Form.Item>
              <Form.Item
                name={['config', 'exportDefaults', 'includeCameras']}
                label={t.projectTypeExportCamerasLabel}
                valuePropName="checked"
              >
                <Switch />
              </Form.Item>
            </div>
          </Card>

          <Card size="small" title={t.projectTypeSceneLimitsLabel} style={{ marginBottom: 16 }}>
            <div className="oc-user-editor__grid">
              <Form.Item
                name={['config', 'sceneLimits', 'maxNodes']}
                label={t.projectTypeMaxNodesLabel}
              >
                <InputNumber min={1} max={1000} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                name={['config', 'sceneLimits', 'maxTriangles']}
                label={t.projectTypeMaxTrianglesLabel}
              >
                <InputNumber min={1000} max={300000} step={1000} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                name={['config', 'sceneLimits', 'maxShadowLights']}
                label={t.projectTypeMaxShadowLightsLabel}
              >
                <InputNumber min={0} max={8} style={{ width: '100%' }} />
              </Form.Item>
            </div>
          </Card>

          <Form.Item
            name="defaultSceneJson"
            label={t.projectTypeDefaultSceneLabel}
            tooltip={t.projectTypeDefaultSceneHint}
          >
            <Input.TextArea rows={5} spellCheck={false} className="oc-json-textarea" />
          </Form.Item>
        </Form>
      </Drawer>

      <ContentTranslationDrawer
        open={translating !== null}
        entity="project_type"
        entityId={translating?.id ?? null}
        entityLabel={translating?.name ?? ''}
        canWrite={canWrite}
        onClose={() => setTranslating(null)}
      />
    </div>
  )
}

function VectorField({ name, label }: { name: (string | number)[]; label: string }) {
  return (
    <Form.Item label={label}>
      <Space.Compact>
        {[0, 1, 2].map((index) => (
          <Form.Item key={index} name={[...name, index]} noStyle>
            <InputNumber style={{ width: 86 }} step={0.1} />
          </Form.Item>
        ))}
      </Space.Compact>
    </Form.Item>
  )
}
