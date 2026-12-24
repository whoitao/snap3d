'use client'

import type { EditableGeometry } from '@snap3d/shared'
import type {
  InstancedMeshGroup,
  MeshSceneNode,
  Scene,
  StaticBatchGroup,
  StaticMeshPlanInput,
} from '@snap3d/scene'
import {
  acquireCachedGeometry,
  isModelGeometry,
  mergeStaticGeometry,
  planStaticRender,
  releaseCachedGeometry,
  type CachedGeometryEntry,
} from '@snap3d/scene'
import { useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'

import { MeshMaterialView } from '../scene/mesh-material'
import { ViewerMesh } from './share-mesh'
import { collectSharePlacements, type MeshPlacement } from './share-placements'

export { collectSharePlacements, type MeshPlacement }

interface PreparedInstanced {
  group: InstancedMeshGroup
  geometry: THREE.BufferGeometry
}

interface PreparedBatch {
  group: StaticBatchGroup
  geometry: THREE.BufferGeometry
}

interface PreparedPlan {
  instanced: PreparedInstanced[]
  batches: PreparedBatch[]
  fallbackSingles: StaticMeshPlanInput[]
  held: CachedGeometryEntry[]
  merged: THREE.BufferGeometry[]
}

function editableGeometry(node: MeshSceneNode): EditableGeometry | null {
  return isModelGeometry(node.geometry) ? null : node.geometry
}

function preparePlan(
  groups: {
    instanced: readonly InstancedMeshGroup[]
    batches: readonly StaticBatchGroup[]
  },
  matrices: ReadonlyMap<string, THREE.Matrix4>,
): PreparedPlan {
  const held: CachedGeometryEntry[] = []
  const merged: THREE.BufferGeometry[] = []
  const preparedInstanced: PreparedInstanced[] = []
  const preparedBatches: PreparedBatch[] = []
  const fallbackSingles: StaticMeshPlanInput[] = []

  for (const group of groups.instanced) {
    const node = group.items[0]?.node
    const geometry = node ? editableGeometry(node) : null
    if (!geometry) {
      fallbackSingles.push(...group.items)
      continue
    }
    const entry = acquireCachedGeometry(geometry, { preview: false })
    held.push(entry)
    preparedInstanced.push({ group, geometry: entry.geometry })
  }

  for (const group of groups.batches) {
    const entries: Array<{ geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = []
    const leases: CachedGeometryEntry[] = []
    let valid = true
    for (const item of group.items) {
      const geometry = editableGeometry(item.node)
      const matrix = matrices.get(item.node.id)
      if (!geometry || !matrix) {
        valid = false
        break
      }
      const lease = acquireCachedGeometry(geometry, { preview: false })
      leases.push(lease)
      entries.push({ geometry: lease.geometry, matrix })
    }

    const batchGeometry = valid ? mergeStaticGeometry(entries) : null
    for (const lease of leases) releaseCachedGeometry(lease)

    if (!batchGeometry) {
      fallbackSingles.push(...group.items)
      continue
    }
    merged.push(batchGeometry)
    preparedBatches.push({ group, geometry: batchGeometry })
  }

  return {
    instanced: preparedInstanced,
    batches: preparedBatches,
    fallbackSingles,
    held,
    merged,
  }
}

/**
 * D13.3/D13.4：分享页批处理层。
 * 实例化优先，剩余不透明网格按材质静态合批；单例、透明与模型仍走 ViewerMesh。
 */
export function OptimizedMeshLayer({
  scene,
  lodEnabled,
  materialEnvMapIntensity,
  excludeNodeIds,
}: {
  scene: Scene
  lodEnabled: boolean
  materialEnvMapIntensity: Record<string, number>
  excludeNodeIds?: ReadonlySet<string>
}) {
  const placements = useMemo(
    () => collectSharePlacements(scene, lodEnabled, excludeNodeIds),
    [scene, lodEnabled, excludeNodeIds],
  )
  const plan = useMemo(
    () => planStaticRender(placements.map((placement) => placement.item)),
    [placements],
  )
  const matrices = useMemo(
    () => new Map(placements.map((placement) => [placement.item.node.id, placement.matrix])),
    [placements],
  )
  const [prepared, setPrepared] = useState<PreparedPlan | null>(null)

  useEffect(() => {
    const next = preparePlan(plan, matrices)
    setPrepared(next)
    return () => {
      setPrepared(null)
      for (const entry of next.held) releaseCachedGeometry(entry)
      for (const geometry of next.merged) geometry.dispose()
    }
  }, [plan, matrices])

  const singles = prepared ? [...plan.singles, ...prepared.fallbackSingles] : plan.singles

  return (
    <>
      {singles.map((item) => (
        <group key={item.node.id} matrixAutoUpdate={false} matrix={matrices.get(item.node.id)}>
          <ViewerMesh
            node={item.node}
            scene={scene}
            envMapIntensity={
              item.node.materialId ? (materialEnvMapIntensity[item.node.materialId] ?? 1) : 1
            }
            materialEnvMapIntensity={materialEnvMapIntensity}
            lodEnabled={lodEnabled}
          />
        </group>
      ))}
      {prepared?.instanced.map((entry) => (
        <InstancedGroupView
          key={entry.group.key}
          group={entry.group}
          geometry={entry.geometry}
          scene={scene}
          matrices={matrices}
          materialEnvMapIntensity={materialEnvMapIntensity}
        />
      ))}
      {prepared?.batches.map((entry) => (
        <StaticBatchView
          key={entry.group.key}
          group={entry.group}
          geometry={entry.geometry}
          scene={scene}
          materialEnvMapIntensity={materialEnvMapIntensity}
        />
      ))}
    </>
  )
}

function InstancedGroupView({
  group,
  geometry,
  scene,
  matrices,
  materialEnvMapIntensity,
}: {
  group: InstancedMeshGroup
  geometry: THREE.BufferGeometry
  scene: Scene
  matrices: ReadonlyMap<string, THREE.Matrix4>
  materialEnvMapIntensity: Record<string, number>
}) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  const material = group.materialId ? scene.materials[group.materialId] : undefined

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    group.items.forEach((item, index) => {
      const matrix = matrices.get(item.node.id)
      if (matrix) mesh.setMatrixAt(index, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingBox()
    mesh.computeBoundingSphere()
    invalidate()
  }, [group, matrices, invalidate])

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined as unknown as THREE.Material, group.items.length]}
      castShadow={group.castShadow}
      receiveShadow={group.receiveShadow}
    >
      <MeshMaterialView
        material={material}
        envMapIntensity={group.materialId ? (materialEnvMapIntensity[group.materialId] ?? 1) : 1}
        transparentOverride={false}
      />
    </instancedMesh>
  )
}

function StaticBatchView({
  group,
  geometry,
  scene,
  materialEnvMapIntensity,
}: {
  group: StaticBatchGroup
  geometry: THREE.BufferGeometry
  scene: Scene
  materialEnvMapIntensity: Record<string, number>
}) {
  const material = group.materialId ? scene.materials[group.materialId] : undefined
  return (
    <mesh castShadow={group.castShadow} receiveShadow={group.receiveShadow}>
      <primitive object={geometry} attach="geometry" />
      <MeshMaterialView
        material={material}
        envMapIntensity={group.materialId ? (materialEnvMapIntensity[group.materialId] ?? 1) : 1}
        transparentOverride={false}
      />
    </mesh>
  )
}
