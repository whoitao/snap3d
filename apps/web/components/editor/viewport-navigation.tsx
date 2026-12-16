'use client'

import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'

import type { ViewMode, ViewportSettings } from './viewport-settings'

/**
 * M4-5：视口裁切（全局裁剪平面）。
 * 只影响编辑器观察，不写场景、不影响导出/分享。
 */
export function ViewportClipping({ settings }: { settings: ViewportSettings }) {
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    if (!settings.clipEnabled) {
      gl.clippingPlanes = []
      gl.localClippingEnabled = false
      invalidate()
      return
    }

    const axis = settings.clipAxis
    const direction = new THREE.Vector3(
      axis === 'x' ? 1 : 0,
      axis === 'y' ? 1 : 0,
      axis === 'z' ? 1 : 0,
    )
    if (settings.clipFlip) direction.negate()
    // 保留 normal·p + constant > 0 的一侧。
    const plane = new THREE.Plane(direction, -settings.clipOffset * (settings.clipFlip ? -1 : 1))
    gl.clippingPlanes = [plane]
    gl.localClippingEnabled = false
    invalidate()
  }, [
    gl,
    invalidate,
    settings.clipAxis,
    settings.clipEnabled,
    settings.clipFlip,
    settings.clipOffset,
  ])

  return null
}

/**
 * M4-5：漫游（Walk）/飞行（Fly）。
 *
 * - 指针锁定后鼠标控制朝向，WASD 平移，Q/E 升降；
 * - Walk 锁定视线高度（y 不变），Fly 沿视线自由移动；
 * - Esc 或再次点击按钮退出，相机停在当前位置，不写相机节点。
 */
export function WalkFlyController({ mode }: { mode: ViewMode }) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    if (mode === 'orbit') return
    const element = gl.domElement
    const keys = new Set<string>()
    let yaw = 0
    let pitch = 0
    let active = false
    let frame = 0
    let last = performance.now()

    const euler = new THREE.Euler(0, 0, 0, 'YXZ')
    euler.setFromQuaternion(camera.quaternion)
    yaw = euler.y
    pitch = euler.x

    const applyRotation = () => {
      euler.set(pitch, yaw, 0, 'YXZ')
      camera.quaternion.setFromEuler(euler)
    }

    const onPointerLockChange = () => {
      active = document.pointerLockElement === element
    }

    const onMouseMove = (event: MouseEvent) => {
      if (!active) return
      yaw -= event.movementX * 0.0022
      pitch = Math.max(
        -Math.PI / 2 + 0.01,
        Math.min(Math.PI / 2 - 0.01, pitch - event.movementY * 0.0022),
      )
      applyRotation()
      invalidate()
    }

    const onKeyDown = (event: KeyboardEvent) => {
      keys.add(event.code)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.code)
    }

    const step = (now: number) => {
      const delta = Math.min(0.1, (now - last) / 1000)
      last = now
      const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 8 : 3) * delta
      const forward = new THREE.Vector3()
      camera.getWorldDirection(forward)
      if (mode === 'walk') forward.y = 0
      if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1)
      forward.normalize()
      const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize()

      const move = new THREE.Vector3()
      if (keys.has('KeyW')) move.add(forward)
      if (keys.has('KeyS')) move.sub(forward)
      if (keys.has('KeyD')) move.add(right)
      if (keys.has('KeyA')) move.sub(right)
      if (keys.has('KeyE') || keys.has('Space')) move.y += 1
      if (keys.has('KeyQ')) move.y -= 1
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(speed)
        if (mode === 'walk') move.y = 0
        camera.position.add(move)
        invalidate()
      }
      frame = requestAnimationFrame(step)
    }

    const onClick = () => {
      if (document.pointerLockElement !== element) element.requestPointerLock?.()
    }

    element.addEventListener('click', onClick)
    document.addEventListener('pointerlockchange', onPointerLockChange)
    document.addEventListener('mousemove', onMouseMove)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    frame = requestAnimationFrame(step)

    return () => {
      cancelAnimationFrame(frame)
      element.removeEventListener('click', onClick)
      document.removeEventListener('pointerlockchange', onPointerLockChange)
      document.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      if (document.pointerLockElement === element) document.exitPointerLock?.()
    }
  }, [camera, gl, invalidate, mode])

  return null
}
