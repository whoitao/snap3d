'use client'

import {
  applyBackgroundIntensity,
  normalizeSceneBackground,
  type SceneBackground as SceneBackgroundValue,
} from '@snap3d/scene'
import { useMemo } from 'react'
import * as THREE from 'three'

const FALLBACK: SceneBackgroundValue = {
  type: 'color',
  color: '#0d1420',
  from: '#0d1420',
  to: '#1c2a3a',
}

/** 场景背景：单色用 color，渐变用竖直 CanvasTexture（缩略图从画布截取，不能用 CSS 背景）。 */
export function SceneBackground({
  background,
  intensity = 1,
}: {
  background: SceneBackgroundValue | string
  /** 背景亮度倍率，1 = 原色；由 RenderProfile.background.intensity 提供。 */
  intensity?: number
}) {
  const bg = useMemo(
    () => applyBackgroundIntensity(normalizeSceneBackground(background, FALLBACK), intensity),
    [background, intensity],
  )

  // 不在 effect 里 dispose：StrictMode 会双调用清理，纹理尚未重建就被销毁。
  const texture = useMemo(() => {
    if (bg.type !== 'gradient' || typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) return null

    const gradient = context.createLinearGradient(0, 0, 0, canvas.height)
    gradient.addColorStop(0, bg.from)
    gradient.addColorStop(1, bg.to)
    context.fillStyle = gradient
    context.fillRect(0, 0, canvas.width, canvas.height)

    const next = new THREE.CanvasTexture(canvas)
    next.colorSpace = THREE.SRGBColorSpace
    return next
  }, [bg.type, bg.from, bg.to])

  if (texture) return <primitive attach="background" object={texture} />
  return <color attach="background" args={[bg.color]} />
}
