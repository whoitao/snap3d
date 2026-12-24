'use client'

import {
  isLodEligible,
  isModelGeometry,
  type MeshSceneNodeV3,
  type Scene,
  type SceneMaterial,
  type SceneNode,
  type SceneV3,
} from '@snap3d/scene'
import { useRef } from 'react'
import type * as THREE from 'three'

import { useEvaluatedMeshGeometry } from '../scene/use-evaluated-geometry'
import { useModelMesh } from '../scene/use-model-mesh'
import { useDistanceLod } from '../scene/use-distance-lod'
import { useSharedGeometry } from '../scene/use-shared-geometry'
import { MeshMaterialView } from '../scene/mesh-material'

export function ViewerMesh({
  node,
  scene,
  envMapIntensity,
  materialEnvMapIntensity,
  lodEnabled,
}: {
  node: Extract<SceneNode, { type: 'mesh' }>
  scene: Scene
  envMapIntensity: number
  materialEnvMapIntensity?: Record<string, number>
  lodEnabled: boolean
}) {
  const v3Node = node as unknown as MeshSceneNodeV3
  const modelGeometry = isModelGeometry(node.geometry) ? node.geometry : null
  const modelMesh = useModelMesh(modelGeometry?.modelId ?? '', modelGeometry?.meshKey ?? '')
  const meshRef = useRef<THREE.Mesh>(null)
  const evaluated = useEvaluatedMeshGeometry(v3Node, scene as unknown as SceneV3)
  const lodEligible = !modelGeometry && !evaluated.needsEvaluation && isLodEligible(node.geometry)
  const lodTier = useDistanceLod(meshRef, lodEnabled && lodEligible, 'full')
  const preview = lodEnabled && lodEligible && lodTier === 'preview'
  const baseGeometry = useSharedGeometry(
    modelGeometry || evaluated.needsEvaluation ? null : node.geometry,
    { preview },
  )
  const resolvedGeometry = evaluated.needsEvaluation
    ? evaluated.geometry
    : modelGeometry
      ? modelMesh.geometry
      : baseGeometry

  if (modelGeometry && modelMesh.status === 'missing') {
    return (
      <mesh
        castShadow={node.castShadow}
        receiveShadow={node.receiveShadow}
        userData={{ nodeId: node.id }}
      >
        <boxGeometry args={[0.4, 0.4, 0.4]} />
        <meshBasicMaterial color="#ef4444" wireframe />
      </mesh>
    )
  }
  if (!resolvedGeometry) return null

  const slotIds = v3Node.materialSlots?.length ? v3Node.materialSlots : null
  const material = node.materialId ? scene.materials[node.materialId] : undefined

  return (
    <mesh
      ref={meshRef}
      castShadow={node.castShadow}
      receiveShadow={node.receiveShadow}
      userData={{ nodeId: node.id }}
    >
      <primitive object={resolvedGeometry} attach="geometry" />
      {slotIds ? (
        slotIds.map((id, index) => {
          const slotMaterial = scene.materials[id] as SceneMaterial | undefined
          return (
            <MeshMaterialView
              key={`${node.id}:${index}`}
              material={slotMaterial}
              envMapIntensity={materialEnvMapIntensity?.[id] ?? 1}
              attach={`material-${index}`}
            />
          )
        })
      ) : (
        <MeshMaterialView
          material={material}
          envMapIntensity={
            materialEnvMapIntensity && node.materialId
              ? (materialEnvMapIntensity[node.materialId] ?? envMapIntensity)
              : envMapIntensity
          }
        />
      )}
    </mesh>
  )
}
