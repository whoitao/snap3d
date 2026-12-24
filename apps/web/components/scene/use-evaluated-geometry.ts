'use client'

import type { MeshSceneNodeV3, ModelGeometry, SceneV3 } from '@snap3d/scene'
import { cloneTemplateGeometry, evaluateMeshGeometry, type ModifierIssue } from '@snap3d/scene'
import { useEffect, useMemo, useRef, useState } from 'react'
import type * as THREE from 'three'

import { getCachedModel, loadModel } from '@/lib/model-loader'

type MeshNode = MeshSceneNodeV3

function projectionFor(
  node: MeshNode,
  scene: Pick<SceneV3, 'materials'>,
): { projection: 'uv' | 'box' | 'triplanar'; scale: number } {
  const id = node.materialSlots?.[0] ?? node.materialId
  const material = id ? scene.materials[id] : undefined
  return { projection: material?.projection ?? 'uv', scale: material?.projectionScale ?? 1 }
}

/**
 * 求值器与 useModelMesh 共用 lib/model-loader 缓存：布尔操作数可能是导入模型，
 * 逐个 clone 模板几何后交给求值器，确保四端拿到同一份几何。
 */
async function resolveModelGeometry(geometry: ModelGeometry): Promise<THREE.BufferGeometry | null> {
  let cached = getCachedModel(geometry.modelId)
  if (!cached) {
    try {
      await loadModel(geometry.modelId)
    } catch {
      return null
    }
    cached = getCachedModel(geometry.modelId)
  }
  return cached ? cloneTemplateGeometry(cached.template, geometry.meshKey) : null
}

/**
 * M2：编辑器/分享页的修改器求值租约。
 *
 * 与 buildSceneGroup 使用同一个 evaluateMeshGeometry，保证编辑器预览与 GLB
 * 导出结果一致；只有启用修改器/材质槽/非 uv 投影时才进入异步求值，
 * 普通网格继续走共享几何缓存。
 */
export function useEvaluatedMeshGeometry(
  node: MeshNode,
  scene: Pick<SceneV3, 'nodes' | 'materials'>,
) {
  const projection = projectionFor(node, scene)
  const needsEvaluation =
    node.geometry.kind === 'custom' ||
    (node.modifiers?.length ?? 0) > 0 ||
    (node.materialSlots?.length ?? 0) > 0 ||
    (node.groupSlots?.length ?? 0) > 0 ||
    (node.faceSlots?.length ?? 0) > 0 ||
    projection.projection !== 'uv'

  const signature = useMemo(() => {
    // 操作数及其祖先变换都会影响布尔/裁剪结果；把整条依赖链写进签名，
    // 否则移动父级分组或修改操作数参数后不会触发表格重新求值。
    const byId = new Map(scene.nodes.map((item) => [item.id, item]))
    const dependencyIds = new Set<string>()
    const addAncestors = (id: string) => {
      let cursor = byId.get(id)
      let guard = 0
      while (cursor && guard < 64) {
        dependencyIds.add(cursor.id)
        cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
        guard += 1
      }
    }
    const visited = new Set<string>()
    const visitOperand = (id: string) => {
      if (visited.has(id)) return
      visited.add(id)
      addAncestors(id)
      const operand = byId.get(id)
      if (!operand || operand.type !== 'mesh') return
      for (const modifier of (operand as MeshSceneNodeV3).modifiers ?? []) {
        if (modifier.type === 'boolean' || modifier.type === 'clip') {
          visitOperand(modifier.operandNodeId)
        }
      }
    }
    for (const modifier of node.modifiers ?? []) {
      if (modifier.type === 'boolean' || modifier.type === 'clip') {
        visitOperand(modifier.operandNodeId)
      }
    }
    const operandGeometry = scene.nodes
      .filter((item) => dependencyIds.has(item.id))
      .map((item) => ({
        id: item.id,
        parentId: item.parentId,
        type: item.type,
        geometry: item.type === 'mesh' ? item.geometry : null,
        modifiers: item.type === 'mesh' ? (item.modifiers ?? []) : null,
        transform: item.transform,
      }))
    return JSON.stringify({
      geometry: node.geometry,
      modifiers: node.modifiers ?? [],
      materialSlots: node.materialSlots ?? [],
      groupSlots: node.groupSlots ?? [],
      faceSlots: node.faceSlots ?? [],
      projection,
      operandGeometry,
    })
  }, [node, projection, scene.nodes])

  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null)
  const [issues, setIssues] = useState<ModifierIssue[]>([])
  const geometryRef = useRef<THREE.BufferGeometry | null>(null)
  const pendingDispose = useRef<THREE.BufferGeometry | null>(null)

  // 新几何提交渲染后，再释放上一帧的几何，避免释放正被 mesh 引用的对象。
  useEffect(() => {
    const previous = pendingDispose.current
    pendingDispose.current = null
    previous?.dispose()
  }, [geometry])

  useEffect(
    () => () => {
      geometryRef.current?.dispose()
      geometryRef.current = null
      pendingDispose.current?.dispose()
      pendingDispose.current = null
    },
    [],
  )

  useEffect(() => {
    if (!needsEvaluation) {
      pendingDispose.current = geometryRef.current
      geometryRef.current = null
      setGeometry(null)
      setIssues([])
      return
    }

    let cancelled = false
    void evaluateMeshGeometry(node, scene as unknown as SceneV3, {
      resolveModel: resolveModelGeometry,
    }).then((result) => {
      if (cancelled) {
        result.geometry.dispose()
        return
      }
      pendingDispose.current = geometryRef.current
      geometryRef.current = result.geometry
      setGeometry(result.geometry)
      setIssues(result.issues)
    })

    return () => {
      cancelled = true
    }
    // signature 覆盖求值输入；node/scene 为引用，签名相同则跳过重算。
  }, [signature, needsEvaluation])

  return { geometry, issues, needsEvaluation }
}
