'use client'

import { Edges, OrbitControls, Outlines, TransformControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import {
  createThreeGeometry,
  getNode,
  type Scene,
  type SceneNode,
  type SceneTransform,
} from '@snap3d/scene'
import type { EnvironmentConfig, PrimitiveGeometry } from '@snap3d/shared'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'

import { SceneBackground } from '../scene-background'
import { useMaterialTextures } from '../use-material-textures'
import { useEditorStore } from './editor-store'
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
  environment: EnvironmentConfig
  gridStep: number
  onDrop: (payload: DragPayload, position: [number, number, number]) => void
}

export function EditorCanvas({ scene, environment, gridStep, onDrop }: EditorCanvasProps) {
  const objectsRef = useRef(new Map<string, THREE.Object3D>())
  const [objectsVersion, setObjectsVersion] = useState(0)
  const gridVisible = useEditorStore((state) => state.gridVisible)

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
        shadows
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
        <SceneBackground background={scene.environment.background} />
        <SnapshotBridge />
        <RendererSettings environment={scene.environment} />
        <PresetLights config={environment} />
        <ambientLight intensity={0.15} />

        <group>
          {scene.nodes
            .filter((node) => node.parentId === null)
            .map((node) => (
              <SceneNodeView key={node.id} node={node} scene={scene} />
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

        <mesh
          rotation-x={-Math.PI / 2}
          position={[0, 0, 0]}
          receiveShadow
          userData={{ snapSurface: true }}
          onPointerDown={(event) => {
            event.stopPropagation()
            useEditorStore.getState().select(null)
          }}
        >
          <planeGeometry args={[200, 200]} />
          <meshStandardMaterial color="#111a23" roughness={1} metalness={0} />
        </mesh>

        <DropTarget onDrop={onDrop} />
        <CameraRig scene={scene} />
        <GizmoController scene={scene} objectsVersion={objectsVersion} />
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

function RendererSettings({ environment }: { environment: Scene['environment'] }) {
  const gl = useThree((state) => state.gl)

  useEffect(() => {
    const mapping: Record<Scene['environment']['toneMapping'], THREE.ToneMapping> = {
      ACESFilmic: THREE.ACESFilmicToneMapping,
      AgX: THREE.AgXToneMapping,
      Neutral: THREE.NeutralToneMapping,
      Linear: THREE.LinearToneMapping,
      Reinhard: THREE.ReinhardToneMapping,
      Cineon: THREE.CineonToneMapping,
    }

    gl.toneMapping = mapping[environment.toneMapping] ?? THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = environment.exposure
  }, [environment.exposure, environment.toneMapping, gl])

  return null
}

function PresetLights({ config }: { config: EnvironmentConfig }) {
  return (
    <>
      {config.lights.map((light, index) => {
        if (light.kind === 'ambient') {
          return <ambientLight key={index} color={light.color} intensity={light.intensity} />
        }
        if (light.kind === 'hemisphere') {
          return (
            <hemisphereLight
              key={index}
              color={light.color}
              groundColor="#2b333d"
              intensity={light.intensity}
            />
          )
        }
        if (light.kind === 'point') {
          return (
            <pointLight
              key={index}
              color={light.color}
              intensity={light.intensity}
              position={light.position}
              castShadow={light.castShadow}
            />
          )
        }
        if (light.kind === 'spot') {
          return (
            <spotLight
              key={index}
              color={light.color}
              intensity={light.intensity}
              position={light.position}
              angle={Math.PI / 6}
              penumbra={0.4}
              castShadow={light.castShadow}
            />
          )
        }
        return (
          <directionalLight
            key={index}
            color={light.color}
            intensity={light.intensity}
            position={light.position}
            castShadow={light.castShadow}
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
            shadow-bias={-0.0005}
            shadow-normalBias={0.02}
          />
        )
      })}
    </>
  )
}

function SceneNodeView({ node, scene }: { node: SceneNode; scene: Scene }) {
  const registry = useObjectRegistry()
  const selectedId = useEditorStore((state) => state.selectedId)
  const ref = useRef<THREE.Group>(null)

  useEffect(() => {
    if (ref.current) registry.setObject(node.id, ref.current)
    return () => registry.removeObject(node.id)
  }, [node.id, registry])

  const children = scene.nodes.filter((child) => child.parentId === node.id)
  const selected = selectedId === node.id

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
      {node.type === 'light' && <LightNode node={node} selected={selected} />}
      {node.type === 'camera' && selected && (
        <mesh userData={{ ignoreDrop: true }}>
          <sphereGeometry args={[0.08, 16, 12]} />
          <meshBasicMaterial color="#38bdf8" wireframe />
        </mesh>
      )}

      {children.map((child) => (
        <SceneNodeView key={child.id} node={child} scene={scene} />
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
  return (
    geometry.shape === 'plane' ||
    geometry.shape === 'box' ||
    geometry.shape === 'wedge' ||
    geometry.shape === 'roundedBox'
  )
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
  const edgeHighlight = useMemo(() => usesEdgeHighlight(node.geometry), [node.geometry])
  const materialRef = useRef<THREE.MeshStandardMaterial>(null)

  // 贴图异步加载完成或移除后，着色器需要重新编译。
  useEffect(() => {
    if (materialRef.current) materialRef.current.needsUpdate = true
  }, [textures])

  return (
    <mesh
      castShadow={node.castShadow}
      receiveShadow={node.receiveShadow}
      userData={{ snapSurface: true, nodeId: node.id }}
      onPointerDown={(event) => {
        event.stopPropagation()
        useEditorStore.getState().select(node.id)
      }}
    >
      <primitive object={geometry} attach="geometry" />
      <meshStandardMaterial
        ref={materialRef}
        color={material?.baseColor ?? '#c9ced6'}
        map={textures.map}
        normalMap={textures.normalMap}
        roughnessMap={textures.roughnessMap}
        metalness={material?.metalness ?? 0.1}
        roughness={material?.roughness ?? 0.6}
        opacity={material?.opacity ?? 1}
        transparent={(material?.opacity ?? 1) < 1}
        emissive={material?.emissive ?? '#000000'}
        emissiveIntensity={material?.emissiveIntensity ?? 0}
        side={THREE.DoubleSide}
        depthWrite={(material?.opacity ?? 1) >= 1}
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
}: {
  node: Extract<SceneNode, { type: 'light' }>
  selected: boolean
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

  return (
    <>
      {light.kind === 'ambient' && <ambientLight color={light.color} intensity={light.intensity} />}
      {light.kind === 'hemisphere' && (
        <hemisphereLight color={light.color} groundColor="#2b333d" intensity={light.intensity} />
      )}
      {light.kind === 'directional' && (
        <directionalLight
          color={light.color}
          intensity={light.intensity}
          castShadow={light.castShadow}
          shadow-bias={-0.0005}
          shadow-normalBias={0.02}
          target={target}
        />
      )}
      {light.kind === 'point' && (
        <pointLight
          color={light.color}
          intensity={light.intensity}
          distance={light.distance ?? 0}
          castShadow={light.castShadow}
        />
      )}
      {light.kind === 'spot' && (
        <spotLight
          color={light.color}
          intensity={light.intensity}
          distance={light.distance ?? 0}
          angle={light.angle ?? Math.PI / 6}
          penumbra={light.penumbra ?? 0.3}
          castShadow={light.castShadow}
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
  const tool = useEditorStore((state) => state.tool)
  const space = useEditorStore((state) => state.space)
  const snapEnabled = useEditorStore((state) => state.snapEnabled)

  const node = getNode(scene, selectedId)
  const object = selectedId ? registry.get(selectedId) : undefined
  void objectsVersion

  if (!node || !object || node.locked) return null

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
