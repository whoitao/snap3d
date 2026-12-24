'use client'

import { collectBooleanOperandIds, isModelGeometry, type Scene, type SceneV3 } from '@snap3d/scene'
import { useEffect, useMemo, useState } from 'react'
import type * as THREE from 'three'

import { getCachedModel, loadModel, subscribeModel } from '@/lib/model-loader'
import { modelBoxKey, type WalkModelBoxes } from './walk-collision'

function boxFromTemplate(modelId: string, meshKey: string): THREE.Box3 | null {
  const mesh = getCachedModel(modelId)?.template.meshes.find((item) => item.key === meshKey)
  if (!mesh) return null
  const geometry = mesh.geometry
  geometry.computeBoundingBox()
  return geometry.boundingBox ? geometry.boundingBox.clone() : null
}

/**
 * 漫游碰撞用的 GLB 包围盒（按 modelId + meshKey）。
 * 模型缓存未就绪时先跳过该网格，加载完成后再触发一次重建；
 * 失败保持缺失，不阻塞漫游。
 */
export function useWalkModelBoxes(scene: Scene): WalkModelBoxes {
  const refs = useMemo(() => {
    const operandIds = collectBooleanOperandIds(scene as unknown as SceneV3)
    const list: Array<{ modelId: string; meshKey: string }> = []
    for (const node of scene.nodes) {
      if (node.type !== 'mesh' || operandIds.has(node.id) || !isModelGeometry(node.geometry)) {
        continue
      }
      list.push({ modelId: node.geometry.modelId, meshKey: node.geometry.meshKey })
    }
    return list
  }, [scene])

  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (refs.length === 0) return
    let active = true
    const unsubscribes: Array<() => void> = []
    const loading = new Set<string>()

    for (const { modelId } of refs) {
      if (loading.has(modelId)) continue
      loading.add(modelId)
      unsubscribes.push(
        subscribeModel(modelId, () => {
          if (active) setVersion((value) => value + 1)
        }),
      )
      if (!getCachedModel(modelId)) {
        void loadModel(modelId)
          .then(() => {
            if (active) setVersion((value) => value + 1)
          })
          .catch(() => {
            // 模型缺失时保持无碰撞体。
          })
      }
    }

    return () => {
      active = false
      for (const unsubscribe of unsubscribes) unsubscribe()
    }
  }, [refs])

  return useMemo(() => {
    const boxes = new Map<string, THREE.Box3>()
    for (const { modelId, meshKey } of refs) {
      const box = boxFromTemplate(modelId, meshKey)
      if (box) boxes.set(modelBoxKey(modelId, meshKey), box)
    }
    return boxes
    // version 只用于在模型加载完成后重新收集。
  }, [refs, version])
}
