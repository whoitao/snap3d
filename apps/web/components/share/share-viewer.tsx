'use client'

import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import Link from 'next/link'
import {
  formatWebMessage,
  type MultiplayerRole,
  type PublicEnvironment,
  type PublicSharedShowcase,
  type SessionUser,
} from '@snap3d/shared'
import {
  animationDuration,
  collectAnimatedNodeIds,
  collectBooleanOperandIds,
  detectSceneCapabilityGate,
  detectSceneVersionGate,
  expandLinkedInstances,
  getNode,
  normalizeSceneForRuntime,
  readExplodeConfig,
  readMotionConfig,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  resolveRenderProfile,
  SCENE_V3_SCHEMA_VERSION,
  sceneV3RenderOverrides,
  type LightSceneNode,
  type RenderProfileShadows,
  type Scene,
  type SceneNode,
  type SceneV3,
} from '@snap3d/scene'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import * as THREE from 'three'

import { useWebPreferences } from '@/components/preferences-provider'
import { AnimationDriver } from '@/components/scene/animation-driver'
import { ExplodeScope, useExplodeOffsetLocal } from '@/components/scene/explode-node'
import { MotionNode } from '@/components/scene/motion-node'
import { PathMotionNode } from '@/components/scene/path-motion-node'
import { RenderProfileStage } from '@/components/scene/render-profile-stage'
import { SceneCapabilityGate } from '@/components/scene-capability-gate'
import { SceneVersionGate } from '@/components/scene-version-gate'
import { usePageVisible, usePrefersReducedMotion } from '@/components/use-motion-preferences'
import { OptimizedMeshLayer } from './optimized-mesh-layer'
import { PeerBroadcaster, type LocalWalkState } from './multiplayer/peer-broadcaster'
import { PeersLayer } from './multiplayer/peers-layer'
import { useRoomSession } from './multiplayer/use-room-session'
import { REALTIME_ENABLED } from './multiplayer/supabase-transport'
import { ShareDoors } from './share-doors'
import { ViewerMesh } from './share-mesh'
import { planShareMotion } from './share-motion'
import { useWalkModelBoxes } from './use-walk-model-boxes'
import { collectSceneDoors } from './walk-doors'
import { useShareIdentity } from './use-share-identity'
import {
  buildWalkWorld,
  hasWalkGround,
  resolveWalkStep,
  walkGroundAt,
  walkSpawn,
  WALK_EYE_HEIGHT,
  WALK_PLAYER_RADIUS,
  WALK_STEP_HEIGHT,
  type WalkWorld,
} from './walk-collision'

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
  const { identity, role, ready: identityReady } = useShareIdentity()
  // Q1：v3 快照必须在 normalize 之前拦截，旧客户端不能静默降级渲染。
  const gate = detectSceneVersionGate(showcase.scene, SCENE_V3_SCHEMA_VERSION)
  if (gate) return <SceneVersionGate gate={gate} backTo="home" />

  // M0-3：能力门槛同样必须早于 normalize，避免新字段被 strictObject 丢弃。
  const capabilityGate = detectSceneCapabilityGate(showcase.scene)
  if (capabilityGate.length > 0) {
    return <SceneCapabilityGate capabilities={capabilityGate} backTo="home" />
  }

  return (
    <ShareSceneViewer
      showcase={showcase}
      environments={environments}
      identity={identity}
      identityReady={identityReady}
      role={role}
    />
  )
}

function ShareSceneViewer({
  showcase,
  environments,
  identity,
  identityReady,
  role,
}: {
  showcase: PublicSharedShowcase
  environments: readonly PublicEnvironment[]
  identity: SessionUser | null
  identityReady: boolean
  role: MultiplayerRole
}) {
  const { messages } = useWebPreferences()
  // 发布快照可能仍是 v1/v2；v3 读取为“v2 底稿 + 展示字段”，三端共用同一份效果。
  const runtime = useMemo(() => normalizeSceneForRuntime(showcase.scene), [showcase.scene])
  const { presentation } = runtime
  const canonicalScene = runtime.scene
  // 链接实例统一在这里展开一次；后续渲染、合批、碰撞、自动门、动效与相机全部消费有效场景。
  const expanded = useMemo(() => expandLinkedInstances(canonicalScene), [canonicalScene])
  const scene = expanded.scene
  // 与编辑器/GLB 导出共用同一份 RenderProfile：预设灯、背景、曝光、地面、阴影、雾。
  const profile = useMemo(
    () => resolveRenderProfile(scene, { environments }, sceneV3RenderOverrides(presentation)),
    [scene, environments, presentation],
  )
  // 布尔/裁剪操作数只作为求值输入，不参与渲染、碰撞、自动门与静态合批。
  const operandIds = useMemo(() => collectBooleanOperandIds(scene as unknown as SceneV3), [scene])
  // 碰撞与自动门共用 GLB 包围盒；门扇网格会从静态合批中排除，单独驱动。
  const modelBoxes = useWalkModelBoxes(scene)
  const doors = useMemo(() => collectSceneDoors(scene, modelBoxes), [scene, modelBoxes])
  const animation = scene.animation
  const animationTracks = animation?.tracks.length ?? 0
  const hasAnimation = animationTracks > 0
  const animationCuts = animation?.cameraCuts?.length ?? 0
  const animatedNodeIds = useMemo(() => collectAnimatedNodeIds(animation), [animation])
  // 关键帧驱动的节点不再套用 motion 预设（与编辑器同一优先级规则）。
  const motion = useMemo(
    () => planShareMotion(scene.nodes, doors.excludedMeshIds, animation),
    [scene.nodes, doors.excludedMeshIds, animation],
  )
  const hasMotion = useMemo(
    () =>
      scene.nodes.some((node) => readMotionConfig(node) !== null && !animatedNodeIds.has(node.id)),
    [scene.nodes, animatedNodeIds],
  )
  const explodeConfigs = useMemo(() => {
    const configs = []
    for (const node of scene.nodes) {
      const config = readExplodeConfig(node)
      if (config) configs.push(config)
    }
    return configs
  }, [scene.nodes])
  const hasExplode = explodeConfigs.length > 0
  const explodeAutoPlay = explodeConfigs.some((config) => config.autoPlay)
  const explodeDuration =
    explodeConfigs.length > 0 ? Math.max(...explodeConfigs.map((config) => config.duration)) : 1.2
  const explodePlayback = useMemo(() => {
    const preferred = explodeConfigs.find((config) => config.autoPlay) ?? explodeConfigs[0]
    return preferred?.playback ?? 'once'
  }, [explodeConfigs])
  // 漫游世界只构建一次：既是 WalkRig 的碰撞来源，也用来判断场景有没有可站立地面。
  // 拆解在漫游时固定为 0，因此碰撞排除集合不包含仅由拆解带动的网格。
  const walkWorld = useMemo(
    () => buildWalkWorld(scene, modelBoxes, motion.walkExcludeMeshIds),
    [scene, modelBoxes, motion.walkExcludeMeshIds],
  )
  const autoWalkAvailable = useMemo(() => hasWalkGround(walkWorld), [walkWorld])
  const walkConfig = canonicalScene.rendering.walk
  const walkAvailable =
    walkConfig?.mode === 'enabled'
      ? true
      : walkConfig?.mode === 'disabled'
        ? false
        : autoWalkAvailable
  const excludedMeshIds = useMemo(() => {
    const ids = new Set(doors.excludedMeshIds)
    for (const id of motion.excludedMeshIds) ids.add(id)
    for (const id of operandIds) ids.add(id)
    return ids
  }, [doors.excludedMeshIds, motion.excludedMeshIds, operandIds])

  const [mode, setMode] = useState<ShareMode>('orbit')
  // 多人房间：只有进入漫游且分享开启多人时才建连；轨道/巡游不占用 Realtime。
  // 游客在服务端只会拿到 spectator，无需建连即可直接判定为不可进入漫游。
  // 构建期全局总开关 REALTIME_ENABLED（NEXT_PUBLIC_ENABLE_REALTIME，默认关）优先：
  // 关闭时游客提示/在线人数/加入状态等所有多人 UI 都不渲染，页面完全退化为单机漫游。
  const multiplayerEnabled = REALTIME_ENABLED && showcase.allowMultiplayer === true
  const guestLocked = multiplayerEnabled && identityReady && identity === null
  const room = useRoomSession({
    shareToken: showcase.shareToken,
    roomId: showcase.id,
    identity,
    enabled: multiplayerEnabled && identityReady && identity !== null && mode === 'walk',
  })
  const roomActive = room.status === 'connected' || room.status === 'reconnecting'
  const roomFull = roomActive && room.reason === 'full'
  /** 游客提示只在漫游中展示；单机漫游本身不受多人开关限制。 */
  const guestHint = guestLocked && mode === 'walk'
  const [loginHref, setLoginHref] = useState('/login')
  useEffect(() => {
    setLoginHref(
      `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
    )
  }, [])
  // 自动模式下没有可站立地面则不提供漫游；强制启用始终可进入，禁用则始终关闭。
  // 多人漫游只是增强能力，游客/满员/连接失败都降级为单机漫游，不能锁住漫游入口。
  useEffect(() => {
    if (!walkAvailable && mode === 'walk') setMode('orbit')
  }, [walkAvailable, mode])
  const [tourPlaying, setTourPlaying] = useState(true)
  const [lodEnabled, setLodEnabled] = useState(false)
  const reducedMotion = usePrefersReducedMotion()
  const pageVisible = usePageVisible()
  // 默认先停住，等 reduced-motion 偏好读取后再决定是否自动播放，避免首帧闪动。
  const [motionPlaying, setMotionPlaying] = useState(false)
  const motionTouched = useRef(false)
  useEffect(() => {
    if (!motionTouched.current) setMotionPlaying(!reducedMotion)
  }, [reducedMotion])
  const motionActive = motionPlaying && pageVisible
  // M5-3：关键帧动画默认按 reduced-motion 偏好决定是否自动播放。
  const [animationPlaying, setAnimationPlaying] = useState(false)
  const [animationTime, setAnimationTime] = useState(0)
  const animationTouched = useRef(false)
  useEffect(() => {
    if (!animationTouched.current) setAnimationPlaying(!reducedMotion)
  }, [reducedMotion])
  const animationDurationSeconds = animation ? animationDuration(animation) : 0
  const animationActive = animationPlaying && pageVisible
  // 拆解展示状态：所有 explode 容器共享同一个全局进度，不写入场景。
  const [explodeProgress, setExplodeProgress] = useState(0)
  const [explodePlaying, setExplodePlaying] = useState(false)
  const explodeProgressRef = useRef(0)
  const explodeLegRef = useRef<{ from: number; to: number; startedAt: number } | null>(null)
  const explodeTouched = useRef(false)
  const explodeAutoStarted = useRef(false)
  const explodeStorageKey = `snap3d:explode:${showcase.shareToken}`
  const applyExplodeProgress = useCallback((value: number) => {
    const next = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
    explodeProgressRef.current = next
    setExplodeProgress(next)
  }, [])
  // 本次会话内恢复拆解进度（不落库）；已有进度时不再自动播放覆盖用户状态。
  useEffect(() => {
    if (!hasExplode) return
    try {
      const raw = window.sessionStorage.getItem(explodeStorageKey)
      if (!raw) return
      const stored = Number(raw)
      if (!Number.isFinite(stored) || stored <= 0) return
      const next = Math.min(1, Math.max(0, stored))
      explodeProgressRef.current = next
      setExplodeProgress(next)
      explodeAutoStarted.current = true
    } catch {
      // sessionStorage 不可用时只保留内存进度。
    }
  }, [explodeStorageKey, hasExplode])
  useEffect(() => {
    if (!hasExplode) return
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(explodeStorageKey, String(explodeProgress))
      } catch {
        // ignore
      }
    }, 120)
    return () => window.clearTimeout(timer)
  }, [explodeProgress, explodeStorageKey, hasExplode])
  useEffect(() => {
    if (!hasExplode || explodeAutoStarted.current) return
    explodeAutoStarted.current = true
    if (reducedMotion || !explodeAutoPlay || explodeTouched.current) return
    applyExplodeProgress(0)
    explodeLegRef.current = { from: 0, to: 1, startedAt: performance.now() }
    setExplodePlaying(true)
  }, [applyExplodeProgress, explodeAutoPlay, hasExplode, reducedMotion])
  useEffect(() => {
    if (mode !== 'orbit') {
      setExplodePlaying(false)
      explodeLegRef.current = null
    }
  }, [mode])
  useEffect(() => {
    if (!explodePlaying || !pageVisible || mode !== 'orbit') return
    let frame = 0
    const tick = (now: number) => {
      let leg = explodeLegRef.current
      if (!leg) {
        leg = {
          from: Math.min(1, Math.max(0, explodeProgressRef.current)),
          to: 1,
          startedAt: now,
        }
        explodeLegRef.current = leg
      }
      if (leg.startedAt <= 0) leg.startedAt = now
      const distance = Math.abs(leg.to - leg.from)
      const total = Math.max(0.2, explodeDuration * Math.max(0.05, distance))
      const elapsed = Math.max(0, (now - leg.startedAt) / 1000)
      const t = Math.min(1, elapsed / total)
      const eased = t * t * (3 - 2 * t)
      applyExplodeProgress(leg.from + (leg.to - leg.from) * eased)
      if (t >= 1) {
        applyExplodeProgress(leg.to)
        if (explodePlayback === 'once') {
          explodeLegRef.current = null
          setExplodePlaying(false)
          return
        }
        if (explodePlayback === 'loop') {
          applyExplodeProgress(0)
          explodeLegRef.current = { from: 0, to: 1, startedAt: now }
        } else {
          explodeLegRef.current = { from: leg.to, to: leg.to >= 0.5 ? 0 : 1, startedAt: now }
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      const leg = explodeLegRef.current
      if (leg) {
        // 暂停或页面不可见时保留方向和当前进度，恢复后从当前位置继续。
        explodeLegRef.current = {
          from: Math.min(1, Math.max(0, explodeProgressRef.current)),
          to: leg.to,
          startedAt: 0,
        }
      }
    }
  }, [applyExplodeProgress, explodeDuration, explodePlayback, explodePlaying, mode, pageVisible])
  const explodeActiveProgress = mode === 'orbit' ? explodeProgress : 0
  const moveRef = useRef<MoveState>({ forward: 0, right: 0 })
  const hasProcedural = useMemo(
    () => scene.nodes.some((node) => node.type === 'mesh' && node.geometry.kind === 'procedural'),
    [scene.nodes],
  )

  // 相机列表只取规范相机，避免源组件内相机被展开成重复虚拟相机。
  const cameras = useMemo(
    () => canonicalScene.nodes.filter((node) => node.type === 'camera'),
    [canonicalScene.nodes],
  )
  const [cameraId, setCameraId] = useState<string | null>(
    canonicalScene.editor.activeCameraId ?? cameras[0]?.id ?? null,
  )
  useEffect(() => {
    setCameraId(canonicalScene.editor.activeCameraId ?? cameras[0]?.id ?? null)
  }, [canonicalScene, cameras])

  const cameraNode = getNode(canonicalScene, cameraId)
  const selectedCamera = cameraNode?.type === 'camera' ? cameraNode : null
  const startPosition: [number, number, number] = selectedCamera
    ? selectedCamera.transform.position
    : [2.4, 1.6, 3.2]
  const target: [number, number, number] =
    selectedCamera?.type === 'camera' ? selectedCamera.camera.target : [0, 0.9, 0]
  const walkStartPosition = walkConfig?.start?.position ?? startPosition
  const walkTarget = walkConfig?.start?.target ?? target
  const fov = selectedCamera?.type === 'camera' ? selectedCamera.camera.fov : 35
  const orthographic = selectedCamera?.camera.kind === 'orthographic'
  const zoom = selectedCamera?.camera.zoom ?? 1
  const near = selectedCamera?.camera.near ?? 0.1
  const far = selectedCamera?.camera.far ?? 200

  // 漫游玩家位置（由 WalkRig 每帧写入）与当前已开启的门扇网格。
  const playerRef = useRef({ x: startPosition[0], z: startPosition[2] })
  const ignoredDoorMeshesRef = useRef<ReadonlySet<string>>(new Set())
  // 远端广播用的本地状态：出生点先占位，进入漫游后由 WalkRig 每帧覆盖。
  const localStateRef = useRef<LocalWalkState>({
    x: walkStartPosition[0],
    y: 0,
    z: walkStartPosition[2],
    yaw: 0,
    moving: false,
  })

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
    <div
      className="share-viewer"
      data-multiplayer-role={role}
      data-multiplayer-authenticated={identity !== null}
    >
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
              .filter((node) => node.parentId === null && !operandIds.has(node.id))
              .map((node) => (
                <ViewerNode
                  key={node.id}
                  node={node}
                  scene={scene}
                  shadows={profile.shadows}
                  materialEnvMapIntensity={presentation.materialEnvMapIntensity}
                  hemisphereGroundColors={presentation.hemisphereGroundColors}
                  skipMeshes
                  motionMeshIds={motion.renderMeshIds}
                  motionActive={motionActive}
                  animatedNodeIds={animatedNodeIds}
                  explodeProgress={explodeActiveProgress}
                  operandIds={operandIds}
                />
              ))}
            <OptimizedMeshLayer
              scene={scene}
              lodEnabled={lodEnabled}
              materialEnvMapIntensity={presentation.materialEnvMapIntensity}
              excludeNodeIds={excludedMeshIds}
            />
          </group>

          {animation && hasAnimation && (
            <AnimationDriver
              animation={animation}
              sceneNodes={scene.nodes}
              playing={animationActive}
              time={animationTime}
              onTime={setAnimationTime}
              onEnd={() => setAnimationPlaying(false)}
              driveCamera={mode === 'orbit' && animationCuts > 0}
            />
          )}

          {mode === 'orbit' && animationCuts === 0 && (
            <OrbitRig
              key={`${cameraId ?? 'default'}:${orthographic ? 'ortho' : 'persp'}`}
              start={startPosition}
              target={target}
            />
          )}
          {mode === 'walk' && (
            <WalkRig
              start={walkStartPosition}
              target={walkTarget}
              moveRef={moveRef}
              world={walkWorld}
              playerRef={playerRef}
              ignoredDoorMeshesRef={ignoredDoorMeshesRef}
              localStateRef={localStateRef}
            />
          )}
          {mode === 'tour' && (
            <TourRig start={startPosition} target={target} playing={tourPlaying} />
          )}

          <PeersLayer peers={room.peers} peersRef={room.peersRef} />
          <PeerBroadcaster
            active={room.isWalker}
            identity={room.selfIdentity}
            role="walker"
            localStateRef={localStateRef}
            sendState={room.sendState}
          />

          <ShareDoors
            scene={scene}
            doors={doors}
            playerRef={playerRef}
            active={mode === 'walk'}
            collisionRef={ignoredDoorMeshesRef}
            materialEnvMapIntensity={presentation.materialEnvMapIntensity}
          />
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
        <div className="share-mode-group">
          <div className="share-modes" role="tablist">
            {(['orbit', 'walk', 'tour'] as const).map((value) => {
              const walkLocked = value === 'walk' && !walkAvailable
              const walkDisabledTitle = walkLocked
                ? walkConfig?.mode === 'disabled'
                  ? messages.shareWalkDisabled
                  : messages.shareWalkUnavailable
                : undefined
              return (
                <button
                  type="button"
                  key={value}
                  role="tab"
                  aria-selected={mode === value}
                  aria-disabled={walkLocked || undefined}
                  disabled={walkLocked}
                  title={walkLocked ? walkDisabledTitle : undefined}
                  className={mode === value ? 'share-mode is-active' : 'share-mode'}
                  onClick={() => {
                    if (walkLocked) return
                    setMove(0, 0)
                    setMode(value)
                  }}
                >
                  {modeLabels[value]}
                </button>
              )
            })}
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
        </div>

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

        {hasMotion && (
          <button
            type="button"
            className="button button-ghost button-sm"
            aria-pressed={motionPlaying}
            onClick={() => {
              motionTouched.current = true
              setMotionPlaying((value) => !value)
            }}
          >
            {motionPlaying ? messages.shareMotionPause : messages.shareMotionPlay}
          </button>
        )}

        {hasExplode && mode === 'orbit' && (
          <div className="share-animation share-explode">
            <button
              type="button"
              className="button button-ghost button-sm"
              aria-pressed={explodePlaying}
              aria-label={explodePlaying ? messages.shareExplodePause : messages.shareExplodePlay}
              title={explodePlaying ? messages.shareExplodePause : messages.shareExplodePlay}
              onClick={() => {
                explodeTouched.current = true
                if (explodePlaying) {
                  setExplodePlaying(false)
                  return
                }
                const current = Math.min(1, Math.max(0, explodeProgressRef.current))
                if (explodePlayback === 'pingpong') {
                  const headingBackward = explodeLegRef.current?.to === 0 && current > 0
                  explodeLegRef.current = {
                    from: current,
                    to: current >= 0.999 || headingBackward ? 0 : 1,
                    startedAt: performance.now(),
                  }
                } else if (current >= 0.999) {
                  applyExplodeProgress(0)
                  explodeLegRef.current = { from: 0, to: 1, startedAt: performance.now() }
                } else {
                  explodeLegRef.current = { from: current, to: 1, startedAt: performance.now() }
                }
                setExplodePlaying(true)
              }}
            >
              {explodePlaying ? messages.shareExplodePause : messages.shareExplodePlay}
            </button>
            <input
              type="range"
              className="share-animation-progress"
              min={0}
              max={100}
              step={1}
              value={Math.round(explodeProgress * 100)}
              aria-label={messages.shareExplodeProgress}
              title={messages.shareExplodeProgress}
              onChange={(event) => {
                explodeTouched.current = true
                explodeLegRef.current = null
                setExplodePlaying(false)
                applyExplodeProgress(Number(event.target.value) / 100)
              }}
            />
            {reducedMotion && (
              <span className="share-animation-hint muted small">
                {messages.shareAnimationReducedMotion}
              </span>
            )}
          </div>
        )}

        {hasAnimation && (
          <div className="share-animation">
            <button
              type="button"
              className="button button-ghost button-sm"
              aria-pressed={animationPlaying}
              onClick={() => {
                animationTouched.current = true
                setAnimationPlaying((value) => !value)
              }}
            >
              {messages.shareAnimationLabel}
            </button>
            <input
              type="range"
              className="share-animation-progress"
              min={0}
              max={Math.max(0.1, animationDurationSeconds)}
              step={0.01}
              value={Math.min(animationTime, animationDurationSeconds)}
              aria-label={messages.shareAnimationProgress}
              title={messages.shareAnimationProgress}
              onChange={(event) => {
                animationTouched.current = true
                setAnimationPlaying(false)
                setAnimationTime(Number(event.target.value))
              }}
            />
            {reducedMotion && (
              <span className="share-animation-hint muted small">
                {messages.shareAnimationReducedMotion}
              </span>
            )}
          </div>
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

        {room.status === 'connecting' && (
          <span className="share-room-status muted small" data-room-status="connecting">
            {messages.shareMultiplayerConnecting}
          </span>
        )}
        {(roomActive || guestHint) && (
          <span className="share-room-status small" data-room-status={room.status}>
            {guestHint
              ? messages.shareMultiplayerGuest
              : roomFull
                ? messages.shareMultiplayerFull
                : formatWebMessage(messages.shareMultiplayerOnline, {
                    count: Math.max(1, room.onlineCount),
                  })}
          </span>
        )}
        {guestHint && (
          <Link className="share-room-signin" href={loginHref}>
            {messages.signIn}
          </Link>
        )}
        {room.status === 'closed' && (
          <span className="share-room-status muted small" data-room-status="closed">
            {messages.shareMultiplayerClosed}
          </span>
        )}
        {room.status === 'error' && (
          <span className="share-room-status muted small" data-room-status="error">
            {messages.shareMultiplayerUnavailable}
          </span>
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
  motionMeshIds,
  motionActive,
  animatedNodeIds,
  explodeProgress,
  operandIds,
}: {
  node: SceneNode
  scene: Scene
  shadows: RenderProfileShadows
  materialEnvMapIntensity: Record<string, number>
  hemisphereGroundColors: Record<string, string>
  skipMeshes?: boolean
  /** 动效子树网格：已从静态合批中排除，需要在这里按层级渲染。 */
  motionMeshIds: ReadonlySet<string>
  motionActive: boolean
  /** 关键帧驱动的节点：不再套用 motion 预设。 */
  animatedNodeIds: ReadonlySet<string>
  /** 全局拆解进度（漫游/导览模式固定为 0）。 */
  explodeProgress: number
  /** 布尔/裁剪操作数：只参与求值，不渲染。 */
  operandIds: ReadonlySet<string>
}) {
  const children = scene.nodes.filter(
    (child) => child.parentId === node.id && !operandIds.has(child.id),
  )
  const animated = animatedNodeIds.has(node.id)
  const motion = useMemo(() => (animated ? null : readMotionConfig(node)), [node, animated])
  const explode = useMemo(() => readExplodeConfig(node), [node])
  const explodeOffset = useExplodeOffsetLocal(node)
  const renderMesh = node.type === 'mesh' && (!skipMeshes || motionMeshIds.has(node.id))
  const childViews = children.map((child) => (
    <ViewerNode
      key={child.id}
      node={child}
      scene={scene}
      shadows={shadows}
      materialEnvMapIntensity={materialEnvMapIntensity}
      hemisphereGroundColors={hemisphereGroundColors}
      skipMeshes={skipMeshes}
      motionMeshIds={motionMeshIds}
      motionActive={motionActive}
      animatedNodeIds={animatedNodeIds}
      explodeProgress={explodeProgress}
      operandIds={operandIds}
    />
  ))

  const contents = (
    <>
      {renderMesh && node.type === 'mesh' && (
        <ViewerMesh
          node={node}
          scene={scene}
          envMapIntensity={node.materialId ? (materialEnvMapIntensity[node.materialId] ?? 1) : 1}
          materialEnvMapIntensity={materialEnvMapIntensity}
          lodEnabled={false}
        />
      )}
      {node.type === 'light' && (
        <ViewerLight node={node} shadows={shadows} groundColor={hemisphereGroundColors[node.id]} />
      )}
      {explode ? (
        <ExplodeScope
          containerId={node.id}
          config={explode}
          scene={scene}
          progress={explodeProgress}
        >
          {childViews}
        </ExplodeScope>
      ) : (
        childViews
      )}
    </>
  )
  const body = motion ? (
    motion.type === 'path' ? (
      <PathMotionNode config={motion} playing={motionActive} resetOnStop={false}>
        {contents}
      </PathMotionNode>
    ) : (
      <MotionNode config={motion} playing={motionActive} resetOnStop={false}>
        {contents}
      </MotionNode>
    )
  ) : (
    contents
  )

  return (
    <group
      name={node.name}
      userData={{ nodeId: node.id }}
      position={node.transform.position}
      quaternion={node.transform.rotation}
      scale={node.transform.scale}
      visible={node.visible}
    >
      {explodeOffset ? <group position={explodeOffset}>{body}</group> : body}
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
  const scene = useThree((state) => state.scene)
  const targetVector = useMemo(() => new THREE.Vector3(...target), [target])
  const [startX, startY, startZ] = start
  const [targetX, targetY, targetZ] = target
  const startDistance = Math.hypot(startX - targetX, startY - targetY, startZ - targetZ)
  // 缩放上限不能写死：大模型（如大教堂）需要退到很远才能看全，按实际包围球推导。
  // 先量再挂 OrbitControls，避免它的 maxDistance 在首帧把相机拉近。
  const [maxDistance, setMaxDistance] = useState<number | null>(null)

  useLayoutEffect(() => {
    const box = new THREE.Box3().setFromObject(scene)
    const radius = box.isEmpty() ? 0 : box.getBoundingSphere(new THREE.Sphere()).radius
    const limit = Number.isFinite(radius) && radius > 0 ? radius * 4 : 30
    const next = Math.max(30, limit, startDistance * 1.2)
    setMaxDistance(next)
    // 视距变远时需要同步拉远远裁剪面，否则全景会被裁掉
    const perspective = camera as THREE.PerspectiveCamera
    if (perspective.isPerspectiveCamera && perspective.far < next + radius * 2) {
      perspective.far = next + radius * 2
      perspective.updateProjectionMatrix()
    }
  }, [camera, scene, startDistance])

  useEffect(() => {
    camera.position.set(startX, startY, startZ)
    camera.lookAt(targetVector)
  }, [camera, startX, startY, startZ, targetVector])

  if (maxDistance === null) return null

  return (
    <OrbitControls
      makeDefault
      target={targetVector}
      minDistance={0.8}
      maxDistance={maxDistance}
      enablePan={false}
      enableDamping
    />
  )
}

function WalkRig({
  start,
  target,
  moveRef,
  world,
  playerRef,
  ignoredDoorMeshesRef,
  localStateRef,
}: {
  start: [number, number, number]
  target: [number, number, number]
  moveRef: RefObject<MoveState>
  world: WalkWorld
  playerRef: RefObject<{ x: number; z: number }>
  ignoredDoorMeshesRef: RefObject<ReadonlySet<string>>
  localStateRef: RefObject<LocalWalkState>
}) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const yaw = useRef(0)
  const pitch = useRef(0)
  const dragging = useRef(false)
  const keys = useRef(new Set<string>())
  const worldRef = useRef(world)
  worldRef.current = world
  const player = useRef({ x: start[0], z: start[2], feet: 0, eyeY: WALK_EYE_HEIGHT })
  const forwardVector = useMemo(() => new THREE.Vector3(), [])
  const rightVector = useMemo(() => new THREE.Vector3(), [])
  const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), [])

  const [startX, , startZ] = start
  const [targetX, , targetZ] = target

  useEffect(() => {
    const spawn = walkSpawn(worldRef.current, startX, startZ)
    player.current = {
      x: spawn.x,
      z: spawn.z,
      feet: spawn.feet,
      eyeY: spawn.feet + WALK_EYE_HEIGHT,
    }
    playerRef.current = { x: spawn.x, z: spawn.z }
    camera.position.set(spawn.x, spawn.feet + WALK_EYE_HEIGHT, spawn.z)
    yaw.current = spawn.fallback
      ? Math.atan2(spawn.x - targetX, spawn.z - targetZ)
      : Math.atan2(startX - targetX, startZ - targetZ)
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
  }, [camera, gl, playerRef, startX, startZ, targetX, targetZ])

  useFrame((_, delta) => {
    const d = Math.min(delta, 0.1)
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

    const speed = 2.4 * d
    const dx = (forwardVector.x * forward + rightVector.x * right) * speed
    const dz = (forwardVector.z * forward + rightVector.z * right) * speed

    const p = player.current
    const moved = resolveWalkStep(
      worldRef.current,
      p.x,
      p.z,
      p.feet,
      dx,
      dz,
      WALK_PLAYER_RADIUS,
      WALK_STEP_HEIGHT,
      ignoredDoorMeshesRef.current,
    )
    p.x = moved.x
    p.z = moved.z
    playerRef.current.x = p.x
    playerRef.current.z = p.z

    const ground = walkGroundAt(worldRef.current.boxes, p.x, p.z, p.feet)
    if (ground !== null) p.feet = ground

    const targetY = p.feet + WALK_EYE_HEIGHT
    p.eyeY += (targetY - p.eyeY) * (1 - Math.exp(-d * 12))
    camera.position.set(p.x, p.eyeY, p.z)

    // 供多人广播采样：位置取脚底，朝向取水平 yaw。
    localStateRef.current = {
      x: p.x,
      y: p.feet,
      z: p.z,
      yaw: yaw.current,
      moving: forward !== 0 || right !== 0,
    }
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
