'use client'

import { evaluateMotion, type MotionConfig } from '@snap3d/scene'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type ReactNode } from 'react'
import * as THREE from 'three'

/**
 * 动效包装层：外层节点保留基础 transform，inner 只承载每帧增量，
 * 这样 gizmo、选择框和父子层级都不会被动效覆盖。
 */
export function MotionNode({
  config,
  playing,
  resetOnStop = false,
  children,
}: {
  config: MotionConfig
  playing: boolean
  /** 编辑器关闭预览时回到基础姿态；分享页暂停则保留当前姿态。 */
  resetOnStop?: boolean
  children: ReactNode
}) {
  const ref = useRef<THREE.Group>(null)
  const center = useRef<[number, number, number]>([0, 0, 0])
  const centerPending = useRef(false)
  // 本地累计时间：暂停/后台标签不会继续走时钟，恢复时不会突然跳相位。
  const elapsed = useRef(0)
  const invalidate = useThree((state) => state.invalidate)

  // 配置变化时重新计算 pivot 中心；必须先回到基础姿态，避免把当前动效算进包围盒。
  useEffect(() => {
    const group = ref.current
    const needsCenter = config.type === 'spin' && config.pivot === 'center'
    elapsed.current = 0
    centerPending.current = needsCenter
    center.current = [0, 0, 0]
    if (!group) return
    group.position.set(0, 0, 0)
    group.rotation.set(0, 0, 0)
    group.scale.set(1, 1, 1)
    invalidate()
  }, [config, invalidate])

  useEffect(() => {
    if (playing || !resetOnStop) return
    const group = ref.current
    if (!group) return
    elapsed.current = 0
    group.position.set(0, 0, 0)
    group.rotation.set(0, 0, 0)
    group.scale.set(1, 1, 1)
    invalidate()
  }, [playing, resetOnStop, config, invalidate])

  useFrame((_, delta) => {
    const group = ref.current
    if (!group || !playing) return

    if (centerPending.current) {
      group.updateWorldMatrix(true, true)
      const box = new THREE.Box3().setFromObject(group)
      if (box.isEmpty()) return
      const next = box.getCenter(new THREE.Vector3())
      group.worldToLocal(next)
      center.current = [next.x, next.y, next.z]
      centerPending.current = false
    }

    elapsed.current += Math.min(delta, 0.1)
    const sample = evaluateMotion(config, elapsed.current, center.current)
    group.rotation.set(sample.rotation[0], sample.rotation[1], sample.rotation[2])
    group.position.set(sample.position[0], sample.position[1], sample.position[2])
    group.scale.set(sample.scale[0], sample.scale[1], sample.scale[2])
  })

  return <group ref={ref}>{children}</group>
}
