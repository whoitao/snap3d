'use client'

import type {
  RenderProfile,
  RenderProfileFog,
  RenderProfileLight,
  RenderProfileShadows,
} from '@snap3d/scene'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

import { SceneBackground } from '@/components/scene-background'
import { EnvironmentMap } from './environment-map'
import { PostProcessing } from './post-processing'

/**
 * 三端共享的 R3F 渲染舞台（A3）。
 * 只消费 `resolveRenderProfile` 的结果：背景、环境预设灯、地面、雾、
 * toneMapping/曝光、阴影参数。场景灯节点仍由各自查看器按层级渲染，
 * 避免同一盏灯重复出现（环境灯 source='environment'，场景灯 source='scene'）。
 */
export interface RenderProfileStageProps {
  profile: RenderProfile
  /** 地面高度偏移：编辑器 0，分享页 -0.002 防止与模型底板 z-fighting。 */
  groundOffset?: number
  /** 编辑器需要地面作为拖放/取消选择的热区。 */
  interactiveGround?: boolean
  onGroundPointerDown?: (event: ThreeEvent<PointerEvent>) => void
  onEnvironmentError?: (url: string) => void
}

export function RenderProfileStage({
  profile,
  groundOffset = -0.002,
  interactiveGround = false,
  onGroundPointerDown,
  onEnvironmentError,
}: RenderProfileStageProps) {
  const environmentLights = useMemo(
    () => profile.lights.filter((light) => light.source === 'environment'),
    [profile.lights],
  )

  return (
    <>
      <SceneBackground background={profile.background} intensity={profile.background.intensity} />
      <RendererSettings profile={profile} />
      <ProfileFog fog={profile.fog} />
      {profile.environment.environmentMapUrl && (
        <EnvironmentMap
          url={profile.environment.environmentMapUrl}
          intensity={profile.environment.environmentIntensity}
          onError={onEnvironmentError}
        />
      )}
      <PostProcessing
        config={profile.postProcessing}
        toneMapping={profile.environment.toneMapping}
        exposure={profile.environment.exposure}
      />

      {environmentLights.map((light) => (
        <ProfileLight key={light.id} light={light} shadows={profile.shadows} />
      ))}

      {profile.ground.enabled && (
        <mesh
          rotation-x={-Math.PI / 2}
          position={[0, groundOffset, 0]}
          receiveShadow
          userData={interactiveGround ? { snapSurface: true } : undefined}
          onPointerDown={onGroundPointerDown}
        >
          <planeGeometry args={[profile.ground.size, profile.ground.size]} />
          <meshStandardMaterial
            color={profile.ground.color}
            roughness={profile.ground.roughness}
            metalness={profile.ground.metalness}
          />
        </mesh>
      )}
    </>
  )
}

function RendererSettings({ profile }: { profile: RenderProfile }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)

  useEffect(() => {
    const mapping: Record<RenderProfile['environment']['toneMapping'], THREE.ToneMapping> = {
      ACESFilmic: THREE.ACESFilmicToneMapping,
      AgX: THREE.AgXToneMapping,
      Neutral: THREE.NeutralToneMapping,
      Linear: THREE.LinearToneMapping,
      Reinhard: THREE.ReinhardToneMapping,
      Cineon: THREE.CineonToneMapping,
    }

    gl.toneMapping = mapping[profile.environment.toneMapping] ?? THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = profile.environment.exposure
  }, [gl, profile.environment.exposure, profile.environment.toneMapping])

  // D10.7：阴影类型/半径实时生效；切换 VSM/PCFSoft 需重建阴影着色器。
  useEffect(() => {
    gl.shadowMap.enabled = profile.shadows.enabled
    gl.shadowMap.type = profile.shadows.type === 'vsm' ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap
    gl.shadowMap.needsUpdate = true
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : mesh.material
          ? [mesh.material]
          : []
      for (const material of materials) material.needsUpdate = true
    })
  }, [gl, scene, profile.shadows.enabled, profile.shadows.type])

  return null
}

function ProfileFog({ fog }: { fog: RenderProfileFog }) {
  if (!fog.enabled) return null
  if (fog.type === 'exponential') {
    return <fogExp2 attach="fog" args={[fog.color, fog.density]} />
  }
  return <fog attach="fog" args={[fog.color, fog.near, fog.far]} />
}

function ProfileLight({
  light,
  shadows,
}: {
  light: RenderProfileLight
  shadows: RenderProfileShadows
}) {
  const target = useMemo(() => new THREE.Object3D(), [])

  useEffect(() => {
    target.position.fromArray(light.target)
    target.updateMatrixWorld()
  }, [light.target, target])

  const castShadow = shadows.enabled && light.castShadow
  const shadowProps = {
    'shadow-mapSize-width': shadows.mapSize,
    'shadow-mapSize-height': shadows.mapSize,
    'shadow-bias': shadows.bias,
    'shadow-normalBias': shadows.normalBias,
    'shadow-radius': shadows.radius,
  } as const

  if (light.kind === 'ambient') {
    return <ambientLight color={light.color} intensity={light.intensity} />
  }

  if (light.kind === 'hemisphere') {
    return (
      <hemisphereLight
        color={light.color}
        groundColor={light.groundColor}
        intensity={light.intensity}
      />
    )
  }

  if (light.kind === 'point') {
    return (
      <pointLight
        color={light.color}
        intensity={light.intensity}
        position={light.position}
        distance={light.distance ?? 0}
        castShadow={castShadow}
        {...shadowProps}
      />
    )
  }

  if (light.kind === 'spot') {
    return (
      <>
        <spotLight
          color={light.color}
          intensity={light.intensity}
          position={light.position}
          target={target}
          distance={light.distance ?? 0}
          angle={light.angle ?? Math.PI / 6}
          penumbra={light.penumbra ?? 0.3}
          castShadow={castShadow}
          {...shadowProps}
        />
        <primitive object={target} />
      </>
    )
  }

  return (
    <>
      <directionalLight
        color={light.color}
        intensity={light.intensity}
        position={light.position}
        target={target}
        castShadow={castShadow}
        {...shadowProps}
      />
      <primitive object={target} />
    </>
  )
}
