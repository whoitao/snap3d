'use client'

import {
  collectBooleanOperandIds,
  expandLinkedInstances,
  isModelGeometry,
  isNodeVisibleWithCollections,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  resolveIesLighting,
  resolveLightColor,
  type LightSceneNode,
  type MeshSceneNodeV3,
  type RenderProfileShadows,
  type Scene,
  type SceneMaterial,
  type SceneNode,
  type SceneV3,
} from '@snap3d/scene'
import { useEffect, useMemo, useRef } from 'react'
import { RectAreaLightUniformsLib } from 'three-stdlib'
import * as THREE from 'three'

import { useModelMesh } from '@/components/scene/use-model-mesh'

import { MeshMaterialView } from './mesh-material'
import { LightLinkLayers } from './light-link-layers'
import { useEvaluatedMeshGeometry } from './use-evaluated-geometry'
import { useSharedGeometry } from './use-shared-geometry'

// M4：RectAreaLight 需要 LTC 纹理；模块加载时初始化一次。
RectAreaLightUniformsLib.init()

/**
 * 只读场景渲染：分享页、编辑器画中画共用。
 * 不渲染选中框、辅助器、gizmo，也不挂任何编辑事件。
 */
export function ReadonlyScene({
  scene,
  shadows,
  materialEnvMapIntensity,
  hemisphereGroundColors,
}: {
  scene: Scene
  shadows: RenderProfileShadows
  /** 本地渲染覆盖（v3 未开启时材质反射强度只存在编辑器本地）。 */
  materialEnvMapIntensity?: Record<string, number>
  /** 编辑器本地覆盖的半球地色（v3 字段未持久化）。 */
  hemisphereGroundColors?: Record<string, string>
}) {
  // 只读入口也统一展开一次链接实例；对已展开场景幂等。
  const effectiveScene = useMemo(() => expandLinkedInstances(scene).scene, [scene])
  const booleanOperandIds = useMemo(
    () => collectBooleanOperandIds(effectiveScene as unknown as SceneV3),
    [effectiveScene],
  )

  return (
    <group>
      <LightLinkLayers scene={effectiveScene} />
      {effectiveScene.nodes
        .filter((node) => node.parentId === null && !booleanOperandIds.has(node.id))
        .map((node) => (
          <ReadonlyNode
            key={node.id}
            node={node}
            scene={effectiveScene}
            shadows={shadows}
            materialEnvMapIntensity={materialEnvMapIntensity}
            hemisphereGroundColors={hemisphereGroundColors}
            booleanOperandIds={booleanOperandIds}
          />
        ))}
    </group>
  )
}

function ReadonlyNode({
  node,
  scene,
  shadows,
  materialEnvMapIntensity,
  hemisphereGroundColors,
  booleanOperandIds,
}: {
  node: SceneNode
  scene: Scene
  shadows: RenderProfileShadows
  materialEnvMapIntensity?: Record<string, number>
  hemisphereGroundColors?: Record<string, string>
  booleanOperandIds: ReadonlySet<string>
}) {
  const children = scene.nodes.filter(
    (child) => child.parentId === node.id && !booleanOperandIds.has(child.id),
  )

  return (
    <group
      name={node.name}
      position={node.transform.position}
      quaternion={node.transform.rotation}
      scale={node.transform.scale}
      visible={isNodeVisibleWithCollections(node, scene.collections)}
    >
      {node.type === 'mesh' && (
        <ReadonlyMesh
          node={node}
          scene={scene}
          envMapIntensityByMaterial={materialEnvMapIntensity}
        />
      )}
      {node.type === 'light' && (
        <ReadonlyLight
          node={node}
          shadows={shadows}
          groundColor={hemisphereGroundColors?.[node.id]}
        />
      )}
      {children.map((child) => (
        <ReadonlyNode
          key={child.id}
          node={child}
          scene={scene}
          shadows={shadows}
          materialEnvMapIntensity={materialEnvMapIntensity}
          hemisphereGroundColors={hemisphereGroundColors}
          booleanOperandIds={booleanOperandIds}
        />
      ))}
    </group>
  )
}

export function ReadonlyMesh({
  node,
  scene,
  envMapIntensityByMaterial,
}: {
  node: Extract<SceneNode, { type: 'mesh' }>
  scene: Scene
  envMapIntensityByMaterial?: Record<string, number>
}) {
  const modelGeometry = isModelGeometry(node.geometry) ? node.geometry : null
  const modelMesh = useModelMesh(modelGeometry?.modelId ?? '', modelGeometry?.meshKey ?? '')
  const baseGeometry = useSharedGeometry(modelGeometry ? null : node.geometry, { preview: false })
  const evaluated = useEvaluatedMeshGeometry(
    node as unknown as MeshSceneNodeV3,
    scene as unknown as SceneV3,
  )
  const resolvedGeometry =
    evaluated.needsEvaluation && evaluated.geometry
      ? evaluated.geometry
      : modelGeometry
        ? modelMesh.geometry
        : baseGeometry

  if (modelGeometry && modelMesh.status === 'missing') {
    return (
      <mesh castShadow={node.castShadow} receiveShadow={node.receiveShadow}>
        <boxGeometry args={[0.4, 0.4, 0.4]} />
        <meshBasicMaterial color="#ef4444" wireframe />
      </mesh>
    )
  }
  if (!resolvedGeometry) return null

  const slotIds = (node as unknown as MeshSceneNodeV3).materialSlots?.length
    ? (node as unknown as MeshSceneNodeV3).materialSlots!
    : null
  const material = node.materialId ? scene.materials[node.materialId] : undefined

  return (
    <mesh castShadow={node.castShadow} receiveShadow={node.receiveShadow}>
      <primitive object={resolvedGeometry} attach="geometry" />
      {slotIds ? (
        slotIds.map((id, index) => {
          const slotMaterial = scene.materials[id] as SceneMaterial | undefined
          return (
            <MeshMaterialView
              key={`${node.id}:${index}`}
              material={slotMaterial}
              envMapIntensity={envMapIntensityByMaterial?.[id] ?? 1}
              attach={`material-${index}`}
            />
          )
        })
      ) : (
        <MeshMaterialView
          material={material}
          envMapIntensity={node.materialId ? envMapIntensityByMaterial?.[node.materialId] : 1}
        />
      )}
    </mesh>
  )
}

export function ReadonlyLight({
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
  const color = resolveLightColor(light)
  const ies = resolveIesLighting(light)
  const intensity = ies?.intensity ?? light.intensity
  const castShadow = shadows.enabled && light.castShadow && light.kind !== 'rectArea'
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
          target={target}
          userData={{ nodeId: node.id }}
          {...shadowProps}
        />
      )}
      {light.kind === 'point' && (
        <pointLight
          color={color}
          intensity={intensity}
          distance={ies?.distance ?? light.distance}
          castShadow={castShadow}
          userData={{ nodeId: node.id }}
          {...shadowProps}
        />
      )}
      {light.kind === 'spot' && (
        <spotLight
          color={color}
          intensity={intensity}
          angle={ies?.angle ?? light.angle ?? Math.PI / 6}
          penumbra={ies?.penumbra ?? light.penumbra ?? 0.3}
          distance={ies?.distance ?? light.distance}
          castShadow={castShadow}
          target={target}
          userData={{ nodeId: node.id }}
          {...shadowProps}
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
    </>
  )
}

/**
 * M4：面光组件。RectAreaLight 没有 target 属性，用 lookAt 指向目标；
 * 面光不产生阴影（three 限制），UI 需明确提示。
 */
export function RectAreaLightView({
  color,
  intensity,
  width,
  height,
  target,
  nodeId,
}: {
  color: string
  intensity: number
  width: number
  height: number
  target: [number, number, number]
  nodeId?: string
}) {
  const ref = useRef<THREE.RectAreaLight>(null)

  useEffect(() => {
    const light = ref.current
    if (!light) return
    light.lookAt(new THREE.Vector3().fromArray(target))
    light.updateMatrixWorld()
  }, [target])

  return (
    <rectAreaLight
      ref={ref}
      color={color}
      intensity={intensity}
      width={width}
      height={height}
      {...(nodeId ? { userData: { nodeId } } : {})}
    />
  )
}
