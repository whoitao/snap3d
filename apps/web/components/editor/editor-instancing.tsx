'use client'

import type { EditorInstanceGroup, Scene, SceneNode } from '@snap3d/scene'
import { useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import { MeshMaterialView } from '../scene/mesh-material'
import { useSharedGeometry } from '../scene/use-shared-geometry'
import { useEditorRenderSettings } from './render-settings'
import { useEditorStore } from './editor-store'

/**
 * M4-6：编辑器自动实例化层。
 *
 * 只接管 `planEditorInstancing` 判定为安全的静态网格（未选中、未编辑、可见、
 * 无修改器/动效/镜像、共享几何、非透明/physical 材质）。选中或进入编辑后
 * 规划会把这些节点剔除，普通 Mesh 路径立即恢复，gizmo/轮廓/编辑叠加层不受影响。
 */
export function EditorInstancedMeshes({
  scene,
  groups,
  owners,
  transmission,
  wireframe,
  xray,
}: {
  scene: Scene
  groups: readonly EditorInstanceGroup[]
  owners?: ReadonlyMap<string, string>
  transmission: boolean
  wireframe: boolean
  xray: boolean
}) {
  const nodeById = useMemo(() => new Map(scene.nodes.map((node) => [node.id, node])), [scene])

  return (
    <>
      {groups.map((group) => (
        <InstancedGroup
          key={group.key}
          scene={scene}
          group={group}
          nodeById={nodeById}
          owners={owners}
          transmission={transmission}
          wireframe={wireframe}
          xray={xray}
        />
      ))}
    </>
  )
}

function localMatrix(node: SceneNode): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(node.transform.position as number[]),
    new THREE.Quaternion().fromArray(node.transform.rotation as number[]),
    new THREE.Vector3().fromArray(node.transform.scale as number[]),
  )
}

function worldMatrix(nodeById: ReadonlyMap<string, SceneNode>, node: SceneNode): THREE.Matrix4 {
  const chain: SceneNode[] = []
  let cursor: SceneNode | undefined = node
  let guard = 0
  while (cursor && guard < 128) {
    chain.unshift(cursor)
    cursor = cursor.parentId ? nodeById.get(cursor.parentId) : undefined
    guard += 1
  }
  const matrix = new THREE.Matrix4()
  for (const item of chain) matrix.multiply(localMatrix(item))
  return matrix
}

function InstancedGroup({
  scene,
  group,
  nodeById,
  owners,
  transmission,
  wireframe,
  xray,
}: {
  scene: Scene
  group: EditorInstanceGroup
  nodeById: ReadonlyMap<string, SceneNode>
  owners?: ReadonlyMap<string, string>
  transmission: boolean
  wireframe: boolean
  xray: boolean
}) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  const envMapIntensityByMaterial = useEditorRenderSettings(
    (state) => state.materialEnvMapIntensity,
  )
  const first = nodeById.get(group.nodeIds[0] ?? '')
  const geometry = useSharedGeometry(first && first.type === 'mesh' ? first.geometry : null, {
    preview: true,
  })
  const matrices = useMemo(
    () =>
      group.nodeIds.map((id) => {
        const node = nodeById.get(id)
        return node ? worldMatrix(nodeById, node) : new THREE.Matrix4()
      }),
    [group.nodeIds, nodeById],
  )

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingBox()
    mesh.computeBoundingSphere()
    invalidate()
  }, [invalidate, matrices])

  if (!geometry) return null
  const material = group.materialId ? scene.materials[group.materialId] : undefined

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined as unknown as THREE.Material, group.nodeIds.length]}
      castShadow={group.castShadow}
      receiveShadow={group.receiveShadow}
      userData={{ ignoreDrop: true }}
      onPointerDown={(event) => {
        const instanceId = event.instanceId
        if (instanceId === undefined) return
        const nodeId = group.nodeIds[instanceId]
        if (!nodeId) return
        event.stopPropagation()
        const targetId = owners?.get(nodeId) ?? nodeId
        const state = useEditorStore.getState()
        if (event.nativeEvent.metaKey || event.nativeEvent.ctrlKey) state.toggleSelected(targetId)
        else state.select(targetId)
      }}
    >
      <MeshMaterialView
        material={material}
        envMapIntensity={group.materialId ? (envMapIntensityByMaterial[group.materialId] ?? 1) : 1}
        transmission={transmission}
        wireframe={wireframe}
        xray={xray}
      />
    </instancedMesh>
  )
}
