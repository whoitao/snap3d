'use client'

import type { ModelManifest } from '@snap3d/shared'
import {
  cloneTemplateGeometry,
  parseModelFile,
  type ImportedModelTemplate,
  type ModelGeometry,
} from '@snap3d/scene'
import type * as THREE from 'three'

import { apiFetch } from './api'
import { modelStorageUrl } from './storage'

interface CachedModel {
  manifest: ModelManifest
  template: ImportedModelTemplate
}

const cache = new Map<string, CachedModel>()
const pending = new Map<string, Promise<CachedModel>>()

/**
 * C1.2：后台预览/缩略图按 modelId 解析模型几何。
 * 与 web 编辑器共用公开 manifest 接口，缓存按 modelId 去重。
 */
async function loadModel(modelId: string): Promise<CachedModel> {
  const cached = cache.get(modelId)
  if (cached) return cached
  const inflight = pending.get(modelId)
  if (inflight) return inflight

  const task = (async () => {
    const manifest = await apiFetch<ModelManifest>(`/v1/library/models/${modelId}`)
    const url = modelStorageUrl(manifest.path)
    if (!url) throw new Error('模型路径无效')
    const response = await fetch(url)
    if (!response.ok) throw new Error(`模型下载失败：${response.status}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    const template = await parseModelFile(bytes, manifest.format)
    const value = { manifest, template }
    cache.set(modelId, value)
    return value
  })()

  pending.set(modelId, task)
  try {
    return await task
  } finally {
    pending.delete(modelId)
  }
}

export async function resolveAdminModelGeometry(
  geometry: ModelGeometry,
): Promise<THREE.BufferGeometry | null> {
  try {
    const model = await loadModel(geometry.modelId)
    return cloneTemplateGeometry(model.template, geometry.meshKey)
  } catch {
    return null
  }
}
