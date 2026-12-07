'use client'

import type { EditableGeometry } from '@snap3d/shared'
import type {
  InstancedMeshGroup,
  MeshSceneNode,
  Scene,
  SceneMaterial,
  SceneNode,
  StaticBatchGroup,
  StaticMeshPlanInput,
} from '@snap3d/scene'
import {
  acquireCachedGeometry,
  geometryCacheKey,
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

export interface MeshPlacement {
  item: StaticMeshPlanInput
  matrix: THREE.Matrix4
}

function materialPotentiallyTransparent(material: SceneMaterial | undefined): boolean {
  if ((material?.opacity ?? 1) < 1) return true
  return Boolean(material?.alphaMap) && (material?.alphaTest ?? 0) <= 0
}

/**
 * 把场景树展开成世界矩阵下的 mesh 列表。
 * group/mesh 的层级变换都在这里烘焙；模型与透明材质不参与批处理。
 * `excludeNodeIds` 用于把自动门等需要单独驱动的网格留给专属渲染层。
 */
export function collectSharePlacements(
  scene: Scene,
  lodEnabled: boolean,
  excludeNodeIds?: ReadonlySet<string>,
): MeshPlacement[] {
  const children = new Map<string | null, SceneNode[]>()
  for (const node of scene.nodes) {
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const result: MeshPlacement[] = []
  const root = new THREE.Matrix4()

  const visit = (node: SceneNode, parent: THREE.Matrix4, visible: boolean) => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3().fromArray(node.transform.position as number[]),
      new THREE.Quaternion().fromArray(node.transform.rotation as number[]),
      new THREE.Vector3().fromArray(node.transform.scale as number[]),
    )
    const world = new THREE.Matrix4().multiplyMatrices(parent, local)
    const nodeVisible = visible && node.visible

    if (node.type === 'mesh' && nodeVisible) {
      const excluded = excludeNodeIds !== undefined && excludeNodeIds.has(node.id)
      if (!excluded) {
        const geometry = node.geometry
        const model = isModelGeometry(geometry)
        const material = node.materialId ? scene.materials[node.materialId] : undefined
        const geometryKey = model ? null : geometryCacheKey(geometry, { preview: false })
        const mirrored = world.determinant() < 0
        const lodConflict = lodEnabled && !model && geometry.kind === 'procedural'
        result.push({
          matrix: world,
          item: {
            node,
            geometryKey,
            transparent: materialPotentiallyTransparent(material),
            batchable: !model && !mirrored && !lodConflict,
          },
        })
      }
    }

    for (const child of children.get(node.id) ?? []) {
      visit(child, world, nodeVisible)
    }
  }

  for (const node of children.get(null) ?? []) visit(node, root, true)
  return result
}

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
