'use client'

import {
  isModelGeometry,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  type LightSceneNode,
  type RenderProfileShadows,
  type Scene,
  type SceneMaterial,
  type SceneNode,
} from '@snap3d/scene'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

import { useModelMesh } from '@/components/scene/use-model-mesh'

import { MeshMaterialView } from './mesh-material'
import { useSharedGeometry } from './use-shared-geometry'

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
  return (
    <group>
      {scene.nodes
        .filter((node) => node.parentId === null)
        .map((node) => (
          <ReadonlyNode
            key={node.id}
            node={node}
            scene={scene}
            shadows={shadows}
            materialEnvMapIntensity={materialEnvMapIntensity}
            hemisphereGroundColors={hemisphereGroundColors}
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
}: {
  node: SceneNode
  scene: Scene
  shadows: RenderProfileShadows
  materialEnvMapIntensity?: Record<string, number>
  hemisphereGroundColors?: Record<string, string>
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
      {node.type === 'mesh' && (
        <ReadonlyMesh
          node={node}
          material={node.materialId ? scene.materials[node.materialId] : undefined}
          envMapIntensity={node.materialId ? materialEnvMapIntensity?.[node.materialId] : undefined}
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
        />
      ))}
    </group>
  )
}

export function ReadonlyMesh({
  node,
  material,
  envMapIntensity,
}: {
  node: Extract<SceneNode, { type: 'mesh' }>
  material: SceneMaterial | undefined
  envMapIntensity?: number
}) {
  const modelGeometry = isModelGeometry(node.geometry) ? node.geometry : null
  const modelMesh = useModelMesh(modelGeometry?.modelId ?? '', modelGeometry?.meshKey ?? '')
  const geometry = useSharedGeometry(modelGeometry ? null : node.geometry, { preview: false })
  const resolvedGeometry = modelGeometry ? modelMesh.geometry : geometry

  if (modelGeometry && modelMesh.status === 'missing') {
    return (
      <mesh castShadow={node.castShadow} receiveShadow={node.receiveShadow}>
        <boxGeometry args={[0.4, 0.4, 0.4]} />
        <meshBasicMaterial color="#ef4444" wireframe />
      </mesh>
    )
  }
  if (!resolvedGeometry) return null

  return (
    <mesh castShadow={node.castShadow} receiveShadow={node.receiveShadow}>
      <primitive object={resolvedGeometry} attach="geometry" />
      <MeshMaterialView material={material} envMapIntensity={envMapIntensity} />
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
