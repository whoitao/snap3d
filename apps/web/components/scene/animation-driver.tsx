'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import {
  animationDuration,
  applyColorToMaterial,
  cameraCutAt,
  collectAnimatedNodeIds,
  sampleSceneAnimation,
  type SceneAnimation,
  type SceneNode,
} from '@snap3d/scene'

/**
 * M5-3：编辑器与分享页共用的动画运行时。
 *
 * - 采样统一走 `sampleSceneAnimation`（与 GLB 导出、MP4 离屏渲染同源）；
 * - 只驱动 `userData.nodeId` 命中的节点，不碰相机辅助对象/gizmo；
 * - 暂停时把播放头采样写回对象（拖动时间轴即可预览），卸载时还原成场景数据；
 * - cameraCuts 提供时切换观察相机（分享页会同时禁用 OrbitControls）。
 */

interface BaseMaterial {
  color: THREE.Color
  opacity: number
  transparent: boolean
}

export interface AnimationDriverProps {
  animation: SceneAnimation
  sceneNodes: readonly SceneNode[]
  playing: boolean
  /** 受控播放头（暂停时拖动生效）。 */
  time: number
  onTime?: (time: number) => void
  onEnd?: () => void
  /** 相机序列：需要时每帧驱动观察相机。 */
  driveCamera?: boolean
}

function buildObjectMap(root: THREE.Object3D): Map<string, THREE.Object3D> {
  const map = new Map<string, THREE.Object3D>()
  root.traverse((object) => {
    const nodeId = (object.userData as { nodeId?: unknown }).nodeId
    if (typeof nodeId === 'string' && !map.has(nodeId)) map.set(nodeId, object)
  })
  return map
}

export function AnimationDriver({
  animation,
  sceneNodes,
  playing,
  time,
  onTime,
  onEnd,
  driveCamera = false,
}: AnimationDriverProps) {
  const root = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const invalidate = useThree((state) => state.invalidate)

  const timeRef = useRef(time)
  const lastReportRef = useRef(0)
  const materialBaseRef = useRef(new Map<THREE.Material, BaseMaterial>())
  const cameraBaseRef = useRef<{
    position: THREE.Vector3
    quaternion: THREE.Quaternion
  } | null>(null)

  const nodesById = useMemo(() => {
    const map = new Map<string, SceneNode>()
    for (const node of sceneNodes) map.set(node.id, node)
    return map
  }, [sceneNodes])

  const cameraNodes = useMemo(() => {
    const map = new Map<string, Extract<SceneNode, { type: 'camera' }>>()
    for (const node of sceneNodes) {
      if (node.type === 'camera') map.set(node.id, node)
    }
    return map
  }, [sceneNodes])

  const animatedIds = useMemo(() => collectAnimatedNodeIds(animation), [animation])

  /** 停止/卸载：把对象与材质还原成场景里作者保存的值。 */
  const restore = () => {
    const objects = buildObjectMap(root)
    for (const nodeId of animatedIds) {
      const object = objects.get(nodeId)
      const node = nodesById.get(nodeId)
      if (!object || !node) continue
      object.position.fromArray(node.transform.position)
      object.quaternion.fromArray(node.transform.rotation)
      object.scale.fromArray(node.transform.scale)
    }
    for (const [material, base] of materialBaseRef.current) {
      const standard = material as THREE.MeshStandardMaterial
      if (standard.color) standard.color.copy(base.color)
      material.opacity = base.opacity
      material.transparent = base.transparent
      material.needsUpdate = true
    }
    materialBaseRef.current.clear()
    if (cameraBaseRef.current) {
      camera.position.copy(cameraBaseRef.current.position)
      camera.quaternion.copy(cameraBaseRef.current.quaternion)
      camera.updateMatrixWorld()
      cameraBaseRef.current = null
    }
    invalidate()
  }

  /** 采样写入：播放每帧调用，暂停时按播放头调用一次。 */
  const applyAt = (seconds: number) => {
    const objects = buildObjectMap(root)
    const samples = sampleSceneAnimation(animation, seconds, animation.loop)
    for (const [nodeId, sample] of samples) {
      const object = objects.get(nodeId)
      if (!object) continue
      if (sample.position) object.position.set(...sample.position)
      if (sample.rotation) object.quaternion.set(...sample.rotation)
      if (sample.scale) object.scale.set(...sample.scale)
      if (!sample.color && typeof sample.opacity !== 'number') continue
      object.traverse((child) => {
        const mesh = child as THREE.Mesh
        if (!mesh.isMesh || !mesh.material) return
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const material of list) {
          if (sample.color) {
            if (!materialBaseRef.current.has(material)) {
              const standard = material as THREE.MeshStandardMaterial
              materialBaseRef.current.set(material, {
                color: standard.color ? standard.color.clone() : new THREE.Color(1, 1, 1),
                opacity: material.opacity,
                transparent: material.transparent,
              })
            }
            applyColorToMaterial(material, sample.color)
          }
          if (typeof sample.opacity === 'number') {
            if (!materialBaseRef.current.has(material)) {
              const standard = material as THREE.MeshStandardMaterial
              materialBaseRef.current.set(material, {
                color: standard.color ? standard.color.clone() : new THREE.Color(1, 1, 1),
                opacity: material.opacity,
                transparent: material.transparent,
              })
            }
            material.opacity = sample.opacity
            material.transparent = sample.opacity < 1
            material.needsUpdate = true
          }
        }
      })
    }

    if (!driveCamera) return
    if (!cameraBaseRef.current) {
      cameraBaseRef.current = {
        position: camera.position.clone(),
        quaternion: camera.quaternion.clone(),
      }
    }
    const cutId = cameraCutAt(animation, seconds)
    const node = cutId ? cameraNodes.get(cutId) : null
    if (!node) return
    camera.position.fromArray(node.transform.position)
    camera.quaternion.fromArray(node.transform.rotation)
    camera.lookAt(new THREE.Vector3().fromArray(node.camera.target))
    camera.updateMatrixWorld()
  }

  // 动画或节点数据变化时重新应用当前播放头；卸载时还原作者数据。
  useEffect(() => {
    if (!playing) applyAt(timeRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animation, animatedIds, driveCamera])

  useEffect(() => {
    return () => {
      // 分享页/编辑器切换对象时避免留下动画姿态。
      if (animatedIds.size > 0) restore()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animatedIds])

  // 暂停时以外部播放头为准（拖动进度条/点击时间轴）。
  useEffect(() => {
    timeRef.current = Math.max(0, time)
    if (playing) return
    applyAt(timeRef.current)
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, time])

  useFrame((_, delta) => {
    if (!playing) return
    const duration = animationDuration(animation)
    let next = timeRef.current + Math.min(delta, 0.1)
    let ended = false
    if (next >= duration) {
      if (animation.loop) {
        next %= duration
      } else {
        next = duration
        ended = true
      }
    }
    timeRef.current = next
    applyAt(next)

    const now = performance.now()
    if (onTime && (now - lastReportRef.current > 80 || ended)) {
      lastReportRef.current = now
      onTime(next)
    }
    if (ended) {
      onEnd?.()
      return
    }
    invalidate()
  })

  return null
}
