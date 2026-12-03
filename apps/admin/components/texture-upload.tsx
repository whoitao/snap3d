'use client'

import type { UploadResult } from '@snap3d/shared'
import { QuestionCircleOutlined } from '@ant-design/icons'
import { App, Spin, Tooltip, Upload, type UploadFile, type UploadProps } from 'antd'
import { useState } from 'react'

import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'
import { compressImage } from '@/lib/compress-image'
import { storageUrl } from '@/lib/storage'

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
const MAX_BYTES = 4 * 1024 * 1024

interface TextureUploadProps {
  value?: string | null
  onChange?: (value: string | null) => void
  disabled?: boolean
}

/** 上传材质纹理并回填相对存储路径；用 antd picture-card 展示预览。 */
export function TextureUpload({ value, onChange, disabled }: TextureUploadProps) {
  const { message } = App.useApp()
  const { messages: t } = useAdminPreferences()
  const [uploading, setUploading] = useState(false)

  const fileList: UploadFile[] = value
    ? [
        {
          uid: 'current',
          name: 'texture',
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
      message.error(t.textureTooLarge)
      return Upload.LIST_IGNORE
    }
    return true
  }

  const customRequest: UploadProps['customRequest'] = async (options) => {
    const file = (await compressImage(options.file as File)) as File
    const form = new FormData()
    form.append('file', file)
    // 已有纹理时带上旧路径，服务端在新图上传成功后删除旧文件，避免残留垃圾数据。
    if (value) form.append('replace', value)

    setUploading(true)
    try {
      const result = await apiFetch<UploadResult>('/v1/admin/uploads/texture', {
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
              <div style={{ marginTop: 4 }}>{t.uploadTexture}</div>
            </div>
          )
        ) : null}
      </Upload>
      <Tooltip title={t.textureUploadHint}>
        <QuestionCircleOutlined style={{ color: 'var(--oc-text-secondary)' }} />
      </Tooltip>
    </div>
  )
}
