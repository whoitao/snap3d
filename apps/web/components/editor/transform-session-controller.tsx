'use client'

import { useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

import { useEditorStore } from './editor-store'
import { axisVector } from './transform-math'
import { useTransformSession } from './transform-session'
import {
  boxSamplePoints,
  collectSnapCandidates,
  findSnap,
  snapThresholdWorld,
  type SnapCandidate,
} from './snap-targets'

const SNAP_PIXELS = 14

interface PointerLike {
  clientX: number
  clientY: number
}

function screenOf(
  camera: THREE.Camera,
  point: THREE.Vector3,
  width: number,
  height: number,
): { x: number; y: number } {
  const projected = point.clone().project(camera)
  return {
    x: (projected.x * 0.5 + 0.5) * width,
    y: (-projected.y * 0.5 + 0.5) * height,
  }
}

function ndcOf(event: PointerLike, rect: DOMRect): THREE.Vector2 {
  return new THREE.Vector2(
    ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1,
    -((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1,
  )
}

/**
 * 模态变换控制器：读取命令请求，把指针移动换算成位移/角度/缩放，
 * 处理轴约束、Ctrl 临时吸附与吸附指示器。提交/取消仍由会话状态机负责。
 */
export function TransformSessionController() {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const size = useThree((state) => state.size)
  const invalidate = useThree((state) => state.invalidate)
  const request = useTransformSession((state) => state.request)
  const active = useTransformSession((state) => state.active)
  const mode = useTransformSession((state) => state.mode)
  const pivot = useTransformSession((state) => state.pivot)
  const lastPointer = useRef<PointerLike | null>(null)
  // 会话内目标点集合不变，按会话缓存，避免每个 pointermove 遍历场景。
  const candidatesRef = useRef<SnapCandidate[] | null>(null)
  const snapIndicator = useEditorStore((state) => state.snapIndicator)

  // 记录全局指针位置，供 G/R/S 开始时作为拖拽原点。
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      lastPointer.current = { clientX: event.clientX, clientY: event.clientY }
    }
    window.addEventListener('pointermove', onMove, true)
    return () => window.removeEventListener('pointermove', onMove, true)
  }, [])

  // 命令请求：拿到相机方向后真正开始会话。
  useEffect(() => {
    if (!request || useTransformSession.getState().active) return
    const direction = camera.getWorldDirection(new THREE.Vector3())
    const orientation = camera.quaternion
    const started = useTransformSession
      .getState()
      .begin(
        request.mode,
        [direction.x, direction.y, direction.z],
        [orientation.x, orientation.y, orientation.z, orientation.w],
      )
    if (started) invalidate()
    else useTransformSession.getState().reset()
    // request.nonce 变化即触发一次。
  }, [camera, invalidate, request])

  useEffect(() => {
    if (!active || !pivot) return
    let origin: PointerLike | null = lastPointer.current
    let startAngle = 0
    let startPlanePoint: THREE.Vector3 | null = null

    const plane = new THREE.Plane()
    const raycaster = new THREE.Raycaster()
    const rect = () => gl.domElement.getBoundingClientRect()

    const pivotPoint = new THREE.Vector3(...pivot)
    const cameraNormal = camera.getWorldDirection(new THREE.Vector3()).normalize()
    plane.setFromNormalAndCoplanarPoint(cameraNormal, pivotPoint)

    const planePointOf = (event: PointerLike): THREE.Vector3 | null => {
      raycaster.setFromCamera(ndcOf(event, rect()), camera)
      return raycaster.ray.intersectPlane(plane, new THREE.Vector3())
    }

    const screenPivot = () => screenOf(camera, pivotPoint, size.width, size.height)

    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 0 || event.button === 2) event.preventDefault()
    }

    const onPointerMove = (event: PointerEvent) => {
      const session = useTransformSession.getState()
      if (!session.active) return
      if (!origin) {
        origin = { clientX: event.clientX, clientY: event.clientY }
        if (session.mode === 'translate' && !session.axis) startPlanePoint = planePointOf(origin)
        if (session.mode === 'rotate') {
          const p = screenPivot()
          startAngle = Math.atan2(event.clientY - p.y, event.clientX - p.x)
        }
        return
      }

      if (!event.ctrlKey && !event.metaKey) {
        useEditorStore.getState().setSnapIndicator(null)
      }
      const dx = event.clientX - origin.clientX
      const dy = event.clientY - origin.clientY
      const fine = event.shiftKey ? 0.1 : 1
      const coarse = event.altKey ? 10 : 1

      if (session.mode === 'translate') {
        if (session.axis) {
          const axisVec = axisVector(session.axis)
          const a = screenOf(camera, pivotPoint, size.width, size.height)
          const b = screenOf(camera, pivotPoint.clone().add(axisVec), size.width, size.height)
          const sx = b.x - a.x
          const sy = b.y - a.y
          const denom = sx * sx + sy * sy
          let value = denom > 1e-6 ? (dx * sx + dy * sy) / denom : 0
          if (event.ctrlKey || event.metaKey) {
            const snapped = snapAlongAxis(
              session,
              axisVec,
              value,
              camera,
              size.height,
              candidatesRef,
            )
            if (snapped) value = snapped.value
          }
          session.setPointer(value)
        } else {
          if (!startPlanePoint) startPlanePoint = planePointOf(origin)
          const current = planePointOf(event)
          if (!startPlanePoint || !current) return
          const delta = current.sub(startPlanePoint)
          let free: [number, number, number] = [delta.x, delta.y, delta.z]
          if (event.ctrlKey || event.metaKey) {
            const snapped = snapFree(session, free, camera, size.height, candidatesRef)
            if (snapped) free = snapped
          }
          session.setPointer(delta.length(), free)
        }
      } else if (session.mode === 'rotate') {
        const p = screenPivot()
        const angle = Math.atan2(event.clientY - p.y, event.clientX - p.x)
        let delta = ((angle - startAngle) * 180) / Math.PI
        while (delta > 180) delta -= 360
        while (delta < -180) delta += 360
        delta *= fine * coarse
        session.setPointer(delta)
      } else {
        const factor = Math.max(0.001, 1 + (dx / 200) * fine * coarse)
        session.setPointer(factor)
      }
      invalidate()
    }

    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointermove', onPointerMove, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointermove', onPointerMove, true)
    }
  }, [active, camera, gl, invalidate, mode, pivot, size.height, size.width])

  // 吸附采样依赖 axis/numeric 变化时重绘指示器。
  useEffect(() => {
    if (!active) {
      useEditorStore.getState().setSnapIndicator(null)
      candidatesRef.current = null
    } else {
      candidatesRef.current = null
    }
    invalidate()
  }, [active, invalidate])

  if (!snapIndicator) return null
  return (
    <group position={snapIndicator.point}>
      <mesh renderOrder={999}>
        <sphereGeometry args={[0.035, 14, 12]} />
        <meshBasicMaterial color="#22d3ee" depthTest={false} depthWrite={false} />
      </mesh>
      <mesh renderOrder={998} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.055, 0.07, 24]} />
        <meshBasicMaterial
          color="#22d3ee"
          depthTest={false}
          depthWrite={false}
          transparent
          opacity={0.7}
        />
      </mesh>
    </group>
  )
}

function snapFree(
  session: ReturnType<typeof useTransformSession.getState>,
  free: [number, number, number],
  camera: THREE.Camera,
  viewportHeight: number,
  candidatesRef: { current: SnapCandidate[] | null },
): [number, number, number] | null {
  const scene = useEditorStore.getState().scene
  if (!scene || !session.box) return null
  candidatesRef.current ??= collectSnapCandidates(scene, useEditorStore.getState().selectedIds)
  const candidates = candidatesRef.current
  if (candidates.length === 0) return null
  const box = new THREE.Box3(
    new THREE.Vector3(...session.box.min),
    new THREE.Vector3(...session.box.max),
  )
  box.translate(new THREE.Vector3(...free))
  const moving = boxSamplePoints(box)
  const pivot = new THREE.Vector3(...(session.pivot ?? [0, 0, 0]))
  const threshold = snapThresholdWorld(camera, pivot, SNAP_PIXELS, viewportHeight)
  const result = findSnap(candidates, moving, threshold)
  if (!result) {
    useEditorStore.getState().setSnapIndicator(null)
    return null
  }
  useEditorStore
    .getState()
    .setSnapIndicator({ point: result.candidate.point, kind: result.candidate.kind })
  return [free[0] + result.offset[0], free[1] + result.offset[1], free[2] + result.offset[2]]
}

function snapAlongAxis(
  session: ReturnType<typeof useTransformSession.getState>,
  axisVec: THREE.Vector3,
  value: number,
  camera: THREE.Camera,
  viewportHeight: number,
  candidatesRef: { current: SnapCandidate[] | null },
): { value: number } | null {
  const scene = useEditorStore.getState().scene
  if (!scene || !session.box) return null
  candidatesRef.current ??= collectSnapCandidates(scene, useEditorStore.getState().selectedIds)
  const candidates = candidatesRef.current
  if (candidates.length === 0) return null
  const box = new THREE.Box3(
    new THREE.Vector3(...session.box.min),
    new THREE.Vector3(...session.box.max),
  )
  box.translate(axisVec.clone().multiplyScalar(value))
  const moving = boxSamplePoints(box)
  const pivot = new THREE.Vector3(...(session.pivot ?? [0, 0, 0]))
  const threshold = snapThresholdWorld(camera, pivot, SNAP_PIXELS, viewportHeight)
  const result = findSnap(candidates, moving, threshold)
  if (!result) {
    useEditorStore.getState().setSnapIndicator(null)
    return null
  }
  useEditorStore
    .getState()
    .setSnapIndicator({ point: result.candidate.point, kind: result.candidate.kind })
  const projected =
    result.offset[0] * axisVec.x + result.offset[1] * axisVec.y + result.offset[2] * axisVec.z
  return { value: value + projected }
}
