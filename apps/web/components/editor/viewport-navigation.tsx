'use client'

import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Scene } from '@snap3d/scene'

import {
  buildWalkWorld,
  resolveWalkStep,
  walkGroundAt,
  walkSpawn,
  WALK_EYE_HEIGHT,
} from '../share/walk-collision'
import { useWalkModelBoxes } from '../share/use-walk-model-boxes'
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
 * - 指针锁定后鼠标控制朝向，WASD 平移；Fly 支持 Q/E/空格升降；
 * - Walk 自动寻找站立点、跟随地面并跨过 0.3 m 以内的台阶，Fly 沿视线自由移动；
 * - Esc 或再次点击按钮退出，相机停在当前位置，不写相机节点。
 */
export function WalkFlyController({ mode, scene }: { mode: ViewMode; scene: Scene }) {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  const modelBoxes = useWalkModelBoxes(scene)
  const walkWorld = useMemo(
    () => (mode === 'walk' ? buildWalkWorld(scene, modelBoxes) : null),
    [mode, scene, modelBoxes],
  )
  const walkWorldRef = useRef(walkWorld)
  walkWorldRef.current = walkWorld

  useEffect(() => {
    if (mode === 'orbit') return
    const element = gl.domElement
    const keys = new Set<string>()
    let yaw = 0
    let pitch = 0
    let active = false
    let frame = 0
    let last = performance.now()
    let feet = 0
    let eyeY = camera.position.y

    const euler = new THREE.Euler(0, 0, 0, 'YXZ')
    euler.setFromQuaternion(camera.quaternion)
    yaw = euler.y
    pitch = euler.x

    if (mode === 'walk' && walkWorldRef.current) {
      // 环绕相机常在建筑外或地板下；先落到可行走地面，避免一直保持原高度卡住。
      const spawn = walkSpawn(walkWorldRef.current, camera.position.x, camera.position.z)
      feet = spawn.feet
      eyeY = feet + WALK_EYE_HEIGHT
      camera.position.set(spawn.x, eyeY, spawn.z)
      invalidate()
    }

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
      let moved = false
      const world = walkWorldRef.current
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(speed)
        if (mode === 'walk' && world) {
          const next = resolveWalkStep(
            world,
            camera.position.x,
            camera.position.z,
            feet,
            move.x,
            move.z,
          )
          camera.position.x = next.x
          camera.position.z = next.z
          const ground = walkGroundAt(world.boxes, next.x, next.z, feet)
          if (ground !== null) feet = ground
        } else {
          camera.position.add(move)
        }
        moved = true
      }
      if (mode === 'walk' && world) {
        const targetY = feet + WALK_EYE_HEIGHT
        const nextEyeY = eyeY + (targetY - eyeY) * (1 - Math.exp(-delta * 12))
        if (Math.abs(nextEyeY - eyeY) > 1e-5) moved = true
        eyeY = nextEyeY
        camera.position.y = eyeY
      }
      if (moved) invalidate()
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
