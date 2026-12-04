'use client'

import type {
  AdminMessageKey,
  AssetManifestImportResult,
  MaterialView,
  UploadResult,
} from '@snap3d/shared'
import { assetManifestEntrySchema } from '@snap3d/shared'
import { Alert, App, Button, Modal, Progress, Space, Tag, Typography } from 'antd'
import { useRef, useState } from 'react'

import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'

interface PendingManifest {
  file: string
  key?: string
  raw: unknown
  error?: string
}

interface AssetImportModalProps {
  open: boolean
  materials: MaterialView[]
  onClose: () => void
  onImported: () => void
}

const ACTION_LABEL_KEYS: Record<
  AssetManifestImportResult['results'][number]['action'],
  AdminMessageKey
> = {
  create: 'assetImportCreate',
  update: 'assetImportUpdate',
  unchanged: 'assetImportUnchanged',
  error: 'assetImportError',
}

const ACTION_COLORS = {
  create: 'success',
  update: 'processing',
  unchanged: 'default',
  error: 'error',
} as const

/** C4：后台批量导入首期内容包，复用 API 的 dry-run/apply 与浏览器侧缩略图。 */
export function AssetImportModal({ open, materials, onClose, onImported }: AssetImportModalProps) {
  const { message, modal } = App.useApp()
  const { messages: t } = useAdminPreferences()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  const [items, setItems] = useState<PendingManifest[]>([])
  const [result, setResult] = useState<AssetManifestImportResult | null>(null)
  const [busy, setBusy] = useState<'preview' | 'apply' | 'thumbnails' | null>(null)
  const [thumbProgress, setThumbProgress] = useState({ done: 0, total: 0, failed: 0 })

  const fill = (template: string, values: object) =>
    template.replace(/\{(\w+)\}/g, (match, key: string) =>
      key in values ? String((values as Record<string, unknown>)[key]) : match,
    )

  const readFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []).filter((file) => file.name.endsWith('.json'))
    if (files.length === 0) {
      message.warning(t.assetImportNoFiles)
      return
    }

    const next: PendingManifest[] = []
    for (const file of files) {
      try {
        const raw: unknown = JSON.parse(await file.text())
        const parsed = assetManifestEntrySchema.safeParse(raw)
        next.push(
          parsed.success
            ? { file: file.name, key: parsed.data.key, raw }
            : {
                file: file.name,
                raw,
                error: parsed.error.issues
                  .slice(0, 3)
                  .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
                  .join('; '),
              },
        )
      } catch (error) {
        next.push({ file: file.name, raw: null, error: (error as Error).message })
      }
    }

    setItems(next)
    setResult(null)
    setThumbProgress({ done: 0, total: 0, failed: 0 })
    if (next.some((item) => item.error)) message.warning(t.assetImportParseFailed)
  }

  const runPreview = async () => {
    const valid = items.filter((item) => !item.error)
    if (valid.length === 0) {
      message.warning(t.assetImportNoFiles)
      return
    }
    if (valid.length !== items.length) {
      message.error(t.assetImportParseFailed)
      return
    }

    setBusy('preview')
    try {
      const preview = await apiFetch<AssetManifestImportResult>(
        '/v1/admin/library/assets/import-manifests',
        {
          method: 'POST',
          body: JSON.stringify({ manifests: valid.map((item) => item.raw), dryRun: true }),
        },
      )
      setResult(preview)
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    } finally {
      setBusy(null)
    }
  }

  const apply = () => {
    if (!result || result.summary.error > 0) return
    modal.confirm({
      title: t.assetImportApply,
      content: t.assetImportApplyConfirm,
      okText: t.assetImportApply,
      cancelText: t.cancel,
      onOk: async () => {
        setBusy('apply')
        try {
          const applied = await apiFetch<AssetManifestImportResult>(
            '/v1/admin/library/assets/import-manifests',
            {
              method: 'POST',
              body: JSON.stringify({
                manifests: items.filter((item) => !item.error).map((item) => item.raw),
                dryRun: false,
              }),
            },
          )
          setResult(applied)
          if (applied.applied && applied.summary.create + applied.summary.update > 0) {
            message.success(
              fill(t.assetImportApplied, {
                count: applied.summary.create + applied.summary.update,
              }),
            )
            onImported()
          } else {
            message.warning(t.assetImportNothing)
          }
        } catch (caught) {
          message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
        } finally {
          setBusy(null)
        }
      },
    })
  }

  const generateThumbnails = async () => {
    const changedKeys = new Set(
      (result?.results ?? [])
        .filter((item) => item.action === 'create' || item.action === 'update')
        .map((item) => item.key),
    )
    const assets = (result?.assets ?? []).filter(
      (asset) => changedKeys.has(asset.key) || !asset.thumbnailUrl,
    )
    if (assets.length === 0) return

    setBusy('thumbnails')
    setThumbProgress({ done: 0, total: assets.length, failed: 0 })
    const materialById = new Map(materials.map((material) => [material.id, material]))
    let done = 0
    let failed = 0

    try {
      const { renderAssetThumbnail } = await import('@/components/asset-preview')
      for (const [index, asset] of assets.entries()) {
        try {
          const blob = await renderAssetThumbnail(
            asset,
            asset.materialId ? materialById.get(asset.materialId) : undefined,
          )
          const form = new FormData()
          form.append(
            'file',
            new File([blob], `${asset.key}.webp`, { type: blob.type || 'image/webp' }),
          )
          // 重新生成时把旧图交给服务端替换，避免留下孤儿文件。
          if (asset.thumbnailUrl) form.append('replace', asset.thumbnailUrl)
          const uploaded = await apiFetch<UploadResult>('/v1/admin/uploads/thumbnail', {
            method: 'POST',
            body: form,
          })
          await apiFetch(`/v1/admin/library/assets/${asset.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ thumbnailUrl: uploaded.path }),
          })
          done += 1
        } catch (error) {
          console.error('[snap3d-admin] manifest thumbnail failed', asset.key, error)
          failed += 1
        }
        setThumbProgress({ done: index + 1, total: assets.length, failed })
      }

      if (failed > 0) {
        message.warning(fill(t.assetImportThumbnailsFailed, { count: failed }))
      } else {
        message.success(fill(t.assetImportThumbnailsDone, { count: done }))
      }
      onImported()
    } finally {
      setBusy(null)
    }
  }

  const invalidItems = items.filter((item) => item.error)
  const canApply =
    result !== null &&
    !result.applied &&
    result.summary.error === 0 &&
    result.summary.create + result.summary.update + result.summary.unchanged > 0
  const thumbnailAssets = (() => {
    const changedKeys = new Set(
      (result?.results ?? [])
        .filter((item) => item.action === 'create' || item.action === 'update')
        .map((item) => item.key),
    )
    return (result?.assets ?? []).filter(
      (asset) => changedKeys.has(asset.key) || !asset.thumbnailUrl,
    )
  })()

  return (
    <Modal
      open={open}
      title={t.assetImportAction}
      width={880}
      destroyOnHidden
      onCancel={onClose}
      footer={[
        <Button key="close" onClick={onClose}>
          {t.cancel}
        </Button>,
        <Button key="preview" loading={busy === 'preview'} onClick={() => void runPreview()}>
          {t.assetImportPreview}
        </Button>,
        <Button
          key="apply"
          type="primary"
          disabled={!canApply}
          loading={busy === 'apply'}
          onClick={apply}
        >
          {t.assetImportApply}
        </Button>,
        thumbnailAssets.length > 0 ? (
          <Button
            key="thumbs"
            loading={busy === 'thumbnails'}
            onClick={() => void generateThumbnails()}
          >
            {t.assetImportThumbnails}
          </Button>
        ) : null,
      ]}
    >
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
        {t.assetImportHint}
      </Typography.Paragraph>

      <Space wrap style={{ marginBottom: 12 }}>
        <Button onClick={() => fileInputRef.current?.click()}>{t.assetImportSelectFiles}</Button>
        <Button onClick={() => folderInputRef.current?.click()}>{t.assetImportSelectFolder}</Button>
        <Typography.Text type="secondary">
          {items.length > 0 ? `${items.length} · ${invalidItems.length}` : '—'}
        </Typography.Text>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          multiple
          hidden
          onChange={(event) => {
            void readFiles(event.target.files)
            event.target.value = ''
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          accept=".json,application/json"
          multiple
          hidden
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          onChange={(event) => {
            void readFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </Space>

      {invalidItems.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title={t.assetImportParseFailed}
          description={
            <div style={{ maxHeight: 160, overflow: 'auto', fontSize: 12 }}>
              {invalidItems.map((item) => (
                <div key={item.file} style={{ marginTop: 4 }}>
                  <strong>{item.file}</strong>: {item.error}
                </div>
              ))}
            </div>
          }
        />
      ) : null}

      {result ? (
        <>
          <Alert
            type={result.summary.error > 0 ? 'error' : result.applied ? 'success' : 'info'}
            showIcon
            style={{ marginBottom: 12 }}
            title={fill(t.assetImportSummary, result.summary)}
          />
          <div
            style={{
              maxHeight: 320,
              overflow: 'auto',
              border: '1px solid var(--oc-border, rgba(127,127,127,0.2))',
              borderRadius: 8,
              padding: 8,
            }}
          >
            {result.results.map((item) => (
              <div
                key={item.key}
                style={{ padding: '6px 8px', borderBottom: '1px solid rgba(127,127,127,0.1)' }}
              >
                <Space size={8} wrap>
                  <Tag color={ACTION_COLORS[item.action]}>{t[ACTION_LABEL_KEYS[item.action]]}</Tag>
                  <Typography.Text code>{item.key}</Typography.Text>
                </Space>
                {item.errors && item.errors.length > 0 ? (
                  <div style={{ marginTop: 4, color: '#cf1322', fontSize: 12 }}>
                    {item.errors.map((error) => `${error.path}: ${error.message}`).join('; ')}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </>
      ) : null}

      {busy === 'thumbnails' || thumbProgress.total > 0 ? (
        <div style={{ marginTop: 12 }}>
          <Progress
            percent={Math.round((thumbProgress.done / Math.max(thumbProgress.total, 1)) * 100)}
            format={() => `${thumbProgress.done}/${thumbProgress.total}`}
          />
          {thumbProgress.failed > 0 ? (
            <Typography.Text type="danger">
              {fill(t.assetImportThumbnailsFailed, { count: thumbProgress.failed })}
            </Typography.Text>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}
