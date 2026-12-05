import type { EditableGeometry } from '@snap3d/shared'

import type { ModelGeometry } from './schema-v3'
import type * as THREE from 'three'

import { createGeometryObject } from './geometry'
import type { ProceduralGeometryOptions } from './procedural'

/**
 * D13.2 几何缓存与引用计数。
 *
 * 同一个规范化 geometry JSON 只构建一份 BufferGeometry：
 * - key 对参数对象的键排序后序列化，不受对象字面量顺序影响；
 * - 程序化曲面的预览/全精度分别成 key，primitive 不受 preview 影响；
 * - 节点卸载时 refs--，归零后延迟到微任务再 dispose；
 *   这样 React StrictMode 的「挂载 → 卸载 → 再挂载」不会把仍在使用的几何销毁。
 *
 * 缓存本身不依赖 React；编辑器、分享页、缩略图/导出共用同一实例。
 */

export type GeometryBuilder = (
  geometry: EditableGeometry,
  options: ProceduralGeometryOptions,
) => THREE.BufferGeometry

export interface GeometryCacheOptions {
  /** 仅程序化曲面消费；默认 false（全精度）。 */
  preview?: boolean
}

export interface CachedGeometryEntry {
  readonly key: string
  readonly geometry: THREE.BufferGeometry
  /** 当前引用数；归零后等待微任务回收。 */
  readonly refs: number
}

interface MutableEntry {
  key: string
  geometry: THREE.BufferGeometry
  refs: number
  scheduled: boolean
}

const cache = new Map<string, MutableEntry>()

function normalized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => normalized(item))
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const result: Record<string, unknown> = {}
    for (const key of Object.keys(record).sort()) {
      result[key] = normalized(record[key])
    }
    return result
  }
  return value
}

/** 稳定的几何 JSON；用于缓存 key 与实例化分组。 */
export function normalizeGeometryKey(geometry: unknown): string {
  return JSON.stringify(normalized(geometry))
}

export function geometryCacheKey(
  geometry: EditableGeometry | ModelGeometry,
  options: GeometryCacheOptions = {},
): string {
  const preview = options.preview === true && geometry.kind === 'procedural'
  return `${preview ? 'preview' : 'full'}:${normalizeGeometryKey(geometry)}`
}

function disposeEntry(entry: MutableEntry): void {
  if (entry.refs > 0 || !entry.scheduled) return
  if (cache.get(entry.key) === entry) cache.delete(entry.key)
  entry.geometry.dispose()
}

/**
 * 获取（必要时创建）几何并增加引用。
 * 调用方必须在不再使用时调用 releaseCachedGeometry。
 */
export function acquireCachedGeometry(
  geometry: EditableGeometry,
  options: GeometryCacheOptions = {},
  build: GeometryBuilder = createGeometryObject,
): CachedGeometryEntry {
  const key = geometryCacheKey(geometry, options)
  let entry = cache.get(key)
  if (!entry) {
    entry = {
      key,
      geometry: build(geometry, { preview: options.preview === true }),
      refs: 0,
      scheduled: false,
    }
    cache.set(key, entry)
  }
  entry.refs += 1
  entry.scheduled = false
  return entry
}

/**
 * 释放引用。归零后把 dispose 推迟到微任务：
 * StrictMode 的第二次挂载会先 acquire，看到 refs=0 的条目并取消回收。
 */
export function releaseCachedGeometry(entry: CachedGeometryEntry): void {
  const mutable = entry as MutableEntry
  if (mutable.refs <= 0) return
  mutable.refs -= 1
  if (mutable.refs > 0 || mutable.scheduled) return
  mutable.scheduled = true
  queueMicrotask(() => disposeEntry(mutable))
}

/** 当前缓存条目数（测试与性能面板用）。 */
export function geometryCacheSize(): number {
  return cache.size
}

/** 测试专用：立即释放全部缓存。 */
export function clearGeometryCache(): void {
  for (const entry of cache.values()) {
    entry.scheduled = false
    entry.refs = 0
    entry.geometry.dispose()
  }
  cache.clear()
}
