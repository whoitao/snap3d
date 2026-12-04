'use client'

import { Edges, OrbitControls, Outlines, TransformControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import {
  createThreeGeometry,
  getNode,
  resolveRenderProfile,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  type RenderProfileEnvironmentPreset,
  type RenderProfileShadows,
  type Scene,
  type SceneNode,
  type SceneTransform,
} from '@snap3d/scene'
import { getGeometryDefinition, type PrimitiveGeometry } from '@snap3d/shared'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'

import { materialSide, materialTransparent } from '../scene/material-appearance'
import { RenderProfileStage } from '../scene/render-profile-stage'
import { useMaterialTextures } from '../use-material-textures'
import { topLevelSelectionIds } from './align-distribute'
import { getSelectedNodes, useEditorStore } from './editor-store'
import { readDragPayload, type DragPayload } from './scene-factory'

interface ObjectRegistry {
  get: (id: string) => THREE.Object3D | undefined
  setObject: (id: string, object: THREE.Object3D) => void
  removeObject: (id: string) => void
}

const ObjectRegistryContext = createContext<ObjectRegistry | null>(null)

/** 编辑器画布截图入口：由 Canvas 内组件注册，供 PNG 导出读取。 */
let captureHandler: (() => HTMLCanvasElement) | null = null

export function captureEditorCanvas(): HTMLCanvasElement | null {
  return captureHandler ? captureHandler() : null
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
  const gridVisible = useEditorStore((state) => state.gridVisible)
  const profile = useMemo(
    () => resolveRenderProfile(scene, { environments }),
    [scene, environments],
  )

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
        camera={{
          position: cameraPosition,
          fov: cameraConfig?.fov ?? 35,
          near: cameraConfig?.near ?? 0.1,
          far: cameraConfig?.far ?? 200,
        }}
        gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
        onPointerMissed={() => useEditorStore.getState().select(null)}
      >
        <SnapshotBridge />
        <RenderProfileStage
          profile={profile}
          groundOffset={0}
          interactiveGround
          onGroundPointerDown={(event) => {
            event.stopPropagation()
            useEditorStore.getState().select(null)
          }}
        />

        <group>
          {scene.nodes
            .filter((node) => node.parentId === null)
            .map((node) => (
              <SceneNodeView key={node.id} node={node} scene={scene} shadows={profile.shadows} />
            ))}
        </group>

        {gridVisible && (
          <gridHelper
            args={[
              20,
              Math.min(200, Math.max(10, Math.round(20 / Math.max(gridStep, 0.1)))),
              '#3a4a5a',
              '#22303c',
            ]}
            position={[0, 0.002, 0]}
            userData={{ ignoreDrop: true }}
          />
        )}

        <DropTarget onDrop={onDrop} />
        <CameraRig scene={scene} />
        <GizmoController scene={scene} objectsVersion={objectsVersion} />
        <MultiGizmoController scene={scene} objectsVersion={objectsVersion} />
      </Canvas>
    </ObjectRegistryContext.Provider>
  )
}

function SnapshotBridge() {
  const gl = useThree((state) => state.gl)

  useEffect(() => {
    captureHandler = () => gl.domElement
    return () => {
      captureHandler = null
    }
  }, [gl])

  return null
}

function SceneNodeView({
  node,
  scene,
  shadows,
}: {
  node: SceneNode
  scene: Scene
  shadows: RenderProfileShadows
}) {
  const registry = useObjectRegistry()
  const selected = useEditorStore((state) => state.selectedIds.has(node.id))
  const ref = useRef<THREE.Group>(null)

  useEffect(() => {
    if (ref.current) registry.setObject(node.id, ref.current)
    return () => registry.removeObject(node.id)
  }, [node.id, registry])

  const children = scene.nodes.filter((child) => child.parentId === node.id)

  return (
    <group
      ref={ref}
      name={node.name}
      position={node.transform.position}
      quaternion={node.transform.rotation}
      scale={node.transform.scale}
      visible={node.visible}
    >
      {node.type === 'mesh' && <MeshNode node={node} scene={scene} selected={selected} />}
      {node.type === 'light' && <LightNode node={node} selected={selected} shadows={shadows} />}
      {node.type === 'camera' && selected && (
        <mesh userData={{ ignoreDrop: true }}>
          <sphereGeometry args={[0.08, 16, 12]} />
          <meshBasicMaterial color="#38bdf8" wireframe />
        </mesh>
      )}

      {children.map((child) => (
        <SceneNodeView key={child.id} node={child} scene={scene} shadows={shadows} />
      ))}
    </group>
  )
}

/**
 * 平面与盒体（墙、地面、屋顶等大尺寸板件）统一绘制真实棱边。
 * 曲面小件沿用 Outlines 轮廓（不得开启 screenspace，否则 thickness 会被当作
 * 世界单位外扩，整片糊屏）。
 */
function usesEdgeHighlight(geometry: PrimitiveGeometry): boolean {
  return getGeometryDefinition(geometry.shape)?.edgeHighlight ?? false
}

function MeshNode({
  node,
  scene,
  selected,
}: {
  node: Extract<SceneNode, { type: 'mesh' }>
  scene: Scene
  selected: boolean
}) {
  const geometry = useMemo(() => createThreeGeometry(node.geometry), [node.geometry])
  useEffect(() => () => geometry.dispose(), [geometry])

  const material = node.materialId ? scene.materials[node.materialId] : undefined
  const textures = useMaterialTextures(material)
  const transparent = materialTransparent(material, textures)
  const edgeHighlight = useMemo(() => usesEdgeHighlight(node.geometry), [node.geometry])
  const materialRef = useRef<THREE.MeshStandardMaterial>(null)
  const flatShading = material?.flatShading ?? false
  const previousFlatShading = useRef(flatShading)

  // 贴图异步加载完成或移除后，着色器需要重新编译。
  useEffect(() => {
    if (materialRef.current) materialRef.current.needsUpdate = true
  }, [textures])

  // flatShading 是着色器宏，切换后必须重新编译；只在值变化时触发。
  useEffect(() => {
    if (previousFlatShading.current === flatShading) return
    previousFlatShading.current = flatShading
    if (materialRef.current) materialRef.current.needsUpdate = true
  }, [flatShading])

  return (
    <mesh
      castShadow={node.castShadow}
      receiveShadow={node.receiveShadow}
      userData={{ snapSurface: true, nodeId: node.id }}
      onPointerDown={(event) => {
        event.stopPropagation()
        const state = useEditorStore.getState()
        if (event.nativeEvent.metaKey || event.nativeEvent.ctrlKey) {
          state.toggleSelected(node.id)
        } else {
          state.select(node.id)
        }
      }}
    >
      <primitive object={geometry} attach="geometry" />
      <meshStandardMaterial
        ref={materialRef}
        color={material?.baseColor ?? '#c9ced6'}
        map={textures.map}
        normalMap={textures.normalMap}
        normalScale={material?.normalScale ?? ([1, 1] as [number, number])}
        roughnessMap={textures.roughnessMap}
        aoMap={textures.aoMap}
        metalnessMap={textures.metalnessMap}
        emissiveMap={textures.emissiveMap}
        alphaMap={textures.alphaMap}
        metalness={material?.metalness ?? 0.1}
        roughness={material?.roughness ?? 0.6}
        opacity={material?.opacity ?? 1}
        transparent={transparent}
        emissive={material?.emissive ?? '#000000'}
        emissiveIntensity={material?.emissiveIntensity ?? 0}
        flatShading={material?.flatShading ?? false}
        alphaTest={material?.alphaTest ?? 0}
        side={materialSide(material)}
        depthWrite={!transparent}
      />
      {selected &&
        (edgeHighlight ? (
          <Edges color="#38bdf8" threshold={15} />
        ) : (
          <Outlines thickness={1} color="#38bdf8" />
        ))}
    </mesh>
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
  const castShadow = shadows.enabled && light.castShadow

  return (
    <>
      {light.kind === 'ambient' && <ambientLight color={light.color} intensity={light.intensity} />}
      {light.kind === 'hemisphere' && (
        <hemisphereLight
          color={light.color}
          groundColor={RENDER_PROFILE_HEMISPHERE_GROUND_COLOR}
          intensity={light.intensity}
        />
      )}
      {light.kind === 'directional' && (
        <directionalLight
          color={light.color}
          intensity={light.intensity}
          castShadow={castShadow}
          shadow-mapSize-width={shadows.mapSize}
          shadow-mapSize-height={shadows.mapSize}
          shadow-bias={shadows.bias}
          shadow-normalBias={shadows.normalBias}
          target={target}
        />
      )}
      {light.kind === 'point' && (
        <pointLight
          color={light.color}
          intensity={light.intensity}
          distance={light.distance ?? 0}
          castShadow={castShadow}
          shadow-mapSize-width={shadows.mapSize}
          shadow-mapSize-height={shadows.mapSize}
          shadow-bias={shadows.bias}
          shadow-normalBias={shadows.normalBias}
        />
      )}
      {light.kind === 'spot' && (
        <spotLight
          color={light.color}
          intensity={light.intensity}
          distance={light.distance ?? 0}
          angle={light.angle ?? Math.PI / 6}
          penumbra={light.penumbra ?? 0.3}
          castShadow={castShadow}
          shadow-mapSize-width={shadows.mapSize}
          shadow-mapSize-height={shadows.mapSize}
          shadow-bias={shadows.bias}
          shadow-normalBias={shadows.normalBias}
          target={target}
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

function GizmoController({ scene, objectsVersion }: { scene: Scene; objectsVersion: number }) {
  const registry = useObjectRegistry()
  const selectedId = useEditorStore((state) => state.selectedId)
  const selectedCount = useEditorStore((state) => state.selectedIds.size)
  const tool = useEditorStore((state) => state.tool)
  const space = useEditorStore((state) => state.space)
  const snapEnabled = useEditorStore((state) => state.snapEnabled)

  const node = getNode(scene, selectedId)
  const object = selectedId ? registry.get(selectedId) : undefined
  void objectsVersion

  if (selectedCount > 1 || !node || !object || node.locked) return null

  const snap = scene.editor.snap

  return (
    <TransformControls
      object={object}
      mode={tool}
      space={space}
      translationSnap={snapEnabled ? snap.translate : null}
      rotationSnap={snapEnabled ? (snap.rotate * Math.PI) / 180 : null}
      scaleSnap={snapEnabled ? snap.scale : null}
      onMouseDown={() => useEditorStore.getState().beginInteraction()}
      onMouseUp={() => useEditorStore.getState().endInteraction()}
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
  const registry = useObjectRegistry()
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const tool = useEditorStore((state) => state.tool)
  const space = useEditorStore((state) => state.space)
  const snapEnabled = useEditorStore((state) => state.snapEnabled)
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

  if (roots.length < 2) {
    return <group ref={setProxyRef} />
  }

  const snap = scene.editor.snap

  const handleMouseDown = () => {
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

function CameraRig({ scene }: { scene: Scene }) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const controls = useThree((state) => state.controls) as
    (THREE.EventDispatcher & { target: THREE.Vector3; update: () => void }) | null
  const registry = useObjectRegistry()
  const activeId = scene.editor.activeCameraId
  const activeNode = getNode(scene, activeId)
  // 仅在相机参数真正变化时同步视角，避免编辑其它节点时相机被重置。
  const cameraSignature =
    activeNode?.type === 'camera'
      ? [
          ...activeNode.transform.position,
          ...activeNode.camera.target,
          activeNode.camera.fov,
          activeNode.camera.near,
          activeNode.camera.far,
        ].join(':')
      : ''

  useEffect(() => {
    const current = useEditorStore.getState().scene
    if (!current || !controls) return

    const active = getNode(current, current.editor.activeCameraId)
    if (!active || active.type !== 'camera') return

    if ('fov' in camera) {
      camera.fov = active.camera.fov
      camera.near = active.camera.near
      camera.far = active.camera.far
      camera.updateProjectionMatrix()
    }

    camera.position.fromArray(active.transform.position)
    camera.lookAt(new THREE.Vector3().fromArray(active.camera.target))
    controls.target.fromArray(active.camera.target)
    controls.update()
  }, [camera, controls, activeId, cameraSignature])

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
    }

    window.addEventListener('s3d:focus-selected', handler)
    return () => window.removeEventListener('s3d:focus-selected', handler)
  }, [camera, controls, registry])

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
      const fov = 'fov' in camera ? (camera as THREE.PerspectiveCamera).fov : 50
      const worldPerPixel = (2 * distance * Math.tan((fov * Math.PI) / 360)) / height
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0)
      const move = right.multiplyScalar(-event.deltaX * worldPerPixel)

      camera.position.add(move)
      orbit.target.add(move)
      orbit.update()
    }

    element.addEventListener('wheel', onWheel, { passive: true })
    return () => element.removeEventListener('wheel', onWheel)
  }, [camera, controls, gl])

  return (
    <>
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2 - 0.02}
        onEnd={() => {
          const current = useEditorStore.getState()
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
