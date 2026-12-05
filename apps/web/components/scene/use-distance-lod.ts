'use client'

import { initialLodTier, resolveLodTier, type LodOptions, type LodTier } from '@snap3d/scene'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'

/**
 * D13.5：按相机距离切换程序化曲面的预览/全精度几何。
 * enabled=false 时保持调用方给的兜底档（编辑器默认预览、分享页默认全精度）。
 */
export function useDistanceLod(
  objectRef: RefObject<THREE.Object3D | null>,
  enabled: boolean,
  fallback: LodTier,
  options: LodOptions = {},
): LodTier {
  const camera = useThree((state) => state.camera)
  const [tier, setTier] = useState<LodTier>(fallback)
  const current = useRef<LodTier>(fallback)
  const point = useMemo(() => new THREE.Vector3(), [])
  const near = options.near

  useEffect(() => {
    if (!enabled) {
      current.current = fallback
      setTier(fallback)
      return
    }
    const object = objectRef.current
    if (!object) return
    const distance = camera.position.distanceTo(object.getWorldPosition(point))
    const next = initialLodTier(distance, true, fallback, { near })
    current.current = next
    setTier(next)
  }, [camera, enabled, fallback, near, objectRef, point])

  useFrame(() => {
    if (!enabled) return
    const object = objectRef.current
    if (!object) return
    const distance = camera.position.distanceTo(object.getWorldPosition(point))
    const next = resolveLodTier(distance, current.current, true, { near })
    if (next === current.current) return
    current.current = next
    setTier(next)
  })

  return tier
}
