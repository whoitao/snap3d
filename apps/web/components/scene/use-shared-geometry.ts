'use client'

import type { EditableGeometry } from '@snap3d/shared'
import {
  acquireCachedGeometry,
  geometryCacheKey,
  releaseCachedGeometry,
  type CachedGeometryEntry,
  type ModelGeometry,
} from '@snap3d/scene'
import { useEffect, useState } from 'react'
import type * as THREE from 'three'

/**
 * D13.2：React 侧几何缓存租约。
 *
 * 在 effect 中 acquire、cleanup 中 release，保证 StrictMode 双挂载时
 * 第二次挂载先于微任务回收发生，不会销毁正在使用的几何。
 */
export function useSharedGeometry(
  geometry: EditableGeometry | ModelGeometry | null | undefined,
  options: { preview?: boolean } = {},
): THREE.BufferGeometry | null {
  const preview = options.preview === true
  const kind = geometry?.kind as string | undefined
  const usable =
    geometry && kind !== 'model' && kind !== 'custom' ? (geometry as EditableGeometry) : null
  const key = usable ? geometryCacheKey(usable, { preview }) : null
  const [entry, setEntry] = useState<CachedGeometryEntry | null>(null)

  useEffect(() => {
    if (!usable) {
      setEntry(null)
      return
    }
    const next = acquireCachedGeometry(usable, { preview })
    setEntry(next)
    return () => {
      setEntry(null)
      releaseCachedGeometry(next)
    }
    // key 已覆盖 geometry 的规范化内容与 preview 档位。
  }, [key])

  return entry?.geometry ?? null
}
