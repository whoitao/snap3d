'use client'

import {
  getNode,
  resolveRenderProfile,
  type CameraSceneNode,
  type RenderProfileEnvironmentPreset,
  type Scene,
} from '@snap3d/scene'
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

import { RenderProfileStage } from '@/components/scene/render-profile-stage'
import { ReadonlyScene } from '@/components/scene/readonly-scene'

import { useEditorRenderSettings } from './render-settings'

/**
 * D9.8：画中画预览，跟随活动相机（看穿时跟随看穿相机）。
 * 只读渲染、低分辨率、关闭后处理，避免与主画布重复付出合成开销。
 */
export function CameraPip({
  scene,
  environments,
  onClose,
  label,
  cameraId,
}: {
  scene: Scene
  environments: readonly RenderProfileEnvironmentPreset[]
  onClose: () => void
  label: string
  /** 看穿时传看穿相机；缺省使用活动相机。 */
  cameraId?: string | null
}) {
  const settings = useEditorRenderSettings()
  const resolvedCameraId = cameraId ?? scene.editor.activeCameraId
  const node = resolvedCameraId ? getNode(scene, resolvedCameraId) : null
  const cameraNode = node?.type === 'camera' ? node : null

  const profile = useMemo(() => {
    const base = resolveRenderProfile(
      scene,
      { environments },
      {
        postProcessing: { enabled: false },
        shadows: { type: settings.shadowType, radius: settings.shadowRadius },
        ...(settings.environmentIntensity !== null
          ? { environmentIntensity: settings.environmentIntensity }
          : {}),
      },
    )
    return { ...base, postProcessing: { ...base.postProcessing, enabled: false } }
  }, [
    scene,
    environments,
    settings.shadowType,
    settings.shadowRadius,
    settings.environmentIntensity,
  ])

  if (!cameraNode || !cameraNode.visible) return null

  const { camera } = cameraNode
  const orthographic = camera.kind === 'orthographic'

  return (
    <div className="editor-pip" role="img" aria-label={label}>
      <Canvas
        key={`${cameraNode.id}:${camera.kind}`}
        shadows={profile.shadows.enabled}
        dpr={[1, 1.25]}
        frameloop="always"
        orthographic={orthographic}
        camera={
          {
            position: cameraNode.transform.position,
            fov: camera.fov,
            near: camera.near,
            far: camera.far,
            zoom: camera.zoom ?? 1,
          } as never
        }
        gl={{ antialias: true, preserveDrawingBuffer: false }}
      >
        <RenderProfileStage profile={profile} />
        <ReadonlyScene
          scene={scene}
          shadows={profile.shadows}
          materialEnvMapIntensity={settings.materialEnvMapIntensity}
          hemisphereGroundColors={settings.hemisphereGroundColors}
        />
        <PipCameraSync node={cameraNode} />
      </Canvas>
      <button
        type="button"
        className="editor-pip__close"
        title={label}
        aria-label={label}
        onClick={onClose}
      >
        ×
      </button>
    </div>
  )
}

function PipCameraSync({ node }: { node: CameraSceneNode }) {
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const config = node.camera

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = config.fov
      camera.near = config.near
      camera.far = config.far
      camera.updateProjectionMatrix()
    } else if (camera instanceof THREE.OrthographicCamera) {
      camera.near = config.near
      camera.far = config.far
      camera.zoom = config.zoom ?? 1
      camera.updateProjectionMatrix()
    }

    camera.position.fromArray(node.transform.position)
    camera.lookAt(new THREE.Vector3().fromArray(config.target))
    camera.updateMatrixWorld()
  }, [camera, node.transform.position, config, size.width, size.height])

  return null
}
