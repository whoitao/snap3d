'use client'

import type {
  AssetModelUploadResult,
  AssetModelView,
  MaterialView,
  PaginatedData,
  ProjectTypeView,
  UpdateAssetModelBody,
} from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_PAGE_LIMIT,
  MODEL_MAX_TRIANGLES,
  MODEL_UPLOAD_MAX_BYTES,
  hasPermission,
} from '@snap3d/shared'
import { QuestionCircleOutlined, UploadOutlined } from '@ant-design/icons'
import {
  App,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { useAdminPreferences } from '@/components/preferences-provider'
import { useTabAction, type TabActionRegister } from '@/components/tab-action'
import { ThumbnailCell } from '@/components/thumbnail-cell'
import { ApiError, apiFetch } from '@/lib/api'

interface AssetModelFormValues {
  key: string
  name: string
  category: string
  projectTypeId?: string
  materialId?: string
  license?: string
  licenseUrl?: string
  vendor?: string
  isActive: boolean
  createDraft: boolean
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: AssetModelView } | null

interface AssetModelPanelProps {
  registerTabAction?: TabActionRegister
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(2)} MB`
}

export function AssetModelPanel({ registerTabAction }: AssetModelPanelProps) {
  const { message } = App.useApp()
  const { messages: t } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_WRITE)

  const [form] = Form.useForm<AssetModelFormValues>()
  const [result, setResult] = useState<PaginatedData<AssetModelView> | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editor, setEditor] = useState<Editor>(null)
  const [file, setFile] = useState<File | null>(null)
  const [generatingId, setGeneratingId] = useState<string | null>(null)
  const [projectTypes, setProjectTypes] = useState<ProjectTypeView[]>([])
  const [materials, setMaterials] = useState<MaterialView[]>([])
  const [page, setPage] = useState(1)
  const [format, setFormat] = useState<'all' | 'glb' | 'gltf' | 'obj' | 'stl'>('all')
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [query, setQuery] = useState('')

  const openCreate = useCallback(() => {
    setEditor({ mode: 'create' })
    setFile(null)
    form.resetFields()
    form.setFieldsValue({
      key: '',
      name: '',
      category: 'model',
      isActive: true,
      createDraft: true,
    })
  }, [form])

  const uploadAction = useMemo(
    () =>
      canWrite ? (
        <Button type="primary" onClick={openCreate}>
          {t.assetModelUpload}
        </Button>
      ) : null,
    [canWrite, openCreate, t.assetModelUpload],
  )

  useTabAction(registerTabAction, 'models', uploadAction)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(DEFAULT_PAGE_LIMIT),
        format,
        status,
      })
      if (query.trim()) params.set('q', query.trim())

      setResult(await apiFetch<PaginatedData<AssetModelView>>(`/v1/admin/asset-models?${params}`))
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.assetModelLoadFailed)
    } finally {
      setLoading(false)
    }
  }, [page, format, status, query, message, t.assetModelLoadFailed])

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

  const openEdit = useCallback(
    (record: AssetModelView) => {
      setEditor({ mode: 'edit', record })
      setFile(null)
      form.setFieldsValue({
        key: record.key,
        name: record.name,
        license: record.license ?? undefined,
        licenseUrl: record.licenseUrl ?? undefined,
        vendor: record.vendor ?? undefined,
        isActive: record.isActive,
        createDraft: false,
      })
    },
    [form],
  )

  const submit = useCallback(async () => {
    const values = await form.validateFields()
    setSaving(true)
    try {
      if (editor?.mode === 'create') {
        if (!file) {
          message.error(t.assetModelFileRequired)
          return
        }
        const body = new FormData()
        body.append('file', file, file.name)
        body.append('key', values.key.trim())
        body.append('name', values.name.trim())
        body.append('category', values.category.trim() || 'model')
        if (values.projectTypeId) body.append('projectTypeId', values.projectTypeId)
        if (values.materialId) body.append('materialId', values.materialId)
        if (values.license?.trim()) body.append('license', values.license.trim())
        if (values.licenseUrl?.trim()) body.append('licenseUrl', values.licenseUrl.trim())
        if (values.vendor?.trim()) body.append('vendor', values.vendor.trim())
        body.append('isActive', String(values.isActive))
        body.append('createDraft', String(values.createDraft))

        const created = await apiFetch<AssetModelUploadResult>('/v1/admin/asset-models', {
          method: 'POST',
          body,
        })
        message.success(
          created.draftAsset
            ? t.assetModelUploadWithDraft.replace('{key}', created.draftAsset.key)
            : t.assetModelUploadSuccess,
        )
      } else if (editor?.mode === 'edit') {
        const patch: UpdateAssetModelBody = {
          key: values.key.trim(),
          name: values.name.trim(),
          license: values.license?.trim() || null,
          licenseUrl: values.licenseUrl?.trim() || null,
          vendor: values.vendor?.trim() || null,
          isActive: values.isActive,
        }
        await apiFetch<AssetModelView>(`/v1/admin/asset-models/${editor.record.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        })
        message.success(t.assetModelUpdateSuccess)
      }
      setEditor(null)
      setFile(null)
      await load()
    } catch (caught) {
      if (caught instanceof ApiError) message.error(caught.message)
      else message.error(t.assetModelSaveFailed)
    } finally {
      setSaving(false)
    }
  }, [editor, file, form, load, message, t])

  const generateThumbnail = useCallback(
    async (record: AssetModelView) => {
      setGeneratingId(record.id)
      try {
        const { renderAssetModelThumbnail } = await import('@/lib/model-thumbnail')
        const blob = await renderAssetModelThumbnail(record)
        const body = new FormData()
        body.append('file', new File([blob], `${record.key}.webp`, { type: 'image/webp' }))
        const uploaded = await apiFetch<{ path: string }>('/v1/admin/uploads/thumbnail', {
          method: 'POST',
          body,
        })
        const updated = await apiFetch<AssetModelView>(`/v1/admin/asset-models/${record.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ thumbnailUrl: uploaded.path }),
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
        console.error('[snap3d-admin] asset model thumbnail failed', caught)
        message.error(caught instanceof ApiError ? caught.message : t.assetModelThumbnailFailed)
      } finally {
        setGeneratingId(null)
      }
    },
    [message, t],
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="oc-list-toolbar">
        <Input.Search
          allowClear
          placeholder={t.assetModelSearchPlaceholder}
          onSearch={(value) => {
            setQuery(value)
            setPage(1)
          }}
        />
        <Select
          value={format}
          onChange={(value) => {
            setFormat(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: `${t.modelFormatLabel}: ${t.all}` },
            { value: 'glb', label: 'GLB' },
            { value: 'gltf', label: 'glTF' },
            { value: 'obj', label: 'OBJ' },
            { value: 'stl', label: 'STL' },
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

      <AdminTable<AssetModelView>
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
            width: 90,
            align: 'center',
            render: (_, record) => (
              <ThumbnailCell src={record.thumbnailUrl} width={64} height={48} fit="contain" />
            ),
          },
          {
            title: t.assetNameLabel,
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
            title: t.modelFormatLabel,
            dataIndex: 'format',
            width: 90,
            render: (value: string) => <Tag>{value.toUpperCase()}</Tag>,
          },
          {
            title: t.modelSizeLabel,
            dataIndex: 'bytes',
            width: 100,
            render: (value: number) => formatBytes(value),
          },
          {
            title: t.modelTrianglesLabel,
            dataIndex: 'triangleCount',
            width: 100,
            render: (value: number) => value.toLocaleString(),
          },
          {
            title: <span style={{ whiteSpace: 'nowrap' }}>{t.assetModelMeshCountLabel}</span>,
            dataIndex: 'meshCount',
            width: 96,
            align: 'right',
          },
          {
            title: t.assetModelLicenseLabel,
            dataIndex: 'license',
            width: 140,
            render: (value: string | null) => value || '—',
          },
          {
            title: t.status,
            dataIndex: 'isActive',
            width: 90,
            render: (value: boolean) => (
              <Tag color={value ? 'success' : 'default'}>{value ? t.enabled : t.disabled}</Tag>
            ),
          },
          {
            title: t.actions,
            key: 'actions',
            width: 220,
            fixed: 'right' as const,
            render: (_, record) =>
              canWrite ? (
                <Space size={4}>
                  <Button size="small" onClick={() => openEdit(record)}>
                    {t.edit}
                  </Button>
                  <Button
                    size="small"
                    loading={generatingId === record.id}
                    onClick={() => void generateThumbnail(record)}
                  >
                    {t.assetModelGenerateThumbnail}
                  </Button>
                </Space>
              ) : null,
          },
        ]}
      />

      <Drawer
        title={editor?.mode === 'edit' ? t.assetModelEditTitle : t.assetModelUpload}
        open={editor !== null}
        size={1000}
        styles={{ body: { paddingTop: 0, paddingBottom: 0 } }}
        destroyOnHidden
        onClose={() => {
          setEditor(null)
          setFile(null)
        }}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button
              onClick={() => {
                setEditor(null)
                setFile(null)
              }}
            >
              {t.cancel}
            </Button>
            <Button type="primary" loading={saving} onClick={() => void submit()}>
              {t.save}
            </Button>
          </div>
        }
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          <div className="oc-user-editor__grid">
            {editor?.mode === 'create' ? (
              <Form.Item
                name="file"
                label={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {t.modelFileLabel}
                    <Tooltip
                      title={t.assetModelFileHint
                        .replace('{mb}', String(MODEL_UPLOAD_MAX_BYTES / (1024 * 1024)))
                        .replace('{triangles}', MODEL_MAX_TRIANGLES.toLocaleString())}
                    >
                      <QuestionCircleOutlined
                        style={{ color: 'var(--oc-text-secondary)', fontSize: 12 }}
                      />
                    </Tooltip>
                  </span>
                }
              >
                <Upload
                  maxCount={1}
                  accept=".glb,.gltf,.obj,.stl"
                  beforeUpload={(next) => {
                    setFile(next)
                    return false
                  }}
                  onRemove={() => {
                    setFile(null)
                    return true
                  }}
                  fileList={file ? [{ uid: 'model', name: file.name, status: 'done' }] : []}
                >
                  <Button icon={<UploadOutlined />}>{t.assetModelChooseFile}</Button>
                </Upload>
              </Form.Item>
            ) : null}
            <Form.Item
              name="key"
              label={t.assetKeyLabel}
              rules={[{ required: true, message: t.assetModelKeyRequired }]}
            >
              <Input placeholder="industrial.bearing.6205" />
            </Form.Item>
            <Form.Item
              name="name"
              label={t.assetNameLabel}
              rules={[{ required: true, message: t.assetModelNameRequired }]}
            >
              <Input />
            </Form.Item>
            {editor?.mode === 'create' ? (
              <>
                <Form.Item name="category" label={t.assetCategoryLabel}>
                  <Input placeholder="model" />
                </Form.Item>
                <Form.Item name="projectTypeId" label={t.selectProjectType}>
                  <Select
                    allowClear
                    options={projectTypes.map((item) => ({ value: item.id, label: item.name }))}
                  />
                </Form.Item>
                <Form.Item name="materialId" label={t.assetMaterialLabel}>
                  <Select
                    allowClear
                    options={materials.map((item) => ({ value: item.id, label: item.name }))}
                  />
                </Form.Item>
                <Form.Item name="vendor" label={t.assetModelVendorLabel}>
                  <Input />
                </Form.Item>
                <Form.Item name="license" label={t.assetModelLicenseLabel}>
                  <Input />
                </Form.Item>
                <Form.Item name="licenseUrl" label={t.assetModelLicenseUrlLabel}>
                  <Input />
                </Form.Item>
                <Form.Item
                  name="createDraft"
                  label={t.assetModelCreateDraftLabel}
                  valuePropName="checked"
                >
                  <Switch />
                </Form.Item>
              </>
            ) : null}
            <Form.Item name="isActive" valuePropName="checked">
              <Checkbox>{t.enabled}</Checkbox>
            </Form.Item>
          </div>
        </Form>
      </Drawer>
    </div>
  )
}
