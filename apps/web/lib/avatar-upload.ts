import {
  AVATAR_IMAGE_SIZE,
  AVATAR_TARGET_MAX_BYTES,
  AVATAR_UPLOAD_INPUT_MAX_BYTES,
  AVATAR_UPLOAD_MIME_TYPES,
  type AvatarUploadResult,
} from '@snap3d/shared'

import { apiFetch } from './api'

export class AvatarUploadValidationError extends Error {
  constructor(readonly reason: 'type' | 'size') {
    super(reason)
    this.name = 'AvatarUploadValidationError'
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

async function loadImage(file: File): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('图片解码失败'))
      image.src = objectUrl
    })
    return image
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/** 居中裁剪为 180×180 方形，并逐级降低 JPEG 质量直到 ≤ 10 KB。 */
async function compressAvatar(file: File): Promise<Blob> {
  const image = await loadImage(file)

  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_IMAGE_SIZE
  canvas.height = AVATAR_IMAGE_SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('无法创建画布')

  // JPEG 不支持透明通道，先铺白底避免 PNG 透明区域变黑。
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, AVATAR_IMAGE_SIZE, AVATAR_IMAGE_SIZE)

  const side = Math.min(image.naturalWidth, image.naturalHeight)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    (image.naturalWidth - side) / 2,
    (image.naturalHeight - side) / 2,
    side,
    side,
    0,
    0,
    AVATAR_IMAGE_SIZE,
    AVATAR_IMAGE_SIZE,
  )

  let compressed: Blob | null = null
  for (let quality = 0.85; quality >= 0.3; quality -= 0.05) {
    compressed = await toBlob(canvas, quality)
    if (compressed && compressed.size <= AVATAR_TARGET_MAX_BYTES) return compressed
  }

  throw new Error('头像压缩失败')
}

/** 上传头像：本地裁剪/压缩后交给服务端做兜底校验并落对象存储。 */
export async function uploadAvatar(file: File): Promise<AvatarUploadResult> {
  if (!AVATAR_UPLOAD_MIME_TYPES.includes(file.type as (typeof AVATAR_UPLOAD_MIME_TYPES)[number])) {
    throw new AvatarUploadValidationError('type')
  }
  if (file.size > AVATAR_UPLOAD_INPUT_MAX_BYTES) {
    throw new AvatarUploadValidationError('size')
  }

  const compressed = await compressAvatar(file)
  const form = new FormData()
  form.append('file', new File([compressed], 'avatar.jpg', { type: 'image/jpeg' }))

  return apiFetch<AvatarUploadResult>('/v1/uploads/avatar', {
    method: 'POST',
    body: form,
  })
}
