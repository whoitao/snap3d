'use client'

import { ASSET_THUMBNAIL_MAX_BYTES, type UploadResult } from '@snap3d/shared'
import { QuestionCircleOutlined } from '@ant-design/icons'
import { App, Spin, Tooltip, Upload, type UploadFile, type UploadProps } from 'antd'
import { useState } from 'react'

import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'
import { compressImage } from '@/lib/compress-image'
import { storageUrl } from '@/lib/storage'

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
const MAX_BYTES = 4 * 1024 * 1024
/** 缩略图统一规格：180×120、≤32 KB。 */
const THUMBNAIL_WIDTH = 180
const THUMBNAIL_HEIGHT = 120
const THUMBNAIL_MAX_BYTES = ASSET_THUMBNAIL_MAX_BYTES

interface ThumbnailUploadProps {
  value?: string | null
  onChange?: (value: string | null) => void
  disabled?: boolean
  showHint?: boolean
}

/** 上传缩略图并回填相对存储路径；用 antd picture-card 展示预览。 */
export function ThumbnailUpload({
  value,
  onChange,
  disabled,
  showHint = true,
}: ThumbnailUploadProps) {
  const { message } = App.useApp()
  const { messages: t } = useAdminPreferences()
  const [uploading, setUploading] = useState(false)

  const fileList: UploadFile[] = value
    ? [
        {
          uid: 'current',
          name: 'thumbnail',
          status: 'done',
          url: storageUrl(value) ?? undefined,
        },
      ]
    : []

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
    const file = await compressImage(options.file as File, {
      maxBytes: THUMBNAIL_MAX_BYTES,
      width: THUMBNAIL_WIDTH,
      height: THUMBNAIL_HEIGHT,
    })
    const form = new FormData()
    form.append('file', file)
    // 已有缩略图时带上旧路径，服务端在新图上传成功后删除旧文件，避免残留垃圾数据。
    if (value) form.append('replace', value)

    setUploading(true)
    try {
      const result = await apiFetch<UploadResult>('/v1/admin/uploads/thumbnail', {
        method: 'POST',
        body: form,
      })
      onChange?.(result.path)
      options.onSuccess?.(result)
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.uploadFailed)
      options.onError?.(caught instanceof Error ? caught : new Error(t.uploadFailed))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Upload
        accept={ACCEPTED_TYPES.join(',')}
        listType="picture-card"
        fileList={fileList}
        maxCount={1}
        beforeUpload={beforeUpload}
        customRequest={customRequest}
        onRemove={() => {
          onChange?.(null)
          return true
        }}
        disabled={disabled || uploading}
      >
        {fileList.length === 0 ? (
          uploading ? (
            <Spin size="small" />
          ) : (
            <div style={{ fontSize: 12 }}>
              <div style={{ fontSize: 22, lineHeight: 1 }}>+</div>
              <div style={{ marginTop: 4 }}>{t.uploadThumbnail}</div>
            </div>
          )
        ) : null}
      </Upload>
      {showHint && (
        <Tooltip title={t.uploadHint}>
          <QuestionCircleOutlined style={{ color: 'var(--oc-text-secondary)' }} />
        </Tooltip>
      )}
    </div>
  )
}
