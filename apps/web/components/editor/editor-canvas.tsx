'use client'

import {
  Edges,
  GizmoHelper,
  GizmoViewport,
  Html,
  OrbitControls,
  Outlines,
  TransformControls,
} from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
  applyRenderQuality,
  collectAnimatedMeshIds,
  collectAnimatedNodeIds,
  collectBooleanOperandIds,
  expandLinkedInstances,
  getNode,
  isLodEligible,
  isModelGeometry,
  isNodeVisibleWithCollections,
  planEditorInstancing,
  readExplodeConfig,
  readMotionConfig,
  resolveIesLighting,
  resolveLightColor,
  resolveRenderProfile,
  resolveRenderQuality,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  type MeshSceneNodeV3,
  type RenderProfileEnvironmentPreset,
  type RenderProfileShadows,
  type Scene,
  type SceneNode,
  type SceneTransform,
  type SceneV3,
} from '@snap3d/scene'
import {
  getGeometryDefinition,
  hasWallOpenings,
  wallProfileCeiling,
  type EditableGeometry,
} from '@snap3d/shared'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'

import { AnimationDriver } from '../scene/animation-driver'
import { ExplodeScope, useExplodeOffsetLocal } from '../scene/explode-node'
import { LightLinkLayers } from '../scene/light-link-layers'
import { MeshMaterialView } from '../scene/mesh-material'
import { MotionNode } from '../scene/motion-node'
import { PathMotionNode } from '../scene/path-motion-node'
import { RectAreaLightView } from '../scene/readonly-scene'
import { RenderProfileStage } from '../scene/render-profile-stage'
import { useDistanceLod } from '../scene/use-distance-lod'
import { useEvaluatedMeshGeometry } from '../scene/use-evaluated-geometry'
import { useSharedGeometry } from '../scene/use-shared-geometry'
import { usePageVisible, usePrefersReducedMotion } from '../use-motion-preferences'
import { topLevelSelectionIds } from './align-distribute'
import { writeEditorView } from './editor-view'
import { getSelectedNodes, useEditorStore } from './editor-store'
import { MarqueeSelectController } from './marquee-select-controller'
import { MeasureController } from './measure-controller'
import { MeshEditOverlay, meshEditPickEdge, meshEditPickVertex } from './mesh-edit-overlay'
import { useMeshEditStore } from './mesh-edit-store'
import { useEditorPreviewStore } from './preview-settings'
import { isolationVisibleIds } from './selection-service'
import { useModelMesh } from '../scene/use-model-mesh'
import { useEditorRenderSettings } from './render-settings'
import { readDragPayload, type DragPayload } from './scene-factory'
import { TransformSessionController } from './transform-session-controller'
import { useTransformSession } from './transform-session'
import { EditorInstancedMeshes } from './editor-instancing'
import { resolveQualityTier, useViewportStore } from './viewport-settings'
import { ViewportClipping, WalkFlyController } from './viewport-navigation'
import { ViewportOverlay } from './viewport-overlay'

/** 孤立模式下可见节点集合：在画布层算一次，避免每个节点重复遍历场景。 */
const IsolationVisibilityContext = createContext<Set<string> | null>(null)

/** M4-6：被实例化层接管的节点；普通 Mesh 路径必须跳过，避免重复绘制。 */
const InstancedNodeIdsContext = createContext<Set<string> | null>(null)

/** M5-3：被关键帧驱动的节点；这些节点不再套用 motion 预设，避免双重驱动。 */
const AnimatedNodeIdsContext = createContext<Set<string> | null>(null)

/** 链接实例虚拟节点 -> 实例根；虚拟节点只用于渲染与求值，不注册对象、不直接选中。 */
const LinkedOwnersContext = createContext<ReadonlyMap<string, string> | null>(null)

interface ObjectRegistry {
  get: (id: string) => THREE.Object3D | undefined
  setObject: (id: string, object: THREE.Object3D) => void
  removeObject: (id: string) => void
}

const ObjectRegistryContext = createContext<ObjectRegistry | null>(null)

/** 编辑器画布截图入口：由 Canvas 内组件注册，供 PNG 导出读取。 */
let captureHandler: (() => HTMLCanvasElement) | null = null
let invalidateHandler: (() => void) | null = null
/** 曲线管绘制拾取：HTML 覆盖层把屏幕坐标交给 Canvas 内的相机/平面求交。 */
let sweepWorldPicker:
  ((clientX: number, clientY: number) => [number, number, number] | null) | null = null

export function captureEditorCanvas(): HTMLCanvasElement | null {
  return captureHandler ? captureHandler() : null
}

/** 在朝相机的草图平面上拾取世界坐标（带吸附）；绘制层不直接依赖 three。 */
export function pickSweepWorldPoint(
  clientX: number,
  clientY: number,
): [number, number, number] | null {
  return sweepWorldPicker ? sweepWorldPicker(clientX, clientY) : null
}

/**
 * D13.6：按需渲染下截图前强制重绘一帧（等待两个 rAF 确保 preserveDrawingBuffer 内容新）。
 */
export async function renderEditorFrame(): Promise<void> {
  invalidateHandler?.()
  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      resolve()
      return
    }
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}

function useObjectRegistry(): ObjectRegistry {
  const value = useContext(ObjectRegistryContext)
  if (!value) throw new Error('ObjectRegistryContext missing')
  return value
}

export interface EditorCanvasProps {
  scene: Scene
  /** 与分享页 / GLB 导出共用的环境预设目录。 */
  environments: readonly RenderProfileEnvironmentPreset[]
  gridStep: number
  onDrop: (payload: DragPayload, position: [number, number, number]) => void
}

export function EditorCanvas({ scene, environments, gridStep, onDrop }: EditorCanvasProps) {
  const objectsRef = useRef(new Map<string, THREE.Object3D>())
  const [objectsVersion, setObjectsVersion] = useState(0)
  const expanded = useMemo(() => expandLinkedInstances(scene), [scene])
  const renderScene = expanded.scene
  const owners = expanded.owners
  const gridVisible = useEditorStore((state) => state.gridVisible)
  const isolatedIds = useEditorStore((state) => state.isolatedIds)
  const isolationVisible = useMemo(
    () => isolationVisibleIds(renderScene, isolatedIds),
    [isolatedIds, renderScene],
  )
  const motionPreview = useEditorPreviewStore((state) => state.motionPreview)
  const explodeProgress = useEditorPreviewStore((state) => state.explodeProgress)
  const pageVisible = usePageVisible()
  const prefersReducedMotion = usePrefersReducedMotion()
  const motionActive = motionPreview && !prefersReducedMotion
  const hasMotion = useMemo(
    () => renderScene.nodes.some((node) => readMotionConfig(node) !== null),
    [renderScene.nodes],
  )
  const renderSettings = useEditorRenderSettings()
  const quality = useViewportStore((state) => state.quality)
  const autoInstancing = useViewportStore((state) => state.autoInstancing)
  const shading = useViewportStore((state) => state.shading)
  const viewMode = useViewportStore((state) => state.viewMode)
  const viewportSettings = useViewportStore()
  const qualityTier = resolveQualityTier(quality)
  const qualityPreset = resolveRenderQuality(qualityTier)
  const profile = useMemo(
    () =>
      applyRenderQuality(
        resolveRenderProfile(
          renderScene,
          { environments },
          {
            postProcessing: renderSettings.postProcessing,
            shadows: {
              type: renderSettings.shadowType,
              radius: renderSettings.shadowRadius,
            },
            ...(renderSettings.environmentIntensity !== null
              ? { environmentIntensity: renderSettings.environmentIntensity }
              : {}),
          },
        ),
        qualityTier,
      ),
    [
      renderScene,
      environments,
      renderSettings.postProcessing,
      renderSettings.shadowType,
      renderSettings.shadowRadius,
      renderSettings.environmentIntensity,
      qualityTier,
    ],
  )

  // M4-6：自动实例化只接管安全集合；选中/编辑节点自动回到普通 Mesh。
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const editingNodeId = useMeshEditStore((state) => state.nodeId)
  const animationPlaying = useEditorStore((state) => state.animationPlaying)
  const animationTime = useEditorStore((state) => state.animationTime)
  const animation = renderScene.animation
  // M5-3：关键帧节点与其子树必须退出自动实例化，否则动画会被合批吞掉。
  const animatedMeshIds = useMemo(
    () => collectAnimatedMeshIds(renderScene.nodes, animation),
    [renderScene.nodes, animation],
  )
  const animatedNodeIds = useMemo(() => collectAnimatedNodeIds(animation), [animation])
  // 链接实例展开后，选中实例根等价于选中它的全部虚拟网格（退出实例化以保留轮廓/手柄）。
  const instancingSelectedIds = useMemo(() => {
    if (owners.size === 0) return selectedIds
    const next = new Set(selectedIds)
    for (const [virtualId, ownerId] of owners) {
      if (selectedIds.has(ownerId)) next.add(virtualId)
    }
    return next
  }, [owners, selectedIds])
  const instancingPlan = useMemo(() => {
    if (!autoInstancing) return null
    const plan = planEditorInstancing(renderScene, {
      selectedIds: instancingSelectedIds,
      editingNodeId,
    })
    const groups = plan.groups
      .map((group) => ({
        ...group,
        nodeIds:
          animatedMeshIds.size > 0
            ? group.nodeIds.filter((id) => !animatedMeshIds.has(id))
            : group.nodeIds,
      }))
      .filter((group) => group.nodeIds.length >= 2)
      .map((group) =>
        isolationVisible
          ? {
              ...group,
              nodeIds: group.nodeIds.filter((id) => isolationVisible.has(id)),
            }
          : group,
      )
      .filter((group) => group.nodeIds.length >= 2)
    return { groups, ids: new Set(groups.flatMap((group) => group.nodeIds)) }
  }, [
    autoInstancing,
    renderScene,
    instancingSelectedIds,
    editingNodeId,
    isolationVisible,
    animatedMeshIds,
  ])
  const instancedIds = instancingPlan?.ids ?? null
  const instancingGroups = instancingPlan?.groups ?? []

  const registry = useMemo<ObjectRegistry>(
    () => ({
      get: (id) => objectsRef.current.get(id),
      setObject: (id, object) => {
        if (objectsRef.current.get(id) === object) return
        objectsRef.current.set(id, object)
        setObjectsVersion((value) => value + 1)
      },
      removeObject: (id) => {
        if (!objectsRef.current.has(id)) return
        objectsRef.current.delete(id)
        setObjectsVersion((value) => value + 1)
      },
    }),
    [],
  )

  const activeCamera = getNode(scene, scene.editor.activeCameraId)
  const cameraConfig = activeCamera?.type === 'camera' ? activeCamera.camera : null
  const cameraPosition = activeCamera?.transform.position ?? [2.4, 1.6, 3.2]

  return (
    <ObjectRegistryContext.Provider value={registry}>
      <Canvas
        shadows={profile.shadows.enabled}
        dpr={[1, 1.75]}
        frameloop={
          animationPlaying || (hasMotion && motionActive && pageVisible) ? 'always' : 'demand'
        }
        camera={{
          position: cameraPosition,
          fov: cameraConfig?.fov ?? 35,
          near: cameraConfig?.near ?? 0.1,
          far: cameraConfig?.far ?? 200,
          ...(cameraConfig?.kind === 'orthographic'
            ? { orthographic: true, zoom: cameraConfig.zoom ?? 1 }
            : {}),
        }}
        gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
        onPointerMissed={() => {
          // 网格编辑模式下点击空白只应清除元素选择，不影响对象选择。
          if (useMeshEditStore.getState().nodeId) return
          useEditorStore.getState().select(null)
        }}
      >
        <SnapshotBridge />
        <CursorHelper />
        <DemandInvalidator />
        <TransformSessionController />
        <MarqueeSelectController />
        <MeasureController />
        <FrameRateProbe />
        <ProjectionSync scene={scene} />
        <ViewportClipping settings={viewportSettings} />
        <WalkFlyController mode={viewMode} scene={renderScene} />
        <LightLinkLayers scene={scene} />
        <RenderProfileStage
          profile={profile}
          groundOffset={0}
          interactiveGround
          onGroundPointerDown={(event) => {
            event.stopPropagation()
            if (useMeshEditStore.getState().nodeId) return
            useEditorStore.getState().select(null)
          }}
        />

        <IsolationVisibilityContext.Provider value={isolationVisible}>
          <InstancedNodeIdsContext.Provider value={instancedIds}>
            <AnimatedNodeIdsContext.Provider value={animatedNodeIds}>
              <LinkedOwnersContext.Provider value={owners}>
                <group>
                  {renderScene.nodes
                    .filter((node) => node.parentId === null)
                    .map((node) => (
                      <SceneNodeView
                        key={node.id}
                        node={node}
                        scene={renderScene}
                        shadows={profile.shadows}
                        motionPlaying={motionActive}
                        explodeProgress={explodeProgress}
                      />
                    ))}
                </group>
                {instancingGroups.length > 0 && (
                  <EditorInstancedMeshes
                    scene={renderScene}
                    groups={instancingGroups}
                    owners={owners}
                    transmission={qualityPreset.transmission}
                    wireframe={shading === 'wireframe'}
                    xray={shading === 'xray'}
                  />
                )}
              </LinkedOwnersContext.Provider>
            </AnimatedNodeIdsContext.Provider>
          </InstancedNodeIdsContext.Provider>
        </IsolationVisibilityContext.Provider>

        {animation && (
          <AnimationDriver
            animation={animation}
            sceneNodes={renderScene.nodes}
            playing={animationPlaying && pageVisible}
            time={animationTime}
          />
        )}

        {gridVisible && (
          <gridHelper
            args={[
              50,
              Math.min(200, Math.max(10, Math.round(50 / Math.max(gridStep, 0.1)))),
              '#3a4a5a',
              '#22303c',
            ]}
            position={[0, 0.002, 0]}
            userData={{ ignoreDrop: true }}
          />
        )}

        <DropTarget onDrop={onDrop} />
        <SweepWorldPicker />
        <CameraHelpers scene={scene} />
        <CameraRig scene={scene} />
        <GizmoController scene={scene} objectsVersion={objectsVersion} />
        <MultiGizmoController scene={scene} objectsVersion={objectsVersion} />
        <ViewportGizmo />
        <SweepPointHandles scene={scene} />
        <WallOpeningHandles scene={scene} />
      </Canvas>
      <ViewportOverlay scene={scene} environments={environments} />
    </ObjectRegistryContext.Provider>
  )
}

/**
 * M4-5：轴指示器避开右侧浮动面板。
 * 画布铺满工作区，右侧 dock 宽度由 `.editor-body` 的 `--dock-width` 变量给出，
 * 面板折叠/拖拽时会变化，这里跟随重算右下角留白；demand 模式下位置变化后要主动重绘。
 */
function ViewportGizmo() {
  const invalidate = useThree((state) => state.invalidate)

  const [margin, setMargin] = useState<[number, number]>([72, 80])

  useEffect(() => {
    const body = document.querySelector('.editor-body')
    if (!body) return
    const update = () => {
      const raw = getComputedStyle(body).getPropertyValue('--dock-width')
      const dock = Number.parseFloat(raw) || 0
      setMargin([Math.round(dock + 48), 80])
    }
    update()
    const resize = new ResizeObserver(update)
    resize.observe(body)
    const mutation = new MutationObserver(update)
    mutation.observe(body, { attributes: true, attributeFilter: ['class', 'style'] })
    return () => {
      resize.disconnect()
      mutation.disconnect()
    }
  }, [])

  useEffect(() => {
    invalidate()
  }, [invalidate, margin])

  return (
    <GizmoHelper alignment="bottom-right" margin={margin}>
      <GizmoViewport axisColors={['#ef4444', '#22c55e', '#3b82f6']} labelColor="#e2e8f0" />
    </GizmoHelper>
  )
}

/**
 * D11.7：每秒统计一次编辑器主画布帧率，供后处理掉帧提示使用。
 * 只写入内存状态，不影响场景与撤销栈。
 */
function FrameRateProbe() {
  const setFrameRate = useEditorStore((state) => state.setFrameRate)
  const frames = useRef(0)
  const last = useRef(0)

  useFrame(() => {
    const now = performance.now()
    if (last.current === 0) {
      last.current = now
      return
    }
    frames.current += 1
    const elapsed = now - last.current
    if (elapsed >= 1000) {
      setFrameRate(Math.round((frames.current * 1000) / elapsed))
      frames.current = 0
      last.current = now
    }
  })

  return null
}

/**
 * D9.2：透视 / 正交运行时切换。
 * 两种相机都只替换 R3F 的当前相机，不重建 Canvas；OrbitControls 以 key 重挂载。
 */
function ProjectionSync({ scene }: { scene: Scene }) {
  const set = useThree((state) => state.set)
  const size = useThree((state) => state.size)
  const camera = useThree((state) => state.camera)
  const lookThroughId = useEditorStore((state) => state.lookThroughId)
  const projectionOverride = useViewportStore((state) => state.projection)

  const lookNode = lookThroughId ? getNode(scene, lookThroughId) : null
  const active = getNode(scene, scene.editor.activeCameraId)
  const source = lookNode?.type === 'camera' ? lookNode : active?.type === 'camera' ? active : null
  // M4-5：正交/透视切换只影响编辑器视口，不写相机节点；显式覆盖优先。
  const kind =
    projectionOverride === 'auto' ? (source?.camera.kind ?? 'perspective') : projectionOverride

  useEffect(() => {
    const isOrtho = camera instanceof THREE.OrthographicCamera
    if ((kind === 'orthographic') === isOrtho) return

    const aspect = Math.max(size.width, 1) / Math.max(size.height, 1)
    let next: THREE.Camera
    if (kind === 'orthographic') {
      const height = 10
      const width = height * aspect
      next = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 200)
      // 保持视觉尺度：透视在当前位置的可见高度 → 正交 zoom。
      const fov = THREE.MathUtils.degToRad(
        camera instanceof THREE.PerspectiveCamera ? camera.fov : (source?.camera.fov ?? 35),
      )
      const distance = Math.max(
        0.1,
        camera.position.distanceTo(
          new THREE.Vector3().fromArray(source?.camera.target ?? [0, 0.9, 0]),
        ),
      )
      const visibleHeight = 2 * distance * Math.tan(fov / 2)
      ;(next as THREE.OrthographicCamera).zoom = Math.min(
        100,
        Math.max(0.01, height / Math.max(visibleHeight, 1e-3)),
      )
    } else {
      next = new THREE.PerspectiveCamera(source?.camera.fov ?? 35, aspect, 0.1, 200)
    }
    next.position.copy(camera.position)
    next.quaternion.copy(camera.quaternion)
    ;(next as THREE.PerspectiveCamera | THREE.OrthographicCamera).updateProjectionMatrix()
    set({ camera: next as THREE.PerspectiveCamera })
    // camera 变化由本次 set 触发；不加入依赖，避免循环。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, set, size.width, size.height, source?.camera.zoom, source?.camera.fov])

  return null
}

function SnapshotBridge() {
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    captureHandler = () => gl.domElement
    invalidateHandler = invalidate
    return () => {
      captureHandler = null
      invalidateHandler = null
    }
  }, [gl, invalidate])

  return null
}

/**
 * D13.6：frameloop="demand" 下的重绘触发。
 * React 场景/选中变化、指针交互、滚轮与 OrbitControls 阻尼都由这里补 invalidate。
 */
function DemandInvalidator() {
  const invalidate = useThree((state) => state.invalidate)
  const gl = useThree((state) => state.gl)
  const scene = useEditorStore((state) => state.scene)
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const lookThroughId = useEditorStore((state) => state.lookThroughId)
  const previewSignature = useEditorPreviewStore(
    (state) =>
      `${state.fullPrecision}:${state.lodEnabled}:${state.motionPreview}:${state.explodeProgress}`,
  )
  const renderSettings = useEditorRenderSettings()
  const viewportSignature = useViewportStore(
    (state) =>
      `${state.shading}:${state.quality}:${state.autoInstancing}:${state.projection}:${state.viewMode}:${state.clipEnabled}:${state.clipAxis}:${state.clipOffset}:${state.clipFlip}`,
  )

  useEffect(() => {
    // 首屏或场景切换时，几何/材质会分几轮 React effect 就绪；只 invalidate 一次
    // 可能在部分节点提交前就被消费掉，表现为要移动鼠标才补全。连续补足三帧，
    // 之后仍回到 demand，不引入常驻渲染。
    invalidate()
    let frame = 0
    let remaining = 2
    const redraw = () => {
      invalidate()
      remaining -= 1
      if (remaining > 0) frame = requestAnimationFrame(redraw)
    }
    frame = requestAnimationFrame(redraw)
    return () => cancelAnimationFrame(frame)
  }, [
    invalidate,
    scene,
    selectedIds,
    lookThroughId,
    previewSignature,
    renderSettings,
    viewportSignature,
  ])

  useEffect(() => {
    const element = gl.domElement
    const redraw = () => invalidate()
    element.addEventListener('pointerdown', redraw)
    element.addEventListener('pointermove', redraw)
    element.addEventListener('wheel', redraw, { passive: true })
    return () => {
      element.removeEventListener('pointerdown', redraw)
      element.removeEventListener('pointermove', redraw)
      element.removeEventListener('wheel', redraw)
    }
  }, [gl, invalidate])

  return null
}

function SceneNodeView({
  node,
  scene,
  shadows,
  motionPlaying,
  explodeProgress,
}: {
  node: SceneNode
  scene: Scene
  shadows: RenderProfileShadows
  motionPlaying: boolean
  explodeProgress: number
}) {
  const registry = useObjectRegistry()
  const owners = useContext(LinkedOwnersContext)
  const selectionTargetId = owners?.get(node.id) ?? node.id
  const selected = useEditorStore((state) => state.selectedIds.has(selectionTargetId))
  const isolationVisible = useContext(IsolationVisibilityContext)
  const instancedIds = useContext(InstancedNodeIdsContext)
  // M5-3：关键帧优先于 motion 预设，避免同一节点被两套运行时同时驱动。
  const animated = useContext(AnimatedNodeIdsContext)?.has(node.id) ?? false
  const ref = useRef<THREE.Group>(null)
  const motion = useMemo(() => (animated ? null : readMotionConfig(node)), [node, animated])
  const explode = useMemo(() => readExplodeConfig(node), [node])
  const explodeOffset = useExplodeOffsetLocal(node)

  useEffect(() => {
    // 虚拟节点不进入对象注册表，避免 TransformControls 绑定到会重建的运行时对象。
    if (owners?.has(node.id)) return
    if (ref.current) registry.setObject(node.id, ref.current)
    return () => registry.removeObject(node.id)
  }, [node.id, owners, registry])

  const children = scene.nodes.filter((child) => child.parentId === node.id)
  const instanced = instancedIds?.has(node.id) ?? false
  const childViews = children.map((child) => (
    <SceneNodeView
      key={child.id}
      node={child}
      scene={scene}
      shadows={shadows}
      motionPlaying={motionPlaying}
      explodeProgress={explodeProgress}
    />
  ))
  const content = (
    <>
      {node.type === 'mesh' && !instanced && (
        <MeshNode
          node={node}
          scene={scene}
          selected={selected}
          selectionTargetId={selectionTargetId}
        />
      )}
      {node.type === 'light' && <LightNode node={node} selected={selected} shadows={shadows} />}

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
      <PathMotionNode config={motion} playing={motionPlaying} resetOnStop>
        {content}
      </PathMotionNode>
    ) : (
      <MotionNode config={motion} playing={motionPlaying} resetOnStop>
        {content}
      </MotionNode>
    )
  ) : (
    content
  )

  return (
    <group
      ref={ref}
      name={node.name}
      userData={{ nodeId: node.id }}
      position={node.transform.position}
      quaternion={node.transform.rotation}
      scale={node.transform.scale}
      visible={
        node.visible &&
        isNodeVisibleWithCollections(node, scene.collections) &&
        (isolationVisible === null || isolationVisible.has(node.id))
      }
    >
      {explodeOffset ? <group position={explodeOffset}>{body}</group> : body}
    </group>
  )
}

/**
 * 平面与盒体（墙、地面、屋顶等大尺寸板件）统一绘制真实棱边。
 * 曲面小件沿用 Outlines 轮廓（不得开启 screenspace，否则 thickness 会被当作
 * 世界单位外扩，整片糊屏）。
 */
function usesEdgeHighlight(geometry: EditableGeometry): boolean {
  return getGeometryDefinition(geometry.shape)?.edgeHighlight ?? false
}

/** M3-7：3D 光标，仅编辑器可见。 */
function CursorHelper() {
  const cursor = useEditorStore((state) => state.cursor)
  const pivotMode = useEditorStore((state) => state.pivotMode)
  if (pivotMode !== 'cursor') return null
  return (
    <group position={cursor}>
      <axesHelper args={[0.2]} />
      <mesh>
        <sphereGeometry args={[0.012, 8, 8]} />
        <meshBasicMaterial color="#f472b6" depthTest={false} />
      </mesh>
    </group>
  )
}

/** D9.5：仅选中的相机显示视锥/正交框；只存在于编辑器，不参与 GLB/缩略图。 */
function CameraHelpers({ scene }: { scene: Scene }) {
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const cameras = scene.nodes.filter((node) => node.type === 'camera' && selectedIds.has(node.id))

  return (
    <>
      {cameras.map((node) =>
        node.type === 'camera' ? <CameraHelperObject key={node.id} node={node} /> : null,
      )}
    </>
  )
}

function CameraHelperObject({ node }: { node: Extract<SceneNode, { type: 'camera' }> }) {
  const camera = useMemo(() => {
    if (node.camera.kind === 'orthographic') {
      const camera = new THREE.OrthographicCamera(
        -1.2,
        1.2,
        0.8,
        -0.8,
        node.camera.near,
        node.camera.far,
      )
      camera.zoom = node.camera.zoom ?? 1
      camera.updateProjectionMatrix()
      return camera
    }
    return new THREE.PerspectiveCamera(node.camera.fov, 1.6, node.camera.near, node.camera.far)
  }, [node.camera])

  const helper = useMemo(() => new THREE.CameraHelper(camera), [camera])

  useEffect(() => {
    camera.position.fromArray(node.transform.position)
    camera.lookAt(new THREE.Vector3().fromArray(node.camera.target))
    camera.updateMatrixWorld()
    helper.update()
    return () => helper.dispose()
  }, [camera, helper, node.camera.target, node.transform.position])

  return <primitive object={helper} />
}

function MeshNode({
  node,
  scene,
  selected,
  selectionTargetId,
}: {
  node: Extract<SceneNode, { type: 'mesh' }>
  scene: Scene
  selected: boolean
  selectionTargetId: string
}) {
  const fullPrecision = useEditorPreviewStore((state) => state.fullPrecision)
  const lodEnabled = useEditorPreviewStore((state) => state.lodEnabled)
  const modelGeometry = isModelGeometry(node.geometry) ? node.geometry : null
  const modelMesh = useModelMesh(modelGeometry?.modelId ?? '', modelGeometry?.meshKey ?? '')
  const meshRef = useRef<THREE.Mesh>(null)
  const editNodeId = useMeshEditStore((state) => state.nodeId)
  const editMesh = useMeshEditStore((state) => state.mesh)
  const editingThis = editNodeId === node.id
  const lodEligible = !modelGeometry && isLodEligible(node.geometry)
  const lodTier = useDistanceLod(meshRef, lodEnabled && lodEligible, 'preview')
  const preview = !fullPrecision && (!lodEnabled || !lodEligible || lodTier === 'preview')
  // D13.2：与分享页/缩略图/导出共用引用计数几何缓存。
  const baseGeometry = useSharedGeometry(modelGeometry ? null : node.geometry, { preview })
  // M2：修改器/材质槽/投影走与 GLB 导出相同的求值器。
  const evaluated = useEvaluatedMeshGeometry(
    node as unknown as MeshSceneNodeV3,
    scene as unknown as SceneV3,
  )
  const geometry =
    evaluated.needsEvaluation && evaluated.geometry
      ? evaluated.geometry
      : modelGeometry
        ? modelMesh.geometry
        : baseGeometry

  const invalidate = useThree((state) => state.invalidate)
  const envMapIntensityByMaterial = useEditorRenderSettings(
    (state) => state.materialEnvMapIntensity,
  )
  const shading = useViewportStore((state) => state.shading)
  const qualityChoice = useViewportStore((state) => state.quality)
  const transmission = resolveRenderQuality(resolveQualityTier(qualityChoice)).transmission
  const wireframe = shading === 'wireframe'
  const xray = shading === 'xray'

  // D13.6：贴图/模型几何异步就绪后按需渲染不会自动出帧，需要补一次 invalidate。
  useEffect(() => {
    invalidate()
  }, [invalidate, geometry, modelMesh.geometry, evaluated.issues])
  const edgeHighlight = useMemo(
    () => (isModelGeometry(node.geometry) ? false : usesEdgeHighlight(node.geometry)),
    [node.geometry],
  )
  const booleanOperand = useMemo(
    () => collectBooleanOperandIds(scene as unknown as SceneV3).has(node.id),
    [node.id, scene],
  )

  if (booleanOperand) return null
  if (modelGeometry && modelMesh.status === 'missing') {
    return (
      <mesh
        castShadow={node.castShadow}
        receiveShadow={node.receiveShadow}
        userData={{ snapSurface: true, nodeId: node.id }}
      >
        <boxGeometry args={[0.4, 0.4, 0.4]} />
        <meshBasicMaterial color="#ef4444" wireframe />
      </mesh>
    )
  }
  if (!geometry) return null

  const slotIds = (node as unknown as MeshSceneNodeV3).materialSlots?.length
    ? (node as unknown as MeshSceneNodeV3).materialSlots!
    : null
  const material = node.materialId ? scene.materials[node.materialId] : undefined
  const slotMaterials = slotIds
    ? slotIds.map((id) => scene.materials[id] as (typeof scene.materials)[string] | undefined)
    : null
  const envMapIntensity = node.materialId ? (envMapIntensityByMaterial[node.materialId] ?? 1) : 1

  return (
    <>
      {editingThis && editMesh && <MeshEditOverlay mesh={editMesh} />}
      <mesh
        ref={meshRef}
        castShadow={node.castShadow}
        receiveShadow={node.receiveShadow}
        userData={{ snapSurface: true, nodeId: node.id }}
        onPointerDown={(event) => {
          event.stopPropagation()
          const edit = useMeshEditStore.getState()
          if (editingThis && edit.mesh && edit.topology && meshRef.current) {
            const additive =
              event.nativeEvent.shiftKey || event.nativeEvent.metaKey || event.nativeEvent.ctrlKey
            const target = meshRef.current.worldToLocal(event.point.clone())
            const threshold =
              Math.max(
                ...Array.from({ length: 3 }, (_, axis) => {
                  let min = Infinity
                  let max = -Infinity
                  for (let v = 0; v < edit.mesh!.positions.length / 3; v += 1) {
                    const value = edit.mesh!.positions[v * 3 + axis]!
                    min = Math.min(min, value)
                    max = Math.max(max, value)
                  }
                  return max - min
                }),
              ) * 0.06
            let index: number | null = null
            if (edit.mode === 'face') {
              index = event.faceIndex ?? null
            } else if (edit.mode === 'vertex') {
              index = meshEditPickVertex(edit.mesh, target, threshold)
            } else {
              index = meshEditPickEdge(edit.mesh, edit.topology, target, threshold)
            }
            if (index !== null) {
              const mode = additive ? (edit.selected.has(index) ? 'subtract' : 'add') : 'replace'
              edit.select(index, mode)
            }
            return
          }
          const state = useEditorStore.getState()
          if (event.nativeEvent.metaKey || event.nativeEvent.ctrlKey) {
            state.toggleSelected(selectionTargetId)
          } else {
            state.select(selectionTargetId)
          }
        }}
      >
        <primitive object={geometry} attach="geometry" />
        {slotMaterials ? (
          slotMaterials.map((slotMaterial, index) => (
            <MeshMaterialView
              key={`${node.id}:${index}`}
              material={slotMaterial}
              envMapIntensity={
                slotIds?.[index] ? (envMapIntensityByMaterial[slotIds[index]] ?? 1) : 1
              }
              attach={`material-${index}`}
              transmission={transmission}
              wireframe={wireframe}
              xray={xray}
            />
          ))
        ) : (
          <MeshMaterialView
            material={material}
            envMapIntensity={envMapIntensity}
            transmission={transmission}
            wireframe={wireframe}
            xray={xray}
          />
        )}
        {selected &&
          (edgeHighlight ? (
            <Edges color="#38bdf8" threshold={15} />
          ) : (
            <Outlines thickness={1} color="#38bdf8" />
          ))}
        {evaluated.issues.length > 0 && (
          <Html position={[0, 0.5, 0]} center zIndexRange={[20, 0]}>
            <div
              title={evaluated.issues.map((issue) => issue.message).join('\n')}
              style={{
                width: 18,
                height: 18,
                borderRadius: 999,
                background: '#dc2626',
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'help',
              }}
            >
              !
            </div>
          </Html>
        )}
      </mesh>
    </>
  )
}

function LightNode({
  node,
  selected,
  shadows,
}: {
  node: Extract<SceneNode, { type: 'light' }>
  selected: boolean
  shadows: RenderProfileShadows
}) {
  const target = useMemo(() => new THREE.Object3D(), [])
  const relativeTarget = useMemo<[number, number, number]>(
    () => [
      node.light.target[0] - node.transform.position[0],
      node.light.target[1] - node.transform.position[1],
      node.light.target[2] - node.transform.position[2],
    ],
    [node.light.target, node.transform.position],
  )

  useEffect(() => {
    target.position.fromArray(relativeTarget)
    target.updateMatrixWorld()
  }, [relativeTarget, target])

  const light = node.light
  const color = resolveLightColor(light)
  const ies = resolveIesLighting(light)
  const intensity = ies?.intensity ?? light.intensity
  const castShadow = shadows.enabled && light.castShadow && light.kind !== 'rectArea'
  const groundColor = useEditorRenderSettings(
    (state) => state.hemisphereGroundColors[node.id] ?? RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  )
  const shadowProps = {
    'shadow-mapSize-width': shadows.mapSize,
    'shadow-mapSize-height': shadows.mapSize,
    'shadow-bias': shadows.bias,
    'shadow-normalBias': shadows.normalBias,
    'shadow-radius': shadows.radius,
  } as const

  return (
    <>
      {light.kind === 'ambient' && (
        <ambientLight color={color} intensity={intensity} userData={{ nodeId: node.id }} />
      )}
      {light.kind === 'hemisphere' && (
        <hemisphereLight
          color={color}
          groundColor={groundColor}
          intensity={intensity}
          userData={{ nodeId: node.id }}
        />
      )}
      {light.kind === 'directional' && (
        <directionalLight
          color={color}
          intensity={intensity}
          castShadow={castShadow}
          userData={{ nodeId: node.id }}
          {...shadowProps}
          target={target}
        />
      )}
      {light.kind === 'point' && (
        <pointLight
          color={color}
          intensity={intensity}
          distance={ies?.distance ?? light.distance ?? 0}
          castShadow={castShadow}
          userData={{ nodeId: node.id }}
          {...shadowProps}
        />
      )}
      {light.kind === 'spot' && (
        <spotLight
          color={color}
          intensity={intensity}
          distance={ies?.distance ?? light.distance ?? 0}
          angle={ies?.angle ?? light.angle ?? Math.PI / 6}
          penumbra={ies?.penumbra ?? light.penumbra ?? 0.3}
          castShadow={castShadow}
          userData={{ nodeId: node.id }}
          {...shadowProps}
          target={target}
        />
      )}
      {light.kind === 'rectArea' && (
        <RectAreaLightView
          color={color}
          intensity={intensity}
          width={light.width ?? 1}
          height={light.height ?? 1}
          target={relativeTarget}
          nodeId={node.id}
        />
      )}
      {(light.kind === 'directional' || light.kind === 'spot') && <primitive object={target} />}
      {selected && (
        <mesh userData={{ ignoreDrop: true }}>
          <sphereGeometry args={[0.1, 16, 12]} />
          <meshBasicMaterial color="#fbbf24" wireframe />
        </mesh>
      )}
    </>
  )
}

/**
 * three-stdlib 的 TransformControls 不派发 dragging-changed，drei 无法自动
 * 暂停 OrbitControls；这里兜底在指针抬起或手柄卸载时清掉拖动标记。
 */
function useGizmoDragReset() {
  useEffect(() => {
    const reset = () => {
      const state = useEditorStore.getState()
      if (state.gizmoDragging) state.setGizmoDragging(false)
    }
    window.addEventListener('pointerup', reset)
    window.addEventListener('pointercancel', reset)
    return () => {
      window.removeEventListener('pointerup', reset)
      window.removeEventListener('pointercancel', reset)
      reset()
    }
  }, [])
}

function GizmoController({ scene, objectsVersion }: { scene: Scene; objectsVersion: number }) {
  useGizmoDragReset()
  const registry = useObjectRegistry()
  const selectedId = useEditorStore((state) => state.selectedId)
  const selectedCount = useEditorStore((state) => state.selectedIds.size)
  const tool = useEditorStore((state) => state.tool)
  const space = useEditorStore((state) => state.space)
  const snapEnabled = useEditorStore((state) => state.snapEnabled)
  const lookThrough = useEditorStore((state) => state.lookThroughId)
  const editingSweepPoints = useEditorStore((state) => state.editingSweepPoints)

  const node = getNode(scene, selectedId)
  const object = selectedId ? registry.get(selectedId) : undefined
  void objectsVersion

  if (lookThrough || selectedCount > 1 || !node || !object || node.locked || editingSweepPoints)
    return null

  const snap = scene.editor.snap

  return (
    <TransformControls
      object={object}
      mode={tool}
      space={space}
      translationSnap={snapEnabled ? snap.translate : null}
      rotationSnap={snapEnabled ? (snap.rotate * Math.PI) / 180 : null}
      scaleSnap={snapEnabled ? snap.scale : null}
      onMouseDown={() => {
        useEditorStore.getState().beginInteraction()
        useEditorStore.getState().setGizmoDragging(true)
      }}
      onMouseUp={() => {
        useEditorStore.getState().endInteraction()
        useEditorStore.getState().setGizmoDragging(false)
      }}
      onObjectChange={() => {
        const current = useEditorStore.getState()
        const selected = current.selectedId
        if (!selected) return

        const transform: SceneTransform = {
          position: [
            Number(object.position.x.toFixed(6)),
            Number(object.position.y.toFixed(6)),
            Number(object.position.z.toFixed(6)),
          ],
          rotation: [
            object.quaternion.x,
            object.quaternion.y,
            object.quaternion.z,
            object.quaternion.w,
          ],
          scale: [
            Number(object.scale.x.toFixed(6)),
            Number(object.scale.y.toFixed(6)),
            Number(object.scale.z.toFixed(6)),
          ],
        }

        current.setTransform(selected, transform, { record: false })
      }}
    />
  )
}

function MultiGizmoController({ scene, objectsVersion }: { scene: Scene; objectsVersion: number }) {
  useGizmoDragReset()
  const registry = useObjectRegistry()
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const tool = useEditorStore((state) => state.tool)
  const space = useEditorStore((state) => state.space)
  const snapEnabled = useEditorStore((state) => state.snapEnabled)
  const lookThrough = useEditorStore((state) => state.lookThroughId)
  const [proxy, setProxy] = useState<THREE.Group | null>(null)
  const setProxyRef = useCallback((value: THREE.Group | null) => setProxy(value), [])
  const dragRef = useRef<{
    proxyMatrix: THREE.Matrix4
    items: Array<{
      id: string
      world: THREE.Matrix4
      parentWorld: THREE.Matrix4
    }>
  } | null>(null)

  // 只驱动选中集合里最上层的未锁定节点；子节点跟随祖先，避免被移动两次。
  const roots = useMemo(() => {
    const topIds = new Set(topLevelSelectionIds(scene, selectedIds))
    return getSelectedNodes(scene, selectedIds).filter(
      (node) => topIds.has(node.id) && !node.locked,
    )
  }, [scene, selectedIds])

  const placePivot = useCallback(() => {
    if (!proxy) return
    const box = new THREE.Box3()
    let hasBox = false
    const fallback = new THREE.Vector3()
    let counted = 0

    for (const node of roots) {
      const object = registry.get(node.id)
      if (!object) continue
      object.updateWorldMatrix(true, true)
      const objectBox = new THREE.Box3().setFromObject(object)
      if (!objectBox.isEmpty()) {
        box.union(objectBox)
        hasBox = true
      }
      fallback.add(new THREE.Vector3().setFromMatrixPosition(object.matrixWorld))
      counted += 1
    }

    if (counted === 0) return
    if (!hasBox) fallback.divideScalar(counted)
    const center = hasBox ? box.getCenter(new THREE.Vector3()) : fallback
    proxy.position.copy(center)
    proxy.quaternion.identity()
    proxy.scale.set(1, 1, 1)
    proxy.updateMatrixWorld(true)
  }, [proxy, registry, roots])

  useEffect(() => {
    // 拖拽过程中场景每帧变化，不要用旧中心覆盖正在拖拽的 pivot。
    if (!dragRef.current) placePivot()
  }, [placePivot, objectsVersion, scene])

  if (lookThrough || roots.length < 2) {
    return <group ref={setProxyRef} />
  }

  const snap = scene.editor.snap

  const handleMouseDown = () => {
    useEditorStore.getState().setGizmoDragging(true)
    if (!proxy) return
    proxy.updateMatrixWorld(true)
    const items: Array<{
      id: string
      world: THREE.Matrix4
      parentWorld: THREE.Matrix4
    }> = []

    for (const node of roots) {
      const object = registry.get(node.id)
      if (!object) continue
      object.updateWorldMatrix(true, false)
      items.push({
        id: node.id,
        world: object.matrixWorld.clone(),
        parentWorld: object.parent?.matrixWorld.clone() ?? new THREE.Matrix4(),
      })
    }

    dragRef.current = { proxyMatrix: proxy.matrixWorld.clone(), items }
    useEditorStore.getState().beginInteraction()
  }

  const handleMouseUp = () => {
    dragRef.current = null
    useEditorStore.getState().setGizmoDragging(false)
    useEditorStore.getState().endInteraction()
    window.requestAnimationFrame(placePivot)
  }

  const handleObjectChange = () => {
    const start = dragRef.current
    if (!start || !proxy) return
    proxy.updateMatrixWorld(true)

    const delta = new THREE.Matrix4().multiplyMatrices(
      proxy.matrixWorld,
      start.proxyMatrix.clone().invert(),
    )
    const position = new THREE.Vector3()
    const rotation = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    const items = start.items.map((item) => {
      const world = new THREE.Matrix4().multiplyMatrices(delta, item.world)
      const local = new THREE.Matrix4().multiplyMatrices(item.parentWorld.clone().invert(), world)
      local.decompose(position, rotation, scale)
      return {
        id: item.id,
        transform: {
          position: [
            Number(position.x.toFixed(6)),
            Number(position.y.toFixed(6)),
            Number(position.z.toFixed(6)),
          ] as [number, number, number],
          rotation: [rotation.x, rotation.y, rotation.z, rotation.w] as [
            number,
            number,
            number,
            number,
          ],
          scale: [
            Math.max(0.001, Number(scale.x.toFixed(6))),
            Math.max(0.001, Number(scale.y.toFixed(6))),
            Math.max(0.001, Number(scale.z.toFixed(6))),
          ] as [number, number, number],
        },
      }
    })
    useEditorStore.getState().setTransforms(items, { record: false })
  }

  return (
    <>
      <group ref={setProxyRef} />
      {proxy && (
        <TransformControls
          object={proxy}
          mode={tool}
          space={space}
          translationSnap={snapEnabled ? snap.translate : null}
          rotationSnap={snapEnabled ? (snap.rotate * Math.PI) / 180 : null}
          scaleSnap={snapEnabled ? snap.scale : null}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onObjectChange={handleObjectChange}
        />
      )}
    </>
  )
}

function recordView(camera: THREE.Camera, target: THREE.Vector3): void {
  const ortho = camera instanceof THREE.OrthographicCamera
  const near =
    camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera
      ? camera.near
      : 0.1
  const far =
    camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera
      ? camera.far
      : 200
  writeEditorView({
    position: [
      Number(camera.position.x.toFixed(6)),
      Number(camera.position.y.toFixed(6)),
      Number(camera.position.z.toFixed(6)),
    ],
    target: [Number(target.x.toFixed(6)), Number(target.y.toFixed(6)), Number(target.z.toFixed(6))],
    projection: ortho ? 'orthographic' : 'perspective',
    fov: camera instanceof THREE.PerspectiveCamera ? camera.fov : 35,
    near,
    far,
    zoom: ortho ? camera.zoom : 1,
  })
}

function applyOrthographicProjection(
  camera: THREE.OrthographicCamera,
  aspect: number,
  zoom: number,
) {
  const height = 10
  const width = height * aspect
  camera.left = -width / 2
  camera.right = width / 2
  camera.top = height / 2
  camera.bottom = -height / 2
  camera.zoom = Math.max(0.01, zoom)
  camera.updateProjectionMatrix()
}

function boundsOfNodes(registry: ObjectRegistry, nodes: SceneNode[]): THREE.Box3 {
  const box = new THREE.Box3()
  for (const node of nodes) {
    if (node.type !== 'mesh') continue
    const object = registry.get(node.id)
    if (!object) continue
    object.updateWorldMatrix(true, true)
    box.expandByObject(object)
  }
  return box
}

function CameraRig({ scene }: { scene: Scene }) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  const size = useThree((state) => state.size)
  const controls = useThree((state) => state.controls) as
    (THREE.EventDispatcher & { target: THREE.Vector3; update: () => void }) | null
  const registry = useObjectRegistry()
  const activeId = scene.editor.activeCameraId
  const lookThroughId = useEditorStore((state) => state.lookThroughId)
  const viewCommand = useEditorStore((state) => state.viewCommand)
  const poseCommand = useEditorStore((state) => state.poseCommand)
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const sourceId = lookThroughId ?? activeId
  const sourceNode = getNode(scene, sourceId)
  const node = sourceNode?.type === 'camera' ? sourceNode : null
  const kind = node?.camera.kind ?? 'perspective'
  const isLookThrough = Boolean(lookThroughId)
  const transformActive = useTransformSession((state) => state.active)
  const marqueeMode = useEditorStore((state) => state.marqueeMode)
  const measureMode = useEditorStore((state) => state.measureMode)
  // 手柄拖动期间必须关掉轨道控制，否则拖圆环会同时转动相机，表现为“抓不住”。
  const gizmoDragging = useEditorStore((state) => state.gizmoDragging)
  const meshBoxSelect = useMeshEditStore((state) => state.boxSelect && state.nodeId !== null)
  const viewMode = useViewportStore((state) => state.viewMode)
  // 仅在相机参数真正变化时同步视角，避免编辑其它节点时相机被重置。
  const cameraSignature = node
    ? [
        kind,
        ...node.transform.position,
        ...node.camera.target,
        node.camera.fov,
        node.camera.near,
        node.camera.far,
        node.camera.zoom ?? 1,
      ].join(':')
    : ''

  useEffect(() => {
    const current = useEditorStore.getState().scene
    if (!current || !controls) return

    const source = getNode(current, sourceId)
    if (!source || source.type !== 'camera') return

    const target = new THREE.Vector3().fromArray(source.camera.target)
    const aspect = Math.max(size.width, 1) / Math.max(size.height, 1)
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = source.camera.fov
      camera.near = source.camera.near
      camera.far = source.camera.far
      camera.updateProjectionMatrix()
    } else if (camera instanceof THREE.OrthographicCamera) {
      camera.near = source.camera.near
      camera.far = source.camera.far
      applyOrthographicProjection(camera, aspect, source.camera.zoom ?? 1)
    }

    camera.position.fromArray(source.transform.position)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    controls.target.copy(target)
    controls.update()
    recordView(camera, target)
  }, [camera, controls, sourceId, cameraSignature, size.width, size.height])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (useEditorStore.getState().lookThroughId) {
        useEditorStore.getState().setLookThrough(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const handler = () => {
      const state = useEditorStore.getState()
      const object = state.selectedId ? registry.get(state.selectedId) : undefined
      if (!object || !controls) return

      const box = new THREE.Box3().setFromObject(object)
      const center = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3())
      const distance = Math.max(size.length() * 1.4, 1.2)
      const direction = camera.position.clone().sub(controls.target).normalize()
      if (direction.lengthSq() < 0.001) direction.set(1, 0.8, 1).normalize()

      controls.target.copy(center)
      camera.position.copy(center).addScaledVector(direction, distance)
      camera.lookAt(center)
      controls.update()
      recordView(camera, center)
    }

    window.addEventListener('s3d:focus-selected', handler)
    return () => window.removeEventListener('s3d:focus-selected', handler)
  }, [camera, controls, registry])

  // D9.6：轴视图 / Fit，只移动观察相机，不写入活动相机。
  useEffect(() => {
    if (!viewCommand || !controls) return

    const state = useEditorStore.getState()
    const currentScene = state.scene
    if (!currentScene) return

    const selection = getSelectedNodes(currentScene, selectedIds).filter(
      (item) => item.type === 'mesh',
    )
    const useSelection = viewCommand.type === 'fit-selection' && selection.length > 0
    const nodes = useSelection
      ? selection
      : currentScene.nodes.filter((item) => item.type === 'mesh')
    const box = boundsOfNodes(registry, nodes)
    const isEmpty = box.isEmpty()
    const center = isEmpty
      ? new THREE.Vector3(0, 0.9, 0)
      : box.getBoundingSphere(new THREE.Sphere()).center.clone()
    const radius = isEmpty ? 3 : Math.max(box.getBoundingSphere(new THREE.Sphere()).radius, 0.5)

    const isFit = viewCommand.type === 'fit-all' || viewCommand.type === 'fit-selection'
    if (isFit) {
      const direction =
        camera.position.clone().sub(controls.target).normalize().lengthSq() < 0.001
          ? new THREE.Vector3(1, 0.8, 1).normalize()
          : camera.position.clone().sub(controls.target).normalize()

      if (camera instanceof THREE.OrthographicCamera) {
        const aspect = Math.max(size.width, 1) / Math.max(size.height, 1)
        const zoom = Math.min(100, Math.max(0.01, 10 / (radius * 2.4)))
        applyOrthographicProjection(camera, aspect, zoom)
        camera.position.copy(center).addScaledVector(direction, radius * 2.4)
      } else {
        const fov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov)
        const distance = (radius / Math.sin(fov / 2)) * 1.25
        camera.position.copy(center).addScaledVector(direction, distance)
      }
      controls.target.copy(center)
      camera.lookAt(center)
    } else {
      const directions: Record<string, [number, number, number]> = {
        top: [0, 1, 0.0001],
        front: [0, 0, 1],
        right: [1, 0, 0],
        iso: [1, 0.8, 1],
      }
      const raw = directions[viewCommand.type] ?? [1, 0.8, 1]
      const direction = new THREE.Vector3(...raw).normalize()
      const distance = Math.max(camera.position.distanceTo(controls.target), radius * 2)
      const pivot = controls.target.clone()
      camera.position.copy(pivot).addScaledVector(direction, distance)
      camera.lookAt(pivot)
    }

    camera.updateMatrixWorld()
    controls.update()
    recordView(camera, controls.target)
    // 只在命令变化时执行，选中集合变化不应重复触发。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewCommand?.nonce, controls])

  // D9.7：书签跳转。只移动观察相机，不写入活动相机。
  useEffect(() => {
    if (!poseCommand || !controls) return

    const view = poseCommand.view
    const aspect = Math.max(size.width, 1) / Math.max(size.height, 1)
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = view.fov
      camera.near = view.near
      camera.far = view.far
      camera.updateProjectionMatrix()
    } else if (camera instanceof THREE.OrthographicCamera) {
      camera.near = view.near
      camera.far = view.far
      applyOrthographicProjection(camera, aspect, view.zoom)
    }

    const target = new THREE.Vector3().fromArray(view.target)
    camera.position.fromArray(view.position)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    controls.target.copy(target)
    controls.update()
    recordView(camera, target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poseCommand?.nonce, controls, camera, size.width, size.height])

  /** Shift + 左键拖拽临时切换为平移，松手恢复旋转。 */
  useEffect(() => {
    if (!controls) return
    const orbit = controls as unknown as { mouseButtons: { LEFT: number } }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Shift') return
      orbit.mouseButtons.LEFT = event.type === 'keydown' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE
    }

    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      orbit.mouseButtons.LEFT = THREE.MOUSE.ROTATE
    }
  }, [controls])

  /** 触控板横向双指滑动平移视图；纵向滚动仍交给 OrbitControls 缩放。 */
  useEffect(() => {
    if (!controls) return
    const orbit = controls as unknown as { target: THREE.Vector3; update: () => void }
    const element = gl.domElement

    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return

      const height = element.clientHeight || 1
      const distance = camera.position.distanceTo(orbit.target)
      const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 50
      const worldPerPixel = (2 * distance * Math.tan((fov * Math.PI) / 360)) / height
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0)
      const move = right.multiplyScalar(-event.deltaX * worldPerPixel)

      camera.position.add(move)
      orbit.target.add(move)
      orbit.update()
      recordView(camera, orbit.target)
    }

    element.addEventListener('wheel', onWheel, { passive: true })
    return () => element.removeEventListener('wheel', onWheel)
  }, [camera, controls, gl])

  return (
    <>
      <OrbitControls
        key={`${sourceId ?? 'none'}:${kind}`}
        makeDefault
        enabled={
          viewMode === 'orbit' &&
          !isLookThrough &&
          !transformActive &&
          !gizmoDragging &&
          marqueeMode === null &&
          !measureMode &&
          !meshBoxSelect
        }
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2 + 0.01}
        onChange={() => {
          invalidate()
          if (!controls) return
          recordView(camera, controls.target)
        }}
        onEnd={() => {
          invalidate()
          if (isLookThrough) return
          const current = useEditorStore.getState()
          if (current.viewPinned) return
          const active = current.scene?.editor.activeCameraId
          if (!active || !controls) return

          const target = getNode(current.scene!, active)
          if (!target || target.type !== 'camera') return

          current.patchNode(
            active,
            {
              transform: {
                position: [
                  Number(camera.position.x.toFixed(6)),
                  Number(camera.position.y.toFixed(6)),
                  Number(camera.position.z.toFixed(6)),
                ],
                rotation: [
                  camera.quaternion.x,
                  camera.quaternion.y,
                  camera.quaternion.z,
                  camera.quaternion.w,
                ],
                scale: [1, 1, 1],
              },
              camera: {
                ...target.camera,
                target: [
                  Number(controls.target.x.toFixed(6)),
                  Number(controls.target.y.toFixed(6)),
                  Number(controls.target.z.toFixed(6)),
                ],
              },
            },
            { record: false },
          )
        }}
      />
    </>
  )
}

/**
 * 曲线管绘制的世界坐标拾取器：以 OrbitControls 的观察点为草图平面中心，
 * 平面法线朝相机，点击落在与屏幕平行的平面上。用户先转到想要的视角，
 * 再沿轮廓点支点；绘制期间暂停轨道旋转，避免点击被当成拖拽。
 */
function SweepWorldPicker() {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const controls = useThree((state) => state.controls) as {
    enabled: boolean
    target?: THREE.Vector3
  } | null
  const sweepDrawActive = useEditorStore((state) => state.sweepDrawActive)
  const raycaster = useRef(new THREE.Raycaster())

  useEffect(() => {
    const hitPoint = new THREE.Vector3()
    const normal = new THREE.Vector3()
    const target = new THREE.Vector3()
    sweepWorldPicker = (clientX, clientY) => {
      const element = gl.domElement
      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.current.setFromCamera(ndc, camera)

      if (controls?.target) target.copy(controls.target)
      else target.set(0, 0, 0)
      camera.getWorldDirection(normal)
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, target)
      if (!raycaster.current.ray.intersectPlane(plane, hitPoint)) return null

      const snap = useEditorStore.getState().scene?.editor.snap.translate ?? 0.01
      const step = snap > 0 ? snap : 0.01
      const round = (value: number) => Number((Math.round(value / step) * step).toFixed(6))
      return [round(hitPoint.x), round(hitPoint.y), round(hitPoint.z)]
    }
    return () => {
      sweepWorldPicker = null
    }
  }, [camera, gl, controls])

  useEffect(() => {
    if (!controls) return
    if (!sweepDrawActive) return
    const previous = controls.enabled
    controls.enabled = false
    return () => {
      controls.enabled = previous
    }
  }, [controls, sweepDrawActive])

  return null
}

/**
 * 墙体洞口手柄：选中一面墙后，在每个洞口中心显示一个可拖拽点，
 * 在墙面内改洞口位置（门洞只能水平移动，始终保持落地）。
 */
function WallOpeningHandles({ scene }: { scene: Scene }) {
  const registry = useObjectRegistry()
  const selectedId = useEditorStore((state) => state.selectedId)
  const node = selectedId ? getNode(scene, selectedId) : null
  const object = selectedId ? registry.get(selectedId) : undefined

  if (!node || node.type !== 'mesh' || !hasWallOpenings(node.geometry) || !object) {
    return null
  }

  return (
    <>
      {node.geometry.openings.map((opening) => (
        <WallOpeningHandle
          key={`${node.id}-${opening.id}`}
          nodeId={node.id}
          openingId={opening.id}
          object={object}
        />
      ))}
    </>
  )
}

function WallOpeningHandle({
  nodeId,
  openingId,
  object,
}: {
  nodeId: string
  openingId: string
  object: THREE.Object3D
}) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const controls = useThree((state) => state.controls) as { enabled: boolean } | null
  const [hovered, setHovered] = useState(false)
  const dragging = useRef(false)
  const plane = useRef<THREE.Plane | null>(null)

  const scene = useEditorStore((state) => state.scene)
  const geometry = useMemo(() => {
    const current = scene?.nodes.find((item) => item.id === nodeId)
    if (!current || current.type !== 'mesh' || !hasWallOpenings(current.geometry)) return null
    // 圆柱墙的洞口沿弧面分布，平面拖拽会错位；v1 只在属性面板里按弧长编辑。
    return current.geometry.shape === 'cylinderWall' ? null : current.geometry
  }, [nodeId, scene])

  const target = geometry?.openings.find((item) => item.id === openingId)
  const world = useMemo(() => {
    if (!geometry || !target) return new THREE.Vector3()
    const halfWidth = geometry.params.width / 2
    const halfHeight = geometry.params.height / 2
    const halfThickness =
      (geometry.shape === 'wedge' || geometry.shape === 'trapezoidWall'
        ? geometry.params.depth
        : geometry.params.thickness) / 2
    return new THREE.Vector3(
      target.x - halfWidth,
      target.y + target.height / 2 - halfHeight,
      halfThickness + 0.02,
    ).applyMatrix4(object.matrixWorld)
  }, [geometry, object, target])

  const radius = useMemo(
    () => Math.min(0.04, Math.max(0.006, camera.position.distanceTo(world) * 0.008)),
    [camera, world],
  )

  const handleDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    dragging.current = true
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(object.matrixWorld).normalize()
    plane.current = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, world)
    if (controls) controls.enabled = false
    gl.domElement.style.cursor = 'grabbing'
    useEditorStore.getState().beginInteraction()
  }

  useEffect(() => {
    const element = gl.domElement
    const raycaster = new THREE.Raycaster()

    const handleMove = (event: PointerEvent) => {
      if (!dragging.current || !plane.current) return
      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.setFromCamera(ndc, camera)
      const hit = new THREE.Vector3()
      if (!raycaster.ray.intersectPlane(plane.current, hit)) return

      const local = object.worldToLocal(hit.clone())
      const state = useEditorStore.getState()
      const scene = state.scene
      if (!scene) return
      const node = scene.nodes.find((item) => item.id === nodeId)
      if (!node || node.type !== 'mesh' || !hasWallOpenings(node.geometry)) return
      const wall = node.geometry
      if (wall.shape === 'cylinderWall') return
      const current = wall.openings.find((item) => item.id === openingId)
      if (!current) return

      const snap = scene.editor.snap.translate
      const step = state.snapEnabled && snap > 0 ? snap : 0
      const round = (value: number) =>
        Number((step > 0 ? Math.round(value / step) * step : value).toFixed(6))
      const clamp = (value: number, min: number, max: number) =>
        Number(Math.min(max, Math.max(min, value)).toFixed(6))

      const wallWidth = wall.params.width
      const wallHeight = wall.params.height
      const halfWidth = wallWidth / 2
      const halfHeight = wallHeight / 2
      const minX = 0.05 + current.width / 2
      const maxX = Math.max(minX, wallWidth - 0.05 - current.width / 2)
      const x = clamp(round(local.x + halfWidth), minX, maxX)
      const rawBottom = local.y + halfHeight - current.height / 2
      const minY = 0.05
      // 三角墙 / 梯形墙的可用高度随 x 变化：取洞口左右边缘与中点三处的最低值
      const ceilingAt = (px: number) => wallProfileCeiling(wall, px)
      const maxTop =
        Math.min(ceilingAt(x - current.width / 2), ceilingAt(x), ceilingAt(x + current.width / 2)) -
        0.05
      const maxY = Math.max(minY, maxTop - current.height)
      // 先吸附再夹紧，避免 0.1 吸附把洞口推到边界外。
      const y = current.kind === 'door' ? 0 : clamp(round(rawBottom), minY, maxY)

      state.setGeometry(
        nodeId,
        {
          ...wall,
          openings: wall.openings.map((item) =>
            item.id === openingId ? { ...item, x: round(x), y: round(y) } : item,
          ),
        },
        { record: false },
      )
    }

    const handleUp = () => {
      if (!dragging.current) return
      dragging.current = false
      plane.current = null
      if (controls) controls.enabled = true
      gl.domElement.style.cursor = ''
      useEditorStore.getState().endInteraction()
    }

    element.addEventListener('pointermove', handleMove)
    element.addEventListener('pointerup', handleUp)
    element.addEventListener('pointercancel', handleUp)
    return () => {
      element.removeEventListener('pointermove', handleMove)
      element.removeEventListener('pointerup', handleUp)
      element.removeEventListener('pointercancel', handleUp)
      if (dragging.current) {
        dragging.current = false
        if (controls) controls.enabled = true
        gl.domElement.style.cursor = ''
      }
    }
  }, [camera, controls, gl, nodeId, object, openingId])

  if (!geometry || !target) return null

  return (
    <mesh
      position={world}
      onPointerDown={handleDown}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <sphereGeometry args={[radius, 16, 12]} />
      <meshBasicMaterial
        color={hovered || dragging.current ? '#fbbf24' : '#f59e0b'}
        depthTest={false}
        transparent
        opacity={0.92}
      />
    </mesh>
  )
}

function SweepPointHandles({ scene }: { scene: Scene }) {
  const registry = useObjectRegistry()
  const selectedId = useEditorStore((state) => state.selectedId)
  const editingSweepPoints = useEditorStore((state) => state.editingSweepPoints)
  const node = selectedId ? getNode(scene, selectedId) : null
  const object = selectedId ? registry.get(selectedId) : undefined

  if (
    !editingSweepPoints ||
    !node ||
    node.type !== 'mesh' ||
    node.geometry.kind !== 'sweep' ||
    !object
  ) {
    return null
  }

  return (
    <>
      {node.geometry.points.map((point, index) => (
        <SweepPointHandle
          key={`${node.id}-${index}`}
          nodeId={node.id}
          object={object}
          index={index}
          point={point}
        />
      ))}
    </>
  )
}

function SweepPointHandle({
  nodeId,
  object,
  index,
  point,
}: {
  nodeId: string
  object: THREE.Object3D
  index: number
  point: readonly [number, number, number]
}) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const controls = useThree((state) => state.controls) as { enabled: boolean } | null
  const [hovered, setHovered] = useState(false)
  const dragging = useRef(false)
  const plane = useRef<THREE.Plane | null>(null)

  const [pointX, pointY, pointZ] = point
  const world = useMemo(
    () => new THREE.Vector3(pointX, pointY, pointZ).applyMatrix4(object.matrixWorld),
    [object, pointX, pointY, pointZ],
  )
  const radius = useMemo(
    () => Math.min(0.04, Math.max(0.006, camera.position.distanceTo(world) * 0.008)),
    [camera, world],
  )

  const handleDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    dragging.current = true
    const normal = camera.getWorldDirection(new THREE.Vector3())
    plane.current = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, world)
    if (controls) controls.enabled = false
    gl.domElement.style.cursor = 'grabbing'
    useEditorStore.getState().beginInteraction()
  }

  useEffect(() => {
    const element = gl.domElement
    const raycaster = new THREE.Raycaster()

    const handleMove = (event: PointerEvent) => {
      if (!dragging.current || !plane.current) return
      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.setFromCamera(ndc, camera)
      const hit = new THREE.Vector3()
      if (!raycaster.ray.intersectPlane(plane.current, hit)) return

      const local = object.worldToLocal(hit.clone())
      const state = useEditorStore.getState()
      const currentScene = state.scene
      const node = currentScene?.nodes.find((item) => item.id === nodeId)
      if (!node || node.type !== 'mesh' || node.geometry.kind !== 'sweep' || !currentScene) return

      const snap = currentScene.editor.snap.translate
      const step = state.snapEnabled && snap > 0 ? snap : 0
      const round = (value: number) =>
        Number((step > 0 ? Math.round(value / step) * step : value).toFixed(6))
      const nextPoint: [number, number, number] = [round(local.x), round(local.y), round(local.z)]
      const points = node.geometry.points.map((item, itemIndex) =>
        itemIndex === index ? nextPoint : item,
      )
      state.setGeometry(nodeId, { ...node.geometry, points }, { record: false })
    }

    const handleUp = () => {
      if (!dragging.current) return
      dragging.current = false
      plane.current = null
      if (controls) controls.enabled = true
      gl.domElement.style.cursor = ''
      useEditorStore.getState().endInteraction()
    }

    element.addEventListener('pointermove', handleMove)
    element.addEventListener('pointerup', handleUp)
    element.addEventListener('pointercancel', handleUp)
    return () => {
      element.removeEventListener('pointermove', handleMove)
      element.removeEventListener('pointerup', handleUp)
      element.removeEventListener('pointercancel', handleUp)
      if (dragging.current) {
        dragging.current = false
        if (controls) controls.enabled = true
        gl.domElement.style.cursor = ''
      }
    }
  }, [camera, controls, gl, index, nodeId, object])

  return (
    <mesh
      position={world}
      onPointerDown={handleDown}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <sphereGeometry args={[radius, 16, 12]} />
      <meshBasicMaterial
        color={hovered || dragging.current ? '#38bdf8' : '#0ea5e9'}
        depthTest={false}
        transparent
        opacity={0.92}
      />
    </mesh>
  )
}

function DropTarget({
  onDrop,
}: {
  onDrop: (payload: DragPayload, position: [number, number, number]) => void
}) {
  const { camera, raycaster, gl, scene } = useThree()
  const [preview, setPreview] = useState<[number, number, number] | null>(null)
  const callback = useRef(onDrop)
  callback.current = onDrop

  useEffect(() => {
    const element = gl.domElement
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
    const hitPoint = new THREE.Vector3()

    const previewFor = (event: DragEvent): [number, number, number] | null => {
      const rect = element.getBoundingClientRect()
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      )

      raycaster.setFromCamera(ndc, camera)
      const hits = raycaster
        .intersectObjects(scene.children, true)
        .filter((hit) => hit.object.userData.snapSurface === true)

      let point: THREE.Vector3 | null = hits[0]?.point ?? null
      if (!point && raycaster.ray.intersectPlane(plane, hitPoint)) point = hitPoint
      if (!point) return null

      const snap = useEditorStore.getState().scene?.editor.snap.translate ?? 0.01
      return [
        Math.round(point.x / snap) * snap,
        Math.max(0, Math.round(Math.max(0, point.y) / snap) * snap),
        Math.round(point.z / snap) * snap,
      ]
    }

    const handleOver = (event: DragEvent) => {
      event.preventDefault()
      event.dataTransfer!.dropEffect = 'copy'
      setPreview(previewFor(event))
    }

    const handleLeave = () => setPreview(null)

    const handleDrop = (event: DragEvent) => {
      event.preventDefault()
      const position = previewFor(event)
      setPreview(null)
      if (!position) return

      const payload = readDragPayload(event)
      if (payload) callback.current(payload, position)
    }

    element.addEventListener('dragover', handleOver)
    element.addEventListener('dragleave', handleLeave)
    element.addEventListener('drop', handleDrop)

    return () => {
      element.removeEventListener('dragover', handleOver)
      element.removeEventListener('dragleave', handleLeave)
      element.removeEventListener('drop', handleDrop)
    }
  }, [camera, gl, raycaster, scene])

  if (!preview) return null

  return (
    <mesh
      position={[preview[0], preview[1] + 0.004, preview[2]]}
      rotation-x={-Math.PI / 2}
      userData={{ ignoreDrop: true }}
    >
      <ringGeometry args={[0.16, 0.21, 40]} />
      <meshBasicMaterial color="#38bdf8" transparent opacity={0.9} side={THREE.DoubleSide} />
    </mesh>
  )
}
