'use client'

import type {
  AdminMessageKey,
  AssetPresetView,
  CreateAssetPresetBody,
  MaterialView,
  PaginatedData,
  PrimitiveShape,
  ProjectTypeView,
  UpdateAssetPresetBody,
} from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_PAGE_LIMIT,
  DEFAULT_PRIMITIVE_PARAMS,
  PRIMITIVE_SHAPES,
  assetGeometrySchema,
  collectAssetCategoryOptions,
  getGeometryDefinition,
  hasPermission,
} from '@snap3d/shared'
import {
  App,
  AutoComplete,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { AssetImportModal } from '@/components/asset-import-modal'
import { applyFieldErrors, parseJsonText } from '@/components/content-form-utils'
import { TranslationMatrixEditor } from '@/components/content-translation-drawer'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { useTabAction, type TabActionRegister } from '@/components/tab-action'
import { ThumbnailCell } from '@/components/thumbnail-cell'
import { ThumbnailUpload } from '@/components/thumbnail-upload'
import { ApiError, apiFetch } from '@/lib/api'

// three + @snap3d/scene 体积较大，且只读预览无需 SSR；打开弹层时才加载。
const AssetPreviewModal = dynamic(
  () => import('@/components/asset-preview').then((module) => module.AssetPreviewModal),
  { ssr: false, loading: () => null },
)

const PARAM_LABEL_KEYS: Record<string, AdminMessageKey> = {
  width: 'paramWidth',
  height: 'paramHeight',
  depth: 'paramDepth',
  radius: 'paramRadius',
  tube: 'paramTube',
  radiusTop: 'paramRadiusTop',
  radiusBottom: 'paramRadiusBottom',
  widthSegments: 'paramWidthSegments',
  heightSegments: 'paramHeightSegments',
  radialSegments: 'paramRadialSegments',
  tubularSegments: 'paramTubularSegments',
  length: 'paramLength',
  capSegments: 'paramCapSegments',
  segments: 'paramSegments',
}

const SHAPE_LABEL_KEYS: Record<PrimitiveShape, AdminMessageKey> = {
  box: 'assetShapeBox',
  wedge: 'assetShapeWedge',
  sphere: 'assetShapeSphere',
  cylinder: 'assetShapeCylinder',
  cone: 'assetShapeCone',
  torus: 'assetShapeTorus',
  plane: 'assetShapePlane',
  capsule: 'assetShapeCapsule',
  roundedBox: 'assetShapeRoundedBox',
}

interface AssetFormValues {
  key: string
  projectTypeId: string
  category: string
  kind: 'primitive' | 'composite'
  shape: PrimitiveShape
  params: Record<string, number>
  geometryJson: string
  materialId: string
  thumbnailUrl?: string | null
  triangleCount?: number | null
  tags: string[]
  isActive: boolean
  sortOrder: number
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: AssetPresetView } | null

interface AssetPresetPanelProps {
  registerTabAction?: TabActionRegister
}

const COMPOSITE_TEMPLATE = JSON.stringify(
  {
    kind: 'composite',
    nodes: [
      {
        id: 'n_root',
        name: '根节点',
        parentId: null,
        type: 'group',
        transform: {
          position: [0, 0, 0],
          rotation: [0, 0, 0, 1],
          scale: [1, 1, 1],
        },
      },
    ],
  },
  null,
  2,
)

export function AssetPresetPanel({ registerTabAction }: AssetPresetPanelProps) {
  const { message, modal } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_WRITE)
  const canReview = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_REVIEW)

  const [form] = Form.useForm<AssetFormValues>()
  const kind = Form.useWatch('kind', form) ?? 'primitive'
  const shape = (Form.useWatch('shape', form) ?? 'box') as PrimitiveShape
  const projectTypeId = Form.useWatch('projectTypeId', form)

  const [result, setResult] = useState<PaginatedData<AssetPresetView> | null>(null)
  const [projectTypes, setProjectTypes] = useState<ProjectTypeView[]>([])
  const [materials, setMaterials] = useState<MaterialView[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editor, setEditor] = useState<Editor>(null)
  const [activeTab, setActiveTab] = useState<'basic' | 'translations'>('basic')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [reviewStatus, setReviewStatus] = useState<'all' | 'pending' | 'approved' | 'rejected'>(
    'all',
  )
  const [typeFilter, setTypeFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [query, setQuery] = useState('')
  const [previewAsset, setPreviewAsset] = useState<AssetPresetView | null>(null)
  const [rejecting, setRejecting] = useState<AssetPresetView | null>(null)
  const [rejectNote, setRejectNote] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const createAction = useMemo(
    () =>
      canWrite ? (
        <Button type="primary" onClick={() => setEditor({ mode: 'create' })}>
          {t.createAsset}
        </Button>
      ) : null,
    [canWrite, t.createAsset],
  )

  useTabAction(registerTabAction, 'assets', createAction)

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
      if (categoryFilter) params.set('category', categoryFilter)
      if (reviewStatus !== 'all') params.set('reviewStatus', reviewStatus)
      params.set('locale', locale)

      setResult(
        await apiFetch<PaginatedData<AssetPresetView>>(`/v1/admin/library/assets?${params}`),
      )
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadAssetsFailed)
    } finally {
      setLoading(false)
    }
  }, [
    page,
    status,
    reviewStatus,
    typeFilter,
    categoryFilter,
    query,
    message,
    locale,
    t.loadAssetsFailed,
  ])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true

    Promise.allSettled([
      apiFetch<PaginatedData<ProjectTypeView>>(
        '/v1/admin/project-types?page=1&limit=100&status=active',
      ),
      apiFetch<PaginatedData<MaterialView>>('/v1/admin/library/materials?page=1&limit=100'),
    ]).then(([typeResult, materialResult]) => {
      if (!active) return
      if (typeResult.status === 'fulfilled') setProjectTypes(typeResult.value.items)
      if (materialResult.status === 'fulfilled') setMaterials(materialResult.value.items)
    })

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
        kind: 'primitive',
        shape: 'box',
        params: { ...DEFAULT_PRIMITIVE_PARAMS.box },
        geometryJson: COMPOSITE_TEMPLATE,
        tags: [],
        isActive: true,
        sortOrder: 0,
      })
      return
    }

    const { record } = editor
    form.setFieldsValue({
      key: record.key,
      projectTypeId: record.projectTypeId ?? '',
      category: record.category,
      kind: record.kind,
      shape: record.geometry.kind === 'primitive' ? record.geometry.shape : 'box',
      params:
        record.geometry.kind === 'primitive'
          ? record.geometry.params
          : { ...DEFAULT_PRIMITIVE_PARAMS.box },
      geometryJson: JSON.stringify(record.geometry, null, 2),
      materialId: record.materialId ?? '',
      thumbnailUrl: record.thumbnailUrl,
      triangleCount: record.triangleCount,
      tags: record.tags,
      isActive: record.isActive,
      sortOrder: record.sortOrder,
    })
  }, [editor, form])

  const projectTypeMap = useMemo(
    () => new Map(projectTypes.map((type) => [type.id, type.name])),
    [projectTypes],
  )

  const materialMap = useMemo(
    () => new Map(materials.map((material) => [material.id, material.name])),
    [materials],
  )

  const materialById = useMemo(
    () => new Map(materials.map((material) => [material.id, material])),
    [materials],
  )

  const previewMaterial = useMemo(
    () => (previewAsset?.materialId ? materialById.get(previewAsset.materialId) : undefined),
    [previewAsset, materialById],
  )

  const categoryOptions = useMemo(() => {
    const selected = projectTypes.find((type) => type.id === projectTypeId)
    return (selected?.config.assetCategories ?? []).map((category) => ({
      value: category.key,
      label: `${category.name} (${category.key})`,
    }))
  }, [projectTypes, projectTypeId])

  const filterCategoryOptions = useMemo(
    () => collectAssetCategoryOptions(projectTypes, typeFilter || null),
    [projectTypes, typeFilter],
  )

  const submit = async () => {
    let values: AssetFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    let geometry: unknown
    if (values.kind === 'primitive') {
      geometry = {
        kind: 'primitive',
        shape: values.shape,
        params: values.params,
      }
    } else {
      const parsed = parseJsonText(values.geometryJson)
      if (!parsed.ok) {
        form.setFields([{ name: 'geometryJson', errors: [parsed.message] }])
        return
      }
      geometry = parsed.value
    }

    const parsedGeometry = assetGeometrySchema.safeParse(geometry)
    if (!parsedGeometry.success) {
      const issue = parsedGeometry.error.issues[0]
      const field = values.kind === 'composite' ? 'geometryJson' : 'params'
      form.setFields([{ name: field, errors: [issue?.message ?? t.requestFailed] }])
      return
    }

    if (parsedGeometry.data.kind !== values.kind) {
      form.setFields([{ name: 'kind', errors: ['kind 必须与 geometry.kind 一致'] }])
      return
    }

    const base = {
      projectTypeId: values.projectTypeId || null,
      category: values.category.trim(),
      kind: values.kind,
      geometry: parsedGeometry.data,
      materialId: values.materialId || null,
      thumbnailUrl: values.thumbnailUrl ?? null,
      triangleCount: values.triangleCount ?? null,
      tags: values.tags ?? [],
      isActive: values.isActive,
      sortOrder: values.sortOrder ?? 0,
    }

    setSaving(true)
    try {
      if (editor?.mode === 'edit') {
        const body: UpdateAssetPresetBody = { ...base, key: values.key.trim() }
        await apiFetch(`/v1/admin/library/assets/${editor.record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        message.success(t.assetUpdated)
      } else {
        // 名称统一在「翻译内容」维护，创建时先用素材键兜底默认语言名称。
        const key = values.key.trim()
        const body: CreateAssetPresetBody = { ...base, key, name: key }
        await apiFetch('/v1/admin/library/assets', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.assetCreated)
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

  const applyReview = async (
    record: AssetPresetView,
    next: 'approved' | 'rejected',
    note?: string,
  ) => {
    if (next === 'rejected' && !note?.trim()) {
      message.error(t.assetReviewNoteRequired)
      return
    }

    setReviewing(true)
    try {
      await apiFetch(`/v1/admin/library/assets/${record.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          reviewStatus: next,
          ...(next === 'rejected' ? { reviewNote: note?.trim() } : {}),
        }),
      })
      message.success(next === 'approved' ? t.assetApprovedMessage : t.assetRejectedMessage)
      setRejecting(null)
      setRejectNote('')
      await load()
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    } finally {
      setReviewing(false)
    }
  }

  const approve = (record: AssetPresetView) => {
    modal.confirm({
      title: t.assetApproveAction,
      content: t.assetReviewApproveConfirm,
      okText: t.assetApproveAction,
      cancelText: t.cancel,
      onOk: () => applyReview(record, 'approved'),
    })
  }

  return (
    <div>
      <div className="oc-list-toolbar">
        <Input.Search
          allowClear
          placeholder={t.searchAssetsPlaceholder}
          onSearch={(value) => {
            setQuery(value)
            setPage(1)
          }}
        />
        <Select
          value={typeFilter}
          onChange={(value) => {
            setTypeFilter(value)
            if (
              categoryFilter &&
              !collectAssetCategoryOptions(projectTypes, value || null).some(
                (category) => category.key === categoryFilter,
              )
            ) {
              setCategoryFilter('')
            }
            setPage(1)
          }}
          options={[
            { value: '', label: t.allTypes },
            ...projectTypes.map((type) => ({ value: type.id, label: type.name })),
          ]}
        />
        <Select
          value={categoryFilter}
          onChange={(value) => {
            setCategoryFilter(value)
            setPage(1)
          }}
          options={[
            { value: '', label: t.allAssetCategories },
            ...filterCategoryOptions.map((category) => ({
              value: category.key,
              label: category.name,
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
            { value: 'active', label: t.enabled },
            { value: 'inactive', label: t.disabled },
          ]}
        />
        <Select
          value={reviewStatus}
          onChange={(value) => {
            setReviewStatus(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: `${t.assetReviewStatusLabel}: ${t.all}` },
            { value: 'pending', label: t.assetReviewPending },
            { value: 'approved', label: t.assetReviewApproved },
            { value: 'rejected', label: t.assetReviewRejected },
          ]}
        />
        {canWrite ? (
          <Button onClick={() => setImportOpen(true)}>{t.assetImportAction}</Button>
        ) : null}
      </div>

      <AdminTable<AssetPresetView>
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
            width: 76,
            align: 'center',
            render: (_, record) => (
              <ThumbnailCell src={record.thumbnailUrl} width={60} height={54} fit="contain" />
            ),
          },
          {
            title: t.assetNameLabel,
            dataIndex: 'name',
            width: 200,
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
          { title: t.assetCategoryLabel, dataIndex: 'category', width: 120 },
          {
            title: t.assetSourceLabel,
            dataIndex: 'isSystem',
            width: 100,
            render: (isSystem: boolean) => (
              <Tag color={isSystem ? 'default' : 'geekblue'}>
                {isSystem ? t.assetSourceSystem : t.assetSourceUser}
              </Tag>
            ),
          },
          {
            title: t.assetReviewStatusLabel,
            dataIndex: 'reviewStatus',
            width: 110,
            render: (value: AssetPresetView['reviewStatus']) => {
              const map = {
                pending: { color: 'warning', label: t.assetReviewPending },
                approved: { color: 'success', label: t.assetReviewApproved },
                rejected: { color: 'error', label: t.assetReviewRejected },
              } as const
              const item = map[value]
              return <Tag color={item.color}>{item.label}</Tag>
            },
          },
          {
            title: t.assetKindLabel,
            dataIndex: 'kind',
            width: 110,
            render: (value: 'primitive' | 'composite') => (
              <Tag color={value === 'primitive' ? 'blue' : 'purple'}>
                {value === 'primitive' ? t.assetKindPrimitive : t.assetKindComposite}
              </Tag>
            ),
          },
          {
            title: t.assetMaterialLabel,
            dataIndex: 'materialId',
            width: 140,
            render: (value: string | null) => (value ? (materialMap.get(value) ?? value) : '—'),
          },
          {
            title: t.assetMetricsLabel,
            key: 'metrics',
            width: 150,
            render: (_, record) => (
              <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                <div>
                  {t.assetMetricNodes.replace('{count}', String(record.metrics?.nodes ?? '—'))}
                </div>
                <div>
                  {t.assetMetricTriangles.replace(
                    '{count}',
                    String(record.metrics?.triangles ?? record.triangleCount ?? '—'),
                  )}
                </div>
                <div>
                  {t.assetMetricMaterials.replace(
                    '{count}',
                    String(record.metrics?.materials ?? '—'),
                  )}
                </div>
              </div>
            ),
          },
          {
            title: t.status,
            dataIndex: 'isActive',
            width: 90,
            render: (isActive: boolean) => (
              <Tag color={isActive ? 'success' : 'default'} title={t.assetUnpublishHint}>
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
          {
            title: t.actions,
            key: 'actions',
            ...FIXED_ACTIONS_COLUMN,
            render: (_: unknown, record: AssetPresetView) => (
              <Space size={0}>
                <Button type="link" size="small" onClick={() => setPreviewAsset(record)}>
                  {t.assetPreviewAction}
                </Button>
                {canWrite ? (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => setEditor({ mode: 'edit', record })}
                  >
                    {t.edit}
                  </Button>
                ) : null}
                {canReview && !record.isSystem && record.reviewStatus !== 'approved' ? (
                  <Button type="link" size="small" onClick={() => approve(record)}>
                    {t.assetApproveAction}
                  </Button>
                ) : null}
                {canReview && !record.isSystem && record.reviewStatus !== 'rejected' ? (
                  <Button
                    type="link"
                    size="small"
                    danger
                    onClick={() => {
                      setRejectNote('')
                      setRejecting(record)
                    }}
                  >
                    {t.assetRejectAction}
                  </Button>
                ) : null}
              </Space>
            ),
          },
        ]}
      />

      <Drawer
        title={editor?.mode === 'edit' ? t.editAsset : t.createAsset}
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
                <Form<AssetFormValues> form={form} layout="vertical" requiredMark={false}>
                  {editor?.mode === 'edit' ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        margin: '12px 0',
                        flexWrap: 'wrap',
                      }}
                    >
                      <Space wrap size={[4, 4]}>
                        <Tag>
                          {t.assetMetricNodes.replace(
                            '{count}',
                            String(editor.record.metrics?.nodes ?? '—'),
                          )}
                        </Tag>
                        <Tag>
                          {t.assetMetricTriangles.replace(
                            '{count}',
                            String(
                              editor.record.metrics?.triangles ??
                                editor.record.triangleCount ??
                                '—',
                            ),
                          )}
                        </Tag>
                        <Tag>
                          {t.assetMetricMaterials.replace(
                            '{count}',
                            String(editor.record.metrics?.materials ?? '—'),
                          )}
                        </Tag>
                      </Space>
                      <Button size="small" onClick={() => setPreviewAsset(editor.record)}>
                        {t.assetPreviewAction}
                      </Button>
                    </div>
                  ) : null}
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
                      label={t.assetKeyLabel}
                      rules={[
                        { required: true, message: t.requiredField },
                        { pattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/, message: t.assetKeyLabel },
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
                    <Form.Item
                      name="category"
                      label={t.assetCategoryLabel}
                      rules={[{ required: true, message: t.requiredField }]}
                    >
                      <AutoComplete options={categoryOptions} placeholder={t.assetCategoryLabel} />
                    </Form.Item>
                    <Form.Item name="materialId" label={t.assetMaterialLabel}>
                      <Select
                        allowClear
                        options={materials.map((material) => ({
                          value: material.id,
                          label: `${material.name} (${material.key})`,
                        }))}
                      />
                    </Form.Item>
                    <Form.Item name="triangleCount" label={t.assetTriangleLabel}>
                      <InputNumber min={0} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="tags" label={t.assetTagsLabel}>
                      <Select mode="tags" tokenSeparators={[',']} />
                    </Form.Item>
                    <Form.Item name="sortOrder" label={t.assetSortLabel}>
                      <InputNumber min={0} max={9999} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item
                      name="kind"
                      label={t.assetKindLabel}
                      style={{ gridColumn: '1 / -1' }}
                    >
                      <Select
                        options={[
                          { value: 'primitive', label: t.assetKindPrimitive },
                          { value: 'composite', label: t.assetKindComposite },
                        ]}
                      />
                    </Form.Item>
                  </div>

                  {kind === 'primitive' ? (
                    <>
                      <Form.Item name="shape" label={t.assetShapeLabel}>
                        <Select
                          options={PRIMITIVE_SHAPES.map((value) => ({
                            value,
                            label: t[SHAPE_LABEL_KEYS[value]],
                          }))}
                          onChange={(value: PrimitiveShape) => {
                            form.setFieldValue('shape', value)
                            form.setFieldValue('params', { ...DEFAULT_PRIMITIVE_PARAMS[value] })
                          }}
                        />
                      </Form.Item>

                      <div className="oc-user-editor__grid">
                        {(getGeometryDefinition(shape)?.params ?? []).map((param) => (
                          <Form.Item
                            key={param.key}
                            name={['params', param.key]}
                            label={
                              PARAM_LABEL_KEYS[param.key]
                                ? t[PARAM_LABEL_KEYS[param.key] as AdminMessageKey]
                                : param.label
                            }
                            rules={[{ required: param.required, message: t.requiredField }]}
                          >
                            <InputNumber
                              min={param.min}
                              max={param.max}
                              step={param.step}
                              precision={param.integer ? 0 : undefined}
                              style={{ width: '100%' }}
                            />
                          </Form.Item>
                        ))}
                      </div>
                    </>
                  ) : (
                    <Form.Item
                      name="geometryJson"
                      label={t.assetGeometryJsonLabel}
                      tooltip={t.assetGeometryJsonHint}
                      rules={[{ required: true, message: t.requiredField }]}
                    >
                      <Input.TextArea rows={12} spellCheck={false} className="oc-json-textarea" />
                    </Form.Item>
                  )}
                </Form>
              ),
            },
            {
              key: 'translations',
              label: t.translationContentTab,
              children: (
                <TranslationMatrixEditor
                  entity="asset_preset"
                  entityId={editor?.mode === 'edit' ? editor.record.id : null}
                  canWrite={canWrite}
                />
              ),
            },
          ]}
        />
      </Drawer>

      {previewAsset ? (
        <AssetPreviewModal
          asset={previewAsset}
          material={previewMaterial}
          onClose={() => setPreviewAsset(null)}
        />
      ) : null}

      <AssetImportModal
        open={importOpen}
        materials={materials}
        onClose={() => setImportOpen(false)}
        onImported={() => void load()}
      />

      <Modal
        open={rejecting !== null}
        title={t.assetReviewRejectTitle}
        okText={t.assetRejectAction}
        cancelText={t.cancel}
        okButtonProps={{ danger: true, disabled: !rejectNote.trim() }}
        confirmLoading={reviewing}
        onCancel={() => setRejecting(null)}
        onOk={() => {
          if (!rejecting) return
          void applyReview(rejecting, 'rejected', rejectNote)
        }}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          {t.assetReviewNotePlaceholder}
        </Typography.Paragraph>
        <Input.TextArea
          rows={4}
          maxLength={500}
          showCount
          value={rejectNote}
          status={rejectNote.trim() ? undefined : 'error'}
          placeholder={t.assetReviewNoteLabel}
          onChange={(event) => setRejectNote(event.target.value)}
        />
        {!rejectNote.trim() ? (
          <Typography.Text type="danger" style={{ fontSize: 12 }}>
            {t.assetReviewNoteRequired}
          </Typography.Text>
        ) : null}
      </Modal>
    </div>
  )
}
