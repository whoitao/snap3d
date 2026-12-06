'use client'

import type { ModelFormat, ModelManifest, ModelUploadResult } from '@snap3d/shared'
import { MODEL_EXTENSIONS, MODEL_UPLOAD_MAX_BYTES, detectModelFormat } from '@snap3d/shared'
import type * as THREE from 'three'
import {
  cloneTemplateGeometry,
  parseModelFile,
  type ImportedModelTemplate,
  type ModelGeometry,
} from '@snap3d/scene'

import { apiFetch } from './api'
import { modelStorageUrl } from './storage'

/**
 * D12.2/D12.6：同一 modelId 只解析一次。
 *
 * 编辑器首次导入已持有解析结果；刷新/分享页/缩略图/GLB 通过公开 manifest
 * 拉取同一文件。缓存放在模块级 Map，三个入口共用。
 */
interface CachedModel {
  manifest: ModelManifest | null
  template: ImportedModelTemplate
}

const cache = new Map<string, CachedModel>()
const pending = new Map<string, Promise<CachedModel>>()
const listeners = new Map<string, Set<() => void>>()

function notify(modelId: string): void {
  for (const listener of listeners.get(modelId) ?? []) listener()
}

export function subscribeModel(modelId: string, listener: () => void): () => void {
  const set = listeners.get(modelId) ?? new Set<() => void>()
  set.add(listener)
  listeners.set(modelId, set)
  return () => {
    set.delete(listener)
    if (set.size === 0) listeners.delete(modelId)
  }
}

export function getCachedModel(modelId: string): CachedModel | null {
  return cache.get(modelId) ?? null
}

/** 素材序列化时判断模型归属：项目私有模型不能写进公共素材。 */
export function resolveModelScope(modelId: string): 'project' | 'asset' | null {
  return getCachedModel(modelId)?.manifest?.scope ?? null
}

/** 编辑器导入成功后直接写入缓存，避免再次下载刚上传的文件。 */
export function rememberModel(model: ModelManifest, template: ImportedModelTemplate): void {
  cache.set(model.id, { manifest: model, template })
  pending.delete(model.id)
  notify(model.id)
}

async function loadManifest(modelId: string): Promise<ModelManifest> {
  return apiFetch<ModelManifest>(`/v1/library/models/${modelId}`)
}

export async function loadModel(modelId: string): Promise<CachedModel> {
  const cached = cache.get(modelId)
  if (cached) return cached
  const inflight = pending.get(modelId)
  if (inflight) return inflight

  const task = (async () => {
    const manifest = await loadManifest(modelId)
    const url = modelStorageUrl(manifest.path)
    if (!url) throw new Error('模型路径无效')
    const response = await fetch(url)
    if (!response.ok) throw new Error(`模型下载失败：${response.status}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    const template = await parseModelFile(bytes, manifest.format)
    const value = { manifest, template }
    cache.set(modelId, value)
    notify(modelId)
    return value
  })()

  pending.set(modelId, task)
  try {
    return await task
  } finally {
    pending.delete(modelId)
  }
}

/** 供 buildSceneGroup / GLB 导出使用的同步几何入口（内部会等待下载/解析）。 */
export async function resolveModelGeometry(
  geometry: ModelGeometry,
): Promise<THREE.BufferGeometry | null> {
  try {
    const model = await loadModel(geometry.modelId)
    return cloneTemplateGeometry(model.template, geometry.meshKey)
  } catch {
    return null
  }
}

export class ModelUploadValidationError extends Error {
  constructor(readonly reason: 'type' | 'size') {
    super(reason)
    this.name = 'ModelUploadValidationError'
  }
}

export interface ParsedUploadModel {
  template: ImportedModelTemplate
  format: ModelFormat
  file: File
}

/** 导入前本地解析：生成预览统计，同时尽早暴露格式/压缩/外链错误。 */
export async function parseModelUpload(file: File): Promise<ParsedUploadModel> {
  const format = detectModelFormat(file.name, file.type)
  if (!format) throw new ModelUploadValidationError('type')
  if (file.size > MODEL_UPLOAD_MAX_BYTES) throw new ModelUploadValidationError('size')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const template = await parseModelFile(bytes, format)
  return { template, format, file }
}

/** 上传解析好的模型；成功返回 manifest 并写入缓存。 */
export async function uploadParsedModel(
  projectId: string,
  parsed: ParsedUploadModel,
): Promise<ModelUploadResult> {
  const form = new FormData()
  form.append('projectId', projectId)
  form.append('file', parsed.file, parsed.file.name || `model.${MODEL_EXTENSIONS[parsed.format]}`)
  const result = await apiFetch<ModelUploadResult>('/v1/uploads/model', {
    method: 'POST',
    body: form,
  })
  rememberModel(result.model, parsed.template)
  return result
}
