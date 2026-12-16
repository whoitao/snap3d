'use client'

import { Html } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'

import { useEditorStore } from './editor-store'

function distanceText(a: [number, number, number], b: [number, number, number]): string {
  const meters = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  return `${meters.toFixed(3)} m / ${(meters * 100).toFixed(1)} cm`
}

function MeasureLine({
  a,
  b,
  color,
}: {
  a: [number, number, number]
  b: [number, number, number]
  color: string
}) {
  const line = useMemo(() => {
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(...a),
      new THREE.Vector3(...b),
    ])
    const material = new THREE.LineBasicMaterial({ color, depthTest: false })
    return new THREE.Line(geometry, material)
  }, [a, b, color])
  const middle: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
  return (
    <group>
      <primitive object={line} />
      <Html position={middle} center className="measure-label" zIndexRange={[20, 0]}>
        {distanceText(a, b)}
      </Html>
    </group>
  )
}

/**
 * 测量模式（M1-9）：两次点击落在 XZ 平面上生成一条测量线，
 * 显示米/厘米；Esc 或再次点击工具栏退出。
 */
export function MeasureController() {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const measureMode = useEditorStore((state) => state.measureMode)
  const measurements = useEditorStore((state) => state.measurements)
  const [pending, setPending] = useState<[number, number, number] | null>(null)
  const pendingRef = useRef<[number, number, number] | null>(null)

  useEffect(() => {
    if (!measureMode) {
      pendingRef.current = null
      setPending(null)
      return
    }
    const element = gl.domElement
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
    const raycaster = new THREE.Raycaster()

    const pick = (event: PointerEvent): [number, number, number] | null => {
      const bounds = element.getBoundingClientRect()
      const ndc = new THREE.Vector2(
        ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * 2 - 1,
        -((event.clientY - bounds.top) / Math.max(bounds.height, 1)) * 2 + 1,
      )
      raycaster.setFromCamera(ndc, camera)
      const point = raycaster.ray.intersectPlane(plane, new THREE.Vector3())
      return point ? [point.x, 0, point.z] : null
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      const point = pick(event)
      if (!point) return
      const current = pendingRef.current
      if (!current) {
        pendingRef.current = point
        setPending(point)
        return
      }
      useEditorStore.getState().addMeasurement(current, point)
      pendingRef.current = null
      setPending(null)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      useEditorStore.getState().setMeasureMode(false)
    }

    element.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      element.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [camera, gl, measureMode])

  return (
    <group>
      {measurements.map((measurement) => (
        <MeasureLine key={measurement.id} a={measurement.a} b={measurement.b} color="#f59e0b" />
      ))}
      {pending && (
        <mesh position={pending}>
          <sphereGeometry args={[0.02, 12, 10]} />
          <meshBasicMaterial color="#f59e0b" depthTest={false} />
        </mesh>
      )}
    </group>
  )
}
