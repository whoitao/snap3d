'use client'

import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { PublicEnvironment, PublicSharedShowcase } from '@snap3d/shared'
import {
  detectSceneVersionGate,
  getNode,
  normalizeSceneForRuntime,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  resolveRenderProfile,
  SCENE_V3_SCHEMA_VERSION,
  sceneV3RenderOverrides,
  type LightSceneNode,
  type RenderProfileShadows,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'

import { useWebPreferences } from '@/components/preferences-provider'
import { RenderProfileStage } from '@/components/scene/render-profile-stage'
import { SceneVersionGate } from '@/components/scene-version-gate'
import { OptimizedMeshLayer } from './optimized-mesh-layer'
import { ViewerMesh } from './share-mesh'

type ShareMode = 'orbit' | 'walk' | 'tour'

interface MoveState {
  forward: number
  right: number
}

export function ShareViewer({
  showcase,
  environments,
}: {
  showcase: PublicSharedShowcase
  environments: readonly PublicEnvironment[]
}) {
  // Q1：v3 快照必须在 normalize 之前拦截，旧客户端不能静默降级渲染。
  const gate = detectSceneVersionGate(showcase.scene, SCENE_V3_SCHEMA_VERSION)
  if (gate) return <SceneVersionGate gate={gate} backTo="home" />

  return <ShareSceneViewer showcase={showcase} environments={environments} />
}

function ShareSceneViewer({
  showcase,
  environments,
}: {
  showcase: PublicSharedShowcase
  environments: readonly PublicEnvironment[]
}) {
  const { messages } = useWebPreferences()
  // 发布快照可能仍是 v1/v2；v3 读取为“v2 底稿 + 展示字段”，三端共用同一份效果。
  const runtime = useMemo(() => normalizeSceneForRuntime(showcase.scene), [showcase.scene])
  const { scene, presentation } = runtime
  // 与编辑器/GLB 导出共用同一份 RenderProfile：预设灯、背景、曝光、地面、阴影、雾。
  const profile = useMemo(
    () => resolveRenderProfile(scene, { environments }, sceneV3RenderOverrides(presentation)),
    [scene, environments, presentation],
  )

  const [mode, setMode] = useState<ShareMode>('orbit')
  const [tourPlaying, setTourPlaying] = useState(true)
  const [lodEnabled, setLodEnabled] = useState(false)
  const moveRef = useRef<MoveState>({ forward: 0, right: 0 })
  const hasProcedural = useMemo(
    () => scene.nodes.some((node) => node.type === 'mesh' && node.geometry.kind === 'procedural'),
    [scene.nodes],
  )

  const cameras = useMemo(() => scene.nodes.filter((node) => node.type === 'camera'), [scene.nodes])
  const [cameraId, setCameraId] = useState<string | null>(
    scene.editor.activeCameraId ?? cameras[0]?.id ?? null,
  )
  useEffect(() => {
    setCameraId(scene.editor.activeCameraId ?? cameras[0]?.id ?? null)
  }, [scene, cameras])

  const cameraNode = getNode(scene, cameraId)
  const selectedCamera = cameraNode?.type === 'camera' ? cameraNode : null
  const startPosition: [number, number, number] = selectedCamera
    ? selectedCamera.transform.position
    : [2.4, 1.6, 3.2]
  const target: [number, number, number] =
    selectedCamera?.type === 'camera' ? selectedCamera.camera.target : [0, 0.9, 0]
  const fov = selectedCamera?.type === 'camera' ? selectedCamera.camera.fov : 35
  const orthographic = selectedCamera?.camera.kind === 'orthographic'
  const zoom = selectedCamera?.camera.zoom ?? 1
  const near = selectedCamera?.camera.near ?? 0.1
  const far = selectedCamera?.camera.far ?? 200

  const modeLabels: Record<ShareMode, string> = {
    orbit: messages.shareModeOrbit,
    walk: messages.shareModeWalk,
    tour: messages.shareModeTour,
  }

  const hint =
    mode === 'orbit'
      ? messages.shareOrbitHint
      : mode === 'walk'
        ? messages.shareWalkHint
        : messages.shareTourHint

  const setMove = (forward: number, right: number) => {
    moveRef.current = { forward, right }
  }

  return (
    <div className="share-viewer">
      <div className="share-canvas">
        <Canvas
          key={`${cameraId ?? 'default'}:${selectedCamera?.camera.kind ?? 'perspective'}`}
          shadows={profile.shadows.enabled}
          dpr={[1, 1.75]}
          orthographic={orthographic}
          camera={
            {
              position: startPosition,
              fov,
              near,
              far,
              zoom,
            } as never
          }
          gl={{ antialias: true, preserveDrawingBuffer: false }}
        >
          <RenderProfileStage profile={profile} />

          <group>
            {scene.nodes
              .filter((node) => node.parentId === null)
              .map((node) => (
                <ViewerNode
                  key={node.id}
                  node={node}
                  scene={scene}
                  shadows={profile.shadows}
                  materialEnvMapIntensity={presentation.materialEnvMapIntensity}
                  hemisphereGroundColors={presentation.hemisphereGroundColors}
                  skipMeshes
                />
              ))}
            <OptimizedMeshLayer
              scene={scene}
              lodEnabled={lodEnabled}
              materialEnvMapIntensity={presentation.materialEnvMapIntensity}
            />
          </group>

          {mode === 'orbit' && (
            <OrbitRig
              key={`${cameraId ?? 'default'}:${orthographic ? 'ortho' : 'persp'}`}
              start={startPosition}
              target={target}
            />
          )}
          {mode === 'walk' && <WalkRig start={startPosition} target={target} moveRef={moveRef} />}
          {mode === 'tour' && (
            <TourRig start={startPosition} target={target} playing={tourPlaying} />
          )}
        </Canvas>
      </div>

      <header className="share-overlay share-header">
        <div>
          <h1>{showcase.name}</h1>
          <p className="muted">
            {showcase.owner.displayName} · {showcase.projectType.name}
          </p>
          {showcase.description && <p className="share-desc">{showcase.description}</p>}
        </div>
      </header>

      <div className="share-overlay share-controls">
        <div className="share-modes" role="tablist">
          {(['orbit', 'walk', 'tour'] as const).map((value) => (
            <button
              type="button"
              key={value}
              role="tab"
              aria-selected={mode === value}
              className={mode === value ? 'share-mode is-active' : 'share-mode'}
              onClick={() => {
                setMove(0, 0)
                setMode(value)
              }}
            >
              {modeLabels[value]}
            </button>
          ))}
        </div>

        {hasProcedural && (
          <label className="share-lod-toggle">
            <input
              type="checkbox"
              checked={lodEnabled}
              onChange={(event) => setLodEnabled(event.target.checked)}
            />
            <span>{messages.shareExperimentalLod}</span>
            <span className="share-experimental-tag">{messages.editorExperimentalBadge}</span>
          </label>
        )}

        {cameras.length > 1 && (
          <label className="share-camera-select">
            <span>{messages.shareCameraLabel}</span>
            <select
              value={cameraId ?? ''}
              onChange={(event) => setCameraId(event.target.value || null)}
            >
              {cameras.map((camera) => (
                <option key={camera.id} value={camera.id}>
                  {camera.name}
                  {camera.type === 'camera'
                    ? ` · ${
                        camera.camera.kind === 'orthographic'
                          ? messages.editorCameraOrthographic
                          : messages.editorCameraPerspective
                      }`
                    : ''}
                </option>
              ))}
            </select>
          </label>
        )}

        {mode === 'tour' && (
          <button
            type="button"
            className="button button-ghost button-sm"
            onClick={() => setTourPlaying((value) => !value)}
          >
            {tourPlaying ? messages.shareTourPause : messages.shareTourPlay}
          </button>
        )}

        <span className="share-hint">{hint}</span>

        {mode === 'walk' && (
          <div className="share-dpad" aria-label={messages.shareModeWalk}>
            <button
              type="button"
              className="share-dpad-button share-dpad-up"
              onPointerDown={(event) => {
                event.preventDefault()
                setMove(1, 0)
              }}
              onPointerUp={() => setMove(0, 0)}
              onPointerLeave={() => setMove(0, 0)}
              onPointerCancel={() => setMove(0, 0)}
            >
              ↑
            </button>
            <button
              type="button"
              className="share-dpad-button share-dpad-left"
              onPointerDown={(event) => {
                event.preventDefault()
                setMove(0, -1)
              }}
              onPointerUp={() => setMove(0, 0)}
              onPointerLeave={() => setMove(0, 0)}
              onPointerCancel={() => setMove(0, 0)}
            >
              ←
            </button>
            <button
              type="button"
              className="share-dpad-button share-dpad-down"
              onPointerDown={(event) => {
                event.preventDefault()
                setMove(-1, 0)
              }}
              onPointerUp={() => setMove(0, 0)}
              onPointerLeave={() => setMove(0, 0)}
              onPointerCancel={() => setMove(0, 0)}
            >
              ↓
            </button>
            <button
              type="button"
              className="share-dpad-button share-dpad-right"
              onPointerDown={(event) => {
                event.preventDefault()
                setMove(0, 1)
              }}
              onPointerUp={() => setMove(0, 0)}
              onPointerLeave={() => setMove(0, 0)}
              onPointerCancel={() => setMove(0, 0)}
            >
              →
            </button>
          </div>
        )}
      </div>

      <span className="share-readonly">{messages.shareNoEditHint}</span>
    </div>
  )
}

function ViewerNode({
  node,
  scene,
  shadows,
  materialEnvMapIntensity,
  hemisphereGroundColors,
  skipMeshes = false,
}: {
  node: SceneNode
  scene: Scene
  shadows: RenderProfileShadows
  materialEnvMapIntensity: Record<string, number>
  hemisphereGroundColors: Record<string, string>
  skipMeshes?: boolean
}) {
  const children = scene.nodes.filter((child) => child.parentId === node.id)

  return (
    <group
      name={node.name}
      position={node.transform.position}
      quaternion={node.transform.rotation}
      scale={node.transform.scale}
      visible={node.visible}
    >
      {!skipMeshes && node.type === 'mesh' && (
        <ViewerMesh
          node={node}
          scene={scene}
          envMapIntensity={node.materialId ? (materialEnvMapIntensity[node.materialId] ?? 1) : 1}
          lodEnabled={false}
        />
      )}
      {node.type === 'light' && (
        <ViewerLight node={node} shadows={shadows} groundColor={hemisphereGroundColors[node.id]} />
      )}
      {children.map((child) => (
        <ViewerNode
          key={child.id}
          node={child}
          scene={scene}
          shadows={shadows}
          materialEnvMapIntensity={materialEnvMapIntensity}
          hemisphereGroundColors={hemisphereGroundColors}
          skipMeshes={skipMeshes}
        />
      ))}
    </group>
  )
}

function ViewerLight({
  node,
  shadows,
  groundColor = RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
}: {
  node: LightSceneNode
  shadows: RenderProfileShadows
  groundColor?: string
}) {
  const relativeTarget = useMemo<[number, number, number]>(
    () => [
      node.light.target[0] - node.transform.position[0],
      node.light.target[1] - node.transform.position[1],
      node.light.target[2] - node.transform.position[2],
    ],
    [node.light.target, node.transform.position],
  )
  const target = useMemo(() => new THREE.Object3D(), [])

  useEffect(() => {
    target.position.fromArray(relativeTarget)
    target.updateMatrixWorld()
  }, [relativeTarget, target])

  const light = node.light
  const castShadow = shadows.enabled && light.castShadow
  const shadowProps = {
    'shadow-mapSize-width': shadows.mapSize,
    'shadow-mapSize-height': shadows.mapSize,
    'shadow-bias': shadows.bias,
    'shadow-normalBias': shadows.normalBias,
    'shadow-radius': shadows.radius,
  } as const

  return (
    <>
      {light.kind === 'ambient' && <ambientLight color={light.color} intensity={light.intensity} />}
      {light.kind === 'hemisphere' && (
        <hemisphereLight
          color={light.color}
          groundColor={groundColor}
          intensity={light.intensity}
        />
      )}
      {light.kind === 'directional' && (
        <directionalLight
          color={light.color}
          intensity={light.intensity}
          castShadow={castShadow}
          target={target}
          {...shadowProps}
        />
      )}
      {light.kind === 'point' && (
        <pointLight
          color={light.color}
          intensity={light.intensity}
          distance={light.distance}
          castShadow={castShadow}
          {...shadowProps}
        />
      )}
      {light.kind === 'spot' && (
        <spotLight
          color={light.color}
          intensity={light.intensity}
          angle={light.angle ?? Math.PI / 6}
          penumbra={light.penumbra ?? 0.3}
          distance={light.distance}
          castShadow={castShadow}
          target={target}
          {...shadowProps}
        />
      )}
    </>
  )
}

function OrbitRig({
  start,
  target,
}: {
  start: [number, number, number]
  target: [number, number, number]
}) {
  const camera = useThree((state) => state.camera)
  const targetVector = useMemo(() => new THREE.Vector3(...target), [target])

  useEffect(() => {
    camera.position.set(...start)
    camera.lookAt(targetVector)
  }, [camera, start, targetVector])

  return (
    <OrbitControls
      makeDefault
      target={targetVector}
      minDistance={0.8}
      maxDistance={30}
      enablePan={false}
      enableDamping
    />
  )
}

function WalkRig({
  start,
  target,
  moveRef,
}: {
  start: [number, number, number]
  target: [number, number, number]
  moveRef: RefObject<MoveState>
}) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const yaw = useRef(0)
  const pitch = useRef(0)
  const dragging = useRef(false)
  const keys = useRef(new Set<string>())
  const forwardVector = useMemo(() => new THREE.Vector3(), [])
  const rightVector = useMemo(() => new THREE.Vector3(), [])
  const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), [])

  useEffect(() => {
    camera.position.set(start[0], 1.6, start[2])
    yaw.current = Math.atan2(start[0] - target[0], start[2] - target[2])
    pitch.current = -0.05

    const element = gl.domElement

    const handlePointerDown = (event: PointerEvent) => {
      dragging.current = true
      element.setPointerCapture(event.pointerId)
    }
    const handlePointerUp = () => {
      dragging.current = false
    }
    const handlePointerMove = (event: PointerEvent) => {
      if (!dragging.current) return
      yaw.current -= event.movementX * 0.0032
      pitch.current = Math.max(-1.2, Math.min(1.2, pitch.current - event.movementY * 0.0032))
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) return
      keys.current.add(event.key.toLowerCase())
    }
    const handleKeyUp = (event: KeyboardEvent) => {
      keys.current.delete(event.key.toLowerCase())
    }

    element.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('pointerup', handlePointerUp)
    element.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      element.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('pointerup', handlePointerUp)
      element.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [camera, gl, start, target])

  useFrame((_, delta) => {
    euler.set(pitch.current, yaw.current, 0)
    camera.quaternion.setFromEuler(euler)

    forwardVector.set(-Math.sin(yaw.current), 0, -Math.cos(yaw.current))
    rightVector.set(Math.cos(yaw.current), 0, -Math.sin(yaw.current))

    let forward = moveRef.current?.forward ?? 0
    let right = moveRef.current?.right ?? 0
    if (keys.current.has('w') || keys.current.has('arrowup')) forward += 1
    if (keys.current.has('s') || keys.current.has('arrowdown')) forward -= 1
    if (keys.current.has('d') || keys.current.has('arrowright')) right += 1
    if (keys.current.has('a') || keys.current.has('arrowleft')) right -= 1

    const speed = 2.4 * Math.min(delta, 0.1)
    camera.position.addScaledVector(forwardVector, forward * speed)
    camera.position.addScaledVector(rightVector, right * speed)
    camera.position.y = 1.6
    camera.position.x = Math.max(-60, Math.min(60, camera.position.x))
    camera.position.z = Math.max(-60, Math.min(60, camera.position.z))
  })

  return null
}

function TourRig({
  start,
  target,
  playing,
}: {
  start: [number, number, number]
  target: [number, number, number]
  playing: boolean
}) {
  const camera = useThree((state) => state.camera)
  const center = useMemo(() => new THREE.Vector3(target[0], target[1], target[2]), [target])
  const angle = useRef(0)
  const radius = useRef(4)
  const height = useRef(2.4)

  useEffect(() => {
    angle.current = Math.atan2(start[0] - center.x, start[2] - center.z)
    radius.current = Math.max(3, Math.hypot(start[0] - center.x, start[2] - center.z))
    height.current = Math.max(1.8, start[1] + 0.6)
  }, [center, start])

  useFrame((_, delta) => {
    if (playing) angle.current += delta * 0.25
    camera.position.set(
      center.x + Math.sin(angle.current) * radius.current,
      height.current,
      center.z + Math.cos(angle.current) * radius.current,
    )
    camera.lookAt(center)
  })

  return null
}
