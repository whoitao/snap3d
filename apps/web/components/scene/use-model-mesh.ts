'use client'

import type { ModelManifest } from '@snap3d/shared'
import { cloneTemplateGeometry } from '@snap3d/scene'
import { useEffect, useState } from 'react'
import type * as THREE from 'three'

import { getCachedModel, loadModel, subscribeModel } from '@/lib/model-loader'

export type ModelMeshStatus = 'loading' | 'ready' | 'missing'

export interface ModelMeshState {
  status: ModelMeshStatus
  geometry: THREE.BufferGeometry | null
}

function cloneCached(modelId: string, meshKey: string): THREE.BufferGeometry | null {
  const cached = getCachedModel(modelId)
  return cached ? cloneTemplateGeometry(cached.template, meshKey) : null
}

/** 编辑器 / 分享页共用的模型网格加载 hook；卸载时不主动销毁缓存模板。 */
export function useModelMesh(modelId: string, meshKey: string): ModelMeshState {
  const [state, setState] = useState<ModelMeshState>(() => {
    const geometry = cloneCached(modelId, meshKey)
    return geometry ? { status: 'ready', geometry } : { status: 'loading', geometry: null }
  })

  useEffect(() => {
    if (!modelId || !meshKey) {
      setState({ status: 'loading', geometry: null })
      return
    }
    let active = true
    let geometry = cloneCached(modelId, meshKey)
    if (geometry) {
      setState({ status: 'ready', geometry })
    } else {
      setState({ status: 'loading', geometry: null })
    }

    const update = () => {
      if (!active) return
      const next = cloneCached(modelId, meshKey)
      if (!next) return
      setState((previous) => {
        if (previous.geometry && previous.geometry !== next) previous.geometry.dispose()
        return { status: 'ready', geometry: next }
      })
    }

    const unsubscribe = subscribeModel(modelId, update)
    if (!geometry) {
      void loadModel(modelId)
        .then(update)
        .catch(() => {
          if (active) setState({ status: 'missing', geometry: null })
        })
    }

    return () => {
      active = false
      unsubscribe()
      if (geometry) {
        geometry.dispose()
        geometry = null
      }
    }
  }, [modelId, meshKey])

  return state
}

export interface ModelManifestState {
  status: ModelMeshStatus
  manifest: ModelManifest | null
}

/** Inspector/层级用：显示文件名、三角面与“缺失”状态。 */
export function useModelManifest(modelId: string | null): ModelManifestState {
  const [state, setState] = useState<ModelManifestState>(() => {
    const manifest = modelId ? (getCachedModel(modelId)?.manifest ?? null) : null
    return {
      status: manifest ? 'ready' : modelId ? 'loading' : 'missing',
      manifest,
    }
  })

  useEffect(() => {
    if (!modelId) {
      setState({ status: 'missing', manifest: null })
      return
    }
    let active = true
    const cached = getCachedModel(modelId)?.manifest ?? null
    if (cached) {
      setState({ status: 'ready', manifest: cached })
      return
    }
    setState({ status: 'loading', manifest: null })
    const unsubscribe = subscribeModel(modelId, () => {
      if (!active) return
      const manifest = getCachedModel(modelId)?.manifest ?? null
      if (manifest) setState({ status: 'ready', manifest })
    })
    void loadModel(modelId)
      .then(() => {
        if (!active) return
        const manifest = getCachedModel(modelId)?.manifest ?? null
        if (manifest) setState({ status: 'ready', manifest })
      })
      .catch(() => {
        if (active) setState({ status: 'missing', manifest: null })
      })
    return () => {
      active = false
      unsubscribe()
    }
  }, [modelId])

  return state
}
