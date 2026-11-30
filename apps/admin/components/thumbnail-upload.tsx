'use client'

import type { UploadResult } from '@snap3d/shared'
import { App, Button, Image, Space, Upload, type UploadProps } from 'antd'
import { useState } from 'react'

import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
const MAX_BYTES = 5 * 1024 * 1024

interface ThumbnailUploadProps {
  value?: string | null
  onChange?: (value: string | null) => void
  disabled?: boolean
}

/** 上传缩略图并回填公开 URL；与 antd Form.Item 的 value/onChange 直接兼容。 */
export function ThumbnailUpload({ value, onChange, disabled }: ThumbnailUploadProps) {
  const { message } = App.useApp()
  const { messages: t } = useAdminPreferences()
  const [uploading, setUploading] = useState(false)

  const beforeUpload: UploadProps['beforeUpload'] = (file) => {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      message.error(t.uploadInvalidType)
      return Upload.LIST_IGNORE
    }
    if (file.size > MAX_BYTES) {
      message.error(t.uploadTooLarge)
      return Upload.LIST_IGNORE
    }
    return true
  }

  const customRequest: UploadProps['customRequest'] = async (options) => {
    const file = options.file as File
    const form = new FormData()
    form.append('file', file)

    setUploading(true)
    try {
      const result = await apiFetch<UploadResult>('/api/v1/admin/uploads/thumbnail', {
        method: 'POST',
        body: form,
      })
      onChange?.(result.url)
      options.onSuccess?.(result)
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.uploadFailed)
      options.onError?.(caught instanceof Error ? caught : new Error(t.uploadFailed))
    } finally {
      setUploading(false)
    }
  }

  return (
    <Space orientation="vertical" size={8} style={{ width: '100%' }}>
      {value ? (
        <Space size={10} align="start" wrap>
          <Image
            src={value}
            alt="thumbnail"
            width={120}
            height={80}
            style={{ objectFit: 'cover', borderRadius: 8 }}
          />
          <Space orientation="vertical" size={4}>
            <Button size="small" danger disabled={disabled} onClick={() => onChange?.(null)}>
              {t.removeThumbnail}
            </Button>
          </Space>
        </Space>
      ) : null}

      <Upload
        accept={ACCEPTED_TYPES.join(',')}
        showUploadList={false}
        beforeUpload={beforeUpload}
        customRequest={customRequest}
        disabled={disabled || uploading}
      >
        <Button loading={uploading} disabled={disabled}>
          {t.uploadThumbnail}
        </Button>
      </Upload>
      <span style={{ fontSize: 12, color: 'var(--oc-text-secondary)' }}>{t.uploadHint}</span>
    </Space>
  )
}
