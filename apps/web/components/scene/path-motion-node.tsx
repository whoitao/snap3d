'use client'

import {
  buildPathMotion,
  projectOntoPathMotion,
  resolvePathDistance,
  samplePathMotion,
  type PathModel,
  type PathMotionConfig,
} from '@snap3d/scene'
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import * as THREE from 'three'

/**
 * 沿路径动效包装层（V2.2 · path）
 * ==============================
 *
 * 外壳与外层节点保留基础 transform，内部的每个直接子对象作为一个行进单元，
 * 按弧长沿路径平移、随切线转向。编辑器与分享页共用；暂停语义与 MotionNode
 * 一致：编辑器关闭预览回到基础姿态，分享页暂停保留当前姿态。
 */

interface PathUnit {
  object: THREE.Object3D
  basePosition: THREE.Vector3
  baseQuaternion: THREE.Quaternion
  /** 单元在路径上的初始弧长（fromPosition 投影 / even 均分）。 */
  start: number
  /** 初始采样点（含相位），用于位置差与朝向偏转。 */
  origin: { u: number; v: number; angle: number }
}

const PLANE_Z = new THREE.Vector3(0, 0, 1)
const PLANE_Y = new THREE.Vector3(0, 1, 0)

export function PathMotionNode({
  config,
  playing,
  resetOnStop = false,
  children,
}: {
  config: PathMotionConfig
  playing: boolean
  /** 编辑器关闭预览时回到基础姿态；分享页暂停则保留当前姿态。 */
  resetOnStop?: boolean
  children: ReactNode
}) {
  const ref = useRef<THREE.Group>(null)
  const units = useRef<PathUnit[]>([])
  const model = useRef<PathModel | null>(null)
  const elapsed = useRef(0)
  // 本地累计时间：暂停/后台标签不会继续走时钟，恢复时不会突然跳相位。
  const invalidate = useThree((state) => state.invalidate)

  const restore = useCallback(() => {
    for (const unit of units.current) {
      unit.object.position.copy(unit.basePosition)
      unit.object.quaternion.copy(unit.baseQuaternion)
    }
  }, [])

  /** 从当前子对象重建行进单元；已存在的对象回到基础姿态后再读取。 */
  const rebuild = useCallback(() => {
    const group = ref.current
    const path = model.current
    if (!group || !path) return

    restore()

    const previous = new Map(units.current.map((unit) => [unit.object.uuid, unit]))
    const count = group.children.length
    units.current = group.children.map((object, index) => {
      const existing = previous.get(object.uuid)
      const basePosition = existing ? existing.basePosition.clone() : object.position.clone()
      const baseQuaternion = existing ? existing.baseQuaternion.clone() : object.quaternion.clone()

      const u = basePosition.x
      const v = config.plane === 'xy' ? basePosition.y : basePosition.z
      const start =
        config.offsetMode === 'even'
          ? count > 1
            ? (index / count) * path.totalLength
            : 0
          : projectOntoPathMotion(path, u, v).distance
      const originDistance = resolvePathDistance(path, start, 0, 0, config.phaseDeg)
      const originSample = samplePathMotion(path, originDistance)

      return {
        object,
        basePosition,
        baseQuaternion,
        start,
        origin: { u: originSample.u, v: originSample.v, angle: originSample.angle },
      }
    })
  }, [config, restore])

  // 配置变化：重建路径模型与单元，重置时钟并回到基础姿态。
  useEffect(() => {
    model.current = buildPathMotion(config)
    elapsed.current = 0
    rebuild()
    invalidate()
  }, [config, rebuild, invalidate])

  useEffect(() => {
    if (playing || !resetOnStop) return
    elapsed.current = 0
    restore()
    invalidate()
  }, [playing, resetOnStop, restore, invalidate])

  useFrame((_, delta) => {
    const group = ref.current
    const path = model.current
    if (!group || !path || !playing) return

    // 子节点增删后需要重算相位（例如在编辑器中新增链节）。
    if (group.children.length !== units.current.length) rebuild()

    elapsed.current += Math.min(delta, 0.1)
    const plane = config.plane
    const axis = plane === 'xy' ? PLANE_Z : PLANE_Y
    const deltaQuat = new THREE.Quaternion()

    for (const unit of units.current) {
      const distance = resolvePathDistance(
        path,
        unit.start,
        config.speed,
        elapsed.current,
        config.phaseDeg,
      )
      const sample = samplePathMotion(path, distance)
      const du = sample.u - unit.origin.u
      const dv = sample.v - unit.origin.v

      if (plane === 'xy') {
        unit.object.position.set(
          unit.basePosition.x + du,
          unit.basePosition.y + dv,
          unit.basePosition.z,
        )
      } else {
        unit.object.position.set(
          unit.basePosition.x + du,
          unit.basePosition.y,
          unit.basePosition.z + dv,
        )
      }

      if (config.orientation === 'tangent') {
        let angle = sample.angle - unit.origin.angle
        // xz 平面绕 +Y 旋转，角度方向与数学正方向相反。
        if (plane === 'xz') angle = -angle
        deltaQuat.setFromAxisAngle(axis, angle)
        unit.object.quaternion.copy(deltaQuat).multiply(unit.baseQuaternion)
      } else {
        unit.object.quaternion.copy(unit.baseQuaternion)
      }
    }
  })

  return <group ref={ref}>{children}</group>
}
