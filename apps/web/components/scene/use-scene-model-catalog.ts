'use client'

import type { Scene, SceneBudgetModelCatalog } from '@snap3d/scene'
import { useEffect, useMemo, useState } from 'react'

import { getCachedModel, subscribeModel } from '@/lib/model-loader'

/**
 * D13.7：编辑器/发布前体检用的模型三角面索引。
 * 只读取当前已解析的模型 manifest；未加载完成的模型按 0 计，
 * 发布时的服务端预算会以 project_models 台账为准。
 */
export function useSceneModelCatalog(
  scene: Scene | null | undefined,
): SceneBudgetModelCatalog | undefined {
  const modelIds = useMemo(() => {
    if (!scene) return [] as string[]
    const ids = new Set<string>()
    for (const node of scene.nodes) {
      if (node.type === 'mesh' && node.geometry.kind === 'model') ids.add(node.geometry.modelId)
    }
    return [...ids].sort()
  }, [scene])
  const signature = modelIds.join(',')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (modelIds.length === 0) return
    const unsubscribe = modelIds.map((id) =>
      subscribeModel(id, () => setVersion((value) => value + 1)),
    )
    return () => {
      for (const off of unsubscribe) off()
    }
    // signature 已覆盖 modelIds 的内容。
  }, [signature])

  return useMemo(() => {
    if (modelIds.length === 0) return undefined
    const models: Record<string, { triangleCount: number; bytes?: number; meshCount?: number }> = {}
    let files = 0
    let bytes = 0
    for (const id of modelIds) {
      const manifest = getCachedModel(id)?.manifest
      if (!manifest) continue
      files += 1
      bytes += manifest.bytes
      models[id] = {
        triangleCount: manifest.triangleCount,
        bytes: manifest.bytes,
        meshCount: manifest.meshCount,
      }
    }
    return { models, files, bytes }
  }, [modelIds, version])
}
