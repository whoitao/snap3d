'use client'

import { Canvas, useThree } from '@react-three/fiber'
import { createDefaultScene, resolveRenderProfile, type SceneMaterial } from '@snap3d/scene'
import type { EditableGeometry } from '@snap3d/shared'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import { MeshMaterialView } from '@/components/scene/mesh-material'
import { RenderProfileStage } from '@/components/scene/render-profile-stage'
import { useSharedGeometry } from '@/components/scene/use-shared-geometry'

declare global {
  interface Window {
    __SNAP3D_LOD_RESULT__?: {
      preview: boolean
      triangles: number
      vertices: number
    }
    __SNAP3D_LOD_DONE__?: boolean
  }
}

/** 高细分旋转体：全精度 64×48，预览档减半，便于观察切档差异。 */
const LOD_GEOMETRY: EditableGeometry = {
  kind: 'procedural',
  shape: 'surfaceOfRevolution',
  profile: 'vase',
  params: { radius: 0.8, height: 1.4, radialSegments: 64, heightSegments: 48 },
}

export function LodRunner({ preview }: { preview: boolean }) {
  const scene = useMemo(() => createDefaultScene({ projectType: 'generic' }), [])
  const profile = useMemo(() => resolveRenderProfile(scene, { environments: [] }), [scene])
  const materialId = Object.keys(scene.materials)[0]
  const material = materialId ? scene.materials[materialId] : undefined

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000' }}>
      <Canvas
        shadows={profile.shadows.enabled}
        dpr={1}
        camera={{ position: [2.6, 1.7, 4.4], fov: 45, near: 0.1, far: 100 }}
        gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
      >
        <LookAt />
        <RenderProfileStage profile={profile} groundOffset={0} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 8, 6]} intensity={2} castShadow />
        <LodMesh preview={preview} material={material} />
      </Canvas>
      <div
        style={{
          position: 'absolute',
          left: 16,
          top: 16,
          color: '#9fb3c8',
          font: '12px/1.5 ui-monospace, monospace',
          pointerEvents: 'none',
        }}
      >
        D13.5 LOD · {preview ? 'preview' : 'full'} · surfaceOfRevolution 64×48
      </div>
    </div>
  )
}

function LookAt() {
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    camera.lookAt(new THREE.Vector3(0, 0.55, 0))
    camera.updateProjectionMatrix()
  }, [camera])
  return null
}

function LodMesh({ preview, material }: { preview: boolean; material: SceneMaterial | undefined }) {
  const geometry = useSharedGeometry(LOD_GEOMETRY, { preview })
  const reported = useRef(false)

  useEffect(() => {
    if (!geometry) return
    const position = geometry.getAttribute('position')
    const index = geometry.getIndex()
    window.__SNAP3D_LOD_RESULT__ = {
      preview,
      triangles: index ? index.count / 3 : position.count / 3,
      vertices: position.count,
    }
    if (!reported.current) {
      reported.current = true
      window.__SNAP3D_LOD_DONE__ = true
    }
  }, [geometry, preview])

  if (!geometry) return null

  return (
    <mesh castShadow receiveShadow>
      <primitive object={geometry} attach="geometry" />
      <MeshMaterialView material={material} transparentOverride={false} />
    </mesh>
  )
}
