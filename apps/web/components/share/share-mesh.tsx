'use client'

import { isLodEligible, isModelGeometry, type Scene, type SceneNode } from '@snap3d/scene'
import { useRef } from 'react'
import type * as THREE from 'three'

import { useModelMesh } from '../scene/use-model-mesh'
import { useDistanceLod } from '../scene/use-distance-lod'
import { useSharedGeometry } from '../scene/use-shared-geometry'
import { MeshMaterialView } from '../scene/mesh-material'

export function ViewerMesh({
  node,
  scene,
  envMapIntensity,
  lodEnabled,
}: {
  node: Extract<SceneNode, { type: 'mesh' }>
  scene: Scene
  envMapIntensity: number
  lodEnabled: boolean
}) {
  const modelGeometry = isModelGeometry(node.geometry) ? node.geometry : null
  const modelMesh = useModelMesh(modelGeometry?.modelId ?? '', modelGeometry?.meshKey ?? '')
  const meshRef = useRef<THREE.Mesh>(null)
  const lodEligible = !modelGeometry && isLodEligible(node.geometry)
  const lodTier = useDistanceLod(meshRef, lodEnabled && lodEligible, 'full')
  const geometry = useSharedGeometry(modelGeometry ? null : node.geometry, {
    preview: lodEnabled && lodEligible && lodTier === 'preview',
  })

  const material = node.materialId ? scene.materials[node.materialId] : undefined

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
  if (!geometry) return null

  return (
    <mesh
      ref={meshRef}
      castShadow={node.castShadow}
      receiveShadow={node.receiveShadow}
      userData={{ nodeId: node.id }}
    >
      <primitive object={geometry} attach="geometry" />
      <MeshMaterialView material={material} envMapIntensity={envMapIntensity} />
    </mesh>
  )
}
