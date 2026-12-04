import {
  TEXTURE_UPLOAD_MAX_BYTES,
  TEXTURE_UPLOAD_MIME_TYPES,
  type TextureUploadResult,
} from '@snap3d/shared'

import { apiFetch } from './api'

export class TextureUploadValidationError extends Error {
  constructor(readonly reason: 'type' | 'size') {
    super(reason)
    this.name = 'TextureUploadValidationError'
  }
}

/** B5：编辑器内用户贴图上传；本地先做类型/大小校验，服务端再校验配额与归属。 */
export async function uploadEditorTexture(
  projectId: string,
  file: File,
): Promise<TextureUploadResult> {
  if (
    !TEXTURE_UPLOAD_MIME_TYPES.includes(file.type as (typeof TEXTURE_UPLOAD_MIME_TYPES)[number])
  ) {
    throw new TextureUploadValidationError('type')
  }
  if (file.size > TEXTURE_UPLOAD_MAX_BYTES) {
    throw new TextureUploadValidationError('size')
  }

  const form = new FormData()
  form.append('projectId', projectId)
  form.append('file', file)

  return apiFetch<TextureUploadResult>('/v1/uploads/texture', {
    method: 'POST',
    body: form,
  })
}
